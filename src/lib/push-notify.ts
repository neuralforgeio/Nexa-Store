import webpush from "web-push";
import { readFeature, updateFeature } from "@/lib/site-features/store";
import type { AdminPushEvents } from "@/lib/site-features/schema";
import { MAX_ADMIN_PUSH_DEVICES } from "@/lib/site-features/schema";

/**
 * Web Push (v1.6.0 → v1.25.0) — notifikasi browser untuk pengunjung yang
 * menyetujui. Pengunjung menekan tombol bel (widget chat / langkah sukses
 * pesanan / halaman Lacak) → service worker berlangganan (VAPID) → endpoint
 * disimpan di data store "push-subs" per percakapan.
 *
 * v1.21.0 — tiga jenis pemicu (sisi pengunjung):
 * 1. sendVisitorChatPush  — pemilik (manusia) membalas obrolan. Selalu tampil.
 * 2. sendBotReplyPush     — Nexa Bot (AI) membalas. skipWhenVisible: notifikasi
 *                           di-skip saat tab toko sedang terlihat (sudah dibaca).
 * 3. sendOrderStatusPush  — status pesanan berubah (admin/panel/Telegram).
 *
 * v1.25.0 — sisi pemilik toko (peta `admins`, panel Notifikasi):
 * 4. sendAdminOrderPush   — pengunjung membuat pesanan baru → HP pemilik
 *                           berdenyut seketika (bersama Telegram).
 * 5. sendAdminChatPush    — obrolan baru masuk dari pengunjung. skipWhenVisible
 *                           (admin biasanya sedang melihat konsol obrolan).
 * 6. sendAdminTestPush    — uji coba dari panel (per perangkat).
 * 7. broadcastToVisitors  — blast promo ke semua langganan pengunjung.
 *
 * Selalu best-effort: kegagalan kirim tidak pernah mengganggu respons API.
 * Langganan kedaluwarsa (404/410) dibersihkan otomatis — v1.25.0: pembersihan
 * menulis ulang file DENGAN menyebarkan peta satelitnya (subs ↔ admins) —
 * penulis lama yang hanya mengembalikan `{subs}` akan menghapus `admins`.
 */

const SEND_TIMEOUT_MS = 4_000;

export type PushSub = {
  endpoint: string;
  p256dh: string;
  auth: string;
  name: string | null;
  at: string;
};

export type AdminSub = PushSub & { events: AdminPushEvents };

type PushFile = { subs?: Record<string, PushSub>; admins?: Record<string, AdminSub> };

type PushPayload = {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  /** true → service worker melewati notifikasi bila tab toko terlihat. */
  skipWhenVisible?: boolean;
};

let configured: boolean | null = null;

function ensureConfigured(): boolean {
  if (configured !== null) return configured;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim() || "mailto:support@nexastore.id";
  if (!publicKey || !privateKey) {
    configured = false;
    return false;
  }
  try {
    webpush.setVapidDetails(subject, publicKey, privateKey);
    configured = true;
  } catch {
    configured = false;
  }
  return configured;
}

/** Kirim payload push ke langganan percakapan ini; prune 404/410.
 * v1.25.0: prune kini menyebar KEDUA peta (subs + admins). */
async function sendPushPayload(conversationId: string, payload: PushPayload): Promise<void> {
  if (!ensureConfigured()) return;
  let sub: PushSub | undefined;
  try {
    const file = (await readFeature("push-subs")) as PushFile;
    sub = file.subs?.[conversationId];
  } catch {
    return;
  }
  if (!sub?.endpoint) return;

  try {
    await webpush.sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      JSON.stringify(payload),
      { TTL: 24 * 60 * 60, timeout: SEND_TIMEOUT_MS }
    );
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) {
      // Langganan tidak berlaku lagi — bersihkan (hanya dari `subs`).
      try {
        await updateFeature("push-subs", "push: prune stale", (currentRaw) => {
          const cur = (currentRaw ?? {}) as PushFile;
          const subs = { ...(cur.subs ?? {}) };
          delete subs[conversationId];
          return { subs, admins: cur.admins ?? {} };
        });
      } catch {
        // abaikan
      }
      return;
    }
    console.error("[push-notify] kirim error:", status ?? (e as Error).message);
  }
}

// ---------------------------------------------------------------------------
// v1.25.0 — sisi pemilik toko (peta `admins`) + broadcast
// ---------------------------------------------------------------------------

