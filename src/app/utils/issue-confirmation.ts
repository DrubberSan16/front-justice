type IssueApi = {
  get: (url: string) => Promise<{ data: any }>;
  post: (url: string) => Promise<{ data: any }>;
};

export function uncertainWrite(error: any) {
  const status = error?.response?.status;
  return status === 499 || status === 408 || status >= 500 ||
    (!status && (error?.isAxiosError || error?.code === "ERR_CANCELED" ||
      error?.name === "AbortError" || error?.code === "ECONNABORTED"));
}

export function issueErrorMessage(error: any): string {
  const data = error?.response?.data;
  switch (data?.code) {
    case "ISSUE_SCHEDULE_REQUIRED": return "Vincula una programación a la OT antes de confirmar el egreso.";
    case "ISSUE_MOVEMENT_REQUIRED": return "Registra una salida de bodega vigente antes de confirmar.";
    case "ISSUE_QUANTITY_REQUIRED": return "Registra una cantidad entregada mayor que cero en al menos un material.";
  }
  if (uncertainWrite(error)) return "La conexión se interrumpió. Conservamos el borrador. Al reintentar se verificará primero el estado de la OT.";
  return data?.message || error?.message || "No se pudo generar el egreso de bodega.";
}

export async function confirmOrReadIssue(api: IssueApi, id: string) {
  const path = "/kpi_maintenance/work-orders/" + id;
  const documents = path + "/issue-documents";
  async function confirmed() {
    const { data } = await api.get(path);
    const order = data?.data ?? data;
    if (!order?.id || String(order.id) !== id || !order.status_workflow) {
      throw new Error("No se pudo verificar la OT. No se envió otra confirmación.");
    }
    const state = String(order.status_workflow).toUpperCase();
    const ids = order.valor_json?.execution_start?.issue_document_ids;
    return state === "CLOSED" || (state === "IN_PROGRESS" &&
      (order.issue_confirmed === true || (Array.isArray(ids) && ids.some(Boolean))));
  }
  if (await confirmed()) return api.get(documents);
  try {
    return await api.post(documents + "/confirm");
  } catch (error) {
    if (!uncertainWrite(error)) throw error;
    if (await confirmed()) return api.get(documents);
    throw error;
  }
}
