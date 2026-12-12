"use client";

import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { z } from "zod";
import { useIsMobile } from "@/hooks/use-mobile";
import { OrderBarcode } from "@/components/store/barcode/order-barcode";
import { downloadOrderBarcodePng } from "@/lib/barcode";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import { GameMark } from "@/components/shared/game-mark";
import { PriceTag } from "@/components/shared/price-tag";
import type { Game, Product } from "@/lib/catalog/types";
import type { PublicCatalog } from "@/lib/queries";
import {
  buildTemplateContext,
  renderTemplate,
  productTitle,
  UnknownPlaceholderError,
} from "@/lib/whatsapp/template";
import { buildWhatsAppUrl } from "@/lib/whatsapp/url";
import {
  displayPhone,
  normalizeBuyerWhatsApp,
  prettyWa,
  readStoredWa,
  storeWa,
} from "@/lib/format/phone";
import { formatIdr } from "@/lib/format/idr";
import { useSiteFeatures } from "@/lib/queries";
import { effectivePriceForGame } from "@/lib/promo/pricing";
import { normalizeVoucherCode } from "@/lib/promo/voucher";
import { track } from "@/lib/analytics/tracker";
import { toast } from "sonner";
import { enablePushNotifications, pushFlagOn, readOrCreateChatToken } from "@/lib/push/client";
import { ArrowLeft, ArrowRight, BellRing, Check, CheckCheck, Copy, Download, MessageCircle, TicketPercent, TimerReset, X } from "lucide-react";

type OrderGame = PublicCatalog["games"][number];
type Step = "form" | "review" | "success";
type AppliedVoucher = { code: string; label: string; discount: number };

function buildSchema(game: OrderGame) {
  const shape: Record<string, z.ZodTypeAny> = {
    customerName: z.string().trim().min(1, "Nama wajib diisi").max(80, "Nama terlalu panjang"),
  };
  for (const f of game.orderFields) {
    let s: z.ZodString = z.string().trim();
    if (f.minLength) s = s.min(f.minLength, `Minimal ${f.minLength} karakter`);
    if (f.maxLength) s = s.max(f.maxLength, `Maksimal ${f.maxLength} karakter`);
    if (f.pattern) {
      try {
        const re = new RegExp(f.pattern);
        s = s.regex(re, `Format ${f.label} tidak sesuai`);
      } catch {
        // Invalid configured pattern must not brick checkout. Skip regex.
      }
    }
    if (f.required) s = s.min(1, `${f.label} wajib diisi`);
    shape[f.key] = s;
  }
  shape["note"] = z.string().trim().max(300, "Catatan maksimal 300 karakter");
  // v1.24.0: nomor WA pembeli. demo-v2.5: WAJIB untuk semua game (bawaan;
  // hanya developer dapat mematikannya per game). Kalau tidak wajib, tetap
  // divalidasi bila diisi.
  const waRequired = (game as { waRequired?: boolean }).waRequired !== false;
  const waBase = z
    .string()
    .trim()
    .max(24, "Nomor terlalu panjang")
    .refine((v) => !v || normalizeBuyerWhatsApp(v) !== null, {
      message: "Nomor WhatsApp tidak valid — contoh: 0812-3456-7890",
    });
  shape["customerWa"] = waRequired
    ? waBase.min(1, "Nomor WhatsApp wajib diisi")
    : waBase;
  return z.object(shape);
}

type FormValues = Record<string, string> & {
  customerName: string;
  note: string;
  customerWa?: string;
};

/** Public game shape → domain Game (template context needs orderFieldSchema). */
function asDomainGame(game: OrderGame): Game {
  return {
    id: game.id,
    slug: game.slug,
    name: game.name,
    description: game.description ?? undefined,
    image: game.image ?? undefined,
    categoryIds: game.categoryIds,
    orderFieldSchema: game.orderFields,
    enabled: true,
    sortOrder: 0,
  };
}

