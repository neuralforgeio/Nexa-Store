/** Phone normalization for wa.me deep links. */

/**
 * Normalizes a configured store number to wa.me digit format.
 * "+62 888-6567-888" → "628886567888". Returns null when unusable.
 */
export function toWaDigits(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  if (trimmed.startsWith("+")) {
    const digits = trimmed.replace(/\D/g, "");
    return digits.length >= 8 && digits.length <= 15 ? digits : null;
  }
  // Local format "0888..." → country code 62 (Indonesian store default).
  const digits = trimmed.replace(/\D/g, "");
  if (digits.startsWith("0")) {
    const converted = `62${digits.slice(1)}`;
    return converted.length >= 8 && converted.length <= 15 ? converted : null;
  }
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}

/** Human display: keeps the configured formatting, e.g. "+62 888-6567-888". */
export function displayPhone(raw: string): string {
  return raw.trim();
}

/* ── Nomor WhatsApp pembeli (v1.24.0) ────────────────────────────────
 * Riwayat pesanan per nomor WA: pembeli mengisi nomornya sekali saat
 * checkout (opsional), sistem menyimpan bentuk normal 62xxxxxxxxxx,
 * lalu halaman Lacak bisa menampilkan semua pesanan nomor itu.
 */

/** Bentuk normal yang disimpan/dicari: 628 + 8–11 digit (ponsel Indonesia). */
export const BUYER_WA_RE = /^628\d{8,11}$/;

/**
 * Normalisasi nomor WA pembeli — menerima 08xx, 628xx, +628xx, dengan
 * spasi/tanda hubung/titik. Hasil selalu 62xxxxxxxxxx, atau null bila
 * tidak bisa dibaca sebagai nomor Indonesia yang masuk akal.
 */
export function normalizeBuyerWhatsApp(raw: string): string | null {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return null;
  let d = digits;
  if (d.startsWith("620")) d = `62${d.slice(3)}`; // 620812… → 62812…
  else if (d.startsWith("0")) d = `62${d.slice(1)}`; // 0812… → 62812…
  return BUYER_WA_RE.test(d) ? d : null;
}

/** Tampilan ramah: 6281234567890 → "+62 812-3456-7890". */
export function prettyWa(digits: string): string {
  const m = /^62(\d{2,3})(\d{3,4})(\d{0,4})(\d*)$/.exec(digits);
  if (!m) return digits;
  const [, a, b, c, d] = m;
  return `+62 ${a}-${b}${c ? `-${c}` : ""}${d ? `-${d}` : ""}`;
}

/** localStorage: nomor WA pembeli — cukup sekali isi, kunjungan berikutnya
 *  otomatis terisi (sensasi "dikenal" tanpa akun). */
export const BUYER_WA_KEY = "nexa.customer.wa";

export function readStoredWa(): string {
  try {
    const v = window.localStorage.getItem(BUYER_WA_KEY);
    return v && BUYER_WA_RE.test(v) ? v : "";
  } catch {
    return "";
  }
}

export function storeWa(normalized: string): void {
  try {
    if (BUYER_WA_RE.test(normalized)) {
      window.localStorage.setItem(BUYER_WA_KEY, normalized);
    }
  } catch {
    // private mode dsb. — simpan gagal, tidak fatal
  }
}
