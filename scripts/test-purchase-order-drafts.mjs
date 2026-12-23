import assert from "node:assert/strict";
import { build } from "esbuild";
import Module from "node:module";
import { fileURLToPath } from "node:url";

const file = fileURLToPath(new URL("../src/app/utils/purchase-order-drafts.ts", import.meta.url));
const { outputFiles } = await build({ entryPoints: [file], bundle: true, platform: "node", format: "cjs", write: false });
const fixture = new Module(file);
fixture._compile(outputFiles[0].text, file);
const { acknowledgeDraft, draftStoragePrefix, localDrafts, reconcileDraft, storePending, removeCopy, copyExists } = fixture.exports;
function storage() {
  const entries = new Map();
  return {
    get length() { return entries.size; },
    key: i => Array.from(entries.keys())[i],
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
    removeItem: key => entries.delete(key),
  };
}
globalThis.localStorage = storage();
globalThis.sessionStorage = storage();
const prefix = draftStoragePrefix("a", "matriz");
const draft = {
  id: crypto.randomUUID(), revision: 0, updatedAt: new Date().toISOString(), pending: true,
  data: { editingId: null, originalUpdatedAt: null, form: {
    proveedor_id: null, observacion: "  pendiente  ",
    detalles: Array.from({ length: 95 }, (_, i) => ({
      local_id: crypto.randomUUID(), producto_id: i ? crypto.randomUUID() : "",
      costo_unitario: "12.3456", cantidad: String(i + 1), observacion: i === 94 ? "último" : "",
    })),
  }},
};
const first = storePending(prefix, draft);
assert.equal(first.volatile, false);
globalThis.sessionStorage = storage();
localStorage.setItem(prefix + "otra", "{");
assert.deepEqual(localDrafts(prefix), [first]);
assert.deepEqual(localDrafts(draftStoragePrefix("b", "matriz")), []);
assert.deepEqual(localDrafts(draftStoragePrefix("a", null)), []);
assert.deepEqual(localDrafts(draftStoragePrefix("a", "otro")), []);
assert.equal(reconcileDraft(draft), draft);
const saved = { ...draft, pending: false, revision: 1, data: {
  form: structuredClone(draft.data.form), originalUpdatedAt: null, editingId: null,
}};
assert.equal(reconcileDraft(draft, saved), saved);
assert.equal(acknowledgeDraft(draft, draft, saved), saved);
const latest = structuredClone(draft);
latest.data.form.detalles[94].cantidad = "95.123456";
const pending = acknowledgeDraft(draft, latest, saved);
assert.equal(pending.revision, 1);
assert.equal(pending.pending, true);
assert.equal(pending.data.form.detalles[94].cantidad, "95.123456");
assert.equal(reconcileDraft(pending, saved), pending);
assert.equal(reconcileDraft(pending, { ...saved, revision: 2 }).conflict, true);
assert.equal(reconcileDraft(pending).conflict, true);
const second = storePending(prefix, pending, first);
assert.equal(copyExists(prefix, first), false);
assert.equal(copyExists(prefix, second), true);
removeCopy(prefix, first);
assert.deepEqual(localDrafts(prefix), [second]);
const otherTab = storePending(prefix, draft, first);
assert.equal(localDrafts(prefix).length, 2);
assert.equal(localDrafts(prefix).filter(item => item.conflict).length, 1);
removeCopy(prefix, otherTab);
assert.deepEqual(localDrafts(prefix), [second]);
removeCopy(prefix, second);
assert.deepEqual(localDrafts(prefix), []);
// Migración de la versión que solo almacenaba cambios en la pestaña.
sessionStorage.setItem("kpi:oc:v1:a:matriz:" + draft.id, JSON.stringify(draft));
const [migrated] = localDrafts(prefix);
assert.deepEqual(migrated.data, draft.data);
assert.equal(sessionStorage.length, 0);
assert.equal(copyExists(prefix, migrated), true);
globalThis.localStorage.setItem = () => { throw Error("QuotaExceededError"); };
assert.equal(storePending(prefix, latest, migrated).volatile, true);
assert.deepEqual(localDrafts(prefix), [migrated]);
console.log("OK · 95 filas, reinicio, cuenta y sucursal, migración, dos pestañas, acuse tardío y cuota.");