export function OrderSheet({
  product,
  game,
  store,
  template,
  open,
  onOpenChange,
  initialFieldValues,
  quantity,
  initialCustomerWa,
}: {
  product: Product | null;
  game: OrderGame | null;
  store: PublicCatalog["store"] | null;
  template: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** demo-v2: nilai awal kolom data akun (diisi di halaman detail game). */
  initialFieldValues?: Record<string, string>;
  /** demo-v2: jumlah pesanan (default 1) — harga & pesan WA menyesuaikan. */
  quantity?: number;
  /** demo-v2.5: nomor WA pra-isi dari halaman detail game. */
  initialCustomerWa?: string;
}) {
  const isMobile = useIsMobile();

  if (!product || !game || !store) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerContent>
          <div className="mx-auto w-full max-w-md p-6 text-center text-sm text-muted-foreground">
            Produk tidak ditemukan.
          </div>
        </DrawerContent>
      </Drawer>
    );
  }

  const body = (
    <OrderSheetBody
      product={product}
      game={game}
      store={store}
      template={template}
      initialFieldValues={initialFieldValues}
      quantity={quantity}
      initialCustomerWa={initialCustomerWa}
      onDone={() => onOpenChange(false)}
    />
  );

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerContent aria-describedby="order-description" className="max-h-[92dvh]">
          {body}
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        aria-describedby="order-description"
        className="flex max-h-[88vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg"
      >
        {body}
      </DialogContent>
    </Dialog>
  );
}

