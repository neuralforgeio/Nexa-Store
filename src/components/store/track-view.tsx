"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { toast } from "sonner";
import { Reveal } from "@/components/shared/reveal";
import { OrderBarcode } from "@/components/store/barcode/order-barcode";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ORDER_ID_PATTERN as ID_PATTERN,
  downloadOrderBarcodePng,
  normalizeOrderId,
} from "@/lib/barcode";
import { formatIdr } from "@/lib/format/idr";
import {
  normalizeBuyerWhatsApp,
  prettyWa,
  readStoredWa,
} from "@/lib/format/phone";
import { track } from "@/lib/analytics/tracker";
import { useCatalog } from "@/lib/queries";
import { buildWhatsAppUrl } from "@/lib/whatsapp/url";
import { enablePushNotifications, pushFlagOn, readOrCreateChatToken } from "@/lib/push/client";
import {
  BellRing,
  Check,
  CheckCheck,
  ChevronRight,
  Copy,
  Download,
  Expand,
  History,
  Link2,
  Loader2,
  MessageCircle,
  Radar,
  Scissors,
  XCircle,
} from "lucide-react";

/**
 * Lacak pesanan (v1.10.0 → demo-v2) — meja resi ala mockup v2.
 *
 * Satu halaman, satu dokumen: bar pencarian membulat di atas (ID Order atau
 * nomor WA), lalu resi pesanan lengkap — kartu status dengan timeline centang
 * hijau, kartu samping ID Pesanan + barcode, dan rincian bergaya struk.
 */

type OrderStatus = "pending" | "processing" | "success" | "cancel";

type TrackedOrder = {
  id: string;
  summary: string;
  source: "instant" | "cart";
  items: Array<{ gameName: string; productName: string; price: number }>;
  total: number;
  /** v1.26.0: subtotal sebelum potongan voucher + kode yang dipakai. */
  subtotal?: number | null;
  voucher?: { code: string; label: string; discount: number } | null;
  status: OrderStatus;
  statusReason: string | null;
  statusUpdatedAt: string | null;
  createdAt: string;
  history: Array<{ status: OrderStatus; at: string; reason: string | null }>;
};

const STATUS_META: Record<
  OrderStatus,
  { label: string; step: string; tag: string; lamp: string; text: string; live: boolean }
> = {
  pending: {
    label: "Menunggu",
    step: "Pesanan Diterima",
    tag: "border-primary/40 bg-primary/10 text-primary",
    lamp: "bg-primary",
    text: "text-primary",
    live: true,
  },
  processing: {
    label: "Diproses",
    step: "Sedang Diproses",
    tag: "border-info/40 bg-info/10 text-info",
    lamp: "bg-info",
    text: "text-info",
    live: true,
  },
  success: {
    label: "Selesai",
    step: "Selesai",
    tag: "border-success/40 bg-success/10 text-success",
    lamp: "bg-success",
    text: "text-success",
    live: false,
  },
  cancel: {
    label: "Dibatalkan",
    step: "Dibatalkan",
    tag: "border-destructive/40 bg-destructive/10 text-destructive",
    lamp: "bg-destructive",
    text: "text-destructive",
    live: false,
  },
};

const STATUS_SUBLINE: Record<OrderStatus, string> = {
  pending: "Pesananmu sudah masuk antrean dan menunggu admin memproses.",
  processing: "Admin sedang mengerjakan pesananmu — halaman ini diperbarui otomatis.",
  success: "Pesanan selesai. Terima kasih sudah top up di Nexa!",
  cancel: "Pesanan ini dibatalkan. Cek keterangan admin, atau chat kalau ada yang janggal.",
};

/* ── util ──────────────────────────────────────────────────────────── */

// normalizeId & ID_PATTERN kini tinggal di @/lib/barcode (dipakai bersama
// pemindai barcode dan alur pesanan).
function barcodeBars(id: string): number[] {
  const bars: number[] = [];
  for (let i = 0; i < 44; i++) {
    const code = id.charCodeAt(i % id.length);
    bars.push(((code * 7 + i * 13) % 3) + 1);
  }
  return bars;
}

function formatWib(iso: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Jakarta",
  }).format(new Date(iso));
}

function formatDayWib(iso: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Jakarta",
  }).format(new Date(iso));
}

function timeAgo(iso: string, now: number): string {
  const s = Math.floor((now - new Date(iso).getTime()) / 1000);
  if (s < 45) return "baru saja";
  if (s < 3600) return `${Math.floor(s / 60)} menit lalu`;
  if (s < 86400) return `${Math.floor(s / 3600)} jam lalu`;
  if (s < 604800) return `${Math.floor(s / 86400)} hari lalu`;
  return formatDayWib(iso);
}

async function copyText(text: string, message: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(message);
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      toast.success(message);
    } catch {
      toast.error("Gagal menyalin — salin manual ya.");
    }
  }
}

/* ── jahitan perforasi (garis sobek khas tiket) ────────────────────── */

function Seam({ compact = false }: { compact?: boolean }) {
  return (
    <div aria-hidden="true" className="relative">
      <div className="border-t border-dashed border-border" />
      {!compact ? (
        <>
          <span className="absolute left-4 top-0 flex -translate-y-1/2 items-center bg-card px-1.5 text-muted-foreground/50">
            <Scissors className="h-3 w-3" />
          </span>
          <span className="absolute left-0 top-0 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-background [box-shadow:inset_0_0_0_1px_var(--border)]" />
          <span className="absolute right-0 top-0 h-3.5 w-3.5 translate-x-1/2 -translate-y-1/2 rounded-full bg-background [box-shadow:inset_0_0_0_1px_var(--border)]" />
        </>
      ) : (
        <>
          <span className="absolute left-0 top-0 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-background [box-shadow:inset_0_0_0_1px_var(--border)]" />
          <span className="absolute right-0 top-0 h-2.5 w-2.5 translate-x-1/2 -translate-y-1/2 rounded-full bg-background [box-shadow:inset_0_0_0_1px_var(--border)]" />
        </>
      )}
    </div>
  );
}

