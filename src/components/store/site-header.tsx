"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { RouteLink } from "@/components/shared/route-link";
import { BarcodeScannerDialog } from "@/components/store/barcode/barcode-scanner";
import { WishlistDrawer } from "@/components/store/wishlist/wishlist-drawer";
import { useCartUI } from "@/components/store/cart/cart-ui-context";
import { useCartStore } from "@/lib/cart/store";
import { useCatalog } from "@/lib/queries";
import { useWishlistStore } from "@/lib/wishlist/store";
import { useAppRoute, type Route } from "@/lib/router";
import { Button } from "@/components/ui/button";
import { BrandMark } from "@/components/shared/brand-mark";
import { cn } from "@/lib/utils";
import { ChevronRight, CircleUserRound, Gamepad2, Heart, LifeBuoy, Menu, PackageSearch, Quote, ScanBarcode, Search, ShoppingCart, X } from "lucide-react";

/**
 * demo-v2.6 navbar — referensi V2: hexagon logo + wordmark kiri, tautan teks
 * (Game · Lacak Pesanan · Testimoni · Laporan · Bantuan), kolom cari game,
 * deretan ikon utilitas di kanan (pindai, wishlist, keranjang, akun).
 * Mobile: drawer kanan + bottom tab bar (lihat mobile-tab-bar.tsx).
 */
const NAV_LINKS = [
  { href: "/games", label: "Game", Icon: Gamepad2 },
  { href: "/track", label: "Lacak Pesanan", Icon: PackageSearch },
  { href: "/testimoni", label: "Testimoni", Icon: Quote },
  { href: "/reports", label: "Laporan", Icon: LifeBuoy },
  { href: "/help", label: "Bantuan", Icon: PackageSearch },
] as const;

