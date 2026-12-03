import { api } from "@/app/http/api";

export type ForecastRange = { desde: string; hasta: string };
export type ForecastHorizon = "15-dias" | "1-mes" | "6-meses";
export type ForecastEquipment = {
  equipo_id: string;
  equipo_codigo: string;
  equipo_nombre: string;
  central_id: string | null;
  central: string;
};
export type ForecastOil = {
  material: string;
  galones_por_cambio: number;
  galones_estimados: number | null;
  costo_por_cambio?: number | null;
  costo_estimado?: number | null;
};
export type ForecastRow = ForecastEquipment & {
  marca: string | null;
  horometro_actual: number | string | null;
  horometro_base: number | null;
  ultima_ot: string | null;
  fecha_ultimo_mantenimiento: string | null;
  frecuencia: number | string | null;
  frecuencia_unidad: string | null;
  horas_restantes: number | null;
  fecha_objetivo: string | null;
  motivo_referencia_estimada: string | null;
  cambios?: number;
  fecha_aproximada?: string;
  ultimo_cambio_en_rango?: string;
  horometro_objetivo_rango?: number;
  estado?: "VENCIDO" | "PROYECTADO";
  motivo?: string;
  galones_ultimo_mantenimiento: number | null;
  galones_por_cambio: number | null;
  galones_estimados: number | null;
  costo_estimado?: number | null;
  ot_aceite: string | null;
  fecha_referencia_aceite: string | null;
  aceites: ForecastOil[];
};
export type ForecastSnapshot = ForecastRange & {
  fecha_calculo: string;
  equipos: ForecastEquipment[];
  filas: ForecastRow[];
};

const DAY_MS = 86_400_000;
export const forecastHorizons = [
  { value: "15-dias", label: "15 días" },
  { value: "1-mes", label: "1 mes" },
  { value: "6-meses", label: "6 meses" },
] as const;

export function forecastRange(desde: string, horizon: ForecastHorizon): ForecastRange {
  const start = new Date(desde + "T00:00:00Z");
  let until = start.getTime() + 14 * DAY_MS;
  if (horizon !== "15-dias") {
    const month = start.getUTCMonth() + (horizon === "1-mes" ? 1 : 6);
    const year = start.getUTCFullYear();
    const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    until = Date.UTC(year, month, Math.min(start.getUTCDate(), last)) - DAY_MS;
  }
  return { desde, hasta: new Date(until).toISOString().slice(0, 10) };
}

export function forecastTotals(rows: ForecastRow[]) {
  return rows.reduce((sum, row) => {
    if (!row.cambios) {
      sum.sinFecha++;
      return sum;
    }
    sum.cambios += row.cambios;
    if (row.galones_estimados == null) sum.sinGalones += row.cambios;
    else sum.galones += row.galones_estimados;
    if (row.costo_estimado == null) sum.sinCosto += row.cambios;
    else sum.costo += row.costo_estimado;
    return sum;
  }, { cambios: 0, galones: 0, costo: 0, sinFecha: 0, sinGalones: 0, sinCosto: 0 });
}

export async function loadOilForecast(range: ForecastRange, signal: AbortSignal): Promise<ForecastSnapshot> {
  const { data } = await api.get("/kpi_maintenance/dashboard-administracion/proyeccion-aceite", { params: range, signal });
  return data.data;
}