/* ── label mono kecil (bahasa desain situs) ────────────────────────── */

function MicroLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <p
      className={`font-mono text-[10.5px] font-semibold uppercase tracking-[0.18em] text-muted-foreground ${className ?? ""}`}
    >
      {children}
    </p>
  );
}

/* ── resi pesanan (hasil pelacakan) ────────────────────────────────── */

/** Langkah timeline berurutan — pesanan diterima → diproses → selesai. */
const STEP_PROGRESSION: ReadonlyArray<OrderStatus> = ["pending", "processing", "success"];

type TimelineStep = {
  status: OrderStatus;
  done: boolean;
  at: string | null;
  reason: string | null;
  latest: boolean;
};

function WaybillTicket({
  order,
  now,
  reducedMotion,
}: {
  order: TrackedOrder;
  now: number;
  reducedMotion: boolean;
}) {
  const meta = STATUS_META[order.status];
  const updatedAt = order.statusUpdatedAt ?? order.createdAt;
  const [zoomOpen, setZoomOpen] = useState(false);
  const [notifBusy, setNotifBusy] = useState(false);
  const [notifOn, setNotifOn] = useState(
    () =>
      pushFlagOn() &&
      typeof Notification !== "undefined" &&
      Notification.permission === "granted"
  );
  const detailsRef = useRef<HTMLDivElement | null>(null);

  /** Timeline ala mockup: langkah selesai = lingkaran hijau + centang,
   *  langkah mendatang = lingkaran redup. Stempel waktu dari data asli. */
  const steps = useMemo<TimelineStep[]>(() => {
    const entryFor = (s: OrderStatus) => order.history.find((h) => h.status === s) ?? null;
    const cancelled =
      order.status === "cancel" || order.history.some((h) => h.status === "cancel");
    const list: TimelineStep[] = [];
    for (const s of STEP_PROGRESSION) {
      if (cancelled && s === "success") continue;
      const e = entryFor(s);
      list.push({
        status: s,
        done: e !== null || s === "pending",
        at: e?.at ?? (s === "pending" ? order.createdAt : null),
        reason: e?.reason ?? null,
        latest: order.status === s,
      });
    }
    if (cancelled) {
      const c = entryFor("cancel");
      list.push({
        status: "cancel",
        done: true,
        at: c?.at ?? updatedAt,
        reason: c?.reason ?? order.statusReason,
        latest: order.status === "cancel",
      });
    }
    return list;
  }, [order, updatedAt]);

  /** v1.21.0: aktifkan notifikasi device ini + tautkan pesanan lama ke
   *  percakapan push (first-claim-wins di server). */
  async function enableNotifications() {
    if (notifBusy || notifOn) return;
    setNotifBusy(true);
    try {
      const result = await enablePushNotifications();
      if (result === "granted") {
        const chatToken = readOrCreateChatToken();
        let linked = false;
        if (chatToken) {
          try {
            const res = await fetch("/api/orders/link", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ id: order.id, chatToken }),
            });
            linked = res.ok;
          } catch {
            // best-effort — langganan tetap aktif untuk pesanan berikutnya
          }
        }
        setNotifOn(true);
        toast.success("Notifikasi pesanan aktif", {
          description: linked
            ? "Perangkat ini akan diberi tahu saat status pesanan berubah."
            : "Langganan aktif — namun pesanan ini sudah tertaut ke perangkat lain.",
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

  async function downloadBarcode() {
    try {
      await downloadOrderBarcodePng(order.id);
      toast.success("Barcode tersimpan", {
        description: "Buka gambarnya di Google Lens / pemindai mana pun untuk membuka resi ini.",
      });
    } catch {
      toast.error("Gagal membuat barcode", {
        description: "Coba lagi — atau salin ID Order di bawah ini.",
      });
    }
  }

  return (
    <motion.article
      key={order.id}
      initial={reducedMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: "easeOut" }}
      aria-label={`Resi pesanan ${order.id}`}
      className="grid gap-4 lg:grid-cols-[1.02fr_0.98fr]"
    >
      {/* ── Kartu status — timeline centang hijau ala mockup. */}
      <section
        aria-labelledby="order-status-heading"
        className="surface-card relative overflow-hidden rounded-2xl border border-border p-5 shadow-card sm:p-6"
      >
        <span aria-hidden="true" className="sparkle sparkle-anim-slow absolute right-5 top-5" />

        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h2 id="order-status-heading" className="text-base font-bold tracking-tight">
            Status Pesanan
          </h2>
          <span
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-bold uppercase tracking-wide ${meta.tag}`}
          >
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full ${meta.lamp} ${
                meta.live ? "motion-safe:animate-pulse" : ""
              }`}
            />
            {meta.label}
          </span>
        </div>

        <p className={`mt-4 text-2xl font-extrabold tracking-tight ${meta.text}`}>
          {meta.label}
        </p>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {STATUS_SUBLINE[order.status]}
        </p>
        <p className="mt-2 font-mono text-[11px] tabular text-muted-foreground">
          {timeAgo(updatedAt, now)} · {formatWib(updatedAt)} WIB
        </p>

        {order.statusReason ? (
          <div className="mt-4 rounded-xl border border-primary/25 bg-primary/[0.06] p-3.5">
            <MicroLabel className="text-primary">Keterangan admin</MicroLabel>
            <p className="mt-1.5 text-sm leading-relaxed">{order.statusReason}</p>
          </div>
        ) : null}

        <div className="mt-6 border-t border-border/70 pt-5">
          <MicroLabel>Riwayat</MicroLabel>
          <ol className="mt-4">
            {steps.map((s, i) => {
              const m = STATUS_META[s.status];
              const last = i === steps.length - 1;
              return (
                <li key={s.status} className="relative flex gap-3.5 pb-6 last:pb-0">
                  {last ? null : (
                    <span
                      aria-hidden="true"
                      className={`absolute bottom-0 left-[13.5px] top-8 w-px ${
                        s.done && s.status !== "cancel" ? "bg-success/40" : "bg-border"
                      }`}
                    />
                  )}
                  {s.done ? (
                    <span
                      className={`relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                        s.status === "cancel"
                          ? "bg-destructive text-white"
                          : "bg-success text-white shadow-[0_0_16px_-4px_rgba(34,197,94,0.55)]"
                      }`}
                    >
                      {s.status === "cancel" ? (
                        <XCircle aria-hidden="true" className="h-4 w-4" />
                      ) : (
                        <Check aria-hidden="true" className="h-3.5 w-3.5" />
                      )}
                    </span>
                  ) : (
                    <span
                      aria-hidden="true"
                      className="relative z-10 h-7 w-7 shrink-0 rounded-full border border-border bg-muted"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className={`text-sm font-bold ${s.done ? "" : "text-muted-foreground"}`}>
                        {m.step}
                      </span>
                      {s.latest ? (
                        <span className="rounded-full border border-primary/40 bg-primary/10 px-2 py-px text-[9.5px] font-bold uppercase tracking-[0.14em] text-primary">
                          Terkini
                        </span>
                      ) : null}
                    </p>
                    {s.at ? (
                      <p className="mt-0.5 font-mono text-[11px] tabular text-muted-foreground">
                        {formatWib(s.at)} WIB
                      </p>
                    ) : (
                      <p className="mt-0.5 text-[11px] text-muted-foreground/70">Menunggu…</p>
                    )}
                    {s.reason ? (
                      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{s.reason}</p>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ol>
        </div>

        <p className="mt-5 flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground/70">
          <span aria-hidden="true" className="motion-safe:animate-pulse">
            ↻
          </span>
          Diperbarui otomatis tiap 30 detik
        </p>
      </section>

      <div className="flex flex-col gap-4">
        {/* ── Kartu samping — ID pesanan ala mockup. */}
        <section
          aria-label="ID Pesanan"
          className="surface-card rounded-2xl border border-border p-5 shadow-card sm:p-6"
        >
          <MicroLabel>ID Pesanan</MicroLabel>
          <p className="mt-2 break-all font-mono text-lg font-bold tracking-[0.08em]">
            {order.id}
          </p>
          <p className="mt-1.5 text-xs text-muted-foreground">
            Dibuat {formatWib(order.createdAt)} WIB ·{" "}
            {order.source === "cart" ? "Dari keranjang" : "Pesan instan"}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5 rounded-full px-4 font-semibold"
              onClick={() =>
                detailsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
              }
            >
              Lihat Detail
              <ChevronRight aria-hidden="true" className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="gap-2 rounded-full px-4 font-semibold"
              onClick={() => void copyText(order.id, "ID Order tersalin.")}
            >
              <Copy aria-hidden="true" className="h-3.5 w-3.5" />
              Salin ID
            </Button>
          </div>
        </section>

        {/* ── Barcode — Code 128 asli yang bisa dipindai (payload: tautan
            resi ini). Ketuk untuk memperbesar & memindai dari layar. */}
        <section
          aria-label="Barcode Resi"
          className="surface-card rounded-2xl border border-border p-5 shadow-card sm:p-6"
        >
          <MicroLabel>Barcode Resi</MicroLabel>
          <button
            type="button"
            onClick={() => setZoomOpen(true)}
            aria-label="Perbesar barcode dan pindai resi"
            className="group relative mt-3 block w-full cursor-zoom-in rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <OrderBarcode
              orderId={order.id}
              className="rounded-lg transition-shadow duration-200 group-hover:shadow-[inset_0_0_0_1px_rgba(245,179,1,0.28),0_8px_24px_-12px_rgba(0,0,0,0.5)]"
            />
            <span className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-xl bg-background/0 opacity-0 transition-all duration-200 group-hover:bg-background/40 group-hover:opacity-100">
              <span className="flex items-center gap-1.5 rounded-full bg-background/85 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-foreground backdrop-blur">
                <Expand aria-hidden="true" className="h-3 w-3" />
                Perbesar
              </span>
            </span>
          </button>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              size="sm"
              className="gap-2 rounded-lg font-bold text-primary-foreground"
              onClick={() => void downloadBarcode()}
            >
              <Download aria-hidden="true" className="h-3.5 w-3.5" />
              Unduh
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="gap-2 rounded-lg font-semibold"
              onClick={() =>
                void copyText(
                  `${window.location.origin}/track?id=${encodeURIComponent(order.id)}`,
                  "Tautan resi tersalin — bisa dikirim ke mana saja."
                )
              }
            >
              <Link2 aria-hidden="true" className="h-3.5 w-3.5" />
              Tautan
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="gap-2 rounded-lg font-semibold"
              onClick={() => void enableNotifications()}
              disabled={notifBusy || notifOn}
              aria-label={
                notifOn
                  ? "Notifikasi status pesanan aktif"
                  : "Aktifkan notifikasi status pesanan"
              }
            >
              <BellRing aria-hidden="true" className="h-3.5 w-3.5" />
              {notifOn ? "Notifikasi aktif" : notifBusy ? "Mengaktifkan…" : "Notifikasikan"}
            </Button>
          </div>
        </section>
      </div>

      {/* ── Rincian — item, voucher, total (tujuan tombol "Lihat Detail"). */}
      <div
        ref={detailsRef}
        aria-labelledby="order-details-heading"
        className="surface-card scroll-mt-24 rounded-2xl border border-border p-5 shadow-card sm:p-6 lg:col-span-2"
      >
        <h2 id="order-details-heading" className="text-base font-bold tracking-tight">
          Rincian Pesanan
        </h2>
        <ul className="mt-4 space-y-3">
          {order.items.map((it, i) => (
            <li key={i} className="flex items-baseline gap-2 text-sm">
              <span className="min-w-0">
                <span className="block truncate font-semibold">{it.productName}</span>
                <span className="block text-xs text-muted-foreground">{it.gameName}</span>
              </span>
              <span aria-hidden="true" className="mb-1 flex-1 border-b border-dotted border-border" />
              <span className="shrink-0 font-mono text-xs tabular">{formatIdr(it.price)}</span>
            </li>
          ))}
        </ul>
        {/* v1.26.0: rincian voucher — subtotal dicoret, kode + potongan. */}
        {order.voucher && order.subtotal ? (
          <p className="mt-1.5 flex items-baseline gap-2 text-sm text-muted-foreground">
            Subtotal
            <span aria-hidden="true" className="mb-1 flex-1 border-b border-dotted border-border" />
            <span className="font-mono text-xs tabular line-through">{formatIdr(order.subtotal)}</span>
          </p>
        ) : null}
        {order.voucher ? (
          <p className="mt-1.5 flex items-baseline gap-2 text-sm text-primary">
            <span className="truncate font-semibold">Voucher {order.voucher.code}</span>
            <span aria-hidden="true" className="mb-1 flex-1 border-b border-dotted border-border" />
            <span className="shrink-0 font-mono text-xs font-semibold tabular">
              -{formatIdr(order.voucher.discount)}
            </span>
          </p>
        ) : null}
        <p className="mt-4 flex items-baseline gap-2 border-t border-border pt-3.5 text-sm font-bold">
          Total
          <span aria-hidden="true" className="mb-1 flex-1 border-b border-dotted border-border" />
          <span className="font-mono text-base font-bold tabular text-primary">
            {formatIdr(order.total)}
          </span>
        </p>
      </div>

      {/* dialog perbesar barcode — ukuran besar untuk dipindai perangkat lain */}
      <Dialog open={zoomOpen} onOpenChange={setZoomOpen}>
        <DialogContent
          aria-describedby="barcode-zoom-description"
          className="gap-0 p-0 sm:max-w-2xl"
        >
          <DialogHeader className="px-5 pt-5 text-left sm:px-6">
            <DialogTitle className="flex items-center gap-2">
              Barcode Pesanan
            </DialogTitle>
            <DialogDescription id="barcode-zoom-description">
              Pindai dengan Google Lens, kamera, atau pemindai barcode mana pun
              — tautan di dalamnya otomatis membuka resi pesanan ini di Nexa
              Store.
            </DialogDescription>
          </DialogHeader>
          <div className="p-5 pt-3 sm:px-6">
            <OrderBarcode orderId={order.id} barHeight={110} />
            <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row">
              <Button
                variant="outline"
                size="sm"
                className="gap-2 rounded-xl font-semibold sm:flex-1"
                onClick={() => void copyText(order.id, "ID Order tersalin.")}
              >
                <Copy aria-hidden="true" className="h-3.5 w-3.5" />
                Salin kode
              </Button>
              <Button
                size="sm"
                className="gap-2 rounded-xl font-bold text-primary-foreground sm:flex-1"
                onClick={() => void downloadBarcode()}
              >
                <Download aria-hidden="true" className="h-3.5 w-3.5" />
                Unduh barcode
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </motion.article>
  );
}

/* ── spesimen keadaan kosong (sebelum melacak) ─────────────────────── */

function SpecimenCaption({ figure, caption }: { figure: string; caption: string }) {
  return (
    <div aria-hidden="true" className="flex items-center gap-2.5">
      <span className="font-mono text-[9.5px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
        Fig. {figure} · {caption}
      </span>
      <span className="h-px flex-1 bg-border/80" />
    </div>
  );
}

function SpecimenTicket() {
  return (
    <div className="rounded-2xl border border-dashed border-border bg-card/40 p-4 sm:p-5">
      <SpecimenCaption figure="01" caption="Resi pesanan" />
      <div
        aria-hidden="true"
        className="relative mt-3.5 overflow-hidden rounded-xl border border-border bg-card"
      >
        <div className="flex items-center justify-between border-b border-border/70 px-3.5 py-2">
          <span className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            Resi
          </span>
          <span className="flex items-center gap-1.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.16em] text-primary">
            <span className="h-1.5 w-1.5 rounded-full bg-primary" />
            Menunggu
          </span>
        </div>
        <div className="px-3.5 py-3">
          <div className="flex h-5 items-stretch gap-[2px]">
            {barcodeBars("NEXA-260914-A7KP")
              .slice(0, 26)
              .map((v, i) => (
                <span
                  key={i}
                  className={`bg-foreground/70 ${i === 0 || i === 25 ? "" : "my-[15%]"}`}
                  style={{ width: v * 1.5 }}
                />
              ))}
          </div>
          <p className="mt-2 font-mono text-[12.5px] font-semibold tracking-[0.12em]">
            NEXA-260914-A7KP
          </p>
        </div>
        <Seam compact />
        <div className="px-3.5 py-3">
          <p className="flex items-baseline gap-2 text-xs">
            <span className="font-medium">86 Diamonds</span>
            <span className="mb-0.5 flex-1 border-b border-dotted border-border" />
            <span className="font-mono text-[11px] tabular">{formatIdr(19000)}</span>
          </p>
          <p className="mt-2.5 flex items-baseline gap-2 text-xs font-semibold">
            Total
            <span className="mb-0.5 flex-1 border-b border-dotted border-border" />
            <span className="font-mono text-[11px] tabular">{formatIdr(19000)}</span>
          </p>
        </div>
        <span className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 -rotate-12 text-4xl font-extrabold uppercase tracking-[0.32em] text-foreground/[0.05]">
          Contoh
        </span>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
        Begitu ID-nya ketemu, resinya tercetak seperti ini — status, rincian,
        dan riwayat dalam satu dokumen.
      </p>
    </div>
  );
}

function SpecimenChat() {
  return (
    <div className="flex flex-col rounded-2xl border border-dashed border-border bg-card/40 p-4 sm:p-5">
      <SpecimenCaption figure="02" caption="ID di chat WhatsApp" />
      <div aria-hidden="true" className="mt-3.5 flex justify-end">
        <div className="max-w-full rounded-2xl rounded-tr-md border border-wa/25 bg-wa/10 px-3.5 py-2.5">
          <p className="font-mono text-[11.5px] leading-relaxed text-foreground">
            1× 86 Diamonds · Mobile Legends
            <br />
            User ID 12345678 (Server 2142)
          </p>
          <p className="mt-1.5 flex flex-wrap items-center gap-1.5 font-mono text-[11.5px]">
            <span className="text-muted-foreground">ID</span>
            <span className="rounded border border-primary/50 bg-primary/10 px-1.5 py-0.5 font-semibold tracking-[0.08em] text-primary">
              NEXA-260914-A7KP
            </span>
          </p>
          <p className="mt-1 flex items-center justify-end gap-1.5">
            <span className="font-mono text-[10px] text-muted-foreground">14.02</span>
            <CheckCheck aria-hidden="true" className="h-3.5 w-3.5 text-wa" />
          </p>
        </div>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
        ID Order dikirim otomatis ke chat WhatsApp saat kamu membuat pesanan —
        salin, lalu tempel di bar pencarian atas.
      </p>
    </div>
  );
}

/* ── halaman ───────────────────────────────────────────────────────── */

type ErrorKind = "format" | "notfound" | "network";

const ERROR_TITLES: Record<ErrorKind, string> = {
  format: "Format ID belum pas",
  notfound: "ID tidak ditemukan",
  network: "Koneksi bermasalah",
};

/** Baris ringkasan pesanan dari lookup nomor WA (v1.24.0). */
type WaOrderRow = {
  id: string;
  summary: string;
  source: "instant" | "cart";
  total: number;
  status: OrderStatus;
  statusUpdatedAt: string | null;
  createdAt: string;
};

type TrackMode = "id" | "wa";

export function TrackView() {
  const reducedMotion = useReducedMotion();
  const { data: catalog } = useCatalog();
  const storeWhatsapp = catalog?.store.whatsappNumber ?? null;

  const [mode, setMode] = useState<TrackMode>("id");
  const [query, setQuery] = useState("");
  const [lastQuery, setLastQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [order, setOrder] = useState<TrackedOrder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorKind, setErrorKind] = useState<ErrorKind | null>(null);
  const [now, setNow] = useState(() => Date.now());

  // v1.24.0 — riwayat per nomor WA.
  const [waQuery, setWaQuery] = useState(() => {
    const stored = readStoredWa();
    return stored ? prettyWa(stored) : "";
  });
  const [waLoading, setWaLoading] = useState(false);
  const [waError, setWaError] = useState<string | null>(null);
  const [waRows, setWaRows] = useState<WaOrderRow[] | null>(null);
  const [waSearched, setWaSearched] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const orderRef = useRef<TrackedOrder | null>(null);
  useEffect(() => {
    orderRef.current = order;
  }, [order]);

  const search = useCallback(
    async (target?: string) => {
      const id = normalizeOrderId((target ?? query).trim());
      setQuery(id);
      if (!ID_PATTERN.test(id)) {
        setOrder(null);
        setLastQuery(id);
        setError(
          "ID Order terdiri dari pola NEXA-TANGGAL-KODE — contohnya NEXA-260914-A7KP. Periksa lagi ejaannya."
        );
        setErrorKind("format");
        return;
      }
      setLoading(true);
      setError(null);
      setErrorKind(null);
      setOrder(null);
      setLastQuery(id);
      setNow(Date.now());
      try {
        track("order_track");
        const res = await fetch(`/api/orders/track?id=${encodeURIComponent(id)}`);
        const json = (await res.json()) as {
          ok: boolean;
          data?: TrackedOrder;
          error?: { message: string };
        };
        if (!res.ok || !json.ok || !json.data) {
          throw Object.assign(new Error(json.error?.message ?? "Pesanan tidak ditemukan."), {
            kind: res.status === 400 ? "format" : "notfound",
          } as { kind?: ErrorKind });
        }
        setOrder(json.data);
        window.history.replaceState(null, "", `/track?id=${encodeURIComponent(id)}`);
      } catch (e) {
        const err = e as Error & { kind?: ErrorKind };
        if (err.name === "TypeError") {
          setError("Koneksi ke server terputus. Periksa internetmu, lalu coba lacak lagi.");
          setErrorKind("network");
        } else {
          setError(err.message);
          setErrorKind(err.kind ?? "notfound");
        }
      } finally {
        setLoading(false);
      }
    },
    [query]
  );

  /** v1.24.0: riwayat pesanan per nomor WA — daftar ringkasan, klik untuk resi. */
  const searchWa = useCallback(
    async (target?: string) => {
      const raw = (target ?? waQuery).trim();
      if (!raw) return;
      const wa = normalizeBuyerWhatsApp(raw);
      if (!wa) {
        setWaRows(null);
        setWaError("Nomor WhatsApp tidak dikenali — contoh: 0812-3456-7890.");
        return;
      }
      setWaLoading(true);
      setWaError(null);
      setWaRows(null);
      setWaSearched(prettyWa(wa));
      setNow(Date.now());
      try {
        track("order_track_wa");
        const res = await fetch(`/api/orders/track?wa=${encodeURIComponent(wa)}`);
        const json = (await res.json()) as {
          ok: boolean;
          data?: { orders: WaOrderRow[] };
          error?: { message: string };
        };
        if (!res.ok || !json.ok || !json.data) {
          throw new Error(json.error?.message ?? "Gagal memuat riwayat pesanan.");
        }
        setWaRows(json.data.orders);
        window.history.replaceState(null, "", `/track?wa=${encodeURIComponent(wa)}`);
      } catch (e) {
        const err = e as Error;
        setWaError(
          err.name === "TypeError"
            ? "Koneksi ke server terputus. Periksa internetmu, lalu coba lagi."
            : err.message
        );
      } finally {
        setWaLoading(false);
      }
    },
    [waQuery]
  );

  // Deep link ?id=… — resi bisa dibagikan langsung lewat tautan.
  // v1.24.0: ?wa=… — riwayat nomor WA juga bisa dibagikan.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const wa = params.get("wa");
    if (wa) {
      const norm = normalizeBuyerWhatsApp(wa);
      if (norm) {
        setMode("wa");
        setWaQuery(prettyWa(norm));
        void searchWa(prettyWa(norm));
        return;
      }
    }
    const id = params.get("id");
    if (!id) return;
    const normalized = normalizeOrderId(id);
    setQuery(normalized);
    if (ID_PATTERN.test(normalized)) void search(normalized);
    // Hanya untuk kunjungan pertama; jalan ulang malah menimpa ketikan user.
  }, []);

  // Fokus awal di desktop — halaman ini memang satu tujuan: menempel ID.
  useEffect(() => {
    if (window.matchMedia("(pointer: fine)").matches) inputRef.current?.focus();
  }, []);

  // Pembaruan otomatis tiap 30 detik selama resi terbuka (tab harus aktif).
  useEffect(() => {
    const orderId = order?.id;
    if (!orderId) return;
    const timer = window.setInterval(async () => {
      setNow(Date.now());
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch(`/api/orders/track?id=${encodeURIComponent(orderId)}`);
        const json = (await res.json()) as { ok: boolean; data?: TrackedOrder };
        if (!res.ok || !json.ok || !json.data) return;
        const next = json.data;
        const prev = orderRef.current;
        if (prev && prev.status !== next.status) {
          toast.success(`Status pesanan kini ${STATUS_META[next.status].label}.`);
        }
        setOrder(next);
      } catch {
        // Detak berikutnya mencoba lagi.
      }
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [order?.id]);

  const inputValid = ID_PATTERN.test(query);

  return (
    <main id="main" className="relative mx-auto w-full max-w-5xl px-4 pb-20 pt-10 sm:px-6 sm:pt-12">
      {/* Heading — pill badge kuning + judul + subjudul ala mockup. */}
      <motion.header
        className="relative"
        initial={reducedMotion ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: "easeOut" }}
      >
        <span
          aria-hidden="true"
          className="sparkle sparkle-anim absolute -top-2 right-1 hidden sm:block"
        />
        <span className="pill-amber inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-wide">
          <span aria-hidden="true" className="sparkle sparkle-sm" />
          Lacak
        </span>
        <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">
          Lacak Pesanan
        </h1>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
          Cek status pesanan Anda dengan mudah.
        </p>
      </motion.header>

      {/* sakelar mode lacak (v1.24.0) — ID Order atau Nomor WA */}
      <Reveal delay={0.05} className="relative">
        <div
          role="tablist"
          aria-label="Cara melacak pesanan"
          className="mt-8 inline-flex items-center gap-1 rounded-full border border-border bg-card p-1 shadow-card"
        >
          {(
            [
              { key: "id", label: "ID Order", icon: Radar },
              { key: "wa", label: "Nomor WA", icon: History },
            ] as const
          ).map(({ key, label, icon: Icon }) => {
            const active = mode === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setMode(key)}
                className={`flex items-center gap-1.5 rounded-full px-4 py-2 text-[11px] font-bold uppercase tracking-wide transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
                  active
                    ? "bg-primary text-primary-foreground shadow-[0_0_18px_-6px_rgba(245,179,1,0.6)]"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground"
                }`}
              >
                <Icon aria-hidden="true" className="h-3.5 w-3.5" />
                {label}
              </button>
            );
          })}
        </div>
      </Reveal>

      {/* bar pencarian — ID Order */}
      <Reveal delay={0.08} className="relative">
        {mode === "id" ? (
          <>
            <form
              role="search"
              aria-label="Lacak pesanan dengan ID Order"
              onSubmit={(e) => {
                e.preventDefault();
                void search();
              }}
              className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center"
            >
              <div className="relative w-full flex-1">
                <Radar
                  aria-hidden="true"
                  className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                />
                <input
                  ref={inputRef}
                  value={query}
                  onChange={(e) => {
                    setQuery(normalizeOrderId(e.target.value));
                    if (error) {
                      setError(null);
                      setErrorKind(null);
                    }
                  }}
                  placeholder="Masukkan ID Pesanan…"
                  aria-label="ID Order"
                  autoComplete="off"
                  spellCheck={false}
                  className="h-12 w-full rounded-full border border-border bg-card pl-11 pr-10 font-mono text-sm font-medium tracking-[0.06em] shadow-card outline-none transition-[border-color,box-shadow] placeholder:font-sans placeholder:font-normal placeholder:tracking-normal placeholder:text-muted-foreground/70 focus-visible:border-primary/50 focus-visible:shadow-card-hover"
                />
                {inputValid && !loading ? (
                  <Check
                    aria-hidden="true"
                    className="absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-success"
                  />
                ) : null}
                {loading ? (
                  <span
                    aria-hidden="true"
                    className="scanline absolute inset-y-0 left-0 w-1/4 rounded-full bg-gradient-to-r from-transparent via-primary/50 to-transparent"
                  />
                ) : null}
              </div>
              <Button
                type="submit"
                disabled={loading || !query.trim()}
                className="h-12 gap-2 rounded-full px-6 font-bold text-primary-foreground shadow-[0_8px_28px_-8px_rgba(245,179,1,0.55)] hover:shadow-[0_10px_36px_-8px_rgba(245,179,1,0.7)]"
              >
                {loading ? (
                  <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                ) : (
                  <Radar aria-hidden="true" className="h-4 w-4" />
                )}
                {loading ? "Memeriksa…" : "Cek Pesanan"}
                {!loading ? (
                  <kbd
                    aria-hidden="true"
                    className="hidden rounded border border-primary-foreground/30 bg-primary-foreground/10 px-1 font-mono text-[10px] sm:inline"
                  >
                    ↵
                  </kbd>
                ) : null}
              </Button>
            </form>

            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 px-1">
              <p className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
                Format <span className="font-mono text-foreground/70">NEXA-TANGGAL-KODE</span>
              </p>
              <span aria-hidden="true" className="hidden h-3 w-px bg-border sm:block" />
              <p className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
                Contoh <span className="font-mono text-foreground/70">NEXA-260914-A7KP</span>
              </p>
              <p className="ml-auto hidden text-[11px] text-muted-foreground lg:block">
                Strip dan huruf besar diisi otomatis saat kamu menempel ID.
              </p>
            </div>
          </>
        ) : (
          <>
            {/* bar pencarian — Nomor WA (v1.24.0) */}
            <form
              role="search"
              aria-label="Riwayat pesanan dengan nomor WhatsApp"
              onSubmit={(e) => {
                e.preventDefault();
                void searchWa();
              }}
              className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center"
            >
              <div className="relative w-full flex-1">
                <History
                  aria-hidden="true"
                  className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                />
                <input
                  value={waQuery}
                  onChange={(e) => {
                    setWaQuery(e.target.value);
                    if (waError) setWaError(null);
                  }}
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="Masukkan nomor WhatsApp…"
                  aria-label="Nomor WhatsApp"
                  className="h-12 w-full rounded-full border border-border bg-card pl-11 pr-4 font-mono text-sm font-medium tracking-[0.06em] shadow-card outline-none transition-[border-color,box-shadow] placeholder:font-sans placeholder:font-normal placeholder:tracking-normal placeholder:text-muted-foreground/70 focus-visible:border-primary/50 focus-visible:shadow-card-hover"
                />
                {waLoading ? (
                  <span
                    aria-hidden="true"
                    className="scanline absolute inset-y-0 left-0 w-1/4 rounded-full bg-gradient-to-r from-transparent via-primary/50 to-transparent"
                  />
                ) : null}
              </div>
              <Button
                type="submit"
                disabled={waLoading || !waQuery.trim()}
                className="h-12 gap-2 rounded-full px-6 font-bold text-primary-foreground shadow-[0_8px_28px_-8px_rgba(245,179,1,0.55)] hover:shadow-[0_10px_36px_-8px_rgba(245,179,1,0.7)]"
              >
                {waLoading ? (
                  <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                ) : (
                  <History aria-hidden="true" className="h-4 w-4" />
                )}
                {waLoading ? "Memuat" : "Riwayat"}
                {!waLoading ? (
                  <kbd
                    aria-hidden="true"
                    className="hidden rounded border border-primary-foreground/30 bg-primary-foreground/10 px-1 font-mono text-[10px] sm:inline"
                  >
                    ↵
                  </kbd>
                ) : null}
              </Button>
            </form>

            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 px-1">
              <p className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
                Nomor yang kamu isi saat checkout
              </p>
              <p className="ml-auto hidden text-[11px] text-muted-foreground lg:block">
                Semua pesanan nomor itu tampil di sini — pesanan lama (sebelum
                nomor diisi) tetap dilacak lewat ID.
              </p>
            </div>
          </>
        )}
      </Reveal>

      {/* hasil / keadaan */}
      <div aria-live="polite" className="relative">
        {mode === "id" ? (
          <>
            {error && errorKind ? (
              <div
                role="alert"
                className="mt-8 overflow-hidden rounded-2xl border border-destructive/30 bg-destructive/[0.04]"
              >
                <div className="flex items-center gap-2 border-b border-destructive/20 bg-destructive/[0.07] px-5 py-3">
                  <XCircle aria-hidden="true" className="h-4 w-4 text-destructive" />
                  <p className="text-xs font-bold uppercase tracking-[0.14em] text-destructive">
                    {ERROR_TITLES[errorKind]}
                  </p>
                </div>
                <div className="px-5 py-4">
                  <p className="text-sm leading-relaxed">{error}</p>
                  {lastQuery ? (
                    <p className="mt-2.5 font-mono text-xs text-muted-foreground">
                      Dicari: <span className="text-foreground">{lastQuery}</span>
                    </p>
                  ) : null}
                  {errorKind === "notfound" ? (
                    <ul className="mt-3 space-y-1.5 text-sm text-muted-foreground">
                      <li className="flex gap-2">
                        <span aria-hidden="true" className="text-destructive">→</span>
                        Pastikan ID sama persis dengan yang ada di chat WhatsApp pesananmu.
                      </li>
                      <li className="flex gap-2">
                        <span aria-hidden="true" className="text-destructive">→</span>
                        Pesanan baru tercatat setelah kamu mengirimnya lewat tombol pesan.
                      </li>
                    </ul>
                  ) : null}
                  {storeWhatsapp ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="mt-4 gap-2 rounded-xl font-semibold"
                      asChild
                    >
                      <a
                        href={buildWhatsAppUrl(
                          storeWhatsapp,
                          lastQuery
                            ? `Halo, saya kesulitan melacak pesanan dengan ID ${lastQuery}.`
                            : "Halo, saya mau tanya soal pesanan saya."
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <MessageCircle aria-hidden="true" className="h-4 w-4" />
                        Tanya admin
                      </a>
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : null}

            {loading ? (
              <div
                aria-hidden="true"
                className="surface-card mt-8 space-y-3 rounded-2xl border border-border p-5 shadow-card"
              >
                <div className="flex h-3 w-24 items-stretch gap-[2.5px] opacity-30">
                  {barcodeBars("NEXA-SCAN-LOADING").map((v, i) => (
                    <span key={i} className="bg-foreground/60" style={{ width: v * 2 }} />
                  ))}
                </div>
                <div className="h-5 w-56 animate-pulse rounded bg-muted" />
                <div className="h-3.5 w-72 animate-pulse rounded bg-muted" />
                <div className="mt-4 border-t border-dashed border-border" />
                <div className="h-3.5 w-full max-w-sm animate-pulse rounded bg-muted" />
                <div className="h-3.5 w-64 animate-pulse rounded bg-muted" />
              </div>
            ) : order ? (
              <div className="mt-8">
                <WaybillTicket order={order} now={now} reducedMotion={reducedMotion ?? false} />
              </div>
            ) : !error ? (
              <Reveal delay={0.1} className="mt-10">
                <div className="grid gap-4 md:grid-cols-[1.18fr_0.82fr]">
                  <SpecimenTicket />
                  <SpecimenChat />
                </div>
              </Reveal>
            ) : null}
          </>
        ) : (
          <>
            {/* ── hasil mode Nomor WA (v1.24.0) ── */}
            {waError ? (
              <div
                role="alert"
                className="mt-8 overflow-hidden rounded-2xl border border-destructive/30 bg-destructive/[0.04]"
              >
                <div className="flex items-center gap-2 border-b border-destructive/20 bg-destructive/[0.07] px-5 py-3">
                  <XCircle aria-hidden="true" className="h-4 w-4 text-destructive" />
                  <p className="text-xs font-bold uppercase tracking-[0.14em] text-destructive">
                    Nomor belum bisa dibaca
                  </p>
                </div>
                <div className="px-5 py-4">
                  <p className="text-sm leading-relaxed">{waError}</p>
                </div>
              </div>
            ) : null}

            {waLoading ? (
              <div
                aria-hidden="true"
                className="surface-card mt-8 space-y-3 rounded-2xl border border-border p-5 shadow-card"
              >
                <div className="h-4 w-40 animate-pulse rounded bg-muted" />
                <div className="h-12 w-full animate-pulse rounded-xl bg-muted" />
                <div className="h-12 w-full animate-pulse rounded-xl bg-muted" />
                <div className="h-12 w-2/3 animate-pulse rounded-xl bg-muted" />
              </div>
            ) : null}

            {!waLoading && waRows && waRows.length === 0 ? (
              <div className="surface-card mt-8 overflow-hidden rounded-2xl border border-border shadow-card">
                <div className="flex items-center gap-2 border-b border-border/70 bg-muted/30 px-5 py-3">
                  <History aria-hidden="true" className="h-4 w-4 text-muted-foreground" />
                  <p className="text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">
                    Belum ada pesanan
                  </p>
                </div>
                <div className="px-5 py-5">
                  <p className="text-sm leading-relaxed">
                    Belum ada pesanan tercatat untuk{" "}
                    <span className="font-mono text-foreground">{waSearched}</span> di sini.
                  </p>
                  <ul className="mt-3 space-y-1.5 text-sm text-muted-foreground">
                    <li className="flex gap-2">
                      <span aria-hidden="true" className="text-primary">→</span>
                      Nomor ini tercatat mulai pesanan yang mengisinya saat checkout
                      — pesanan lama tetap bisa dilacak lewat ID Order.
                    </li>
                    <li className="flex gap-2">
                      <span aria-hidden="true" className="text-primary">→</span>
                      Pastikan nomor yang dimasukkan sama dengan yang diisi saat memesan.
                    </li>
                  </ul>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="gap-2 rounded-xl font-semibold"
                      onClick={() => setMode("id")}
                    >
                      <Radar aria-hidden="true" className="h-4 w-4" />
                      Lacak dengan ID Order
                    </Button>
                    {storeWhatsapp ? (
                      <Button
                        variant="outline"
                        size="sm"
                        className="gap-2 rounded-xl font-semibold"
                        asChild
                      >
                        <a
                          href={buildWhatsAppUrl(
                            storeWhatsapp,
                            `Halo, saya kesulitan menemukan riwayat pesanan saya dengan nomor ${waSearched ?? ""}.`
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <MessageCircle aria-hidden="true" className="h-4 w-4" />
                          Tanya admin
                        </a>
                      </Button>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : null}

            {!waLoading && waRows && waRows.length > 0 ? (
              <Reveal className="surface-card mt-8 overflow-hidden rounded-2xl border border-border shadow-card">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-muted/30 px-5 py-3">
                  <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">
                    <History aria-hidden="true" className="h-4 w-4" />
                    {waRows.length} pesanan ditemukan
                  </p>
                  <p className="font-mono text-[11px] tabular text-muted-foreground">
                    {waSearched} · terbaru dulu
                  </p>
                </div>
                <div>
                  {waRows.map((r) => {
                    const m = STATUS_META[r.status];
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => {
                          setMode("id");
                          setQuery(r.id);
                          void search(r.id);
                        }}
                        className="group flex w-full items-center gap-3 border-b border-border/70 px-4 py-3.5 text-left transition-colors last:border-b-0 hover:bg-muted/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:px-5"
                      >
                        <span
                          aria-hidden="true"
                          className={`h-2 w-2 shrink-0 rounded-full ${m.lamp} ${
                            m.live ? "motion-safe:animate-pulse" : ""
                          }`}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">
                            {r.summary}
                          </span>
                          <span className="mt-0.5 block font-mono text-[11px] tabular text-muted-foreground">
                            {r.id} · {timeAgo(r.createdAt, now)}
                          </span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="block font-mono text-xs font-semibold tabular">
                            {formatIdr(r.total)}
                          </span>
                          <span
                            className={`text-[10px] font-semibold uppercase tracking-[0.12em] ${m.text}`}
                          >
                            {m.label}
                          </span>
                        </span>
                        <ChevronRight
                          aria-hidden="true"
                          className="h-4 w-4 shrink-0 text-muted-foreground/50 transition-transform group-hover:translate-x-0.5"
                        />
                      </button>
                    );
                  })}
                </div>
                <div className="border-t border-border/70 bg-muted/20 px-5 py-3">
                  <p className="text-xs text-muted-foreground">
                    Tekan salah satu pesanan untuk membuka resi lengkapnya.
                  </p>
                </div>
              </Reveal>
            ) : null}
          </>
        )}
      </div>
    </main>
  );
}
