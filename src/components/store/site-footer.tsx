"use client";

import { RouteLink } from "@/components/shared/route-link";
import { BrandMark } from "@/components/shared/brand-mark";
import { useCatalog } from "@/lib/queries";
import { buildWhatsAppUrl } from "@/lib/whatsapp/url";
import { APP_VERSION } from "@/lib/version";
import { Code2, MessageCircle } from "lucide-react";
import { GeoShards } from "@/components/shared/geo-shards";

/** Developer credit — portfolio link (clickable). */
const DEVELOPER_PORTFOLIO = "https://dearlyfebriano.vercel.app";
const DEVELOPER_NAME = "Dearly Febriano";

/**
 * demo-v2 footer — mockup: logo + tagline, kolom tautan (Navigasi, Game
 * Populer, Informasi), ikon sosial, bar hak cipta + "Powered by".
 * Menempel di bawah viewport pada halaman pendek (mt-auto).
 */
export function SiteFooter() {
  const { data } = useCatalog();
  const storeName = data?.store.name ?? "Nexa Store";
  const whatsappNumber = data?.store.whatsappNumber ?? "";
  const topGames = (data?.games ?? []).filter((g) => g.productCount > 0).slice(0, 5);

  return (
    <footer className="relative mt-auto border-t border-border/60 bg-[#080d18] pb-20 md:pb-0">
      <GeoShards variant="footer" />
      {/* Permata dekoratif ala mockup. */}
      <span aria-hidden="true" className="sparkle sparkle-anim-slow absolute right-10 top-10 hidden opacity-60 lg:block" />
      <div className="mx-auto w-full max-w-[1400px] px-4 py-14 sm:px-6">
        <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
          {/* Brand + tagline + sosial. */}
          <div>
            <div className="flex items-center gap-2.5">
              <BrandMark size={32} />
              <span className="text-lg font-bold tracking-tight">{storeName}</span>
            </div>
            <p className="mt-4 max-w-xs text-[13px] leading-relaxed text-muted-foreground">
              Top Up Game &amp; Digital Product Terpercaya di Indonesia.
            </p>
            {whatsappNumber ? (
              <a
                href={buildWhatsAppUrl(whatsappNumber, "Halo, saya mau tanya soal top up game.")}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 inline-flex items-center gap-2 rounded-full border border-wa/40 bg-wa/10 px-3.5 py-1.5 text-xs font-semibold text-wa transition-colors hover:bg-wa/20"
              >
                <MessageCircle aria-hidden="true" className="h-3.5 w-3.5" />
                <span className="font-mono">{whatsappNumber}</span>
              </a>
            ) : null}
            <div className="mt-5 flex items-center gap-2">
              {(
                [
                  { label: "WhatsApp", href: whatsappNumber ? buildWhatsAppUrl(whatsappNumber, "Halo Nexa Store!") : "#", glyph: "M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.2 14.2c-.2.6-1.2 1.2-1.7 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.6-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .6l-.4.6-.5.5c-.2.2-.3.4-.1.7.2.3.9 1.5 2 2.4 1.4 1.2 2.5 1.6 2.8 1.7.3.1.5.1.7-.1l1-1.2c.2-.3.4-.2.7-.1l2 1c.3.1.5.2.6.4 0 .1 0 .7-.2 1.3Z" },
                  { label: "Instagram", href: "#", glyph: "M7.75 2h8.5A5.75 5.75 0 0 1 22 7.75v8.5A5.75 5.75 0 0 1 16.25 22h-8.5A5.75 5.75 0 0 1 2 16.25v-8.5A5.75 5.75 0 0 1 7.75 2Zm0 1.5A4.25 4.25 0 0 0 3.5 7.75v8.5a4.25 4.25 0 0 0 4.25 4.25h8.5a4.25 4.25 0 0 0 4.25-4.25v-8.5a4.25 4.25 0 0 0-4.25-4.25h-8.5ZM12 7.25a4.75 4.75 0 1 1 0 9.5 4.75 4.75 0 0 1 0-9.5Zm0 1.5a3.25 3.25 0 1 0 0 6.5 3.25 3.25 0 0 0 0-6.5Zm5.1-2.35a1 1 0 1 1 0 2 1 1 0 0 1 0-2Z" },
                  { label: "X", href: "#", glyph: "M17.2 3H20l-6.1 7 7.2 11h-6l-4.7-6.6L5.3 21H2.5l6.5-7.4L2 3h6.2l4.4 6.1L17.2 3Zm-1.1 16.4h1.7L7 4.5H5.2l10.9 14.9Z" },
                  { label: "Discord", href: "#", glyph: "M19.3 5.3A16.8 16.8 0 0 0 15.1 4l-.5 1a15.5 15.5 0 0 0-5.2 0L8.9 4a16.8 16.8 0 0 0-4.2 1.4C2.1 9.3 1.4 13.2 1.7 17.1A16.9 16.9 0 0 0 6.9 20l1.1-1.8a11 11 0 0 1-1.7-.8l.4-.3a12 12 0 0 0 10.6 0l.4.3c-.5.3-1.1.6-1.7.8L17.1 20a16.9 16.9 0 0 0 5.2-2.9c.4-4.5-.7-8.4-3-11.8ZM8.7 14.7c-1 0-1.9-.9-1.9-2.1s.8-2.1 1.9-2.1 1.9 1 1.9 2.1-.8 2.1-1.9 2.1Zm6.6 0c-1 0-1.9-.9-1.9-2.1s.8-2.1 1.9-2.1 1.9 1 1.9 2.1-.8 2.1-1.9 2.1Z" },
                ] as const
              ).map(({ label, href, glyph }) => (
                <a
                  key={label}
                  href={href}
                  target={href.startsWith("#") ? undefined : "_blank"}
                  rel="noopener noreferrer"
                  aria-label={label}
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-card text-muted-foreground transition-all duration-200 hover:border-primary/40 hover:text-primary"
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4" fill="currentColor">
                    <path d={glyph} />
                  </svg>
                </a>
              ))}
            </div>
          </div>

          {/* Kolom Navigasi. */}
          <nav aria-label="Navigasi footer">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground/80">
              Navigasi
            </p>
            <ul className="mt-3.5 space-y-2.5 text-[13px]">
              {[
                { href: "/games", label: "Game" },
                { href: "/track", label: "Lacak Pesanan" },
                { href: "/testimoni", label: "Testimoni" },
                { href: "/reports", label: "Laporan" },
                { href: "/help", label: "Bantuan" },
              ].map(({ href, label }) => (
                <li key={href}>
                  <RouteLink
                    href={href}
                    className="text-foreground/70 transition-colors hover:text-primary"
                  >
                    {label}
                  </RouteLink>
                </li>
              ))}
            </ul>
          </nav>

          {/* Kolom Game Populer — dari katalog hidup. */}
          <nav aria-label="Game populer">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground/80">
              Game Populer
            </p>
            <ul className="mt-3.5 space-y-2.5 text-[13px]">
              {topGames.length > 0 ? (
                topGames.map((g) => (
                  <li key={g.id}>
                    <RouteLink
                      href={`/games/${g.slug}`}
                      className="text-foreground/70 transition-colors hover:text-primary"
                    >
                      {g.name}
                    </RouteLink>
                  </li>
                ))
              ) : (
                <li className="text-muted-foreground/60">Segera hadir</li>
              )}
            </ul>
          </nav>

          {/* Kolom Informasi. */}
          <nav aria-label="Informasi">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground/80">
              Informasi
            </p>
            <ul className="mt-3.5 space-y-2.5 text-[13px]">
              <li>
                <RouteLink href="/help" className="text-foreground/70 transition-colors hover:text-primary">
                  Tentang Kami
                </RouteLink>
              </li>
              <li>
                <RouteLink href="/help" className="text-foreground/70 transition-colors hover:text-primary">
                  Syarat &amp; Ketentuan
                </RouteLink>
              </li>
              <li>
                <RouteLink href="/help" className="text-foreground/70 transition-colors hover:text-primary">
                  Kebijakan Privasi
                </RouteLink>
              </li>
              <li>
                <RouteLink href="/help" className="text-foreground/70 transition-colors hover:text-primary">
                  Kontak
                </RouteLink>
              </li>
            </ul>
          </nav>
        </div>

        {/* Bar bawah — hak cipta + kredit developer + versi. */}
        <div className="mt-10 flex flex-col gap-3 border-t border-border/70 pt-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <BrandMark size={18} />
            <span>
              © {new Date().getFullYear()} {storeName}. All rights reserved.
            </span>
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <p className="text-xs text-muted-foreground">Powered by {storeName}</p>
            <span aria-hidden="true" className="hidden h-3.5 w-px bg-border sm:block" />
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Code2 aria-hidden="true" className="h-3.5 w-3.5 text-primary" />
              <span>Dikembangkan oleh</span>{" "}
              <a
                href={DEVELOPER_PORTFOLIO}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-foreground underline decoration-primary/50 underline-offset-4 transition-colors hover:text-primary hover:decoration-primary"
              >
                {DEVELOPER_NAME}
              </a>
            </p>
            <span aria-hidden="true" className="hidden h-3.5 w-px bg-border sm:block" />
            <p className="font-mono text-xs text-muted-foreground/70">v{APP_VERSION}</p>
          </div>
        </div>
      </div>
    </footer>
  );
}
