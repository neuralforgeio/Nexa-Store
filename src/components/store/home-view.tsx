"use client";

import { useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { RouteLink } from "@/components/shared/route-link";
import { Button } from "@/components/ui/button";
import { GameCard } from "./game-card";
import { OrderSheet } from "./order-sheet";
import { HeroMascotFigure, DEFAULT_MASCOT } from "./hero-mascot";
import { GameMark } from "@/components/shared/game-mark";
import { LoadingState, EmptyState, ErrorState } from "@/components/shared/state-views";
import { useCatalog, type PublicCatalog } from "@/lib/queries";
import type { Product } from "@/lib/catalog/types";
import { formatIdr } from "@/lib/format/idr";
import { GeoShards } from "@/components/shared/geo-shards";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Gamepad2,
  Headset,
  ShieldCheck,
  Trophy,
} from "lucide-react";
import { toast } from "sonner";

type OrderTarget = { product: Product; game: PublicCatalog["games"][number] } | null;

/** Stat chips ala mockup — ikon dalam kotak rounded + angka besar + label. */
const HERO_STATS = [
  { Icon: ShieldCheck, value: "100K+", label: "Transaksi Sukses" },
  { Icon: Trophy, value: "99.8%", label: "Kepuasan Pelanggan" },
  { Icon: Headset, value: "24/7", label: "Layanan Support" },
] as const;

