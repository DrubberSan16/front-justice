import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import { api } from "@/app/http/api";
import { useAuthStore } from "@/app/stores/auth.store";
import { useBranchScopeStore } from "@/app/stores/branch-scope.store";
import {
  acknowledgeDraft, draftStoragePrefix, localDrafts, reconcileDraft, removeCopy, storePending,
  type DraftData, type OrderForm, type PurchaseDraft,
} from "./purchase-order-drafts";

import { draftRequests, draftsUrl } from "./purchase-order-sync";

export function usePurchaseOrderDrafts(form: OrderForm, allowed: (id: string | null) => boolean) {
  const auth = useAuthStore();
  const scope = useBranchScopeStore();
  const userId = auth.userId;
  const branch = scope.effectiveSelectedSucursalId;
  const prefix = draftStoragePrefix(userId || "", branch);
  const client = draftRequests(userId || "", branch);
  let disposed = false;
  let generation = 0;
  const inScope = () => !disposed && !!userId && userId === auth.userId && branch === scope.effectiveSelectedSucursalId;
  const rows = shallowRef<PurchaseDraft[]>([]);
  const drafts = computed(() => rows.value.filter((row) => inScope() && allowed(row.data.editingId)));
  const activeId = ref("");
  const active = computed(() => rows.value.find((row) => row.id === activeId.value));
  const loadingDrafts = ref(false);
  const unavailable = ref(false);
  const writing = ref(false);
  const draftStatus = computed(() => {
    const row = active.value;
    if (!row) return "Los cambios se guardarán automáticamente";
    if (row.volatile) return "No hay espacio o acceso al almacenamiento. Mantén abierta esta ventana.";
    if (row.conflict) return "La versión cambió. Tu copia está separada.";
    if (row.pending && writing.value) return "Guardado en este dispositivo · Sincronizando…";
    if (row.pending) return "Guardado en este dispositivo · Pendiente de sincronizar";
    return "Borrador guardado en el servidor";
  });
  const tasks = new Map<string, Promise<void>>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let retry: ReturnType<typeof setInterval> | undefined;
  let context: Omit<DraftData, "form"> | undefined;

  function put(row: PurchaseDraft, previous = rows.value.find(item => item.id === row.id)) {
    if (disposed) return;
    const next = row.pending && row !== previous ? storePending(prefix, row, previous) : row;
    if (!row.pending && previous?.pending) removeCopy(prefix, previous);
    rows.value = [next, ...rows.value.filter((item) => item.id !== next.id)];
  }

  function forget(row: PurchaseDraft) {
    if (disposed) return;
    removeCopy(prefix, row);
    rows.value = rows.value.filter((item) => item.id !== row.id);
  }

  function begin(editingId: string | null, originalUpdatedAt: string | null, id: string = crypto.randomUUID()) {
    generation++;
    context = { editingId, originalUpdatedAt };
    activeId.value = id;
  }

  function capture() {
    if (!context || !inScope() || !allowed(context.editingId)) return;
    const previous = active.value;
    put({
      id: activeId.value,
      revision: previous?.revision ?? 0,
      updatedAt: new Date().toISOString(),
      data: { ...context, form: JSON.parse(JSON.stringify(form)) },
      pending: true,
      conflict: previous?.conflict,
    });
    clearTimeout(timer);
    timer = setTimeout(() => void sync(activeId.value), 800);
  }

  // Guardar en la misma actualización del campo, incluso si la sesión expira
  // antes del siguiente ciclo de Vue o si el navegador se recarga de inmediato.
  watch(form, capture, { flush: "sync" });

  async function send(id: string) {
    const sent = rows.value.find((row) => row.id === id);
    if (!sent?.pending || sent.conflict || !inScope() || !allowed(sent.data.editingId)) return;
    try {
      if (!navigator.onLine) return;
      const data = await client.update(sent);
      const latest = rows.value.find((row) => row.id === id);
      if (!latest || !inScope()) return;
      if (data) put(acknowledgeDraft(sent, latest, data));
      else put({ ...latest, conflict: true });
    } catch {
      // Se reintentará con la misma revisión al recuperar la conexión.
    }
  }

  function sync(id: string) {
    const running = tasks.get(id);
    if (running) return running;
    const task = send(id).finally(() => {
      tasks.delete(id);
      writing.value = tasks.size > 0;
    });
    tasks.set(id, task);
    writing.value = true;
    return task;
  }

  const retryPending = () => {
    if (loadingDrafts.value || !inScope()) return;
    for (const row of drafts.value) {
      if (row.pending && !row.conflict) void sync(row.id);
    }
  };

  async function refreshDrafts() {
    if (!inScope() || loadingDrafts.value || activeId.value || tasks.size) return;
    loadingDrafts.value = true;
    const requested = generation;
    try {
      const remote = await client.list();
      if (!inScope() || activeId.value || requested !== generation) return;
      const locals = rows.value.filter((row) => row.pending);
      rows.value = remote;
      for (const local of locals) {
        put(reconcileDraft(local, remote.find((row) => row.id === local.id)), local);
      }
      unavailable.value = false;
    } catch {
      unavailable.value = true;
    } finally {
      loadingDrafts.value = false;
    }
    if (!unavailable.value) retryPending();
  }

  async function flush() {
    if (!active.value) capture();
    clearTimeout(timer);
    const id = activeId.value;
    // Una escritura en curso puede llevar una versión anterior del formulario.
    await tasks.get(id);
    if (active.value?.pending && !active.value.conflict) await sync(id);
    return inScope() && activeId.value === id ? active.value : undefined;
  }

  function finish(consumed = false) {
    clearTimeout(timer);
    context = undefined;
    if (consumed && active.value) forget(active.value);
    activeId.value = "";
  }

  async function discard(row: PurchaseDraft) {
    await tasks.get(row.id);
    const current = rows.value.find((item) => item.id === row.id);
    if (!current || !inScope() || !allowed(current.data.editingId)) return;
    // Una copia en conflicto jamás debe eliminar la versión de otra pestaña.
    if (current.revision && !current.conflict) {
      await api.delete(`${draftsUrl}/${current.id}`, { params: { revision: current.revision } });
    }
    forget(current);
    await refreshDrafts();
  }

  function reconnect() {
    if (unavailable.value && !activeId.value) void refreshDrafts();
    else retryPending();
  }

  function warn(event: BeforeUnloadEvent) {
    if (!rows.value.some((row) => row.volatile)) return;
    event.preventDefault();
    event.returnValue = true;
  }

  onMounted(() => {
    if (!inScope() || (!allowed(null) && !allowed("edit"))) return;
    rows.value = localDrafts(prefix).filter((row) => allowed(row.data.editingId));
    void refreshDrafts();
    retry = setInterval(retryPending, 15000);
    window.addEventListener("online", reconnect);
    window.addEventListener("beforeunload", warn);
  });
  onBeforeUnmount(() => {
    clearTimeout(timer);
    clearInterval(retry);
    window.removeEventListener("online", reconnect);
    window.removeEventListener("beforeunload", warn);
    if (active.value?.pending && inScope()) void sync(activeId.value);
    // Un acuse tardío de esta instancia no debe quitar del dispositivo
    // los cambios que ya haya guardado una instancia posterior de la vista.
    disposed = true;
  });

  return {
    drafts, active, draftStatus, loadingDrafts, unavailable, writing,
    begin, capture, finish, flush, refreshDrafts, discard,
  };
}
