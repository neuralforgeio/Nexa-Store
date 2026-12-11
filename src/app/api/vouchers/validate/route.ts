import { NextRequest } from "next/server";
import { z } from "zod";
import { clientIp, jsonError, jsonOk } from "@/lib/api/http";
import { rateLimit } from "@/lib/api/rate-limit";
import { readVouchers } from "@/lib/promo/voucher-server";
import { checkVoucher, normalizeVoucherCode, VOUCHER_CODE_RE } from "@/lib/promo/voucher";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Pratinjau voucher (v1.26.0) — dipanggil checkout saat pembeli menekan
 * "Pakai". Baca-saja: tidak menaikkan kuota; penebusan sungguhan (atomik)
 * terjadi di POST /api/orders saat pesanan dibuat.
 *
 * Anti brute-force kode: 10 percobaan / 5 menit / IP.
 */

const validateSchema = z.object({
  code: z.string().trim().min(1).max(24),
  amount: z.number().int().min(0).max(100_000_000),
});

export async function POST(req: NextRequest) {
  const ip = clientIp(req);
  const rl = rateLimit(`voucher-validate:${ip}`, 10, 5 * 60_000);
  if (!rl.ok) {
    return jsonError(429, "rate-limited", "Terlalu banyak percobaan. Tunggu sebentar.");
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "bad-request", "Permintaan tidak valid.");
  }
  const parsed = validateSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, "validation", "Data voucher tidak valid.");
  }

  const code = normalizeVoucherCode(parsed.data.code);
  if (!VOUCHER_CODE_RE.test(code)) {
    return jsonOk({ valid: false, message: "Format kode voucher tidak sesuai." });
  }

  const file = await readVouchers();
  const check = checkVoucher(file.vouchers[code], parsed.data.amount);
  if (!check.ok) {
    // 200 + valid:false — kegagalan pratinjau bukan error server; UI tinggal
    // menampilkan pesannya.
    return jsonOk({ valid: false, message: check.message });
  }
  return jsonOk({
    valid: true,
    code,
    label: check.voucher.label,
    discount: check.discount,
    finalTotal: Math.max(0, parsed.data.amount - check.discount),
  });
}
