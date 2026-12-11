"use client";

import { motion, useReducedMotion } from "framer-motion";
import { RouteLink } from "@/components/shared/route-link";
import { Button } from "@/components/ui/button";
import { useCatalog } from "@/lib/queries";
import { Reveal } from "@/components/shared/reveal";
import { FaqLedger } from "./faq-ledger";
import { displayPhone } from "@/lib/format/phone";
import { formatIdr } from "@/lib/format/idr";
import { buildWhatsAppUrl } from "@/lib/whatsapp/url";
import { ChevronRight, LifeBuoy, Mail, MessageCircle } from "lucide-react";

/** Help / FAQ — real answers only, derived from actual store configuration. */
export function HelpView() {
  const { data } = useCatalog();
  const reducedMotion = useReducedMotion();
  const store = data?.store;
  const minPrice = data && data.products.length > 0 ? Math.min(...data.products.map((p) => p.priceIdr)) : null;
  const maxPrice = data && data.products.length > 0 ? Math.max(...data.products.map((p) => p.priceIdr)) : null;

  const faqs: Array<{ q: string; a: string }> = [
    {
      q: "Bagaimana cara pesan?",
      a: "Buka game, pilih nominal, lalu tekan kartu produknya untuk pesan langsung. Isi data akun yang diminta, periksa ringkasan pesanan, lalu lanjut ke WhatsApp. Pesan pesanan tersusun otomatis.",
    },
    {
      q: "Bagaimana cara pakai keranjang?",
      a: "Tekan tombol Tambah pada kartu produk untuk memasukkannya ke keranjang. Keranjang menampung maksimal 5 item, dan setiap item punya kolom data akunnya sendiri — Valorant minta Riot ID, Mobile Legends minta User ID dan Zone ID, dan seterusnya. Saat selesai, buka keranjang di menu atas, lengkapi datanya, lalu semua pesanan terkirim dalam satu chat WhatsApp.",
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
    {
      q: "Bagaimana pembayarannya?",
      a: "Metode pembayaran dikonfirmasi admin lewat WhatsApp setelah pesanan diterima. Belum ada pembayaran otomatis di website ini.",
    },
    {
      q: "Berapa lama proses top up?",
      a: "Setelah pesan WhatsApp terkirim, admin mengonfirmasi ketersediaan dan pembayaran, lalu memproses top up. Kecepatan mengikuti jam operasional store.",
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

  return (
    <main id="main" className="mx-auto w-full max-w-3xl px-4 pb-20 pt-10 sm:px-6 sm:pt-12">
      {/* Heading — pill badge kuning + judul + subjudul ala mockup. */}
      <motion.header
        initial={reducedMotion ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: "easeOut" }}
        className="relative"
      >
        <span aria-hidden="true" className="sparkle sparkle-anim absolute -top-2 right-1 hidden sm:block" />
        <span className="pill-amber inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wide">
          <LifeBuoy aria-hidden="true" className="h-3 w-3" />
          Pusat Bantuan
        </span>
        <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">Butuh Bantuan?</h1>
        <p className="mt-2 text-sm text-muted-foreground">Kami siap membantu Anda kapan saja.</p>
      </motion.header>

      {/* FAQ — akordeon dalam kartu gelap membulat ala mockup. */}
      <Reveal delay={0.08} className="mt-8">
        <div className="surface-card w-full rounded-2xl border border-border px-5 shadow-card sm:px-6">
          <FaqLedger items={faqs} className="w-full" defaultKey="faq-0" />
        </div>
      </Reveal>

      {/* Kartu kontak — baris ikon warna ala mockup. */}
      <Reveal delay={0.14} className="mt-10">
        <section
          aria-labelledby="help-contact"
          className="surface-card relative overflow-hidden rounded-2xl border border-border p-6 shadow-card sm:p-7"
        >
          <span aria-hidden="true" className="sparkle sparkle-anim-slow absolute right-6 top-6" />

          <div className="flex items-start gap-4">
            <span
              aria-hidden="true"
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xl font-extrabold text-primary"
            >
              ?
            </span>
            <div className="min-w-0">
              <h2 id="help-contact" className="text-lg font-bold tracking-tight">
                Hubungi Kami
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                Pertanyaan seputar pemesanan di {store?.name ?? "store ini"}? Tim kami siap
                membantu — pilih cara menghubungi di bawah ini.
              </p>
            </div>
          </div>

          <div className="mt-5 divide-y divide-border/70">
            {store ? (
              <a
                href={buildWhatsAppUrl(store.whatsappNumber, "Halo, saya mau tanya soal top up game.")}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex w-full items-center gap-4 py-4 transition-colors first:pt-1 last:pb-0"
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-wa/15 text-wa">
                  <MessageCircle aria-hidden="true" className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold">Chat langsung</span>
                  <span className="mt-0.5 block font-mono text-xs tabular text-muted-foreground">
                    {displayPhone(store.whatsappNumber)}
                  </span>
                </span>
                <ChevronRight
                  aria-hidden="true"
                  className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                />
              </a>
            ) : null}

            <div className="flex items-center gap-4 py-4 first:pt-1 last:pb-0">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-info/15 text-info">
                <Mail aria-hidden="true" className="h-5 w-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold">Dukungan</span>
                <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
                  Admin membalas lewat WhatsApp {store ? `di ${displayPhone(store.whatsappNumber)}` : "store ini"} selama jam operasional.
                </span>
              </span>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap gap-2.5">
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
      </Reveal>
    </main>
  );
}
