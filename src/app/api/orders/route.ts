import { NextRequest, after } from "next/server";
import { z } from "zod";
import { clientIp, jsonError, jsonOk } from "@/lib/api/http";
import { updateFeature } from "@/lib/site-features/store";
import { conversationIdForToken } from "@/lib/site-features/store";
import { generateOrderReference } from "@/lib/cart/message";
import { normalizeBuyerWhatsApp } from "@/lib/format/phone";
import { sendOwnerOrderNotification } from "@/lib/telegram-notify";
import { sendAdminOrderPush } from "@/lib/push-notify";
import { redeemVoucher, refundVoucher } from "@/lib/promo/voucher-server";
import { normalizeVoucherCode, VOUCHER_CODE_RE } from "@/lib/promo/voucher";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Pesanan baru (v1.6.0) — dipanggil storefront sebelum membuka WhatsApp.
 * Membuat rekaman terlacak dengan ID NEXA-YYMMDD-XXXX, lalu mem-notifikasi
 * Telegram pemilik lengkap dengan tombol status (ord:<id>:<status>).
 */

const createSchema = z.object({
  reference: z.string().regex(/^NEXA-\d{6}-[A-HJKMNP-TV-Z23-9]{4}$/).optional(),
  source: z.enum(["instant", "cart"]),
  summary: z.string().trim().min(1).max(200),
  customerName: z.string().trim().max(80).optional(),
  // v1.24.0: nomor WhatsApp pembeli (opsional) — kunci riwayat pesanan di
  // halaman Lacak. Server menormalkan; tidak valid → disimpan null (pesanan
  // tetap jalan, best-effort).
  customerPhone: z.string().trim().max(24).optional(),
  // v1.21.0: token percakapan perangkat — jadi pesanan tahu ke device mana
  // notifikasi status dikirim (hash SHA-256 disimpan, token mentah tidak).
  chatToken: z.string().regex(/^[a-f0-9]{32}$/).optional(),
  // v1.26.0: kode voucher diskon (opsional). Server yang menghitung potongan
  // dari data voucher tersimpan — total kiriman klien dianggap SUBTOTAL.
  voucherCode: z.string().trim().max(24).optional(),
  items: z
    .array(
      z.object({
        gameName: z.string().trim().min(1).max(80),
        productName: z.string().trim().min(1).max(120),
        price: z.number().int().min(0),
      })
    )
    .min(1)
    .max(20),
  total: z.number().int().min(0),
});

export type OrderRecord = {
  id: string;
  source: "instant" | "cart";
  summary: string;
  customerName: string | null;
  /** v1.24.0: nomor WA pembeli bentuk normal 628xxxxxxxxxx — kunci lookup
   *  riwayat pesanan di /track. Null bila tidak diisi / tidak valid. */
  customerPhone?: string | null;
  items: Array<{ gameName: string; productName: string; price: number }>;
  total: number;
  /** v1.26.0: total sebelum potongan voucher (== total bila tanpa voucher). */
  subtotal?: number | null;
  /** v1.26.0: voucher yang dipakai pembeli (best-effort — opsional). */
  voucher?: { code: string; label: string; discount: number } | null;
  status: "pending" | "processing" | "success" | "cancel";
  statusReason: string | null;
  statusUpdatedAt: string | null;
  createdAt: string;
  history: Array<{ status: "pending" | "processing" | "success" | "cancel"; at: string; reason: string | null }>;
  /** v1.21.0: percakapan push pemilik pesanan (device yang membuat order). */
  conversationId?: string | null;
};

const buckets = new Map<string, number[]>();
function orderAllowed(ip: string): boolean {
  const now = Date.now();
  const window = 5 * 60 * 1000;
  const hits = (buckets.get(ip) ?? []).filter((t) => now - t < window);
  if (hits.length >= 20) return false;
  hits.push(now);
  buckets.set(ip, hits);
  return true;
}

function formatWib(iso: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Jakarta",
  }).format(new Date(iso));
}

