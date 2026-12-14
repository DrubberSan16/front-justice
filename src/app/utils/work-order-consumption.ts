type Consumption = {
  ajuste_por_material?: boolean;
  cantidad_emitida?: number | string;
};

export function consumptionActions(
  row: Consumption, editable: boolean, orderHasIssue: boolean, canAnnul: boolean,
) {
  const byMaterial = row.ajuste_por_material === true;
  const issued = Number(row.cantidad_emitida);
  const enabled = editable && (byMaterial || !orderHasIssue);
  return {
    add: enabled && byMaterial && issued > 0,
    edit: enabled && issued === 0,
    remove: enabled && issued === 0 && (byMaterial || canAnnul),
  };
}

export function requestedConsumptionQuantity(value: string, previous: number, add: boolean) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0.000001 || Number(amount.toFixed(6)) !== amount) return null;
  return add ? Number((previous + amount).toFixed(6)) : amount;
}
