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
  checkpoint?: string;
};

// Los pendientes sobreviven al cierre del navegador. Nunca se guardan
// credenciales ni órdenes ya sincronizadas junto al contenido del formulario.
export function draftStoragePrefix(userId: string, branchId: string | null) {
  return `kpi:oc:v2:${userId}:${branchId || "all"}:`;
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

function readCopies(storage: Storage, prefix: string, legacy: boolean) {
  const drafts: PurchaseDraft[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(prefix)) continue;
    try {
      const item = JSON.parse(storage.getItem(key) || "null");
      if (!isDraft(item)) continue;
      const token = legacy ? item.id : item.checkpoint;
      if (token && /^[0-9a-f-]{36}$/i.test(token) && key === prefix + token) {
        drafts.push({ ...item, pending: true });
      }
    } catch { /* Una copia dañada no bloquea las demás. */ }
  }
  return drafts;
}

export function removeCopy(prefix: string, row: PurchaseDraft) {
  try {
    if (row.checkpoint) localStorage.removeItem(prefix + row.checkpoint);
    else if (row.pending) sessionStorage.removeItem(prefix.replace(":v2:", ":v1:") + row.id);
  } catch { /* La próxima lectura conciliará el contenido con el servidor. */ }
}

// Cada instantánea tiene su propia clave. Un acuse viejo o una segunda
// pestaña solo puede retirar la copia que efectivamente envió.
export function storePending(prefix: string, item: PurchaseDraft, previous?: PurchaseDraft): PurchaseDraft {
  const next = { ...item, pending: true, volatile: false, checkpoint: crypto.randomUUID() };
  try {
    localStorage.setItem(prefix + next.checkpoint, JSON.stringify(next));
  } catch {
    // No se destruye la última copia válida si el dispositivo no admite otra.
    return { ...item, pending: true, volatile: true, checkpoint: previous?.checkpoint };
  }
  if (previous) removeCopy(prefix, previous);
  return next;
}

export function localDrafts(prefix: string) {
  const drafts: PurchaseDraft[] = [];
  try {
    drafts.push(...readCopies(localStorage, prefix, false));
  } catch { /* El navegador puede bloquear el almacenamiento persistente. */ }
  try {
    // Una recarga tras actualizar desde la versión anterior puede traer
    // cambios que solo estaban en la pestaña. Migrarlos sin perderlos.
    for (const legacy of readCopies(sessionStorage, prefix.replace(":v2:", ":v1:"), true)) {
      drafts.push(storePending(prefix, legacy, legacy));
    }
  } catch { /* Sin copias de la versión anterior. */ }

  const byId = new Map<string, PurchaseDraft>();
  for (const row of drafts.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))) {
    const other = byId.get(row.id);
    if (!other) byId.set(row.id, row);
    else if (!sameData(other.data, row.data)) {
      // Dos pestañas hicieron ediciones independientes sin red. Conservar
      // ambas y requerir una decisión para la segunda, sin emitir ninguna OC.
      const id = row.checkpoint ?? crypto.randomUUID();
      byId.set(id, { ...row, id, conflict: true });
    }
  }
  return [...byId.values()];
}

export function copyExists(prefix: string, row: PurchaseDraft) {
  if (!row.checkpoint || row.volatile) return true;
  try {
    return localStorage.getItem(prefix + row.checkpoint) !== null;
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
