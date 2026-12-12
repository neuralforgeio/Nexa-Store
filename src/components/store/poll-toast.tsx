"use client";

import { useState, useSyncExternalStore } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { BarChart3, Check, Loader2, Maximize2, Play, X } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { PublicPoll } from "@/lib/polls/schema";

/**
 * Toast polling (demo-v2.2) — poll aktif tampil sebagai kartu melayang di
 * tengah-atas storefront, seperti pengumuman. Pilihan A-E; media gambar/
 * video opsional yang bisa dibuka fullscreen. Satu suara per perangkat
 * (token di localStorage; server mendedupe lewat hash).
 */

const DISMISS_KEY = "nexa.poll.dismissed";
const VOTE_KEY = "nexa.poll.votes";
const TOKEN_KEY = "nexa.poll.token";

function readJson<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage penuh/diblokir — abaikan
  }
}

function voterToken(): string {
  let token = "";
  try {
    token = window.localStorage.getItem(TOKEN_KEY) ?? "";
    if (!token) {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      token = `vt_${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
      window.localStorage.setItem(TOKEN_KEY, token);
    }
  } catch {
    token = `vt_fallback_${Date.now()}`;
  }
  return token;
}

function dismissedToday(id: string): boolean {
  const map = readJson<Record<string, string>>(DISMISS_KEY);
  return map?.[id] === new Date().toISOString().slice(0, 10);
}

export function PollToast() {
  const queryClient = useQueryClient();
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );
  const [hidden, setHidden] = useState<Record<string, true>>({});
  const [fullscreen, setFullscreen] = useState(false);

  const { data } = useQuery({
    queryKey: ["active-poll"],
    queryFn: async () => {
      const res = await fetch("/api/polls");
      const json = (await res.json()) as { ok: boolean; data?: { poll: PublicPoll | null } };
      if (!json.ok || !json.data) throw new Error("gagal");
      return json.data.poll;
    },
    refetchInterval: 60_000,
    staleTime: 20_000,
    enabled: mounted,
  });

  const poll = data ?? null;
  const [myVotes, setMyVotes] = useState<Record<string, number>>(() => (mounted ? readJson<Record<string, number>>(VOTE_KEY) ?? {} : {}));
  const myChoice = poll ? myVotes[poll.id] ?? null : null;

  const vote = useMutation({
    mutationFn: async ({ id, index }: { id: string; index: number }) => {
      const res = await fetch("/api/polls", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pollId: id, optionIndex: index, voterToken: voterToken() }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: { poll: PublicPoll };
        error?: { message: string };
      };
      if (!res.ok || !json.ok || !json.data) {
        throw new Error(json.error?.message ?? "Gagal mencatat suara.");
      }
      return json.data.poll;
    },
    onMutate: ({ id, index }) => {
      setMyVotes((prev) => {
        const next = { ...prev, [id]: index };
        writeJson(VOTE_KEY, next);
        return next;
      });
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(["active-poll"], updated);
      toast.success("Suara tercatat", { description: "Terima kasih sudah ikut polling!" });
    },
    onError: (e) => {
      toast.error("Suara gagal tercatat", { description: (e as Error).message });
    },
  });

  if (!mounted || !poll || hidden[poll.id] || dismissedToday(poll.id)) return null;

  const letter = (i: number) => String.fromCharCode(65 + i);
  const dismiss = () => {
    writeJson(DISMISS_KEY, {
      ...(readJson<Record<string, string>>(DISMISS_KEY) ?? {}),
      [poll.id]: new Date().toISOString().slice(0, 10),
    });
    setHidden((prev) => ({ ...prev, [poll.id]: true }));
  };

  return (
    <>
      <motion.div
        role="status"
        aria-label="Polling"
        initial={{ opacity: 0, y: -18, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -14, scale: 0.97 }}
        transition={{ type: "spring", stiffness: 420, damping: 32 }}
        className="pointer-events-auto w-full max-w-md overflow-hidden rounded-2xl border border-primary/40 bg-card/95 shadow-2xl backdrop-blur-md"
      >
        {/* Media — klik untuk fullscreen. */}
        {poll.media ? (
          <button
            type="button"
            onClick={() => setFullscreen(true)}
            aria-label="Buka media polling fullscreen"
            className="group relative block w-full cursor-zoom-in"
          >
            {poll.media.type === "image" ? (
              <img
                src={poll.media.data}
                alt=""
                className="max-h-44 w-full object-cover"
                draggable={false}
              />
            ) : (
              <video
                src={poll.media.data}
                muted
                playsInline
                autoPlay
                loop
                className="max-h-44 w-full object-cover"
              />
            )}
            <span className="pointer-events-none absolute right-2.5 top-2.5 flex h-8 w-8 items-center justify-center rounded-full bg-background/80 text-foreground opacity-0 backdrop-blur transition-opacity group-hover:opacity-100">
              {poll.media.type === "video" ? (
                <Play aria-hidden="true" className="h-4 w-4" />
              ) : (
                <Maximize2 aria-hidden="true" className="h-4 w-4" />
              )}
            </span>
          </button>
        ) : null}

        <div className="p-4">
          <div className="flex items-start justify-between gap-3">
            <p className="flex-1 text-sm font-bold leading-snug">{poll.question}</p>
            <button
              type="button"
              onClick={dismiss}
              aria-label="Tutup polling"
              className="shrink-0 rounded-full p-1 text-muted-foreground/70 transition-colors hover:bg-accent hover:text-foreground"
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>

          {/* Pilihan A-E. */}
          <div className="mt-3 space-y-1.5">
            {poll.options.map((opt, i) => {
              const chosen = myChoice === i;
              const count = poll.votes[i] ?? 0;
              const pct = poll.totalVotes > 0 ? Math.round((count / poll.totalVotes) * 100) : 0;
              const voted = myChoice !== null;
              return (
                <button
                  key={i}
                  type="button"
                  disabled={voted || vote.isPending}
                  onClick={() => vote.mutate({ id: poll.id, index: i })}
                  className={cn(
                    "relative flex w-full items-center gap-2.5 overflow-hidden rounded-xl border px-3 py-2 text-left text-[13px] font-semibold transition-colors",
                    "focus-visible:outline-2 focus-visible:outline-ring",
                    chosen
                      ? "border-primary bg-primary text-primary-foreground"
                      : voted
                        ? "border-border bg-card text-muted-foreground"
                        : "border-border bg-card hover:border-primary/50 hover:text-primary"
                  )}
                >
                  {voted ? (
                    <span
                      aria-hidden="true"
                      className={cn(
                        "absolute inset-y-0 left-0 bg-primary/15",
                        chosen && "bg-primary/25"
                      )}
                      style={{ width: `${pct}%` }}
                    />
                  ) : null}
                  <span
                    className={cn(
                      "relative flex h-6 w-6 shrink-0 items-center justify-center rounded-md border font-mono text-[11px] font-bold",
                      chosen
                        ? "border-primary-foreground/40 bg-primary-foreground/15"
                        : "border-border bg-muted"
                    )}
                  >
                    {letter(i)}
                  </span>
                  <span className="relative flex-1 truncate">{opt}</span>
                  {voted ? (
                    <span className="relative flex shrink-0 items-center gap-1 font-mono text-[11px] tabular text-muted-foreground">
                      {chosen ? <Check aria-hidden="true" className="h-3.5 w-3.5 text-primary" /> : null}
                      {pct}%
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <p className="mt-3 flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <BarChart3 aria-hidden="true" className="h-3.5 w-3.5" />
            {poll.totalVotes} suara tercatat
            {vote.isPending ? <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" /> : null}
          </p>
        </div>
      </motion.div>

      {/* Media fullscreen — gambar atau video dengan kontrol. */}
      <Dialog open={fullscreen} onOpenChange={setFullscreen}>
        <DialogContent className="max-w-4xl border-border bg-background/95 p-2 sm:p-3">
          <DialogTitle className="sr-only">Media polling</DialogTitle>
          {poll.media?.type === "image" ? (
            <img
              src={poll.media.data}
              alt=""
              className="max-h-[88dvh] w-full rounded-xl object-contain"
              draggable={false}
            />
          ) : poll.media?.type === "video" ? (
            <video
              src={poll.media.data}
              controls
              autoPlay
              className="max-h-[88dvh] w-full rounded-xl"
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
