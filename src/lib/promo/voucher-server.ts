import { readFeature, updateFeature } from "@/lib/site-features/store";
import { parseVouchers, type VouchersFile } from "@/lib/site-features/schema";
import { checkVoucher, voucherDiscount } from "./voucher";
import type { VoucherRecord } from "@/lib/site-features/types";

/**
 * Penebusan voucher di sisi server (v1.26.0).
 *
 * redeemVoucher: validasi + kenaikan usedCount dalam SATU read-modify-write
 * (atomik terhadap penulisan file lain) — dua pesanan bersamaan tidak bisa
 * menembus kuota yang sama. refundVoucher: kompensasi best-effort bila
 * pesanan gagal tersimpan SETELAH voucher ditebus (usedCount dikembalikan).
 */

class VoucherRedeemError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VoucherRedeemError";
  }
}

export type RedemptionResult =
  | { ok: true; discount: number; voucher: VoucherRecord }
  | { ok: false; message: string };

/** Tebus voucher: naikkan usedCount sekali (atomik) + hitung potongannya. */
export async function redeemVoucher(code: string, amountIdr: number): Promise<RedemptionResult> {
  try {
    const file = await updateFeature<VouchersFile>("vouchers", "voucher: redeem", (currentRaw) => {
      const cur = parseVouchers(currentRaw);
      const check = checkVoucher(cur.vouchers[code], amountIdr);
      if (!check.ok) throw new VoucherRedeemError(check.message);
      return {
        vouchers: {
          ...cur.vouchers,
          [code]: { ...check.voucher, usedCount: check.voucher.usedCount + 1 },
        },
      };
    });
    const v = file.vouchers[code];
    if (!v) return { ok: false, message: "Voucher gagal diproses. Coba lagi." };
    return { ok: true, discount: voucherDiscount(v, amountIdr), voucher: v };
  } catch (e) {
    if (e instanceof VoucherRedeemError) return { ok: false, message: e.message };
    return { ok: false, message: "Voucher gagal diproses. Coba lagi." };
  }
}

/** Kompensasi: pesanan gagal tersimpan setelah penebusan → kuota dikembalikan. */
export async function refundVoucher(code: string): Promise<void> {
  try {
    await updateFeature<VouchersFile>("vouchers", "voucher: refund", (currentRaw) => {
      const cur = parseVouchers(currentRaw);
      const v = cur.vouchers[code];
      if (!v || v.usedCount <= 0) return cur;
      return { vouchers: { ...cur.vouchers, [code]: { ...v, usedCount: v.usedCount - 1 } } };
    });
  } catch {
    // best-effort — kegagalan kompensasi tidak boleh menggagalkan pesanan
  }
}

/** Baca peta voucher (untuk pratinjau/validate — tanpa menaikkan kuota). */
export async function readVouchers(): Promise<VouchersFile> {
  try {
    return parseVouchers(await readFeature("vouchers"));
  } catch {
    return { vouchers: {} };
  }
}