/**
 * Kirim payload ke satu langganan mentah.
 * "gone" = 404/410 (langganan tidak berlaku → layak di-prune);
 * "failed" = error lain (400/5xx/jaringan) — sementara, JANGAN di-prune
 * (bila di-prune, gangguan sesaat push service bisa menghapus langganan sehat).
 */
async function deliver(
  sub: { endpoint: string; p256dh: string; auth: string },
  payload: PushPayload,
  ttlSeconds = 24 * 60 * 60
): Promise<true | "gone" | "failed"> {
  try {
    await webpush.sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      JSON.stringify(payload),
      { TTL: ttlSeconds, timeout: SEND_TIMEOUT_MS }
    );
    return true;
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) return "gone";
    console.error("[push-notify] kirim error:", status ?? (e as Error).message);
    return "failed";
  }
}

/** Hapus satu key dari peta `admins` — menyebar `subs` apa adanya. */
async function pruneAdmin(key: string): Promise<void> {
  try {
    await updateFeature("push-subs", "push: prune admin stale", (currentRaw) => {
      const cur = (currentRaw ?? {}) as PushFile;
      const admins = { ...(cur.admins ?? {}) };
      delete admins[key];
      return { subs: cur.subs ?? {}, admins };
    });
  } catch {
    // abaikan
  }
}

async function readAdmins(): Promise<Record<string, AdminSub>> {
  try {
    const file = (await readFeature("push-subs")) as PushFile;
    return file.admins ?? {};
  } catch {
    return {};
  }
}

export async function adminPushDeviceCount(): Promise<number> {
  const admins = await readAdmins();
  return Object.keys(admins).length;
}

export function adminDeviceLimitReached(count: number): boolean {
  return count >= MAX_ADMIN_PUSH_DEVICES;
}

/**
 * 4. Pesanan baru dibuat pengunjung → push ke semua perangkat pemilik yang
 * menyalakan event `orders`. Selalu tampil (calon transaksi — jangan di-skip).
 */
export async function sendAdminOrderPush(
  order: {
    id: string;
    summary: string;
    customerName: string | null;
    customerPhone?: string | null;
    /** v1.26.0: rincian voucher — subtotal sebelum potongan. */
    subtotal?: number | null;
    voucher?: { code: string; label: string; discount: number } | null;
    total: number;
    source: "instant" | "cart";
  },
  timeWib: string
): Promise<void> {
  if (!ensureConfigured()) return;
  const admins = await readAdmins();
  const targets = Object.entries(admins).filter(([, s]) => s.events?.orders !== false);
  if (targets.length === 0) return;

  const buyer = order.customerName?.trim() || "Pengunjung";
  const total = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(order.total);
  // v1.26.0: baris voucher khusus bila dipakai — pemilik langsung tahu kupon
  // mana yang harus diverifikasi saat mengonfirmasi pembayaran.
  const voucherLine = order.voucher
    ? `Voucher ${order.voucher.code} · -${order.voucher.discount.toLocaleString("id-ID")}`
    : null;
  const body = [order.summary.slice(0, 90), `${buyer} · ${total}`, voucherLine, `Sumber: ${order.source === "cart" ? "keranjang" : "instan"}`, timeWib]
  .filter(Boolean)
  .join("\n");

  const stale: string[] = [];
  await Promise.all(
    targets.map(async ([key, s]) => {
      const ok = await deliver(s, {
        title: `Pesanan baru ${order.id}`,
        body,
        url: "/admin/orders",
        tag: `nexa-admin-order-${order.id}`,
      });
      if (ok === "gone") stale.push(key);
    })
  );
  await Promise.all(stale.map(pruneAdmin));
}

/**
 * 5. Obrolan baru dari pengunjung → push ke perangkat pemilik (event `chat`).
 * skipWhenVisible — bila tab terbuka terlihat, admin hampir pasti sedang ada
 * di konsol obrolan; notifikasi hanya saat perangkat pergi / terkunci.
 */
export async function sendAdminChatPush(visitorName: string | null, text: string): Promise<void> {
  if (!ensureConfigured()) return;
  const admins = await readAdmins();
  const targets = Object.entries(admins).filter(([, s]) => s.events?.chat !== false);
  if (targets.length === 0) return;

  const from = visitorName?.trim() || "Pengunjung";
  const preview = text.length > 120 ? `${text.slice(0, 120)}…` : text;

  const stale: string[] = [];
  await Promise.all(
    targets.map(async ([key, s]) => {
      const ok = await deliver(
        s,
        {
          title: `Obrolan baru dari ${from}`,
          body: preview,
          url: "/admin/chat",
          tag: "nexa-admin-chat",
          skipWhenVisible: true,
        },
        6 * 60 * 60 // obrolan basi setelah 6 jam — tidak perlu bertahan 24 jam
      );
      if (ok === "gone") stale.push(key);
    })
  );
  await Promise.all(stale.map(pruneAdmin));
}

