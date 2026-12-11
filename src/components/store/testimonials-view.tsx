"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { usePublicTestimonialDetail, usePublicTestimonials } from "@/lib/queries";
import type { PublicTestimonialSummary } from "@/lib/site-features/types";
import { formatWib } from "@/lib/format/date";
import { cn } from "@/lib/utils";
import { ChevronRight, Images, MessageSquareHeart, Quote, Star } from "lucide-react";

/**
 * Halaman publik Testimoni (v1.23.0) — bukti ulasan customer berfoto.
 * Daftar kartu memakai ringkasan (thumbnail saja); galeri foto lengkap
 * diambil on-demand saat kartu diklik.
 */

export function TestimonialsView() {
  const { data, isPending, isError } = usePublicTestimonials(true);
  const [openId, setOpenId] = useState<string | null>(null);

  const testimonials = data?.testimonials ?? [];

  return (
    <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 pb-20 pt-10 sm:px-6 sm:pt-12">
      {/* Heading — pill badge kuning + judul + subjudul ala mockup. */}
      <header className="relative">
        <span aria-hidden="true" className="sparkle sparkle-anim absolute -top-2 right-1 hidden sm:block" />
        <span className="pill-amber inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wide">
          <Quote aria-hidden="true" className="h-3 w-3" />
          Testimoni
        </span>
        <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">Apa Kata Mereka?</h1>
        <p className="mt-2 text-sm text-muted-foreground">Kepuasan pelanggan adalah prioritas kami.</p>
      </header>

      <section aria-label="Daftar testimoni" className="mt-8">
        {isPending ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }, (_, i) => (
              <div key={i} className="surface-card overflow-hidden rounded-2xl border border-border shadow-card">
                <div className="space-y-3 p-5">
                  <div className="flex items-center gap-3">
                    <Skeleton className="h-12 w-12 rounded-full" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-3.5 w-24" />
                      <Skeleton className="h-3 w-16" />
                    </div>
                  </div>
                  <Skeleton className="h-3.5 w-28" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-3 w-2/3" />
                </div>
              </div>
            ))}
          </div>
        ) : isError ? (
          <div className="surface-card mx-auto max-w-md rounded-2xl border border-border p-10 text-center shadow-card">
            <p className="text-sm text-muted-foreground">
              Testimoni tidak dapat dimuat. Tarik ulang halaman sebentar lagi.
            </p>
          </div>
        ) : testimonials.length === 0 ? (
          <div className="surface-card mx-auto max-w-md rounded-2xl border border-border p-10 text-center shadow-card">
            <MessageSquareHeart aria-hidden="true" className="mx-auto h-8 w-8 text-muted-foreground/40" />
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              Belum ada testimoni. Jadilah yang pertama melakukan pesanan — ulasanmu
              bisa tampil di sini.
            </p>
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {testimonials.map((t, i) => (
              <TestimonialCard key={t.id} t={t} index={i} onOpen={() => setOpenId(t.id)} />
            ))}
          </div>
        )}
      </section>

      <TestimonialGalleryDialog id={openId} onClose={() => setOpenId(null)} />
    </main>
  );
}

