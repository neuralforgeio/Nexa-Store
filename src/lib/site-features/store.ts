import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { githubConfigFromEnv, type GitHubConfig } from "@/lib/catalog/repo/github";
import { circuitBreaker, CircuitOpenError } from "@/lib/circuit-breaker";
import {
  EMPTY_ANALYTICS,
  EMPTY_BANNERS,
  EMPTY_BOT_BRAIN,
  EMPTY_BOT_STATE,
  EMPTY_CHAT,
  EMPTY_ORDERS,
  EMPTY_PROMOS,
  EMPTY_PUSH_SUBS,
  EMPTY_REPORTS,
  EMPTY_SCHEDULES,
  EMPTY_TESTIMONIALS,
  EMPTY_VOUCHERS,
  parseAnalytics,
  parseBanners,
  parseChat,
  parsePromos,
  parseSchedules,
  parseTestimonials,
  analyticsFileSchema,
  bannersFileSchema,
  botBrainFileSchema,
  botStateFileSchema,
  chatFileSchema,
  ordersFileSchema,
  promosFileSchema,
  pushSubsFileSchema,
  reportsFileSchema,
  schedulesFileSchema,
  testimonialsFileSchema,
  vouchersFileSchema,
} from "./schema";
import { pollsFileSchema } from "@/lib/polls/schema";
import type { AnalyticsFile } from "./types";
import type { BannersFile, ChatFile, PromosFile, SchedulesFile } from "./schema";

/**
 * Site-features persistence (v1.3.0).
 *
 * Same dual-mode contract as the catalog repository: local filesystem in the
 * sandbox, GitHub Contents API (write-through) in production. Unlike the
 * catalog, unknown/absent files bootstrap to safe defaults — a bad analytics
 * day must never take the storefront down.
 *
 * All commits are prefixed store:/chat:/analytics:/ops: so vercel.json's
 * ignoreCommand skips rebuilds (data is read at runtime, no rebuild needed).
 */

export type FeatureKey =
  | "promos"
  | "banners"
  | "schedules"
  | "chat"
  | "analytics"
  | "bot-state"
  | "reports"
  | "orders"
  | "push-subs"
  | "bot-brain"
  | "testimonials"
  | "vouchers"
  | "polls";

const FILES: Record<FeatureKey, string> = {
  promos: "data/store/promos.json",
  banners: "data/store/banners.json",
  schedules: "data/store/schedules.json",
  chat: "data/store/chat.json",
  analytics: "data/store/analytics.json",
  "bot-state": "data/store/bot-state.json",
  reports: "data/store/reports.json",
  orders: "data/store/orders.json",
  "push-subs": "data/store/push-subs.json",
  "bot-brain": "data/store/bot-brain.json",
  testimonials: "data/store/testimonials.json",
  vouchers: "data/store/vouchers.json",
  polls: "data/store/polls.json",
};

/**
 * Fitur yang file-nya bisa jauh di atas 1 MB (model NLP hasil training) —
 * dibaca dengan media-type raw karena Contents API JSON menolak file >1MB.
 * SHA untuk penulisan berikutnya diambil dari header ETag (blob sha).
 */
const BIG_RAW_KEYS = new Set<FeatureKey>(["bot-brain"]);

const API = "https://api.github.com";
const TIMEOUT_MS = 12000;

/**
 * v1.23.1: TTL baca per-file. Sebelumnya semua file memakai TTL 3 dtk —
 * dashboard (poll 8 dtk) + widget pengunjung (poll 6 dtk) menghasilkan
 * ~35 panggilan Contents API/menit, menembus secondary rate limit GitHub
 * (~20 req/menit) → 403 → pembacaan gagal → panel “obrolan kosong”.
 * File yang jarang berubah diberi TTL lebih panjang agar kuota napas.
 */
const READ_TTL_MS: Record<FeatureKey, number> = {
  chat: 3_000,
  "bot-state": 30_000,
  analytics: 5_000,
  reports: 15_000,
  orders: 10_000,
  "push-subs": 30_000,
  "bot-brain": 30_000,
  promos: 15_000,
  banners: 15_000,
  schedules: 15_000,
  testimonials: 15_000,
  vouchers: 15_000,
  polls: 5_000,
};

/**
 * Circuit breaker GitHub (v1.8.0): kegagalan beruntun memutus sirkuit —
 * request berikutnya fail-fast tanpa menunggu timeout 12 dtk, sehingga
 * masalah di GitHub tidak menjalar memperlambat seluruh website.
 */
