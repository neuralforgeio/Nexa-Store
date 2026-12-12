"use client";

import { cn } from "@/lib/utils";

/**
 * Pecahan geometris dekoratif — ciri khas mockup: bidang poligon navy besar
 * dan samar di latar halaman (sudut hero, seksi testimoni/laporan/bantuan,
 * footer). Aria-hidden, pointer-events-none, murni dekorasi.
 */
export function GeoShards({
  variant = "hero",
  className,
}: {
  variant?: "hero" | "section" | "footer";
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      className={cn("pointer-events-none absolute inset-0 h-full w-full select-none", className)}
      viewBox="0 0 1440 620"
      preserveAspectRatio="xMidYMid slice"
      fill="none"
    >
      {variant === "hero" ? (
        <>
          {/* Kiri-atas: pecahan besar menyudut. */}
          <polygon points="-60,-40 150,10 90,190 -80,120" fill="#152238" opacity="0.55" />
          <polygon points="150,10 260,60 170,230 90,190" fill="#1b2c4a" opacity="0.35" />
          <path d="M-60 -40 L150 10 L90 190" stroke="#2e4470" strokeWidth="1" opacity="0.35" />
          {/* Kanan-atas: pecahan di belakang kartu produk. */}
          <polygon points="1180,-60 1440,20 1300,240 1120,120" fill="#152238" opacity="0.45" />
          <polygon points="1120,120 1300,240 1180,330 1040,200" fill="#1b2c4a" opacity="0.22" />
          <path d="M1180 -60 L1440 20" stroke="#2e4470" strokeWidth="1" opacity="0.3" />
          {/* Tengah-bawah: serpihan kecil. */}
          <polygon points="620,520 760,470 820,600 660,640" fill="#182945" opacity="0.35" />
          <polygon points="320,430 420,400 450,510 350,540" fill="#182945" opacity="0.28" />
        </>
      ) : variant === "section" ? (
        <>
          {/* Kanan-atas: pecahan menyudut di belakang heading. */}
          <polygon points="1160,-80 1460,-10 1320,220 1080,90" fill="#152238" opacity="0.5" />
          <polygon points="1080,90 1320,220 1200,330 1000,190" fill="#1b2c4a" opacity="0.25" />
          <path d="M1160 -80 L1460 -10" stroke="#2e4470" strokeWidth="1" opacity="0.3" />
          {/* Kiri-bawah. */}
          <polygon points="-80,320 120,270 190,480 -40,560" fill="#152238" opacity="0.45" />
          <polygon points="120,270 260,330 190,480" fill="#1b2c4a" opacity="0.22" />
          <path d="M-80 320 L120 270 L190 480" stroke="#2e4470" strokeWidth="1" opacity="0.28" />
          {/* Serpihan tengah. */}
          <polygon points="700,-40 840,10 780,150 640,80" fill="#182945" opacity="0.3" />
        </>
      ) : (
        <>
          {/* Footer: pecahan tersebar samar. */}
          <polygon points="1020,-60 1300,10 1180,240 940,110" fill="#152238" opacity="0.4" />
          <polygon points="940,110 1180,240 1080,360 880,220" fill="#1b2c4a" opacity="0.18" />
          <path d="M1020 -60 L1300 10" stroke="#2e4470" strokeWidth="1" opacity="0.25" />
          <polygon points="-100,80 130,20 210,260 -40,340" fill="#152238" opacity="0.35" />
          <polygon points="420,320 620,260 700,470 480,540" fill="#182945" opacity="0.3" />
          <path d="M420 320 L620 260" stroke="#2e4470" strokeWidth="1" opacity="0.22" />
        </>
      )}
    </svg>
  );
}
