"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/state-views";
import {
  adminPushBrowserState,
  disableAdminPush,
  enableAdminPush,
  readAdminToken,
} from "@/lib/push/admin";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  Bell,
  BellRing,
  CheckCircle2,
  Megaphone,
  Pencil,
  Send,
  Smartphone,
  Trash2,
  TriangleAlert,
} from "lucide-react";

/**
 * Panel Admin/Developer → Notifikasi (v1.25.0).
 *
 * Dua sisi Web Push dalam satu panel:
 * 1. Perangkat pemilik — HP admin/developer berdenyut saat pengunjung
 *    membuat pesanan / mengirim obrolan. Developer mengatur sendiri dari
 *    HP-nya ("Aktifkan di perangkat ini"); admin bisa mengelola semua
 *    perangkat dari dashboard (nama, event, uji coba, hapus).
 * 2. Blast promo — kirim notifikasi ke SEMUA langganan pengunjung
 *    (tombol bel storefront / langkah sukses pesanan / halaman Lacak).
 */

type PushDevice = {
  key: string;
  name: string | null;
  at: string;
  events: { orders: boolean; chat: boolean };
  host: string;
  mine: boolean;
};

type PushStatus = {
  vapidConfigured: boolean;
  publicKeyConfigured: boolean;
  visitors: { total: number };
  deviceLimit: number;
  devices: PushDevice[];
};

const DEVICE_TIME = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Jakarta",
});

const BLAST_TITLE_MAX = 60;
const BLAST_BODY_MAX = 140;
const NAME_MAX = 40;
const URL_RE = /^\/[^\s]*$/;