const githubBreaker = circuitBreaker("github-api", { cooldownMs: 60_000 });

export type FeaturesBundle = {
  promos: PromosFile;
  banners: BannersFile;
  schedules: SchedulesFile;
  chat: ChatFile;
  analytics: AnalyticsFile;
};

export class FeatureStoreError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FeatureStoreError";
  }
}

// ---------------------------------------------------------------------------
// GitHub transport (contents API, ETag-aware)
// ---------------------------------------------------------------------------

type CachedFile = { raw: string; sha: string | null; etag: string | null; at: number };
const fileCache = new Map<FeatureKey, CachedFile>();

/**
 * v1.23.1 — stale-while-error: salinan "last known good" TERAKHIR yang berhasil
 * dibaca (bebas TTL). Saat GitHub menolak baca (rate limit sekunder / 5xx /
 * breaker terbuka), data basi ini yang disajikan — BUKAN default kosong.
 * Dulu: kegagalan baca → EMPTY → dashboard tampil “belum ada pengunjung”
 * padahal pesan sudah tersimpan (bug “masuk Telegram tapi tidak masuk
 * dashboard”). Sekarang: riwayat terakhir tetap tampil + flag degraded.
 */
const lastGood = new Map<FeatureKey, CachedFile>();

function ghConfig(): GitHubConfig | null {
  return githubConfigFromEnv();
}

export function featuresMode(): "local" | "github" {
  return ghConfig() ? "github" : "local";
}

