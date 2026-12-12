import { z } from "zod";
import type { AnalyticsFile, AnalyticsDayStat } from "./types";

/**
 * Zod schemas for the site-features data files. Every read from persistence
 * passes through here; unknown/absent files bootstrap to safe defaults.
 */

export const promoEventSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(3).max(60),
  scope: z.enum(["global", "game"]),
  gameId: z.string().min(1).optional(),
  percentOff: z.number().int().min(1).max(90),
  startsAt: z.string().datetime().nullable(),
  endsAt: z.string().datetime().nullable(),
  active: z.boolean(),
  createdAt: z.string().datetime(),
  createdBy: z.string().min(1),
});

export const bannerRecordSchema = z.object({
  id: z.string().min(1),
  severity: z.enum(["info", "sukses", "peringatan", "penting"]),
  title: z.string().min(3).max(80),
  message: z.string().min(3).max(300),
  ctaLabel: z.string().min(2).max(30).optional(),
  ctaHref: z.string().min(1).max(300).optional(),
  startsAt: z.string().datetime().nullable(),
  endsAt: z.string().datetime().nullable(),
  enabled: z.boolean(),
  createdAt: z.string().datetime(),
  createdBy: z.string().min(1),
});

export const scheduleTaskSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(3).max(80),
  type: z.enum([
    "maintenance-on",
    "maintenance-off",
    "lockdown-on",
    "lockdown-off",
    "banner-on",
    "banner-off",
    "promo-on",
    "promo-off",
    "announcement-set",
    "reminder",
  ]),
  payload: z.object({
    note: z.string().max(300).optional(),
    bannerId: z.string().min(1).optional(),
    promoId: z.string().min(1).optional(),
    text: z.string().max(500).optional(),
    scope: z.enum(["all", "routes"]).optional(),
    routes: z.array(z.string()).max(12).optional(),
  }),
  runAt: z.string().datetime(),
  status: z.enum(["pending", "done", "failed", "cancelled"]),
  createdAt: z.string().datetime(),
  createdBy: z.string().min(1),
  lastResult: z.string().max(500).optional(),
  completedAt: z.string().datetime().optional(),
});

export const chatMessageSchema = z.object({
  id: z.string().min(1),
  // v1.14.0: "bot" = balasan otomatis Nexa Bot (AI lokal).
  from: z.enum(["user", "owner", "bot"]),
  text: z.string().min(1).max(800),
  at: z.string().datetime(),
});

export const chatConversationSchema = z.object({
  id: z.string().min(6).max(64),
  name: z.string().min(1).max(40).nullable(),
  createdAt: z.string().datetime(),
  messages: z.array(chatMessageSchema).max(400),
  lastMessageAt: z.string().datetime(),
  unreadByOwner: z.number().int().min(0),
  ownerLastReadAt: z.string().datetime().nullable(),
  // v1.18.0: produk tertunda agent (transaksi via chat). Optional — file
  // lama tanpa field ini tetap valid.
  // v1.21.0: productId/gameId kini nullable (entri bisa berupa OPsi pilihan
  // saja — daftar budget/harga yang barusan bot tampilkan), + options/
  // optionsAt untuk memori pilihan ("1"/"yang termurah" dieksekusi pick).
  agent: z
    .object({
      productId: z.string().min(1).max(120).nullable().optional(),
      gameId: z.string().min(1).max(120).nullable().optional(),
      at: z.string().datetime(),
      filled: z.record(z.string(), z.string()).optional(),
      customerName: z.string().max(80).optional(),
      options: z
        .array(
          z.object({
            productId: z.string().min(1).max(120),
            gameId: z.string().min(1).max(120),
            label: z.string().min(1).max(120),
            price: z.number().int().min(0).max(100_000_000),
          })
        )
        .max(8)
        .optional(),
      optionsAt: z.string().datetime().optional(),
    })
    .nullable()
    .optional(),
});

const dayStatSchema = z.object({
  views: z.number().int().min(0),
  uniques: z.number().int().min(0),
  byPath: z.record(z.string(), z.number().int().min(0)),
  byReferrer: z.record(z.string(), z.number().int().min(0)),
  byDevice: z.record(z.string(), z.number().int().min(0)),
  events: z.record(z.string(), z.number().int().min(0)),
});

export const analyticsFileSchema = z.object({
  days: z.record(z.string(), dayStatSchema),
  visitors: z.record(z.string(), z.string()),
  recent: z.array(z.number().int().min(0)),
});

/**
 * Testimoni customer (v1.23.0) — data/store/testimonials.json.
 * Gambar = data URI (di-kompresi klien) atau URL http(s); SVG data URI
 * DITOLAK karena bisa membawa script (permukaan XSS tersimpan).
 */
