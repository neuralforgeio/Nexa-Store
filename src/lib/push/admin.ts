"use client";

/**
 * Klien Web Push sisi pemilik toko (v1.25.0) — dipakai panel Admin/Developer
 * → Notifikasi ("Aktifkan di perangkat ini").
 *
 * Identitas perangkat sama dengan alur pengunjung (token percakapan 32-hex,
 * localStorage) — peta penyimpanan berbeda (`admins` vs `subs` di
 * push-subs.json) sehingga kedua alur tidak saling menginjak.
 *
 * Prasyarat: browser ini sedang login admin/developer — POST /api/developer/push
 * menolak tanpa capability push.manage (sesi dikirim via cookie otomatis).
 */

import { readChatToken, readOrCreateChatToken, CHAT_TOKEN_KEY } from "./client";

export const ADMIN_PUSH_FLAG_KEY = "nexa.push.admin";

export type AdminEnableResult =
  | "granted"
  | "denied"
  | "unsupported"
  | "unconfigured"
  | "unauthorized"
  | "error";

export type AdminEvents = { orders: boolean; chat: boolean };

export function readAdminToken(): string | null {
  return readChatToken();
}

/** State browser untuk tampilan panel (bukan Promise — sinkron, aman SSR-guard). */
export function adminPushBrowserState(): {
  supported: boolean;
  permission: NotificationPermission | "unavailable";
} {
  if (typeof window === "undefined") return { supported: false, permission: "unavailable" };
  const supported =
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    typeof Notification !== "undefined";
  return {
    supported,
    permission: typeof Notification === "undefined" ? "unavailable" : Notification.permission,
  };
}

async function postAdmin<T = unknown>(payload: Record<string, unknown>): Promise<T> {
  const res = await fetch("/api/developer/push", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const envelope = (await res.json()) as { ok: boolean; data?: T; error?: { code?: string } };
  if (!res.ok || !envelope.ok) {
    const code = envelope.error?.code ?? "";
    if (code === "unauthorized" || code === "forbidden") throw new Error("unauthorized");
    throw new Error(code || "error");
  }
  return envelope.data as T;
}

/**
 * Aktifkan notifikasi admin di perangkat INI — dipanggil dari dashboard yang
 * sedang login. Idempoten: langganan SW dipakai ulang bila masih ada.
 * Mengembalikan key perangkat (c_xxx) untuk penanda UI.
 */
export async function enableAdminPush(opts: {
  name?: string;
  events?: AdminEvents;
}): Promise<{ result: AdminEnableResult; key?: string }> {
  try {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      return { result: "unsupported" };
    }
    if (typeof Notification === "undefined") return { result: "unsupported" };
    if (Notification.permission === "denied") return { result: "denied" };
    if (Notification.permission !== "granted") {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") return { result: "denied" };
    }

    const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
    if (!publicKey) return { result: "unconfigured" };

    const token = readOrCreateChatToken();
    if (!token) return { result: "error" };

    const reg = await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;

    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: publicKey,
      });
    }
    const json = sub.toJSON();
    if (!json.endpoint) return { result: "error" };

    try {
      const data = await postAdmin<{ key?: string }>({
        action: "subscribe",
        token,
        subscription: {
          endpoint: json.endpoint,
          keys: json.keys as Record<string, string> | undefined,
        },
        ...(opts.name ? { name: opts.name } : {}),
        ...(opts.events ? { events: opts.events } : {}),
      });
      try {
        window.localStorage.setItem(ADMIN_PUSH_FLAG_KEY, "1");
      } catch {
        // flag gagal — langganan tetap aktif di server
      }
      return { result: "granted", key: data?.key };
    } catch (e) {
      if (e instanceof Error && e.message === "unauthorized") {
        return { result: "unauthorized" };
      }
      return { result: "error" };
    }
  } catch {
    return { result: "error" };
  }
}

/** Matikan notifikasi admin perangkat ini (server + unsubscribe SW lokal). */
export async function disableAdminPush(): Promise<boolean> {
  const token = readChatToken();
  if (!token) return false;
  try {
    await postAdmin({ action: "remove", token });
  } catch {
    // server gagal — SW unsubscribe lokal tetap dicoba
  }
  try {
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) await sub.unsubscribe();
    }
  } catch {
    // abaikan
  }
  try {
    window.localStorage.removeItem(ADMIN_PUSH_FLAG_KEY);
  } catch {
    // abaikan
  }
  return true;
}

/** Token perangkat untuk ?token= pada GET (menandai `mine` di daftar). */
export { CHAT_TOKEN_KEY };