function OrderSheetBody({
  product,
  game,
  store,
  template,
  initialFieldValues,
  quantity,
  initialCustomerWa,
  onDone,
}: {
  product: Product;
  game: OrderGame;
  store: PublicCatalog["store"];
  template: string;
  initialFieldValues?: Record<string, string>;
  quantity?: number;
  initialCustomerWa?: string;
  onDone: () => void;
}) {
  const qty = Math.max(1, Math.min(99, Math.floor(quantity ?? 1)));
  const waRequired = (game as { waRequired?: boolean }).waRequired !== false;
  const [step, setStep] = useState<Step>("form");
  const [successId, setSuccessId] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string>("");
  const [notifBusy, setNotifBusy] = useState(false);
  const [notifOn, setNotifOn] = useState(
    () =>
      pushFlagOn() &&
      typeof Notification !== "undefined" &&
      Notification.permission === "granted"
  );
  const isMobile = useIsMobile();
  const schema = useMemo(() => buildSchema(game), [game]);
  const domainGame = useMemo(() => asDomainGame(game), [game]);
  const reducedMotion = useReducedMotion();
  const { data: features } = useSiteFeatures();
  const promo = useMemo(
    () => effectivePriceForGame(product.priceIdr, features?.promos, game.id),
    [product.priceIdr, features?.promos, game.id]
  );
  const priceNow = promo.percentOff > 0 ? promo.price : product.priceIdr;

  // v1.26.0: voucher diskon — pratinjau via /api/vouchers/validate; penebusan
  // sungguhan (kuota) terjadi di server saat pesanan dibuat.
  const [voucherInput, setVoucherInput] = useState("");
  const [voucherError, setVoucherError] = useState<string | null>(null);
  const [voucherBusy, setVoucherBusy] = useState(false);
  const [appliedVoucher, setAppliedVoucher] = useState<AppliedVoucher | null>(null);
  const finalPrice = Math.max(0, priceNow - (appliedVoucher?.discount ?? 0));

  const applyVoucher = async () => {
    const code = normalizeVoucherCode(voucherInput);
    if (code.length < 3) return;
    setVoucherBusy(true);
    setVoucherError(null);
    try {
      const res = await fetch("/api/vouchers/validate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code, amount: priceNow * qty }),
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
          description: `Potongan ${formatIdr(json.data.discount ?? 0)} dari harga pesanan ini.`,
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

  const {
    register,
    handleSubmit,
    trigger,
    watch,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema) as never,
    defaultValues: {
      customerName: "",
      // v1.24.0: cukup sekali isi — kunjungan berikutnya terisi otomatis.
      customerWa: initialCustomerWa?.trim()
        ? initialCustomerWa.trim()
        : (() => {
            const stored = readStoredWa();
            return stored ? prettyWa(stored) : "";
          })(),
      note: "",
      ...Object.fromEntries(
        game.orderFields.map((f) => [f.key, initialFieldValues?.[f.key] ?? ""])
      ),
    },
  });

  // RHF watch() is incompatible with React Compiler memoization by design.
  // Live preview requires reactive form state. Safe: re-render on change.
  const values = watch();

  const message = useMemo(() => {
    try {
      // Promo aktif: harga efektif diteruskan ke template, dan catatan promo
      // ditambahkan di bawahnya agar admin bisa memverifikasi diskonnya.
      const pricedProduct: Product =
        promo.percentOff > 0
          ? { ...product, priceIdr: promo.price * qty }
          : { ...product, priceIdr: product.priceIdr * qty };
      const ctx = buildTemplateContext(
        {
          storeName: store.name,
          whatsappNumber: store.whatsappNumber,
          currency: "IDR",
          locale: "id-ID",
          maintenanceMode: false,
        },
        domainGame,
        pricedProduct,
        {
          customerName: values.customerName ?? "",
          note: values.note ?? "",
          fields: values as Record<string, string>,
        }
      );
      const rendered = renderTemplate(template, ctx);
      let out = rendered;
      if (qty > 1) out += `\nJumlah: ${qty}x`;
      if (promo.percentOff > 0) {
        out += `\nPromo aktif: ${promo.promoTitle ?? "diskon"} -${promo.percentOff}% (normal ${formatIdr(promo.base * qty)})`;
      }
      // v1.26.0: rincian voucher di pesan WA — subtotal dicoret, total bayar.
      if (appliedVoucher && appliedVoucher.discount > 0) {
        out += `\nVoucher ${appliedVoucher.code}: -${formatIdr(appliedVoucher.discount)}`;
        out += `\nTotal bayar: ${formatIdr(Math.max(0, priceNow - appliedVoucher.discount))}`;
      }
      // v1.24.0: nomor WA pembeli ikut tercantum — admin tinggal klik balas.
      const wa = values.customerWa ? normalizeBuyerWhatsApp(values.customerWa) : null;
      if (wa) out += `\nNo. WA Pembeli: ${prettyWa(wa)}`;
      return out;
    } catch (e) {
      if (e instanceof UnknownPlaceholderError) return `Template tidak valid: ${e.message}`;
      return "";
    }
  }, [store, domainGame, product, template, values, promo, appliedVoucher, priceNow]);

  const goToReview = async () => {
    const ok = await trigger();
    if (ok) {
      track("order_click");
      setStep("review");
    }
  };

  /** Buka WhatsApp — dipanggil dari klik tombol (gestur asli, anti-popup-block). */
  function openWhatsApp(finalMessage: string, orderId?: string) {
    try {
      const url = buildWhatsAppUrl(store.whatsappNumber, finalMessage);
      // open() with the "noopener" feature always returns null by spec, so
      // the popup-blocked check would misfire. Open plain, then detach the
      // opener manually for the same security property.
      const win = window.open(url, "_blank");
      if (!win) {
        // Popup blocked → surface the copy fallback explicitly (PRD §12.4).
        toast.info("Peramban memblokir WhatsApp", {
          description: "Pesan sudah disalin. Tempel manual di chat store.",
          duration: 8000,
        });
        void copyMessage(finalMessage);
        return;
      }
      try {
        win.opener = null;
      } catch {
        // Cross-origin windows may reject the assignment. Safe to ignore.
      }
      toast.success("WhatsApp dibuka", {
        description: orderId
          ? `ID Order kamu ${orderId} — simpan untuk melacak status.`
          : "Kirim pesan yang sudah disiapkan untuk menyelesaikan pesanan.",
      });
    } catch {
      toast.error("Nomor WhatsApp store tidak valid", {
        description: "Hubungi admin. Konfigurasi nomor perlu diperbaiki.",
      });
      void copyMessage(finalMessage);
    }
  }

  const submitToWhatsApp = handleSubmit(async (data) => {
    track("wa_handoff");
    // v1.24.0: simpan nomor WA (bentuk normal) — cukup sekali, kunjungan
    // berikutnya terisi otomatis + riwayat pesanan di halaman Lacak.
    const wa = data.customerWa ? normalizeBuyerWhatsApp(data.customerWa) : null;
    if (wa) storeWa(wa);
    // Pesanan terlacak (v1.6.0): buat rekaman server dulu → ID Order ikut
    // tercantum di pesan WhatsApp + notifikasi Telegram untuk admin.
    // Gagal membuat → pesanan WA tetap jalan (degrade mulus).
    let orderId: string | undefined;
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          source: "instant",
          chatToken: readOrCreateChatToken() ?? undefined,
          summary:
            qty > 1
              ? `${domainGame.name} — ${productTitle(product)} x${qty}`
              : `${domainGame.name} — ${productTitle(product)}`,
          customerName: (data.customerName ?? "").trim() || undefined,
          customerPhone: wa ?? undefined,
          // v1.26.0: voucher (bila dipakai) — total = subtotal; server
          // menghitung ulang potongan dari data voucher tersimpan.
          ...(appliedVoucher ? { voucherCode: appliedVoucher.code } : {}),
          items: [
            {
              gameName: domainGame.name,
              productName: qty > 1 ? `${productTitle(product)} x${qty}` : productTitle(product),
              price: priceNow * qty,
            },
          ],
          total: priceNow * qty,
        }),
      });
      // v1.26.0: voucher ditolak server (kuota habis / nonaktif di detik
      // terakhir) → jangan buka WA dengan harga salah; kembali ke review agar
      // pembeli bisa memperbaiki / menghapus kuponnya.
      const json = (await res.json()) as {
        ok: boolean;
        data?: { id: string };
        error?: { code?: string; message?: string };
      };
      if (!res.ok && res.status === 422 && json.error?.code === "voucher.invalid") {
        setVoucherError(json.error.message ?? "Voucher tidak lagi berlaku.");
        setAppliedVoucher(null);
        setStep("review");
        toast.error("Voucher tidak lagi berlaku", {
          description: json.error.message ?? "Hapus atau ganti kuponnya, lalu kirim lagi.",
        });
        return;
      }
      if (res.ok && json.ok && json.data?.id) orderId = json.data.id;
    } catch {
      // offline / server sibuk — WA tetap terkirim tanpa ID Order
    }

    // v1.16.0: pesanan berhasil dibuat → tampilkan langkah sukses dulu.
    // Barcode resi otomatis tersedia untuk diunduh/disimpan kodenya;
    // WhatsApp dibuka dari tombol (gestur langsung, tak terblokir popup).
    if (orderId) {
      setSuccessId(orderId);
      setSuccessMessage(`${message}\nID Order: ${orderId}`);
      setStep("success");
      return;
    }

    openWhatsApp(message);
    onDone();
  });

  async function downloadBarcode() {
    if (!successId) return;
    try {
      await downloadOrderBarcodePng(successId);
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

  async function copyMessage(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Pesan disalin", { description: "Tempel di chat WhatsApp store." });
    } catch {
      toast.error("Gagal menyalin", { description: "Salin manual dari pratinjau pesan." });
    }
  }

  const slide = reducedMotion
    ? { initial: { opacity: 1 }, animate: { opacity: 1 }, exit: { opacity: 1 } }
    : {
        initial: { opacity: 0, x: 24 },
        animate: { opacity: 1, x: 0 },
        exit: { opacity: 0, x: -24 },
      };

  return (
    <div className="mx-auto flex min-h-0 w-full max-w-lg flex-1 flex-col" data-step={step}>
      <HeaderBlock game={game} product={product} step={step} isMobile={isMobile} />

      <form onSubmit={submitToWhatsApp} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="scroll-slim min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          {/* Product summary — selalu tampil kecuali di langkah sukses. */}
          {step !== "success" ? (
            <div className="flex items-center justify-between gap-3 rounded-xl border bg-muted/40 px-4 py-3">
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {game.name}
              </p>
              <p className="truncate font-display text-base font-semibold">
                {productTitle(product)}
              </p>
              {promo.percentOff > 0 ? (
                <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <span className="rounded-full bg-primary px-1.5 py-0.5 font-mono text-[10px] font-bold tabular text-primary-foreground">
                    -{promo.percentOff}%
                  </span>
                  <span className="line-through tabular">{formatIdr(promo.base)}</span>
                  {promo.promoTitle ? (
                    <span className="flex min-w-0 items-center gap-0.5 truncate text-primary/80">
                      <TimerReset aria-hidden="true" className="h-3 w-3 shrink-0" />
                      <span className="truncate">{promo.promoTitle}</span>
                    </span>
                  ) : null}
                </p>
              ) : null}
            </div>
            <PriceTag
              value={promo.percentOff > 0 ? promo.price : product.priceIdr}
              size="lg"
              className={promo.percentOff > 0 ? "shrink-0 text-primary" : "shrink-0"}
            />
            </div>
          ) : null}

          <AnimatePresence mode="wait">
            {step === "form" ? (
              <motion.div
                key="form"
                {...slide}
                transition={{ duration: 0.22, ease: "easeOut" }}
                className="mt-4 space-y-4"
              >
                <div className="space-y-1.5">
                  <Label htmlFor="customerName">Nama Anda</Label>
                  <Input
                    id="customerName"
                    autoComplete="name"
                    placeholder="Nama yang bisa dihubungi"
                    aria-invalid={errors.customerName ? true : undefined}
                    {...register("customerName")}
                  />
                  {errors.customerName ? (
                    <p role="alert" className="text-xs text-destructive">
                      {errors.customerName.message as string}
                    </p>
                  ) : null}
                </div>

                {/* v1.24.0: nomor WA pembeli — kunci riwayat pesanan.
                    demo-v2.5: wajib bawaan untuk semua game. */}
                <div className="space-y-1.5">
                  <Label htmlFor="customerWa">
                    Nomor WhatsApp
                    <span className="ml-1.5 font-normal text-muted-foreground">
                      {waRequired ? "(wajib)" : "(opsional)"}
                    </span>
                  </Label>
                  <Input
                    id="customerWa"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="08xx-xxxx-xxxx"
                    aria-invalid={errors.customerWa ? true : undefined}
                    aria-describedby={errors.customerWa ? "customerWa-error" : "customerWa-hint"}
                    {...register("customerWa")}
                  />
                  {errors.customerWa ? (
                    <p role="alert" id="customerWa-error" className="text-xs text-destructive">
                      {errors.customerWa.message as string}
                    </p>
                  ) : (
                    <p id="customerWa-hint" className="text-xs text-muted-foreground">
                      Isi sekali — riwayat semua pesananmu bisa dibuka di halaman Lacak
                      tanpa perlu ingat ID Order.
                    </p>
                  )}
                </div>

                {game.orderFields.map((field) => (
                  <div key={field.key} className="space-y-1.5">
                    <Label htmlFor={field.key}>
                      {field.label}
                      {field.required ? (
                        <span aria-hidden="true" className="text-primary">
                          {" "}
                          *
                        </span>
                      ) : null}
                    </Label>
                    <Input
                      id={field.key}
                      inputMode={field.type === "number" ? "numeric" : "text"}
                      placeholder={field.placeholder}
                      aria-invalid={errors[field.key] ? true : undefined}
                      aria-describedby={errors[field.key] ? `${field.key}-error` : undefined}
                      {...register(field.key)}
                    />
                    {errors[field.key] ? (
                      <p role="alert" id={`${field.key}-error`} className="text-xs text-destructive">
                        {(errors[field.key]?.message as string) ?? `${field.label} tidak valid`}
                      </p>
                    ) : null}
                  </div>
                ))}

                <div className="space-y-1.5">
                  <Label htmlFor="note">Catatan (opsional)</Label>
                  <Textarea
                    id="note"
                    rows={2}
                    placeholder="Contoh: kirim sesuai jam malam saja"
                    {...register("note")}
                  />
                </div>
              </motion.div>
            ) : step === "review" ? (
              <motion.div
                key="review"
                {...slide}
                transition={{ duration: 0.22, ease: "easeOut" }}
                className="mt-4 space-y-4"
              >
                <h3 className="font-display text-sm font-semibold">Ringkasan pesanan</h3>
                <dl className="space-y-2.5 rounded-xl border bg-muted/30 p-4 text-sm">
                  <SummaryRow label="Game" value={game.name} />
                  <SummaryRow label="Produk" value={productTitle(product)} />
                  <SummaryRow label="Nama" value={values.customerName || "-"} />
                  {values.customerWa && normalizeBuyerWhatsApp(values.customerWa) ? (
                    <SummaryRow
                      label="No. WA"
                      value={prettyWa(normalizeBuyerWhatsApp(values.customerWa) as string)}
                    />
                  ) : null}
                  {game.orderFields.map((f) => (
                    <SummaryRow key={f.key} label={f.label} value={values[f.key] || "-"} />
                  ))}
                  {values.note ? <SummaryRow label="Catatan" value={values.note} /> : null}
                </dl>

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
                          id="voucher-code"
                          value={voucherInput}
                          onChange={(e) => {
                            setVoucherInput(normalizeVoucherCode(e.target.value));
                            if (voucherError) setVoucherError(null);
                          }}
                          placeholder="Kode voucher (opsional)"
                          className="pl-9 font-mono uppercase tracking-wide"
                          autoComplete="off"
                          inputMode="text"
                          aria-invalid={voucherError ? true : undefined}
                          aria-describedby={voucherError ? "voucher-code-error" : undefined}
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
                      <p role="alert" id="voucher-code-error" className="mt-1.5 text-xs text-destructive">
                        {voucherError}
                      </p>
                    ) : null}
                  </div>
                )}

                <Separator />

                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">Total pembayaran</span>
                  <span className="flex items-baseline gap-2">
                    {promo.percentOff > 0 ? (
                      <span className="text-xs text-muted-foreground line-through tabular">
                        {formatIdr(promo.base)}
                      </span>
                    ) : null}
                    {appliedVoucher ? (
                      <span className="text-xs text-muted-foreground line-through tabular">
                        {formatIdr(priceNow * qty)}
                      </span>
                    ) : null}
                    <PriceTag
                      value={finalPrice}
                      size="lg"
                      className={promo.percentOff > 0 || appliedVoucher ? "text-primary" : undefined}
                    />
                  </span>
                </div>

                <details className="group rounded-xl border bg-background/60">
                  <summary className="cursor-pointer select-none px-4 py-3 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground">
                    Lihat pesan WhatsApp yang akan terkirim
                  </summary>
                  <pre className="scroll-slim max-h-56 overflow-y-auto whitespace-pre-wrap border-t px-4 py-3 font-mono text-xs leading-relaxed text-foreground/90">
                    {message}
                  </pre>
                </details>

                <p className="flex items-center gap-2 text-xs text-muted-foreground">
                  <MessageCircle aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-wa" />
                  Pesanan dikirim ke <span className="font-mono text-foreground">{displayPhone(store.whatsappNumber)}</span>
                </p>
              </motion.div>
            ) : (
              <motion.div
                key="success"
                {...slide}
                transition={{ duration: 0.22, ease: "easeOut" }}
                className="mt-4"
              >
                <OrderSuccessBlock
                  orderId={successId}
                  onDownload={() => void downloadBarcode()}
                  onCopyCode={() =>
                    successId ? void copyMessage(successId) : undefined
                  }
                  notifOn={notifOn}
                  notifBusy={notifBusy}
                  onEnableNotifications={() => void enableOrderNotifications()}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <FooterBlock
          step={step}
          onBack={() => setStep("form")}
          onNext={goToReview}
          onCopy={() => (message ? copyMessage(message) : undefined)}
          onWhatsApp={() => {
            openWhatsApp(successMessage, successId ?? undefined);
            onDone();
          }}
          onDone={onDone}
          hasMessage={Boolean(message)}
        />
      </form>
    </div>
  );
}

