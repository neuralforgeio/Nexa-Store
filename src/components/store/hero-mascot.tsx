"use client";

import { cn } from "@/lib/utils";
import type { HeroMascot as HeroMascotData } from "@/lib/catalog/types";

/**
 * demo-v2.6 — figur maskot hero homepage.
 *
 * Karakter BERDIRI di dasar hero: img object-contain dengan jangkar bawah,
 * TANPA mask fade — kaki terlihat utuh menyentuh piringan elips
 * (.mascot-platform) di atas tepi bawah hero, sesuai referensi V2 (bukan
 * melayang). Gambar digeser (offX/offY) dan di-zoom (1..4) oleh editor
 * maskot di dashboard; hasil di homepage identik dengan pratinjau editor.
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
    <div className={cn("relative flex items-end justify-center", className)}>
      {/* Gambar dikendalikan admin/developer — data URI atau path toko.
          max-h/max-w: elemen img PAS dengan konten gambar, jangkar bawah
          (items-end) sehingga kaki karakter tepat di garis dasar kontainer. */}
      <img
        src={mascot.image}
        alt=""
        draggable={false}
        loading={eager ? "eager" : "lazy"}
        className="max-h-full max-w-full select-none"
        style={{
          transform: `translate(${mascot.offX}%, ${mascot.offY}%) scale(${mascot.zoom})`,
        }}
      />
    </div>
  );
}

/**
 * Figur lengkap + piringan elips tempat karakter berdiri. Wadah figur
 * membentangi seluruh tinggi hero; piringan di dasar mengikuti lebar figur
 * (bukan lebar wadah) supaya proporsinya pas untuk gambar apa pun. Piringan
 * dirender DI DEPAN kaki — karakter tampak berdiri di atas piringan, bukan
 * melayang.
 */
export function HeroMascotStanding({
  mascot,
  className,
  eager = false,
  platformClassName,
}: {
  mascot: HeroMascotData;
  className?: string;
  eager?: boolean;
  platformClassName?: string;
}) {
  return (
    <div className={cn("relative flex h-full w-full items-end justify-center", className)}>
      {/* Solid platform sits behind the transparent full-body artwork. */}
      <div
        aria-hidden="true"
        className={cn(
          "mascot-platform pointer-events-none absolute bottom-[2%] left-1/2 z-0 h-[42px] w-[84%] max-w-[320px] -translate-x-1/2",
          platformClassName
        )}
      />
      <img
        src={mascot.image}
        alt=""
        draggable={false}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        className="relative z-10 block h-full w-full select-none object-contain object-bottom"
        style={{
          transform: `translate(${mascot.offX}%, ${mascot.offY}%) scale(${mascot.zoom})`,
          transformOrigin: "bottom center",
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