export const testimonialImageSchema = z
  .string()
  .min(8)
  .max(320_000)
  .refine(
    (v) =>
      /^https?:\/\//i.test(v) ||
      /^data:image\/(?:png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/i.test(v),
    { message: "Gambar harus PNG/JPEG/WebP (data URI atau URL http)." }
  );

export const testimonialRecordSchema = z.object({
  id: z.string().regex(/^tst_[a-z0-9]+$/),
  title: z.string().trim().min(3).max(80),
  description: z.string().trim().min(3).max(600),
  customerName: z.string().trim().min(1).max(40).nullable(),
  rating: z.number().int().min(1).max(5),
  images: z.array(testimonialImageSchema).min(1).max(6),
  thumbnailIndex: z.number().int().min(0),
  customThumbnail: testimonialImageSchema.max(200_000).nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  createdBy: z.string().min(1),
});

export const testimonialsFileSchema = z.object({
  testimonials: z.array(testimonialRecordSchema).max(24),
});

export type TestimonialsFile = z.infer<typeof testimonialsFileSchema>;

export const promosFileSchema = z.object({ promos: z.array(promoEventSchema) });
export const bannersFileSchema = z.object({ banners: z.array(bannerRecordSchema) });
export const schedulesFileSchema = z.object({ tasks: z.array(scheduleTaskSchema) });
export const chatFileSchema = z.object({ conversations: z.array(chatConversationSchema).max(50) });

/**
 * State bot Telegram (v1.4.0) — dipakai runtime webhook serverless untuk
 * menyimpan pairing pemilik secara permanen (write-through GitHub di produksi).
 * TIDAK ikut bundle publik /api/site-features — hanya dibaca route webhook.
 * v1.14.0: + nexaBot.autoReply — saklar mode jawab obrolan (AI otomatis vs
 * manual oleh admin/developer). Absent = AKTIF (default dijawab AI).
 */
export const botStateFileSchema = z.object({
  owner: z
    .object({
      userId: z.number().int(),
      chatId: z.number().int(),
      pairedAt: z.string().datetime(),
    })
    .nullable(),
  nexaBot: z.object({ autoReply: z.boolean() }).optional(),
});

export type PromosFile = z.infer<typeof promosFileSchema>;
export type BannersFile = z.infer<typeof bannersFileSchema>;
export type SchedulesFile = z.infer<typeof schedulesFileSchema>;
export type ChatFile = z.infer<typeof chatFileSchema>;
export type BotStateFile = z.infer<typeof botStateFileSchema>;
export type ReportsFile = z.infer<typeof reportsFileSchema>;
export type OrdersFile = z.infer<typeof ordersFileSchema>;
export type PushSubsFile = z.infer<typeof pushSubsFileSchema>;

/**
 * Otak Nexa Bot hasil latih ulang panel AI (v1.17.0) — data/store/bot-brain.json.
 * Berisi dataset kustom (hasil impor, langsung hidup via lapisan overlay
 * TF-IDF) + model NLP JSON hasil training (opsional — file besar, dibaca
 * dengan media-type raw di GitHub). Absent = bot memakai otak bawaan repo.
 */
export const customIntentSchema = z.object({
  intent: z.string().regex(/^[a-z0-9][a-z0-9._-]{1,59}$/),
  utterances: z.array(z.string().trim().min(2).max(160)).min(1).max(60),
  answer: z.string().trim().min(1).max(780),
});

export const botBrainFileSchema = z.object({
  version: z.string().min(1).max(30).nullable().optional(),
  trainedAt: z.string().datetime().nullable().optional(),
  intentsCount: z.number().int().min(0).optional(),
  utterancesCount: z.number().int().min(0).optional(),
  /** Model NLP.js hasil training, minified JSON string (± 3-6 MB). */
  modelJson: z.string().min(10).max(14_000_000).optional(),
  customIntents: z.array(customIntentSchema).max(200),
});

export type BotBrainFile = z.infer<typeof botBrainFileSchema>;
export type CustomIntent = z.infer<typeof customIntentSchema>;

/**
 * Laporan pengguna (v1.6.0) — bug / saran fitur / lainnya.
 * v1.8.0: byte media kini tersimpan permanen di data/media/reports/
 * (dual-mode: sandbox FS / GitHub produksi) — `storedAt` menandai laporan
 * yang medianya pasti ada; rekaman lama tanpa field ini dibuat sebelum
 * media disimpan (bytes hanya diteruskan ke Telegram saat itu).
 */
export const reportRecordSchema = z.object({
  id: z.string().min(1),
  type: z.enum(["bug", "feature", "other"]),
  name: z.string().min(1).max(40).nullable(),
  text: z.string().min(1).max(1500),
  media: z
    .object({
      kind: z.enum(["image", "video"]),
      mime: z.string().min(3).max(60),
      size: z.number().int().min(1),
      fileName: z.string().min(1).max(120),
      storedAt: z.string().datetime().optional(),
    })
    .nullable(),
  createdAt: z.string().datetime(),
});

/**
 * Pesanan terlacak (v1.6.0) — dibuat saat checkout (instan/keranjang),
 * status diperbarui admin/developer dari bot Telegram (/lacak-order).
 */
export const orderItemSchema = z.object({
  gameName: z.string().min(1).max(80),
  productName: z.string().min(1).max(120),
  price: z.number().int().min(0),
});

export const orderHistorySchema = z.object({
  status: z.enum(["pending", "processing", "success", "cancel"]),
  at: z.string().datetime(),
  reason: z.string().max(500).nullable(),
});

export const orderRecordSchema = z.object({
  id: z.string().regex(/^NEXA-\d{6}-[A-HJKMNP-TV-Z23-9]{4}$/),
  source: z.enum(["instant", "cart"]),
  summary: z.string().min(1).max(200),
  customerName: z.string().min(1).max(80).nullable(),
  items: z.array(orderItemSchema).max(20),
  total: z.number().int().min(0),
  status: z.enum(["pending", "processing", "success", "cancel"]),
  statusReason: z.string().max(500).nullable(),
  statusUpdatedAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
  history: z.array(orderHistorySchema).max(30),
  // v1.26.0: voucher yang dipakai (opsional — pesanan lama tetap valid).
  // subtotal = total sebelum potongan voucher; total = yang dibayar.
  // FIX demo-v2.4: null diterima — sebelumnya route menulis subtotal:null
  // untuk pesanan tanpa voucher sehingga SELURUH file gagal validasi dan
  // pesanan tidak pernah tersimpan (tidak masuk lacak/Telegram/dashboard).
  subtotal: z.number().int().min(0).nullable().optional(),
  voucher: z
    .object({
      code: z.string().regex(/^[A-Z0-9]{3,16}$/),
      label: z.string().min(1).max(60),
      discount: z.number().int().min(1),
    })
    .nullable()
    .optional(),
});

/**
 * Voucher diskon (v1.26.0) — data/store/vouchers.json. Peta kode → rekaman.
 * `code` pada rekaman harus sama dengan kunci peta (dijaga lapisan API).
 */
export const voucherRecordSchema = z
  .object({
    code: z.string().regex(/^[A-Z0-9]{3,16}$/),
    label: z.string().trim().min(3).max(60),
    type: z.enum(["percent", "fixed"]),
    percentOff: z.number().int().min(1).max(90).optional(),
    amountOff: z.number().int().min(500).max(10_000_000).optional(),
    minSpend: z.number().int().min(0).max(10_000_000),
    maxRedemptions: z.number().int().min(1).max(100_000),
    usedCount: z.number().int().min(0),
    startsAt: z.string().datetime().nullable(),
    endsAt: z.string().datetime().nullable(),
    active: z.boolean(),
    createdAt: z.string().datetime(),
    createdBy: z.string().min(1),
  })
  .refine((v) => (v.type === "percent" ? typeof v.percentOff === "number" : typeof v.amountOff === "number"), {
    message: "Nilai voucher tidak sesuai tipenya (percent → percentOff, fixed → amountOff).",
  });

export const vouchersFileSchema = z.object({
  vouchers: z.record(z.string(), voucherRecordSchema),
});

export type VoucherRecord = z.infer<typeof voucherRecordSchema>;
export type VouchersFile = z.infer<typeof vouchersFileSchema>;

/**
 * Langganan push notification per percakapan chat (v1.6.0).
 * `subs` = langganan pengunjung (tombol bel storefront) — notifikasi balasan
 * admin/bot + status pesanan untuk pembeli.
 */
export const pushSubSchema = z.object({
  endpoint: z.string().url().max(500),
  p256dh: z.string().min(1).max(200),
  auth: z.string().min(1).max(200),
  name: z.string().max(40).nullable(),
  at: z.string().datetime(),
});

/**
 * Langganan push perangkat admin/developer (v1.25.0).
 * `admins` = perangkat pemilik toko yang menyalakan notifikasi dari panel
 * Notifikasi — menerima push saat ada pesanan baru / obrolan baru masuk.
 * Key = conversationIdForToken(token perangkat itu) — mekanisme identitas
 * sama dengan `subs`, peta terpisah supaya alur pengunjung lama tak tersentuh.
 */
export const adminPushEventsSchema = z.object({
  /** Push saat pengunjung membuat pesanan baru (default: true). */
  orders: z.boolean(),
  /** Push saat obrolan baru masuk dari pengunjung (default: true). */
  chat: z.boolean(),
});

export const adminPushSubSchema = z.object({
  endpoint: z.string().url().max(500),
  p256dh: z.string().min(1).max(200),
  auth: z.string().min(1).max(200),
  name: z.string().max(40).nullable(),
  at: z.string().datetime(),
  events: adminPushEventsSchema,
});

export type AdminPushEvents = z.infer<typeof adminPushEventsSchema>;
export type AdminPushSub = z.infer<typeof adminPushSubSchema>;

export const MAX_ADMIN_PUSH_DEVICES = 10;

export const reportsFileSchema = z.object({ reports: z.array(reportRecordSchema).max(200) });
export const ordersFileSchema = z.object({ orders: z.array(orderRecordSchema).max(300) });
// v1.25.0: `admins` opsional — file lama tanpa peta ini tetap lolos parse
// (backwards compatible); penulis lama yang tidak menyebut `admins` TIDAK
// lagi boleh dipakai tanpa menyebar peta ini (lihat push-notify + subscribe).
export const pushSubsFileSchema = z.object({
  subs: z.record(z.string(), pushSubSchema),
  admins: z.record(z.string(), adminPushSubSchema).optional(),
});

// ---------------------------------------------------------------------------
// Defaults + safe parsers (bad data degrades to empty, never 500s the store)
// ---------------------------------------------------------------------------

export const EMPTY_PROMOS: PromosFile = { promos: [] };
export const EMPTY_TESTIMONIALS: TestimonialsFile = { testimonials: [] };
export const EMPTY_BANNERS: BannersFile = { banners: [] };
export const EMPTY_SCHEDULES: SchedulesFile = { tasks: [] };
export const EMPTY_CHAT: ChatFile = { conversations: [] };
export const EMPTY_ANALYTICS: AnalyticsFile = { days: {}, visitors: {}, recent: [] };
export const EMPTY_BOT_STATE: BotStateFile = { owner: null };
export const EMPTY_REPORTS: ReportsFile = { reports: [] };
export const EMPTY_ORDERS: OrdersFile = { orders: [] };
export const EMPTY_PUSH_SUBS: PushSubsFile = { subs: {} };
export const EMPTY_BOT_BRAIN: BotBrainFile = { customIntents: [] };
export const EMPTY_VOUCHERS: VouchersFile = { vouchers: {} };

export function parsePromos(raw: unknown): PromosFile {
  const parsed = promosFileSchema.safeParse(raw);
  return parsed.success ? parsed.data : EMPTY_PROMOS;
}
export function parseBanners(raw: unknown): BannersFile {
  const parsed = bannersFileSchema.safeParse(raw);
  return parsed.success ? parsed.data : EMPTY_BANNERS;
}
export function parseTestimonials(raw: unknown): TestimonialsFile {
  const parsed = testimonialsFileSchema.safeParse(raw);
  return parsed.success ? parsed.data : EMPTY_TESTIMONIALS;
}
export function parseSchedules(raw: unknown): SchedulesFile {
  const parsed = schedulesFileSchema.safeParse(raw);
  return parsed.success ? parsed.data : EMPTY_SCHEDULES;
}
export function parseChat(raw: unknown): ChatFile {
  const parsed = chatFileSchema.safeParse(raw);
  return parsed.success ? parsed.data : EMPTY_CHAT;
}
export function parseAnalytics(raw: unknown): AnalyticsFile {
  const parsed = analyticsFileSchema.safeParse(raw);
  return parsed.success ? parsed.data : EMPTY_ANALYTICS;
}
export function parseReports(raw: unknown): ReportsFile {
  const parsed = reportsFileSchema.safeParse(raw);
  return parsed.success ? parsed.data : EMPTY_REPORTS;
}
export function parseOrders(raw: unknown): OrdersFile {
  const parsed = ordersFileSchema.safeParse(raw);
  return parsed.success ? parsed.data : EMPTY_ORDERS;
}
export function parsePushSubs(raw: unknown): PushSubsFile {
  const parsed = pushSubsFileSchema.safeParse(raw);
  return parsed.success ? parsed.data : EMPTY_PUSH_SUBS;
}
export function parseVouchers(raw: unknown): VouchersFile {
  const parsed = vouchersFileSchema.safeParse(raw);
  return parsed.success ? parsed.data : EMPTY_VOUCHERS;
}

export function emptyDayStat(): AnalyticsDayStat {
  return { views: 0, uniques: 0, byPath: {}, byReferrer: {}, byDevice: {}, events: {} };
}
