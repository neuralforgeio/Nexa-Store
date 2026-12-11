"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { track } from "@/lib/analytics/tracker";
import { formatIdr } from "@/lib/format/idr";
import { normalizeBuyerWhatsApp, prettyWa, readStoredWa } from "@/lib/format/phone";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Bug,
  CheckCircle2,
  ChevronRight,
  Flag,
  Lightbulb,
  Loader2,
  Paperclip,
  ReceiptText,
  Send,
  TrendingUp,
  Wallet,
  X,
} from "lucide-react";

/**
 * Laporan Transaksi (demo-v2) — riwayat transaksi per nomor WhatsApp dalam
 * satu tempat: statistik ringkas + grafik harian, persis mockup. Pencarian
 * memakai endpoint publik /api/orders/track?wa= (read-only).
 *
 * Formulir laporan bug/saran (v1.6.0) tetap tersedia lewat dialog
 * "Kirim Laporan Bug / Saran".
 */

type OrderStatus = "pending" | "processing" | "success" | "cancel";

type WaOrderRow = {
  id: string;
  summary: string;
  source: "instant" | "cart";
  total: number;
  status: OrderStatus;
  statusUpdatedAt: string | null;
  createdAt: string;
};

const PERIODS = [
  { value: "30", label: "30 Hari Terakhir", days: 30 },
  { value: "90", label: "90 Hari Terakhir", days: 90 },
  { value: "365", label: "1 Tahun Terakhir", days: 365 },
] as const;

function formatShortDate(iso: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Jakarta",
  }).format(new Date(iso));
}