/* ── langkah sukses: barcode resi otomatis dibuat (v1.16.0) ────────── */

function OrderSuccessBlock({
  orderId,
  onDownload,
  onCopyCode,
  notifOn,
  notifBusy,
  onEnableNotifications,
}: {
  orderId: string | null;
  onDownload: () => void;
  onCopyCode: () => void;
  notifOn: boolean;
  notifBusy: boolean;
  onEnableNotifications: () => void;
}) {
  if (!orderId) return null;
  return (
    <div className="flex flex-col items-center gap-4 py-2 text-center">
      <motion.span
        initial={{ scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 260, damping: 18 }}
        className="flex h-14 w-14 items-center justify-center rounded-full border border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
      >
        <CheckCheck aria-hidden="true" className="h-7 w-7" />
      </motion.span>
      <div>
        <h3 className="font-display text-lg font-semibold">Pesanan dibuat!</h3>
        <p className="mx-auto mt-1.5 max-w-[38ch] text-sm leading-relaxed text-muted-foreground">
          Barcode resi kamu sudah dibuat otomatis — unduh atau simpan
          kodenya, lalu lanjut ke WhatsApp untuk konfirmasi.
        </p>
      </div>
      <div className="w-full max-w-sm">
        <OrderBarcode orderId={orderId} barHeight={84} />
        <div className="mt-3 flex flex-col-reverse gap-2 sm:flex-row">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="flex-1 gap-2"
            onClick={onCopyCode}
          >
            <Copy aria-hidden="true" className="h-3.5 w-3.5" />
            Salin kode
          </Button>
          <Button type="button" size="sm" className="flex-1 gap-2" onClick={onDownload}>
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
      <p className="max-w-[42ch] text-[11px] leading-relaxed text-muted-foreground/80">
        Pindai barcode-nya dengan Google Lens atau kamera mana pun — resi
        pesanan ini langsung terbuka di Nexa Store.
      </p>
    </div>
  );
}

