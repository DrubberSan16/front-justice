import { onBeforeUnmount, onMounted, watch } from "vue";
import { useRoute } from "vue-router";
import { api } from "@/app/http/api";
import { useAuthStore } from "@/app/stores/auth.store";
import { useBranchScopeStore } from "@/app/stores/branch-scope.store";
import { useMenuStore } from "@/app/stores/menu.store";
import { getPermissionsForAnyComponent } from "./menu-permissions";
import { canManageMaterialCosts } from "./role-access";
import {
  copyExists, draftStoragePrefix, isDraft, localDrafts, reconcileDraft, removeCopy,
  storePending, type PurchaseDraft,
} from "./purchase-order-drafts";

export const draftsUrl = "/kpi_inventory/ordenes-compra/borradores";

export function draftRequests(userId: string, branch: string | null) {
  const config = {
    timeout: 12000,
    meta: { skipGlobalLoading: true, skipTechnicalHandling: true, draftScope: { userId, branch } },
  };
  async function list(): Promise<PurchaseDraft[]> {
    const { data } = await api.get(draftsUrl, config);
    if (!Array.isArray(data)) throw new Error("Respuesta de borradores inválida.");
    return data.filter(isDraft);
  }
  async function update(sent: PurchaseDraft): Promise<PurchaseDraft | null> {
    try {
      const { data } = await api.put(`${draftsUrl}/${sent.id}`, {
        revision: sent.revision, data: sent.data,
      }, config);
      if (!isDraft(data) || data.id !== sent.id || data.revision <= sent.revision) {
        throw new Error("No se pudo confirmar el borrador.");
      }
      return data;
    } catch (error: any) {
      if (error?.response?.status !== 409) throw error;
      // Puede que el servidor guardara el PUT y se perdiera solo la respuesta.
      const remote = (await list()).find(row => row.id === sent.id);
      if (remote && reconcileDraft(sent, remote) === remote) return remote;
      return null;
    }
  }
  return { list, update };
}

// Funciona también si al reabrir el navegador se entra al tablero u otro módulo.
// Solo envía borradores de la sesión autorizada a su sucursal original.
export function useBackgroundOrderDrafts() {
  const auth = useAuthStore();
  const scope = useBranchScopeStore();
  const menu = useMenuStore();
  const route = useRoute();
  let busy = false;
  let retry: ReturnType<typeof setInterval> | undefined;

  async function syncPending() {
    const userId = auth.userId;
    if (busy || !userId || !auth.isAuthenticated || menu.loadedForUserId !== userId ||
        !canManageMaterialCosts(auth.user) || !navigator.onLine) return;
    const perms = getPermissionsForAnyComponent(menu.tree, [
      "ordenes-compra", "ordenes de compra", "compras", "inventario",
    ]);
    if (!perms.isReaded || (!perms.isCreated && !perms.isEdited)) return;
    busy = true;
    try {
      const branches: (string | null)[] = scope.options.map(item => item.id);
      if (branches.length !== 1) branches.push(null);
      for (const branch of branches) {
        // La vista abierta gestiona sus propios acuses y ediciones en curso.
        const inEditor = () => route.name === "ordenes-compra" && branch === scope.effectiveSelectedSucursalId;
        if (inEditor()) continue;
        const prefix = draftStoragePrefix(userId, branch);
        const pending = localDrafts(prefix).filter(row => !row.conflict &&
          (row.data.editingId ? perms.isEdited : perms.isCreated));
        if (!pending.length) continue;
        const client = draftRequests(userId, branch);
        for (const row of pending) {
          if (auth.userId !== userId || !auth.isAuthenticated) return;
          if (inEditor() || !copyExists(prefix, row)) continue;
          try {
            const saved = await client.update(row);
            if (!copyExists(prefix, row)) continue;
            if (saved) removeCopy(prefix, row);
            else storePending(prefix, { ...row, conflict: true }, row);
          } catch {
            // Un corte de red, un permiso revocado o un error de la API no borra el respaldo.
          }
        }
      }
    } finally {
      busy = false;
    }
  }

  watch(() => [auth.userId, menu.loadedForUserId, scope.selectedSucursalId, route.name],
    syncPending, { flush: "post" });
  onMounted(() => {
    void syncPending();
    retry = setInterval(syncPending, 15000);
    window.addEventListener("online", syncPending);
    window.addEventListener("focus", syncPending);
  });
  onBeforeUnmount(() => {
    clearInterval(retry);
    window.removeEventListener("online", syncPending);
    window.removeEventListener("focus", syncPending);
  });
}