/** 6. Uji coba dari panel Notifikasi — satu perangkat, tanpa menyentuh event. */
export async function sendAdminTestPush(key: string, note?: string): Promise<boolean | "gone"> {
  if (!ensureConfigured()) return false;
  const admins = await readAdmins();
  const s = admins[key];
  if (!s) return "gone";
  const ok = await deliver(s, {
    title: "Uji coba notifikasi Nexa Store",
    body: note?.trim() ? note.trim().slice(0, 120) : "Bila ini terlihat, push perangkat ini sehat.",
    url: "/admin/push",
    tag: "nexa-admin-test",
  });
  if (ok === "gone") {
    await pruneAdmin(key);
    return "gone";
  }
  return ok === true;
}

/**
 * 7. Blast promo ke SEMUA langganan pengunjung (`subs`). Tag sama `nexa-blast`
 * supaya blast baru menggantikan blast lama di perangkat yang sama (anti
 * menumpuk). Balikkan total penerima, jumlah terkirim, dan key kedaluwarsa.
 */
export async function broadcastToVisitors(
  title: string,
  body: string,
  url = "/"
): Promise<{ total: number; sent: number; gone: string[] }> {
  if (!ensureConfigured()) return { total: 0, sent: 0, gone: [] };
  let subs: Record<string, PushSub> = {};
  try {
    const file = (await readFeature("push-subs")) as PushFile;
    subs = file.subs ?? {};
  } catch {
    return { total: 0, sent: 0, gone: [] };
  }
  const entries = Object.entries(subs);
  if (entries.length === 0) return { total: 0, sent: 0, gone: [] };

  let sent = 0;
  const gone: string[] = [];
  await Promise.all(
    entries.map(async ([key, s]) => {
      const ok = await deliver(
        s,
        { title, body, url, tag: "nexa-blast" },
        3 * 24 * 60 * 60 // blast promo layak bertahan 3 hari
      );
      if (ok === true) sent += 1;
      else if (ok === "gone") gone.push(key);
    })
  );
  if (gone.length > 0) {
    try {
      await updateFeature("push-subs", "push: prune blast stale", (currentRaw) => {
        const cur = (currentRaw ?? {}) as PushFile;
        const subsNow = { ...(cur.subs ?? {}) };
        for (const k of gone) delete subsNow[k];
        return { subs: subsNow, admins: cur.admins ?? {} };
      });
    } catch {
      // abaikan — pruning best-effort
    }
  }
  return { total: entries.length, sent, gone };
}

/** 1. Pemilik membalas obrolan — selalu tampil (manusia = penting). */
export async function sendVisitorChatPush(conversationId: string, replyText: string): Promise<void> {
  const preview = replyText.length > 140 ? `${replyText.slice(0, 140)}…` : replyText;
  await sendPushPayload(conversationId, {
    title: "Nexa Store membalas obrolanmu",
    body: preview,
    url: "/",
    tag: "nexa-chat-reply",
  });
}

/** 2. Nexa Bot (AI) membalas — skip bila tab toko sedang terlihat. */
export async function sendBotReplyPush(conversationId: string, replyText: string): Promise<void> {
  const preview = replyText.length > 120 ? `${replyText.slice(0, 120)}…` : replyText;
  await sendPushPayload(conversationId, {
    title: "Nexa Bot membalas",
    body: preview,
    url: "/",
    tag: "nexa-bot-reply",
    skipWhenVisible: true,
  });
}

/** 3. Status pesanan berubah — buka resi saat diklik. */
const ORDER_STATUS_TEXT: Record<string, string> = {
  pending: "Menunggu pembayaran/konfirmasi",
  processing: "Sedang diproses",
  success: "Selesai — selamat bermain! 🎉",
  cancel: "Dibatalkan",
};

export async function sendOrderStatusPush(
  conversationId: string,
  order: { id: string; status: string; reason?: string | null }
): Promise<void> {
  const label = ORDER_STATUS_TEXT[order.status] ?? order.status;
  const reason = order.reason?.trim();
  const body = reason ? `${label} — ${reason.slice(0, 120)}` : label;
  await sendPushPayload(conversationId, {
    title: `Pesanan ${order.id}`,
    body,
    url: `/track?id=${encodeURIComponent(order.id)}`,
    tag: `nexa-order-${order.id}`,
  });
}
