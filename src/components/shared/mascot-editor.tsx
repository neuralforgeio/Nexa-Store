"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { useSettingsBundle, useSettingsMutation } from "@/lib/queries";
import { HeroMascotFigure, DEFAULT_MASCOT } from "@/components/store/hero-mascot";
import { compressImageToDataUri, ImageTooLargeError, UnsupportedImageError } from "@/lib/image-compress";
import type { HeroMascot } from "@/lib/catalog/types";
import { ApiError } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ImageUp,
  Loader2,
  Move,
  RotateCcw,
  Save,
  Sparkles,
} from "lucide-react";

/**
 * demo-v2 — Editor maskot hero homepage (admin & developer).
 *
 * Kiri: jendela crop 1:1 (sama dengan kotak render di homepage). Gambar
 * object-contain lalu digeser/zoom — persis transformasi HeroMascotFigure,
 * jadi apa yang terlihat di sini = apa yang tampil di homepage.
 * Kanan: pratinjau mini hero homepage (badge, judul, CTA, maskot pada
 * posisi heroX) supaya penempatan bisa disesuaikan sebelum disimpan.
 */

const ZOOM_MIN = 1;
const ZOOM_MAX = 4;
const PAN_LIMIT = 80;

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/** Pratinjau mini hero homepage — miniatur dari home-view (skala tetap). */
function HeroPreview({ mascot, storeName }: { mascot: HeroMascot; storeName: string }) {
  return (
    <div className="bg-hero-facets relative w-full overflow-hidden rounded-2xl border border-border/80">
      {mascot.enabled ? (
        <div
          aria-hidden="true"
          className="mascot-halo pointer-events-none absolute h-24 w-24 -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{ left: `${mascot.heroX}%`, top: "50%" }}
        />
      ) : null}
      <div className="relative flex items-center gap-3 px-4 py-4">
        <div className="min-w-0 flex-1">
          <span className="pill-amber inline-block rounded-full px-2 py-0.5 text-[8px] font-bold uppercase tracking-wide">
            Top Up Game Terpercaya
          </span>
          <p className="mt-1.5 truncate text-[13px] font-extrabold leading-tight">
            {storeName}: Power Up
          </p>
          <span className="mt-2 inline-block rounded-md bg-primary px-2.5 py-1 text-[8px] font-bold text-primary-foreground">
            Explore All Games
          </span>
        </div>
        {mascot.enabled ? (
          <div
            className="relative w-24 shrink-0"
            style={{ marginLeft: `calc(${mascot.heroX}% - 96px)` }}
          >
            <HeroMascotFigure mascot={mascot} eager />
          </div>
        ) : (
          <span className="sparkle sparkle-anim-slow" aria-hidden="true" />
        )}
      </div>
    </div>
  );
}

