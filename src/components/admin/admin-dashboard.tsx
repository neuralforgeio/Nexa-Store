"use client";

import { useManagementCatalog, useDiagnostics, useGitStatus } from "@/lib/queries";
import { Button } from "@/components/ui/button";
import { GameMark } from "@/components/shared/game-mark";
import { LoadingState, ErrorState } from "@/components/shared/state-views";
import { cn } from "@/lib/utils";
import { formatWib } from "@/lib/format/date";
import type { Role } from "@/lib/catalog/types";
import {
  AlertTriangle,
  CheckCircle2,
  EyeOff,
  Gamepad2,
  GitBranch,
  LayoutDashboard,
  Package,
} from "lucide-react";

/** Rotasi warna kotak ikon statistik — amber, biru, ungu, hijau, oranye (mockup). */
const STAT_TONES = {
  amber: "bg-primary/15 text-primary",
  blue: "bg-info/15 text-info",
  purple: "bg-purple-500/15 text-purple-400",
  green: "bg-success/15 text-success",
  orange: "bg-orange-500/15 text-orange-400",
} as const;

type StatTone = keyof typeof STAT_TONES;

/** Tombol aksi cepat — pill gelap dengan bayangan kartu ala mockup. */
const QUICK_ACTION_BTN =
  "rounded-full border-border bg-card px-4 font-semibold shadow-card transition-shadow duration-200 hover:shadow-card-hover";

