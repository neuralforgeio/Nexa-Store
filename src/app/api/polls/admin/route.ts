import { NextRequest } from "next/server";
import { z } from "zod";
import { jsonError, jsonOk, requireCapability, getSession } from "@/lib/api/http";
import { newId, readFeature, updateFeature } from "@/lib/site-features/store";
import {
  POLL_MAX_MINUTES,
  POLL_MAX_OPTIONS,
  POLL_MIN_OPTIONS,
  parsePolls,
  pollMediaSchema,
  toPublicPoll,
  type PollRecord,
} from "@/lib/polls/schema";

export const dynamic = "force-dynamic";

/**
 * Polling — konsol admin/developer (demo-v2.2):
 * - GET    → semua poll (aktif + riwayat) lengkap dengan hasil.
 * - POST   → buat poll (pertanyaan, pilihan A-E, media opsional, durasi ≤ 3 minggu).
 * - DELETE → hapus SATU riwayat (?id=) atau SEMUA riwayat yang sudah selesai
 *            (?all=1). Poll yang masih berjalan tidak bisa dihapus (terkunci).
 */

const createSchema = z.object({
  question: z.string().trim().min(3).max(180),
  options: z
    .array(z.string().trim().min(1).max(60))
    .min(POLL_MIN_OPTIONS)
    .max(POLL_MAX_OPTIONS),
  media: pollMediaSchema.nullable().optional(),
  durationMinutes: z.number().int().min(1).max(POLL_MAX_MINUTES),
});

export async function GET(req: NextRequest) {
  const denied = await requireCapability(req, "polls.manage");
  if (denied) return denied;
  const file = parsePolls(await readFeature("polls"));
  const now = Date.now();
  const polls = [...file.polls].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return jsonOk({
    polls: polls.map((p) => ({ ...toPublicPoll(p), ended: Date.parse(p.endsAt) <= now })),
    now: new Date().toISOString(),
  });
}

export async function POST(req: NextRequest) {
  const denied = await requireCapability(req, "polls.manage");
  if (denied) return denied;
  const session = getSession(req);
  if (!session.email) return jsonError(401, "unauthorized", "Masuk terlebih dahulu.");

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "bad-request", "Permintaan tidak valid.");
  }
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, "validation", "Data polling tidak valid — periksa pertanyaan, pilihan, dan durasi.");
  }
  const { question, options, media, durationMinutes } = parsed.data;
  // Pilihan ganda identik tidak masuk akal untuk hasil polling.
  if (new Set(options.map((o) => o.toLowerCase())).size !== options.length) {
    return jsonError(400, "validation", "Pilihan polling tidak boleh sama.");
  }
  const now = new Date();
  const record: PollRecord = {
    id: newId("pol"),
    question,
    options,
    media: media ?? null,
    createdAt: now.toISOString(),
    endsAt: new Date(now.getTime() + durationMinutes * 60_000).toISOString(),
    votes: options.map(() => 0),
    voterHashes: [],
    createdBy: session.email,
  };

  await updateFeature("polls", "store: poll create", (current) => {
    const file = parsePolls(current);
    return { polls: [record, ...file.polls].slice(0, 200) };
  });

  return jsonOk({ poll: toPublicPoll(record) });
}

export async function DELETE(req: NextRequest) {
  const denied = await requireCapability(req, "polls.manage");
  if (denied) return denied;
  const params = req.nextUrl.searchParams;
  const id = params.get("id");
  const all = params.get("all") === "1";
  if (!id && !all) {
    return jsonError(400, "validation", "Sebutkan id polling atau all=1.");
  }

  let removed = 0;
  let notFound = false;
  let activeBlocked = false;
  await updateFeature("polls", "store: poll delete", (current) => {
    const file = parsePolls(current);
    const now = Date.now();
    const isEnded = (p: PollRecord) => Date.parse(p.endsAt) <= now;
    if (all) {
      removed = file.polls.filter((p) => isEnded(p)).length;
      return { polls: file.polls.filter((p) => !isEnded(p)) };
    }
    const target = file.polls.find((p) => p.id === id);
    if (!target) {
      notFound = true;
      return current;
    }
    if (!isEnded(target)) {
      activeBlocked = true;
      return current;
    }
    removed = 1;
    return { polls: file.polls.filter((p) => p.id !== id) };
  });

  if (notFound) return jsonError(404, "not-found", "Polling tidak ditemukan.");
  if (activeBlocked) {
    return jsonError(409, "poll-active", "Polling yang masih berjalan tidak bisa dihapus.");
  }
  return jsonOk({ removed });
}
