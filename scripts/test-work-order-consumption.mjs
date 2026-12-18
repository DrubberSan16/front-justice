import assert from "node:assert/strict";
import { build } from "esbuild";
import Module from "node:module";
import { fileURLToPath } from "node:url";

const file = fileURLToPath(new URL("../src/app/utils/work-order-consumption.ts", import.meta.url));
const { outputFiles } = await build({ entryPoints: [file], bundle: true, platform: "node", format: "cjs", write: false });
const fixture = new Module(file);
fixture._compile(outputFiles[0].text, file);
const { consumptionActions, minimumConsumptionQuantity, requestedConsumptionQuantity } = fixture.exports;

const issued = { cantidad_emitida: "200", ajuste_por_material: true };
const partial = { ...issued, cantidad_emitida: "100", cantidad_pendiente: "100" };
assert.deepEqual(consumptionActions(partial, true, true, false), { add: true, edit: true, remove: false });
assert.deepEqual(consumptionActions({ ...partial, ajuste_por_material: false }, true, true, true),
  { add: false, edit: false, remove: false });
assert.equal(minimumConsumptionQuantity(200, 200, 100), 100);
assert.equal(minimumConsumptionQuantity(300, 300, 200), 200);
assert.equal(minimumConsumptionQuantity(120, 300, 200), 20);
assert.equal(minimumConsumptionQuantity(0.3, 0.3, 0.1), 0.1);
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

const { groupWorkOrderConsumptions } = fixture.exports;
const request = (producto_id, cantidad, costo_unitario, reserved, emitted, extra = {}) => ({
  id: producto_id + "-" + cantidad, producto_id, bodega_id: "Coca",
  cantidad: String(cantidad), costo_unitario, cantidad_reservada: reserved,
  cantidad_emitida: emitted, cantidad_pendiente: reserved - emitted, ...extra,
});
const lines = [
  request("5240382550", 12, 58.60, 21, 21),
  request("5240530830", 48, 115.37, 92, 92, { observacion: "Inicial" }),
  request("5240382550", 7, 58.60, 21, 21),
  request("5240382550", 2, 58.60, 21, 21),
  request("5240530830", 44, 111.83, 92, 92, { observacion: "Adicional" }),
  request("X00008372", 1, 1053.09, 25, 13),
  request("X00008372", 12, 1053.09, 25, 13),
  request("X00008372", 12, 1347.96, 25, 13, { id: "extra" }),
  request("LOCT-515.", 1, 25.32, 2, 2),
  request("LOCT-515.", 1, 25.32, 2, 2, { id: "second" }),
  request("LOCT-515.", 1, 25.32, 1, 0, { bodega_id: "Tiputini" }),
];
const groups = groupWorkOrderConsumptions(lines);
assert.deepEqual(groups.map(g => [g.solicitudes.length, g.cantidad_reservada, g.cantidad_emitida, g.cantidad_pendiente, g.subtotal]), [
  [3, 21, 21, 0, 1230.60],
  [2, 92, 92, 0, 10458.28],
  [3, 25, 13, 12, 29865.69],
  [2, 2, 2, 0, 50.64],
  [1, 1, 0, 1, 25.32],
]);
assert.equal(groups[1].observacion, "Inicial | Adicional");
assert.equal(groups[1].costo_unitario, 10458.28 / 92);
assert.equal(groups[1].costos_distintos, true);
assert.equal(groups[2].solicitudes[2], lines[7]);
assert.equal(groups[2].solicitudes[2].cantidad, "12");
assert.equal(groups[2].solicitudes[2].id, "extra");
assert.equal(groupWorkOrderConsumptions([{}, {}]).length, 2);
const [fraction] = groupWorkOrderConsumptions([
  request("oil", 0.1, 10, 0.3, 0.1, { subtotal: "0" }),
  request("oil", 0.2, 12, 0.3, 0.1, { subtotal: "2.4000" }),
]);
assert.equal(fraction.cantidad_pendiente, 0.2);
assert.equal(fraction.subtotal, 2.4);
console.log("Consumos consolidados por material y bodega con detalle individual verificados.");
