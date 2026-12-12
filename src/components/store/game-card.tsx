"use client";

import { motion, useReducedMotion } from "framer-motion";
import { GameMark } from "@/components/shared/game-mark";
import { RouteLink } from "@/components/shared/route-link";
import type { PublicCatalog } from "@/lib/queries";
import { cn } from "@/lib/utils";
import { ArrowRight } from "lucide-react";

type PublicGame = PublicCatalog["games"][number];

/**
 * demo-v2.6 game card — referensi V2: kartu portrait dengan art landscape
 * full-bleed di atas (fallback: ikon game pada panel gelap), tombol panah
 * bulat di pojok art, nama + jumlah nominal di strip bawah.
 * `highlight` memberi border kuning ala game unggulan.
 * Dipakai di grid katalog dan strip homepage.
 */
export function GameCard({
  game,
  index = 0,
  highlight = false,
  className,
}: {
  game: PublicGame;
  index?: number;
  highlight?: boolean;
  className?: string;
}) {
  const count = `${game.productCount} nominal`;
  const reducedMotion = useReducedMotion();

  return (
    <motion.div
      initial={reducedMotion ? false : { opacity: 0, y: 10 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-16px" }}
      transition={{ duration: 0.25, delay: Math.min(index * 0.05, 0.3), ease: "easeOut" }}
      className={cn("h-full", className)}
    >
      <RouteLink
        href={`/games/${game.slug}`}
        className={cn(
          "surface-card group flex h-full w-full flex-col overflow-hidden rounded-2xl border shadow-card",
          "transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-1 hover:shadow-card-hover",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
          highlight ? "border-primary/70" : "border-border hover:border-primary/45"
        )}
        aria-label={`Lihat nominal ${game.name}, ${count}`}
      >
        {/* Art landscape full-bleed — tombol panah bulat ala referensi. */}
        <span className="relative block aspect-[16/10] w-full overflow-hidden">
          {game.thumbnail ? (
            <img
              src={game.thumbnail}
              alt={`Art ${game.name}`}
              loading="lazy"
              draggable={false}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.06]"
            />
          ) : (
            <span className="flex h-full w-full items-center justify-center bg-muted">
              <GameMark
                name={game.name}
                image={game.image}
                size="xl"
                className="h-14 w-14 rounded-2xl shadow-[0_0_24px_-6px_rgba(245,179,1,0.25)] transition-transform duration-300 group-hover:scale-105"
              />
            </span>
          )}
          <span
            aria-hidden="true"
            className="absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/55 text-primary opacity-0 transition-all duration-200 group-hover:opacity-100 group-focus-visible:opacity-100 group-hover:bg-primary group-hover:text-primary-foreground"
          >
            <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </span>

        {/* Judul + jumlah nominal — strip bawah ala referensi. */}
        <span className="flex flex-1 flex-col items-center px-3 py-3.5 text-center">
          <span className="line-clamp-2 w-full text-sm font-semibold leading-tight">
            {game.name}
          </span>
          <span className="mt-1 w-full truncate text-xs text-muted-foreground">{count}</span>
        </span>
      </RouteLink>
    </motion.div>
  );
}
