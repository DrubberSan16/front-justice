type Consumption = {
  ajuste_por_material?: boolean;
  cantidad_emitida?: number | string;
  cantidad_pendiente?: number | string;
};

export function consumptionActions(
  row: Consumption, editable: boolean, orderHasIssue: boolean, canAnnul: boolean,
) {
  const byMaterial = row.ajuste_por_material === true;
  const issued = Number(row.cantidad_emitida);
  const enabled = editable && (byMaterial || !orderHasIssue);
  return {
    add: enabled && byMaterial && issued > 0,
    edit: enabled && (issued === 0 || (byMaterial && issued > 0 && Number(row.cantidad_pendiente) > 0)),
    remove: enabled && issued === 0 && (byMaterial || canAnnul),
  };
}

export function requestedConsumptionQuantity(value: string, previous: number, add: boolean) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0.000001 || Number(amount.toFixed(6)) !== amount) return null;
  return add ? Number((previous + amount).toFixed(6)) : amount;
}

// Las entregas se consolidan por producto y bodega. La cantidad editada es de una sola fila.
export function minimumConsumptionQuantity(previous: number, reserved: number, issued: number) {
  return Math.max(0.000001, Number((previous - Math.max(0, reserved - issued)).toFixed(6)));
}

type RequestLine = Record<string, any>;

function numeric(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function groupWorkOrderConsumptions(lines: RequestLine[]) {
  const groups = new Map<string, RequestLine[]>();
  lines.forEach((line, index) => {
    const warehouse = String(line.bodega_id ?? "").trim();
    const product = String(line.producto_id ?? "").trim();
    // No mezclar solicitudes sin identificar aunque sus etiquetas coincidan.
    const key = warehouse && product ? `${warehouse}|${product}` : `line:${index}`;
    const group = groups.get(key);
    if (group) group.push(line);
    else groups.set(key, [line]);
  });

  return Array.from(groups, ([id, solicitudes]) => {
    const first = solicitudes[0]!;
    // La API repite los totales de la OT por material y bodega en cada línea.
    // Solo cantidad y subtotal corresponden a una solicitud individual.
    const quantity = Number(solicitudes.reduce((sum, line) =>
      sum + numeric(line.cantidad ?? line.cantidad_solicitada ?? line.cantidad_reservada), 0).toFixed(6));
    const subtotal = Number(solicitudes.reduce((sum, line) =>
      sum + numeric(line.subtotal ?? numeric(line.cantidad) * numeric(line.costo_unitario)), 0).toFixed(6));
    const issued = numeric(first.cantidad_emitida);
    const mixedCosts = solicitudes.some(line => numeric(line.costo_unitario) !== numeric(first.costo_unitario));
    const notes = solicitudes.map(line => String(line.observacion ?? "").trim()).filter(note => note && note !== "-");
    return {
      id,
      producto_id: first.producto_id,
      bodega_id: first.bodega_id,
      producto_label: first.producto_label || first.producto_nombre || first.material || first.producto_id || "Material",
      bodega_label: first.bodega_label || first.bodega_nombre || "-",
      cantidad_reservada: quantity,
      cantidad_emitida: issued,
      cantidad_pendiente: Math.max(0, Number((quantity - issued).toFixed(6))),
      costo_unitario: mixedCosts && quantity > 0 ? subtotal / quantity : numeric(first.costo_unitario),
      costos_distintos: mixedCosts,
      subtotal,
      observacion: [...new Set(notes)].join(" | ") || "-",
      solicitudes,
    };
  });
}

export type WorkOrderConsumptionGroup = ReturnType<typeof groupWorkOrderConsumptions>[number];