/** Section aktif untuk indikator nav — halaman detail game tetap menyorot "Game". */
function activeNavHref(view: Route["view"]): (typeof NAV_LINKS)[number]["href"] | null {
  switch (view) {
    case "games":
    case "game":
      return "/games";
    case "track":
      return "/track";
    case "testimoni":
      return "/testimoni";
    case "reports":
      return "/reports";
    case "help":
      return "/help";
    default:
      return null;
  }
}

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const reducedMotion = useReducedMotion();
  const [route, navigate] = useAppRoute();
  const activeHref = activeNavHref(route.view);
  const { data } = useCatalog();
  const storeName = data?.store.name ?? "Nexa Store";
  const { setOpen: setCartOpen } = useCartUI();
  const cartCount = useCartStore((s) => s.items.length);
  const wishlistCount = useWishlistStore((s) => s.entries.length);
  const setWishlistOpen = useWishlistStore((s) => s.setOpen);
  const drawerRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  // Cart count comes from localStorage — only render after mount so server
  // and client HTML match. Also gates the drawer portal.
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );

  // While the drawer is open: ESC closes, body scroll is locked, the dialog
  // receives focus; on close, focus returns to the hamburger.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onBreakpoint = (e: MediaQueryListEvent) => {
      if (e.matches) setOpen(false);
    };
    const mq = window.matchMedia("(min-width: 1024px)");
    document.addEventListener("keydown", onKeyDown);
    mq.addEventListener("change", onBreakpoint);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    drawerRef.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      mq.removeEventListener("change", onBreakpoint);
      document.body.style.overflow = prevOverflow;
      const focused = document.activeElement;
      if (focused === drawerRef.current || drawerRef.current?.contains(focused)) {
        menuButtonRef.current?.focus();
      }
    };
  }, [open]);

  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/85 backdrop-blur-md supports-[backdrop-filter]:bg-background/70">
      <div className="relative mx-auto flex h-16 w-full max-w-[1400px] items-center gap-3 px-4 sm:px-6 lg:h-[72px]">
        <RouteLink
          href="/"
          className="group flex min-w-0 items-center gap-2.5 rounded-md focus-visible:outline-2 focus-visible:outline-offset-4"
          aria-label={`${storeName}, kembali ke beranda`}
        >
          <BrandMark
            size={32}
            className="transition-transform duration-200 group-hover:-translate-y-0.5"
          />
          <span className="truncate text-lg font-bold tracking-tight">
            {storeName}
          </span>
        </RouteLink>

        {/* Tautan — in-flow setelah logo ala referensi V2, aktif = amber. */}
        <nav aria-label="Navigasi utama" className="ml-6 hidden lg:block">
          <ul className="flex items-center gap-7">
            {NAV_LINKS.map(({ href, label }) => {
              const active = activeHref === href;
              return (
                <li key={href}>
                  <RouteLink
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "relative rounded-md py-1.5 text-[13px] font-semibold transition-colors duration-200",
                      "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring",
                      active
                        ? "text-primary"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {label}
                    {active ? (
                      <motion.span
                        layoutId="nav-underline"
                        aria-hidden="true"
                        transition={{ type: "spring", stiffness: 480, damping: 38 }}
                        className="absolute -bottom-0.5 left-0 right-0 h-0.5 rounded-full bg-primary"
                      />
                    ) : null}
                  </RouteLink>
                </li>
              );
            })}
          </ul>
        </nav>

        <nav aria-label="Utilitas" className="ml-auto flex items-center gap-1">
          {/* Cari game — kolom pencarian navbar ala referensi V2 (desktop). */}
          <form
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              const q = searchTerm.trim();
              navigate(q ? `/games?q=${encodeURIComponent(q)}` : "/games");
              setSearchTerm("");
            }}
            className="relative mr-2 hidden w-52 xl:block"
          >
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
            />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari game…"
              aria-label="Cari game di katalog"
              className="h-9 w-full rounded-lg border border-border bg-card pl-9 pr-3 text-xs text-foreground placeholder:text-muted-foreground focus-visible:border-primary/50 focus-visible:outline-none"
            />
          </form>

          {/* Pindai barcode pesanan — selalu tampil, termasuk ponsel. */}
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setScanOpen(true)}
            aria-label="Pindai barcode pesanan"
            className="h-10 w-10 rounded-full text-muted-foreground hover:text-foreground"
          >
            <ScanBarcode aria-hidden="true" className="h-[19px] w-[19px]" />
          </Button>

          {/* Wishlist — favorit per perangkat, selalu terlihat. */}
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setWishlistOpen(true)}
            aria-label={
              mounted && wishlistCount > 0
                ? `Buka wishlist, ${wishlistCount} item`
                : "Buka wishlist"
            }
            className="relative h-10 w-10 rounded-full text-muted-foreground hover:text-foreground"
          >
            <Heart aria-hidden="true" className="h-[19px] w-[19px]" />
            <AnimatePresence>
              {mounted && wishlistCount > 0 ? (
                <motion.span
                  key={wishlistCount}
                  initial={reducedMotion ? { opacity: 0 } : { scale: 0.4, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={reducedMotion ? { opacity: 0 } : { scale: 0.4, opacity: 0 }}
                  transition={{ type: "spring", stiffness: 500, damping: 26 }}
                  aria-hidden="true"
                  className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 font-mono text-[10px] font-bold leading-none text-primary-foreground"
                >
                  {wishlistCount > 9 ? "9+" : wishlistCount}
                </motion.span>
              ) : null}
            </AnimatePresence>
          </Button>

          {/* Cart — selalu terlihat. data-cart-button ditarget animasi fly-to-cart. */}
          <Button
            variant="ghost"
            size="icon"
            data-cart-button
            onClick={() => setCartOpen(true)}
            aria-label={mounted && cartCount > 0 ? `Buka keranjang, ${cartCount} item` : "Buka keranjang"}
            className="relative h-10 w-10 rounded-full text-muted-foreground hover:text-foreground"
          >
            <ShoppingCart aria-hidden="true" className="h-[19px] w-[19px]" />
            <AnimatePresence>
              {mounted && cartCount > 0 ? (
                <motion.span
                  key={cartCount}
                  initial={reducedMotion ? { opacity: 0 } : { scale: 0.4, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={reducedMotion ? { opacity: 0 } : { scale: 0.4, opacity: 0 }}
                  transition={{ type: "spring", stiffness: 500, damping: 26 }}
                  aria-hidden="true"
                  className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 font-mono text-[10px] font-bold leading-none text-primary-foreground"
                >
                  {cartCount > 9 ? "9+" : cartCount}
                </motion.span>
              ) : null}
            </AnimatePresence>
          </Button>

          {/* Akun — masuk dashboard (admin/developer). */}
          <Button
            variant="ghost"
            size="icon"
            className="hidden h-10 w-10 rounded-full text-muted-foreground hover:text-foreground lg:inline-flex"
            aria-label="Masuk akun"
            asChild
          >
            <RouteLink href="/login">
              <CircleUserRound aria-hidden="true" className="h-[21px] w-[21px]" />
            </RouteLink>
          </Button>

          <Button
            ref={menuButtonRef}
            variant="ghost"
            size="icon"
            className="h-10 w-10 rounded-full text-muted-foreground hover:text-foreground lg:hidden"
            aria-label={open ? "Tutup menu navigasi" : "Buka menu navigasi"}
            aria-expanded={open}
            aria-controls="mobile-navigasi"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? (
              <X aria-hidden="true" className="h-5 w-5" />
            ) : (
              <Menu aria-hidden="true" className="h-5 w-5" />
            )}
          </Button>
        </nav>
      </div>

      {/* Mobile drawer — panel kanan, portaled ke <body> supaya di atas widget chat. */}
      {mounted
        ? createPortal(
            <AnimatePresence>
              {open ? (
                <motion.div
                  key="nav-drawer-root"
                  initial={reducedMotion ? { opacity: 1 } : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: reducedMotion ? 0 : 0.2, ease: "easeOut" }}
                  onClick={() => setOpen(false)}
                  aria-hidden="true"
                  className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm lg:hidden"
                >
                  <motion.aside
                    ref={drawerRef}
                    id="mobile-navigasi"
                    role="dialog"
                    aria-modal="true"
                    aria-label="Menu navigasi"
                    tabIndex={-1}
                    onClick={(e) => e.stopPropagation()}
                    initial={reducedMotion ? { opacity: 0 } : { x: "100%" }}
                    animate={reducedMotion ? { opacity: 1 } : { x: 0 }}
                    exit={reducedMotion ? { opacity: 0 } : { x: "100%" }}
                    transition={
                      reducedMotion
                        ? { duration: 0 }
                        : { duration: 0.32, ease: [0.32, 0.72, 0, 1] }
                    }
                    className="absolute inset-y-0 right-0 flex h-full w-[78%] max-w-xs flex-col border-l border-border bg-card shadow-2xl outline-none"
                  >
                    <div className="flex h-16 shrink-0 items-center gap-3 border-b border-border px-5">
                      <RouteLink
                        href="/"
                        onClick={() => setOpen(false)}
                        className="group flex min-w-0 items-center gap-2.5 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2"
                        aria-label={`${storeName}, kembali ke beranda`}
                      >
                        <BrandMark
                          size={26}
                          className="transition-transform duration-200 group-hover:-translate-y-0.5"
                        />
                        <span className="truncate text-sm font-bold tracking-tight">
                          {storeName}
                        </span>
                      </RouteLink>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setOpen(false)}
                        aria-label="Tutup menu navigasi"
                        className="ml-auto h-9 w-9 shrink-0 rounded-full"
                      >
                        <X aria-hidden="true" className="h-4 w-4" />
                      </Button>
                    </div>

                    <form
                      role="search"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const q = searchTerm.trim();
                        navigate(q ? `/games?q=${encodeURIComponent(q)}` : "/games");
                        setSearchTerm("");
                        setOpen(false);
                      }}
                      className="px-4 pb-3 pt-4"
                    >
                      <div className="relative">
                        <Search
                          aria-hidden="true"
                          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                        />
                        <input
                          type="search"
                          value={searchTerm}
                          onChange={(e) => setSearchTerm(e.target.value)}
                          placeholder="Cari game..."
                          aria-label="Cari game di katalog"
                          className="h-10 w-full rounded-lg border border-border bg-background pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-primary/50 focus-visible:outline-none"
                        />
                      </div>
                    </form>

                    <nav aria-label="Navigasi utama" className="flex-1 overflow-y-auto overscroll-contain px-3 py-4 scroll-slim">
                      <ul className="flex flex-col gap-1">
                        {NAV_LINKS.map(({ href, label, Icon }, i) => {
                          const active = activeHref === href;
                          return (
                            <motion.li
                              key={href}
                              initial={reducedMotion ? false : { opacity: 0, x: 16 }}
                              animate={{ opacity: 1, x: 0 }}
                              transition={
                                reducedMotion
                                  ? { duration: 0 }
                                  : { duration: 0.28, ease: "easeOut", delay: 0.06 + i * 0.03 }
                              }
                            >
                              <RouteLink
                                href={href}
                                onClick={() => setOpen(false)}
                                aria-current={active ? "page" : undefined}
                                className={cn(
                                  "group flex items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-semibold transition-colors",
                                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                                  active
                                    ? "bg-primary/12 text-primary"
                                    : "text-foreground/85 hover:bg-accent hover:text-foreground"
                                )}
                              >
                                <span
                                  className={cn(
                                    "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors",
                                    active
                                      ? "bg-primary/15 text-primary"
                                      : "bg-muted text-muted-foreground group-hover:bg-primary/10 group-hover:text-primary"
                                  )}
                                >
                                  <Icon aria-hidden="true" className="h-4 w-4" />
                                </span>
                                <span className="flex-1 truncate">{label}</span>
                                <ChevronRight
                                  aria-hidden="true"
                                  className={cn(
                                    "h-4 w-4 shrink-0 transition-all duration-200",
                                    active
                                      ? "text-primary/70"
                                      : "text-muted-foreground/50 group-hover:translate-x-0.5 group-hover:text-foreground/70"
                                  )}
                                />
                              </RouteLink>
                            </motion.li>
                          );
                        })}
                      </ul>

                      <div className="mt-3 border-t border-border/70 pt-3">
                        <p className="px-3.5 pb-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground/70">
                          Alat
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setOpen(false);
                            setScanOpen(true);
                          }}
                          className="group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left text-sm font-semibold text-foreground/85 transition-colors hover:bg-accent hover:text-foreground"
                        >
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground transition-colors group-hover:bg-primary/10 group-hover:text-primary">
                            <ScanBarcode aria-hidden="true" className="h-4 w-4" />
                          </span>
                          <span className="flex-1 truncate">Pindai Barcode</span>
                          <ChevronRight
                            aria-hidden="true"
                            className="h-4 w-4 shrink-0 text-muted-foreground/50 transition-all duration-200 group-hover:translate-x-0.5 group-hover:text-foreground/70"
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOpen(false);
                            setWishlistOpen(true);
                          }}
                          className="group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left text-sm font-semibold text-foreground/85 transition-colors hover:bg-accent hover:text-foreground"
                        >
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground transition-colors group-hover:bg-primary/10 group-hover:text-primary">
                            <Heart aria-hidden="true" className="h-4 w-4" />
                          </span>
                          <span className="flex-1 truncate">Wishlist</span>
                          {mounted && wishlistCount > 0 ? (
                            <span className="shrink-0 rounded-full bg-primary/15 px-2 py-0.5 font-mono text-[10px] font-bold text-primary">
                              {wishlistCount}
                            </span>
                          ) : (
                            <ChevronRight
                              aria-hidden="true"
                              className="h-4 w-4 shrink-0 text-muted-foreground/50 transition-all duration-200 group-hover:translate-x-0.5 group-hover:text-foreground/70"
                            />
                          )}
                        </button>
                        <RouteLink
                          href="/login"
                          onClick={() => setOpen(false)}
                          className="group flex items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-semibold text-foreground/85 transition-colors hover:bg-accent hover:text-foreground"
                        >
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground transition-colors group-hover:bg-primary/10 group-hover:text-primary">
                            <CircleUserRound aria-hidden="true" className="h-4 w-4" />
                          </span>
                          <span className="flex-1 truncate">Masuk Admin</span>
                          <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground/50" />
                        </RouteLink>
                      </div>
                    </nav>
                  </motion.aside>
                </motion.div>
              ) : null}
            </AnimatePresence>,
            document.body
          )
        : null}

      {/* Pemindai barcode pesanan — dialog bersama. */}
      <BarcodeScannerDialog open={scanOpen} onOpenChange={setScanOpen} />
      <WishlistDrawer />
    </header>
  );
}