export function AdminPush() {
  const qc = useQueryClient();
  const token = readAdminToken();
  const browser = useMemo(() => adminPushBrowserState(), []);
  const [errorReload, setErrorReload] = useState(0);

  const status = useQuery({
    queryKey: ["admin-push", errorReload],
    queryFn: () =>
      api.get<PushStatus>(
        "/api/developer/push" + (token ? `?token=${encodeURIComponent(token)}` : "")
      ),
    refetchInterval: 30_000,
  });

  const [deviceName, setDeviceName] = useState("");
  const [newEvents, setNewEvents] = useState({ orders: true, chat: true });
  const [enabling, setEnabling] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<PushDevice | null>(null);
  const [blast, setBlast] = useState({ title: "", body: "", url: "" });
  const [blastOpen, setBlastOpen] = useState(false);

  const data = status.data;
  const devices = data?.devices ?? [];
  const mine = devices.find((d) => d.mine) ?? null;
  const others = devices.filter((d) => !d.mine);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["admin-push"] });
  };

  // --- Aktifkan di perangkat ini (panggilan helper klien, bukan api.post) ---
  const onEnable = async () => {
    setEnabling(true);
    const res = await enableAdminPush({
      name: deviceName.trim() || undefined,
      events: newEvents,
    });
    setEnabling(false);
    if (res.result === "granted") {
      setDeviceName("");
      refresh();
      toast.success("Notifikasi aktif di perangkat ini", {
        description: "HP ini akan berdenyut saat ada pesanan atau obrolan baru.",
      });
      return;
    }
    const map: Record<string, string> = {
      denied: "Izin notifikasi ditolak browser. Ubah izin site di pengaturan browser, lalu coba lagi.",
      unsupported: "Browser ini tidak mendukung Web Push. Gunakan Chrome/Safari terbaru.",
      unconfigured: "Kunci VAPID belum terpasang di server — hubungi developer.",
      unauthorized: "Sesi berakhir — masuk ulang lalu coba lagi.",
      error: "Gagal mengaktifkan. Coba lagi sebentar.",
    };
    toast.error("Tidak bisa mengaktifkan notifikasi", {
      description: map[res.result] ?? "Terjadi kesalahan tak terduga.",
      duration: 9000,
    });
  };

  const onDisableMine = async () => {
    setEnabling(true);
    await disableAdminPush();
    setEnabling(false);
    refresh();
    toast("Notifikasi dimatikan di perangkat ini", {
      description: "Perangkat lain (bila ada) tetap aktif.",
    });
  };

  // --- Mutasi per perangkat (update event/nama, uji coba, hapus) ---
  const updateDevice = useMutation({
    mutationFn: (input: {
      key: string;
      name?: string;
      events?: Partial<{ orders: boolean; chat: boolean }>;
    }) => api.post<{ updated: boolean }>("/api/developer/push", { action: "update", ...input }),
    onSuccess: () => {
      refresh();
    },
    onError: (err) => {
      toast.error("Perubahan gagal disimpan", {
        description: err instanceof Error ? err.message : undefined,
      });
    },
  });

  const testDevice = useMutation({
    mutationFn: (key: string) =>
      api.post<{ sent: boolean }>("/api/developer/push", { action: "test", key }),
    onSuccess: () => {
      toast.success("Uji coba terkirim", {
        description: "Bila tidak muncul, cek izin notifikasi browser perangkat itu.",
      });
    },
    onError: (err) => {
      if (err instanceof ApiError && err.code === "push.device-gone") {
        toast.error("Langganan perangkat sudah tidak berlaku", {
          description: "Perangkat dihapus otomatis dari daftar.",
        });
        refresh();
        return;
      }
      toast.error("Uji coba gagal terkirim", {
        description: err instanceof Error ? err.message : undefined,
      });
    },
  });

  const removeDevice = useMutation({
    mutationFn: (key: string) =>
      api.post<{ removed: boolean }>("/api/developer/push", { action: "remove", key }),
    onSuccess: () => {
      setRemoveTarget(null);
      refresh();
      toast.success("Perangkat dihapus", { description: "Notifikasi tidak lagi terkirim ke sana." });
    },
    onError: (err) => {
      toast.error("Gagal menghapus perangkat", {
        description: err instanceof Error ? err.message : undefined,
      });
    },
  });

  // --- Blast promo ---
  const sendBlast = useMutation({
    mutationFn: () =>
      api.post<{ sent: number; gone: number; total: number; empty?: boolean }>("/api/developer/push", {
        action: "broadcast",
        title: blast.title.trim(),
        body: blast.body.trim(),
        url: blast.url.trim() || undefined,
      }),
    onSuccess: (result) => {
      setBlastOpen(false);
      if (result.empty) {
        toast.info("Belum ada penerima", {
          description: "Belum ada pengunjung yang menyalakan notifikasi. Blast tidak terkirim ke siapa pun.",
          duration: 9000,
        });
        return;
      }
      if (result.sent === 0) {
        toast.error("Blast gagal terkirim", {
          description: `Ada ${result.total} langganan tapi semua gagal terkirim. Coba beberapa saat lagi.`,
          duration: 9000,
        });
        return;
      }
      toast.success(`Blast terkirim ke ${result.sent} perangkat`, {
        description: result.gone > 0 ? `${result.gone} langganan kedaluwarsa dibersihkan otomatis.` : undefined,
      });
      setBlast({ title: "", body: "", url: "" });
    },
    onError: (err) => {
      toast.error("Blast gagal terkirim", {
        description: err instanceof Error ? err.message : undefined,
      });
    },
  });

  if (status.isPending) return <LoadingState label="Memuat status notifikasi…" />;
  if (status.isError || !data) {
    return (
      <ErrorState
        title="Status notifikasi tidak dapat dimuat"
        description="Periksa koneksi lalu coba lagi."
        action={
          <Button size="sm" variant="outline" onClick={() => setErrorReload((n) => n + 1)}>
            Coba lagi
          </Button>
        }
      />
    );
  }

  const canEnable = browser.supported && data.publicKeyConfigured;

  return (
    <div className="space-y-6">
      {/* Ringkasan status */}
      <section aria-label="Ringkasan notifikasi" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <Bell className="h-4 w-4" aria-hidden="true" /> Kunci server
          </div>
          <p className="mt-1">
            {data.vapidConfigured ? (
              <Badge variant="outline" className="border-emerald-500/40 text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> VAPID siap
              </Badge>
            ) : (
              <Badge variant="outline" className="border-rose-500/40 text-rose-700 dark:text-rose-400">
                <TriangleAlert className="h-3 w-3" aria-hidden="true" /> Belum terpasang
              </Badge>
            )}
          </p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <Smartphone className="h-4 w-4" aria-hidden="true" /> Perangkat pemilik
          </div>
          <p className="mt-1 font-display text-xl font-semibold tabular-nums">
            {devices.length}
            <span className="text-sm font-normal text-muted-foreground"> / {data.deviceLimit}</span>
          </p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <BellRing className="h-4 w-4" aria-hidden="true" /> Langganan pengunjung
          </div>
          <p className="mt-1 font-display text-xl font-semibold tabular-nums">{data.visitors.total}</p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <Megaphone className="h-4 w-4" aria-hidden="true" /> Blast promo
          </div>
          <p className="mt-1 font-display text-xl font-semibold tabular-nums">{data.visitors.total}</p>
          <p className="text-xs text-muted-foreground">penerima maksimal</p>
        </Card>
      </section>

      {/* Perangkat ini */}
      <Card>
        <CardHeader>
          <CardTitle>Perangkat ini</CardTitle>
          <CardDescription>
            Buka dashboard ini di HP admin/developer, lalu aktifkan — perangkat itu akan
            berdenyut saat pengunjung membuat pesanan atau mengirim obrolan.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!browser.supported ? (
            <p className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-sm text-amber-800 dark:text-amber-300">
              Browser ini tidak mendukung Web Push. Gunakan Chrome / Edge / Safari terbaru di HP.
            </p>
          ) : !data.publicKeyConfigured ? (
            <p className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-sm text-amber-800 dark:text-amber-300">
              Kunci publik VAPID belum terpasang di server — notifikasi tidak bisa didaftarkan.
            </p>
          ) : mine ? (
            <div className="flex flex-col gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="flex items-center gap-2 font-medium">
                  <span className="relative flex h-2 w-2" aria-hidden="true">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-60" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                  </span>
                  Notifikasi aktif di perangkat ini
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {mine.name ?? "Tanpa nama"} · terdaftar {DEVICE_TIME.format(new Date(mine.at))}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={onDisableMine}
                disabled={enabling}
                className="sm:shrink-0"
              >
                Matikan di sini
              </Button>
            </div>
          ) : browser.permission === "denied" ? (
            <p className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-sm text-amber-800 dark:text-amber-300">
              Izin notifikasi pernah ditolak di browser ini. Ubah izin untuk situs ini dari
              pengaturan browser (ikon gembok di address bar), lalu tekan aktifkan.
            </p>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="push-device-name">Nama perangkat (opsional)</Label>
                  <Input
                    id="push-device-name"
                    value={deviceName}
                    onChange={(e) => setDeviceName(e.target.value.slice(0, NAME_MAX))}
                    placeholder="mis. HP Developer"
                    maxLength={NAME_MAX}
                  />
                  <p className="text-xs text-muted-foreground">
                    {deviceName.length}/{NAME_MAX}
                  </p>
                </div>
                <div className="space-y-3 rounded-lg border p-3">
                  <p className="text-sm font-medium">Minta notifikasi untuk:</p>
                  <div className="flex items-center justify-between gap-3">
                    <Label htmlFor="ev-orders" className="text-sm font-normal">
                      Pesanan baru dibuat pengunjung
                    </Label>
                    <Switch
                      id="ev-orders"
                      checked={newEvents.orders}
                      onCheckedChange={(v) => setNewEvents((e) => ({ ...e, orders: v }))}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <Label htmlFor="ev-chat" className="text-sm font-normal">
                      Obrolan baru masuk dari pengunjung
                    </Label>
                    <Switch
                      id="ev-chat"
                      checked={newEvents.chat}
                      onCheckedChange={(v) => setNewEvents((e) => ({ ...e, chat: v }))}
                    />
                  </div>
                </div>
              </div>
              <Button onClick={onEnable} disabled={enabling || !canEnable} className="w-full sm:w-auto">
                {enabling ? "Mengaktifkan…" : "Aktifkan notifikasi di perangkat ini"}
              </Button>
            </>
          )}
        </CardContent>
      </Card>

      {/* Daftar perangkat pemilik */}
      <Card>
        <CardHeader>
          <CardTitle>Perangkat pemilik ({devices.length}/{data.deviceLimit})</CardTitle>
          <CardDescription>
            Semua perangkat yang terdaftar menerima notifikasi sesuai event yang dinyalakan.
            Uji coba mengirim satu notifikasi nyata ke perangkat itu.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {devices.length === 0 ? (
            <EmptyState
              icon={<Smartphone className="h-6 w-6" aria-hidden="true" />}
              title="Belum ada perangkat terdaftar"
              description="Aktifkan dari perangkat ini di atas, atau buka dashboard di perangkat lain dan aktifkan di sana."
            />
          ) : (
            <ul className="max-h-96 space-y-3 overflow-y-auto pr-1" aria-label="Daftar perangkat">
              {[mine, ...others].filter((d): d is PushDevice => d !== null).map((d) => (
                <DeviceRow
                  key={d.key}
                  device={d}
                  busy={updateDevice.isPending || testDevice.isPending || removeDevice.isPending}
                  onUpdate={(patch) => updateDevice.mutate({ key: d.key, ...patch })}
                  onTest={() => testDevice.mutate(d.key)}
                  onRemove={() => setRemoveTarget(d)}
                />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Blast promo */}
      <Card>
        <CardHeader>
          <CardTitle>Blast promo</CardTitle>
          <CardDescription>
            Kirim satu notifikasi ke semua {data.visitors.total} langganan pengunjung
            (bel storefront / langkah sukses pesanan / halaman Lacak). Blast baru menggantikan
            blast lama di perangkat yang sama — tidak menumpuk.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <Label htmlFor="blast-title">Judul</Label>
              <span className="text-xs tabular-nums text-muted-foreground">
                {blast.title.length}/{BLAST_TITLE_MAX}
              </span>
            </div>
            <Input
              id="blast-title"
              value={blast.title}
              onChange={(e) => setBlast((b) => ({ ...b, title: e.target.value.slice(0, BLAST_TITLE_MAX) }))}
              placeholder="mis. Flash Sale akhir pekan!"
              maxLength={BLAST_TITLE_MAX}
            />
          </div>
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <Label htmlFor="blast-body">Isi</Label>
              <span className="text-xs tabular-nums text-muted-foreground">
                {blast.body.length}/{BLAST_BODY_MAX}
              </span>
            </div>
            <Textarea
              id="blast-body"
              value={blast.body}
              onChange={(e) => setBlast((b) => ({ ...b, body: e.target.value.slice(0, BLAST_BODY_MAX) }))}
              placeholder="mis. Diskon 20% semua diamond, sampai Minggu malam."
              maxLength={BLAST_BODY_MAX}
              rows={3}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="blast-url">Tautan saat diklik (opsional)</Label>
              <Input
                id="blast-url"
                value={blast.url}
                onChange={(e) => setBlast((b) => ({ ...b, url: e.target.value.slice(0, 200) }))}
                placeholder="/games"
                maxLength={200}
              />
              <p className="text-xs text-muted-foreground">
                Path internal diawali "/" — tautan luar tidak diizinkan.
              </p>
            </div>
            <div className="rounded-lg border p-3" aria-label="Pratinjau notifikasi">
              <p className="text-xs font-medium text-muted-foreground">Pratinjau</p>
              <div className="mt-2 flex items-start gap-2">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                  <BellRing className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">
                    {blast.title.trim() || "Judul notifikasi"}
                  </p>
                  <p className="line-clamp-2 text-sm text-muted-foreground">
                    {blast.body.trim() || "Isi notifikasi…"}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    nexastoregame.vercel.app{blast.url.trim() ? blast.url.trim() : "/"}
                  </p>
                </div>
              </div>
            </div>
          </div>
          <Button
            disabled={
              !blast.title.trim() ||
              !blast.body.trim() ||
              (blast.url.trim() !== "" && !URL_RE.test(blast.url.trim())) ||
              data.visitors.total === 0 ||
              sendBlast.isPending
            }
            onClick={() => setBlastOpen(true)}
            className="w-full sm:w-auto"
          >
            <Send className="h-4 w-4" aria-hidden="true" /> Kirim ke {data.visitors.total} perangkat
          </Button>
          {data.visitors.total === 0 && (
            <p className="text-sm text-muted-foreground">
              Belum ada pengunjung yang menyalakan notifikasi — blast belum bisa terkirim.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Konfirmasi hapus perangkat */}
      <AlertDialog open={removeTarget !== null} onOpenChange={(o) => !o && setRemoveTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus perangkat ini?</AlertDialogTitle>
            <AlertDialogDescription>
              {removeTarget?.name ?? "Perangkat tanpa nama"} tidak akan lagi menerima
              notifikasi pesanan/obrolan. Langganan browser-nya perlu diaktifkan ulang dari
              perangkat itu bila ingin kembali.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction
              className="bg-rose-600 text-white hover:bg-rose-700"
              onClick={() => removeTarget && removeDevice.mutate(removeTarget.key)}
            >
              Hapus
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Konfirmasi blast */}
      <AlertDialog open={blastOpen} onOpenChange={setBlastOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Kirim blast sekarang?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div>
                <p>
                  Notifikasi akan dikirim ke <strong>{data.visitors.total}</strong> perangkat
                  pengunjung dan tidak bisa dibatalkan setelah terkirim.
                </p>
                <Separator className="my-3" />
                <div className="space-y-1 text-sm">
                  <p>
                    <span className="text-muted-foreground">Judul:</span>{" "}
                    {blast.title.trim()}
                  </p>
                  <p>
                    <span className="text-muted-foreground">Isi:</span> {blast.body.trim()}
                  </p>
                  <p>
                    <span className="text-muted-foreground">Tautan:</span>{" "}
                    {blast.url.trim() || "/"}
                  </p>
                </div>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Periksa lagi</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => sendBlast.mutate()}
              disabled={sendBlast.isPending}
            >
              {sendBlast.isPending ? "Mengirim…" : "Ya, kirim"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** Satu baris perangkat: nama (bisa ubah), event, uji coba, hapus. */
function DeviceRow({
  device,
  busy,
  onUpdate,
  onTest,
  onRemove,
}: {
  device: PushDevice;
  busy: boolean;
  onUpdate: (patch: { name?: string; events?: Partial<{ orders: boolean; chat: boolean }> }) => void;
  onTest: () => void;
  onRemove: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [nameDraft, setNameDraft] = useState(device.name ?? "");

  const saveName = () => {
    setEditing(false);
    const next = nameDraft.trim();
    if (next !== (device.name ?? "")) onUpdate({ name: next });
  };

  return (
    <li
      className={cn(
        "rounded-lg border p-3",
        device.mine && "border-emerald-500/40 bg-emerald-500/5"
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        {editing ? (
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <Input
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value.slice(0, NAME_MAX))}
              onKeyDown={(e) => {
                if (e.key === "Enter") saveName();
                if (e.key === "Escape") {
                  setNameDraft(device.name ?? "");
                  setEditing(false);
                }
              }}
              autoFocus
              maxLength={NAME_MAX}
              className="h-8"
              aria-label="Nama perangkat"
            />
            <Button size="sm" variant="ghost" onClick={saveName} className="h-8 px-2">
              Simpan
            </Button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              setNameDraft(device.name ?? "");
              setEditing(true);
            }}
            className="group flex min-w-0 items-center gap-1.5 text-left"
            aria-label="Ubah nama perangkat"
          >
            <span className="truncate font-medium">
              {device.name || "Tanpa nama"}
            </span>
            {device.mine && (
              <Badge variant="outline" className="border-emerald-500/40 text-emerald-700 dark:text-emerald-400">
                perangkat ini
              </Badge>
            )}
            <Pencil className="h-3 w-3 shrink-0 text-muted-foreground opacity-0 transition group-hover:opacity-100" aria-hidden="true" />
          </button>
        )}
        <span className="ml-auto flex items-center gap-1">
          <Button variant="ghost" size="sm" onClick={onTest} disabled={busy} className="h-8 px-2.5">
            Uji coba
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={onRemove}
            disabled={busy}
            className="h-8 px-2.5 text-rose-600 hover:text-rose-700 dark:text-rose-400"
            aria-label={`Hapus ${device.name ?? "perangkat"}`}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </Button>
        </span>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        {device.host} · terdaftar {DEVICE_TIME.format(new Date(device.at))}
      </p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <div className="flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5">
          <Label htmlFor={`dev-orders-${device.key}`} className="text-xs font-normal">
            Pesanan baru
          </Label>
          <Switch
            id={`dev-orders-${device.key}`}
            checked={device.events.orders}
            disabled={busy}
            onCheckedChange={(v) => onUpdate({ events: { orders: v } })}
          />
        </div>
        <div className="flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5">
          <Label htmlFor={`dev-chat-${device.key}`} className="text-xs font-normal">
            Obrolan baru
          </Label>
          <Switch
            id={`dev-chat-${device.key}`}
            checked={device.events.chat}
            disabled={busy}
            onCheckedChange={(v) => onUpdate({ events: { chat: v } })}
          />
        </div>
      </div>
    </li>
  );
}
