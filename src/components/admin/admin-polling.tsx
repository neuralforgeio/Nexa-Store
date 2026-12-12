"use client";

import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { cn } from "@/lib/utils";
import { POLL_DURATIONS, POLL_MAX_OPTIONS, type PublicPoll } from "@/lib/polls/schema";
import { Ban, Check, ImagePlus, Link2, Loader2, Trash2, Video, X } from "lucide-react";

/**
 * Konsol Polling (demo-v2.6) — admin & developer:
 * - Buat poll: pertanyaan, pilihan A-E, media gambar/video opsional,
 *   durasi (menit … maks 3 minggu).
 * - Poll berjalan: hasil live + hitung mundur — bisa DIBATALKAN (hapus
 *   permanen, tidak masuk riwayat).
 * - Riwayat: poll selesai — hapus satu atau semua, hilang selamanya.
 */

const MAX_IMAGE_MB = 2.5;
const MAX_VIDEO_MB = 4;

type AdminPoll = PublicPoll & { ended: boolean };

function formatRemaining(endsAt: string): string {
  const ms = Date.parse(endsAt) - Date.now();
  if (ms <= 0) return "selesai";
  const min = Math.floor(ms / 60_000);
  if (min < 60) return `${min} menit lagi`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours} jam lagi`;
  const days = Math.floor(hours / 24);
  return `${days} hari lagi`;
}

function formatWib(iso: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Jakarta",
  }).format(new Date(iso));
}

async function fileToDataUri(file: File, maxMb: number, kind: "image" | "video"): Promise<string> {
  if (file.size > maxMb * 1024 * 1024) {
    throw new Error(`${kind === "image" ? "Gambar" : "Video"} maksimal ${maxMb} MB.`);
  }
  if (kind === "image") {
    // Kompres gambar supaya payload ringan.
    const bitmap = await createImageBitmap(file);
    const maxSide = 1280;
    const k = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * k));
    canvas.height = Math.max(1, Math.round(bitmap.height * k));
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/webp", 0.85);
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Video tidak dapat dibaca."));
    reader.readAsDataURL(file);
  });
}

export function AdminPolling() {
  const queryClient = useQueryClient();
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState<string[]>(["", ""]);
  const [media, setMedia] = useState<{ type: "image" | "video"; data: string } | null>(null);
  const [mediaUrl, setMediaUrl] = useState("");
  const [duration, setDuration] = useState<string>("1440");
  const [deleteTarget, setDeleteTarget] = useState<AdminPoll | null>(null);
  const [deleteAll, setDeleteAll] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<AdminPoll | null>(null);
  const imgRef = useRef<HTMLInputElement>(null);
  const vidRef = useRef<HTMLInputElement>(null);

  const { data, isPending } = useQuery({
    queryKey: ["admin-polls"],
    queryFn: async () => {
      const res = await api.get<{ polls: AdminPoll[] }>("/api/polls/admin");
      return res.polls;
    },
    refetchInterval: 15_000,
  });

  const polls = data ?? [];
  const active = polls.filter((p) => !p.ended);
  const history = polls.filter((p) => p.ended);

  const create = useMutation({
    mutationFn: async () => {
      const res = await api.post<{ poll: AdminPoll }>("/api/polls/admin", {
        question: question.trim(),
        options: options.map((o) => o.trim()).filter(Boolean),
        media,
        durationMinutes: Number(duration),
      });
      return res.poll;
    },
    onSuccess: () => {
      toast.success("Polling dibuat", { description: "Langsung tampil sebagai toast di storefront." });
      setQuestion("");
      setOptions(["", ""]);
      setMedia(null);
      setMediaUrl("");
      setDuration("1440");
      void queryClient.invalidateQueries({ queryKey: ["admin-polls"] });
    },
    onError: (e) => toast.error("Gagal membuat polling", { description: (e as Error).message }),
  });

  const remove = useMutation({
    mutationFn: async (target: { id?: string; all?: boolean }) => {
      const qs = target.all ? "?all=1" : `?id=${encodeURIComponent(target.id ?? "")}`;
      const res = await api.delete<{ removed: number; cancelled: boolean }>(`/api/polls/admin${qs}`);
      return res;
    },
    onSuccess: (res) => {
      if (res.cancelled) {
        toast.success("Polling dibatalkan & dihapus", {
          description: "Polling dihapus permanen dan tidak masuk riwayat.",
        });
      } else {
        toast.success(
          res.removed > 1 ? `${res.removed} riwayat polling dihapus selamanya` : "Riwayat polling dihapus selamanya"
        );
      }
      setDeleteTarget(null);
      setDeleteAll(false);
      setCancelTarget(null);
      void queryClient.invalidateQueries({ queryKey: ["admin-polls"] });
    },
    onError: (e) => toast.error("Gagal menghapus", { description: (e as Error).message }),
  });

  const canCreate =
    question.trim().length >= 3 &&
    options.filter((o) => o.trim()).length >= 2 &&
    !create.isPending;

  return (
    <div className="space-y-6">
      {/* Buat polling. */}
      <section className="rounded-xl border bg-card p-4 shadow-card sm:p-5">
        <h2 className="text-base font-bold">Buat Polling Baru</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Polling tampil sebagai toast di tengah-atas storefront. Pilihan A-E, media opsional,
          durasi maksimal 3 minggu — setelah habis, polling terkunci dan masuk riwayat.
        </p>

        <div className="mt-4 space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="poll-question">Pertanyaan</Label>
            <Textarea
              id="poll-question"
              rows={2}
              value={question}
              maxLength={180}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Contoh: Game apa yang paling ingin kalian dapatkan diskonnya?"
            />
            <p className="text-right font-mono text-xs tabular text-muted-foreground">{question.length}/180</p>
          </div>

          {/* Media opsional. */}
          <div className="space-y-1.5">
            <Label>Media (opsional — gambar atau video)</Label>
            {media ? (
              <div className="flex items-center gap-3 rounded-xl border bg-card/60 p-3">
                {media.type === "image" ? (
                  <img src={media.data} alt="Pratinjau media" className="h-14 w-24 rounded-lg object-cover" />
                ) : (
                  <video src={media.data} muted className="h-14 w-24 rounded-lg object-cover" />
                )}
                <span className="min-w-0 flex-1 truncate text-sm">
                  {media.type === "image" ? "Gambar" : "Video"} siap dipasang
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label="Hapus media"
                  className="h-8 w-8 p-0"
                  onClick={() => setMedia(null)}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex flex-wrap gap-2">
                  <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border bg-card px-3 text-sm font-medium transition-colors hover:bg-accent">
                    <ImagePlus className="h-3.5 w-3.5" />
                    Gambar
                    <input
                      ref={imgRef}
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      aria-label="Unggah gambar polling"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (!f) return;
                        try {
                          setMedia({ type: "image", data: await fileToDataUri(f, MAX_IMAGE_MB, "image") });
                          setMediaUrl("");
                        } catch (err) {
                          toast.error((err as Error).message);
                        }
                      }}
                    />
                  </label>
                  <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border bg-card px-3 text-sm font-medium transition-colors hover:bg-accent">
                    <Video className="h-3.5 w-3.5" />
                    Video
                    <input
                      ref={vidRef}
                      type="file"
                      accept="video/*"
                      className="sr-only"
                      aria-label="Unggah video polling"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (!f) return;
                        try {
                          setMedia({ type: "video", data: await fileToDataUri(f, MAX_VIDEO_MB, "video") });
                          setMediaUrl("");
                        } catch (err) {
                          toast.error((err as Error).message);
                        }
                      }}
                    />
                  </label>
                </div>
                {/* Media via tautan — hemat penyimpanan perangkat. */}
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Link2 aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={mediaUrl}
                      onChange={(e) => setMediaUrl(e.target.value)}
                      inputMode="url"
                      spellCheck={false}
                      placeholder="Atau tempel tautan gambar/video (jpg, png, mp4, webm…)"
                      aria-label="Tautan media polling"
                      className="h-9 pl-8 text-xs"
                    />
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!/^https?:\/\/\S+$/i.test(mediaUrl.trim())}
                    onClick={() => {
                      const url = mediaUrl.trim();
                      if (!/^https?:\/\/\S+$/i.test(url)) {
                        toast.error("Tautan harus URL http(s).");
                        return;
                      }
                      const isVideo = /\.(mp4|webm|mov|m4v|ogv)(\?|#|$)/i.test(url);
                      setMedia({ type: isVideo ? "video" : "image", data: url });
                      toast.success("Tautan media terpasang", {
                        description: isVideo ? "Video" : "Gambar",
                      });
                    }}
                  >
                    Pasang tautan
                  </Button>
                </div>
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              Upload: gambar maks {MAX_IMAGE_MB} MB · video maks {MAX_VIDEO_MB} MB. Atau pakai
              tautan ( hemat penyimpanan perangkat). Pengguna bisa membuka media fullscreen.
            </p>
          </div>

          {/* Pilihan A-E. */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label>Pilihan (A-E)</Label>
              {options.length < POLL_MAX_OPTIONS ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setOptions((prev) => [...prev, ""])}
                >
                  Tambah pilihan
                </Button>
              ) : null}
            </div>
            <div className="space-y-2">
              {options.map((opt, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border bg-muted font-mono text-xs font-bold">
                    {String.fromCharCode(65 + i)}
                  </span>
                  <Input
                    value={opt}
                    maxLength={60}
                    onChange={(e) => setOptions((prev) => prev.map((o, j) => (j === i ? e.target.value : o)))}
                    placeholder={`Pilihan ${String.fromCharCode(65 + i)}`}
                    aria-label={`Pilihan ${String.fromCharCode(65 + i)}`}
                  />
                  {options.length > 2 ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={`Hapus pilihan ${String.fromCharCode(65 + i)}`}
                      className="h-8 w-8 shrink-0 p-0"
                      onClick={() => setOptions((prev) => prev.filter((_, j) => j !== i))}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  ) : null}
                </div>
              ))}
            </div>
          </div>

          {/* Durasi. */}
          <div className="space-y-1.5">
            <Label>Durasi polling</Label>
            <Select value={duration} onValueChange={setDuration}>
              <SelectTrigger className="w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {POLL_DURATIONS.map((d) => (
                  <SelectItem key={d.minutes} value={String(d.minutes)}>
                    {d.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Button onClick={() => create.mutate()} disabled={!canCreate} className="gap-2">
            {create.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            Buat Polling
          </Button>
        </div>
      </section>

      {/* Poll berjalan — bisa dibatalkan (hapus permanen, tanpa riwayat). */}
      <section className="rounded-xl border bg-card p-4 shadow-card sm:p-5">
        <h2 className="text-base font-bold">Polling Berjalan</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Batalkan polling yang berjalan — polling dihapus permanen dan tidak masuk riwayat.
        </p>
        {isPending ? (
          <p className="mt-3 text-sm text-muted-foreground">Memuat…</p>
        ) : active.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">Tidak ada polling yang berjalan.</p>
        ) : (
          <div className="mt-3 space-y-4">
            {active.map((p) => (
              <PollResult key={p.id} poll={p} onCancel={() => setCancelTarget(p)} />
            ))}
          </div>
        )}
      </section>

      {/* Riwayat. */}
      <section className="rounded-xl border bg-card p-4 shadow-card sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold">Riwayat Polling</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Polling yang sudah berakhir — dihapus berarti hilang selamanya.
            </p>
          </div>
          {history.length > 0 ? (
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5 text-destructive hover:text-destructive"
              onClick={() => setDeleteAll(true)}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Hapus semua riwayat
            </Button>
          ) : null}
        </div>
        {history.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">Belum ada riwayat polling.</p>
        ) : (
          <div className="mt-3 space-y-4">
            {history.map((p) => (
              <PollResult key={p.id} poll={p} onDelete={() => setDeleteTarget(p)} />
            ))}
          </div>
        )}
      </section>

      {/* Konfirmasi batalkan poll berjalan — hapus permanen, tanpa riwayat. */}
      <AlertDialog open={cancelTarget !== null} onOpenChange={(v) => !v && setCancelTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Batalkan polling ini?</AlertDialogTitle>
            <AlertDialogDescription>
              “{cancelTarget?.question}” akan dihapus permanen beserta seluruh suaranya dan
              tidak masuk riwayat polling.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Biarkan berjalan</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => cancelTarget && remove.mutate({ id: cancelTarget.id })}
            >
              Batalkan &amp; hapus
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Konfirmasi hapus satu. */}
      <AlertDialog open={deleteTarget !== null} onOpenChange={(v) => !v && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus riwayat polling ini?</AlertDialogTitle>
            <AlertDialogDescription>
              “{deleteTarget?.question}” — hasilnya akan dihapus permanen dan hilang selamanya.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => deleteTarget && remove.mutate({ id: deleteTarget.id })}
            >
              Hapus
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Konfirmasi hapus semua. */}
      <AlertDialog open={deleteAll} onOpenChange={setDeleteAll}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus semua riwayat polling?</AlertDialogTitle>
            <AlertDialogDescription>
              Semua polling yang sudah selesai ({history.length}) akan dihapus permanen.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => remove.mutate({ all: true })}
            >
              Hapus semua
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function PollResult({
  poll,
  onDelete,
  onCancel,
}: {
  poll: AdminPoll;
  onDelete?: () => void;
  onCancel?: () => void;
}) {
  return (
    <div className="rounded-xl border bg-background/50 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-bold leading-snug">{poll.question}</p>
          <p className="mt-1 font-mono text-[11px] tabular text-muted-foreground">
            {formatWib(poll.createdAt)} → {formatWib(poll.endsAt)}
            {!poll.ended ? ` · ${formatRemaining(poll.endsAt)}` : " · selesai"}
          </p>
        </div>
        {onCancel ? (
          <Button
            variant="outline"
            size="sm"
            className="shrink-0 gap-1.5 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
            onClick={onCancel}
          >
            <Ban className="h-3.5 w-3.5" />
            Batalkan &amp; hapus
          </Button>
        ) : null}
        {onDelete ? (
          <Button
            variant="ghost"
            size="sm"
            aria-label="Hapus riwayat polling"
            className="h-8 w-8 shrink-0 p-0 text-muted-foreground hover:text-destructive"
            onClick={onDelete}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        ) : null}
      </div>

      {poll.media ? (
        <div className="mt-2.5">
          {poll.media.type === "image" ? (
            <img src={poll.media.data} alt="" className="h-20 w-36 rounded-lg object-cover" />
          ) : (
            <video src={poll.media.data} muted className="h-20 w-36 rounded-lg object-cover" />
          )}
        </div>
      ) : null}

      <div className="mt-3 space-y-1.5">
        {poll.options.map((opt, i) => {
          const count = poll.votes[i] ?? 0;
          const pct = poll.totalVotes > 0 ? Math.round((count / poll.totalVotes) * 100) : 0;
          return (
            <div key={i}>
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium">
                  <span className="font-mono text-muted-foreground">{String.fromCharCode(65 + i)}.</span> {opt}
                </span>
                <span className="font-mono tabular text-muted-foreground">
                  {count} · {pct}%
                </span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                <div
                  className={cn("h-full rounded-full bg-primary")}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
      <p className="mt-2.5 text-xs text-muted-foreground">{poll.totalVotes} total suara</p>
    </div>
  );
}