export function ReportsView() {
  const reducedMotion = useReducedMotion();
  const [waQuery, setWaQuery] = useState(() => {
    const stored = readStoredWa();
    return stored ? prettyWa(stored) : "";
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<WaOrderRow[] | null>(null);
  const [searched, setSearched] = useState<string | null>(null);
  const [period, setPeriod] = useState<(typeof PERIODS)[number]["value"]>("30");
  const [reportOpen, setReportOpen] = useState(false);

  // Auto-fetch saat nomor tersimpan dari kunjungan sebelumnya.
  useEffect(() => {
    const stored = readStoredWa();
    if (stored) void fetchWa(prettyWa(stored));
    // Hanya saat kunjungan pertama.
  }, []);

  async function fetchWa(target?: string) {
    const raw = (target ?? waQuery).trim();
    if (!raw) return;
    const wa = normalizeBuyerWhatsApp(raw);
    if (!wa) {
      setError("Nomor WhatsApp tidak dikenali — contoh: 0812-3456-7890.");
      return;
    }
    setLoading(true);
    setError(null);
    setRows(null);
    setSearched(prettyWa(wa));
    try {
      track("order_track_wa");
      const res = await fetch(`/api/orders/track?wa=${encodeURIComponent(wa)}`);
      const json = (await res.json()) as {
        ok: boolean;
        data?: { orders: WaOrderRow[] };
        error?: { message: string };
      };
      if (!res.ok || !json.ok || !json.data) {
        throw new Error(json.error?.message ?? "Gagal memuat riwayat transaksi.");
      }
      setRows(json.data.orders);
    } catch (e) {
      const err = e as Error;
      setError(
        err.name === "TypeError"
          ? "Koneksi ke server terputus. Periksa internetmu, lalu coba lagi."
          : err.message
      );
    } finally {
      setLoading(false);
    }
  }

  const stats = useMemo(() => {
    if (!rows) return null;
    const days = PERIODS.find((p) => p.value === period)?.days ?? 30;
    const cutoff = Date.now() - days * 86_400_000;
    const inPeriod = rows.filter((r) => new Date(r.createdAt).getTime() >= cutoff);
    const valid = inPeriod.filter((r) => r.status !== "cancel");
    const total = valid.reduce((sum, r) => sum + r.total, 0);
    // Titik grafik: total pengeluaran per hari.
    const byDay = new Map<string, number>();
    for (const r of valid) {
      const key = formatShortDate(r.createdAt);
      byDay.set(key, (byDay.get(key) ?? 0) + r.total);
    }
    const points = [...byDay.entries()]
      .map(([date, value]) => ({ date, value }))
      .reverse()
      .slice(-14);
    return {
      count: valid.length,
      total,
      average: valid.length > 0 ? Math.round(total / valid.length) : 0,
      points,
    };
  }, [rows, period]);

  return (
    <main id="main" className="mx-auto w-full max-w-[1400px] px-4 pb-20 pt-10 sm:px-6 sm:pt-12">
      {/* Heading — pill badge kuning + judul + pemilih periode ala mockup. */}
      <motion.header
        initial={reducedMotion ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: "easeOut" }}
        className="flex flex-wrap items-end justify-between gap-4"
      >
        <div>
          <span className="pill-amber inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wide">
            <Flag aria-hidden="true" className="h-3 w-3" />
            Laporan
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-[32px]">
            Laporan Transaksi
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Riwayat transaksi Anda dalam satu tempat.
          </p>
        </div>
        {rows ? (
          <Select value={period} onValueChange={(v) => setPeriod(v as typeof period)}>
            <SelectTrigger aria-label="Pilih rentang waktu" className="h-11 w-48 rounded-xl border-border bg-card font-semibold shadow-card">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PERIODS.map((p) => (
                <SelectItem key={p.value} value={p.value}>
                  {p.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
      </motion.header>

      {/* Pencarian nomor WA — sumber data laporan. */}
      <motion.div
        initial={reducedMotion ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, delay: 0.05, ease: "easeOut" }}
        className="mt-7"
      >
        <form
          role="search"
          aria-label="Riwayat transaksi dengan nomor WhatsApp"
          onSubmit={(e) => {
            e.preventDefault();
            void fetchWa();
          }}
          className="flex max-w-2xl flex-col gap-3 sm:flex-row sm:items-center"
        >
          <Input
            value={waQuery}
            onChange={(e) => {
              setWaQuery(e.target.value);
              if (error) setError(null);
            }}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="Masukkan nomor WhatsApp…"
            aria-label="Nomor WhatsApp"
            className="h-12 rounded-xl border-border bg-card font-mono text-sm shadow-card"
          />
          <Button
            type="submit"
            disabled={loading || !waQuery.trim()}
            className="h-12 gap-2 rounded-xl px-6 font-bold text-primary-foreground shadow-[0_8px_28px_-8px_rgba(245,179,1,0.55)] hover:shadow-[0_10px_36px_-8px_rgba(245,179,1,0.7)]"
          >
            {loading ? (
              <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
            ) : (
              <ReceiptText aria-hidden="true" className="h-4 w-4" />
            )}
            {loading ? "Memuat…" : "Tampilkan"}
          </Button>
        </form>
        {error ? (
          <p role="alert" className="mt-3 max-w-2xl text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </motion.div>

      {/* Statistik + grafik — tampil setelah data dimuat. */}
      {loading ? (
        <div className="mt-10 grid gap-4 sm:grid-cols-3" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="surface-card h-24 animate-pulse rounded-2xl border border-border" />
          ))}
        </div>
      ) : stats ? (
        <>
          <section aria-label="Ringkasan transaksi" className="mt-10 grid gap-4 sm:grid-cols-3">
            <StatCard
              Icon={ReceiptText}
              iconClass="bg-primary/15 text-primary"
              label="Total Transaksi"
              value={String(stats.count)}
              delay={0}
            />
            <StatCard
              Icon={Wallet}
              iconClass="bg-info/15 text-info"
              label="Total Pengeluaran"
              value={formatIdr(stats.total)}
              delay={0.07}
            />
            <StatCard
              Icon={TrendingUp}
              iconClass="bg-violet-500/15 text-violet-400"
              label="Rata-rata / Transaksi"
              value={formatIdr(stats.average)}
              delay={0.14}
            />
          </section>

          <section
            aria-labelledby="chart-heading"
            className="surface-card mt-5 rounded-2xl border border-border p-5 shadow-card sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="chart-heading" className="text-base font-bold tracking-tight">
                Grafik Transaksi
              </h2>
              <p className="font-mono text-[11px] tabular text-muted-foreground">
                {searched} · {PERIODS.find((p) => p.value === period)?.label}
              </p>
            </div>
            {stats.points.length === 0 ? (
              <p className="mt-6 rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                Belum ada transaksi pada rentang waktu ini.
              </p>
            ) : (
              <div className="mt-4 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={stats.points} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="goldFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#f5b301" stopOpacity={0.32} />
                        <stop offset="100%" stopColor="#f5b301" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="#1c2740" strokeDasharray="4 6" vertical={false} />
                    <XAxis
                      dataKey="date"
                      tick={{ fill: "#98a4bc", fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      tick={{ fill: "#98a4bc", fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(v: number) =>
                        v >= 1_000_000 ? `${v / 1_000_000}jt` : v >= 1000 ? `${v / 1000}rb` : String(v)
                      }
                      width={44}
                    />
                    <Tooltip
                      contentStyle={{
                        background: "#101828",
                        border: "1px solid #1c2740",
                        borderRadius: 12,
                        color: "#f6f8fb",
                        fontSize: 12,
                      }}
                      formatter={(value: number) => [formatIdr(value), "Pengeluaran"]}
                      labelStyle={{ color: "#98a4bc", fontSize: 11 }}
                    />
                    <Area
                      type="monotone"
                      dataKey="value"
                      stroke="#f5b301"
                      strokeWidth={2.5}
                      fill="url(#goldFill)"
                      dot={{ r: 3.5, fill: "#f5b301", strokeWidth: 0 }}
                      activeDot={{ r: 5, fill: "#f5b301", strokeWidth: 0 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          {/* Daftar transaksi ringkas. */}
          <section aria-label="Daftar transaksi" className="surface-card mt-5 overflow-hidden rounded-2xl border border-border shadow-card">
            <div className="flex items-center justify-between gap-2 border-b border-border/70 px-5 py-3.5">
              <h2 className="text-sm font-bold">Riwayat Transaksi</h2>
              <p className="font-mono text-[11px] tabular text-muted-foreground">
                {rows?.length ?? 0} pesanan
              </p>
            </div>
            <ul>
              {(rows ?? []).slice(0, 10).map((r) => (
                <li
                  key={r.id}
                  className="flex items-center gap-3 border-b border-border/60 px-5 py-3.5 text-sm last:border-b-0"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{r.summary}</span>
                    <span className="mt-0.5 block font-mono text-[11px] tabular text-muted-foreground">
                      {r.id} · {formatShortDate(r.createdAt)}
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-xs font-semibold tabular">
                    {formatIdr(r.total)}
                  </span>
                  <ChevronRight
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0 text-muted-foreground/50"
                  />
                </li>
              ))}
            </ul>
          </section>
        </>
      ) : !loading && !error ? (
        <motion.div
          initial={reducedMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.1, ease: "easeOut" }}
          className="surface-card mt-10 rounded-2xl border border-border p-8 text-center shadow-card"
        >
          <ReceiptText aria-hidden="true" className="mx-auto h-8 w-8 text-muted-foreground/50" />
          <p className="mt-3 text-sm font-bold">Lihat riwayat transaksimu</p>
          <p className="mx-auto mt-1.5 max-w-md text-[13px] leading-relaxed text-muted-foreground">
            Masukkan nomor WhatsApp yang kamu pakai saat checkout — semua pesanan
            nomor itu tampil di sini lengkap dengan grafiknya.
          </p>
        </motion.div>
      ) : null}

      {/* Akses formulir laporan bug/saran (v1.6.0). */}
      <div className="mt-8 flex justify-end">
        <Button
          variant="ghost"
          size="sm"
          className="gap-1.5 text-muted-foreground hover:text-primary"
          onClick={() => setReportOpen(true)}
        >
          <Bug aria-hidden="true" className="h-3.5 w-3.5" />
          Kirim Laporan Bug / Saran
        </Button>
      </div>

      <BugReportDialog open={reportOpen} onOpenChange={setReportOpen} />
    </main>
  );
}

function StatCard({
  Icon,
  iconClass,
  label,
  value,
  delay,
}: {
  Icon: React.ComponentType<{ className?: string }>;
  iconClass: string;
  label: string;
  value: string;
  delay: number;
}) {
  const reducedMotion = useReducedMotion();
  return (
    <motion.div
      initial={reducedMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay, ease: "easeOut" }}
      className="surface-card flex items-center gap-4 rounded-2xl border border-border p-5 shadow-card"
    >
      <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${iconClass}`}>
        <Icon className="h-5 w-5" />
      </span>
      <div className="min-w-0">
        <p className="text-[13px] text-muted-foreground">{label}</p>
        <p className="mt-0.5 truncate text-xl font-extrabold tabular">{value}</p>
      </div>
    </motion.div>
  );
}

/* ── formulir laporan bug/saran (v1.6.0) di dalam dialog ─────────────── */

const REPORT_TYPES = [
  { value: "bug", label: "Bug", desc: "Ada yang tidak berfungsi", Icon: Bug },
  { value: "feature", label: "Saran Fitur", desc: "Ide untuk store", Icon: Lightbulb },
  { value: "other", label: "Lainnya", desc: "Pesan lain untuk admin", Icon: Flag },
] as const;

const MAX_IMAGE_MB = 2.5;
const MAX_VIDEO_MB = 4;

function BugReportDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const [type, setType] = useState<"bug" | "feature" | "other">("bug");
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function submit() {
    if (text.trim().length < 10) {
      toast.error("Ceritakan lebih detail", { description: "Deskripsi minimal 10 karakter." });
      return;
    }
    setSending(true);
    try {
      const form = new FormData();
      form.set("type", type);
      if (name.trim()) form.set("name", name.trim());
      form.set("text", text.trim());
      if (file) form.set("media", file);

      const res = await fetch("/api/reports", { method: "POST", body: form });
      const json = (await res.json()) as { ok: boolean; error?: { message: string } };
      if (!res.ok || !json.ok) {
        throw new Error(json.error?.message ?? "Laporan gagal terkirim.");
      }
      track("report_submit");
      setDone(true);
    } catch (e) {
      toast.error("Laporan gagal terkirim", { description: (e as Error).message });
    } finally {
      setSending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        {done ? (
          <div className="py-6 text-center">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-success/15 text-success">
              <CheckCircle2 aria-hidden="true" className="h-8 w-8" />
            </span>
            <h2 className="mt-4 text-lg font-bold tracking-tight">Laporan terkirim!</h2>
            <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-muted-foreground">
              Terima kasih. Laporanmu sudah diteruskan ke admin.
            </p>
            <Button className="mt-6 rounded-xl font-bold text-primary-foreground" onClick={() => onOpenChange(false)}>
              Selesai
            </Button>
          </div>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Kirim Laporan Bug / Saran</DialogTitle>
              <DialogDescription>
                Bug, saran fitur, atau pesan lain — diteruskan ke admin.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-5">
              <div className="space-y-2.5">
                <Label>Jenis laporan</Label>
                <RadioGroup
                  value={type}
                  onValueChange={(v) => setType(v as typeof type)}
                  className="grid gap-2.5 sm:grid-cols-3"
                >
                  {REPORT_TYPES.map((t) => (
                    <Label
                      key={t.value}
                      htmlFor={`report-type-${t.value}`}
                      className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-card/60 p-3 transition-colors has-[[data-state=checked]]:border-primary/50 has-[[data-state=checked]]:bg-primary/5"
                    >
                      <RadioGroupItem id={`report-type-${t.value}`} value={t.value} className="mt-0.5" />
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5 text-sm font-bold">
                          <t.Icon aria-hidden="true" className="h-4 w-4 text-primary" />
                          {t.label}
                        </span>
                        <span className="mt-0.5 block text-xs text-muted-foreground">{t.desc}</span>
                      </span>
                    </Label>
                  ))}
                </RadioGroup>
              </div>

              <div className="space-y-2">
                <Label htmlFor="report-name">Nama kamu (opsional)</Label>
                <Input
                  id="report-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={40}
                  placeholder="Agar admin tahu siapa yang mengirim"
                  className="h-11 rounded-xl bg-card"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="report-text">Deskripsi</Label>
                <Textarea
                  id="report-text"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  rows={5}
                  maxLength={1500}
                  placeholder="Ceritakan apa yang terjadi…"
                  className="rounded-xl bg-card"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="report-media">Lampiran (opsional)</Label>
                <input
                  ref={fileRef}
                  id="report-media"
                  type="file"
                  accept="image/*,video/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    if (!f) return;
                    const isImage = f.type.startsWith("image/");
                    const limitMb = isImage ? MAX_IMAGE_MB : MAX_VIDEO_MB;
                    if (f.size > limitMb * 1024 * 1024) {
                      toast.error(`Ukuran maksimal ${limitMb} MB.`);
                      return;
                    }
                    setFile(f);
                  }}
                />
                {file ? (
                  <div className="flex items-center gap-3 rounded-xl border border-border bg-card/60 p-3">
                    <Paperclip aria-hidden="true" className="h-4 w-4 shrink-0 text-primary" />
                    <span className="min-w-0 flex-1 truncate text-sm">{file.name}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label="Hapus lampiran"
                      className="h-8 w-8 shrink-0 p-0"
                      onClick={() => {
                        setFile(null);
                        if (fileRef.current) fileRef.current.value = "";
                      }}
                    >
                      <X aria-hidden="true" className="h-4 w-4" />
                    </Button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="flex w-full flex-col items-center gap-2 rounded-xl border border-dashed border-border bg-card/50 p-5 text-sm text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                  >
                    <Paperclip aria-hidden="true" className="h-5 w-5 text-primary" />
                    <span>
                      Sertakan tangkapan layar atau rekaman — gambar maks {MAX_IMAGE_MB} MB
                    </span>
                  </button>
                )}
              </div>

              <Button
                onClick={submit}
                disabled={sending || text.trim().length < 10}
                className="w-full gap-2 rounded-xl font-bold text-primary-foreground"
              >
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                {sending ? "Mengirim…" : "Kirim laporan"}
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