function HeaderBlock({
  game,
  product,
  step,
  isMobile,
}: {
  game: OrderGame;
  product: Product;
  step: Step;
  isMobile: boolean;
}) {
  const title =
    step === "form"
      ? "Lengkapi data pesanan"
      : step === "review"
        ? "Periksa pesanan"
        : "Pesanan dibuat";
  const description =
    step === "form"
      ? `Data akun dipakai untuk mengirim ${product.denomination} ${product.name} ke akun ${game.name} kamu.`
      : step === "review"
        ? "Pastikan data sudah benar sebelum lanjut ke WhatsApp."
        : "Barcode resi siap diunduh — lalu lanjutkan ke WhatsApp untuk konfirmasi.";

  const titleNode = (
    <>
      <GameMark name={game.name} image={game.image} size="md" className="shrink-0" />
      <span className="min-w-0 truncate">{title}</span>
    </>
  );

  if (isMobile) {
    return (
      <DrawerHeader className="flex-none border-b border-border/70 px-4 py-4 text-left">
        <DrawerTitle className="flex items-center gap-3 font-display">{titleNode}</DrawerTitle>
        <DrawerDescription className="text-balance">{description}</DrawerDescription>
      </DrawerHeader>
    );
  }

  return (
    <DialogHeader className="flex-none border-b border-border/70 px-6 py-4 text-left">
      <DialogTitle className="flex items-center gap-3 font-display">{titleNode}</DialogTitle>
      <DialogDescription className="text-balance">{description}</DialogDescription>
    </DialogHeader>
  );
}

