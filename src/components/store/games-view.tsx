"use client";

import { useEffect, useMemo, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { GameCard } from "./game-card";
import { LoadingState, EmptyState, ErrorState } from "@/components/shared/state-views";
import { useCatalog } from "@/lib/queries";
import { cn } from "@/lib/utils";
import {
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Gamepad2,
  Headset,
  Search,
  SearchX,
  ShieldCheck,
  Zap,
} from "lucide-react";

const PAGE_SIZE = 15;

/** Trust badges ala referensi — tiga panel di bawah grid. */
const TRUST_BADGES = [
  { Icon: ShieldCheck, title: "Pembayaran Aman", sub: "100% Terjamin" },
  { Icon: Zap, title: "Proses Instan", sub: "Semi-Otomatis" },
  { Icon: Headset, title: "Support 24/7", sub: "Siap Membantu" },
] as const;

/** /games — katalog penuh ala referensi V2: badge + heading, pencarian +
 * pill kategori, jumlah game, grid kartu, paginasi, dan bar trust badge. */
export function GamesView() {
  const { data, isPending, isError, refetch } = useCatalog();
  // Seed pencarian dari ?q= (dikirim kolom cari di navbar) — sinkron saat
  // navigasi SPA mengubah query sementara view ini tetap terpasang.
  const [query, setQuery] = useState(() => {
    if (typeof window === "undefined") return "";
    return new URLSearchParams(window.location.search).get("q") ?? "";
  });
  const [category, setCategory] = useState<string>("all");
  const [page, setPage] = useState(1);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const sync = () => {
      setQuery(new URLSearchParams(window.location.search).get("q") ?? "");
      setPage(1);
    };
    window.addEventListener("nexa:navigate", sync);
    window.addEventListener("popstate", sync);
    return () => {
      window.removeEventListener("nexa:navigate", sync);
      window.removeEventListener("popstate", sync);
    };
  }, []);

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    const games = [...data.games].sort((a, b) => a.sortOrder - b.sortOrder);
    return games.filter((g) => {
      const matchQuery =
        !q ||
        g.name.toLowerCase().includes(q) ||
        (g.description ?? "").toLowerCase().includes(q);
      const matchCategory =
        category === "all" ||
        g.categoryIds.includes(category) ||
        // Filter kategori longgar: nama kategori bisa cocok lewat deskripsi.
        (data.categories.find((c) => c.id === category)?.name.toLowerCase() ===
          g.name.toLowerCase());
      return matchQuery && matchCategory;
    });
  }, [data, query, category]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageSafe = Math.min(page, pageCount);
  const pageGames = filtered.slice((pageSafe - 1) * PAGE_SIZE, pageSafe * PAGE_SIZE);

  // Reset ke halaman 1 saat filter berubah.
  const setQueryReset = (v: string) => {
    setQuery(v);
    setPage(1);
  };
  const setCategoryReset = (v: string) => {
    setCategory(v);
    setPage(1);
  };

  if (isPending) {
    return (
      <main id="main" className="mx-auto w-full max-w-[1400px] px-4 pb-20 pt-10 sm:px-6">
        <LoadingState label="Memuat game…" className="min-h-[60vh]" />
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

  const activeCategory = data.categories.find((c) => c.id === category);

  // Sorotan kuning ala mockup: dua game dengan nominal terbanyak (terpopuler).
  const highlightIds = new Set(
    [...data.games]
      .sort((a, b) => b.productCount - a.productCount || a.sortOrder - b.sortOrder)
      .slice(0, 2)
      .map((g) => g.id)
  );

  return (
    <main id="main" className="mx-auto w-full max-w-[1400px] px-4 pb-20 pt-10 sm:px-6 sm:pt-12">
      {/* Heading — pill badge kuning + judul + subjudul ala referensi V2. */}
      <motion.header
        initial={reducedMotion ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: "easeOut" }}
      >
        <span className="pill-amber inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wide">
          <Gamepad2 aria-hidden="true" className="h-3 w-3" />
          Katalog Game
        </span>
        <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-[32px]">
          Pilih Game Favoritmu
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Temukan game favorit dan lihat semua pilihan nominal yang tersedia.
        </p>
      </motion.header>

      {/* Pencarian — satu baris lebar penuh ala referensi. */}
      <motion.div
        initial={reducedMotion ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, delay: 0.05, ease: "easeOut" }}
        className="mt-7"
      >
        <div className="relative w-full">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQueryReset(e.target.value)}
            placeholder="Cari game, misalnya Free Fire atau Genshin Impact…"
            aria-label="Cari game"
            aria-description={`${filtered.length} dari ${data.games.length} game`}
            className="h-12 rounded-xl border border-border bg-card pl-11 pr-10 shadow-card transition-shadow duration-200 focus-visible:shadow-card-hover"
          />
          {query ? (
            <button
              type="button"
              aria-label="Hapus pencarian"
              onClick={() => setQueryReset("")}
              className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <SearchX aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>

        {/* Pill kategori — chip bulat, aktif terisi amber ala referensi. */}
        {data.categories.length > 0 ? (
          <div className="no-scrollbar mt-5 flex gap-2.5 overflow-x-auto pb-1" role="group" aria-label="Filter kategori">
            {[{ id: "all", name: "Semua Game" }, ...data.categories].map((c) => {
              const active = category === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setCategoryReset(c.id)}
                  className={cn(
                    "shrink-0 rounded-full border px-4 py-1.5 text-[13px] font-semibold transition-colors duration-150",
                    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-foreground hover:border-primary/50"
                  )}
                >
                  {c.name}
                  {c.id === "all" ? (
                    <span className={cn("ml-1.5 font-mono text-xs font-bold", active ? "text-primary-foreground/80" : "text-muted-foreground")}>
                      {data.games.length}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        ) : null}

        <p className="mt-5 text-[13px] text-muted-foreground" role="status">
          {filtered.length} game tersedia{activeCategory ? ` di ${activeCategory.name}` : ""}
        </p>
      </motion.div>

      {/* Grid kartu game. */}
      {filtered.length === 0 ? (
        <EmptyState
          className="mt-10"
          icon={<Gamepad2 className="h-8 w-8" />}
          title={query ? "Tidak ada hasil" : "Belum ada game"}
          description={
            query
              ? `Tidak ada game yang cocok dengan "${query}". Coba kata kunci lain.`
              : "Game yang tersedia akan muncul di sini."
          }
          action={
            query ? (
              <Button variant="outline" size="sm" onClick={() => setQueryReset("")}>
                <SearchX aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
                Hapus pencarian
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <div role="list" className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
            {pageGames.map((game, i) => (
              <div role="listitem" key={game.id} className="h-full">
                <GameCard game={game} index={i} highlight={highlightIds.has(game.id)} />
              </div>
            ))}
          </div>

          {/* Paginasi — lingkaran bernomor, aktif terisi amber ala mockup. */}
          {pageCount > 1 ? (
            <nav
              aria-label="Paginasi game"
              className="mt-9 flex flex-wrap items-center justify-center gap-2"
            >
              <Button
                variant="outline"
                size="icon"
                aria-label="Halaman sebelumnya"
                disabled={pageSafe <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="h-9 w-9 rounded-full border-border bg-card"
              >
                <ChevronLeft aria-hidden="true" className="h-4 w-4" />
              </Button>
              {Array.from({ length: pageCount }, (_, i) => i + 1).map((p) => (
                <button
                  key={p}
                  type="button"
                  aria-label={`Halaman ${p}`}
                  aria-current={p === pageSafe ? "page" : undefined}
                  onClick={() => setPage(p)}
                  className={cn(
                    "flex h-9 w-9 items-center justify-center rounded-full border text-sm font-bold tabular transition-colors",
                    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                    p === pageSafe
                      ? "border-primary bg-primary text-primary-foreground shadow-[0_0_18px_-6px_rgba(245,179,1,0.6)]"
                      : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground"
                  )}
                >
                  {p}
                </button>
              ))}
              <Button
                variant="outline"
                size="icon"
                aria-label="Halaman berikutnya"
                disabled={pageSafe >= pageCount}
                onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
                className="h-9 w-9 rounded-full border-border bg-card"
              >
                <ChevronRight aria-hidden="true" className="h-4 w-4" />
              </Button>
            </nav>
          ) : null}
        </>
      )}

      {/* Trust badges — tiga item baris tanpa kartu ala mockup. */}
      <section
        aria-label="Jaminan toko"
        className="mt-14 grid gap-6 border-t border-border/60 pt-8 sm:grid-cols-3"
      >
        {TRUST_BADGES.map(({ Icon, title, sub }, i) => (
          <motion.div
            key={title}
            initial={reducedMotion ? false : { opacity: 0, y: 10 }}
            whileInView={reducedMotion ? undefined : { opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-30px" }}
            transition={{ duration: 0.3, delay: i * 0.07, ease: "easeOut" }}
            className="flex items-center justify-center gap-4 text-center sm:justify-start sm:text-left"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-primary">
              {title === "Pembayaran Aman" ? (
                <ShieldCheck aria-hidden="true" className="h-5 w-5" />
              ) : (
                <Icon aria-hidden="true" className="h-5 w-5" />
              )}
            </span>
            <div>
              <p className="text-sm font-bold">{title}</p>
              <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                {title === "Pembayaran Aman" ? (
                  <CheckCircle2 aria-hidden="true" className="h-3 w-3 text-success" />
                ) : null}
                {sub}
              </p>
            </div>
          </motion.div>
        ))}
      </section>
    </main>
  );
}
