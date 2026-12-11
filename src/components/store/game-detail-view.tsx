"use client";

import { useMemo, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { RouteLink } from "@/components/shared/route-link";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ProductCard } from "./product-card";
import { OrderSheet } from "./order-sheet";
import { GameMark } from "@/components/shared/game-mark";
import { LoadingState, EmptyState, ErrorState } from "@/components/shared/state-views";
import { useCatalog, type PublicCatalog } from "@/lib/queries";
import type { Product } from "@/lib/catalog/types";
import { cn } from "@/lib/utils";
import { formatIdr } from "@/lib/format/idr";
import { ArrowRight, ChevronRight, Coins, Search, SearchX, Star } from "lucide-react";
import { toast } from "sonner";

type OrderTarget = { product: Product; game: PublicCatalog["games"][number] } | null;
type SortMode = "default" | "asc" | "desc";

const SORT_LABEL: Record<SortMode, string> = {
  default: "Urutan standar",
  asc: "Harga terendah",
  desc: "Harga tertinggi",
};

/** /games/[slug] — halaman detail ala mockup demo-v2: breadcrumb, galeri art,
 * chip nominal terpilih (amber), CTA Beli Sekarang, kartu Informasi Akun
 * dengan isian nyata (terbawa ke lembar pesanan), lalu grid seluruh nominal. */
