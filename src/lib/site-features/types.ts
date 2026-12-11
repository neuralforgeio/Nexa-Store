/**
 * Site-features domain types (v1.3.0): promos, banners, schedules, live chat,
 * analytics. Client-safe (no node/next imports) — shared by storefront UI,
 * developer panel, API routes, and the Telegram bot's view of the data.
 */

// ---------------------------------------------------------------------------
// Promo engine
// ---------------------------------------------------------------------------

export type PromoEvent = {
  id: string;
  title: string;
  /** global = semua game; game = satu game (gameId). */
  scope: "global" | "game";
  gameId?: string;
  /** Potongan harga 1–90 persen. */
  percentOff: number;
  startsAt: string | null;
  endsAt: string | null;
  active: boolean;
  createdAt: string;
  createdBy: string;
};

/** Bentuk promo yang aman untuk pengunjung (tanpa metadata internal). */
export type PublicPromo = {
  id: string;
  title: string;
  scope: "global" | "game";
  gameId: string | null;
  percentOff: number;
  endsAt: string | null;
};

// ---------------------------------------------------------------------------
// Voucher diskon (v1.26.0) — kode yang diketik pembeli saat checkout.
// Beda dengan promo event: promo memotong harga otomatis di semua storefront,
// voucher adalah kode rahasia terbatas kuota yang dipakai eksplisit.
// ---------------------------------------------------------------------------

export type VoucherRecord = {
  /** Kode unik huruf besar + angka 3–16 karakter — sekaligus kunci peta. */
  code: string;
  label: string;
  /** percent = potongan %; fixed = potongan nominal IDR. */
  type: "percent" | "fixed";
  /** Hadir saat type=percent (1–90). */
  percentOff?: number;
  /** Hadir saat type=fixed (kelipatan Rp500). */
  amountOff?: number;
  /** Minimal belanja IDR — 0 = tanpa minimum. */
  minSpend: number;
  /** Kuota total pemakaian (>= 1). */
  maxRedemptions: number;
  usedCount: number;
  startsAt: string | null;
  endsAt: string | null;
  active: boolean;
  createdAt: string;
  createdBy: string;
};

// ---------------------------------------------------------------------------
// Announcement banners
// ---------------------------------------------------------------------------

export type BannerSeverity = "info" | "sukses" | "peringatan" | "penting";

export type BannerRecord = {
  id: string;
  severity: BannerSeverity;
  title: string;
  message: string;
  ctaLabel?: string;
  ctaHref?: string;
  startsAt: string | null;
  endsAt: string | null;
  enabled: boolean;
  createdAt: string;
  createdBy: string;
};

export type PublicBanner = {
  id: string;
  severity: BannerSeverity;
  title: string;
  message: string;
  ctaLabel: string | null;
  ctaHref: string | null;
};

// ---------------------------------------------------------------------------
// Scheduled tasks (executor lives in the Telegram bot service)
// ---------------------------------------------------------------------------

export type ScheduleTaskType =
  | "maintenance-on"
  | "maintenance-off"
  | "lockdown-on"
  | "lockdown-off"
  | "banner-on"
  | "banner-off"
  | "promo-on"
  | "promo-off"
  | "announcement-set"
  | "reminder";

export type ScheduleTaskStatus = "pending" | "done" | "failed" | "cancelled";

export type ScheduleTask = {
  id: string;
  label: string;
  type: ScheduleTaskType;
  /** Argumen per tipe: note/reason (gate), bannerId/promoId, text (reminder/announcement), scope+routes. */
  payload: {
    note?: string;
    bannerId?: string;
    promoId?: string;
    text?: string;
    scope?: "all" | "routes";
    routes?: string[];
  };
  runAt: string;
  status: ScheduleTaskStatus;
  createdAt: string;
  createdBy: string;
  lastResult?: string;
  completedAt?: string;
};

// ---------------------------------------------------------------------------
// Live chat
// ---------------------------------------------------------------------------

export type ChatMessage = {
  id: string;
  /** v1.14.0: "bot" = balasan otomatis Nexa Bot (AI lokal). */
  from: "user" | "owner" | "bot";
  text: string;
  at: string;
};

export type ChatConversation = {
  id: string;
  name: string | null;
  createdAt: string;
  messages: ChatMessage[];
  lastMessageAt: string;
  unreadByOwner: number;
  ownerLastReadAt: string | null;
  /** v1.18.0: produk tertunda agent — dipakai bot untuk mengisi data akun
   * yang dikirim lanjutan ("id saya 123…"). Optional: file lama valid.
   * v1.21.0: productId/gameId nullable (entri bisa berupa opsi pilihan saja)
   * + options/optionsAt — memori daftar yang barusan bot tampilkan, supaya
   * balasan "1" / "yang termurah" / "masukin yang point blank itu" langsung
   * dieksekusi add_to_cart oleh lapisan pick (nexa-pick.js). */
  agent?: {
    productId?: string | null;
    gameId?: string | null;
    at: string;
    filled?: Record<string, string>;
    customerName?: string;
    options?: { productId: string; gameId: string; label: string; price: number }[];
    optionsAt?: string;
  } | null;
};