export function MascotEditorDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { data } = useSettingsBundle(open);
  const mutation = useSettingsMutation();
  const qc = useQueryClient();

  const saved: HeroMascot = data?.settings.heroMascot ?? DEFAULT_MASCOT;
  const [draft, setDraft] = useState<HeroMascot>(saved);
  const [dirty, setDirty] = useState(false);
  const [uploading, setUploading] = useState(false);
  const viewportRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ x: number; y: number; offX: number; offY: number } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Muat ulang draf saat dialog dibuka / data segar.
  useEffect(() => {
    if (open) {
      setDraft(saved);
      setDirty(false);
    }
     
  }, [open, data?.settings.heroMascot]);

  const set = (patch: Partial<HeroMascot>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setDirty(true);
  };

  // Drag-pan di jendela crop: delta px → persen ukuran viewport.
  const onPointerDown = (e: React.PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = { x: e.clientX, y: e.clientY, offX: draft.offX, offY: draft.offY };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    const box = viewportRef.current;
    if (!d || !box) return;
    const pct = 100 / box.clientWidth;
    set({
      offX: clamp(d.offX + (e.clientX - d.x) * pct, -PAN_LIMIT, PAN_LIMIT),
      offY: clamp(d.offY + (e.clientY - d.y) * pct, -PAN_LIMIT, PAN_LIMIT),
    });
  };
  const onPointerUp = () => {
    dragRef.current = null;
  };

  const nudge = (dx: number, dy: number) =>
    set({
      offX: clamp(draft.offX + dx, -PAN_LIMIT, PAN_LIMIT),
      offY: clamp(draft.offY + dy, -PAN_LIMIT, PAN_LIMIT),
    });

  const onUpload = useCallback(async (file: File) => {
    setUploading(true);
    try {
      const dataUri = await compressImageToDataUri(file, {
        maxSide: 960,
        quality: 0.82,
        maxChars: 560_000,
      });
      set({ image: dataUri });
      toast.success("Gambar maskot dimuat", {
        description: "Atur posisi & zoom, lalu simpan.",
      });
    } catch (e) {
      if (e instanceof ImageTooLargeError || e instanceof UnsupportedImageError) {
        toast.error("Gambar tidak bisa dipakai", { description: e.message });
      } else {
        toast.error("Gagal memuat gambar");
      }
    } finally {
      setUploading(false);
    }
     
  }, []);

  const submit = async () => {
    if (!data) return;
    try {
      await mutation.mutateAsync({
        baseRevision: data.revision,
        baseFileShas: data.fileShas,
        settings: { ...data.settings, heroMascot: draft },
        checkoutTemplate: data.checkoutTemplate,
      });
      setDirty(false);
      toast.success("Maskot hero tersimpan", {
        description: "Homepage kini memakai maskot terbaru.",
      });
      void qc.invalidateQueries({ queryKey: ["catalog"] });
      onOpenChange(false);
    } catch (e) {
      if (e instanceof ApiError && e.code === "repo.conflict") {
        toast.error("Konflik data terdeteksi", {
          description: "Pengaturan berubah sejak dibuka. Tutup lalu buka lagi editor.",
          duration: 10000,
        });
      } else if (e instanceof ApiError) {
        toast.error("Gagal menyimpan", { description: e.message });
      } else {
        toast.error("Gagal menyimpan", { description: "Maskot tidak berubah." });
      }
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] max-w-3xl overflow-y-auto rounded-2xl scroll-slim sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles aria-hidden="true" className="h-4 w-4 text-primary" />
            Maskot Hero Homepage
          </DialogTitle>
          <DialogDescription>
            Ganti gambar, atur posisi crop, dan lihat pratinjau homepage secara
            langsung. Berlaku untuk semua pengunjung.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-5 sm:grid-cols-[auto_1fr]">
          {/* Jendela crop — transformasi identik dengan homepage. */}
          <div>
            <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <Move aria-hidden="true" className="h-3.5 w-3.5" />
              Jendela crop (geser gambar)
            </p>
            <div
              ref={viewportRef}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              className="relative aspect-square flex w-[240px] cursor-grab touch-none items-center justify-center overflow-hidden rounded-2xl border border-border bg-[repeating-conic-gradient(#161b28_0%_25%,#10141f_0%_50%)] bg-[length:20px_20px] active:cursor-grabbing sm:w-[260px]"
            >
              <img
                src={draft.image}
                alt="Maskot hero"
                draggable={false}
                className="pointer-events-none max-h-full max-w-full select-none"
                style={{
                  transform: `translate(${draft.offX}%, ${draft.offY}%) scale(${draft.zoom})`,
                  WebkitMaskImage:
                    "linear-gradient(to bottom, black 84%, rgba(0,0,0,0.4) 95%, transparent 100%)",
                  maskImage:
                    "linear-gradient(to bottom, black 84%, rgba(0,0,0,0.4) 95%, transparent 100%)",
                }}
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-2xl ring-1 ring-inset ring-primary/20"
              />
            </div>

            {/* Nudge + zoom. */}
            <div className="mt-3 flex items-center justify-between gap-3">
              <div className="grid grid-cols-3 gap-1">
                <span />
                <Button variant="outline" size="icon" aria-label="Geser ke atas" className="h-8 w-8" onClick={() => nudge(0, -5)}>
                  <ArrowUp aria-hidden="true" className="h-3.5 w-3.5" />
                </Button>
                <span />
                <Button variant="outline" size="icon" aria-label="Geser ke kiri" className="h-8 w-8" onClick={() => nudge(-5, 0)}>
                  <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
                </Button>
                <Button variant="outline" size="icon" aria-label="Reset posisi" className="h-8 w-8" onClick={() => set({ offX: 0, offY: 0, zoom: 1 })}>
                  <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
                </Button>
                <Button variant="outline" size="icon" aria-label="Geser ke kanan" className="h-8 w-8" onClick={() => nudge(5, 0)}>
                  <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
                </Button>
                <span />
                <Button variant="outline" size="icon" aria-label="Geser ke bawah" className="h-8 w-8" onClick={() => nudge(0, 5)}>
                  <ArrowDown aria-hidden="true" className="h-3.5 w-3.5" />
                </Button>
                <span />
              </div>
              <div className="w-28">
                <p className="mb-1.5 text-[11px] font-semibold text-muted-foreground">Zoom</p>
                <Slider
                  value={[draft.zoom]}
                  min={ZOOM_MIN}
                  max={ZOOM_MAX}
                  step={0.05}
                  onValueChange={([v]) => set({ zoom: v })}
                  aria-label="Zoom maskot"
                />
              </div>
            </div>
          </div>

          {/* Pratinjau + kontrol posisi horizontal. */}
          <div className="min-w-0">
            <p className="mb-2 text-xs font-semibold text-muted-foreground">
              Pratinjau homepage (posisi & tampilan langsung)
            </p>
            <HeroPreview mascot={draft} storeName={data?.settings.storeName ?? "Nexa Store"} />

            <div className="mt-4 space-y-4">
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="font-semibold text-muted-foreground">Posisi horizontal di hero</span>
                  <span className="font-mono tabular text-muted-foreground">{Math.round(draft.heroX)}%</span>
                </div>
                <Slider
                  value={[draft.heroX]}
                  min={0}
                  max={100}
                  step={1}
                  onValueChange={([v]) => set({ heroX: v })}
                  aria-label="Posisi horizontal maskot pada hero"
                />
                <div className="mt-1 flex justify-between text-[10px] text-muted-foreground/70">
                  <span>kiri</span>
                  <span>tengah</span>
                  <span>kanan</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2.5 rounded-xl border border-border bg-card px-3.5 py-2.5">
                  <Switch
                    checked={draft.enabled}
                    onCheckedChange={(v) => set({ enabled: v })}
                    aria-label="Tampilkan maskot di homepage"
                  />
                  <span className="text-xs font-semibold">Tampilkan maskot</span>
                </div>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void onUpload(f);
                    e.target.value = "";
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  className="gap-2 rounded-xl"
                  onClick={() => fileRef.current?.click()}
                  disabled={uploading}
                >
                  {uploading ? (
                    <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                  ) : (
                    <ImageUp aria-hidden="true" className="h-4 w-4" />
                  )}
                  Ganti gambar
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="gap-2 rounded-xl text-muted-foreground"
                  onClick={() => {
                    setDraft(DEFAULT_MASCOT);
                    setDirty(true);
                  }}
                >
                  <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
                  Bawaan
                </Button>
              </div>

              <p className="text-[11px] leading-relaxed text-muted-foreground">
                PNG/WebP transparan paling rapi — karakter tampak berdiri di atas
                hero. Gambar disimpan sebagai bagian pengaturan store (maks
                ~560 KB setelah kompresi otomatis).
              </p>
            </div>
          </div>
        </div>

        <DialogFooter className="mt-2 gap-2 sm:justify-between">
          <p className="text-xs text-muted-foreground" aria-live="polite">
            {mutation.isPending ? "Menyimpan…" : dirty ? "Ada perubahan belum disimpan" : "Selaras dengan pengaturan"}
          </p>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)} disabled={mutation.isPending}>
              Tutup
            </Button>
            <Button size="sm" onClick={() => void submit()} disabled={!dirty || mutation.isPending || !data}>
              {mutation.isPending ? (
                <Loader2 aria-hidden="true" className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
              )}
              Simpan maskot
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Kartu dashboard untuk panel Admin Settings & Developer Banner. */
export function HeroMascotCard({ className }: { className?: string }) {
  const { data } = useSettingsBundle(true);
  const [open, setOpen] = useState(false);
  const mascot = data?.settings.heroMascot ?? DEFAULT_MASCOT;

  return (
    <div className={cn("surface-card rounded-2xl border border-border p-5 shadow-card", className)}>
      <div className="flex flex-wrap items-center gap-5">
        <div className="relative">
          <div
            aria-hidden="true"
            className="mascot-halo absolute inset-0 -m-3 rounded-full"
          />
          <HeroMascotFigure mascot={mascot} className="relative h-20 w-20 rounded-xl border border-border bg-card" eager />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold">Maskot Hero Homepage</h3>
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide",
                mascot.enabled ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground"
              )}
            >
              {mascot.enabled ? "Aktif" : "Nonaktif"}
            </span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Karakter di tengah hero homepage. Ganti gambar, atur crop/zoom, dan
            posisikan dengan pratinjau langsung.
          </p>
          <p className="mt-1.5 font-mono text-[10px] tabular text-muted-foreground/70">
            posisi {Math.round(mascot.heroX)}% · zoom {mascot.zoom.toFixed(2)} · geser{" "}
            {Math.round(mascot.offX)},{Math.round(mascot.offY)}
          </p>
        </div>
        <Button className="gap-2 rounded-xl font-bold" onClick={() => setOpen(true)}>
          <Sparkles aria-hidden="true" className="h-4 w-4" />
          Atur Maskot
        </Button>
      </div>
      <MascotEditorDialog open={open} onOpenChange={setOpen} />
    </div>
  );
}