export async function POST(req: NextRequest) {
  const ip = clientIp(req);
  if (!orderAllowed(ip)) {
    return jsonError(429, "rate-limited", "Terlalu banyak permintaan. Tunggu sebentar.");
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "bad-request", "Permintaan tidak valid.");
  }
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, "validation", "Data pesanan tidak valid.");
  }
  const input = parsed.data;
  const id = input.reference ?? generateOrderReference();
  const now = new Date().toISOString();

  // v1.26.0: tebus voucher SEBELUM menyimpan pesanan (validasi + kenaikan
  // kuota atomik di file voucher). Gagal → pesanan ditolak dengan pesan yang
  // bisa ditindaklanjuti pembeli. Diskon dihitung ulang dari data server —
  // kiriman klien tidak pernah dipercaya soal potongan.
  const subtotal = input.total;
  let voucher: { code: string; label: string; discount: number } | null = null;
  if (input.voucherCode) {
    const code = normalizeVoucherCode(input.voucherCode);
    if (!VOUCHER_CODE_RE.test(code)) {
      return jsonError(400, "validation", "Kode voucher tidak valid.");
    }
    const redemption = await redeemVoucher(code, subtotal);
    if (!redemption.ok) {
      return jsonError(422, "voucher.invalid", redemption.message);
    }
    voucher = { code, label: redemption.voucher.label, discount: redemption.discount };
  }
  const total = subtotal - (voucher?.discount ?? 0);

  const record: OrderRecord = {
    id,
    source: input.source,
    summary: input.summary,
    customerName: input.customerName?.trim() || null,
    customerPhone: input.customerPhone ? normalizeBuyerWhatsApp(input.customerPhone) : null,
    items: input.items,
    subtotal: voucher ? subtotal : null,
    voucher,
    total,
    status: "pending",
    statusReason: null,
    statusUpdatedAt: null,
    createdAt: now,
    history: [{ status: "pending", at: now, reason: null }],
    conversationId: input.chatToken ? conversationIdForToken(input.chatToken) : null,
  };

  try {
    await updateFeature("orders", "orders: new order", (currentRaw) => {
      const orders = Array.isArray((currentRaw as { orders?: unknown[] })?.orders)
        ? (currentRaw as { orders: OrderRecord[] }).orders
        : [];
      // Klien biasa me-refresh pesanan yang sama (mis. popup terblokir) —
      // bila ID sama sudah ada, jangan dobel.
      if (orders.some((o) => o.id === id)) return { orders };
      return { orders: [record, ...orders].slice(0, 300) };
    });
  } catch (e) {
    console.error("[orders] save error:", e instanceof Error ? e.message : e);
    // Pesanan gagal tersimpan SETELAH voucher ditebus → kembalikan kuotanya
    // (kompensasi best-effort) supaya tidak "terbakar" tanpa pesanan.
    if (voucher) await refundVoucher(voucher.code);
    return jsonError(502, "order.save-failed", "Pesanan gagal tersimpan. Coba lagi.");
  }

  // v1.8.0: after() menjamin notifikasi dieksekusi setelah respons —
  // `void` biasa bisa ter-freeze runtime serverless sebelum terkirim.
  after(() =>
    sendOwnerOrderNotification(
      {
        id: record.id,
        source: record.source,
        summary: record.summary,
        customerName: record.customerName,
        customerPhone: record.customerPhone ?? null,
        items: record.items,
        subtotal: record.subtotal ?? null,
        voucher: record.voucher,
        total: record.total,
        createdAt: record.createdAt,
      },
      formatWib(record.createdAt)
    )
  );

  // v1.25.0: push ke perangkat admin/developer (panel Notifikasi) — HP
  // pemilik berdenyut seketika saat pengunjung mencoba membeli, berdampingan
  // dengan notifikasi Telegram. Best-effort: tanpa perangkat terdaftar,
  // diam-diam dilewati.
  after(() =>
    sendAdminOrderPush(
      {
        id: record.id,
        summary: record.summary,
        customerName: record.customerName,
        customerPhone: record.customerPhone ?? null,
        subtotal: record.subtotal ?? null,
        voucher: record.voucher,
        total: record.total,
        source: record.source,
      },
      formatWib(record.createdAt)
    )
  );

  return jsonOk({ id: record.id, status: record.status });
}
