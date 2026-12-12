import { NextRequest } from "next/server";
import { createHash } from "node:crypto";
import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api/http";
import { readFeature, updateFeature } from "@/lib/site-features/store";
import { parsePolls, toPublicPoll, type PollRecord } from "@/lib/polls/schema";

export const dynamic = "force-dynamic";

/**
 * Polling publik (demo-v2.2):
 * - GET  → poll AKTIF (belum lewat endsAt) + hasil suara transparan.
 * - POST → catat satu suara (pollId, optionIndex, voterToken); token
 *          di-hash SHA-256 sehingga satu perangkat = satu suara.
 */

const voteSchema = z.object({
  pollId: z.string().regex(/^pol_[a-z0-9]+$/),
  optionIndex: z.number().int().min(0).max(4),
  voterToken: z.string().min(8).max(128),
});

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function GET() {
  const file = parsePolls(await readFeature("polls"));
  const now = Date.now();
  const active = file.polls
    .filter((p) => Date.parse(p.endsAt) > now)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
  return jsonOk({ poll: active ? toPublicPoll(active) : null, now: new Date().toISOString() });
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "bad-request", "Permintaan tidak valid.");
  }
  const parsed = voteSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, "validation", "Data suara tidak valid.");
  }
  const { pollId, optionIndex, voterToken } = parsed.data;
  const voterHash = hashToken(voterToken);

  let outcome:
    | { ok: true; poll: PollRecord }
    | { ok: false; status: number; message: string } = {
    ok: false,
    status: 404,
    message: "Polling tidak ditemukan.",
  };

  await updateFeature("polls", "store: poll vote", (current) => {
    const file = parsePolls(current);
    const poll = file.polls.find((p) => p.id === pollId);
    if (!poll) {
      outcome = { ok: false, status: 404, message: "Polling tidak ditemukan." };
      return current;
    }
    if (Date.parse(poll.endsAt) <= Date.now()) {
      outcome = { ok: false, status: 409, message: "Polling sudah berakhir." };
      return current;
    }
    if (poll.voterHashes.includes(voterHash)) {
      // Sudah memilih — kembalikan hasil tanpa menambah suara.
      outcome = { ok: true, poll };
      return current;
    }
    const votes = [...poll.votes];
    votes[optionIndex] = (votes[optionIndex] ?? 0) + 1;
    const next: PollRecord = {
      ...poll,
      votes,
      voterHashes: [...poll.voterHashes, voterHash],
    };
    outcome = { ok: true, poll: next };
    return { polls: file.polls.map((p) => (p.id === pollId ? next : p)) };
  });

  // Cast me-reset penyempitan tipe TS (penugasan di dalam callback tidak
  // terlacak control-flow analysis).
  const result = outcome as
    | { ok: true; poll: PollRecord }
    | { ok: false; status: number; message: string };
  if (!result.ok) {
    return jsonError(result.status as 404 | 409, "poll", result.message);
  }
  return jsonOk({ poll: toPublicPoll(result.poll) });
}
