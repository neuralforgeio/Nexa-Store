import { NextRequest } from "next/server";
import { z } from "zod";
import { jsonError, jsonOk, requireCapability, getSession } from "@/lib/api/http";
import { updateFeature, readFeature } from "@/lib/site-features/store";
import { parseVouchers, type VouchersFile } from "@/lib/site-features/schema";
import { normalizeVoucherCode, randomVoucherCode, VOUCHER_CODE_RE } from "@/lib/promo/voucher";
import type { VoucherRecord } from "@/lib/site-features/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Panel Voucher (v1.26.0) — CRUD kode diskon untuk Admin/Developer.
 * Voucher hidup di data/store/vouchers.json (runtime-read): membuat/mengubah
 * berlaku seketika tanpa deploy, sama seperti promo & banner.
 *
 * GET    → daftar voucher (terbaru dulu).
 * POST   → buat voucher (kode otomatis bila tidak diisi).
 * PATCH  → ubah label/kuota/periode/aktif (maxRedemptions tidak boleh
 *          lebih kecil dari usedCount yang sudah terpakai).
 * DELETE ?code= → hapus permanen.
 */

const MAX_VOUCHERS = 40;

const isoOrNull = z
  .string()
  .datetime()
  .nullable()
  .optional()
  .transform((v) => v ?? null);

const createSchema = z
  .object({
    code: z
      .string()
      .trim()
      .max(16)
      .optional()
      .transform((v) => (v ? normalizeVoucherCode(v) : "")),
    label: z.string().trim().min(3).max(60),
    type: z.enum(["percent", "fixed"]),
    percentOff: z.number().int().min(1).max(90).optional(),
    amountOff: z.number().int().min(500).max(10_000_000).optional(),
    minSpend: z.number().int().min(0).max(10_000_000).optional(),
    maxRedemptions: z.number().int().min(1).max(100_000).optional(),
    startsAt: isoOrNull,
    endsAt: isoOrNull,
  })
  .refine((v) => (v.type === "percent" ? typeof v.percentOff === "number" : typeof v.amountOff === "number"), {
    message: "percent → isi diskon %, fixed → isi nominal Rp.",
  });

const patchSchema = z.object({
  code: z.string().regex(VOUCHER_CODE_RE),
  active: z.boolean().optional(),
  label: z.string().trim().min(3).max(60).optional(),
  minSpend: z.number().int().min(0).max(10_000_000).optional(),
  maxRedemptions: z.number().int().min(1).max(100_000).optional(),
  startsAt: isoOrNull,
  endsAt: isoOrNull,
});

function validateWindow(startsAt: string | null, endsAt: string | null): string | null {
  if (startsAt && Number.isNaN(Date.parse(startsAt))) return "Waktu mulai tidak valid.";
  if (endsAt && Number.isNaN(Date.parse(endsAt))) return "Waktu selesai tidak valid.";
  if (startsAt && endsAt && Date.parse(endsAt) <= Date.parse(startsAt)) {
    return "Waktu selesai harus setelah waktu mulai.";
  }
  return null;
}

export async function GET(req: NextRequest) {
  const denied = await requireCapability(req, "vouchers.manage");
  if (denied) return denied;
  const file = parseVouchers(await readFeature("vouchers"));
  const vouchers = Object.values(file.vouchers).sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
  );
  return jsonOk({ vouchers, limit: MAX_VOUCHERS });
}

