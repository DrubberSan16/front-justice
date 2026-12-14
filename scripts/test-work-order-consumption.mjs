import assert from "node:assert/strict";
import { build } from "esbuild";
import Module from "node:module";
import { fileURLToPath } from "node:url";

const file = fileURLToPath(new URL("../src/app/utils/work-order-consumption.ts", import.meta.url));
const { outputFiles } = await build({ entryPoints: [file], bundle: true, platform: "node", format: "cjs", write: false });
const fixture = new Module(file);
fixture._compile(outputFiles[0].text, file);
const { consumptionActions, requestedConsumptionQuantity } = fixture.exports;

const issued = { cantidad_emitida: "200", ajuste_por_material: true };
const pending = { ...issued, cantidad_emitida: "0" };
const locked = { add: false, edit: false, remove: false };
assert.deepEqual(consumptionActions(issued, true, true, true), { add: true, edit: false, remove: false });
assert.deepEqual(consumptionActions(pending, true, true, false), { add: false, edit: true, remove: true });
assert.deepEqual(consumptionActions(pending, false, true, true), locked);
assert.deepEqual(consumptionActions({ cantidad_emitida: 0 }, true, true, true), locked);
assert.deepEqual(consumptionActions({ cantidad_emitida: 0 }, true, false, false), { add: false, edit: true, remove: false });
assert.deepEqual(consumptionActions({ cantidad_emitida: 0 }, true, false, true), { add: false, edit: true, remove: true });
assert.equal(requestedConsumptionQuantity("10", 300, true), 310);
assert.equal(requestedConsumptionQuantity("10", 300, false), 10);
assert.equal(requestedConsumptionQuantity("0.1", 0.2, true), 0.3);
for (const invalid of ["", "0", "-1", "0.0000001", "Infinity", "x"]) {
  assert.equal(requestedConsumptionQuantity(invalid, 300, true), null);
}
console.log("Acciones y cantidades de consumos verificadas.");