async function ghFetch(cfg: GitHubConfig, path: string, init?: RequestInit): Promise<Response> {
  try {
    return await githubBreaker.run(async () => {
      const res = await fetch(`${API}${path}`, {
        ...init,
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${cfg.token}`,
          "X-GitHub-Api-Version": "2022-11-28",
          "User-Agent": "nexa-store-features",
          ...(init?.headers ?? {}),
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      // v1.23.1: respons non-ok transien (429 / 5xx / 403 secondary limit
      // dengan Retry-After) dihitung sebagai kegagalan breaker — setelah 4x
      // beruntun sirkuit terbuka 60 dtk dan lalu lintas berikutnya fail-fast
      // (back-off alami, menjaga kuota Contents API GitHub).
      // 409/422 (konflik sha — alur normal tulis) dan 401/403 tanpa Retry-After
      // (masalah izin) TIDAK dihitung — responsnya cepat dan bukan transien.
      if (res.status === 429 || res.status >= 500 || (res.status === 403 && res.headers.get("retry-after"))) {
        throw new FeatureStoreError(`GitHub menolak sementara (HTTP ${res.status}).`);
      }
      return res;
    });
  } catch (e) {
    if (e instanceof CircuitOpenError) throw e;
    if (e instanceof FeatureStoreError) throw e;
    throw new FeatureStoreError("Koneksi ke GitHub gagal. Coba lagi sebentar lagi.");
  }
}

async function readRaw(key: FeatureKey, forceFresh = false): Promise<CachedFile> {
  const cfg = ghConfig();
  const path = FILES[key];

  if (!cfg) {
    const abs = join(process.cwd(), path);
    if (!existsSync(abs)) return { raw: "", sha: null, etag: null, at: Date.now() };
    return { raw: readFileSync(abs, "utf8"), sha: null, etag: null, at: Date.now() };
  }

  const cached = fileCache.get(key);
  if (!forceFresh && cached && Date.now() - cached.at < READ_TTL_MS[key]) return cached;

  const repoPath = `/repos/${cfg.owner}/${cfg.repository}/contents/${path}?ref=${encodeURIComponent(cfg.branch)}`;
  const bigRaw = BIG_RAW_KEYS.has(key);
  const res = await ghFetch(cfg, repoPath, {
    headers: {
      ...(cached?.etag ? { "If-None-Match": cached.etag } : {}),
      // File besar: ambil byte mentah (JSON contents API hanya untuk <1MB).
      ...(bigRaw ? { Accept: "application/vnd.github.raw" } : {}),
    },
  });
  if (res.status === 304 && cached) {
    const refreshed = { ...cached, at: Date.now() };
    fileCache.set(key, refreshed);
    lastGood.set(key, refreshed);
    return refreshed;
  }
  if (res.status === 404) {
    const fresh: CachedFile = { raw: "", sha: null, etag: null, at: Date.now() };
    fileCache.set(key, fresh);
    lastGood.set(key, fresh);
    return fresh;
  }
  if (res.status === 401 || res.status === 403) {
    throw new FeatureStoreError("Token GitHub ditolak untuk membaca data fitur.");
  }
  if (!res.ok) {
    throw new FeatureStoreError(`GitHub menolak pembacaan data (HTTP ${res.status}).`);
  }
  const etag = res.headers.get("etag");
  let raw: string;
  let sha: string | null;
  if (bigRaw) {
    // Respons mentah: sha tidak ada di body — pakai ETag (blob sha) sebagai
    // penanda versi untuk penulisan berikutnya.
    raw = await res.text();
    sha = etag ? etag.replace(/[^0-9a-f]/g, "") || cached?.sha || null : cached?.sha || null;
  } else {
    type ContentsResponse = { sha: string; content: string; encoding: string };
    const data = (await res.json()) as ContentsResponse;
    raw = data.encoding === "base64" ? Buffer.from(data.content, "base64").toString("utf8") : data.content;
    sha = data.sha;
  }
  const fresh: CachedFile = { raw, sha, etag, at: Date.now() };
  fileCache.set(key, fresh);
  lastGood.set(key, fresh);
  return fresh;
}

async function writeRaw(key: FeatureKey, raw: string, message: string, expectSha: string | null): Promise<string | null> {
  const cfg = ghConfig();
  const path = FILES[key];

  if (!cfg) {
    const abs = join(process.cwd(), path);
    mkdirSync(dirname(abs), { recursive: true });
    const tmp = `${abs}.tmp-${process.pid}-${Date.now()}`;
    writeFileSync(tmp, raw, "utf8");
    renameSync(tmp, abs);
    return null;
  }

  const res = await ghFetch(cfg, `/repos/${cfg.owner}/${cfg.repository}/contents/${path}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message,
      content: Buffer.from(raw, "utf8").toString("base64"),
      branch: cfg.branch,
      committer: { name: cfg.committerName, email: cfg.committerEmail },
      ...(expectSha ? { sha: expectSha } : {}),
    }),
  });
  if (res.status === 409 || res.status === 422) {
    throw new FeatureStoreError("conflict");
  }
  if (res.status === 401 || res.status === 403) {
    throw new FeatureStoreError("Token GitHub tidak memiliki izin tulis untuk data fitur.");
  }
  if (!res.ok) {
    throw new FeatureStoreError(`GitHub menolak penulisan data (HTTP ${res.status}).`);
  }
  type PutResponse = { content: { sha: string } };
  const data = (await res.json()) as PutResponse;
  return data.content.sha;
}

function validate(key: FeatureKey, raw: string): void {
  const data = JSON.parse(raw);
  const check =
    key === "promos"
      ? promosFileSchema.safeParse(data)
      : key === "banners"
        ? bannersFileSchema.safeParse(data)
        : key === "schedules"
          ? schedulesFileSchema.safeParse(data)
          : key === "chat"
            ? chatFileSchema.safeParse(data)
            : key === "bot-state"
              ? botStateFileSchema.safeParse(data)
              : key === "reports"
                ? reportsFileSchema.safeParse(data)
                : key === "orders"
                  ? ordersFileSchema.safeParse(data)
                  : key === "push-subs"
                    ? pushSubsFileSchema.safeParse(data)
                    : key === "bot-brain"
                      ? botBrainFileSchema.safeParse(data)
                      : key === "testimonials"
                        ? testimonialsFileSchema.safeParse(data)
                        : key === "vouchers"
                          ? vouchersFileSchema.safeParse(data)
                          : key === "polls"
                            ? pollsFileSchema.safeParse(data)
                            : analyticsFileSchema.safeParse(data);
  if (!check.success) {
    const issue = check.error?.issues?.[0];
    throw new FeatureStoreError(
      `Data fitur ${key} tidak valid: ${issue ? `${issue.path.join(".") || "root"} — ${issue.message}` : "tidak diketahui"}`
    );
  }
}

/**
 * Read-modify-write with one conflict retry (GitHub sha / local best-effort).
 * The mutation function receives the parsed current value and returns the next.
 */
export async function updateFeature<T>(
  key: FeatureKey,
  message: string,
  mutate: (current: unknown) => T,
  validateResult = true
): Promise<T> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const current = await readRaw(key, attempt > 0);
    let parsed: unknown;
    try {
      parsed = current.raw ? JSON.parse(current.raw) : defaultFor(key);
    } catch {
      parsed = defaultFor(key);
    }
    const next = mutate(parsed);
    const raw = `${JSON.stringify(next, null, 2)}\n`;
    if (validateResult) validate(key, raw);
    try {
      const sha = await writeRaw(key, raw, message, current.sha);
      const written: CachedFile = { raw, sha, etag: null, at: Date.now() };
      fileCache.set(key, written);
      lastGood.set(key, written);
      return next;
    } catch (e) {
      if (e instanceof FeatureStoreError && e.message === "conflict" && attempt === 0) continue;
      throw e;
    }
  }
  throw new FeatureStoreError("Data fitur berubah di tengah penulisan. Coba lagi.");
}

