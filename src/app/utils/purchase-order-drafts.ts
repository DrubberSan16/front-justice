export type OrderDetailForm = {
  local_id: string;
  producto_id: string;
  cantidad: string;
  costo_unitario: string;
  descuento: string;
  porcentaje_descuento: string;
  iva_porcentaje: string;
  observacion: string;
};

export type OrderForm = {
  codigo: string;
  fecha_emision: string;
  fecha_requerida: string;
  proveedor_id: string;
  bodega_destino_id: string;
  vendedor: string;
  condicion_pago: string;
  referencia: string;
  observacion: string;
  moneda: string;
  tipo_cambio: string;
  detalles: OrderDetailForm[];
};

export type DraftData = {
  editingId: string | null;
  originalUpdatedAt: string | null;
  form: OrderForm;
};
export type PurchaseDraft = {
  id: string;
  revision: number;
  updatedAt: string;
  data: DraftData;
  pending?: boolean;
  conflict?: boolean;
  volatile?: boolean;
};

// Solo persisten en la pestaña los cambios aún no confirmados por la API.
// Otra pestaña mantiene su propia copia hasta que el servidor acepte la revisión.
export function draftStoragePrefix(userId: string, branchId: string | null) {
  return `kpi:oc:v1:${userId}:${branchId || "all"}:`;
}

export function isDraft(value: any): value is PurchaseDraft {
  const data = value?.data;
  const form = data?.form;
  return typeof value?.id === "string" && /^[0-9a-f-]{36}$/i.test(value.id) &&
    Number.isSafeInteger(value.revision) && value.revision >= 0 &&
    typeof value.updatedAt === "string" &&
    (data?.editingId === null || typeof data?.editingId === "string") &&
    Array.isArray(form?.detalles) &&
    form.detalles.every((row: any) => typeof row?.local_id === "string" && "producto_id" in row);
}

export function localDrafts(prefix: string) {
  const drafts: PurchaseDraft[] = [];
  try {
    for (let i = 0; i < sessionStorage.length; i++) {
      const key = sessionStorage.key(i);
      if (!key?.startsWith(prefix)) continue;
      try {
        const item = JSON.parse(sessionStorage.getItem(key) || "null");
        if (isDraft(item) && key === prefix + item.id) drafts.push({ ...item, pending: true });
      } catch { /* Una copia dañada no bloquea las demás. */ }
    }
  } catch { /* Navegador sin almacenamiento. La API sigue disponible. */ }
  return drafts;
}

export function storePending(prefix: string, item: PurchaseDraft) {
  try {
    if (item.pending) sessionStorage.setItem(prefix + item.id, JSON.stringify(item));
    else sessionStorage.removeItem(prefix + item.id);
    return true;
  } catch {
    return false;
  }
}

// PostgreSQL jsonb no conserva el orden de las claves. Una respuesta perdida
// tras un PUT exitoso debe reconocerse sin volver a emitir la misma revisión.
function sameData(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (!left || !right || typeof left !== "object" || typeof right !== "object") return false;
  const a = left as Record<string, unknown>;
  const b = right as Record<string, unknown>;
  return Object.keys(a).length === Object.keys(b).length &&
    Object.keys(a).every((key) => Object.prototype.hasOwnProperty.call(b, key) && sameData(a[key], b[key]));
}

export function reconcileDraft(local: PurchaseDraft, remote?: PurchaseDraft): PurchaseDraft {
  if (!remote && local.revision === 0) return local;
  if (remote && sameData(local.data, remote.data)) return remote;
  if (remote && local.revision === remote.revision) return local;
  return { ...local, conflict: true };
}

export function acknowledgeDraft(sent: PurchaseDraft, latest: PurchaseDraft, saved: PurchaseDraft) {
  // El usuario puede haber modificado varias filas mientras se completaba el PUT.
  return latest === sent ? saved : { ...latest, revision: saved.revision };
}
