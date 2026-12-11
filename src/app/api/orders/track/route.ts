import { NextRequest } from "next/server";
import { z } from "zod";
import { clientIp, jsonError, jsonOk } from "@/lib/api/http";
import { rateLimit } from "@/lib/api/rate-limit";
import { readFeature } from "@/lib/site-features/store";
import { normalizeBuyerWhatsApp } from "@/lib/format/phone";
import type { OrderRecord } from "../route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Lacak pesanan (v1.6.0) — GET /api/orders/track?id=NEXA-YYMMDD-XXXX.
 * Publik dan aman: hanya mengembalikan ringkasan + status + riwayat,
 * tanpa data pribadi.
 *
 * v1.24.0 — GET /api/orders/track?wa=0812…  : riwayat pesanan per nomor
 * WhatsApp pembeli (yang diisi saat checkout). Mengembalikan daftar
 * ringkasan (maks. 50, terbaru dulu) tanpa detail item — cukup untuk
 * memilih pesanan, resi lengkap tetap diambil lewat lookup ID.
 */

const idQuerySchema = z.object({
  id: z.string().regex(/^NEXA-\d{6}-[A-HJKMNP-TV-Z23-9]{4}$/),
});

const waQuerySchema = z.object({
  wa: z.string().trim().min(8).max(24),
});

/** Ringkasan satu pesanan untuk daftar riwayat — tanpa detail per item. */
type OrderSummaryRow = {
  id: string;
  summary: string;
  source: OrderRecord["source"];
  total: number;
  status: OrderRecord["status"];
  statusUpdatedAt: string | null;
  createdAt: string;
};

export async function GET(req: NextRequest) {
  const ip = clientIp(req);
  const params = req.nextUrl.searchParams;
  const waRaw = params.get("wa");

  // ── Mode riwayat per nomor WA (v1.24.0) ─────────────────────────────
  if (waRaw !== null) {
    // Bucket terpisah & lebih ketat: menebak nomor orang tidak semudah
    // menebak ID resi — 20 permintaan / 5 menit per IP.
    const rlWa = rateLimit(`track-wa:${ip}`, 20, 5 * 60_000);
    if (!rlWa.ok) {
      return jsonError(429, "rate-limited", "Terlalu banyak permintaan. Tunggu sebentar.");
    }
    const parsedWa = waQuerySchema.safeParse({ wa: waRaw });
    if (!parsedWa.success) {
      return jsonError(400, "validation", "Nomor WhatsApp tidak valid.");
    }
    const wa = normalizeBuyerWhatsApp(parsedWa.data.wa);
    if (!wa) {
      return jsonError(
        400,
        "validation",
        "Format nomor tidak dikenali — contoh: 0812-3456-7890."
      );
    }
    const file = (await readFeature("orders")) as { orders: OrderRecord[] };
    const rows: OrderSummaryRow[] = file.orders
      .filter((o) => o.customerPhone === wa)
      .slice(0, 50)
      .map((o) => ({
        id: o.id,
        summary: o.summary,
        source: o.source,
        total: o.total,
        status: o.status,
        statusUpdatedAt: o.statusUpdatedAt,
        createdAt: o.createdAt,
      }));
    return jsonOk({ wa, count: rows.length, orders: rows });
  }

  // ── Mode lacak per ID (v1.6.0, tak berubah) ────────────────────────
  // v1.22.0: rate limit — endpoint publik baca store; enumeration/DoS
  // dikurangi (60 permintaan / 5 menit per IP cukup untuk pemilik resi).
  const rl = rateLimit(`track:${ip}`, 60, 5 * 60_000);
  if (!rl.ok) {
    return jsonError(429, "rate-limited", "Terlalu banyak permintaan. Tunggu sebentar.");
  }

  const id = params.get("id") ?? "";
  const parsed = idQuerySchema.safeParse({ id });
  if (!parsed.success) {
    return jsonError(400, "validation", "Format ID Order tidak valid.");
  }

  const file = (await readFeature("orders")) as { orders: OrderRecord[] };
  const order = file.orders.find((o) => o.id === parsed.data.id);
  if (!order) {
    return jsonError(404, "not-found", "Pesanan tidak ditemukan. Periksa kembali ID Order kamu.");
  }

  return jsonOk({
    id: order.id,
    summary: order.summary,
    source: order.source,
    items: order.items,
    total: order.total,
    // v1.26.0: rincian voucher — subtotal dicoret + kode yang dipakai.
    subtotal: order.subtotal ?? null,
    voucher: order.voucher ?? null,
    status: order.status,
    statusReason: order.statusReason,
    statusUpdatedAt: order.statusUpdatedAt,
    createdAt: order.createdAt,
    history: order.history,
  });
}