function defaultFor(key: FeatureKey): unknown {
  switch (key) {
    case "promos":
      return EMPTY_PROMOS;
    case "banners":
      return EMPTY_BANNERS;
    case "schedules":
      return EMPTY_SCHEDULES;
    case "chat":
      return EMPTY_CHAT;
    case "analytics":
      return EMPTY_ANALYTICS;
    case "bot-state":
      return EMPTY_BOT_STATE;
    case "reports":
      return EMPTY_REPORTS;
    case "orders":
      return EMPTY_ORDERS;
    case "push-subs":
      return EMPTY_PUSH_SUBS;
    case "bot-brain":
      return EMPTY_BOT_BRAIN;
    case "testimonials":
      return EMPTY_TESTIMONIALS;
    case "vouchers":
      return EMPTY_VOUCHERS;
  }
}

/**
 * Parsed read of one feature file (missing/broken/GitHub down → safe default).
 *
 * v1.23.1: saat GitHub tidak terbaca, yang disajikan adalah SALINAN TERAKHIR
 * yang berhasil (stale-while-error) — bukan default kosong. Default kosong
 * hanya dipakai bila belum pernah ada pembacaan sukses (cold start + GitHub
 * down). `readFeatureDetailed` menambah flag `degraded` agar UI (konsol
 * obrolan pemilik) bisa memberi tahu pengguna bahwa data mungkin basi.
 */
export async function readFeature(key: FeatureKey): Promise<unknown> {
  return (await readFeatureDetailed(key)).value;
}

export type FeatureRead<T = unknown> = {
  value: T;
  /** true = GitHub tidak terbaca; `value` adalah salinan basi/aman. */
  degraded: boolean;
  /** Umur salinan basi (ms) saat degraded; 0 saat segar. */
  ageMs: number;
};

export async function readFeatureDetailed(key: FeatureKey): Promise<FeatureRead> {
  const fromStale = (): FeatureRead => {
    const stale = lastGood.get(key);
    if (stale) {
      try {
        return { value: JSON.parse(stale.raw), degraded: true, ageMs: Date.now() - stale.at };
      } catch {
        // salinan basi korup — jatuh ke default aman
      }
    }
    return { value: defaultFor(key), degraded: true, ageMs: Number.POSITIVE_INFINITY };
  };

  let file: Awaited<ReturnType<typeof readRaw>>;
  try {
    file = await readRaw(key);
  } catch {
    return fromStale();
  }
  try {
    return {
      value: file.raw ? JSON.parse(file.raw) : defaultFor(key),
      degraded: false,
      ageMs: 0,
    };
  } catch {
    return fromStale();
  }
}

export async function readFeatures(): Promise<FeaturesBundle> {
  const [promos, banners, schedules, chat, analytics] = await Promise.all([
    readFeature("promos"),
    readFeature("banners"),
    readFeature("schedules"),
    readFeature("chat"),
    readFeature("analytics"),
  ]);
  return {
    promos: parsePromos(promos),
    banners: parseBanners(banners),
    schedules: parseSchedules(schedules),
    chat: parseChat(chat),
    analytics: parseAnalytics(analytics),
  };
}

// ---------------------------------------------------------------------------
// Ids + tokens
// ---------------------------------------------------------------------------

export function newId(prefix: string): string {
  return `${prefix}_${createHash("sha256")
    .update(`${Date.now()}:${Math.random()}:${process.pid}`)
    .digest("hex")
    .slice(0, 10)}`;
}

/** Conversation id = deterministic hash of the visitor token (never store raw). */
export function conversationIdForToken(token: string): string {
  return `c_${createHash("sha256").update(token).digest("hex").slice(0, 24)}`;
}
