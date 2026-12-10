import { NextRequest } from "next/server";
import { z } from "zod";
import { clientIp, jsonError, jsonOk, requireCapability } from "@/lib/api/http";
import { rateLimit } from "@/lib/api/rate-limit";
import { conversationIdForToken, readFeature, updateFeature } from "@/lib/site-features/store";
import { MAX_ADMIN_PUSH_DEVICES } from "@/lib/site-features/schema";
import { sendAdminTestPush, broadcastToVisitors } from "@/lib/push-notify";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Panel Notifikasi (v1.25.0) — perangkat admin/developer menerima Web Push
 * saat ada pesanan baru / obrolan baru masuk, plus blast promo ke pengunjung.
 *
 * GET  ?token=<32-hex>  → status VAPID, jumlah langganan pengunjung, daftar
 *                         perangkat admin (key, nama, event, host endpoint);
 *                         `?token=` menandai perangkat ini sebagai `mine`.
 * POST (semua aksi butuh capability push.manage):
 *   subscribe  — daftarkan perangkat INI (dipanggil dashboard di HP pemilik).
 *   update     — ubah nama / event per perangkat.
 *   remove     — hapus perangkat (dengan key ATAU token perangkat ini).
 *   test       — kirim uji coba push ke satu perangkat.
 *   broadcast  — blast promo ke semua langganan pengunjung (subs).
 *
 * `admins` dan `subs` hidup berdampingan di data/store/push-subs.json —
 * dua peta terpisah, identitas perangkat sama (token percakapan → hash).
 */

const TOKEN_RE = /^[a-f0-9]{32}$/;
const KEY_RE = /^c_[a-f0-9]{24}$/;
const DEVICE_LIMIT = MAX_ADMIN_PUSH_DEVICES;

const eventsSchema = z.object({
  orders: z.boolean(),
  chat: z.boolean(),
});

const subscribeSchema = z.object({
  action: z.literal("subscribe"),
  token: z.string().regex(TOKEN_RE),
  subscription: z.object({
    endpoint: z.string().url().max(500),
    keys: z.object({
      p256dh: z.string().min(1).max(200),
      auth: z.string().min(1).max(200),
    }),
  }),
  name: z.string().trim().max(40).optional(),
  events: eventsSchema.optional(),
});

const updateSchema = z.object({
  action: z.literal("update"),
  key: z.string().regex(KEY_RE),
  name: z.string().trim().max(40).optional(),
  events: eventsSchema.partial().optional(),
});

const removeSchema = z.object({
  action: z.literal("remove"),
  key: z.string().regex(KEY_RE).optional(),
  token: z.string().regex(TOKEN_RE).optional(),
});

const testSchema = z.object({
  action: z.literal("test"),
  key: z.string().regex(KEY_RE),
  note: z.string().trim().max(120).optional(),
});

const broadcastSchema = z.object({
  action: z.literal("broadcast"),
  // URL internal saja (diawali "/") — link eksternal bisa dipakai phishing.
  title: z.string().trim().min(1).max(60),
  body: z.string().trim().min(1).max(140),
  url: z
    .string()
    .trim()
    .max(200)
    .regex(/^\/[^\s]*$/, "URL harus path internal (diawali /).")
    .optional(),
});

const postSchema = z.discriminatedUnion("action", [
  subscribeSchema,
  updateSchema,
  removeSchema,
  testSchema,
  broadcastSchema,
]);

type PushFileShape = {
  subs?: Record<string, { endpoint: string; name: string | null; at: string }>;
  admins?: Record<
    string,
    {
      endpoint: string;
      p256dh: string;
      auth: string;
      name: string | null;
      at: string;
      events: { orders: boolean; chat: boolean };
    }
  >;
};

function endpointHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "—";
  }
}

function vapidConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() && process.env.VAPID_PRIVATE_KEY?.trim()
  );
}

export async function GET(req: NextRequest) {
  const guard = await requireCapability(req, "push.manage");
  if (guard) return guard;

  const token = req.nextUrl.searchParams.get("token") ?? "";
  const mineKey = TOKEN_RE.test(token) ? conversationIdForToken(token) : null;

  let file: PushFileShape = {};
  try {
    file = (await readFeature("push-subs")) as PushFileShape;
  } catch {
    // readFeature degraded → tampilkan kosong (panel tetap hidup)
  }

  const admins = file.admins ?? {};
  const devices = Object.entries(admins)
    .map(([key, s]) => ({
      key,
      name: s.name,
      at: s.at,
      events: s.events,
      host: endpointHost(s.endpoint),
      mine: key === mineKey,
    }))
    .sort((a, b) => (a.mine === b.mine ? b.at.localeCompare(a.at) : a.mine ? -1 : 1));

  return jsonOk({
    vapidConfigured: vapidConfigured(),
    publicKeyConfigured: Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim()),
    visitors: { total: Object.keys(file.subs ?? {}).length },
    deviceLimit: DEVICE_LIMIT,
    devices,
  });
}

