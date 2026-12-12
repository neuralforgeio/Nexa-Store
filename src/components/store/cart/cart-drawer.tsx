"use client";

import { useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { toast } from "sonner";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useIsMobile } from "@/hooks/use-mobile";
import { OrderBarcode } from "@/components/store/barcode/order-barcode";
import { downloadOrderBarcodePng } from "@/lib/barcode";
import { useCatalog, useSiteFeatures } from "@/lib/queries";
import { RouteLink } from "@/components/shared/route-link";
import { GameMark } from "@/components/shared/game-mark";
import { PriceTag } from "@/components/shared/price-tag";
import { useCartStore } from "@/lib/cart/store";
import { resolveCart, type ResolvedCartItem } from "@/lib/cart/resolve";
import { isRecipientComplete } from "@/lib/cart/validate";
import {
  buildCartWhatsAppMessage,
  generateOrderReference,
  type CartMessageItem,
} from "@/lib/cart/message";
import { productTitle } from "@/lib/whatsapp/template";
import { buildWhatsAppUrl } from "@/lib/whatsapp/url";
import {
  displayPhone,
  normalizeBuyerWhatsApp,
  prettyWa,
  readStoredWa,
  storeWa,
} from "@/lib/format/phone";
import { formatJakartaDateTime } from "@/lib/format/date";
import { formatIdr } from "@/lib/format/idr";
import { track } from "@/lib/analytics/tracker";
import { normalizeVoucherCode } from "@/lib/promo/voucher";
import { enablePushNotifications, pushFlagOn, readOrCreateChatToken } from "@/lib/push/client";
import { MAX_CART_ITEMS, type LocalOrderRecord } from "@/lib/cart/types";
import { CartItemCard } from "./cart-item-card";
import {
  ArrowLeft,
  ArrowRight,
  BellRing,
  Check,
  CheckCheck,
  Copy,
  Download,
  History,
  MessageCircle,
  ShoppingBag,
  TicketPercent,
  Trash2,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";

type Step = "review" | "confirm" | "success";
type AppliedVoucher = { code: string; label: string; discount: number };

/** Immutable checkout snapshot — what the customer is about to send (§33). */
type CheckoutSnapshot = {
  reference: string;
  /** v1.26.0: subtotal sebelum potongan voucher. */
  subtotal: number;
  /** Total akhir yang dibayar (setelah voucher). */
  total: number;
  items: CartMessageItem[];
  createdAt: string;
  promoTotalSaved?: number;
  /** v1.26.0: voucher yang diterapkan pembeli. */
  voucher?: AppliedVoucher | null;
};

/**
 * Cart drawer: review + inline recipient data → final review → WhatsApp handoff.
 * Desktop: right sheet. Mobile: bottom sheet. Content scrolls; the primary
 * CTA footer stays visible at all times.
 *
 * All state lives in CartDrawerInner — the sheet content unmounts when the
 * drawer closes, so every open starts from a fresh, predictable state without
 * reset effects.
 */
export function CartDrawer({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const isMobile = useIsMobile();

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerContent aria-describedby="cart-description" className="flex max-h-[92dvh] flex-col gap-0 p-0">
          <CartDrawerInner isMobile onOpenChange={onOpenChange} />
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        aria-describedby="cart-description"
        className="flex w-full flex-col gap-0 p-0 sm:max-w-md"
      >
        <CartDrawerInner isMobile={false} onOpenChange={onOpenChange} />
      </SheetContent>
    </Sheet>
  );
}

function CartDrawerInner({
  isMobile,
  onOpenChange,
}: {
  isMobile: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const { data } = useCatalog();
  const { data: features } = useSiteFeatures();
  const items = useCartStore((s) => s.items);
  const orders = useCartStore((s) => s.orders);
  const clearItems = useCartStore((s) => s.clearItems);
  const addOrderRecord = useCartStore((s) => s.addOrderRecord);
  const clearOrderHistory = useCartStore((s) => s.clearOrderHistory);
  const reducedMotion = useReducedMotion();

  const [step, setStep] = useState<Step>("review");
  // Auto-expand the first incomplete item so "what remains" is obvious (§12).
  const [expanded, setExpanded] = useState<Set<string>>(() => {
    if (!data) return new Set();
    const resolution = resolveCart(data, items);
    const firstIncomplete = resolution.resolved.find(
      (r) => !isRecipientComplete(r.game.orderFields, r.item.recipient)
    );
    return firstIncomplete ? new Set([firstIncomplete.item.id]) : new Set();
  });
  const [showErrors, setShowErrors] = useState(false);
  const [snapshot, setSnapshot] = useState<CheckoutSnapshot | null>(null);
  const [sentRef, setSentRef] = useState<string | null>(null);
  // v1.24.0: nomor WA pembeli — kunci riwayat pesanan (opsional, prefill).
  const [waInput, setWaInput] = useState(() => {
    const stored = readStoredWa();
    return stored ? prettyWa(stored) : "";
  });
  const [waError, setWaError] = useState<string | null>(null);
  // v1.26.0: voucher diskon — pratinjau server; penebusan kuota saat pesanan
  // dibuat di server.
  const [voucherInput, setVoucherInput] = useState("");
  const [voucherError, setVoucherError] = useState<string | null>(null);
  const [voucherBusy, setVoucherBusy] = useState(false);
  const [appliedVoucher, setAppliedVoucher] = useState<AppliedVoucher | null>(null);
  const [notifBusy, setNotifBusy] = useState(false);
  const [notifOn, setNotifOn] = useState(
    () =>
      pushFlagOn() &&
      typeof Notification !== "undefined" &&
      Notification.permission === "granted"
  );
  const scrollRef = useRef<HTMLDivElement>(null);

  const resolution = useMemo(
    () => resolveCart(data, items, features?.promos),
    [data, items, features?.promos]
  );
  const { resolved, total, hasPromo } = resolution;
  const promoSaved = useMemo(
    () => resolved.reduce((sum, r) => sum + Math.max(0, r.price.base - r.price.price), 0),
    [resolved]
  );
  const completeCount = resolved.filter((r) =>
    isRecipientComplete(r.game.orderFields, r.item.recipient)
  ).length;

  const maintenance = data?.store.maintenanceMode ?? false;
  const storeName = data?.store.name ?? "Nexa Store";
  const voucherDiscount = appliedVoucher?.discount ?? 0;
  const finalTotal = Math.max(0, total - voucherDiscount);

  const applyVoucher = async () => {
    const code = normalizeVoucherCode(voucherInput);
    if (code.length < 3) return;
    setVoucherBusy(true);
    setVoucherError(null);
    try {
      const res = await fetch("/api/vouchers/validate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code, amount: total }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: { valid: boolean; code?: string; label?: string; discount?: number; message?: string };
      };
      if (res.ok && json.ok && json.data?.valid && json.data.code) {
        setAppliedVoucher({
          code: json.data.code,
          label: json.data.label ?? "",
          discount: json.data.discount ?? 0,
        });
        toast.success("Voucher diterapkan", {
          description: `Potongan ${formatIdr(json.data.discount ?? 0)} dari total pesanan.`,
        });
      } else {
        setVoucherError(json.data?.message ?? "Voucher tidak berlaku.");
      }
    } catch {
      setVoucherError("Gagal memeriksa voucher. Periksa koneksi lalu coba lagi.");
    } finally {
      setVoucherBusy(false);
    }
  };

  function removeVoucher() {
    setAppliedVoucher(null);
    setVoucherInput("");
    setVoucherError(null);
  }

  function toggleExpanded(id: string, next: boolean) {
    setExpanded((prev) => {
      const out = new Set(next ? [...prev, id] : [...prev].filter((x) => x !== id));
      return out;
    });
  }

  async function copyMessage(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Pesan disalin", { description: "Tempel di chat WhatsApp store." });
    } catch {
      toast.error("Gagal menyalin", { description: "Buka pratinjau pesan lalu salin manual." });
    }
  }

  /** v1.21.0: aktifkan notifikasi status pesanan untuk perangkat ini. */
  async function enableOrderNotifications() {
    if (notifBusy || notifOn) return;
    setNotifBusy(true);
    try {
      const result = await enablePushNotifications();
      if (result === "granted") {
        setNotifOn(true);
        toast.success("Notifikasi pesanan aktif", {
          description: "Kamu akan diberi tahu saat status pesanan ini berubah.",
        });
      } else if (result === "denied") {
        toast.error("Izin notifikasi ditolak", {
          description: "Aktifkan ulang dari pengaturan notifikasi browser.",
        });
      } else if (result === "unconfigured") {
        toast.error("Notifikasi belum dikonfigurasi di server.");
      } else if (result === "unsupported") {
        toast.error("Browser ini tidak mendukung notifikasi.");
      } else {
        toast.error("Gagal mengaktifkan notifikasi", { description: "Coba lagi sebentar." });
      }
    } finally {
      setNotifBusy(false);
    }
  }

  function buildMessage(snap: CheckoutSnapshot): string | null {
    if (!data) return null;
    return buildCartWhatsAppMessage({
      storeName,
      reference: snap.reference,
      items: snap.items,
      total: snap.subtotal,
      ...(snap.promoTotalSaved ? { promoTotalSaved: snap.promoTotalSaved } : {}),
      ...(snap.voucher ? { voucher: snap.voucher } : {}),
    });
  }

  /** Validate everything; move to confirm with an immutable snapshot. */
  function goToConfirm() {
    if (resolved.length === 0) return;
    // v1.24.0: nomor WA opsional — tapi kalau diisi harus sah.
    const wa = waInput.trim() ? normalizeBuyerWhatsApp(waInput) : null;
    if (waInput.trim() && !wa) {
      setWaError("Nomor WhatsApp tidak valid — contoh: 0812-3456-7890");
      return;
    }
    setWaError(null);
    if (wa) storeWa(wa);
    const incomplete = resolved.find(
      (r) => !isRecipientComplete(r.game.orderFields, r.item.recipient)
    );
    if (incomplete) {
      setShowErrors(true);
      setExpanded((prev) => new Set([...prev, incomplete.item.id]));
      requestAnimationFrame(() => {
        const el = document.getElementById(`cart-item-${incomplete.item.id}`);
        el?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "center" });
      });
      toast.info("Masih ada data yang belum lengkap", {
        description: `Lengkapi ${resolved.length - completeCount} item lagi sebelum lanjut.`,
      });
      return;
    }

    const messageItems: CartMessageItem[] = resolved.map((r) => ({
      gameName: r.game.name,
      productName: productTitle(r.product),
      qty: r.item.qty,
      priceIdr: r.price.price,
      ...(r.price.percentOff > 0
        ? { basePriceIdr: r.price.base, promoTitle: r.price.promoTitle ?? undefined }
        : {}),
      recipient: r.item.recipient,
      orderFields: r.game.orderFields,
    }));
    setSnapshot({
      reference: generateOrderReference(),
      subtotal: total,
      total: finalTotal,
      items: messageItems,
      createdAt: new Date().toISOString(),
      ...(promoSaved > 0 ? { promoTotalSaved: promoSaved } : {}),
      ...(appliedVoucher ? { voucher: appliedVoucher } : {}),
    });
    setShowErrors(false);
    setStep("confirm");
    scrollRef.current?.scrollTo({ top: 0 });
  }

  /** WhatsApp handoff — precise language, never a false "order success". */
  function sendToWhatsApp() {
    if (!snapshot) return;
    track("wa_handoff");
    // v1.24.0: normalkan + simpan nomor WA pembeli sekali lagi (bisa berubah
    // setelah kembali dari konfirmasi) — ikut ke rekaman server & pesan WA.
    const wa = waInput.trim() ? normalizeBuyerWhatsApp(waInput) : null;
    if (waInput.trim() && !wa) {
      setStep("review");
      setWaError("Nomor WhatsApp tidak valid — contoh: 0812-3456-7890");
      return;
    }
    if (wa) storeWa(wa);
    const baseMessage = buildMessage(snapshot);
    if (!baseMessage || !data) return;
    const message = wa ? `${baseMessage}\nNo. WA Pembeli: ${prettyWa(wa)}` : baseMessage;

    addOrderRecord({
      reference: snapshot.reference,
      createdAt: snapshot.createdAt,
      total: snapshot.total,
      itemCount: snapshot.items.length,
      items: snapshot.items.map((it) => ({
        gameName: it.gameName,
        productName: it.qty && it.qty > 1 ? `${it.productName} x${it.qty}` : it.productName,
        price: it.priceIdr * (it.qty ?? 1),
      })),
    });
    clearItems();
    setSentRef(snapshot.reference);
    setSnapshot(null);
    setStep("success");
    setExpanded(new Set());
    // v1.26.0: voucher terpakai — kosongkan formulir voucher untuk pesanan berikutnya.
    setAppliedVoucher(null);
    setVoucherInput("");

    // Pesanan terlacak (v1.6.0): simpan di server + notifikasi Telegram
    // admin lengkap dengan tombol status. Best-effort — gagal ≠ batal WA.
    void (async () => {
      try {
        await fetch("/api/orders", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            reference: snapshot.reference,
            source: "cart",
            chatToken: readOrCreateChatToken() ?? undefined,
            summary: `${snapshot.items.length} item — keranjang`,
            customerPhone: wa ?? undefined,
            // v1.26.0: voucher — total = subtotal; server menghitung ulang
            // potongan dari data voucher tersimpan (tidak percaya klien).
            ...(snapshot.voucher ? { voucherCode: snapshot.voucher.code } : {}),
            items: snapshot.items.map((it) => ({
              gameName: it.gameName,
              productName: it.qty && it.qty > 1 ? `${it.productName} x${it.qty}` : it.productName,
              price: it.priceIdr * (it.qty ?? 1),
            })),
            total: snapshot.subtotal,
          }),
        });
      } catch {
        // offline / server sibuk — WA tetap terkirim
      }
    })();

    try {
      const url = buildWhatsAppUrl(data.store.whatsappNumber, message);
      // open() with "noopener" always returns null by spec — open plain, then
      // detach the opener manually for the same security property.
      const win = window.open(url, "_blank");
      if (!win) {
        toast.info("Peramban memblokir WhatsApp", {
          description: "Pesan sudah disalin. Tempel manual di chat store.",
          duration: 8000,
        });
        void copyMessage(message);
        return;
      }
      try {
        win.opener = null;
      } catch {
        // Cross-origin windows may reject the assignment. Safe to ignore.
      }
      toast.success("WhatsApp dibuka", {
        description: `ID Order kamu ${snapshot.reference} — simpan untuk melacak status.`,
      });
    } catch {
      toast.error("Nomor WhatsApp store tidak valid", {
        description: "Hubungi admin. Konfigurasi nomor perlu diperbaiki.",
      });
      void copyMessage(message);
    }
  }

  const headerTitle =
    step === "review" ? "Keranjang" : step === "confirm" ? "Periksa pesanan" : "Pesanan disiapkan";

  const headerDescription =
    step === "review"
      ? `${items.length} / ${MAX_CART_ITEMS} item · maksimal ${MAX_CART_ITEMS} per pesanan`
      : step === "confirm"
        ? "Pastikan semua data sudah benar sebelum lanjut ke WhatsApp."
        : "WhatsApp dibuka untuk melanjutkan pesanan kamu.";

  const titleNode = (
    <span className="flex items-center gap-2.5">
      <span
        aria-hidden="true"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-primary/25 bg-primary/10 text-primary"
      >
        <ShoppingBag className="h-4 w-4" />
      </span>
      <span className="truncate">{headerTitle}</span>
    </span>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-step={step}>
      {/* Header — always visible */}
      {isMobile ? (
        <div className="flex-none border-b border-border/70 px-4 pb-3 pt-1 text-left">
          <DrawerTitle className="flex items-center justify-between gap-2 font-display">
            <span className="min-w-0">{titleNode}</span>
            <SheetCloseButton onClose={() => onOpenChange(false)} />
          </DrawerTitle>
          <DrawerDescription className="mt-0.5">{headerDescription}</DrawerDescription>
        </div>
      ) : (
        <div className="flex-none border-b border-border/70 px-5 py-4 pr-12 text-left">
          <SheetTitle className="font-display">{titleNode}</SheetTitle>
          <SheetDescription className="mt-0.5">{headerDescription}</SheetDescription>
        </div>
      )}

      {maintenance && step !== "success" ? (
        <p role="alert" className="flex-none border-b border-destructive/25 bg-destructive/10 px-4 py-2 text-xs text-destructive sm:px-5">
          Pemesanan sedang ditutup. Keranjang tetap tersimpan di perangkat kamu.
        </p>
      ) : null}

      {/* Scrollable middle */}
      <div ref={scrollRef} className="scroll-slim min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5">
        {step === "review" ? (
          resolved.length === 0 ? (
            <CartEmptyState orders={orders} onClearHistory={() => {
              clearOrderHistory();
              toast.success("Riwayat pesanan lokal dihapus");
            }} onClose={() => onOpenChange(false)} />
          ) : (
            <div className="space-y-4">
              <CartReviewList
                resolved={resolved}
                completeCount={completeCount}
                expanded={expanded}
                onToggle={toggleExpanded}
                showErrors={showErrors}
              />
              {/* v1.24.0: nomor WA pembeli — kunci riwayat pesanan di Lacak. */}
              <div className="rounded-xl border bg-muted/30 p-4">
                <Label htmlFor="cart-buyer-wa" className="text-sm font-medium">
                  Nomor WhatsApp kamu
                  <span className="ml-1.5 font-normal text-muted-foreground">(opsional)</span>
                </Label>
                <Input
                  id="cart-buyer-wa"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="08xx-xxxx-xxxx"
                  className="mt-2"
                  value={waInput}
                  aria-invalid={waError ? true : undefined}
                  aria-describedby={waError ? "cart-buyer-wa-error" : "cart-buyer-wa-hint"}
                  onChange={(e) => {
                    setWaInput(e.target.value);
                    if (waError) setWaError(null);
                  }}
                />
                {waError ? (
                  <p role="alert" id="cart-buyer-wa-error" className="mt-1.5 text-xs text-destructive">
                    {waError}
                  </p>
                ) : (
                  <p id="cart-buyer-wa-hint" className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                    Isi sekali — riwayat semua pesananmu tersusun otomatis di halaman Lacak.
                  </p>
                )}
              </div>

              {/* v1.26.0: voucher diskon — kode pembeli, dipratinjau server. */}
              {appliedVoucher ? (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <TicketPercent aria-hidden="true" className="h-4.5 w-4.5 shrink-0 text-primary" />
                    <div className="min-w-0">
                      <p className="font-mono text-sm font-semibold tracking-wide text-primary">
                        {appliedVoucher.code}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {appliedVoucher.label || "Voucher diterapkan"}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="text-sm font-semibold tabular text-primary">
                      -{formatIdr(appliedVoucher.discount)}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      aria-label="Hapus voucher"
                      onClick={removeVoucher}
                    >
                      <X aria-hidden="true" className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ) : (
                <div>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <TicketPercent
                        aria-hidden="true"
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                      />
                      <Input
                        id="cart-voucher-code"
                        value={voucherInput}
                        onChange={(e) => {
                          setVoucherInput(normalizeVoucherCode(e.target.value));
                          if (voucherError) setVoucherError(null);
                        }}
                        placeholder="Kode voucher (opsional)"
                        className="pl-9 font-mono uppercase tracking-wide"
                        autoComplete="off"
                        aria-invalid={voucherError ? true : undefined}
                        aria-describedby={voucherError ? "cart-voucher-code-error" : undefined}
                      />
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={voucherBusy || voucherInput.trim().length < 3}
                      onClick={() => void applyVoucher()}
                    >
                      {voucherBusy ? "Memeriksa…" : "Pakai"}
                    </Button>
                  </div>
                  {voucherError ? (
                    <p role="alert" id="cart-voucher-code-error" className="mt-1.5 text-xs text-destructive">
                      {voucherError}
                    </p>
                  ) : null}
                </div>
              )}
            </div>
          )
        ) : step === "confirm" ? (
          <CartConfirmView
            snapshot={snapshot}
            storePhone={data?.store.whatsappNumber ?? ""}
            storeName={storeName}
            buyerWa={(() => {
              const w = waInput.trim() ? normalizeBuyerWhatsApp(waInput) : null;
              return w ? prettyWa(w) : null;
            })()}
          />
        ) : (
          <CartSuccessView
            snapshotRef={sentRef}
            orders={orders}
            notifOn={notifOn}
            notifBusy={notifBusy}
            onEnableNotifications={() => void enableOrderNotifications()}
          />
        )}
      </div>

      {/* Sticky footer — the CTA never gets pushed off-screen. */}
      {step === "review" && resolved.length > 0 ? (
        <div className="flex-none border-t border-border/70 bg-background/95 p-4 backdrop-blur sm:px-5">
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <span className="text-sm text-muted-foreground">
              Subtotal · {resolved.length} item
              {hasPromo ? (
                <span className="ml-1.5 rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                  hemat {formatIdr(promoSaved)}
                </span>
              ) : null}
              {appliedVoucher ? (
                <span className="ml-1.5 rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                  voucher -{formatIdr(voucherDiscount)}
                </span>
              ) : null}
            </span>
            <span className="flex items-baseline gap-2">
              {appliedVoucher ? (
                <span className="text-xs text-muted-foreground line-through tabular">
                  {formatIdr(total)}
                </span>
              ) : null}
              <PriceTag
                value={finalTotal}
                size="lg"
                className={hasPromo || appliedVoucher ? "text-primary" : undefined}
              />
            </span>
          </div>
          <Button
            type="button"
            size="lg"
            className="w-full gap-2 font-semibold"
            disabled={maintenance}
            onClick={goToConfirm}
          >
            Lanjut ke peninjauan
            <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </Button>
        </div>
      ) : null}

      {step === "confirm" ? (
        <div className="flex-none border-t border-border/70 bg-background/95 p-4 backdrop-blur sm:px-5">
          {snapshot ? (
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <span className="text-sm text-muted-foreground">
                Total · {snapshot.items.length} item
              </span>
              <PriceTag value={snapshot.total} size="lg" />
            </div>
          ) : null}
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button type="button" variant="outline" size="lg" className="gap-1.5" onClick={() => setStep("review")}>
              <ArrowLeft aria-hidden="true" className="h-4 w-4" />
              Kembali
            </Button>
            <Button
              type="button"
              size="lg"
              className="flex-1 gap-2 bg-wa font-semibold text-wa-foreground shadow-card hover:bg-wa/90"
              onClick={sendToWhatsApp}
            >
              <Check aria-hidden="true" className="h-4 w-4" />
              Lanjut ke WhatsApp
            </Button>
          </div>
        </div>
      ) : null}

      {step === "success" ? (
        <div className="flex-none border-t border-border/70 bg-background/95 p-4 backdrop-blur sm:px-5">
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button
              type="button"
              variant="ghost"
              size="lg"
              className="gap-1.5 text-muted-foreground"
              disabled={!sentRef}
              onClick={() => {
                // Snapshot is consumed on send; the toast in sendToWhatsApp
                // already offered the copy fallback. Keep a plain close.
                onOpenChange(false);
              }}
            >
              <Copy aria-hidden="true" className="h-4 w-4" />
              Tutup
            </Button>
            <Button type="button" size="lg" className="flex-1 gap-2 font-semibold" onClick={() => onOpenChange(false)}>
              Selesai
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function SheetCloseButton({ onClose }: { onClose: () => void }) {
  return (
    <button
      type="button"
      aria-label="Tutup keranjang"
      onClick={onClose}
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
        <path d="M18 6 6 18M6 6l12 12" />
      </svg>
    </button>
  );
}

function CartReviewList({
  resolved,
  completeCount,
  expanded,
  onToggle,
  showErrors,
}: {
  resolved: ResolvedCartItem[];
  completeCount: number;
  expanded: Set<string>;
  onToggle: (id: string, open: boolean) => void;
  showErrors: boolean;
}) {
  const allComplete = completeCount === resolved.length;
  return (
    <div>
      <p
        role="status"
        className={cn(
          "mb-3 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium",
          allComplete
            ? "border-primary/25 bg-primary/10 text-primary"
            : "border-border bg-muted/50 text-foreground/80"
        )}
      >
        {allComplete ? <CheckCheck aria-hidden="true" className="h-3.5 w-3.5" /> : null}
        {allComplete
          ? "Semua item siap diproses"
          : `${completeCount} / ${resolved.length} item siap diproses`}
      </p>
      <ul className="space-y-3">
        {resolved.map((r, i) => (
          <CartItemRow key={r.item.id} resolved={r} index={i} expanded={expanded} onToggle={onToggle} showErrors={showErrors} />
        ))}
      </ul>
    </div>
  );
}

/** Wrapper with the scroll-to anchor id used by validation focus. */
function CartItemRow({
  resolved,
  index,
  expanded,
  onToggle,
  showErrors,
}: {
  resolved: ResolvedCartItem;
  index: number;
  expanded: Set<string>;
  onToggle: (id: string, open: boolean) => void;
  showErrors: boolean;
}) {
  return (
    <div id={`cart-item-${resolved.item.id}`} className="contents">
      <AnimatePresence>
        <CartItemCard
          resolved={resolved}
          index={index}
          expanded={expanded.has(resolved.item.id)}
          onToggle={onToggle}
          showErrors={showErrors}
        />
      </AnimatePresence>
    </div>
  );
}

function CartConfirmView({
  snapshot,
  storePhone,
  storeName,
  buyerWa,
}: {
  snapshot: CheckoutSnapshot | null;
  storePhone: string;
  storeName: string;
  buyerWa: string | null;
}) {
  if (!snapshot) return null;
  return (
    <div className="space-y-4">
      <div className="rounded-xl border bg-muted/40 px-4 py-3">
        <p className="text-xs text-muted-foreground">Referensi pesanan</p>
        <p className="font-mono text-sm font-semibold tracking-wide">{snapshot.reference}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {formatJakartaDateTime(new Date(snapshot.createdAt))}
        </p>
      </div>

      <ol className="space-y-3">
        {snapshot.items.map((item, i) => (
          <li key={i} className="rounded-xl border bg-card p-4 shadow-card">
            <div className="flex items-baseline justify-between gap-3">
              <p className="min-w-0 truncate font-display text-sm font-semibold">
                <span className="text-muted-foreground">{i + 1}.</span> {item.gameName}
              </p>
              <span className="flex shrink-0 items-baseline gap-1.5">
                {item.basePriceIdr && item.basePriceIdr > item.priceIdr ? (
                  <span className="text-xs text-muted-foreground line-through tabular">
                    {formatIdr(item.basePriceIdr)}
                  </span>
                ) : null}
                <PriceTag
                  value={item.priceIdr * (item.qty ?? 1)}
                  size="md"
                  className={item.basePriceIdr && item.basePriceIdr > item.priceIdr ? "text-primary" : undefined}
                />
              </span>
            </div>
            <p className="mt-1 text-sm text-foreground/80">
              {item.productName}
              {item.qty && item.qty > 1 ? (
                <span className="ml-1.5 rounded-full bg-primary/15 px-1.5 py-0.5 font-mono text-[10px] font-bold tabular text-primary">
                  {item.qty}x
                </span>
              ) : null}
            </p>
            {item.basePriceIdr && item.basePriceIdr > item.priceIdr && item.promoTitle ? (
              <p className="mt-0.5 text-[11px] font-medium text-primary">
                Promo {item.promoTitle} aktif — hemat {formatIdr(item.basePriceIdr - item.priceIdr)}
              </p>
            ) : null}
            <dl className="mt-2 space-y-1 border-t border-border/60 pt-2 text-xs">
              <ConfirmRow label="Nama" value={item.recipient.customerName || "—"} />
              {item.orderFields.map((f) => (
                <ConfirmRow
                  key={f.key}
                  label={f.label}
                  value={(item.recipient.fields[f.key] ?? "").trim() || "—"}
                />
              ))}
              {item.recipient.note.trim() ? (
                <ConfirmRow label="Catatan" value={item.recipient.note.trim()} />
              ) : null}
            </dl>
          </li>
        ))}
      </ol>

      <Separator />

      {snapshot.voucher ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <TicketPercent aria-hidden="true" className="h-4.5 w-4.5 shrink-0 text-primary" />
            <div className="min-w-0">
              <p className="font-mono text-sm font-semibold tracking-wide text-primary">
                {snapshot.voucher.code}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {snapshot.voucher.label || "Voucher diterapkan"}
              </p>
            </div>
          </div>
          <span className="shrink-0 text-sm font-semibold tabular text-primary">
            -{formatIdr(snapshot.voucher.discount)}
          </span>
        </div>
      ) : null}

      <div className="flex items-center justify-between">
        <span className="text-sm text-muted-foreground">Total pembayaran</span>
        <span className="flex items-baseline gap-2">
          {snapshot.voucher ? (
            <span className="text-xs text-muted-foreground line-through tabular">
              {formatIdr(snapshot.subtotal)}
            </span>
          ) : null}
          <PriceTag
            value={snapshot.total}
            size="lg"
            className={snapshot.voucher ? "text-primary" : undefined}
          />
        </span>
      </div>

      {buyerWa ? (
        <dl className="rounded-xl border bg-muted/30 p-3 text-xs">
          <ConfirmRow label="No. WA kamu" value={buyerWa} />
        </dl>
      ) : null}

      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <MessageCircle aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-wa" />
        Pesanan dikirim ke <span className="font-mono text-foreground">{displayPhone(storePhone) || "—"}</span>
      </p>

      {snapshot.items.length > 1 ? (
        <details className="group rounded-xl border bg-background/60">
          <summary className="cursor-pointer select-none px-4 py-3 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground">
            Lihat pesan WhatsApp yang akan terkirim
          </summary>
          <pre className="scroll-slim max-h-56 overflow-y-auto whitespace-pre-wrap border-t px-4 py-3 font-mono text-xs leading-relaxed text-foreground/90">
            {buildCartWhatsAppMessage({
              storeName,
              reference: snapshot.reference,
              items: snapshot.items,
              total: snapshot.subtotal,
              ...(snapshot.voucher ? { voucher: snapshot.voucher } : {}),
            })}
          </pre>
        </details>
      ) : null}
    </div>
  );
}

function ConfirmRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-right font-medium">{value}</dd>
    </div>
  );
}

