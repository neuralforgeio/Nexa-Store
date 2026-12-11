"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LoadingState, ErrorState } from "@/components/shared/state-views";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useVouchers, useVoucherMutation } from "@/lib/queries";
import { isWithinWindow, type VoucherRecord } from "@/lib/site-features/types";
import { describeVoucherValue, randomVoucherCode, normalizeVoucherCode } from "@/lib/promo/voucher";
import { formatWib } from "@/lib/format/date";
import { formatIdr } from "@/lib/format/idr";
import { cn } from "@/lib/utils";
import { Copy, Plus, RefreshCw, TicketPercent, TimerReset, Trash2 } from "lucide-react";

/**
 * Panel Voucher (v1.26.0) — kode diskon yang diketik pembeli saat checkout.
 * Berdampingan dengan Event Promo: promo memotong harga otomatis di semua
 * storefront, voucher dipakai eksplisit pembeli (kuota + minimal belanja).
 */
export function DevVoucher() {
  const { data, isPending, isError, refetch } = useVouchers(true);
  const mutation = useVoucherMutation();
  const [createOpen, setCreateOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<VoucherRecord | null>(null);

  const vouchers = data?.vouchers ?? [];
  const now = new Date();
  const live = vouchers.filter(
    (v) => v.active && isWithinWindow(now, v.startsAt, v.endsAt) && v.usedCount < v.maxRedemptions
  );

  async function copyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      toast.success("Kode disalin", { description: code });
    } catch {
      toast.error("Gagal menyalin kode");
    }
  }

  async function toggle(v: VoucherRecord) {
    try {
      await mutation.mutateAsync({ action: "patch", body: { code: v.code, active: !v.active } });
      toast.success(v.active ? "Voucher dinonaktifkan" : "Voucher diaktifkan");
    } catch (e) {
      toast.error("Gagal mengubah voucher", { description: (e as Error).message });
    }
  }

  async function remove(v: VoucherRecord) {
    try {
      await mutation.mutateAsync({ action: "delete", code: v.code });
      toast.success("Voucher dihapus");
      setConfirmDelete(null);
    } catch (e) {
      toast.error("Gagal menghapus voucher", { description: (e as Error).message });
    }
  }

  if (isPending) return <LoadingState label="Memuat voucher…" />;
  if (isError || !data) {
    return (
      <ErrorState
        title="Voucher tidak dapat dimuat"
        action={<Button size="sm" variant="outline" onClick={() => refetch()}>Coba lagi</Button>}
      />
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-semibold tracking-tight">Voucher Diskon</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Kode rahasia yang diketik pembeli saat checkout — kuota terbatas,
            bisa minimal belanja &amp; masa berlaku.
            {live.length > 0 ? (
              <span className="ml-1.5 rounded-full bg-primary/15 px-1.5 py-0.5 text-[11px] font-semibold text-primary">
                {live.length} aktif sekarang
              </span>
            ) : null}
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)} className="gap-1.5 font-semibold">
          <Plus aria-hidden="true" className="h-4 w-4" />
          Voucher baru
        </Button>
      </header>

      {vouchers.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-card/40 p-10 text-center">
          <TicketPercent aria-hidden="true" className="mx-auto h-8 w-8 text-muted-foreground/40" />
          <p className="mt-3 text-sm text-muted-foreground">
            Belum ada voucher. Buat kode diskon untuk pelanggan setia, giveaway,
            atau kampanye tertentu — pembeli tinggal mengetiknya saat checkout.
          </p>
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {vouchers.map((v) => {
            const inWindow = isWithinWindow(now, v.startsAt, v.endsAt);
            const exhausted = v.usedCount >= v.maxRedemptions;
            const isActive = v.active && inWindow && !exhausted;
            const usage = Math.min(100, Math.round((v.usedCount / v.maxRedemptions) * 100));
            return (
              <li
                key={v.code}
                className={cn(
                  "rounded-xl border bg-card/50 p-4",
                  isActive && "border-primary/40 shadow-card"
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => void copyCode(v.code)}
                      title="Klik untuk menyalin kode"
                      className="group/code flex items-center gap-1.5 rounded-md px-1 py-0.5 -mx-1 font-mono text-sm font-bold tracking-wide transition-colors hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-offset-2"
                    >
                      {v.code}
                      <Copy
                        aria-hidden="true"
                        className="h-3 w-3 text-muted-foreground/50 transition-colors group-hover/code:text-primary"
                      />
                    </button>
                    <p className="mt-1 truncate text-sm text-foreground/80">{v.label}</p>
                    <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground/80">
                      {v.minSpend > 0 ? <span>min. {formatIdr(v.minSpend)}</span> : <span>tanpa min. belanja</span>}
                      {v.startsAt ? <span>mulai {formatWib(new Date(v.startsAt))}</span> : null}
                      {v.endsAt ? (
                        <span className="flex items-center gap-0.5">
                          <TimerReset aria-hidden="true" className="h-3 w-3" />
                          berakhir {formatWib(new Date(v.endsAt))}
                        </span>
                      ) : null}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <span className="rounded-full bg-primary px-2 py-0.5 font-mono text-[10px] font-bold tabular text-primary-foreground">
                      {describeVoucherValue(v)}
                    </span>
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
                        isActive ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground"
                      )}
                    >
                      {isActive ? "aktif" : exhausted ? "habis" : v.active ? (inWindow ? "terjadwal" : "nonaktif") : "nonaktif"}
                    </span>
                  </div>
                </div>
                <div className="mt-3 border-t border-border/50 pt-3">
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>
                      Terpakai <span className="font-semibold tabular text-foreground">{v.usedCount}</span>
                      {" / "}
                      <span className="tabular">{v.maxRedemptions}</span>
                    </span>
                    <span className="tabular">{usage}%</span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={usage} aria-valuemin={0} aria-valuemax={100} aria-label={`Pemakaian ${v.code}`}>
                    <div
                      className={cn("h-full rounded-full transition-all", usage >= 100 ? "bg-muted-foreground/50" : "bg-primary")}
                      style={{ width: `${usage}%` }}
                    />
                  </div>
                  <div className="mt-3 flex items-center gap-2">
                    <Button
                      size="sm"
                      variant={v.active ? "outline" : "default"}
                      className="h-7 text-xs"
                      disabled={mutation.isPending}
                      onClick={() => void toggle(v)}
                    >
                      {v.active ? "Matikan" : "Aktifkan"}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 gap-1 text-xs text-destructive hover:text-destructive"
                      disabled={mutation.isPending}
                      onClick={() => setConfirmDelete(v)}
                    >
                      <Trash2 aria-hidden="true" className="h-3 w-3" />
                      Hapus
                    </Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <CreateVoucherDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        creating={mutation.isPending}
        onCreate={async (body) => {
          try {
            const result = await mutation.mutateAsync({ action: "create", body });
            const created = (result as { voucher?: VoucherRecord }).voucher;
            toast.success("Voucher dibuat", {
              description: created ? `Kode ${created.code} langsung bisa dipakai pembeli.` : undefined,
            });
            setCreateOpen(false);
          } catch (e) {
            toast.error("Gagal membuat voucher", { description: (e as Error).message });
          }
        }}
      />

      <Dialog open={confirmDelete !== null} onOpenChange={(v) => !v && setConfirmDelete(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Hapus voucher ini?</DialogTitle>
            <DialogDescription>
              Kode <span className="font-mono font-semibold">{confirmDelete?.code}</span> dihapus
              permanen — pembeli yang sedang mengetik kodenya akan ditolak. Riwayat pesanan lama
              yang sudah memakainya tidak berubah.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setConfirmDelete(null)}>
              Batal
            </Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={mutation.isPending}
              onClick={() => confirmDelete && void remove(confirmDelete)}
            >
              Ya, hapus
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function CreateVoucherDialog({
  open,
  onOpenChange,
  creating,
  onCreate,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  creating: boolean;
  onCreate: (body: Record<string, unknown>) => Promise<void>;
}) {
  const [code, setCode] = useState(() => randomVoucherCode());
  const [label, setLabel] = useState("");
  const [type, setType] = useState<"percent" | "fixed">("percent");
  const [percent, setPercent] = useState("10");
  const [amount, setAmount] = useState("5000");
  const [minSpend, setMinSpend] = useState("0");
  const [maxRedemptions, setMaxRedemptions] = useState("100");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");

  const toIso = (local: string): string | null =>
    local ? new Date(local).toISOString() : null;

  const codeClean = normalizeVoucherCode(code);
  const percentNum = Number.parseInt(percent, 10);
  const amountNum = Number.parseInt(amount, 10) || 0;
  const minSpendNum = Number.parseInt(minSpend, 10) || 0;
  const quotaNum = Number.parseInt(maxRedemptions, 10) || 0;

  const valid =
    codeClean.length >= 3 &&
    label.trim().length >= 3 &&
    (type === "percent" ? percentNum >= 1 && percentNum <= 90 : amountNum >= 500) &&
    quotaNum >= 1;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <TicketPercent aria-hidden="true" className="h-4 w-4 text-primary" />
            Voucher baru
          </DialogTitle>
          <DialogDescription>
            Pembeli mengetik kode ini saat checkout — potongan langsung
            terlihat sebelum pesanan dikirim ke WhatsApp.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!valid) return;
            void onCreate({
              code: codeClean,
              label: label.trim(),
              type,
              ...(type === "percent" ? { percentOff: percentNum } : { amountOff: amountNum }),
              minSpend: minSpendNum,
              maxRedemptions: quotaNum,
              startsAt: toIso(startsAt),
              endsAt: toIso(endsAt),
            });
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="voucher-code-input">Kode</Label>
            <div className="flex gap-2">
              <Input
                id="voucher-code-input"
                value={codeClean}
                onChange={(e) => setCode(normalizeVoucherCode(e.target.value))}
                placeholder="NEXAHEMAT"
                className="font-mono uppercase tracking-wide"
                maxLength={16}
                autoComplete="off"
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Buat kode acak"
                title="Buat kode acak"
                onClick={() => setCode(randomVoucherCode())}
              >
                <RefreshCw aria-hidden="true" className="h-4 w-4" />
              </Button>
            </div>
            <p className="text-[11px] text-muted-foreground">
              3–16 karakter huruf &amp; angka. Bagikan ke pelanggan via chat/WA.
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="voucher-label">Nama / keterangan</Label>
            <Input
              id="voucher-label"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Diskon pelanggan setia"
              maxLength={60}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Tipe</Label>
              <Select value={type} onValueChange={(v) => setType(v as "percent" | "fixed")}>
                <SelectTrigger aria-label="Tipe voucher">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="percent">Persen (%)</SelectItem>
                  <SelectItem value="fixed">Nominal (Rp)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="voucher-value">
                {type === "percent" ? "Diskon (%)" : "Diskon (Rp)"}
              </Label>
              <Input
                id="voucher-value"
                value={type === "percent" ? percent : amount}
                onChange={(e) => {
                  const digits = e.target.value.replace(/[^0-9]/g, "").slice(0, type === "percent" ? 2 : 8);
                  if (type === "percent") setPercent(digits);
                  else setAmount(digits);
                }}
                inputMode="numeric"
                placeholder={type === "percent" ? "10" : "5000"}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="voucher-min">Min. belanja (Rp)</Label>
              <Input
                id="voucher-min"
                value={minSpend}
                onChange={(e) => setMinSpend(e.target.value.replace(/[^0-9]/g, "").slice(0, 8))}
                inputMode="numeric"
                placeholder="0"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="voucher-quota">Kuota pemakaian</Label>
              <Input
                id="voucher-quota"
                value={maxRedemptions}
                onChange={(e) => setMaxRedemptions(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))}
                inputMode="numeric"
                placeholder="100"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="voucher-start">Mulai (opsional)</Label>
              <Input
                id="voucher-start"
                type="datetime-local"
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="voucher-end">Berakhir (opsional)</Label>
              <Input
                id="voucher-end"
                type="datetime-local"
                value={endsAt}
                onChange={(e) => setEndsAt(e.target.value)}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Batal
            </Button>
            <Button type="submit" size="sm" disabled={!valid || creating} className="font-semibold">
              Buat voucher
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
