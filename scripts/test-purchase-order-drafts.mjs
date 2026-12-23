import assert from "node:assert/strict";
import { build } from "esbuild";
import Module from "node:module";
import { fileURLToPath } from "node:url";

const file = fileURLToPath(new URL("../src/app/utils/purchase-order-drafts.ts", import.meta.url));
const { outputFiles } = await build({ entryPoints: [file], bundle: true, platform: "node", format: "cjs", write: false });
const fixture = new Module(file);
fixture._compile(outputFiles[0].text, file);
const { acknowledgeDraft, draftStoragePrefix, localDrafts, reconcileDraft, storePending } = fixture.exports;
const storage = new Map();
globalThis.sessionStorage = {
  get length() { return storage.size; },
  key: i => Array.from(storage.keys())[i],
  getItem: key => storage.get(key),
  setItem: (key, value) => storage.set(key, value),
  removeItem: key => storage.delete(key),
};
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
assert.equal(storePending(prefix, draft), true);
storage.set(prefix + "otra", "{");
assert.deepEqual(localDrafts(prefix), [draft]);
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
storePending(prefix, saved);
assert.deepEqual(localDrafts(prefix), []);
globalThis.sessionStorage.setItem = () => { throw Error("QuotaExceededError"); };
assert.equal(storePending(prefix, draft), false);
console.log("OK · 95 filas, formulario incompleto, sesión, sucursales, respuestas tardías, conflictos y cuota.");
