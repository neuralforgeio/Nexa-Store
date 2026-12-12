"use client";

import { useMemo, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { RouteLink } from "@/components/shared/route-link";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { prettyWa, readStoredWa } from "@/lib/format/phone";
import {
  ArrowRight,
  ChevronRight,
  Coins,
  Gamepad2,
  Minus,
  Plus,
  Search,
  SearchX,
  ShoppingCart,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { MAX_CART_ITEMS, MAX_CART_QTY } from "@/lib/cart/types";
import { useCartStore } from "@/lib/cart/store";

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
  const [qty, setQty] = useState(1);
  const [activeArt, setActiveArt] = useState(0);
  const [activeGroup, setActiveGroup] = useState<string | null>(null);
  const [waValue, setWaValue] = useState(() => {
    const stored = readStoredWa();
    return stored ? prettyWa(stored) : "";
  });
  const reducedMotion = useReducedMotion();
  const addItem = useCartStore((s) => s.addItem);

  const game = useMemo(() => data?.games.find((g) => g.slug === slug) ?? null, [data, slug]);

  const products = useMemo(() => {
    if (!data || !game) return [];
    const q = query.trim().toLowerCase();
    let list = data.products.filter((p) => p.gameId === game.id);
    // demo-v2.5: hanya produk grup aktif (tab Diamond/Membership ala Itemku).
    if (activeGroup) list = list.filter((p) => p.name === activeGroup);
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

  // demo-v2.5: grup produk ala Itemku — tab "Diamond" / "Membership" dst.
  // Diturunkan otomatis dari nama grup produk (product.name) game ini.
  const groups = useMemo(
    () => Array.from(new Set(sortedByOrder.map((p) => p.name))),
    [sortedByOrder]
  );
  const grouped = useMemo(
    () => (activeGroup ? sortedByOrder.filter((p) => p.name === activeGroup) : sortedByOrder),
    [sortedByOrder, activeGroup]
  );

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
  const waRequired = game.waRequired !== false;
  const bgOpacity = game.backgroundOpacity ?? 50;
  // Galeri: thumbnail utama + galeri tambahan (konsisten, tanpa duplikat).
  const gallery = Array.from(
    new Set([game.thumbnail, ...(game.thumbnails ?? [])].filter((v): v is string => Boolean(v)))
  );
  const mainArt = gallery[Math.min(activeArt, gallery.length - 1)] ?? null;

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

  const addToCart = () => {
    if (!selected) return;
    if (maintenance) {
      toast.info("Pemesanan sedang ditutup", {
        description: data.store.maintenanceMessage || "Store dalam mode perbaikan.",
      });
      return;
    }
    const result = addItem(selected.id, game.id, qty);
    if (!result.ok) {
      toast.info("Keranjang sudah penuh", {
        description: `Maksimal ${MAX_CART_ITEMS} item per pesanan. Hapus salah satu untuk menambah yang lain.`,
      });
      return;
    }
    toast.success("Masuk keranjang", {
      description: `${selected.denomination} ${selected.name} x${qty} — buka keranjang di menu atas.`,
    });
  };

  return (
    <main
      id="main"
      className="relative mx-auto w-full max-w-[1400px] overflow-hidden px-4 pb-20 pt-6 sm:px-6 sm:pt-8"
    >
      {/* Latar seni khas game — opacity diatur admin (default 50%). */}
      {game.background ? (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[560px] bg-cover bg-center"
            style={{ backgroundImage: `url("${game.background}")`, opacity: bgOpacity / 100 }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[560px] bg-gradient-to-b from-transparent via-background/25 to-background"
          />
        </>
      ) : null}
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
          className="flex self-start gap-3"
        >
          {/* Rail thumbnail kecil — varian nominal terpilih disorot. */}
          <div className="hidden w-20 shrink-0 flex-col gap-2.5 sm:flex">
            {gallery.map((art, i) => (
              <button
                key={`${i}-${art.slice(0, 24)}`}
                type="button"
                onClick={() => setActiveArt(i)}
                aria-label={`Lihat gambar ${i + 1}`}
                aria-pressed={i === Math.min(activeArt, gallery.length - 1)}
                className={cn(
                  "flex aspect-[3/4] items-center justify-center overflow-hidden rounded-xl border transition-all duration-200",
                  i === Math.min(activeArt, gallery.length - 1)
                    ? "border-primary bg-primary/12 shadow-[0_0_16px_-6px_rgba(245,179,1,0.55)]"
                    : "border-border bg-card hover:border-primary/40"
                )}
              >
                {art ? (
                  <img src={art} alt="" className="h-full w-full object-cover" draggable={false} />
                ) : (
                  <GameMark name={game.name} image={game.image} size="sm" className="h-9 w-9 rounded-lg" />
                )}
              </button>
            ))}
            {gallery.length === 0
              ? [0, 1, 2, 3].map((i) => (
                  <span
                    key={i}
                    className="flex aspect-[3/4] items-center justify-center rounded-xl border border-border bg-card"
                  >
                    <GameMark name={game.name} image={game.image} size="sm" className="h-9 w-9 rounded-lg" />
                  </span>
                ))
              : null}
          </div>

          <div className="relative flex-1 overflow-hidden rounded-2xl border border-border shadow-card">
            {mainArt ? (
              <button
                type="button"
                onClick={() => setActiveArt((a) => (gallery.length > 1 ? (a + 1) % gallery.length : a))}
                aria-label="Ganti gambar galeri"
                className="block w-full cursor-zoom-in"
              >
                <img
                  src={mainArt}
                  alt={`Art ${game.name}`}
                  className="aspect-[4/3] w-full object-cover"
                  draggable={false}
                />
              </button>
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

        {/* Info produk — ala referensi V2: badge, judul, info nyata. */}
        <motion.div
          initial={reducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.06, ease: "easeOut" }}
        >
          <span className="pill-amber inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wide">
            <Gamepad2 aria-hidden="true" className="h-3 w-3" />
            Detail Game
          </span>
          <h1 className="mt-3 text-[26px] font-extrabold leading-tight tracking-tight sm:text-[30px]">
            {game.name}
            {selected ? (
              <span className="mt-1 block text-lg font-bold text-foreground/90">
                {selected.denomination} {selected.name}
              </span>
            ) : null}
          </h1>

          {/* Baris info nyata — tanpa rating rekaan (aturan referensi V2). */}
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
            <Zap aria-hidden="true" className="h-3.5 w-3.5 text-primary" />
            <span>
              {game.productCount} pilihan nominal tersedia · Proses Instan lewat
              WhatsApp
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

              {/* Tab grup produk ala Itemku — Diamond / Membership / … */}
              {groups.length > 1 ? (
                <div
                  role="tablist"
                  aria-label="Jenis produk"
                  className="no-scrollbar mt-5 -mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
                >
                  {[null, ...groups].map((g) => {
                    const active = activeGroup === g;
                    return (
                      <button
                        key={g ?? "semua"}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => {
                          setActiveGroup(g);
                          setSelectedId(null);
                        }}
                        className={cn(
                          "shrink-0 rounded-full border px-4 py-1.5 text-[13px] font-bold transition-all duration-150",
                          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                          active
                            ? "border-primary bg-primary text-primary-foreground shadow-[0_0_18px_-6px_rgba(245,179,1,0.6)]"
                            : "border-border bg-[#101a30] text-muted-foreground hover:border-primary/50 hover:text-primary"
                        )}
                      >
                        {g ?? "Semua"}
                      </button>
                    );
                  })}
                </div>
              ) : null}

              {/* Chip nominal — terpilih amber dengan glow, ala mockup. */}
              <p className="mt-5 text-sm font-semibold">Pilih Nominal</p>
              <div className="mt-2.5 grid grid-cols-3 gap-2 sm:grid-cols-4">
                {grouped.slice(0, 12).map((p) => {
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

              {/* Jumlah pesanan + aksi: keranjang / beli instan. */}
              <div className="mt-5 flex items-center gap-3">
                <p className="text-sm font-semibold">Jumlah</p>
                <div className="flex items-center rounded-xl border border-border bg-[#101a30]">
                  <button
                    type="button"
                    aria-label="Kurangi jumlah"
                    disabled={qty <= 1}
                    onClick={() => setQty((q) => Math.max(1, q - 1))}
                    className="flex h-11 w-10 items-center justify-center text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <Minus aria-hidden="true" className="h-4 w-4" />
                  </button>
                  <span className="min-w-10 text-center font-mono text-sm font-bold tabular">{qty}</span>
                  <button
                    type="button"
                    aria-label="Tambah jumlah"
                    disabled={qty >= MAX_CART_QTY}
                    onClick={() => setQty((q) => Math.min(MAX_CART_QTY, q + 1))}
                    className="flex h-11 w-10 items-center justify-center text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <Plus aria-hidden="true" className="h-4 w-4" />
                  </button>
                </div>
                <p className="ml-auto font-mono text-sm font-semibold tabular text-muted-foreground">
                  {selected ? formatIdr(selected.priceIdr * qty) : null}
                </p>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <Button
                  size="lg"
                  variant="outline"
                  onClick={addToCart}
                  disabled={maintenance}
                  className="h-12 gap-2 rounded-xl border-primary/45 bg-primary/10 text-[14px] font-bold text-primary hover:bg-primary/20"
                >
                  <ShoppingCart aria-hidden="true" className="h-4 w-4" />
                  Masukkan Keranjang
                </Button>
                <Button
                  size="lg"
                  onClick={buySelected}
                  disabled={maintenance}
                  className="h-12 gap-2 rounded-xl text-[15px] font-bold text-primary-foreground shadow-[0_10px_30px_-10px_rgba(245,179,1,0.65)] hover:shadow-[0_12px_38px_-10px_rgba(245,179,1,0.8)]"
                >
                  <Zap aria-hidden="true" className="h-4 w-4" />
                  Beli Instan
                  <ArrowRight aria-hidden="true" className="h-4 w-4" />
                </Button>
              </div>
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

            {/* Nomor WhatsApp — kolom bawaan, wajib di semua game.
                Admin tidak bisa mengubah; hanya developer (per game). */}
            {waRequired ? (
              <div className="mt-3.5">
                <Label htmlFor="wa-input" className="text-xs">
                  Nomor WhatsApp <span className="text-primary">*</span>
                  <span className="ml-1 font-normal text-muted-foreground">(wajib)</span>
                </Label>
                <Input
                  id="wa-input"
                  value={waValue}
                  onChange={(e) => setWaValue(e.target.value)}
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="08xx-xxxx-xxxx"
                  aria-label="Nomor WhatsApp (wajib)"
                  className="mt-1.5 h-11 rounded-xl border-border bg-[#0c1322]"
                />
                <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                  Wajib bawaan semua game — dipakai admin mengonfirmasi pesanan &amp;
                  membuka riwayat di halaman Lacak.
                </p>
              </div>
            ) : null}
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
        initialCustomerWa={waValue}
        quantity={orderTarget?.product?.id === selected?.id ? qty : 1}
        open={orderTarget !== null}
        onOpenChange={(open) => {
          if (!open) setOrderTarget(null);
        }}
      />
    </main>
  );
}
