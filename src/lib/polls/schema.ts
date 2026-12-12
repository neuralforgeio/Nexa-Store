import { z } from "zod";

/**
 * Polling (demo-v2.2) — data/store/polls.json.
 * Poll aktif tampil sebagai toast di tengah-atas storefront; pilihan A-E,
 * media gambar/video opsional (bisa di-fullscreen), durasi max 3 minggu.
 * Poll yang lewat batas waktu terkunci dan masuk riwayat (hasil % terlihat
 * di dashboard). Satu suara per perangkat (hash token voter).
 */

export const POLL_MAX_OPTIONS = 5;
export const POLL_MIN_OPTIONS = 2;

/** Durasi polling dalam menit — max 3 minggu (30.240 menit). */
export const POLL_MAX_MINUTES = 3 * 7 * 24 * 60;

export const POLL_DURATIONS = [
  { minutes: 15, label: "15 menit" },
  { minutes: 30, label: "30 menit" },
  { minutes: 60, label: "1 jam" },
  { minutes: 360, label: "6 jam" },
  { minutes: 1440, label: "24 jam" },
  { minutes: 3 * 1440, label: "3 hari" },
  { minutes: 7 * 1440, label: "1 minggu" },
  { minutes: 14 * 1440, label: "2 minggu" },
  { minutes: 21 * 1440, label: "3 minggu" },
] as const;

const mediaRefine = {
  refine: (v: string) =>
    /^https?:\/\/\S+/i.test(v) ||
    /^data:image\/(?:png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(v) ||
    /^data:video\/(?:mp4|webm|quicktime);base64,[A-Za-z0-9+/=]+$/i.test(v),
  message: "Media harus gambar/video (data URI atau URL http(s)).",
};

export const pollMediaSchema = z.object({
  type: z.enum(["image", "video"]),
  data: z.string().min(8).max(5_500_000).refine(mediaRefine.refine, { message: mediaRefine.message }),
});

export const pollRecordSchema = z.object({
  id: z.string().regex(/^pol_[a-z0-9]+$/),
  question: z.string().trim().min(3).max(180),
  /** Pilihan A..E (index 0 = A). */
  options: z.array(z.string().trim().min(1).max(60)).min(POLL_MIN_OPTIONS).max(POLL_MAX_OPTIONS),
  media: pollMediaSchema.nullable(),
  createdAt: z.string().datetime(),
  endsAt: z.string().datetime(),
  /** Jumlah suara per index pilihan. */
  votes: z.array(z.number().int().min(0)),
  /** Hash SHA-256 token voter — anti suara ganda. */
  voterHashes: z.array(z.string().regex(/^[a-f0-9]{64}$/)).max(50_000),
  createdBy: z.string().min(1),
});

export const pollsFileSchema = z.object({
  polls: z.array(pollRecordSchema).max(200),
});

export type PollMedia = z.infer<typeof pollMediaSchema>;
export type PollRecord = z.infer<typeof pollRecordSchema>;
export type PollsFile = z.infer<typeof pollsFileSchema>;

export const EMPTY_POLLS: PollsFile = { polls: [] };

/** Bentuk publik — tanpa voterHashes; suara per pilihan ikut (transparan). */
export type PublicPoll = {
  id: string;
  question: string;
  options: string[];
  media: PollMedia | null;
  createdAt: string;
  endsAt: string;
  votes: number[];
  totalVotes: number;
};

export function toPublicPoll(p: PollRecord): PublicPoll {
  return {
    id: p.id,
    question: p.question,
    options: p.options,
    media: p.media,
    createdAt: p.createdAt,
    endsAt: p.endsAt,
    votes: p.votes,
    totalVotes: p.votes.reduce((a, b) => a + b, 0),
  };
}

export function parsePolls(raw: unknown): PollsFile {
  const parsed = pollsFileSchema.safeParse(raw);
  if (!parsed.success) return EMPTY_POLLS;
  // votes harus sepanjang options — sinkronkan defensif.
  return {
    polls: parsed.data.polls.map((p) => ({
      ...p,
      votes: Array.from({ length: p.options.length }, (_, i) => p.votes[i] ?? 0),
    })),
  };
}