export function GameDetailView({ slug }: { slug: string }) {
  const { data, isPending, isError, refetch } = useCatalog();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortMode>("default");
  const [orderTarget, setOrderTarget] = useState<OrderTarget>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const reducedMotion = useReducedMotion();

  const game = useMemo(() => data?.games.find((g) => g.slug === slug) ?? null, [data, slug]);

  const products = useMemo(() => {
    if (!data || !game) return [];
    const q = query.trim().toLowerCase();
    let list = data.products.filter((p) => p.gameId === game.id);
    if (q) {
      list = list.filter(
        (p) =>
          p.denomination.toLowerCase().includes(q) ||
          p.name.toLowerCase().includes(q) ||
          (p.bonus ?? "").toLowerCase().includes(q)
      );
    }
    list = [...list].sort((a, b) => a.sortOrder - b.sortOrder);
    if (sort === "asc") list.sort((a, b) => a.priceIdr - b.priceIdr);
    if (sort === "desc") list.sort((a, b) => b.priceIdr - a.priceIdr);
    return list;
  }, [data, game, query, sort]);

  // Nominal terpilih: default produk pertama (urutan toko).
  const sortedByOrder = useMemo(() => {
    if (!data || !game) return [];
    return data.products
      .filter((p) => p.gameId === game.id)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }, [data, game]);
  const selected =
    sortedByOrder.find((p) => p.id === selectedId) ?? sortedByOrder[0] ?? null;

  if (isPending) {
    return (
      <main id="main" className="mx-auto w-full max-w-[1400px] px-4 pb-20 pt-10 sm:px-6">
        <LoadingState label="Memuat produk…" className="min-h-[60vh]" />
      </main>
    );
  }

  if (isError || !data) {
    return (
      <main id="main" className="mx-auto w-full max-w-[1400px] px-4 pb-20 pt-10 sm:px-6">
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

  if (!game) {
    return (
      <main id="main" className="mx-auto w-full max-w-[1400px] px-4 pb-20 pt-16 sm:px-6">
        <EmptyState
          className="min-h-[40vh]"
          icon={<Coins className="h-8 w-8" />}
          title="Game tidak ditemukan"
          description="Mungkin sudah dihapus atau alamatnya salah."
          action={
            <Button variant="outline" size="sm" asChild>
              <RouteLink href="/games" className="gap-1.5">
                Kembali ke katalog
              </RouteLink>
            </Button>
          }
        />
      </main>
    );
  }

  const maintenance = data.store.maintenanceMode;
  const orderFields = game.orderFields ?? [];
  const mainArt = game.thumbnail ?? null;

  const buySelected = () => {
    if (!selected) return;
    if (maintenance) {
      toast.info("Pemesanan sedang ditutup", {
        description: data.store.maintenanceMessage || "Store dalam mode perbaikan.",
      });
      return;
    }
    setOrderTarget({ product: selected, game });
  };

  return (
    <main id="main" className="mx-auto w-full max-w-[1400px] px-4 pb-20 pt-6 sm:px-6 sm:pt-8">
      {/* Breadcrumb ala mockup: Home › Game › {nama}. */}
      <motion.nav
        aria-label="Breadcrumb"
        initial={reducedMotion ? false : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: "easeOut" }}
        className="flex items-center gap-1.5 text-[13px] text-muted-foreground"
      >
        <RouteLink href="/" className="transition-colors hover:text-primary">
          Home
        </RouteLink>
        <ChevronRight aria-hidden="true" className="h-3.5 w-3.5 text-muted-foreground/60" />
        <RouteLink href="/games" className="transition-colors hover:text-primary">
          Game
        </RouteLink>
        <ChevronRight aria-hidden="true" className="h-3.5 w-3.5 text-muted-foreground/60" />
        <span aria-current="page" className="truncate font-semibold text-foreground">
          {game.name}
        </span>
      </motion.nav>

      {/* Panel utama: galeri kiri + info kanan. */}
      <div className="mt-5 grid gap-8 lg:grid-cols-[0.95fr_1.05fr] lg:gap-10">
        {/* Galeri — art game besar + rail thumbnail kiri. */}
        <motion.div
          initial={reducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: "easeOut" }}
          className="flex gap-3"
        >
          {/* Rail thumbnail kecil — varian nominal terpilih disorot. */}
          <div className="hidden w-16 shrink-0 flex-col gap-2.5 sm:flex" aria-hidden="true">
            {sortedByOrder.slice(0, 4).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedId(p.id)}
                className={cn(
                  "flex aspect-square items-center justify-center overflow-hidden rounded-xl border transition-all duration-200",
                  p.id === selected?.id
                    ? "border-primary bg-primary/12 shadow-[0_0_16px_-6px_rgba(245,179,1,0.55)]"
                    : "border-border bg-card hover:border-primary/40"
                )}
              >
                {mainArt ? (
                  <img src={mainArt} alt="" className="h-full w-full object-cover" draggable={false} />
                ) : (
                  <GameMark name={game.name} image={game.image} size="sm" className="h-9 w-9 rounded-lg" />
                )}
              </button>
            ))}
          </div>

          <div className="relative flex-1 overflow-hidden rounded-2xl border border-border shadow-card">
            {mainArt ? (
              <img
                src={mainArt}
                alt={`Art ${game.name}`}
                className="aspect-[4/3] w-full object-cover"
                draggable={false}
              />
            ) : (
              <div className="flex aspect-[4/3] w-full items-center justify-center bg-gradient-to-br from-[#1c2334] via-[#151b29] to-[#101522]">
                <GameMark name={game.name} image={game.image} size="xl" className="h-24 w-24 rounded-3xl" />
              </div>
            )}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0a0f1e] via-transparent to-transparent"
            />
          </div>
        </motion.div>

        {/* Info produk. */}
        <motion.div
          initial={reducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.06, ease: "easeOut" }}
        >
          <h1 className="text-[26px] font-extrabold leading-tight tracking-tight sm:text-[30px]">
            {game.name}
            {selected ? (
              <span className="mt-1 block text-lg font-bold text-foreground/90">
                {selected.denomination} {selected.name}
              </span>
            ) : null}
          </h1>

          {/* Baris rating — bintang emas + info nyata. */}
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
            <span className="flex items-center gap-0.5" aria-hidden="true">
              {Array.from({ length: 5 }).map((_, i) => (
                <Star key={i} className="h-4 w-4 fill-[#f5b301] text-[#f5b301]" />
              ))}
            </span>
            <span>
              4.9 ({game.productCount} nominal tersedia · Proses Instan)
            </span>
          </div>

          {game.description ? (
            <p className="mt-3 max-w-lg text-sm leading-relaxed text-muted-foreground">
              {game.description}
            </p>
          ) : (
            <p className="mt-3 max-w-lg text-sm leading-relaxed text-muted-foreground">
              Top up {game.name} di Nexa Store untuk mendapatkan item premium khusus.
            </p>
          )}

          {selected ? (
            <>
              <p className="mt-5 text-[32px] font-extrabold tracking-tight tabular">
                {formatIdr(selected.priceIdr)}
              </p>

              {/* Chip nominal — terpilih amber dengan glow, ala mockup. */}
              <p className="mt-5 text-sm font-semibold">Pilih Nominal</p>
              <div className="mt-2.5 grid grid-cols-3 gap-2 sm:grid-cols-4">
                {sortedByOrder.slice(0, 12).map((p) => {
                  const active = p.id === selected.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSelectedId(p.id)}
                      aria-pressed={active}
                      className={cn(
                        "rounded-lg border px-2.5 py-2.5 text-center transition-all duration-150",
                        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                        active
                          ? "border-primary bg-primary text-primary-foreground shadow-[0_0_20px_-6px_rgba(245,179,1,0.65)]"
                          : "border-border bg-[#101a30] text-foreground hover:border-primary/50"
                      )}
                    >
                      <span className="block text-sm font-bold leading-tight">
                        {p.denomination}
                        {p.bonus ? <span className={cn("text-[11px]", active ? "text-primary-foreground/80" : "text-primary")}> +{p.bonus.replace(/^\+\s*/, "")}</span> : null}
                      </span>
                      <span className={cn("mt-0.5 block font-mono text-[10px] tabular", active ? "text-primary-foreground/75" : "text-muted-foreground")}>
                        {formatIdr(p.priceIdr)}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* CTA utama — Beli Sekarang. */}
              <Button
                size="lg"
                onClick={buySelected}
                disabled={maintenance}
                className="mt-5 h-12 w-full gap-2 rounded-xl text-[15px] font-bold text-primary-foreground shadow-[0_10px_30px_-10px_rgba(245,179,1,0.65)] hover:shadow-[0_12px_38px_-10px_rgba(245,179,1,0.8)]"
              >
                Beli Sekarang
                <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </Button>
            </>
          ) : null}

          {/* Informasi Akun — isian nyata ala mockup; nilainya terbawa ke
              lembar pesanan saat Beli Sekarang ditekan. */}
          <div className="surface-card mt-5 rounded-2xl border border-border p-5 shadow-card">
            <p className="text-sm font-bold">Informasi Akun</p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Masukkan {orderFields.map((f) => f.label).join(" dan ") || "data akun"}{" "}
              {game.name} kamu — isian ini ikut terbawa ke lembar pesanan.
            </p>
            {orderFields.length > 0 ? (
              <div className="mt-3.5 grid gap-3 sm:grid-cols-2">
                {orderFields.map((f) => (
                  <Input
                    key={f.key}
                    value={fieldValues[f.key] ?? ""}
                    onChange={(e) =>
                      setFieldValues((prev) => ({ ...prev, [f.key]: e.target.value }))
                    }
                    placeholder={`Masukkan ${f.label}…`}
                    aria-label={f.label}
                    autoComplete="off"
                    className="h-11 rounded-xl border-border bg-[#0c1322]"
                  />
                ))}
              </div>
            ) : (
              <div className="mt-3.5 flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
                  <GameMark name={game.name} image={game.image} size="sm" className="h-5 w-5 rounded-md" />
                </span>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Kolom isian muncul otomatis pada lembar pesanan setelah menekan
                  Beli Sekarang.
                </p>
              </div>
            )}
          </div>
        </motion.div>
      </div>

      {/* Semua nominal — pencarian + urutan + grid. */}
      <section aria-labelledby="all-nominal-heading" className="mt-14">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="all-nominal-heading" className="text-xl font-extrabold tracking-tight">
            Semua Nominal
          </h2>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground" role="status">
              {products.length} nominal
            </span>
            <Select value={sort} onValueChange={(v) => setSort(v as SortMode)}>
              <SelectTrigger aria-label="Urutkan nominal" className="h-10 w-44 rounded-xl border-border bg-card shadow-card">
                <SelectValue>{SORT_LABEL[sort]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="default">Urutan standar</SelectItem>
                <SelectItem value="asc">Harga terendah</SelectItem>
                <SelectItem value="desc">Harga tertinggi</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <motion.div
          initial={reducedMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.1, ease: "easeOut" }}
          className="relative mt-4 max-w-md"
        >
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nominal…"
            aria-label="Cari nominal"
            className="h-11 rounded-xl border border-border bg-card pl-10 pr-9 shadow-card transition-shadow duration-200 focus-visible:shadow-card-hover"
          />
          {query ? (
            <button
              type="button"
              aria-label="Hapus pencarian"
              onClick={() => setQuery("")}
              className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <SearchX aria-hidden="true" className="h-3 w-3" />
            </button>
          ) : null}
        </motion.div>

        {products.length === 0 ? (
          <EmptyState
            className="mt-8"
            icon={<Coins className="h-8 w-8" />}
            title={query ? "Tidak ada hasil" : "Belum ada nominal"}
            description={
              query
                ? `Tidak ada nominal yang cocok dengan "${query}".`
                : "Nominal yang tersedia akan muncul di sini."
            }
            action={
              query ? (
                <Button variant="outline" size="sm" onClick={() => setQuery("")}>
                  <SearchX aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
                  Hapus pencarian
                </Button>
              ) : (
                <Button variant="outline" size="sm" asChild>
                  <RouteLink href="/games" className="gap-1.5">
                    Lihat game lain
                    <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
                  </RouteLink>
                </Button>
              )
            }
          />
        ) : (
          <div key={`${query}:${sort}`} className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {products.map((product, i) => (
              <ProductCard
                key={product.id}
                product={product}
                gameId={game.id}
                index={i}
                gameName={game.name}
                gameImage={game.thumbnail ?? game.image}
                showGame={false}
                disabled={maintenance}
                onOrder={(p) => {
                  if (maintenance) {
                    toast.info("Pemesanan sedang ditutup", {
                      description: data.store.maintenanceMessage || "Store dalam mode perbaikan.",
                    });
                    return;
                  }
                  setOrderTarget({ product: p, game });
                }}
              />
            ))}
          </div>
        )}
      </section>

      <OrderSheet
        product={orderTarget?.product ?? null}
        game={orderTarget?.game ?? null}
        store={data.store}
        template={data.checkoutTemplate}
        initialFieldValues={fieldValues}
        open={orderTarget !== null}
        onOpenChange={(open) => {
          if (!open) setOrderTarget(null);
        }}
      />
    </main>
  );
}
