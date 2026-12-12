"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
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
import { cn } from "@/lib/utils";
import { ChevronLeft, ChevronRight, MessageSquareHeart, Quote, Star } from "lucide-react";
import { GeoShards } from "@/components/shared/geo-shards";

/**
 * Halaman publik Testimoni (v1.23.0, desain demo-v2) — "Apa Kata Mereka?" ala
 * mockup: deretan kartu ulasan (avatar, nama, bintang emas, kutipan) dengan
 * panah karousel + titik halaman. Kartu dibuka untuk galeri foto lengkap.
 */
const PAGE_SIZE = 3;

export function TestimonialsView() {
  const { data, isPending, isError } = usePublicTestimonials(true);
  const [openId, setOpenId] = useState<string | null>(null);
  const [page, setPage] = useState(0);

  const testimonials = data?.testimonials ?? [];
  const pageCount = Math.max(1, Math.ceil(testimonials.length / PAGE_SIZE));
  const pageSafe = Math.min(page, pageCount - 1);
  const visible = testimonials.slice(pageSafe * PAGE_SIZE, pageSafe * PAGE_SIZE + PAGE_SIZE);

  return (
    <main id="main" className="relative mx-auto w-full max-w-[1400px] flex-1 overflow-hidden px-4 pb-20 pt-10 sm:px-6 sm:pt-12">
      <GeoShards variant="section" />
      {/* Heading — pill badge kuning + judul + subjudul ala mockup. */}
      <header className="relative">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-6 right-2 select-none font-display text-[120px] font-extrabold leading-none text-primary/10"
        >
          &rdquo;
        </span>
        <span className="pill-amber inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wide">
          <Quote aria-hidden="true" className="h-3 w-3" />
          Testimoni
        </span>
        <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-[32px]">Apa Kata Mereka?</h1>
        <p className="mt-2 text-sm text-muted-foreground">Kepuasan pelanggan adalah prioritas kami.</p>
      </header>

      <section aria-label="Daftar testimoni" className="relative mt-10">
        {isPending ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }, (_, i) => (
              <div key={i} className="surface-card rounded-2xl border border-border p-6 shadow-card">
                <div className="flex flex-col items-center gap-3">
                  <Skeleton className="h-14 w-14 rounded-full" />
                  <Skeleton className="h-4 w-28" />
                  <Skeleton className="h-3.5 w-24" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-2/3" />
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
          <div className="flex items-center gap-3 lg:gap-4">
            {/* Panah kiri. */}
            {pageCount > 1 ? (
              <Button
                variant="outline"
                size="icon"
                aria-label="Testimoni sebelumnya"
                disabled={pageSafe <= 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                className="hidden h-10 w-10 shrink-0 rounded-full border-border bg-card sm:flex"
              >
                <ChevronLeft aria-hidden="true" className="h-4 w-4" />
              </Button>
            ) : null}

            <div className="grid min-w-0 flex-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {visible.map((t, i) => (
                <TestimonialCard key={t.id} t={t} index={i} onOpen={() => setOpenId(t.id)} />
              ))}
            </div>

            {/* Panah kanan. */}
            {pageCount > 1 ? (
              <Button
                variant="outline"
                size="icon"
                aria-label="Testimoni berikutnya"
                disabled={pageSafe >= pageCount - 1}
                onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
                className="hidden h-10 w-10 shrink-0 rounded-full border-border bg-card sm:flex"
              >
                <ChevronRight aria-hidden="true" className="h-4 w-4" />
              </Button>
            ) : null}
          </div>
        )}

        {/* Titik halaman. */}
        {!isPending && !isError && pageCount > 1 ? (
          <div className="mt-7 flex items-center justify-center gap-2" role="tablist" aria-label="Halaman testimoni">
            {Array.from({ length: pageCount }, (_, i) => (
              <button
                key={i}
                type="button"
                role="tab"
                aria-selected={i === pageSafe}
                aria-label={`Halaman ${i + 1}`}
                onClick={() => setPage(i)}
                className={cn(
                  "h-2 rounded-full transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  i === pageSafe ? "w-6 bg-primary" : "w-2 bg-border hover:bg-muted-foreground/40"
                )}
              />
            ))}
          </div>
        ) : null}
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
      transition={{ duration: 0.25, delay: Math.min(index * 0.06, 0.3) }}
      className="h-full"
    >
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Buka testimoni ${t.title}`}
        className="surface-card group flex h-full w-full flex-col items-center rounded-2xl border border-border p-7 text-center shadow-card transition-all duration-200 hover:-translate-y-1 hover:border-primary/40 hover:shadow-card-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        {/* Avatar bulat di tengah atas. */}
        {t.thumbnail ? (
          <img
            src={t.thumbnail}
            alt={`Foto testimoni ${t.customerName ?? "Customer Nexa Store"}`}
            loading="lazy"
            className="h-16 w-16 rounded-full border-2 border-primary/60 object-cover shadow-[0_0_20px_-6px_rgba(245,179,1,0.5)]"
          />
        ) : (
          <span
            aria-hidden="true"
            className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-primary/60 bg-muted text-primary"
          >
            <Quote className="h-6 w-6" />
          </span>
        )}

        <p className="mt-4 text-[15px] font-bold">{t.customerName ?? "Customer Nexa Store"}</p>

        {/* Bintang emas. */}
        <div className="mt-2 flex items-center gap-0.5" aria-label={`Rating ${t.rating} dari 5`}>
          {Array.from({ length: 5 }, (_, i) => (
            <Star
              key={i}
              aria-hidden="true"
              className={cn(
                "h-4 w-4",
                i < t.rating ? "fill-[#f5b301] text-[#f5b301]" : "text-muted-foreground/30"
              )}
            />
          ))}
        </div>

        <p className="mt-3.5 line-clamp-4 text-[13px] leading-relaxed text-muted-foreground">
          &ldquo;{t.description.replace(/^"|"$/g, "")}&rdquo;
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
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
