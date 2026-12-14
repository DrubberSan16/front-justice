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