function TestimonialCard({
  t,
  index,
  onOpen,
}: {
  t: PublicTestimonialSummary;
  index: number;
  onOpen: () => void;
}) {
  return (
    <motion.article
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, delay: Math.min(index * 0.05, 0.3) }}
      className="h-full"
    >
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Buka testimoni ${t.title}`}
        className="surface-card group block h-full w-full rounded-2xl border border-border p-5 text-left shadow-card transition-all duration-200 hover:-translate-y-1 hover:border-primary/40 hover:shadow-card-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            {t.thumbnail ? (
              <img
                src={t.thumbnail}
                alt={`Foto testimoni ${t.customerName ?? "Customer Nexa Store"}`}
                loading="lazy"
                className="h-12 w-12 shrink-0 rounded-full border border-border object-cover"
              />
            ) : (
              <span
                aria-hidden="true"
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-primary"
              >
                <Quote className="h-5 w-5" />
              </span>
            )}
            <span className="min-w-0">
              <span className="block truncate text-sm font-bold">
                {t.customerName ?? "Customer Nexa Store"}
              </span>
              <span className="mt-0.5 block text-[11px] text-muted-foreground">
                {formatWib(new Date(t.createdAt))}
              </span>
            </span>
          </div>
          {t.imageCount > 1 ? (
            <Badge className="gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-[11px] text-muted-foreground">
              <Images aria-hidden="true" className="h-3 w-3 text-primary" />
              {t.imageCount} foto
            </Badge>
          ) : null}
        </div>

        <div className="mt-3.5 flex items-center gap-0.5" aria-label={`Rating ${t.rating} dari 5`}>
          {Array.from({ length: 5 }, (_, i) => (
            <Star
              key={i}
              aria-hidden="true"
              className={cn(
                "h-3.5 w-3.5",
                i < t.rating ? "fill-[#f5b301] text-[#f5b301]" : "text-muted-foreground/30"
              )}
            />
          ))}
        </div>

        <h2 className="mt-2.5 line-clamp-1 text-sm font-bold">{t.title}</h2>
        <p className="mt-1.5 line-clamp-3 text-[13px] leading-relaxed text-muted-foreground">
          {t.description}
        </p>

        <p className="mt-3.5 flex items-center gap-1 text-xs font-bold text-primary">
          {t.imageCount > 1 ? `Lihat ${t.imageCount} foto` : "Lihat foto"}
          <ChevronRight aria-hidden="true" className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
        </p>
      </button>
    </motion.article>
  );
}

function TestimonialGalleryDialog({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { data, isPending, isError } = usePublicTestimonialDetail(id);
  const [active, setActive] = useState(0);
  const [lastId, setLastId] = useState<string | null>(null);
  if (id !== lastId) {
    setLastId(id);
    setActive(0);
  }

  const detail = data?.testimonial;
  const images = detail?.images ?? [];
  const mainImage = images[Math.min(active, Math.max(0, images.length - 1))] ?? detail?.thumbnail ?? "";

  return (
    <Dialog open={id !== null} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
        {isPending ? (
          <div className="space-y-3">
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="aspect-[4/3] w-full rounded-xl" />
            <Skeleton className="h-3 w-full" />
          </div>
        ) : isError || !detail ? (
          <div className="py-8 text-center">
            <p className="text-sm text-muted-foreground">
              Testimoni tidak ditemukan — mungkin sudah dihapus.
            </p>
          </div>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-start gap-2 pr-6">
                <Quote aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <span className="min-w-0">{detail.title}</span>
              </DialogTitle>
              <DialogDescription className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="flex items-center gap-0.5" aria-label={`Rating ${detail.rating} dari 5`}>
                  {Array.from({ length: 5 }, (_, i) => (
                    <Star
                      key={i}
                      aria-hidden="true"
                      className={cn(
                        "h-3 w-3",
                        i < detail.rating
                          ? "fill-[#f5b301] text-[#f5b301]"
                          : "text-muted-foreground/30"
                      )}
                    />
                  ))}
                </span>
                <span className="font-medium text-foreground/80">
                  {detail.customerName ?? "Customer Nexa Store"}
                </span>
                <span aria-hidden="true">·</span>
                <span>{formatWib(new Date(detail.createdAt))}</span>
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3">
              {mainImage ? (
                <img
                  src={mainImage}
                  alt={`Foto bukti ${active + 1} dari ${images.length}`}
                  className="max-h-[55dvh] w-full rounded-xl border border-border object-contain bg-muted/50"
                />
              ) : null}

              {images.length > 1 ? (
                <ScrollArea className="w-full whitespace-nowrap rounded-xl border border-border bg-card/60 p-2">
                  <div className="flex gap-2 pb-1">
                    {images.map((img, i) => (
                      <button
                        key={`${i}-${img.slice(0, 24)}`}
                        type="button"
                        aria-label={`Lihat foto ${i + 1}`}
                        onClick={() => setActive(i)}
                        className={cn(
                          "shrink-0 overflow-hidden rounded-lg border transition",
                          i === active
                            ? "border-primary ring-2 ring-primary/60"
                            : "border-border opacity-75 hover:opacity-100"
                        )}
                      >
                        <img src={img} alt="" className="h-14 w-14 object-cover" loading="lazy" />
                      </button>
                    ))}
                  </div>
                  <ScrollBar orientation="horizontal" />
                </ScrollArea>
              ) : null}

              <p className="text-sm leading-relaxed text-muted-foreground">{detail.description}</p>

              <div className="flex items-center justify-between border-t border-border/60 pt-3">
                <p className="text-[11px] text-muted-foreground/80">
                  {images.length} foto bukti tersimpan permanen
                </p>
                <Button
                  size="sm"
                  className="rounded-lg bg-[#1c2230] font-bold text-primary hover:bg-[#232b3d] hover:text-primary"
                  asChild
                >
                  <a href="/games" className="gap-1.5">
                    Belanja sekarang
                  </a>
                </Button>
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
