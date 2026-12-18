import { watch } from "vue";
import { io } from "socket.io-client";
import { api } from "@/app/http/api";
import { useAuthStore } from "@/app/stores/auth.store";

export function retryDelay(attempt: number, random = Math.random()) {
  return Math.round(Math.min(30000, 1000 * 2 ** Math.min(attempt, 5)) * (0.75 + 0.25 * random));
}

// Mantener el mismo Socket para que Socket.IO envíe su cursor (pid y offset).
// Si el servidor reinició o caducó el cursor, reconstruir la vista desde REST.
export function liveChannel(url: string, service: "kpi_inventory" | "kpi_notification",
                            sync: () => void | Promise<void>) {
  const auth = useAuthStore();
  const token = auth.accessToken;
  const socket = io(url, {
    path: "/" + service + "/socket.io",
    transports: ["websocket", "polling"], tryAllTransports: true,
    withCredentials: true, auth: { token }, autoConnect: false,
    reconnection: false, forceNew: true, timeout: 10000,
  });
  let disposed = false;
  let attempt = 0;
  let pending = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let syncTimer: ReturnType<typeof setTimeout> | undefined;
  const active = () => !disposed && !!token && token === auth.accessToken && (auth.expiresAt ?? 0) > Date.now();
  function retry() {
    if (!active() || timer || socket.connected) return;
    timer = setTimeout(() => { timer = undefined; void open(); }, retryDelay(attempt++));
  }
  async function open() {
    if (!active() || pending || socket.connected) return;
    pending = true;
    try {
      await api.get("/" + service + "/live/ready", {
        timeout: 4500, meta: { skipGlobalLoading: true, skipTechnicalHandling: true },
      } as any);
      if (active()) socket.connect();
    } catch { retry(); }
    finally { pending = false; }
  }
  async function reload(failures = 0) {
    if (!active() || !socket.connected) return;
    try { await sync(); }
    catch {
      if (active() && socket.connected) syncTimer = setTimeout(() => void reload(failures + 1), retryDelay(failures));
    }
  }
  socket.on("connect", () => {
    attempt = 0;
    if (!socket.recovered) void reload();
  });
  socket.on("disconnect", () => { clearTimeout(syncTimer); retry(); });
  socket.on("connect_error", error => {
    if (error.message === "unauthorized") {
      if (active()) auth.logout();
      return;
    }
    retry();
  });
  const unwatch = watch(() => auth.accessToken, () => close(), { flush: "sync" });
  function close() {
    disposed = true;
    unwatch();
    clearTimeout(timer);
    clearTimeout(syncTimer);
    socket.removeAllListeners();
    socket.disconnect();
  }
  void open();
  return { socket, close };
}