/** Admin dashboard — real catalog-derived metrics only (PRD §15). */
export function AdminDashboard({ role, onNavigate }: { role: Role; onNavigate: (hash: string) => void }) {
  const { data, isPending, isError, refetch } = useManagementCatalog(true);
  const { data: diagnostics } = useDiagnostics(role === "DEVELOPER");
  const { data: git } = useGitStatus(role === "DEVELOPER");

  if (isPending) return <LoadingState label="Memuat ringkasan store…" />;
  if (isError || !data) {
    return (
      <ErrorState
        title="Data tidak dapat dimuat"
        action={<Button size="sm" variant="outline" onClick={() => refetch()}>Coba lagi</Button>}
      />
    );
  }

  const activeGames = data.games.filter((g) => g.enabled).length;
  const activeProducts = data.products.filter((p) => p.enabled).length;
  const disabledProducts = data.products.filter((p) => !p.enabled).length;
  const gamesWithoutFields = data.games.filter((g) => g.orderFieldSchema.length === 0);
  const warnings: string[] = [];
  if (gamesWithoutFields.length > 0) {
    warnings.push(
      `${gamesWithoutFields.length} game tanpa field pesanan: ${gamesWithoutFields.map((g) => g.name).join(", ")}`
    );
  }
  const zeroPriceActive = data.products.filter((p) => p.enabled && p.priceIdr <= 0);
  if (zeroPriceActive.length > 0) {
    warnings.push(`${zeroPriceActive.length} produk aktif tanpa harga valid`);
  }

  return (
    <div className="space-y-8">
      <header>
        <span className="pill-amber inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wide">
          <LayoutDashboard aria-hidden="true" className="h-3 w-3" />
          Admin
        </span>
        <h1 className="mt-3 text-xl font-extrabold tracking-tight">Ringkasan store</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Status operasional dari data katalog saat ini, bukan analitik.
        </p>
      </header>

      <section aria-label="Status store" className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        <Metric icon={Gamepad2} label="Game aktif" value={activeGames} tone="amber" />
        <Metric icon={Package} label="Produk aktif" value={activeProducts} tone="blue" />
        <Metric icon={EyeOff} label="Produk nonaktif" value={disabledProducts} tone="purple" />
        <Metric
          icon={AlertTriangle}
          label="Peringatan konfigurasi"
          value={warnings.length}
          tone={warnings.length > 0 ? "orange" : "green"}
        />
      </section>

      {warnings.length > 0 ? (
        <section aria-label="Peringatan konfigurasi" className="surface-card rounded-2xl border border-primary/25 p-5 shadow-card">
          <p className="flex items-center gap-2.5 text-sm font-bold">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
              <AlertTriangle aria-hidden="true" className="h-4 w-4" />
            </span>
            Perlu perhatian
          </p>
          <ul className="mt-3 space-y-1.5 text-sm text-muted-foreground">
            {warnings.map((w) => (
              <li key={w} className="flex items-start gap-2.5">
                <span aria-hidden="true" className="mt-[9px] h-1 w-1 shrink-0 rounded-full bg-primary/70" />
                {w}
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <section aria-label="Status validasi" className="flex items-center gap-2 text-sm text-muted-foreground">
          <CheckCircle2 aria-hidden="true" className="h-4 w-4 text-success" />
          Konfigurasi katalog tidak menunjukkan masalah.
        </section>
      )}

      <section aria-label="Aksi cepat">
        <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-muted-foreground/80">Aksi cepat</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="outline" size="sm" className={QUICK_ACTION_BTN} onClick={() => onNavigate("/admin/products")}>
            Kelola produk
          </Button>
          <Button variant="outline" size="sm" className={QUICK_ACTION_BTN} onClick={() => onNavigate("/admin/games")}>
            Kelola game
          </Button>
          <Button variant="outline" size="sm" className={QUICK_ACTION_BTN} onClick={() => onNavigate("/admin/promo")}>
            Event promo
          </Button>
          <Button variant="outline" size="sm" className={QUICK_ACTION_BTN} onClick={() => onNavigate("/admin/voucher")}>
            Voucher
          </Button>
          <Button variant="outline" size="sm" className={QUICK_ACTION_BTN} onClick={() => onNavigate("/admin/banner")}>
            Banner pengumuman
          </Button>
          <Button variant="outline" size="sm" className={QUICK_ACTION_BTN} onClick={() => onNavigate("/admin/chat")}>
            Balas obrolan
          </Button>
          <Button variant="outline" size="sm" className={QUICK_ACTION_BTN} onClick={() => onNavigate("/admin/settings")}>
            Pengaturan store
          </Button>
          <Button variant="outline" size="sm" className={QUICK_ACTION_BTN} onClick={() => onNavigate("/")}>
            Lihat storefront
          </Button>
        </div>
      </section>

      <section aria-label="Game terpopuler berdasarkan jumlah produk" className="section-line pt-6">
        <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-muted-foreground/80">
          Game dengan produk terbanyak
        </h2>
        <ul className="surface-card mt-3 divide-y divide-border/60 rounded-2xl border border-border px-5 shadow-card">
          {[...data.games]
            .sort((a, b) => {
              const count = (id: string) => data.products.filter((p) => p.gameId === id && p.enabled).length;
              return count(b.id) - count(a.id);
            })
            .slice(0, 5)
            .map((g) => {
              const count = data.products.filter((p) => p.gameId === g.id && p.enabled).length;
              return (
                <li key={g.id} className="flex items-center gap-3 py-3">
                  <GameMark name={g.name} image={g.image} size="sm" />
                  <span className="text-sm font-medium">{g.name}</span>
                  {!g.enabled ? <span className="text-xs text-muted-foreground">(nonaktif)</span> : null}
                  <span className="ml-auto font-mono text-xs tabular text-muted-foreground">{count} produk aktif</span>
                </li>
              );
            })}
        </ul>
      </section>

      {role === "DEVELOPER" ? (
        <section aria-label="Status sinkronisasi" className="section-line pt-6">
          <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-muted-foreground/80">
            Status sinkronisasi
          </h2>
          <div className="surface-card mt-3 space-y-2 rounded-2xl border border-border p-5 text-sm text-muted-foreground shadow-card">
            <p className="flex items-center gap-2">
              <GitBranch aria-hidden="true" className="h-4 w-4" />
              Mode: <span className="font-mono text-foreground">{data.adapter}</span> · revisi{" "}
              <span className="font-mono text-foreground">{data.revision.slice(0, 16)}</span>
            </p>
            {git?.history?.[0] ? (
              <p>
                Commit terakhir: <span className="font-mono text-foreground">{git.history[0].message}</span>
                {git.history[0].at ? ` · ${formatWib(new Date(git.history[0].at))}` : ""}
              </p>
            ) : null}
            {diagnostics && !diagnostics.validation.ok ? (
              <p className="text-destructive">
                Validasi data menemukan {diagnostics.validation.issues.length} masalah. Lihat Diagnostics.
              </p>
            ) : null}
          </div>
        </section>
      ) : null}
    </div>
  );
}

function Metric({
  icon: Icon,
  label,
  value,
  tone = "amber",
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: number;
  tone?: StatTone;
}) {
  return (
    <div className="surface-card rounded-2xl border border-border p-5 shadow-card">
      <span
        className={cn(
          "flex h-11 w-11 items-center justify-center rounded-xl",
          STAT_TONES[tone]
        )}
      >
        <Icon aria-hidden="true" className="h-5 w-5" />
      </span>
      <p
        className={cn(
          "mt-4 text-2xl font-extrabold leading-none tabular",
          tone === "orange" && value > 0 && "text-orange-400"
        )}
      >
        {value}
      </p>
      <p className="mt-1.5 text-xs text-muted-foreground">{label}</p>
    </div>
  );
}
