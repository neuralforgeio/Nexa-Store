"use client";

import { cn } from "@/lib/utils";
import type { HeroMascot as HeroMascotData } from "@/lib/catalog/types";

/**
 * demo-v2 — figur maskot hero homepage.
 *
 * Kotak rasio 1:1 menjadi "jendela crop": gambar di-render object-cover lalu
 * digeser (offX/offY, persen ukuran kotak) dan di-zoom (1..4). Editor maskot
 * di dashboard memakai komponen ini untuk preview — hasil di homepage identik.
 */
export function HeroMascotFigure({
  mascot,
  className,
  eager = false,
}: {
  mascot: HeroMascotData;
  className?: string;
  eager?: boolean;
}) {
  return (
    <div className={cn("relative flex aspect-square items-center justify-center overflow-hidden", className)}>
      {/* Gambar dikendalikan admin/developer — data URI atau path toko.
          max-h/max-w: elemen img PAS dengan konten gambar (tanpa letterbox)
          sehingga mask fade bawah menyatu persis di kaki gambar. */}
      <img
        src={mascot.image}
        alt=""
        draggable={false}
        loading={eager ? "eager" : "lazy"}
        className="max-h-full max-w-full select-none"
        style={{
          transform: `translate(${mascot.offX}%, ${mascot.offY}%) scale(${mascot.zoom})`,
          WebkitMaskImage:
            "linear-gradient(to bottom, black 84%, rgba(0,0,0,0.4) 95%, transparent 100%)",
          maskImage:
            "linear-gradient(to bottom, black 84%, rgba(0,0,0,0.4) 95%, transparent 100%)",
        }}
      />
    </div>
  );
}

/** Nilai bawaan saat settings belum mengatur maskot. */
export const DEFAULT_MASCOT: HeroMascotData = {
  image: "/mascot-default.webp",
  offX: 0,
  offY: 0,
  zoom: 1,
  heroX: 50,
  enabled: true,
};