function FooterBlock({
  step,
  onBack,
  onNext,
  onCopy,
  onWhatsApp,
  onDone,
  hasMessage,
}: {
  step: Step;
  onBack: () => void;
  onNext: () => void;
  onCopy: () => void;
  onWhatsApp: () => void;
  onDone: () => void;
  hasMessage: boolean;
}) {
  if (step === "success") {
    return (
      <div className="flex-none border-t border-border/70 bg-background/80 p-4 backdrop-blur sm:px-6">
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <Button
            type="button"
            variant="ghost"
            size="lg"
            className="text-muted-foreground sm:w-auto"
            onClick={onDone}
          >
            Tutup
          </Button>
          <Button
            type="button"
            size="lg"
            onClick={onWhatsApp}
            className="flex-1 gap-2 bg-wa font-semibold text-wa-foreground shadow-card hover:bg-wa/90"
          >
            <MessageCircle aria-hidden="true" className="h-4 w-4" />
            Lanjut ke WhatsApp
          </Button>
        </div>
      </div>
    );
  }

  if (step === "form") {
    return (
      <div className="flex-none border-t border-border/70 bg-background/80 p-4 backdrop-blur sm:px-6">
        <Button type="button" size="lg" className="w-full gap-2 font-semibold" onClick={onNext}>
          Lanjut ke ringkasan
          <ArrowRight aria-hidden="true" className="h-4 w-4" />
        </Button>
      </div>
    );
  }

  return (
    <div className="flex-none border-t border-border/70 bg-background/80 p-4 backdrop-blur sm:px-6">
      <div className="flex flex-col-reverse gap-2 sm:flex-row">
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="gap-1.5 sm:w-auto"
          onClick={onBack}
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          Kembali
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="lg"
          className="gap-1.5 text-muted-foreground sm:w-auto"
          onClick={onCopy}
          disabled={!hasMessage}
          aria-label="Salin pesan WhatsApp ke papan klip"
        >
          <Copy aria-hidden="true" className="h-4 w-4" />
          Salin pesan
        </Button>
        <Button
          type="submit"
          size="lg"
          className="flex-1 gap-2 bg-wa font-semibold text-wa-foreground shadow-card hover:bg-wa/90"
        >
          <Check aria-hidden="true" className="h-4 w-4" />
          Lanjut ke WhatsApp
        </Button>
      </div>
    </div>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-right font-medium">{value}</dd>
    </div>
  );
}
