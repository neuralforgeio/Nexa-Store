"use client";

import { useEffect, useMemo, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useAppRoute, type AdminSection, type DeveloperSection } from "@/lib/router";
import { BrandMark } from "@/components/shared/brand-mark";
import { useSession, useCatalog } from "@/lib/queries";
import { SiteHeader } from "./site-header";
import { SiteFooter } from "./site-footer";
import { HomeView } from "./home-view";
import { GamesView } from "./games-view";
import { GameDetailView } from "./game-detail-view";
import { HelpView } from "./help-view";
import { TrackView } from "./track-view";
import { ReportsView } from "./reports-view";
import { TestimonialsView } from "./testimonials-view";
import { LoginView } from "./login-view";
import { LoadingState, ErrorState } from "@/components/shared/state-views";
import { RouteLink } from "@/components/shared/route-link";
import { BlockedAdminDialog } from "@/components/shared/blocked-admin-dialog";
import { CartProvider } from "@/components/store/cart/cart-ui-context";
import { SiteFeaturesBar } from "@/components/store/site-features-bar";
import { MobileTabBar } from "@/components/store/mobile-tab-bar";
import { ChatWidget } from "@/components/store/chat/chat-widget";
import { installAnalyticsFlush, track } from "@/lib/analytics/tracker";
import { ManagementShell } from "@/components/admin/management-shell";
import { AdminDashboard } from "@/components/admin/admin-dashboard";
import { AdminGames } from "@/components/admin/admin-games";
import { AdminCategories } from "@/components/admin/admin-categories";
import { AdminProducts } from "@/components/admin/admin-products";
import { AdminOrders } from "@/components/admin/admin-orders";
import { AdminSettings } from "@/components/admin/admin-settings";
import { AdminCheckout } from "@/components/admin/admin-checkout";
// v1.25.0: panel Notifikasi — perangkat push admin/developer + blast promo.
import { AdminPush } from "@/components/admin/admin-push";
// demo-v2.2: panel Polling — buat poll, hasil live, riwayat.
import { AdminPolling } from "@/components/admin/admin-polling";
import { DevDashboard } from "@/components/developer/dev-dashboard";
import { DevAccess } from "@/components/developer/dev-access";
import { DevControl } from "@/components/developer/dev-control";
import { DevGit } from "@/components/developer/dev-git";
import { DevData } from "@/components/developer/dev-data";
import { DevDiagnostics } from "@/components/developer/dev-diagnostics";
import { DevDeployment } from "@/components/developer/dev-deployment";
import { DevChat } from "@/components/developer/dev-chat";
import { DevPromo } from "@/components/developer/dev-promo";
// v1.26.0: panel Voucher — kode diskon pembeli (kuota + min. belanja).
import { DevVoucher } from "@/components/developer/dev-voucher";
import { DevBanner } from "@/components/developer/dev-banner";
import { DevTestimonials } from "@/components/developer/dev-testimonials";
import { DevReports } from "@/components/developer/dev-reports";
import { DevAnalytics } from "@/components/developer/dev-analytics";
import { DevSchedule } from "@/components/developer/dev-schedule";
import { DevAi } from "@/components/developer/dev-ai";
import { Button } from "@/components/ui/button";
import { SectionBoundary } from "@/components/shared/section-boundary";

export function NexaApp() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: 1, refetchOnWindowFocus: false },
        },
      })
  );

  return (
    <QueryClientProvider client={queryClient}>
      <AppFrame />
    </QueryClientProvider>
  );
}

