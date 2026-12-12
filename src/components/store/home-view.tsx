"use client";

import { useMemo, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { RouteLink } from "@/components/shared/route-link";
import { Button } from "@/components/ui/button";
import { GameCard } from "./game-card";
import { OrderSheet } from "./order-sheet";
import { HeroMascotStanding, DEFAULT_MASCOT } from "./hero-mascot";
import { GameMark } from "@/components/shared/game-mark";
import { LoadingState, EmptyState, ErrorState } from "@/components/shared/state-views";
import { useCatalog, type PublicCatalog } from "@/lib/queries";
import type { Product } from "@/lib/catalog/types";
import { formatIdr } from "@/lib/format/idr";
import { GeoShards } from "@/components/shared/geo-shards";
import {
  ArrowRight,
  Coins,
  Gamepad2,
  Gift,
  Headset,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { toast } from "sonner";

type OrderTarget = { product: Product; game: PublicCatalog["games"][number] } | null;

/** Keunggulan toko — strip 4 item ala referensi V2 (tanpa metrik rekaan). */
const TRUST_ITEMS = [
  { Icon: ShieldCheck, title: "Pembayaran Aman", sub: "100% Terjamin" },
  { Icon: Zap, title: "Proses Instan", sub: "Dalam Hitungan Detik" },
  { Icon: Headset, title: "Support 24/7", sub: "Siap Membantu" },
  { Icon: Gift, title: "Harga Terbaik", sub: "Untuk Kamu" },
] as const;

/** Header seksi — bar amber tipis + judul, tautan "Lihat Semua" di kanan. */
function SectionHeading({
  id,
  title,
  description,
  href = "/games",
}: {
  id: string;
  title: string;
  description?: string;
  href?: string;
}) {
  return (
    <div className="flex items-end justify-between gap-4">
      <div className="min-w-0">
        <h2
          id={id}
          className="flex items-center gap-3 text-xl font-extrabold tracking-tight sm:text-2xl"
        >
          <span aria-hidden="true" className="h-5 w-[3px] shrink-0 rounded-full bg-primary" />
          {title}
        </h2>
        {description ? (
          <p className="mt-1.5 pl-[15px] text-[13px] text-muted-foreground">{description}</p>
        ) : null}
      </div>
      <Button variant="ghost" size="sm" className="gap-1.5 text-primary" asChild>
        <RouteLink href={href}>
          Lihat Semua
          <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
        </RouteLink>
      </Button>
    </div>
  );
}

export function HomeView() {
  const { data, isPending, isError, refetch } = useCatalog();
  const reducedMotion = useReducedMotion();
  const [orderTarget, setOrderTarget] = useState<OrderTarget>(null);

  const derived = useMemo(() => {
    if (!data) return null;
    const games = [...data.games].sort((a, b) => a.sortOrder - b.sortOrder);
    const productsByGame = new Map<string, Product[]>();
    for (const p of data.products) {
      const list = productsByGame.get(p.gameId) ?? [];
      list.push(p);
      productsByGame.set(p.gameId, list);
    }
    for (const list of productsByGame.values()) list.sort((a, b) => a.sortOrder - b.sortOrder);

    // Satu nominal pilihan per game (mid-tier), urutan storefront.
    const featured: Array<{ product: Product; game: PublicCatalog["games"][number] }> = [];
    for (const game of games) {
      const list = productsByGame.get(game.id) ?? [];
      if (list.length === 0) continue;
      const pick = list[Math.min(2, list.length - 1)];
      featured.push({ product: pick, game });
      if (featured.length >= 6) break;
    }

    return {
      games,
      featured,
      floatPicks: featured.slice(0, 3),
      totalNominal: data.products.length,
    };
  }, [data]);

  if (isPending) {
    return (
      <main id="main" className="mx-auto w-full max-w-[1400px] px-4 pb-20 pt-12 sm:px-6">
        <LoadingState label="Memuat katalog…" className="min-h-[60vh]" />
      </main>
    );
  }

  if (isError || !data || !derived) {
    return (
      <main id="main" className="mx-auto w-full max-w-[1400px] px-4 pb-20 pt-12 sm:px-6">
        <ErrorState
          title="Katalog tidak dapat dimuat"
          description="Periksa koneksi kamu, lalu coba lagi."
          className="min-h-[60vh]"
          action={
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              Coba lagi
            </Button>
          }
        />
      </main>
    );
  }

  const { store } = data;
  const maintenance = store.maintenanceMode;
  const mascot = store.heroMascot ?? DEFAULT_MASCOT;

  const openOrder = (product: Product, game: PublicCatalog["games"][number]) => {
    if (maintenance) {
      toast.info("Pemesanan sedang ditutup", {
        description: store.maintenanceMessage || "Store dalam mode perbaikan.",
      });
      return;
    }
    setOrderTarget({ product, game });
  };

  // Statistik katalog NYATA — bukan metrik rekaan (aturan referensi V2).
  const heroStats = [
    { Icon: Gamepad2, value: `${derived.games.length}`, label: "Game Tersedia" },
    { Icon: Coins, value: `${derived.totalNominal}`, label: "Pilihan Nominal" },
    { Icon: Headset, value: "24/7", label: "Layanan WhatsApp" },
  ] as const;

  return (
    <main id="main">
      {store.announcement ? (
        <div
          role="note"
          className="border-b border-primary/20 bg-primary/10 px-4 py-2 text-center text-sm text-primary sm:px-6"
        >
          {store.announcement}
        </div>
      ) : null}

      {maintenance ? (
        <div
          role="alert"
          className="border-b border-destructive/25 bg-destructive/10 px-4 py-2 text-center text-sm text-destructive sm:px-6"
        >
          {store.maintenanceMessage || "Store sedang dalam perbaikan. Pemesanan sementara ditutup."}
        </div>
      ) : null}

      {/* ── Hero — kartu rounded besar ala referensi V2: teks kiri, maskot
          BERDIRI di dasar tengah (di atas piringan elips, bukan melayang),
          kartu produk unggulan di kanan, statistik katalog nyata di kiri-bawah. */}
      <section aria-labelledby="hero-heading" className="relative px-4 pt-6 sm:px-6 sm:pt-8">
        <div className="bg-hero-facets relative mx-auto w-full max-w-[1400px] overflow-hidden rounded-3xl border border-border/80">
          {/* Pecahan geometris di latar kartu hero. */}
          <GeoShards variant="hero" />

          {mascot.enabled ? (
            <>
              {/* Halo emas di belakang figur. */}
              <div
                aria-hidden="true"
                className="mascot-halo pointer-events-none absolute h-[400px] w-[400px] -translate-x-1/2 rounded-full"
                style={{ left: `${mascot.heroX}%`, bottom: "6%" }}
              />
              {/* Maskot — desktop: menjulang dari piringan di dasar hero sampai
                  atas. Posisi horizontal dari dashboard (default tengah). */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 hidden lg:block"
                style={{ left: `${mascot.heroX}%` }}
              >
                <motion.div
                  initial={reducedMotion ? false : { opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.45, delay: 0.15, ease: "easeOut" }}
                  className="absolute inset-y-2 left-0 w-[clamp(300px,30vw,420px)] -translate-x-1/2"
                >
                  <HeroMascotStanding mascot={mascot} eager className="h-full" />
                  <span aria-hidden="true" className="sparkle sparkle-anim absolute -top-2 right-6 z-20" />
                  <span aria-hidden="true" className="sparkle sparkle-sm sparkle-anim-slow absolute left-4 top-1/3 z-20" />
                </motion.div>
              </div>
            </>
          ) : null}

          <div className="relative grid w-full gap-8 px-6 pt-12 sm:px-12 sm:pt-16 lg:grid-cols-[1.05fr_0.95fr] lg:gap-10 lg:pt-20">
            {/* Kolom teks. */}
            <div className="relative z-10 text-center lg:text-left">
              <motion.p
                initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, ease: "easeOut" }}
                className="pill-amber inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-wide"
              >
                <Zap aria-hidden="true" className="h-3 w-3" />
                Top Up Game Terpercaya
              </motion.p>

              <motion.h1
                id="hero-heading"
                initial={reducedMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: 0.05, ease: "easeOut" }}
                className="mt-5 text-balance text-[36px] font-extrabold leading-[1.06] tracking-tight sm:text-[52px] lg:text-[54px]"
              >
                {store.name}: Power Up{" "}
                <span className="text-primary">Instantly</span>
              </motion.h1>

              <motion.p
                initial={reducedMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: 0.1, ease: "easeOut" }}
                className="mx-auto mt-5 max-w-md text-pretty text-[15px] leading-relaxed text-muted-foreground lg:mx-0"
              >
                Pilih game kamu, pilih nominal, dan langsung kembali bermain.
                Proses cepat lewat WhatsApp.
              </motion.p>

              <motion.div
                initial={reducedMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: 0.15, ease: "easeOut" }}
                className="mt-8 flex flex-wrap items-center justify-center gap-3 lg:justify-start"
              >
                <Button
                  size="lg"
                  className="gap-2 rounded-xl px-6 font-bold text-primary-foreground shadow-[0_8px_28px_-8px_rgba(245,179,1,0.55)] hover:shadow-[0_10px_36px_-8px_rgba(245,179,1,0.7)]"
                  asChild
                >
                  <RouteLink href="/games">
                    <Gamepad2 aria-hidden="true" className="h-4 w-4" />
                    Explore All Games
                    <ArrowRight aria-hidden="true" className="h-4 w-4" />
                  </RouteLink>
                </Button>
              </motion.div>
            </div>

            {/* Maskot — mobile/tablet: berdiri di bawah teks, di atas piringan. */}
            {mascot.enabled ? (
              <motion.div
                initial={reducedMotion ? false : { opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.4, delay: 0.15, ease: "easeOut" }}
                className="relative z-10 mx-auto h-[320px] w-[min(66vw,320px)] sm:h-[380px] sm:w-[min(40vw,380px)] lg:hidden"
              >
                <HeroMascotStanding mascot={mascot} eager className="h-full" />
              </motion.div>
            ) : null}

            {/* Kartu produk unggulan — desktop, kolom kanan ala referensi. */}
            <div className="relative z-10 hidden flex-col gap-3.5 self-center justify-self-end lg:flex">
              {derived.floatPicks.map(({ product, game }, i) => (
                <motion.div
                  key={product.id}
                  initial={reducedMotion ? false : { opacity: 0, x: 24 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.35, delay: 0.3 + i * 0.12, ease: "easeOut" }}
                  className="flex w-[290px] items-center gap-3.5 rounded-2xl border border-border bg-card/95 p-3.5 shadow-card backdrop-blur"
                >
                  <GameMark name={game.name} image={game.image} size="sm" className="h-12 w-12 shrink-0 rounded-xl" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-primary">
                      {i === 0 ? "Top Pick" : "Top Up"}
                    </p>
                    <p className="truncate text-sm font-semibold leading-tight">{game.name}</p>
                    <p className="mt-0.5 font-mono text-[13px] tabular text-muted-foreground">
                      {formatIdr(product.priceIdr)}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    className="h-8 shrink-0 rounded-lg px-3.5 text-xs font-bold text-primary-foreground"
                    onClick={() => openOrder(product, game)}
                  >
                    Beli
                  </Button>
                </motion.div>
              ))}
            </div>
          </div>

          {/* Statistik katalog nyata — satu baris kompak di dasar hero ala
              referensi (tetap di zona kiri, tidak menabrak karakter). */}
          <motion.dl
            initial={reducedMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, delay: 0.22, ease: "easeOut" }}
            className="relative z-10 mx-auto flex max-w-[480px] flex-wrap items-center justify-center gap-x-5 gap-y-4 px-6 pb-12 pt-8 sm:px-12 lg:mx-0 lg:justify-start lg:pb-14"
          >
            {heroStats.map(({ Icon, value, label }) => (
              <div key={label} className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-card text-primary">
                  <Icon aria-hidden="true" className="h-[18px] w-[18px]" />
                </span>
                <div>
                  <dt className="sr-only">{label}</dt>
                  <dd className="text-base font-extrabold leading-tight tabular">{value}</dd>
                  <dd className="text-[11px] leading-tight text-muted-foreground">{label}</dd>
                </div>
              </div>
            ))}
          </motion.dl>
        </div>
      </section>

      {/* ── Featured Offers — banner horizontal lebar: art kiri, judul +
          harga kanan, tombol Buy Now pill putih ala referensi V2. */}
      <section aria-labelledby="offers-heading" className="px-4 pt-14 sm:px-6">
        <div className="mx-auto w-full max-w-[1400px]">
          <SectionHeading
            id="offers-heading"
            title="Featured Offers"
            description="Nominal pilihan admin — harga tampil adalah harga akhir."
          />

          {derived.featured.length === 0 ? (
            <EmptyState
              className="mt-6"
              title="Belum ada produk"
              description="Produk yang tersedia akan muncul di sini."
            />
          ) : (
            <div className="no-scrollbar -mx-4 mt-6 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-3">
              {derived.featured.map(({ product, game }, i) => (
                <motion.article
                  key={product.id}
                  initial={reducedMotion ? false : { opacity: 0, y: 12 }}
                  whileInView={reducedMotion ? undefined : { opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: "-30px" }}
                  transition={{ duration: 0.3, delay: Math.min(i, 2) * 0.07, ease: "easeOut" }}
                  className="surface-card group relative h-[148px] w-[86vw] shrink-0 snap-start overflow-hidden rounded-2xl border border-border shadow-card transition-all duration-200 hover:-translate-y-1 hover:border-primary/40 hover:shadow-card-hover sm:w-auto"
                >
                  {/* Art — paruh kiri, full-bleed. */}
                  <div className="absolute inset-y-0 left-0 w-[52%] overflow-hidden">
                    {game.thumbnail ? (
                      <img
                        src={game.thumbnail}
                        alt={`Art ${game.name}`}
                        loading="lazy"
                        draggable={false}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <span className="flex h-full w-full items-center justify-center bg-muted">
                        <GameMark name={game.name} image={game.image} size="xl" className="h-16 w-16 rounded-2xl" />
                      </span>
                    )}
                  </div>
                  {/* Konten — paruh kanan. */}
                  <div className="absolute inset-y-0 right-0 flex w-[48%] flex-col p-4">
                    <h3 className="line-clamp-1 text-left text-[15px] font-bold leading-tight">
                      {game.name}
                    </h3>
                    <p className="mt-0.5 line-clamp-1 text-left text-xs text-muted-foreground">
                      {product.denomination} {product.name}
                    </p>
                    <p className="mt-auto text-left text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                      Mulai dari
                    </p>
                    <p className="text-left text-lg font-extrabold leading-tight tabular">
                      {formatIdr(product.priceIdr)}
                    </p>
                    <Button
                      size="sm"
                      className="mt-2.5 h-8 w-fit self-end rounded-full bg-white px-4 text-xs font-bold text-[#131a2e] hover:bg-white/90"
                      onClick={() => openOrder(product, game)}
                      aria-label={`Pesan ${game.name} ${product.denomination}`}
                    >
                      Buy Now
                    </Button>
                  </div>
                </motion.article>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ── Pilihan Game — grid kartu portrait, art besar + tombol panah. */}
      <section aria-labelledby="games-strip-heading" className="px-4 pb-16 pt-14 sm:px-6">
        <div className="mx-auto w-full max-w-[1400px]">
          <SectionHeading
            id="games-strip-heading"
            title="Pilihan Game"
            description="Top up berbagai game populer dengan harga terbaik!"
          />
          {derived.games.length === 0 ? (
            <EmptyState className="mt-6" title="Belum ada game" description="Game yang tersedia akan muncul di sini." />
          ) : (
            <div className="mt-7 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-6">
              {derived.games.slice(0, 12).map((game, i) => (
                <GameCard key={game.id} game={game} index={i} />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ── Strip keunggulan — 4 item dengan pembatas tipis ala referensi. */}
      <section aria-label="Keunggulan toko" className="px-4 pb-16 sm:px-6">
        <div className="mx-auto grid w-full max-w-[1400px] divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card shadow-card sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          {TRUST_ITEMS.map(({ Icon, title, sub }) => (
            <div key={title} className="flex items-center gap-3.5 px-6 py-5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-primary">
                <Icon aria-hidden="true" className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold">{title}</p>
                <p className="truncate text-xs text-muted-foreground">{sub}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {orderTarget ? (
        <OrderSheet
          product={orderTarget.product}
          game={orderTarget.game}
          store={store}
          template={data.checkoutTemplate}
          open
          onOpenChange={(open) => {
            if (!open) setOrderTarget(null);
          }}
        />
      ) : null}
    </main>
  );
}