/** Ringkasan percakapan untuk daftar di panel/bot. */
export type ConversationSummary = {
  id: string;
  name: string | null;
  createdAt: string;
  lastMessageAt: string;
  unreadByOwner: number;
  messageCount: number;
  lastText: string;
  lastFrom: "user" | "owner" | "bot" | null;
};

// ---------------------------------------------------------------------------
// Testimoni customer (v1.23.0) — bukti ulasan berfoto, diunggah admin/dev.
// Gambar tersimpan sebagai data URI di data/store/testimonials.json (dual-mode
// FS/GitHub) — permanen di penyimpanan toko, aman walau file di HP dihapus.
// ---------------------------------------------------------------------------

export type TestimonialRecord = {
  id: string;
  title: string;
  description: string;
  /** Nama customer pemberi testimoni (null = tampil sebagai customer toko). */
  customerName: string | null;
  /** Bintang 1–5. */
  rating: number;
  /** Foto bukti (1–6): data URI hasil kompresi klien atau URL http(s). */
  images: string[];
  /** Indeks foto yang dijadikan thumbnail (0 = foto pertama, otomatis). */
  thumbnailIndex: number;
  /** Thumbnail khusus hasil unggahan terpisah — menimpa thumbnailIndex. */
  customThumbnail: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
};

/** Kartu testimoni untuk daftar publik (tanpa array foto penuh — hemat kuota). */
export type PublicTestimonialSummary = {
  id: string;
  title: string;
  description: string;
  customerName: string | null;
  rating: number;
  thumbnail: string;
  imageCount: number;
  createdAt: string;
};

/** Detail testimoni untuk dialog galeri (semua foto ikut). */
export type PublicTestimonialDetail = PublicTestimonialSummary & {
  images: string[];
};

/** Resolusi thumbnail: unggahan khusus → foto terpilih → foto pertama. */
export function effectiveThumbnail(t: TestimonialRecord): string {
  return (
    t.customThumbnail ??
    t.images[t.thumbnailIndex] ??
    t.images[0] ??
    ""
  );
}

export function toPublicTestimonialSummary(t: TestimonialRecord): PublicTestimonialSummary {
  return {
    id: t.id,
    title: t.title,
    description: t.description,
    customerName: t.customerName,
    rating: t.rating,
    thumbnail: effectiveThumbnail(t),
    imageCount: t.images.length,
    createdAt: t.createdAt,
  };
}

export function toPublicTestimonialDetail(t: TestimonialRecord): PublicTestimonialDetail {
  return { ...toPublicTestimonialSummary(t), images: t.images };
}

// ---------------------------------------------------------------------------
// Analytics
// ---------------------------------------------------------------------------

export type AnalyticsDayStat = {
  views: number;
  uniques: number;
  byPath: Record<string, number>;
  byReferrer: Record<string, number>;
  byDevice: Record<string, number>;
  events: Record<string, number>;
};

export type AnalyticsFile = {
  days: Record<string, AnalyticsDayStat>;
  /** tokenHash → tanggal (WIB) kunjungan terakhir — untuk hitung uniques. */
  visitors: Record<string, string>;
  /** Timestamp pageview terakhir (epoch ms) — dipangkas; untuk pengunjung live. */
  recent: number[];
};

export type AnalyticsSummary = {
  today: AnalyticsDayStat;
  last7: AnalyticsDayStat;
  last30: AnalyticsDayStat;
  series: Array<{ date: string; views: number; uniques: number }>;
  topPages: Array<{ path: string; views: number }>;
  topReferrers: Array<{ referrer: string; views: number }>;
  devices: Array<{ device: string; views: number }>;
  live: number;
  totalViews: number;
};

// ---------------------------------------------------------------------------
// Window helpers (shared client/server)
// ---------------------------------------------------------------------------

/** Apakah event berjendela waktu (promo/banner) sedang berlaku sekarang. */
export function isWithinWindow(now: Date, startsAt: string | null, endsAt: string | null): boolean {
  if (startsAt && now.getTime() < Date.parse(startsAt)) return false;
  if (endsAt && now.getTime() >= Date.parse(endsAt)) return false;
  return true;
}

export function activePromos(promos: PromoEvent[], now: Date = new Date()): PromoEvent[] {
  return promos.filter(
    (p) => p.active && isWithinWindow(now, p.startsAt, p.endsAt)
  );
}

export function activeBanners(banners: BannerRecord[], now: Date = new Date()): BannerRecord[] {
  return banners.filter((b) => b.enabled && isWithinWindow(now, b.startsAt, b.endsAt));
}

export function toPublicPromo(p: PromoEvent): PublicPromo {
  return {
    id: p.id,
    title: p.title,
    scope: p.scope,
    gameId: p.gameId ?? null,
    percentOff: p.percentOff,
    endsAt: p.endsAt,
  };
}

export function toPublicBanner(b: BannerRecord): PublicBanner {
  return {
    id: b.id,
    severity: b.severity,
    title: b.title,
    message: b.message,
    ctaLabel: b.ctaLabel ?? null,
    ctaHref: b.ctaHref ?? null,
  };
}