function AppFrame() {
  const [route, navigate] = useAppRoute();
  const reducedMotion = useReducedMotion();
  const isManagement = route.view === "admin" || route.view === "developer";
  // Poll the session inside the dashboard so a mid-session Admin block (D8)
  // surfaces as the blocking modal instead of a silent logout.
  const session = useSession(isManagement ? 20_000 : false);
  const [blockedDismissed, setBlockedDismissed] = useState(false);
  const [stickyBlock, setStickyBlock] = useState<{ reason: string | null } | null>(null);

  // The session endpoint clears the revoked cookie in the same response that
  // reports the block — the next poll then arrives WITHOUT the block info.
  // Hold the last-seen block so the modal stays until dismissed (rAF keeps
  // this off the effect body, per the React hooks lint rule).
  useEffect(() => {
    const info = session.data?.blocked;
    if (!info) return;
    const raf = requestAnimationFrame(() => setStickyBlock(info));
    return () => cancelAnimationFrame(raf);
  }, [session.data?.blocked]);

  const blocked = !blockedDismissed ? (stickyBlock ?? session.data?.blocked ?? null) : null;

  const isPublic =
    route.view === "home" ||
    route.view === "games" ||
    route.view === "game" ||
    route.view === "help" ||
    route.view === "track" ||
    route.view === "reports" ||
    route.view === "testimoni";

  // Scroll to top on view change.
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [route.view, route.view === "game" ? route.slug : null]);

  // Guard management routes once the session is resolved.
  useEffect(() => {
    if (session.isPending || route.view === "login" || !isManagement) return;
    if (!session.data?.authenticated) {
      // Blocked Admins stay put — the blocking modal takes over the screen.
      if (stickyBlock || session.data?.blocked) return;
      navigate("/login");
    }
  }, [session.isPending, session.data, stickyBlock, route.view, isManagement, navigate]);

  // Redirect authenticated users away from the login view (effect, not render).
  useEffect(() => {
    if (route.view === "login" && session.data?.authenticated) {
      navigate(session.data.role === "DEVELOPER" ? "/dev" : "/admin", { replace: true });
    }
  }, [route.view, session.data, navigate]);

  // Site-gate watcher: the server gates hard navigations (see app/page.tsx);
  // this keeps soft, client-side navigations honest too — if the current
  // route becomes locked down or under maintenance, swap to the gate screen.
  const pathKey = route.view === "game" ? `game:${route.slug}` : route.view;

  // First-party analytics (v1.3.0): one view event per public navigation + a
  // visibility flush so the final seconds before a navigation still count.
  useEffect(() => {
    if (!isPublic) return;
    track("view");
  }, [pathKey, isPublic]);
  useEffect(() => installAnalyticsFlush(), []);
  useEffect(() => {
    if (isManagement || route.view === "login" || route.view === "not-found") return;
    let cancelled = false;
    const check = async () => {
      try {
        const res = await fetch(
          `/api/store-status?path=${encodeURIComponent(window.location.pathname)}`
        );
        const json = (await res.json()) as {
          ok: boolean;
          data?: {
            lockdown: { applies: boolean };
            maintenance: { applies: boolean };
          };
        };
        if (cancelled || !json.ok || !json.data) return;
        if (json.data.lockdown.applies) {
          window.location.replace("/lockdown");
        } else if (json.data.maintenance.applies) {
          window.location.replace("/maintenance");
        }
      } catch {
        // Network hiccup — the next interval re-checks.
      }
    };
    check();
    const timer = window.setInterval(check, 20_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [pathKey, isManagement, route.view]);

  const viewTransition = reducedMotion
    ? { initial: { opacity: 1 }, animate: { opacity: 1 }, exit: { opacity: 1 } }
    : {
        initial: { opacity: 0, y: 6 },
        animate: { opacity: 1, y: 0 },
        exit: { opacity: 0, y: -4 },
      };

  const viewKey =
    route.view === "game"
      ? `game:${route.slug}`
      : route.view === "admin"
        ? `admin:${route.section}`
        : route.view === "developer"
          ? `dev:${route.section}`
          : route.view;

  const content = useMemo(() => {
    if (session.isPending && isManagement) {
      return <LoadingState label="Memeriksa sesi…" className="min-h-[60vh]" />;
    }

    if (route.view === "login") {
      return (
        <LoginView
          onAuthenticated={(role) => navigate(role === "DEVELOPER" ? "/dev" : "/admin")}
        />
      );
    }

    if (route.view === "home") return <HomeView />;
    if (route.view === "games") return <GamesView />;
    if (route.view === "game") return <GameDetailView slug={route.slug} />;
    if (route.view === "help") return <HelpView />;
    if (route.view === "track") return <TrackView />;
    if (route.view === "reports") return <ReportsView />;
    if (route.view === "testimoni") return <TestimonialsView />;

    if (route.view === "not-found") {
      return <NotFoundView />;
    }

    const role = session.data?.role;
    if (isManagement && (!role || (role !== "ADMIN" && role !== "DEVELOPER"))) {
      return (
        <ErrorState
          title="Masuk diperlukan"
          description="Area ini hanya untuk Admin dan Developer."
          className="min-h-[60vh]"
          action={
            <Button size="sm" onClick={() => navigate("/login")}>
              Ke halaman masuk
            </Button>
          }
        />
      );
    }

    if (route.view === "admin" && (role === "ADMIN" || role === "DEVELOPER")) {
      return (
        <ManagementShell role={role} active={{ group: "admin", key: route.section }} onNavigate={navigate}>
          <AdminSectionView section={route.section} role={role} onNavigate={navigate} />
        </ManagementShell>
      );
    }

    if (route.view === "developer") {
      if (role !== "DEVELOPER") {
        // Stealth: staff surfaces beyond an Admin's own panel look exactly
        // like any other unknown address — no hint that another mode exists
        // (source-of-truth: the server still enforces every capability).
        return <NotFoundView />;
      }
      return (
        <ManagementShell role={role} active={{ group: "developer", key: route.section }} onNavigate={navigate}>
          <DeveloperSectionView section={route.section} onNavigate={navigate} />
        </ManagementShell>
      );
    }

    return null;
  }, [route, session.data, session.isPending, navigate, isManagement]);

  // Revoked Admin: a dark stage with the blocking modal dead center. Placed
  // after all hooks so the hook order stays stable across renders.
  if (blocked) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-[oklch(0.165_0.015_25)] px-4">
        <BrandMark size={40} className="mb-8" />
        <BlockedAdminDialog
          open
          onOpenChange={(open) => {
            if (open) return;
            setBlockedDismissed(true);
            navigate("/login", { replace: true });
          }}
          reason={blocked.reason}
        />
      </div>
    );
  }

  // Login and dashboards are standalone: no storefront header/footer.
  if (route.view === "login" || isManagement) {
    return (
      <div className="flex min-h-dvh flex-col">
        <AnimatePresence mode="wait">
          <motion.div key={viewKey} {...viewTransition} transition={{ duration: 0.16, ease: "easeOut" }} className="contents">
            {content}
          </motion.div>
        </AnimatePresence>
      </div>
    );
  }

  return (
    <CartProvider>
      <div className="flex min-h-dvh flex-col">
        {/* v1.8.0: circuit breaker UI — bug di satu bagian tidak menjatuhkan
            halaman lain (header / konten / footer / widget terisolasi). */}
        <SectionBoundary name="store:header">
          <SiteHeader />
        </SectionBoundary>
        <SectionBoundary name="store:features-bar">
          <SiteFeaturesBar />
        </SectionBoundary>
        <AnimatePresence mode="wait">
          <motion.div key={viewKey} {...viewTransition} transition={{ duration: 0.16, ease: "easeOut" }} className="contents">
            <SectionBoundary name={`view:${viewKey}`}>{content}</SectionBoundary>
          </motion.div>
        </AnimatePresence>
        <SectionBoundary name="store:footer">
          <SiteFooter />
        </SectionBoundary>
      </div>
      {/* demo-v2: bottom tab bar mobile — hanya tampilan publik. */}
      <SectionBoundary name="store:mobile-tabs">
        <MobileTabBar />
      </SectionBoundary>
      <SectionBoundary name="store:chat-widget">
        <ChatWidget />
      </SectionBoundary>
    </CartProvider>
  );
}