export function HomeView() {
  const { data, isPending, isError, refetch } = useCatalog();
  const reducedMotion = useReducedMotion();
  const [orderTarget, setOrderTarget] = useState<OrderTarget>(null);
  const offersRef = useRef<HTMLDivElement>(null);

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
      if (featured.length >= 8) break;
    }

    return {
      games,
      featured,
      floatPicks: featured.slice(0, 3),
      totalNominal: data.products.length,
    };
  }, [data]);

  const scrollOffers = (dir: 1 | -1) => {
    offersRef.current?.scrollBy({ left: dir * 280, behavior: reducedMotion ? "auto" : "smooth" });
  };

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
  const mascotStyle = { left: `${mascot.heroX}%` } as const;

  const openOrder = (product: Product, game: PublicCatalog["games"][number]) => {
    if (maintenance) {
      toast.info("Pemesanan sedang ditutup", {
        description: store.maintenanceMessage || "Store dalam mode perbaikan.",
      });
      return;
    }
    setOrderTarget({ product, game });
  };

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

      {/* ── Hero — kartu rounded besar: teks kiri, maskot tengah (posisi dari
          dashboard), kartu produk mengambang kanan. Facet + glow ala mockup. */}
      <section aria-labelledby="hero-heading" className="relative px-4 pt-6 sm:px-6 sm:pt-8">
        <div className="bg-hero-facets relative mx-auto w-full max-w-[1400px] overflow-hidden rounded-3xl border border-border/80">
          {/* Pecahan geometris di latar kartu hero. */}
          <GeoShards variant="hero" />
          {/* Halo emas di belakang maskot. */}
          {mascot.enabled ? (
            <div
              aria-hidden="true"
              className="mascot-halo pointer-events-none absolute h-[420px] w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-full"
              style={{ left: `${mascot.heroX}%`, top: "46%" }}
            />
          ) : null}

          <div className="relative grid w-full gap-8 px-6 pb-10 pt-12 sm:px-12 sm:pb-14 sm:pt-16 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:pb-24 lg:pt-20">
            {/* Kolom teks. */}
            <div className="relative z-10 text-center lg:text-left">
              <motion.p
                initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, ease: "easeOut" }}
                className="pill-amber inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-wide"
              >
                <span aria-hidden="true" className="sparkle sparkle-sm" />
                Top Up Game Terpercaya
              </motion.p>

              <motion.h1
                id="hero-heading"
                initial={reducedMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: 0.05, ease: "easeOut" }}
                className="mt-5 text-balance text-[36px] font-extrabold leading-[1.06] tracking-tight sm:text-[52px] lg:text-[56px]"
              >
                {store.name}: Power Up Instantly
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

            {/* Maskot — jendela crop 1:1, posisi horizontal dari dashboard. */}
            {mascot.enabled ? (
              <motion.div
                initial={reducedMotion ? false : { opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.4, delay: 0.15, ease: "easeOut" }}
                className="relative mx-auto w-[min(72vw,300px)] sm:w-[340px] lg:absolute lg:top-1/2 lg:w-[380px] lg:-translate-y-[52%]"
                style={mascotStyle}
              >
                <span aria-hidden="true" className="sparkle sparkle-anim absolute -top-3 right-2 z-10" />
                <span aria-hidden="true" className="sparkle sparkle-sm sparkle-anim-slow absolute -left-2 top-1/3 z-10" />
                <HeroMascotFigure mascot={mascot} eager />
              </motion.div>
            ) : null}

            {/* Kartu produk mengambang — desktop. */}
            <div
              aria-hidden="true"
              className="relative z-10 hidden flex-col gap-4 self-center justify-self-end lg:flex"
            >
              {derived.floatPicks.map(({ product, game }, i) => (
                <motion.div
                  key={product.id}
                  initial={reducedMotion ? false : { opacity: 0, x: 24 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.35, delay: 0.3 + i * 0.12, ease: "easeOut" }}
                  className="flex w-64 items-center gap-3.5 rounded-2xl border border-border/80 bg-card/95 p-3.5 shadow-card backdrop-blur"
                >
                  <GameMark name={game.name} image={game.image} size="sm" className="h-12 w-12 rounded-xl" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold leading-tight">
                      {i === 0 ? "Top Pick" : game.name}
                    </p>
                    <p className="mt-1 font-mono text-[13px] tabular text-muted-foreground">
                      {formatIdr(product.priceIdr)}
                    </p>
                  </div>
                </motion.div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── Stat chips — tiga keunggulan ala mockup. */}
      <section aria-label="Keunggulan toko" className="px-4 pt-8 sm:px-6">
        <div className="mx-auto grid w-full max-w-[1400px] gap-3 sm:grid-cols-3 sm:gap-5">
          {HERO_STATS.map(({ Icon, value, label }, i) => (
            <motion.div
              key={label}
              initial={reducedMotion ? false : { opacity: 0, y: 10 }}
              whileInView={reducedMotion ? undefined : { opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-40px" }}
              transition={{ duration: 0.3, delay: i * 0.07, ease: "easeOut" }}
              className="surface-card flex items-center gap-4 rounded-2xl border border-border/80 px-6 py-5"
            >
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-primary">
                <Icon aria-hidden="true" className="h-5 w-5" />
              </span>
              <div>
                <p className="text-xl font-extrabold leading-tight tabular">{value}</p>
                <p className="mt-0.5 text-[13px] text-muted-foreground">{label}</p>
              </div>
            </motion.div>
          ))}
        </div>
      </section>

      {/* ── Featured Offers — carousel kartu produk ala mockup: thumbnail
          landscape, judul, harga tampil besar + tombol Beli kuning. */}
      <section aria-labelledby="offers-heading" className="px-4 pt-14 sm:px-6">
        <div className="mx-auto w-full max-w-[1400px]">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 id="offers-heading" className="text-2xl font-extrabold tracking-tight sm:text-[28px]">
                Featured Offers
              </h2>
              <p className="mt-1 text-[13px] text-muted-foreground">
                Nominal pilihan admin — harga tampil adalah harga akhir.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <Button
                variant="ghost"
                size="sm"
                className="gap-1.5 text-primary"
                asChild
              >
                <RouteLink href="/games">
                  Lihat Semua
                  <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
                </RouteLink>
              </Button>
              <div className="hidden items-center gap-2 sm:flex">
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="Geser penawaran ke kiri"
                  onClick={() => scrollOffers(-1)}
                  className="h-10 w-10 rounded-full border-border bg-card"
                >
                  <ChevronLeft aria-hidden="true" className="h-4 w-4" />
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="Geser penawaran ke kanan"
                  onClick={() => scrollOffers(1)}
                  className="h-10 w-10 rounded-full border-border bg-card"
                >
                  <ChevronRight aria-hidden="true" className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>

          {derived.featured.length === 0 ? (
            <EmptyState
              className="mt-6"
              title="Belum ada produk"
              description="Produk yang tersedia akan muncul di sini."
            />
          ) : (
            <div
              ref={offersRef}
              className="no-scrollbar -mx-4 mt-6 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0"
            >
              {derived.featured.map(({ product, game }, i) => (
                <motion.article
                  key={product.id}
                  initial={reducedMotion ? false : { opacity: 0, y: 12 }}
                  whileInView={reducedMotion ? undefined : { opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: "-30px" }}
                  transition={{ duration: 0.3, delay: Math.min(i, 3) * 0.06, ease: "easeOut" }}
                  className="surface-card group flex w-[260px] shrink-0 snap-start flex-col rounded-2xl border border-border p-3 shadow-card transition-all duration-200 hover:-translate-y-1 hover:border-primary/40 hover:shadow-card-hover sm:w-[280px]"
                >
                  <button
                    type="button"
                    onClick={() => openOrder(product, game)}
                    className="focus-visible:outline-none"
                    aria-label={`Pesan ${game.name} ${product.denomination} ${product.name}`}
                  >
                    <div className="relative aspect-[16/9] overflow-hidden rounded-xl">
                      {game.thumbnail ? (
                        <img
                          src={game.thumbnail}
                          alt={`Thumbnail ${game.name}`}
                          loading="lazy"
                          draggable={false}
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <span className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#1a2130] to-[#101522]">
                          <GameMark name={game.name} image={game.image} size="xl" className="h-16 w-16 rounded-2xl" />
                        </span>
                      )}
                    </div>
                  </button>
                  <div className="flex flex-1 flex-col px-1 pb-1 pt-3.5">
                    <h3 className="line-clamp-2 min-h-[2.5rem] text-left text-[15px] font-semibold leading-snug">
                      {game.name}: {product.denomination} {product.name}
                    </h3>
                    <div className="mt-2 flex items-center justify-between gap-3">
                      <p className="text-left text-lg font-extrabold tabular">
                        {formatIdr(product.priceIdr)}
                      </p>
                      <Button
                        size="sm"
                        className="h-9 rounded-lg px-4 text-[13px] font-bold text-primary-foreground shadow-[0_6px_20px_-6px_rgba(245,179,1,0.6)] hover:bg-primary/90"
                        onClick={() => openOrder(product, game)}
                      >
                        Buy Now
                      </Button>
                    </div>
                  </div>
                </motion.article>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ── Strip game — jembatan ke katalog penuh. */}
      <section aria-labelledby="games-strip-heading" className="px-4 pb-16 pt-14 sm:px-6">
        <div className="mx-auto w-full max-w-[1400px]">
          <div className="flex items-center justify-between gap-4">
            <div>
              <span className="pill-amber inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wide">
                <Gamepad2 aria-hidden="true" className="h-3 w-3" />
                Game
              </span>
              <h2 id="games-strip-heading" className="mt-3 text-2xl font-extrabold tracking-tight sm:text-[28px]">
                Pilih Game Favoritmu
              </h2>
              <p className="mt-1 text-[13px] text-muted-foreground">
                Top up berbagai game populer dengan harga terbaik!
              </p>
            </div>
            <Button variant="ghost" size="sm" className="gap-1.5 text-primary" asChild>
              <RouteLink href="/games">
                Lihat Semua
                <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
              </RouteLink>
            </Button>
          </div>
          {derived.games.length === 0 ? (
            <EmptyState className="mt-6" title="Belum ada game" description="Game yang tersedia akan muncul di sini." />
          ) : (
            <div className="mt-7 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
              {derived.games.slice(0, 10).map((game, i) => (
                <GameCard key={game.id} game={game} variant="tile" index={i} />
              ))}
            </div>
          )}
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