export async function POST(req: NextRequest) {
  const denied = await requireCapability(req, "vouchers.manage");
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
    return jsonError(400, "validation", parsed.error.issues[0]?.message ?? "Data voucher tidak valid.");
  }
  const input = parsed.data;

  let code = input.code;
  if (!code) code = randomVoucherCode();
  if (!VOUCHER_CODE_RE.test(code)) {
    return jsonError(400, "validation", "Kode 3–16 karakter huruf/angka (tanpa spasi).");
  }
  const windowError = validateWindow(input.startsAt, input.endsAt);
  if (windowError) return jsonError(400, "validation", windowError);

  try {
    let created: VoucherRecord | null = null;
    await updateFeature<VouchersFile>("vouchers", "voucher: create", (currentRaw) => {
      const cur = parseVouchers(currentRaw);
      if (cur.vouchers[code]) throw new Error("duplicate");
      if (Object.keys(cur.vouchers).length >= MAX_VOUCHERS) throw new Error("limit");
      const voucher: VoucherRecord = {
        code,
        label: input.label,
        type: input.type,
        ...(input.type === "percent" ? { percentOff: input.percentOff } : { amountOff: input.amountOff }),
        minSpend: input.minSpend ?? 0,
        maxRedemptions: input.maxRedemptions ?? 100,
        usedCount: 0,
        startsAt: input.startsAt,
        endsAt: input.endsAt,
        active: true,
        createdAt: new Date().toISOString(),
        createdBy: session.email as string,
      };
      created = voucher;
      return { vouchers: { ...cur.vouchers, [code]: voucher } };
    });
    return jsonOk({ voucher: created });
  } catch (e) {
    const msg = (e as Error).message;
    if (msg === "duplicate") {
      return jsonError(409, "voucher.duplicate", "Kode itu sudah dipakai voucher lain.");
    }
    if (msg === "limit") {
      return jsonError(400, "voucher.limit", `Maksimal ${MAX_VOUCHERS} voucher. Hapus yang lama dulu.`);
    }
    return jsonError(502, "voucher.failed", "Voucher gagal dibuat. Coba lagi.");
  }
}

export async function PATCH(req: NextRequest) {
  const denied = await requireCapability(req, "vouchers.manage");
  if (denied) return denied;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "bad-request", "Permintaan tidak valid.");
  }
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, "validation", "Perubahan voucher tidak valid.");
  }
  const input = parsed.data;
  const windowError = validateWindow(input.startsAt ?? null, input.endsAt ?? null);
  if (windowError) return jsonError(400, "validation", windowError);

  try {
    await updateFeature<VouchersFile>("vouchers", "voucher: update", (currentRaw) => {
      const cur = parseVouchers(currentRaw);
      const prev = cur.vouchers[input.code];
      if (!prev) throw new Error("not-found");
      if (input.maxRedemptions !== undefined && input.maxRedemptions < prev.usedCount) {
        throw new Error("quota-below-used");
      }
      const next: VoucherRecord = {
        ...prev,
        ...(input.active !== undefined ? { active: input.active } : {}),
        ...(input.label !== undefined ? { label: input.label } : {}),
        ...(input.minSpend !== undefined ? { minSpend: input.minSpend } : {}),
        ...(input.maxRedemptions !== undefined ? { maxRedemptions: input.maxRedemptions } : {}),
        ...(input.startsAt !== undefined ? { startsAt: input.startsAt } : {}),
        ...(input.endsAt !== undefined ? { endsAt: input.endsAt } : {}),
      };
      return { vouchers: { ...cur.vouchers, [input.code]: next } };
    });
    return jsonOk({ ok: true });
  } catch (e) {
    const msg = (e as Error).message;
    if (msg === "not-found") return jsonError(404, "voucher.not-found", "Voucher tidak ditemukan.");
    if (msg === "quota-below-used") {
      return jsonError(400, "validation", "Kuota baru tidak boleh lebih kecil dari pemakaian yang sudah ada.");
    }
    return jsonError(502, "voucher.failed", "Voucher gagal diperbarui. Coba lagi.");
  }
}

export async function DELETE(req: NextRequest) {
  const denied = await requireCapability(req, "vouchers.manage");
  if (denied) return denied;
  const code = req.nextUrl.searchParams.get("code") ?? "";
  if (!VOUCHER_CODE_RE.test(code)) {
    return jsonError(400, "validation", "Kode voucher tidak valid.");
  }

  try {
    await updateFeature<VouchersFile>("vouchers", "voucher: delete", (currentRaw) => {
      const cur = parseVouchers(currentRaw);
      if (!cur.vouchers[code]) throw new Error("not-found");
      const vouchers = { ...cur.vouchers };
      delete vouchers[code];
      return { vouchers };
    });
    return jsonOk({ ok: true });
  } catch (e) {
    if ((e as Error).message === "not-found") {
      return jsonError(404, "voucher.not-found", "Voucher tidak ditemukan.");
    }
    return jsonError(502, "voucher.failed", "Voucher gagal dihapus. Coba lagi.");
  }
}
