"use client";

import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RouteLink } from "@/components/shared/route-link";
import { BrandMark } from "@/components/shared/brand-mark";
import { BlockedAdminDialog } from "@/components/shared/blocked-admin-dialog";
import { api, ApiError } from "@/lib/api-client";
import { useCatalog } from "@/lib/queries";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Role } from "@/lib/catalog/types";
import { ArrowLeft, Eye, EyeOff, Loader2, LockKeyhole, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

/**
 * Management login (hidden route: /login is deliberately unlinked, D7).
 * Standalone page: no storefront header or footer.
 *
 * demo-v2: dark navy centered card — hexagon BrandMark on top, store name,
 * amber CTA. The site is dark-only, so the theme toggle is gone.
 */

export function LoginView({ onAuthenticated }: { onAuthenticated: (role: Role) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<{ reason: string | null } | null>(null);
  const qc = useQueryClient();
  const reducedMotion = useReducedMotion();
  const { data: catalog } = useCatalog();
  const storeName = catalog?.store.name ?? "Nexa Store";

  const login = useMutation({
    mutationFn: () => api.post<{ role: Role; email: string }>("/api/auth/login", { email, password }),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["session"] });
      toast.success("Berhasil masuk", {
        description: "Dashboard siap digunakan.",
      });
      onAuthenticated(data.role);
    },
    onError: (e) => {
      if (e instanceof ApiError && e.code === "admin-blocked") {
        // Blocked Admins get the full-screen blocking modal, not an inline
        // error line — the Developer's reason is shown inside it (D8).
        const reason = typeof e.extra?.reason === "string" ? (e.extra.reason as string) : null;
        setBlocked({ reason });
        setError(null);
        return;
      }
      if (e instanceof ApiError) {
        setError(e.message);
      } else {
        setError("Tidak dapat masuk saat ini. Coba lagi.");
      }
    },
  });

  return (
    <main
      id="main"
      className="bg-atmosphere relative flex min-h-dvh items-center justify-center overflow-y-auto px-4 py-10"
    >
      {/* Blocked-Admin modal (skull + block, with the Developer's reason). */}
      <BlockedAdminDialog
        open={blocked !== null}
        onOpenChange={(open) => {
          if (!open) setBlocked(null);
        }}
        reason={blocked?.reason ?? null}
      />

      {/* Dekorasi — bintang emas ala mockup. */}
      <span aria-hidden="true" className="sparkle sparkle-anim pointer-events-none absolute left-[12%] top-[18%]" />
      <span aria-hidden="true" className="sparkle sparkle-sm sparkle-anim-slow pointer-events-none absolute bottom-[16%] right-[14%]" />

      <motion.div
        initial={reducedMotion ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: "easeOut" }}
        className="relative w-full max-w-sm"
      >
        {/* Kartu login — navy gelap membulat ala mockup. */}
        <div className="surface-card rounded-2xl border border-border p-6 shadow-pop sm:p-8">
          <div className="flex flex-col items-center text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10 shadow-card">
              <BrandMark size={34} />
            </span>
            <p className="mt-3 text-[15px] font-bold tracking-tight">{storeName}</p>
            <h1 className="mt-4 text-xl font-extrabold tracking-tight">Masuk ke dashboard</h1>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Halaman khusus pengelola {storeName}.
            </p>
          </div>

          <form
            className="mt-7 space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              setError(null);
              login.mutate();
            }}
            noValidate
          >
            <div className="space-y-1.5">
              <Label htmlFor="login-email">Email</Label>
              <Input
                id="login-email"
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                placeholder="nama@store.id"
                className="h-11 rounded-xl bg-card"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "login-error" : undefined}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="login-password">Password</Label>
              <div className="relative">
                <Input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  placeholder="Password akun dashboard"
                  className="h-11 rounded-xl bg-card pr-11"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? "login-error" : undefined}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Sembunyikan password" : "Lihat password"}
                  aria-pressed={showPassword}
                  className="absolute right-3 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  {showPassword ? (
                    <EyeOff aria-hidden="true" className="h-4 w-4" />
                  ) : (
                    <Eye aria-hidden="true" className="h-4 w-4" />
                  )}
                </button>
              </div>
              <p aria-hidden="true" className="text-[11px] text-muted-foreground/60">
                Cek kembali password sebelum masuk — mata di kanan kolom membantu lihat typo.
              </p>
            </div>

            {error ? (
              <motion.p
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                role="alert"
                id="login-error"
                className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-sm text-destructive"
              >
                {error}
              </motion.p>
            ) : null}

            <Button
              type="submit"
              size="lg"
              className="w-full gap-2 rounded-xl font-bold text-primary-foreground shadow-[0_8px_28px_-8px_rgba(245,179,1,0.55)] hover:shadow-[0_10px_36px_-8px_rgba(245,179,1,0.7)]"
              disabled={login.isPending}
            >
              {login.isPending ? (
                <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
              ) : (
                <LockKeyhole aria-hidden="true" className="h-4 w-4" />
              )}
              Masuk
            </Button>
          </form>

          <div className="mt-6 flex items-center justify-center gap-2 border-t border-border/70 pt-4">
            <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-primary" />
            <p className="text-xs text-muted-foreground">
              Sesi terlindungi cookie bertanda tangan server.
            </p>
          </div>
        </div>

        <RouteLink
          href="/"
          className="mt-6 flex items-center justify-center gap-1.5 text-sm text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
        >
          <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
          Kembali ke store
        </RouteLink>
      </motion.div>
    </main>
  );
}
