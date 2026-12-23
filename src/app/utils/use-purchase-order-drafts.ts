import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import { api } from "@/app/http/api";
import { useAuthStore } from "@/app/stores/auth.store";
import { useBranchScopeStore } from "@/app/stores/branch-scope.store";
import {
  acknowledgeDraft, draftStoragePrefix, isDraft, localDrafts, reconcileDraft, storePending,
  type DraftData, type OrderForm, type PurchaseDraft,
} from "./purchase-order-drafts";

const url = "/kpi_inventory/ordenes-compra/borradores";
const background = {
  timeout: 12000,
  meta: { skipGlobalLoading: true, skipTechnicalHandling: true },
};

export function usePurchaseOrderDrafts(form: OrderForm, allowed: (id: string | null) => boolean) {
  const auth = useAuthStore();
  const scope = useBranchScopeStore();
  const userId = auth.userId;
  const branch = scope.effectiveSelectedSucursalId;
  const prefix = draftStoragePrefix(userId || "", branch);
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
    if (row.conflict) return "La versión cambió. Tu copia está separada.";
    if (row.volatile) return "Sin respaldo. Mantén abierta esta ventana.";
    if (writing.value) return "Guardando borrador…";
    if (row.pending) return "Guardado en esta pestaña · Pendiente de sincronizar";
    return "Borrador guardado en el servidor";
  });
  const tasks = new Map<string, Promise<void>>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let retry: ReturnType<typeof setInterval> | undefined;
  let context: Omit<DraftData, "form"> | undefined;

  function put(row: PurchaseDraft) {
    if (disposed) return;
    const stored = storePending(prefix, row);
    const next = row.pending ? { ...row, volatile: !stored } : row;
    rows.value = [next, ...rows.value.filter((item) => item.id !== next.id)];
  }

  function forget(row: PurchaseDraft) {
    if (disposed) return;
    storePending(prefix, { ...row, pending: false });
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
      const { data } = await api.put(`${url}/${id}`, {
        revision: sent.revision, data: sent.data,
      }, background);
      const latest = rows.value.find((row) => row.id === id);
      if (latest && isDraft(data) && data.id === id && data.revision > sent.revision) {
        put(acknowledgeDraft(sent, latest, data));
      }
    } catch (e: any) {
      if (e?.response?.status !== 409) return;
      const latest = rows.value.find((row) => row.id === id);
      if (latest) put({ ...latest, conflict: true });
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
      const { data } = await api.get(url, background);
      if (!Array.isArray(data)) throw new Error("Respuesta de borradores inválida.");
      if (!inScope() || activeId.value || requested !== generation) return;
      const remote: PurchaseDraft[] = data.filter(isDraft);
      const locals = rows.value.filter((row) => row.pending);
      rows.value = remote;
      for (const local of locals) {
        put(reconcileDraft(local, remote.find((row) => row.id === local.id)));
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
      await api.delete(`${url}/${current.id}`, { params: { revision: current.revision } });
    }
    forget(current);
    await refreshDrafts();
  }

  function reconnect() {
    if (unavailable.value && !activeId.value) void refreshDrafts();
    else retryPending();
  }

  function warn(event: BeforeUnloadEvent) {
    if (!rows.value.some((row) => row.pending)) return;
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
    // Un acuse tardío de esta instancia no debe quitar de la pestaña
    // los cambios que ya haya guardado una instancia posterior de la vista.
    disposed = true;
  });

  return {
    drafts, active, draftStatus, loadingDrafts, unavailable, writing,
    begin, capture, finish, flush, refreshDrafts, discard,
  };
}
