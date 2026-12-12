"use client";

import { useMemo, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { RouteLink } from "@/components/shared/route-link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCatalog } from "@/lib/queries";
import { FaqLedger } from "./faq-ledger";
import { displayPhone } from "@/lib/format/phone";
import { formatIdr } from "@/lib/format/idr";
import { buildWhatsAppUrl } from "@/lib/whatsapp/url";
import { ChevronRight, LifeBuoy, Mail, MessageCircle, Search, Send } from "lucide-react";
import { GeoShards } from "@/components/shared/geo-shards";

/** Help / FAQ — pusat bantuan dua kolom ala mockup: pertanyaan + akordeon
 *  di kiri, ilustrasi maskot + kartu Hubungi Kami di kanan. */
export function HelpView() {
  const { data } = useCatalog();
  const reducedMotion = useReducedMotion();
  const [query, setQuery] = useState("");
  const store = data?.store;
  const minPrice = data && data.products.length > 0 ? Math.min(...data.products.map((p) => p.priceIdr)) : null;
  const maxPrice = data && data.products.length > 0 ? Math.max(...data.products.map((p) => p.priceIdr)) : null;

  const faqs: Array<{ q: string; a: string }> = [
    {
      q: "Bagaimana cara top up di Nexa Store?",
      a: "Buka game, pilih nominal, lalu tekan Beli Sekarang. Isi data akun yang diminta, periksa ringkasan pesanan, lalu lanjut ke WhatsApp. Pesan pesanan tersusun otomatis.",
    },
    {
      q: "Berapa lama proses top up?",
      a: "Setelah pesan WhatsApp terkirim, admin mengonfirmasi ketersediaan dan pembayaran, lalu memproses top up. Kecepatan mengikuti jam operasional store.",
    },
    {
      q: "Metode pembayaran apa saja yang tersedia?",
      a: "Metode pembayaran dikonfirmasi admin lewat WhatsApp setelah pesanan diterima. Belum ada pembayaran otomatis di website ini.",
    },
    {
      q: "Bagaimana cara pakai keranjang?",
      a: "Tekan tombol Keranjang pada kartu produk untuk memasukkannya ke keranjang. Keranjang menampung maksimal 5 item, dan setiap item punya kolom data akunnya sendiri — semua pesanan terkirim dalam satu chat WhatsApp.",
    },
    {
      q: "Apakah perlu mendaftar akun?",
      a: "Tidak perlu. Pesanan dikirim langsung dari WhatsApp kamu.",
    },
    {
      q: "Harga di website sudah final?",
      a: "Ya. Harga yang tampil pada kartu produk sudah dikonfirmasi admin. Kalau ada perubahan, admin memberi tahu sebelum pembayaran.",
    },
    {
      q: "Data apa yang perlu diisi?",
      a: "Tergantung game: User ID, Riot ID, UID, atau Zone. Kolom yang perlu diisi muncul otomatis saat memesan.",
    },
    ...(minPrice !== null && maxPrice !== null && Number.isFinite(minPrice) && Number.isFinite(maxPrice)
      ? [
          {
            q: "Berapa rentang harga nominal?",
            a: `Nominal aktif saat ini berkisar ${formatIdr(minPrice)} sampai ${formatIdr(maxPrice)} tergantung game dan nominal yang dipilih.`,
          },
        ]
      : []),
  ];

  const filteredFaqs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return faqs;
    return faqs.filter((f) => f.q.toLowerCase().includes(q) || f.a.toLowerCase().includes(q));
  }, [faqs, query]);

  return (
    <main id="main" className="relative mx-auto w-full max-w-[1400px] overflow-hidden px-4 pb-20 pt-10 sm:px-6 sm:pt-12">
      <GeoShards variant="section" />
      {/* Heading — pill badge kuning + judul + subjudul ala mockup. */}
      <motion.header
        initial={reducedMotion ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: "easeOut" }}
        className="relative"
      >
        <span className="pill-amber inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wide">
          <LifeBuoy aria-hidden="true" className="h-3 w-3" />
          Pusat Bantuan
        </span>
        <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-[32px]">Butuh Bantuan?</h1>
        <p className="mt-2 text-sm text-muted-foreground">Kami siap membantu Anda kapan saja.</p>
      </motion.header>

      <div className="mt-8 grid gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:gap-12">
        {/* Kiri: pencarian pertanyaan + akordeon FAQ. */}
        <motion.div
          initial={reducedMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.06, ease: "easeOut" }}
        >
          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari pertanyaan…"
              aria-label="Cari pertanyaan"
              className="h-12 rounded-xl border border-border bg-card pl-11 pr-4 shadow-card"
            />
          </div>

          <div className="surface-card mt-5 rounded-2xl border border-border px-5 py-2 shadow-card">
            {filteredFaqs.length > 0 ? (
              <FaqLedger items={filteredFaqs} className="w-full" defaultKey="faq-0" />
            ) : (
              <p className="py-8 text-center text-sm text-muted-foreground">
                Tidak ada pertanyaan yang cocok dengan &quot;{query}&quot;.
              </p>
            )}
          </div>
        </motion.div>

        {/* Kanan: ilustrasi maskot + kartu Hubungi Kami. */}
        <motion.div
          initial={reducedMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.12, ease: "easeOut" }}
          className="flex flex-col"
        >
          <div className="relative flex items-end justify-center">
            <span aria-hidden="true" className="sparkle sparkle-anim absolute left-8 top-6 hidden sm:block" />
            <img
              src="/mascot-help.webp"
              alt="Maskot dukungan Nexa Store"
              className="w-64 select-none lg:w-72"
              draggable={false}
            />
            <span
              aria-hidden="true"
              className="mb-10 ml-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary text-2xl font-extrabold text-primary-foreground shadow-[0_0_24px_-6px_rgba(245,179,1,0.6)]"
            >
              ?
            </span>
          </div>

          <section
            aria-labelledby="help-contact"
            className="surface-card mt-6 rounded-2xl border border-border p-6 shadow-card"
          >
            <h2 id="help-contact" className="text-base font-bold tracking-tight">
              Hubungi Kami
            </h2>
            <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
              Pertanyaan seputar pemesanan di {store?.name ?? "store ini"}? Tim kami
              siap membantu lewat:
            </p>

            <div className="mt-4 space-y-2.5">
              {store ? (
                <a
                  href={buildWhatsAppUrl(store.whatsappNumber, "Halo, saya mau tanya soal top up game.")}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex w-full items-center gap-3.5 rounded-xl border border-border bg-card/60 p-3.5 transition-colors hover:border-wa/40"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-wa/15 text-wa">
                    <MessageCircle aria-hidden="true" className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold">WhatsApp</span>
                    <span className="mt-0.5 block font-mono text-xs tabular text-muted-foreground">
                      {displayPhone(store.whatsappNumber)}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs font-bold text-wa">Chat Sekarang</span>
                  <ChevronRight
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                  />
                </a>
              ) : null}

              <a
                href={store ? `mailto:hello@nexastore.id` : "#"}
                className="group flex w-full items-center gap-3.5 rounded-xl border border-border bg-card/60 p-3.5 transition-colors hover:border-info/40"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-info/15 text-info">
                  <Mail aria-hidden="true" className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold">Email</span>
                  <span className="mt-0.5 block font-mono text-xs tabular text-muted-foreground">
                    hello@nexastore.id
                  </span>
                </span>
                <ChevronRight
                  aria-hidden="true"
                  className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                />
              </a>

              <a
                href={store ? buildWhatsAppUrl(store.whatsappNumber, "Halo, saya mau bergabung ke komunitas Nexa Store.") : "#"}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex w-full items-center gap-3.5 rounded-xl border border-border bg-card/60 p-3.5 transition-colors hover:border-violet-500/40"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-violet-500/15 text-violet-400">
                  <Send aria-hidden="true" className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold">Komunitas</span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    Info promo &amp; giveaway terbaru
                  </span>
                </span>
                <span className="shrink-0 text-xs font-bold text-violet-400">Join</span>
                <ChevronRight
                  aria-hidden="true"
                  className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                />
              </a>
            </div>

            <div className="mt-5 flex flex-wrap gap-2.5">
              {store ? (
                <Button
                  className="gap-2 rounded-xl bg-wa font-bold text-wa-foreground hover:bg-wa/90"
                  asChild
                >
                  <a
                    href={buildWhatsAppUrl(store.whatsappNumber, "Halo, saya mau tanya soal top up game.")}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <MessageCircle aria-hidden="true" className="h-4 w-4" />
                    Chat WhatsApp
                  </a>
                </Button>
              ) : null}
              <Button variant="outline" className="rounded-xl font-semibold" asChild>
                <RouteLink href="/games">Lihat katalog game</RouteLink>
              </Button>
            </div>
          </section>
        </motion.div>
      </div>
    </main>
  );
}
