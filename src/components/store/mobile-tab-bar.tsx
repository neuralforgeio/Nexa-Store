"use client";

import { RouteLink } from "@/components/shared/route-link";
import { useAppRoute, type Route } from "@/lib/router";
import { cn } from "@/lib/utils";
import { Gamepad2, Home, LifeBuoy, PackageSearch } from "lucide-react";

/**
 * demo-v2 bottom tab bar (mobile only) — mockup: 4 tab dengan indikator amber
 * pada tab aktif. Hanya tampil di tampilan publik; dashboard punya nav sendiri.
 * Pesanan → lacak pesanan; Akun → bantuan (toko WhatsApp-centric: akun admin
 * via /login, pelanggan via chat).
 */
const TABS = [
  { href: "/", label: "Home", Icon: Home, match: (v: Route["view"]) => v === "home" },
  { href: "/games", label: "Shop", Icon: Gamepad2, match: (v: Route["view"]) => v === "games" || v === "game" },
  { href: "/track", label: "Pesanan", Icon: PackageSearch, match: (v: Route["view"]) => v === "track" },
  { href: "/help", label: "Bantuan", Icon: LifeBuoy, match: (v: Route["view"]) => v === "help" },
] as const;

export function MobileTabBar() {
  const [route] = useAppRoute();

  return (
    <nav
      aria-label="Navigasi bawah"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border/80 bg-[#0d1119]/95 backdrop-blur-md md:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <ul className="grid grid-cols-4">
        {TABS.map(({ href, label, Icon, match }) => {
          const active = match(route.view);
          return (
            <li key={href}>
              <RouteLink
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex min-h-[56px] flex-col items-center justify-center gap-1 pb-1.5 pt-2 text-[10px] font-semibold transition-colors",
                  "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                  active ? "text-primary" : "text-muted-foreground hover:text-foreground"
                )}
              >
                {active ? (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 h-0.5 w-8 rounded-full bg-primary"
                  />
                ) : null}
                <Icon aria-hidden="true" className={cn("h-[19px] w-[19px]", active && "drop-shadow-[0_0_8px_rgba(245,179,1,0.5)]")} />
                <span>{label}</span>
              </RouteLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
