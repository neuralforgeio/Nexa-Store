"use client";

import { useDiagnostics, useGitStatus } from "@/lib/queries";
import { Button } from "@/components/ui/button";
import { LoadingState, ErrorState } from "@/components/shared/state-views";
import { cn } from "@/lib/utils";
import { formatWib } from "@/lib/format/date";
import type { Role } from "@/lib/catalog/types";
import {
  Activity,
  AlarmClock,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Database,
  GitBranch,
  KeyRound,
  Power,
  Rocket,
  Server,
  ShieldCheck,
  Tag,
} from "lucide-react";

/** Rotasi warna kotak ikon — amber, biru, ungu, hijau, oranye (mockup). */
const STAT_TONES = {
  amber: "bg-primary/15 text-primary",
  blue: "bg-info/15 text-info",
  purple: "bg-purple-500/15 text-purple-400",
  green: "bg-success/15 text-success",
  orange: "bg-orange-500/15 text-orange-400",
} as const;

type StatTone = keyof typeof STAT_TONES;

const TOOL_TONES: StatTone[] = ["amber", "blue", "purple", "green", "orange"];

/** Developer dashboard: engineering overview + tool entry points. */
export function DevDashboard({ role, onNavigate }: { role: Role; onNavigate: (hash: string) => void }) {
  const { data, isPending, isError, refetch } = useDiagnostics(true);
  const git = useGitStatus(true);

  if (isPending) return <LoadingState label="Memuat status sistem…" />;
  if (isError || !data) {
    return (
      <ErrorState
        title="Status tidak dapat dimuat"
        action={<Button size="sm" variant="outline" onClick={() => refetch()}>Coba lagi</Button>}
      />
    );
  }

  // Section bersama (promo/banner/chat/reports) ada di panel admin — tidak
  // diulang di sini supaya tidak dobel (v1.6.0).
  const tools = [
    { hash: "/dev/access", icon: KeyRound, title: "Akses", desc: "Kontrol akses Admin: blokir atau buka kembali login Admin." },
    { hash: "/dev/control", icon: Power, title: "Kontrol Situs", desc: "Lockdown total atau per-route, dan mode pemeliharaan situs." },
    { hash: "/dev/analytics", icon: BarChart3, title: "Analitik", desc: "Pengunjung live, views, halaman populer, sumber trafik, perangkat." },
    { hash: "/dev/schedule", icon: AlarmClock, title: "Tugas Terjadwal", desc: "Otomasi berwaktu: gate, promo, banner, dan pengingat Telegram." },
    { hash: "/dev/git", icon: GitBranch, title: "Git Sync", desc: "Status penyimpanan, riwayat commit, validasi, dan restore berorientasi inspeksi." },
    { hash: "/dev/data", icon: Database, title: "Data Inspector", desc: "Berkas kanonik ternormalisasi. Telusuri, filter, salin, ekspor." },
    { hash: "/dev/diagnostics", icon: Activity, title: "Diagnostics", desc: "Konfigurasi lingkungan, kesehatan penyimpanan, dan laporan validasi." },
    { hash: "/dev/deployment", icon: Rocket, title: "Deployment", desc: "Referensi commit vs deployment. Tanpa klaim palsu." },
  ];

  return (
    <div className="space-y-8">
      <header>
        <span className="pill-amber inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wide">
          <ShieldCheck aria-hidden="true" className="h-3 w-3" />
          Developer
        </span>
        <h1 className="mt-3 text-xl font-extrabold tracking-tight">Developer</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Perkakas teknis di atas kemampuan Admin. Batas peran ditegakkan di server.
        </p>
      </header>

      <section aria-label="Status sistem" className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        <Stat icon={Tag} label="Versi aplikasi" value={data.app.version} tone="amber" mono />
        <Stat icon={Database} label="Mode penyimpanan" value={data.runtime.persistenceMode} tone="blue" mono />
        <Stat icon={Server} label="Lingkungan" value={data.runtime.nodeEnv} tone="purple" mono />
        <Stat
          icon={data.validation.ok ? CheckCircle2 : AlertTriangle}
          label="Masalah validasi"
          value={String(data.validation.issues.length)}
          tone={data.validation.ok ? "green" : "orange"}
          mono
        />
      </section>

      <section aria-label="Alat developer">
        <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-muted-foreground/80">
          Alat
        </h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 sm:gap-4">
          {tools.map((tool, i) => (
            <button
              key={tool.hash}
              type="button"
              onClick={() => onNavigate(tool.hash)}
              className="surface-card group rounded-2xl border border-border p-5 text-left shadow-card transition-all duration-200 hover:border-primary/40 hover:shadow-card-hover focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <span
                className={cn(
                  "flex h-11 w-11 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-105",
                  STAT_TONES[TOOL_TONES[i % TOOL_TONES.length]]
                )}
              >
                <tool.icon aria-hidden="true" className="h-5 w-5" />
              </span>
              <p className="mt-3.5 text-sm font-bold">{tool.title}</p>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{tool.desc}</p>
            </button>
          ))}
        </div>
      </section>

      <section aria-label="Revisi terakhir" className="section-line pt-6">
        <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-muted-foreground/80">
          Revisi terakhir
        </h2>
        <div className="surface-card mt-3 space-y-1.5 rounded-2xl border border-border p-5 text-sm text-muted-foreground shadow-card">
          <p>
            Revisi konten: <span className="font-mono text-foreground">{data.repository.revision?.slice(0, 16) ?? "—"}</span>
          </p>
          {git.data?.history?.[0] ? (
            <p>
              Commit terakhir: <span className="font-mono text-foreground">{git.data.history[0].message}</span>
              {git.data.history[0].at ? ` · ${formatWib(new Date(git.data.history[0].at))}` : ""}
            </p>
          ) : null}
          <p>
            Kesehatan penyimpanan:{" "}
            <span className={data.repository.health.ok ? "text-success" : "text-destructive"}>
              {data.repository.health.detail}
            </span>
          </p>
        </div>
      </section>
    </div>
  );
}

function Stat({
  icon: Icon,
  label,
  value,
  mono,
  tone = "amber",
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  mono?: boolean;
  tone?: StatTone;
}) {
  return (
    <div className="surface-card rounded-2xl border border-border p-5 shadow-card">
      <span className={cn("flex h-11 w-11 items-center justify-center rounded-xl", STAT_TONES[tone])}>
        <Icon aria-hidden="true" className="h-5 w-5" />
      </span>
      <p
        className={cn(
          "mt-4 break-words text-2xl font-extrabold leading-tight tracking-tight",
          mono && "font-mono",
          tone === "orange" && "text-orange-400"
        )}
      >
        {value}
      </p>
      <p className="mt-1.5 text-xs text-muted-foreground">{label}</p>
    </div>
  );
}