export async function POST(req: NextRequest) {
  const guard = await requireCapability(req, "push.manage");
  if (guard) return guard;

  const ip = clientIp(req);
  const rl = rateLimit(`push-admin:${ip}`, 30, 5 * 60_000);
  if (!rl.ok) {
    return jsonError(429, "rate-limited", "Terlalu banyak permintaan. Tunggu sebentar.");
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "bad-request", "Permintaan tidak valid.");
  }
  const parsed = postSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, "validation", "Data notifikasi tidak valid.");
  }
  const input = parsed.data;

  try {
    if (input.action === "subscribe") {
      const key = conversationIdForToken(input.token);
      const events = input.events ?? { orders: true, chat: true };

      // Batas perangkat — upsert perangkat yang sama tidak dihitung tambahan.
      let conflict = false;
      await updateFeature("push-subs", "push: admin subscribe", (currentRaw) => {
        const cur = (currentRaw ?? {}) as PushFileShape;
        const admins = cur.admins ?? {};
        if (!admins[key] && Object.keys(admins).length >= DEVICE_LIMIT) {
          conflict = true;
          return { subs: cur.subs ?? {}, admins };
        }
        return {
          subs: cur.subs ?? {},
          admins: {
            ...admins,
            [key]: {
              endpoint: input.subscription.endpoint,
              p256dh: input.subscription.keys.p256dh,
              auth: input.subscription.keys.auth,
              name: input.name?.trim() ? input.name.trim() : null,
              at: new Date().toISOString(),
              events,
            },
          },
        };
      });
      if (conflict) {
        return jsonError(
          422,
          "push.device-limit",
          `Maksimal ${DEVICE_LIMIT} perangkat admin. Hapus salah satu dulu.`
        );
      }
      return jsonOk({ subscribed: true, key });
    }

    if (input.action === "update") {
      let missing = false;
      await updateFeature("push-subs", "push: admin update", (currentRaw) => {
        const cur = (currentRaw ?? {}) as PushFileShape;
        const admins = cur.admins ?? {};
        const prev = admins[input.key];
        if (!prev) {
          missing = true;
          return { subs: cur.subs ?? {}, admins };
        }
        return {
          subs: cur.subs ?? {},
          admins: {
            ...admins,
            [input.key]: {
              ...prev,
              name:
                input.name !== undefined
                  ? input.name.trim()
                    ? input.name.trim()
                    : null
                  : prev.name,
              events: {
                orders: input.events?.orders ?? prev.events.orders,
                chat: input.events?.chat ?? prev.events.chat,
              },
            },
          },
        };
      });
      if (missing) return jsonError(404, "push.device-gone", "Perangkat tidak ditemukan.");
      return jsonOk({ updated: true });
    }

    if (input.action === "remove") {
      const key = input.key ?? (input.token ? conversationIdForToken(input.token) : "");
      if (!KEY_RE.test(key)) {
        return jsonError(400, "validation", "Perangkat tidak valid.");
      }
      await updateFeature("push-subs", "push: admin remove", (currentRaw) => {
        const cur = (currentRaw ?? {}) as PushFileShape;
        const admins = { ...(cur.admins ?? {}) };
        delete admins[key];
        return { subs: cur.subs ?? {}, admins };
      });
      return jsonOk({ removed: true });
    }

    if (input.action === "test") {
      const result = await sendAdminTestPush(input.key, input.note);
      if (result === "gone") {
        return jsonError(
          410,
          "push.device-gone",
          "Langganan perangkat sudah tidak berlaku (dihapus otomatis)."
        );
      }
      if (result === false) {
        return jsonError(502, "push.send-failed", "Uji coba gagal terkirim. Coba lagi.");
      }
      return jsonOk({ sent: true });
    }

    // broadcast — blast promo ke semua langganan pengunjung.
    const result = await broadcastToVisitors(input.title, input.body, input.url ?? "/");
    if (result.total === 0) {
      // Tidak ada penerima sama sekali — bukan error pengiriman, tapi pemilik
      // perlu tahu blast-nya tidak sampai ke siapa pun.
      return jsonOk({ sent: 0, gone: 0, total: 0, empty: true });
    }
    return jsonOk({ sent: result.sent, gone: result.gone.length, total: result.total });
  } catch {
    return jsonError(502, "push.update-failed", "Gagal memproses. Coba lagi.");
  }
}
