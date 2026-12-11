import type { VoucherRecord } from "@/lib/site-features/types";
import { isWithinWindow } from "@/lib/site-features/types";

/**
 * Voucher diskon — logika murni (v1.26.0), aman dipakai client & server.
 *
 * Aturan:
 * - Diskon persen dibulatkan KE BAWAH ke kelipatan Rp500 (pembeli tidak
 *   pernah membayar lebih dari yang diiklankan — selaras promo engine).
 * - Diskon tidak pernah melebihi nilai belanja (total tidak minus).
 * - Voucher dipakai SETELAH harga promo event — dua-duanya bisa menumpuk
 *   dalam satu pesanan (keputusan bisnis: voucher = insentif tambahan).
 */

export const VOUCHER_CODE_RE = /^[A-Z0-9]{3,16}$/;

/** Alphabet tanpa karakter membingungkan (0/O, 1/I/L, U — selaras ID Order). */
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTVWXYZ23456789";

/** Normalisasi input pengguna: huruf besar, buang non-alfanumerik. */
export function normalizeVoucherCode(input: string): string {
  return input
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 16);
}

/** Kode acak 8 karakter — untuk tombol "buat otomatis" di panel voucher. */
export function randomVoucherCode(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const b of bytes) out += CODE_ALPHABET[b % CODE_ALPHABET.length];
  return out;
}

/** Potongan (bukan harga akhir) yang diberikan voucher untuk suatu belanja. */
export function voucherDiscount(v: VoucherRecord, amountIdr: number): number {
  let discount: number;
  if (v.type === "percent") {
    discount = Math.floor((amountIdr * (v.percentOff ?? 0)) / 100);
    discount = Math.floor(discount / 500) * 500;
  } else {
    discount = v.amountOff ?? 0;
  }
  return Math.max(0, Math.min(discount, amountIdr));
}

export type VoucherCheck =
  | { ok: true; discount: number; voucher: VoucherRecord }
  | { ok: false; reason: "not-found" | "inactive" | "window" | "quota" | "min-spend"; message: string };

function idr(n: number): string {
  return `Rp${n.toLocaleString("id-ID")}`;
}

/**
 * Validasi lengkap satu voucher terhadap nilai belanja — dipakai endpoint
 * pratinjau (validate) maupun penebusan server (redeem).
 */
export function checkVoucher(
  v: VoucherRecord | undefined,
  amountIdr: number,
  now: Date = new Date()
): VoucherCheck {
  if (!v) {
    return { ok: false, reason: "not-found", message: "Kode voucher tidak ditemukan." };
  }
  // not-found / inactive / window digabung generik — anti enumerasi kode.
  if (!v.active || !isWithinWindow(now, v.startsAt, v.endsAt)) {
    return { ok: false, reason: "inactive", message: "Kode voucher tidak berlaku." };
  }
  if (v.usedCount >= v.maxRedemptions) {
    return { ok: false, reason: "quota", message: "Kuota voucher ini sudah habis." };
  }
  if (amountIdr < v.minSpend) {
    return {
      ok: false,
      reason: "min-spend",
      message: `Minimal belanja ${idr(v.minSpend)} untuk voucher ini.`,
    };
  }
  return { ok: true, discount: voucherDiscount(v, amountIdr), voucher: v };
}

/** Ringkasan singkat untuk kartu UI: "-10%" atau "-Rp5.000". */
export function describeVoucherValue(v: Pick<VoucherRecord, "type" | "percentOff" | "amountOff">): string {
  if (v.type === "percent") return `-${v.percentOff}%`;
  return `-${idr(v.amountOff ?? 0)}`;
}