function AdminSectionView({
  section,
  role,
  onNavigate,
}: {
  section: AdminSection;
  role: "ADMIN" | "DEVELOPER";
  onNavigate: (path: string) => void;
}) {
  // Setiap konsol diisolasi SectionBoundary — panel & sidebar tetap hidup
  // walau satu konsul error (v1.8.0).
  switch (section) {
    case "dashboard":
      return (
        <SectionBoundary name="admin:dashboard">
          <AdminDashboard role={role} onNavigate={onNavigate} />
        </SectionBoundary>
      );
    case "games":
      return (
        <SectionBoundary name="admin:games">
          <AdminGames role={role} />
        </SectionBoundary>
      );
    case "categories":
      return (
        <SectionBoundary name="admin:categories">
          <AdminCategories />
        </SectionBoundary>
      );
    case "products":
      return (
        <SectionBoundary name="admin:products">
          <AdminProducts />
        </SectionBoundary>
      );
    // Pesanan (v1.15.0) — status pesanan pelanggan + keterangan; izin
    // dikontrol server-side lewat capability orders.manage.
    case "orders":
      return (
        <SectionBoundary name="admin:orders">
          <AdminOrders />
        </SectionBoundary>
      );
    // Notifikasi (v1.25.0) — perangkat pemilik menerima Web Push saat ada
    // pesanan/obrolan baru; plus blast promo ke langganan pengunjung.
    case "push":
      return (
        <SectionBoundary name="admin:push">
          <AdminPush />
        </SectionBoundary>
      );
    // Polling (demo-v2.2) — toast polling storefront + riwayat hasil;
    // izin dikontrol capability polls.manage (Admin + Developer).
    case "polling":
      return (
        <SectionBoundary name="admin:polling">
          <AdminPolling />
        </SectionBoundary>
      );
    case "settings":
      return (
        <SectionBoundary name="admin:settings">
          <AdminSettings />
        </SectionBoundary>
      );
    case "checkout":
      return (
        <SectionBoundary name="admin:checkout">
          <AdminCheckout />
        </SectionBoundary>
      );
    // Promo & banner kini bagian panel Admin — konsol yang sama dengan
    // Developer, izin dikontrol server-side lewat capability promos/banners.manage.
    case "promo":
      return (
        <SectionBoundary name="admin:promo">
          <DevPromo />
        </SectionBoundary>
      );
    // Voucher (v1.26.0) — kode diskon yang diketik pembeli saat checkout;
    // izin dikontrol capability vouchers.manage (Admin + Developer).
    case "voucher":
      return (
        <SectionBoundary name="admin:voucher">
          <DevVoucher />
        </SectionBoundary>
      );
    case "banner":
      return (
        <SectionBoundary name="admin:banner">
          <DevBanner />
        </SectionBoundary>
      );
    // Testimoni (v1.23.0) — bukti ulasan berfoto; izin dikontrol capability
    // testimonials.manage (Admin + Developer).
    case "testimoni":
      return (
        <SectionBoundary name="admin:testimoni">
          <DevTestimonials />
        </SectionBoundary>
      );
    // Obrolan (v1.5.0) — Admin juga boleh membalas pengunjung, bukan hanya
    // Developer; izin dikontrol capability chat.manage.
    case "chat":
      return (
        <SectionBoundary name="admin:chat">
          <DevChat />
        </SectionBoundary>
      );
    // Laporan pengguna (v1.6.0) — bug/saran/lainnya dari /reports.
    case "reports":
      return (
        <SectionBoundary name="admin:reports">
          <DevReports />
        </SectionBoundary>
      );
  }
}