function CartSuccessView({
  snapshotRef,
  orders,
  notifOn,
  notifBusy,
  onEnableNotifications,
}: {
  snapshotRef: string | null;
  orders: LocalOrderRecord[];
  notifOn: boolean;
  notifBusy: boolean;
  onEnableNotifications: () => void;
}) {
  const latest = snapshotRef ? orders.find((o) => o.reference === snapshotRef) : null;

  async function downloadBarcode() {
    if (!latest) return;
    try {
      await downloadOrderBarcodePng(latest.reference);
      toast.success("Barcode tersimpan", {
        description:
          "Pindai dengan Google Lens atau kamera mana pun untuk membuka resi ini.",
      });
    } catch {
      toast.error("Gagal membuat barcode", {
        description: "Coba lagi — atau cukup simpan kodenya di atas.",
      });
    }
  }

  async function copyCode() {
    if (!latest) return;
    try {
      await navigator.clipboard.writeText(latest.reference);
      toast.success("Kode pesanan tersalin", {
        description: "Tempel di Lacak Pesanan kapan pun untuk cek status.",
      });
    } catch {
      toast.error("Gagal menyalin", { description: "Salin manual kodenya ya." });
    }
  }

  return (
    <div className="flex flex-col items-center gap-4 py-6 text-center">
      <motion.span
        initial={{ scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 260, damping: 18 }}
        className="flex h-14 w-14 items-center justify-center rounded-full border border-wa/40 bg-wa/10 text-wa"
      >
        <CheckCheck aria-hidden="true" className="h-7 w-7" />
      </motion.span>
      <div>
        <h3 className="font-display text-lg font-semibold">Pesanan telah disiapkan.</h3>
        <p className="mx-auto mt-1.5 max-w-xs text-sm leading-relaxed text-muted-foreground">
          WhatsApp dibuka untuk melanjutkan pesanan. Kirim pesannya agar admin bisa
          konfirmasi dan memproses top up.
        </p>
      </div>
      {latest ? (
        <div className="w-full rounded-xl border bg-card p-4 text-left shadow-card">
          <div className="flex items-baseline justify-between gap-3">
            <p className="font-mono text-sm font-semibold tracking-wide">{latest.reference}</p>
            <PriceTag value={latest.total} size="md" className="shrink-0" />
          </div>

          {/* v1.16.0: barcode resi otomatis — unduh atau simpan kodenya. */}
          <div className="mt-3">
            <OrderBarcode orderId={latest.reference} barHeight={80} />
            <div className="mt-3 flex flex-col-reverse gap-2 sm:flex-row">
              <Button
                variant="outline"
                size="sm"
                className="flex-1 gap-2"
                onClick={() => void copyCode()}
              >
                <Copy aria-hidden="true" className="h-3.5 w-3.5" />
                Salin kode
              </Button>
              <Button size="sm" className="flex-1 gap-2" onClick={() => void downloadBarcode()}>
                <Download aria-hidden="true" className="h-3.5 w-3.5" />
                Unduh barcode
              </Button>
            </div>
            <div className="mt-2">
              {notifOn ? (
                <p className="flex items-center justify-center gap-1.5 text-[11px] font-medium text-primary">
                  <Check aria-hidden="true" className="h-3.5 w-3.5" />
                  Notifikasi status pesanan aktif di perangkat ini
                </p>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full gap-2"
                  onClick={onEnableNotifications}
                  disabled={notifBusy}
                >
                  <BellRing aria-hidden="true" className="h-3.5 w-3.5" />
                  {notifBusy ? "Mengaktifkan…" : "Aktifkan notifikasi status"}
                </Button>
              )}
            </div>
          </div>

          <ul className="mt-2.5 space-y-1.5 border-t border-border/60 pt-2.5 text-xs">
            {latest.items.map((it, i) => (
              <li key={i} className="flex items-center justify-between gap-3">
                <span className="min-w-0 truncate text-muted-foreground">
                  {it.gameName} · {it.productName}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2.5 text-[11px] text-muted-foreground/70">
            Tersimpan di riwayat pesanan perangkat ini.
          </p>
        </div>
      ) : null}
    </div>
  );
}

function CartEmptyState({
  orders,
  onClearHistory,
  onClose,
}: {
  orders: LocalOrderRecord[];
  onClearHistory: () => void;
  onClose: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-4 py-8 text-center">
      <span
        aria-hidden="true"
        className="flex h-14 w-14 items-center justify-center rounded-2xl border border-dashed border-border text-muted-foreground/60"
      >
        <ShoppingBag className="h-6 w-6" />
      </span>
      <div>
        <h3 className="font-display text-base font-semibold">Keranjang kosong</h3>
        <p className="mx-auto mt-1 max-w-xs text-sm leading-relaxed text-muted-foreground">
          Tambahkan produk dari halaman game. Maksimal {MAX_CART_ITEMS} item per
          pesanan, satu pesan WhatsApp untuk semuanya.
        </p>
      </div>
      <Button asChild className="gap-2 font-semibold" onClick={onClose}>
        <RouteLink href="/games">
          Lihat game
          <ArrowRight aria-hidden="true" className="h-4 w-4" />
        </RouteLink>
      </Button>

      {orders.length > 0 ? (
        <div className="mt-4 w-full text-left">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <History aria-hidden="true" className="h-3.5 w-3.5" />
              Riwayat pesanan
            </p>
            <button
              type="button"
              onClick={onClearHistory}
              className="flex items-center gap-1 text-[11px] text-muted-foreground/70 transition-colors hover:text-destructive"
            >
              <Trash2 aria-hidden="true" className="h-3 w-3" />
              Hapus riwayat
            </button>
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground/60">
            Catatan lokal di perangkat ini — bukan riwayat resmi store.
          </p>
          <ul className="scroll-slim mt-3 max-h-56 space-y-2 overflow-y-auto pr-1">
            {orders.map((o) => (
              <li key={o.reference + o.createdAt} className="rounded-lg border bg-card px-3 py-2.5">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-mono text-xs font-semibold">{o.reference}</span>
                  <span className="text-xs font-semibold tabular">
                    Rp{o.total.toLocaleString("id-ID")}
                  </span>
                </div>
                <p className="mt-1 truncate text-[11px] text-muted-foreground">
                  {formatJakartaDateTime(new Date(o.createdAt))} · {o.itemCount} item ·{" "}
                  {o.items.map((it) => it.gameName).filter((g, i, arr) => arr.indexOf(g) === i).join(", ")}
                </p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
