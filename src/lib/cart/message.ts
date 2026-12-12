import { formatIdr } from "@/lib/format/idr";
import { productTitle } from "@/lib/whatsapp/template";
import type { OrderField } from "@/lib/catalog/types";
import type { CartRecipient } from "./types";

/**
 * Multi-item cart checkout message + order reference.
 *
 * ONE structured WhatsApp message for the whole cart, written for a human
 * store administrator: plain text, numbered items, explicit account data per
 * item (each game has its own identifiers), and a single total.
 *
 * Promo items carry both prices so the admin can verify the discount at a
 * glance — the effective price is what the customer was charged.
 */

// v1.24.0 fix: "U" dihapus — regex skema data (A-HJKMNP-TV-Z) mengecualikan
// U, sehingga ±12% pesanan (suffix acak mengandung U) gagal tersimpan dengan
// "Pesanan gagal tersimpan" tanpa jejak. Alphabet & regex kini selaras.
const REF_ALPHABET = "ABCDEFGHJKMNPQRSTVWXYZ23456789"; // no 0/O/1/I/L/U

/** NEXA-YYMMDD-XXXX — short, readable, collision-resistant enough client-side. */
export function generateOrderReference(date: Date = new Date()): string {
  const yy = String(date.getFullYear() % 100).padStart(2, "0");
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  let rand = "";
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  for (const b of bytes) rand += REF_ALPHABET[b % REF_ALPHABET.length];
  return `NEXA-${yy}${mm}${dd}-${rand}`;
}

export type CartMessageItem = {
  gameName: string;
  /** Full product title, e.g. "1000 + 50 Valorant Points". */
  productName: string;
  /** demo-v2: jumlah dipesan (>=1). */
  qty?: number;
  priceIdr: number;
  /** Harga sebelum promo — hadir hanya saat diskon aktif. */
  basePriceIdr?: number;
  promoTitle?: string;
  recipient: CartRecipient;
  orderFields: OrderField[];
};

export function buildCartWhatsAppMessage(input: {
  storeName: string;
  reference: string;
  items: CartMessageItem[];
  /** Subtotal sebelum potongan voucher (v1.26.0) — voucher dihitung di sini. */
  total: number;
  promoTotalSaved?: number;
  voucher?: { code: string; label: string; discount: number } | null;
}): string {
  const { storeName, reference, items, total, promoTotalSaved, voucher } = input;
  const line = "────────────────";

  const blocks = items.map((item, i) => {
    const rows: string[] = [];
    rows.push(`${i + 1}. ${item.gameName.toUpperCase()}`);
    rows.push(`Produk: ${item.productName}`);
    const qty = item.qty && item.qty > 1 ? item.qty : 1;
    if (qty > 1) rows.push(`Jumlah: ${qty}x`);
    if (item.basePriceIdr && item.basePriceIdr > item.priceIdr) {
      const promoLabel = item.promoTitle ? ` (promo ${item.promoTitle})` : "";
      rows.push(`Harga: ${formatIdr(item.priceIdr)}${promoLabel} — normal ${formatIdr(item.basePriceIdr)}`);
    } else {
      rows.push(`Harga: ${formatIdr(item.priceIdr)}`);
    }
    if (qty > 1) rows.push(`Subtotal: ${formatIdr(item.priceIdr * qty)}`);
    rows.push(`Nama: ${item.recipient.customerName.trim() || "—"}`);
    for (const f of item.orderFields) {
      const value = (item.recipient.fields[f.key] ?? "").trim();
      rows.push(`${f.label}: ${value || "—"}`);
    }
    const note = item.recipient.note.trim();
    if (note) rows.push(`Catatan: ${note}`);
    return rows.join("\n");
  });

  const promoLines: string[] = [];
  if (promoTotalSaved && promoTotalSaved > 0) {
    promoLines.push(`Hemat promo: ${formatIdr(promoTotalSaved)}`);
  }

  // v1.26.0: voucher — subtotal dicoret, potongan voucher, total bayar.
  const totalLines = voucher && voucher.discount > 0
    ? [
        `Subtotal (${items.length} item): ${formatIdr(total)}`,
        `Voucher ${voucher.code}: -${formatIdr(voucher.discount)}`,
        `Total bayar: ${formatIdr(total - voucher.discount)}`,
      ]
    : [`Total (${items.length} item): ${formatIdr(total)}`];

  return [
    `Halo ${storeName}, saya ingin melakukan pemesanan.`,
    "",
    `ORDER ${storeName.toUpperCase()} — ${reference}`,
    line,
    blocks.join("\n\n"),
    line,
    ...totalLines,
    ...promoLines,
    "",
    "Mohon dikonfirmasi kembali sebelum proses.",
  ].join("\n");
}

/** Convenience: title used for review/history rows. */
export function itemTitle(item: { productName: string }): string {
  return item.productName;
}

export { productTitle };
