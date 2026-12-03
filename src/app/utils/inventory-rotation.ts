import { api } from "@/app/http/api";

export const rotationLevels = {
  ALTA: "Alta",
  MEDIA: "Media",
  BAJA: "Baja",
  SIN_MOVIMIENTO: "Sin movimiento",
  SIN_BASE: "Sin stock promedio",
} as const;

export type RotationLevel = keyof typeof rotationLevels;
export type RotationRange = { desde: string; hasta: string };

export type RotationWarehouse = {
  bodega_id: string;
  codigo: string;
  nombre: string;
  es_chatarra: boolean;
  materiales: number;
  alta_rotacion: number;
  sin_movimiento: number;
  costo_inventario?: number;
  referencias_sin_costo?: number;
};

export type RotationMaterial = {
  bodega_id: string;
  producto_id: string;
  codigo_producto: string;
  producto: string;
  familia_id: string;
  familia: string;
  unidad: string;
  stock_actual: number;
  stock_inicial: number;
  stock_final: number;
  stock_promedio: number;
  unidades_consumidas: number;
  ultimo_movimiento: string | null;
  rotacion: number | null;
  nivel: RotationLevel;
  costo_inventario?: number;
  sin_costo?: boolean;
};

export type RotationSnapshot = RotationRange & {
  fecha_stock: string;
  umbral_alta: number;
  umbral_media: number;
  bodegas: RotationWarehouse[];
  materiales?: RotationMaterial[];
};

export async function loadInventoryRotation(
  range: RotationRange,
  detail: boolean,
  signal: AbortSignal,
): Promise<RotationSnapshot> {
  const { data } = await api.get("/kpi_inventory/kardex/rotacion-inventario", {
    params: { ...range, detalle: detail },
    signal,
  });
  return data.data;
}
