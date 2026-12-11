"use client";

import { motion, useReducedMotion } from "framer-motion";
import { GameMark } from "@/components/shared/game-mark";
import { RouteLink } from "@/components/shared/route-link";
import type { PublicCatalog } from "@/lib/queries";
import { cn } from "@/lib/utils";

type PublicGame = PublicCatalog["games"][number];

/**
 * demo-v2 game card — mockup: kartu vertikal dengan art square di tengah
 * (fallback: ikon game pada panel gradien), judul tengah, dan jumlah nominal.
 * `highlight` memberi border kuning ala game unggulan di mockup.
 * Dipakai di grid katalog dan strip homepage.
 */
export function GameCard({
  game,
  variant = "row",
  index = 0,
  highlight = false,
  className,
}: {
  game: PublicGame;
  variant?: "tile" | "row";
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
          "surface-card group flex h-full w-full flex-col overflow-hidden rounded-2xl border p-3 shadow-card",
          "transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-1 hover:shadow-card-hover",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
          highlight ? "border-primary/70" : "border-border hover:border-primary/45"
        )}
        aria-label={`Lihat nominal ${game.name}, ${count}`}
      >
        {/* Art square — thumbnail landscape dipotong square; fallback ikon. */}
        <span className="relative block aspect-square w-full overflow-hidden rounded-xl">
          {game.thumbnail ? (
            <img
              src={game.thumbnail}
              alt={`Art ${game.name}`}
              loading="lazy"
              draggable={false}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.06]"
            />
          ) : (
            <span className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#1c2334] via-[#151b29] to-[#101522]">
              <GameMark
                name={game.name}
                image={game.image}
                size="xl"
                className="h-[4.5rem] w-[4.5rem] rounded-2xl shadow-[0_0_24px_-6px_rgba(245,179,1,0.25)] transition-transform duration-300 group-hover:scale-105"
              />
            </span>
          )}
        </span>

        {/* Judul + jumlah nominal — tengah ala mockup. */}
        <span className="flex flex-1 flex-col items-center px-1 pb-2 pt-3.5 text-center">
          <span className="line-clamp-2 w-full text-sm font-semibold leading-tight">
            {game.name}
          </span>
          <span className="mt-1 w-full truncate text-xs text-muted-foreground">{count}</span>
        </span>
      </RouteLink>
    </motion.div>
  );
}