function DeveloperSectionView({ section, onNavigate }: { section: DeveloperSection; onNavigate: (path: string) => void }) {
  switch (section) {
    case "dashboard":
      return (
        <SectionBoundary name="dev:dashboard">
          <DevDashboard role="DEVELOPER" onNavigate={onNavigate} />
        </SectionBoundary>
      );
    case "access":
      return (
        <SectionBoundary name="dev:access">
          <DevAccess />
        </SectionBoundary>
      );
    case "control":
      return (
        <SectionBoundary name="dev:control">
          <DevControl />
        </SectionBoundary>
      );
    case "promo":
      return (
        <SectionBoundary name="dev:promo">
          <DevPromo />
        </SectionBoundary>
      );
    case "voucher":
      return (
        <SectionBoundary name="dev:voucher">
          <DevVoucher />
        </SectionBoundary>
      );
    case "banner":
      return (
        <SectionBoundary name="dev:banner">
          <DevBanner />
        </SectionBoundary>
      );
    case "testimoni":
      return (
        <SectionBoundary name="dev:testimoni">
          <DevTestimonials />
        </SectionBoundary>
      );
    case "chat":
      return (
        <SectionBoundary name="dev:chat">
          <DevChat />
        </SectionBoundary>
      );
    case "analytics":
      return (
        <SectionBoundary name="dev:analytics">
          <DevAnalytics />
        </SectionBoundary>
      );
    case "schedule":
      return (
        <SectionBoundary name="dev:schedule">
          <DevSchedule />
        </SectionBoundary>
      );
    case "git":
      return (
        <SectionBoundary name="dev:git">
          <DevGit />
        </SectionBoundary>
      );
    case "data":
      return (
        <SectionBoundary name="dev:data">
          <DevData />
        </SectionBoundary>
      );
    case "diagnostics":
      return (
        <SectionBoundary name="dev:diagnostics">
          <DevDiagnostics />
        </SectionBoundary>
      );
    case "deployment":
      return (
        <SectionBoundary name="dev:deployment">
          <DevDeployment />
        </SectionBoundary>
      );
    case "ai":
      return (
        <SectionBoundary name="dev:ai">
          <DevAi />
        </SectionBoundary>
      );
    case "polling":
      return (
        <SectionBoundary name="dev:polling">
          <AdminPolling />
        </SectionBoundary>
      );
  }
}

function NotFoundView() {
  return (
    <main id="main" className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-center justify-center gap-4 px-4 py-24 text-center sm:px-6">
      <p className="font-display text-6xl font-bold tracking-tight text-primary/25">404</p>
      <h1 className="font-display text-xl font-semibold">Halaman tidak ditemukan</h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        Alamat yang kamu buka tidak ada atau sudah dipindahkan.
      </p>
      <Button asChild>
        <RouteLink href="/">Kembali ke beranda</RouteLink>
      </Button>
    </main>
  );
}
