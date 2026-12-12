"use client";

import { useEffect, useRef, useState } from "react";
import { useManagementCatalog } from "@/lib/queries";
import { useQueryClient } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { GameMark } from "@/components/shared/game-mark";
import { LoadingState, ErrorState, EmptyState } from "@/components/shared/state-views";
import { SyncBar } from "./sync-bar";
import { DetailSheet, StatusPill, rowClickGuard } from "./detail-sheet";
import { IconEditorDialog } from "./icon-editor";
import { ThumbnailEditorDialog } from "./thumbnail-editor";
import type { Game, OrderField } from "@/lib/catalog/types";
import { Plus, Pencil, ArrowUp, ArrowDown, Trash2, ImagePlus, Link2, X, Check, Loader2, AlertCircle } from "lucide-react";
import { toast } from "sonner";

type DraftState = { games: Game[] };

export function AdminGames({ role }: { role?: "ADMIN" | "DEVELOPER" }) {
  const { data, isPending, isError, refetch } = useManagementCatalog(true);
  const qc = useQueryClient();
  const [draft, setDraft] = useState<DraftState | null>(null);
  const [editing, setEditing] = useState<Game | "new" | null>(null);
  const [inspecting, setInspecting] = useState<Game | null>(null);

  const working = draft?.games ?? data?.games ?? [];

  if (isPending) return <LoadingState label="Memuat game…" />;
  if (isError || !data) {
    return (
      <ErrorState
        title="Data game tidak dapat dimuat"
        action={<Button size="sm" variant="outline" onClick={() => refetch()}>Coba lagi</Button>}
      />
    );
  }

  const setGames = (updater: (games: Game[]) => Game[]) => {
    setDraft((prev) => ({ games: updater(prev?.games ?? data.games) }));
  };

  const moveGame = (id: string, direction: -1 | 1) => {
    setGames((games) => {
      const sorted = [...games].sort((a, b) => a.sortOrder - b.sortOrder);
      const pos = sorted.findIndex((g) => g.id === id);
      const neighbor = sorted[pos + direction];
      if (!neighbor) return games;
      const a = games.findIndex((g) => g.id === id);
      const b = games.findIndex((g) => g.id === neighbor.id);
      const next = [...games];
      const tmp = next[a].sortOrder;
      next[a] = { ...next[a], sortOrder: next[b].sortOrder };
      next[b] = { ...next[b], sortOrder: tmp };
      return next;
    });
  };

  return (
    <div className="pb-20">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-semibold tracking-tight">Game</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Kelola daftar game, status, dan field data akun yang diminta saat pesanan.
          </p>
        </div>
        <Button size="sm" onClick={() => setEditing("new")}>
          <Plus aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
          Game baru
        </Button>
      </header>

      {working.length === 0 ? (
        <EmptyState className="mt-4" title="Belum ada game" description="Tambahkan game pertama Anda." />
      ) : (
        <div className="scroll-slim mt-4 max-h-[60vh] overflow-auto rounded-lg border">
          <Table>
            <TableHeader className="sticky top-0 z-10 bg-card">
              <TableRow>
                <TableHead className="w-10"></TableHead>
                <TableHead>Game</TableHead>
                <TableHead>Field pesanan</TableHead>
                <TableHead className="text-center">Aktif</TableHead>
                <TableHead className="w-24 text-right">Aksi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[...working]
                .sort((a, b) => a.sortOrder - b.sortOrder)
                .map((g) => (
                  <TableRow
                    key={g.id}
                    onClick={rowClickGuard(() => setInspecting(g))}
                    className={cn("cursor-pointer", !g.enabled && "opacity-55")}
                  >
                    <TableCell>
                      <GameMark name={g.name} image={g.image} size="sm" />
                    </TableCell>
                    <TableCell>
                      <p className="font-medium">{g.name}</p>
                      <p className="font-mono text-xs text-muted-foreground">{g.slug}</p>
                    </TableCell>
                    <TableCell>
                      <p className="text-xs text-muted-foreground">
                        {g.orderFieldSchema.map((f) => `${f.label}${f.required ? "*" : ""}`).join(", ") || "—"}
                      </p>
                    </TableCell>
                    <TableCell className="text-center">
                      <Switch
                        checked={g.enabled}
                        aria-label={`${g.enabled ? "Nonaktifkan" : "Aktifkan"} ${g.name}`}
                        onCheckedChange={(checked) =>
                          setGames((games) => games.map((x) => (x.id === g.id ? { ...x, enabled: checked } : x)))
                        }
                      />
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-0.5">
                        <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Naikkan urutan" onClick={() => moveGame(g.id, -1)}>
                          <ArrowUp className="h-3.5 w-3.5" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Turunkan urutan" onClick={() => moveGame(g.id, 1)}>
                          <ArrowDown className="h-3.5 w-3.5" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-7 w-7" aria-label={`Ubah ${g.name}`} onClick={() => setEditing(g)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>
        </div>
      )}

      <GameEditor
        editing={editing}
        role={role}
        categories={data.categories}
        existingSlugs={new Set(working.map((g) => g.slug))}
        existingIds={new Set(working.map((g) => g.id))}
        onClose={() => setEditing(null)}
        onSave={(game) => {
          setGames((games) => {
            const index = games.findIndex((g) => g.id === game.id);
            if (index === -1) return [...games, game];
            const next = [...games];
            next[index] = game;
            return next;
          });
          setEditing(null);
          toast.info("Draft ditambahkan", { description: "Sinkronkan untuk menyimpan." });
        }}
      />

      <GameDetail
        game={inspecting}
        products={data.products}
        categories={data.categories}
        onClose={() => setInspecting(null)}
        onEdit={(g) => {
          setInspecting(null);
          setEditing(g);
        }}
      />

      <SyncBar
        base={data}
        drafts={draft ?? {}}
        onDiscard={() => setDraft(null)}
        onSynced={() => {
          setDraft(null);
          qc.invalidateQueries({ queryKey: ["mgmt-catalog"] });
        }}
      />
    </div>
  );
}

function GameEditor({
  editing,
  role,
  categories,
  existingSlugs,
  existingIds,
  onClose,
  onSave,
}: {
  editing: Game | "new" | null;
  role?: "ADMIN" | "DEVELOPER";
  categories: Array<{ id: string; name: string; enabled: boolean }>;
  existingSlugs: Set<string>;
  existingIds: Set<string>;
  onClose: () => void;
  onSave: (game: Game) => void;
}) {
  const isNew = editing === "new";
  const current = isNew ? null : editing;
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [image, setImage] = useState<string | undefined>(undefined);
  // demo-v2: thumbnail art landscape 16:10 — kartu game & featured offers.
  const [thumbnail, setThumbnail] = useState<string | undefined>(undefined);
  const [thumbUrlDraft, setThumbUrlDraft] = useState("");
  const [thumbEditorSrc, setThumbEditorSrc] = useState<string | null>(null);
  // demo-v2.1: galeri thumbnail (max 6) + latar detail game.
  const [gallery, setGallery] = useState<string[]>([]);
  const [background, setBackground] = useState<string | undefined>(undefined);
  const [editorTarget, setEditorTarget] = useState<"thumbnail" | "gallery" | "background">("thumbnail");
  // demo-v2.5: wajib kolom WA (default ON; hanya developer dapat mengubah),
  // opacity latar (default 50), dan URL mentah galeri/latar.
  const [waRequired, setWaRequired] = useState(true);
  const [bgOpacity, setBgOpacity] = useState(50);
  const [galleryUrl, setGalleryUrl] = useState("");
  const [bgUrl, setBgUrl] = useState("");
  const [enabled, setEnabled] = useState(true);
  const [sortOrder, setSortOrder] = useState("1");
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [fields, setFields] = useState<OrderField[]>([]);
  const [initializedFor, setInitializedFor] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Icon (v1.14.0): dua jalur — URL (pratinjau instan, tanpa submit) dan
  // unggahan (dipangkas di modal: geser, zoom, putar, balik).
  const [urlDraft, setUrlDraft] = useState("");
  const [probe, setProbe] = useState<{ url: string; state: "ok" | "bad" } | null>(null);
  const [editorSrc, setEditorSrc] = useState<string | null>(null);
  const urlDraftRef = useRef("");

  // Status URL diturunkan saat render (tanpa setState sinkron di effect):
  // kosong → idle; bukan URL → bad; URL valid → hasil probe (loading/ok/bad).
  const trimmedUrl = urlDraft.trim();
  const urlState: "idle" | "loading" | "ok" | "bad" = !trimmedUrl
    ? "idle"
    : !/^https?:\/\/\S+$/i.test(trimmedUrl)
      ? "bad"
      : probe && probe.url === trimmedUrl
        ? probe.state
        : "loading";

  // Pratinjau URL langsung saat ditempel/diketik — debounce singkat, tanpa
  // tombol submit; icon terpasang otomatis begitu gambarnya termuat.
  useEffect(() => {
    const url = urlDraft.trim();
    urlDraftRef.current = url;
    if (!url || !/^https?:\/\/\S+$/i.test(url)) return;
    const timer = setTimeout(() => {
      const probeImg = new Image();
      probeImg.onload = () => {
        if (urlDraftRef.current !== url) return;
        setProbe({ url, state: "ok" });
        setImage(url);
      };
      probeImg.onerror = () => {
        if (urlDraftRef.current !== url) return;
        setProbe({ url, state: "bad" });
      };
      probeImg.src = url;
    }, 350);
    return () => clearTimeout(timer);
  }, [urlDraft]);

  const key = isNew ? "new" : current?.id ?? null;
  // Reset on close so the next "baru" open starts blank, not from stale values.
  if (!key && initializedFor !== null) {
    setInitializedFor(null);
  }
  if (key && initializedFor !== key) {
    setInitializedFor(key);
    setErrors({});
    if (isNew) {
      setName("");
      setSlug("");
      setDescription("");
      setImage(undefined);
      setThumbnail(undefined);
      setThumbUrlDraft("");
      setGallery([]);
      setBackground(undefined);
      setWaRequired(true);
      setBgOpacity(50);
      setGalleryUrl("");
      setBgUrl("");
      setUrlDraft("");
      setProbe(null);
      setEnabled(true);
      setSortOrder("1");
      setCategoryIds([]);
      setFields([]);
    } else if (current) {
      setName(current.name);
      setSlug(current.slug);
      setDescription(current.description ?? "");
      setImage(current.image);
      setThumbnail(current.thumbnail);
      setThumbUrlDraft(current.thumbnail && /^https?:\/\//i.test(current.thumbnail) ? current.thumbnail : "");
      setGallery(current.thumbnails ?? []);
      setBackground(current.background);
      setWaRequired(current.waRequired !== false);
      setBgOpacity(current.backgroundOpacity ?? 50);
      setGalleryUrl("");
      setBgUrl("");
      setUrlDraft(current.image && /^https?:\/\//i.test(current.image) ? current.image : "");
      setProbe(null);
      setEnabled(current.enabled);
      setSortOrder(String(current.sortOrder));
      setCategoryIds(current.categoryIds);
      setFields(current.orderFieldSchema);
    }
  }

  const submit = () => {
    const errs: Record<string, string> = {};
    if (!name.trim()) errs.name = "Nama wajib diisi";
    const slugValue = slug.trim() || name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slugValue)) errs.slug = "Slug harus kebab-case (huruf kecil, angka, tanda minus)";
    else if (existingSlugs.has(slugValue) && slugValue !== current?.slug) errs.slug = "Slug sudah dipakai game lain";
    if (current && existingIds.has(current.id) === false) errs.name = "Game asal tidak ditemukan";
    const keys = new Set<string>();
    for (const f of fields) {
      if (!f.key.trim()) errs.fields = "Ada field tanpa kunci (key)";
      if (keys.has(f.key)) errs.fields = `Kunci field duplikat: ${f.key}`;
      keys.add(f.key);
      if (!f.label.trim()) errs.fields = `Label untuk "${f.key}" kosong`;
    }
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;

    onSave({
      id: current?.id ?? slugValue,
      slug: slugValue,
      name: name.trim(),
      description: description.trim() || undefined,
      ...(image ? { image } : {}),
      ...(thumbnail ? { thumbnail } : {}),
      ...(gallery.length > 0 ? { thumbnails: gallery } : {}),
      ...(background ? { background } : {}),
      backgroundOpacity: bgOpacity,
      waRequired,
      categoryIds,
      orderFieldSchema: fields,
      enabled,
      sortOrder: Number(sortOrder) || 1,
    });
  };

  const updateField = (index: number, patch: Partial<OrderField>) => {
    setFields((prev) => prev.map((f, i) => (i === index ? { ...f, ...patch } : f)));
  };

  const pickUpload = (file: File) => {
    if (!file.type.startsWith("image/")) {
      toast.error("File harus berupa gambar.");
      return;
    }
    setEditorSrc(URL.createObjectURL(file));
  };

  const pickThumbUpload = (file: File, target: "thumbnail" | "gallery" | "background" = "thumbnail") => {
    if (!file.type.startsWith("image/")) {
      toast.error("File harus berupa gambar.");
      return;
    }
    if (target === "gallery" && gallery.length >= 6) {
      toast.info("Galeri penuh", { description: "Maksimal 6 gambar tambahan per game." });
      return;
    }
    setEditorTarget(target);
    setThumbEditorSrc(URL.createObjectURL(file));
  };

  return (
    <Dialog open={editing !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="scroll-slim max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display">{isNew ? "Game baru" : `Ubah ${current?.name}`}</DialogTitle>
          <DialogDescription>
            Field pesanan menentukan data akun yang diminta dari pelanggan saat checkout.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="g-name">Nama</Label>
              <Input id="g-name" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={errors.name ? true : undefined} />
              {errors.name ? <p role="alert" className="text-xs text-destructive">{errors.name}</p> : null}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="g-slug">Slug</Label>
              <Input id="g-slug" value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="otomatis dari nama" className="font-mono text-xs" aria-invalid={errors.slug ? true : undefined} />
              {errors.slug ? <p role="alert" className="text-xs text-destructive">{errors.slug}</p> : null}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="g-desc">Deskripsi singkat</Label>
            <Textarea id="g-desc" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Genre dan penerbit, cukup 1 kalimat." />
          </div>

          <div className="space-y-1.5">
            <Label>Icon game</Label>
            <div className="flex flex-wrap items-start gap-4">
              <div
                className="relative"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const file = e.dataTransfer.files?.[0];
                  if (file) pickUpload(file);
                }}
              >
                <GameMark name={name || "New"} image={image} size="lg" className="shadow-card" />
                {image ? (
                  <span className="pointer-events-none absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full border bg-background px-1.5 font-mono text-[9px] uppercase tracking-wider text-muted-foreground">
                    {image.startsWith("http") ? "url" : "unggahan"}
                  </span>
                ) : null}
              </div>
              <div className="min-w-[220px] flex-1 space-y-2">
                <div className="flex flex-wrap gap-2">
                  <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border bg-card px-3 text-sm font-medium transition-colors hover:bg-accent">
                    <ImagePlus aria-hidden="true" className="h-3.5 w-3.5" />
                    {image ? "Ganti icon" : "Unggah icon"}
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      aria-label="Unggah icon game"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (file) pickUpload(file);
                      }}
                    />
                  </label>
                  {image ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="gap-1 text-muted-foreground"
                      onClick={() => {
                        setImage(undefined);
                        setUrlDraft("");
                        setProbe(null);
                      }}
                    >
                      <X aria-hidden="true" className="h-3.5 w-3.5" />
                      Hapus icon
                    </Button>
                  ) : null}
                </div>
                <div className="relative">
                  <Link2 aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={urlDraft}
                    onChange={(e) => setUrlDraft(e.target.value)}
                    inputMode="url"
                    spellCheck={false}
                    placeholder="Tempel URL gambar — icon langsung terpasang"
                    aria-label="URL gambar icon"
                    className="h-9 pl-8 pr-8 text-xs"
                  />
                  <span aria-hidden="true" className="absolute right-2.5 top-1/2 -translate-y-1/2">
                    {urlState === "loading" ? <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" /> : null}
                    {urlState === "ok" ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : null}
                    {urlState === "bad" ? <AlertCircle className="h-3.5 w-3.5 text-destructive" /> : null}
                  </span>
                </div>
                <p role={urlState === "bad" ? "alert" : undefined} className="text-xs text-muted-foreground">
                  {urlState === "bad"
                    ? "URL tidak memuat gambar — periksa link, atau pakai unggahan."
                    : urlState === "ok"
                      ? "Gambar termuat — icon URL terpasang (tanpa pemangkasan)."
                      : "Unggahan dibuka di editor potong (geser, zoom, putar, balik). URL apa pun yang berisi gambar langsung dipakai."}
                </p>
              </div>
            </div>
          </div>

          {/* demo-v2: thumbnail landscape — untuk kartu game & featured offers. */}
          <div className="space-y-1.5">
            <Label>Thumbnail game (kartu &amp; featured offers)</Label>
            <div className="flex flex-wrap items-start gap-4">
              <div
                className="relative"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const file = e.dataTransfer.files?.[0];
                  if (file) pickThumbUpload(file);
                }}
              >
                <div className="flex h-[90px] w-[144px] items-center justify-center overflow-hidden rounded-xl border bg-card shadow-card">
                  {thumbnail ? (
                    <img src={thumbnail} alt="Thumbnail game" className="h-full w-full object-cover" />
                  ) : (
                    <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                      16 : 10
                    </span>
                  )}
                </div>
                {thumbnail ? (
                  <span className="pointer-events-none absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full border bg-background px-1.5 font-mono text-[9px] uppercase tracking-wider text-muted-foreground">
                    {thumbnail.startsWith("http") ? "url" : "unggahan"}
                  </span>
                ) : null}
              </div>
              <div className="min-w-[220px] flex-1 space-y-2">
                <div className="flex flex-wrap gap-2">
                  <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border bg-card px-3 text-sm font-medium transition-colors hover:bg-accent">
                    <ImagePlus aria-hidden="true" className="h-3.5 w-3.5" />
                    {thumbnail ? "Ganti thumbnail" : "Unggah thumbnail"}
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      aria-label="Unggah thumbnail game"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (file) pickThumbUpload(file);
                      }}
                    />
                  </label>
                  {thumbnail ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="gap-1 text-muted-foreground"
                      onClick={() => {
                        setThumbnail(undefined);
                        setThumbUrlDraft("");
                      }}
                    >
                      <X aria-hidden="true" className="h-3.5 w-3.5" />
                      Hapus thumbnail
                    </Button>
                  ) : null}
                </div>
                <div className="relative">
                  <Link2 aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={thumbUrlDraft}
                    onChange={(e) => {
                      const v = e.target.value;
                      setThumbUrlDraft(v);
                      // URL valid langsung terpasang sebagai thumbnail.
                      const t = v.trim();
                      if (/^https?:\/\/\S+$/i.test(t)) setThumbnail(t);
                    }}
                    inputMode="url"
                    spellCheck={false}
                    placeholder="Tempel URL art landscape — langsung terpasang"
                    aria-label="URL thumbnail game"
                    className="h-9 pl-8 pr-8 text-xs"
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  Unggahan dibuka di editor potong landscape 16:10. Dipakai di
                  kartu katalog, featured offers homepage, dan halaman detail —
                  tanpa thumbnail, kartu memakai icon game.
                </p>
              </div>
            </div>
          </div>

          {/* demo-v2.1: galeri thumbnail tambahan — rail halaman detail game. */}
          <div className="space-y-1.5">
            <Label>Galeri gambar (halaman detail · maks 6)</Label>
            <div className="flex flex-wrap items-start gap-3">
              {gallery.map((g, i) => (
                <div key={`${i}-${g.slice(0, 16)}`} className="group relative">
                  <div className="h-[72px] w-[115px] overflow-hidden rounded-lg border bg-card">
                    <img src={g} alt={`Galeri ${i + 1}`} className="h-full w-full object-cover" />
                  </div>
                  <button
                    type="button"
                    aria-label={`Hapus gambar galeri ${i + 1}`}
                    onClick={() => setGallery((prev) => prev.filter((_, j) => j !== i))}
                    className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-destructive text-white opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                  >
                    <X aria-hidden="true" className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
            {/* demo-v2.6: galeri — dua jalur: unggah file ATAU tempel URL.
                Unggahan dibuka di editor potong; URL bisa dipasang langsung
                atau dipotong dulu (crop/flip/putar). */}
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border bg-card px-3 text-sm font-medium transition-colors hover:bg-accent">
                <ImagePlus aria-hidden="true" className="h-3.5 w-3.5" />
                Unggah gambar
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  aria-label="Unggah gambar galeri"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) pickThumbUpload(file, "gallery");
                  }}
                />
              </label>
              <div className="relative min-w-[220px] flex-1">
                <Link2 aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={galleryUrl}
                  onChange={(e) => setGalleryUrl(e.target.value)}
                  inputMode="url"
                  spellCheck={false}
                  placeholder="Atau tempel URL gambar galeri (jpg, png, webp…)"
                  aria-label="URL gambar galeri"
                  className="h-9 pl-8 text-xs"
                />
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!/^https?:\/\/\S+$/i.test(galleryUrl.trim()) || gallery.length >= 6}
                onClick={() => {
                  const url = galleryUrl.trim();
                  setGalleryUrl("");
                  // Pasang langsung tanpa potong — URL disimpan apa adanya.
                  setGallery((prev) => (prev.length >= 6 ? prev : [...prev, url]));
                  toast.success("Gambar galeri terpasang (URL)");
                }}
              >
                Pasang
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!/^https?:\/\/\S+$/i.test(galleryUrl.trim()) || gallery.length >= 6}
                onClick={() => {
                  const url = galleryUrl.trim();
                  setEditorTarget("gallery");
                  setThumbEditorSrc(url);
                }}
              >
                Potong
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Galeri tampil di rail kiri halaman detail — maks 6 gambar. Unggah dari
              perangkat (dipotong di editor) atau tempel URL: &quot;Pasang&quot; pakai URL apa
              adanya, &quot;Potong&quot; membuka editor crop/flip/putar. Thumbnail utama selalu
              gambar pertama.
            </p>
          </div>

          {/* demo-v2.5: latar — unggah file ATAU URL + slider opacity (default 50%). */}
          <div className="space-y-1.5">
            <Label>Latar halaman detail (opsional)</Label>
            <div className="space-y-2.5">
              <div className="relative">
                <div className="flex h-[64px] w-[160px] items-center justify-center overflow-hidden rounded-xl border bg-card shadow-card">
                  {background ? (
                    <img
                      src={background}
                      alt="Latar detail"
                      className="h-full w-full object-cover"
                      style={{ opacity: bgOpacity / 100 }}
                    />
                  ) : (
                    <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                      latar
                    </span>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border bg-card px-3 text-sm font-medium transition-colors hover:bg-accent">
                  <ImagePlus aria-hidden="true" className="h-3.5 w-3.5" />
                  Unggah latar
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    aria-label="Unggah gambar latar"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (file) pickThumbUpload(file, "background");
                    }}
                  />
                </label>
                <div className="relative min-w-[220px] flex-1">
                  <Link2 aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={bgUrl}
                    onChange={(e) => setBgUrl(e.target.value)}
                    inputMode="url"
                    spellCheck={false}
                    placeholder="Atau tempel URL gambar latar (jpg, png, webp…)"
                    aria-label="URL latar detail game"
                    className="h-9 pl-8 text-xs"
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!/^https?:\/\/\S+$/i.test(bgUrl.trim())}
                  onClick={() => {
                    setBackground(bgUrl.trim());
                    setBgUrl("");
                    toast.success("Latar terpasang (URL)");
                  }}
                >
                  Pasang
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!/^https?:\/\/\S+$/i.test(bgUrl.trim())}
                  onClick={() => {
                    setEditorTarget("background");
                    setThumbEditorSrc(bgUrl.trim());
                  }}
                >
                  Potong
                </Button>
                {background ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="gap-1 text-muted-foreground"
                    onClick={() => {
                      setBackground(undefined);
                      setBgUrl("");
                    }}
                  >
                    <X aria-hidden="true" className="h-3.5 w-3.5" />
                    Hapus
                  </Button>
                ) : null}
              </div>
              {/* Slider opacity latar — default 50%. */}
              <div className="rounded-lg border bg-card/60 px-3.5 py-3">
                <div className="flex items-center justify-between">
                  <Label htmlFor="bg-opacity" className="text-xs">
                    Opacity latar
                  </Label>
                  <span className="font-mono text-xs font-bold tabular text-primary">
                    {bgOpacity}%
                  </span>
                </div>
                <input
                  id="bg-opacity"
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={bgOpacity}
                  onChange={(e) => setBgOpacity(Number(e.target.value))}
                  aria-label="Opacity latar halaman detail"
                  className="mt-2 w-full accent-[var(--primary)]"
                />
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Terangkan (naikkan) atau redupkan (turunkan) tampilan latar di halaman
                  detail game. Default 50%.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="g-order">Urutan tampil</Label>
              <Input id="g-order" inputMode="numeric" value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} />
            </div>
            <div className="flex items-center justify-between self-end rounded-md border px-3 py-2.5">
              <Label htmlFor="g-enabled">Aktif</Label>
              <Switch id="g-enabled" checked={enabled} onCheckedChange={setEnabled} />
            </div>
          </div>

          {categories.length > 0 ? (
            <div className="space-y-1.5">
              <Label>Kategori</Label>
              <div className="flex flex-wrap gap-2">
                {categories.map((c) => (
                  <label key={c.id} className="flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs">
                    <input
                      type="checkbox"
                      checked={categoryIds.includes(c.id)}
                      onChange={(e) =>
                        setCategoryIds((prev) => (e.target.checked ? [...prev, c.id] : prev.filter((x) => x !== c.id)))
                      }
                      className="accent-[var(--primary)]"
                    />
                    {c.name}
                  </label>
                ))}
              </div>
            </div>
          ) : null}

          {/* demo-v2.5: kolom Nomor WhatsApp — bawaan wajib semua game.
              Admin tidak bisa mengubah; hanya developer. */}
          <div className="flex items-center justify-between gap-3 rounded-lg border bg-card/60 px-3.5 py-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold">
                Nomor WhatsApp (wajib — bawaan)
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                {role === "DEVELOPER"
                  ? "Kamu dapat mematikannya untuk game ini."
                  : "Tidak bisa diubah Admin — hanya Developer yang dapat mengubahnya."}
              </p>
            </div>
            <Switch
              checked={waRequired}
              aria-label="Wajibkan kolom Nomor WhatsApp"
              disabled={role !== "DEVELOPER"}
              onCheckedChange={setWaRequired}
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Field pesanan</Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setFields((prev) => [
                    ...prev,
                    { key: "", label: "", type: "text", required: true },
                  ])
                }
              >
                <Plus aria-hidden="true" className="mr-1 h-3.5 w-3.5" />
                Field
              </Button>
            </div>
            {errors.fields ? <p role="alert" className="text-xs text-destructive">{errors.fields}</p> : null}
            {fields.length === 0 ? (
              <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">
                Tanpa field, pelanggan hanya mengisi nama dan catatan.
              </p>
            ) : (
              <div className="space-y-2">
                {fields.map((f, i) => (
                  <div key={i} className="grid grid-cols-[1fr_1fr_auto_auto_auto] items-end gap-2">
                    <div className="space-y-1">
                      <Label className="text-xs" htmlFor={`f-key-${i}`}>Kunci</Label>
                      <Input id={`f-key-${i}`} value={f.key} onChange={(e) => updateField(i, { key: e.target.value.replace(/[^a-zA-Z0-9_]/g, "") })} className="h-8 font-mono text-xs" placeholder="playerId" />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs" htmlFor={`f-label-${i}`}>Label</Label>
                      <Input id={`f-label-${i}`} value={f.label} onChange={(e) => updateField(i, { label: e.target.value })} className="h-8" placeholder="User ID" />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs" htmlFor={`f-type-${i}`}>Tipe</Label>
                      <select
                        id={`f-type-${i}`}
                        value={f.type}
                        onChange={(e) => updateField(i, { type: e.target.value as OrderField["type"] })}
                        className="h-8 rounded-md border bg-transparent px-2 text-xs"
                      >
                        <option value="text">teks</option>
                        <option value="number">angka</option>
                      </select>
                    </div>
                    <label className="flex h-8 items-center gap-1.5 pb-1 text-xs">
                      <input
                        type="checkbox"
                        checked={f.required}
                        onChange={(e) => updateField(i, { required: e.target.checked })}
                        className="accent-[var(--primary)]"
                      />
                      wajib
                    </label>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      aria-label={`Hapus field ${f.label || f.key}`}
                      onClick={() => setFields((prev) => prev.filter((_, j) => j !== i))}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose}>Batal</Button>
          <Button size="sm" onClick={submit}>Simpan draft</Button>
        </DialogFooter>
      </DialogContent>

      <IconEditorDialog
        open={editorSrc !== null}
        onOpenChange={(open) => {
          if (!open) {
            if (editorSrc) URL.revokeObjectURL(editorSrc);
            setEditorSrc(null);
          }
        }}
        src={editorSrc}
        onApply={(dataUri) => {
          setImage(dataUri);
          setUrlDraft("");
          setProbe(null);
          toast.success("Icon terpasang", {
            description: "Simpan draft lalu sinkronkan untuk menerapkan.",
          });
        }}
      />

      <ThumbnailEditorDialog
        open={thumbEditorSrc !== null}
        onOpenChange={(open) => {
          if (!open) {
            if (thumbEditorSrc) URL.revokeObjectURL(thumbEditorSrc);
            setThumbEditorSrc(null);
          }
        }}
        src={thumbEditorSrc}
        onApply={(dataUri) => {
          if (editorTarget === "gallery") {
            setGallery((prev) => (prev.length >= 6 ? prev : [...prev, dataUri]));
            toast.success("Gambar galeri terpasang", {
              description: "Simpan draft lalu sinkronkan untuk menerapkan.",
            });
          } else if (editorTarget === "background") {
            setBackground(dataUri);
            setBgUrl("");
            toast.success("Latar detail terpasang", {
              description: "Tampil samar di halaman detail game. Simpan draft lalu sinkronkan.",
            });
          } else {
            setThumbnail(dataUri);
            setThumbUrlDraft("");
            toast.success("Thumbnail terpasang", {
              description: "Simpan draft lalu sinkronkan untuk menerapkan.",
            });
          }
        }}
      />
    </Dialog>
  );
}

/** Right-side spec sheet for one game (v1.12.0 detail sidebar). */
function GameDetail({
  game,
  products,
  categories,
  onClose,
  onEdit,
}: {
  game: Game | null;
  products: Array<{ id: string; gameId: string; enabled: boolean }>;
  categories: Array<{ id: string; name: string }>;
  onClose: () => void;
  onEdit: (game: Game) => void;
}) {
  const productCount = game ? products.filter((p) => p.gameId === game.id).length : 0;
  const categoryNames = game
    ? categories.filter((c) => game.categoryIds.includes(c.id)).map((c) => c.name)
    : [];

  return (
    <DetailSheet
      open={game !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      lead={game ? <GameMark name={game.name} image={game.image} size="md" /> : null}
      title={game?.name ?? ""}
      subtitle={`${productCount} nominal terdaftar`}
      badge={game ? <StatusPill enabled={game.enabled} /> : null}
      fields={
        game
          ? [
              { label: "Slug", value: game.slug, mono: true },
              { label: "ID game", value: game.id, mono: true },
              { label: "Urutan tampil", value: game.sortOrder },
              { label: "Kategori", value: categoryNames.length > 0 ? categoryNames.join(", ") : "—" },
              {
                label: "Ikon",
                value: game.image
                  ? game.image.startsWith("http")
                    ? "Terpasang (URL eksternal)"
                    : "Terpasang (unggahan)"
                  : "Monogram otomatis",
              },
              { label: "Deskripsi", value: game.description, block: true },
              {
                label: "Field pesanan",
                block: true,
                value:
                  game.orderFieldSchema.length > 0 ? (
                    <ul className="space-y-1.5">
                      {game.orderFieldSchema.map((field) => (
                        <li key={field.key} className="flex items-baseline justify-between gap-3 text-sm">
                          <span>
                            {field.label}
                            {field.required ? (
                              <span className="ml-1 font-medium text-primary">*</span>
                            ) : null}
                          </span>
                          <span className="font-mono text-[11px] text-muted-foreground">
                            {field.key} · {field.type}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    "—"
                  ),
              },
            ]
          : []
      }
      footer={
        game ? (
          <Button size="sm" variant="outline" className="gap-1.5" onClick={() => onEdit(game)}>
            <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
            Ubah game ini
          </Button>
        ) : null
      }
    />
  );
}
