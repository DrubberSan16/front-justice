<template>
  <section class="rotation" aria-label="Detalle de rotación de inventario">
    <v-progress-linear v-if="loading" indeterminate color="primary" aria-label="Cargando rotación de inventario" />
    <v-alert v-else-if="error" type="error" variant="tonal">
      No se pudo cargar la rotación de inventario.
      <template #append>
        <v-btn variant="text" @click="reload++">Reintentar</v-btn>
      </template>
    </v-alert>

    <template v-else-if="data">
      <div class="rotation__intro">
        <p>
          Consumo del {{ date(data.desde) }} al {{ date(data.hasta) }} ·
          {{ showCosts ? "Stock y valoración" : "Stock actual" }} al {{ date(data.fecha_stock) }}.
        </p>
        <v-autocomplete
          v-model="warehouseId"
          :items="warehouseOptions"
          label="Bodega"
          placeholder="Todas las bodegas"
          clearable
          variant="outlined"
          density="comfortable"
          hide-details
        />
      </div>

      <div class="rotation__scores">
        <button
          v-for="item in scoreCards"
          :key="item.label"
          type="button"
          class="rotation__score"
          @click="showRows(item.level, null, item.sort)"
        >
          <span>{{ item.label }}</span>
          <strong>{{ item.value }}</strong>
          <small>{{ item.caption }}</small>
        </button>
      </div>

      <p v-if="showCosts && totals.referencias_sin_costo" class="text-caption mb-4">
        {{ count(totals.referencias_sin_costo) }} referencias con stock tienen costo pendiente. El valor mostrado incluye las referencias con costo registrado.
      </p>

      <v-table v-if="!warehouseId && data.bodegas.length" density="compact" class="rotation__warehouse-table mb-4">
        <caption>Saldos e indicadores por bodega</caption>
        <thead>
          <tr>
            <th scope="col">Bodega</th>
            <th scope="col" class="text-end">Materiales</th>
            <th scope="col" class="text-end">Alta rotación</th>
            <th scope="col" class="text-end">Sin movimiento</th>
            <th v-if="showCosts" scope="col" class="text-end">Valor del inventario</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="warehouse in data.bodegas" :key="warehouse.bodega_id">
            <td>
              <v-btn variant="text" color="primary" class="rotation__warehouse-button" @click="selectWarehouse(warehouse.bodega_id)">
                {{ warehouse.codigo }} · {{ warehouse.nombre }}
              </v-btn>
              <v-chip v-if="warehouse.es_chatarra" size="small" color="warning" variant="tonal">Chatarra</v-chip>
            </td>
            <td class="text-end">{{ count(warehouse.materiales) }}</td>
            <td class="text-end">{{ count(warehouse.alta_rotacion) }}</td>
            <td class="text-end">{{ count(warehouse.sin_movimiento) }}</td>
            <td v-if="showCosts" class="text-end">{{ money(warehouse.costo_inventario) || "—" }}</td>
          </tr>
        </tbody>
      </v-table>

      <div class="rotation__charts">
        <KpiInsightCard
          title="Alta rotación por familia"
          icon="mdi-chart-donut"
          variant="donut"
          :value="count(totals.alta_rotacion)"
          value-caption="referencias"
          :points="familyPoints"
          empty-text="Sin referencias de alta rotación."
          show-share
          interactive
          @point="showRows('ALTA', $event.key ?? null)"
        />
        <KpiInsightCard
          v-if="showCosts"
          title="Valor de inventario por clasificación"
          icon="mdi-chart-bar"
          :value="money(totals.costo_inventario)"
          :points="valuePoints"
          empty-text="Sin valor de inventario para graficar."
          interactive
          @point="showValueClass($event.key)"
        />
      </div>

      <div ref="tableHeading" tabindex="-1" class="rotation__table-heading">
        <h3>Detalle de materiales</h3>
        <p>
          Rotación = unidades consumidas ÷ stock promedio ponderado del período.
          Alta desde {{ quantity(data.umbral_alta) }} y media desde {{ quantity(data.umbral_media) }}.
          Las transferencias, los envíos a chatarra y las anulaciones quedan fuera del consumo.
        </p>
      </div>
      <div class="rotation__filters">
        <v-autocomplete
          v-model="familyId"
          :items="familyOptions"
          label="Familia"
          clearable
          variant="outlined"
          density="comfortable"
          hide-details
        />
        <v-select
          v-model="level"
          :items="levelOptions"
          label="Clasificación"
          clearable
          variant="outlined"
          density="comfortable"
          hide-details
        />
        <v-text-field v-model="search" label="Buscar material" clearable variant="outlined" density="comfortable" hide-details />
      </div>
      <v-data-table
        v-model:page="page"
        v-model:sort-by="sortBy"
        :headers="headers"
        :items="filteredRows"
        :item-value="materialKey"
        :items-per-page="10"
        :items-per-page-options="[10, 25, 50]"
        no-data-text="No hay materiales con estos filtros."
        class="rotation__materials"
      >
        <template #item.producto="{ item }">
          <strong>{{ item.codigo_producto }}</strong><br />
          {{ item.producto }}
        </template>
        <template #item.bodega="{ item }">
          {{ warehouseById.get(item.bodega_id)?.codigo }}
          <v-chip v-if="warehouseById.get(item.bodega_id)?.es_chatarra" size="x-small" color="warning" variant="tonal">Chatarra</v-chip>
        </template>
        <template #item.nivel="{ item }">
          <v-chip size="small" variant="tonal" :color="item.nivel === 'ALTA' ? 'success' : undefined">
            {{ rotationLevels[item.nivel] }}
          </v-chip>
        </template>
        <template #item.rotacion="{ item }">{{ item.rotacion == null ? "—" : quantity(item.rotacion, 3) + "×" }}</template>
        <template #item.unidades_consumidas="{ item }">{{ quantity(item.unidades_consumidas) }} {{ item.unidad }}</template>
        <template #item.stock_promedio="{ item }">{{ quantity(item.stock_promedio) }}</template>
        <template #item.stock_final="{ item }">{{ quantity(item.stock_final) }}</template>
        <template #item.stock_actual="{ item }">{{ quantity(item.stock_actual) }}</template>
        <template v-if="showCosts" #item.costo_inventario="{ item }">
          {{ item.sin_costo ? "Costo pendiente" : money(item.costo_inventario) || "—" }}
        </template>
        <template #item.ultimo_movimiento="{ item }">{{ item.ultimo_movimiento ? date(item.ultimo_movimiento) : "—" }}</template>
      </v-data-table>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { useBranchScopeStore } from "@/app/stores/branch-scope.store";
import {
  loadInventoryRotation,
  rotationLevels,
  type RotationLevel,
  type RotationMaterial,
  type RotationRange,
  type RotationSnapshot,
} from "@/app/utils/inventory-rotation";
import {
  formatCountForDisplay as count,
  formatCurrencyForDisplay as money,
  formatNumberForDisplay as quantity,
} from "@/app/utils/number-format";
import { formatDateOnly as date } from "@/app/utils/date-time";
import KpiInsightCard from "@/components/dashboard/KpiInsightCard.vue";

const props = defineProps<{ range: RotationRange; initialWarehouse: string | null; showCosts: boolean }>();
const branchScope = useBranchScopeStore();
const data = ref<RotationSnapshot | null>(null);
const loading = ref(false);
const error = ref(false);
const reload = ref(0);
const warehouseId = ref<string | null>(props.initialWarehouse);
const familyId = ref<string | null>(null);
const level = ref<RotationLevel | null>(null);
const search = ref<string | null>("");
const page = ref(1);
const tableHeading = ref<HTMLElement | null>(null);
type SortKey = "rotacion" | "costo_inventario";
const sortBy = ref<{ key: SortKey; order: "desc" }[]>([{ key: "rotacion", order: "desc" }]);

watch(
  [() => props.range, () => branchScope.effectiveSelectedSucursalId, reload],
  async ([range], _, onCleanup) => {
    const request = new AbortController();
    onCleanup(() => request.abort());
    data.value = null;
    error.value = false;
    loading.value = true;
    try {
      const result = await loadInventoryRotation(range, true, request.signal);
      if (request.signal.aborted) return;
      if (!result.bodegas.some(item => item.bodega_id === warehouseId.value)) warehouseId.value = null;
      data.value = result;
    } catch {
      if (!request.signal.aborted) error.value = true;
    } finally {
      if (!request.signal.aborted) loading.value = false;
    }
  },
  { immediate: true },
);
watch([warehouseId, familyId, level, search], () => { page.value = 1; });
watch(warehouseId, () => { familyId.value = null; });

const warehouseById = computed(() => new Map(data.value?.bodegas.map(item => [item.bodega_id, item])));
const warehouseOptions = computed(() => (data.value?.bodegas ?? []).map(item => ({
  title: [item.codigo, item.nombre].join(" · "),
  value: item.bodega_id,
})));
const warehouseRows = computed(() => (data.value?.materiales ?? []).filter(
  item => !warehouseId.value || item.bodega_id === warehouseId.value,
));
const totals = computed(() => {
  const rows = warehouseId.value ? [warehouseById.value.get(warehouseId.value)] : data.value?.bodegas ?? [];
  return rows.reduce((sum, item) => ({
    materiales: sum.materiales + (item?.materiales ?? 0),
    costo_inventario: sum.costo_inventario + (item?.costo_inventario ?? 0),
    alta_rotacion: sum.alta_rotacion + (item?.alta_rotacion ?? 0),
    sin_movimiento: sum.sin_movimiento + (item?.sin_movimiento ?? 0),
    referencias_sin_costo: sum.referencias_sin_costo + (item?.referencias_sin_costo ?? 0),
  }), { materiales: 0, costo_inventario: 0, alta_rotacion: 0, sin_movimiento: 0, referencias_sin_costo: 0 });
});

const scoreCards = computed<{ label: string; value: string; caption: string; level: RotationLevel | null; sort: SortKey }[]>(() => [
  { label: "Materiales registrados", value: count(totals.value.materiales), caption: "Referencias por bodega", level: null, sort: "rotacion" },
  { label: "Alta rotación", value: count(totals.value.alta_rotacion), caption: "Referencias en el período", level: "ALTA", sort: "rotacion" },
  { label: "Sin movimiento", value: count(totals.value.sin_movimiento), caption: "Un año al cierre del período", level: "SIN_MOVIMIENTO", sort: "rotacion" },
  ...(props.showCosts ? [{
    label: "Valor del inventario",
    value: money(totals.value.costo_inventario),
    caption: "Stock actual valorizado",
    level: null,
    sort: "costo_inventario" as const,
  }] : []),
]);

const levelOptions = (Object.keys(rotationLevels) as RotationLevel[]).map(value => ({ value, title: rotationLevels[value] }));
const familyOptions = computed(() => [...new Map(warehouseRows.value.map(item => [item.familia_id, item.familia]))]
  .map(([value, title]) => ({ value, title })).sort((a, b) => a.title.localeCompare(b.title, "es")));
const familyPoints = computed(() => {
  const high = new Map<string, number>();
  for (const row of warehouseRows.value) {
    if (row.nivel === "ALTA") high.set(row.familia_id, (high.get(row.familia_id) ?? 0) + 1);
  }
  return familyOptions.value
    .filter(item => high.has(item.value))
    .map(item => ({ key: item.value, label: item.title, value: high.get(item.value)!, valueLabel: count(high.get(item.value)) }))
    .sort((a, b) => b.value - a.value);
});
const valuePoints = computed(() => {
  const values = new Map<RotationLevel, number>();
  for (const row of warehouseRows.value) {
    values.set(row.nivel, (values.get(row.nivel) ?? 0) + (row.costo_inventario ?? 0));
  }
  return levelOptions
    .filter(item => (values.get(item.value) ?? 0) > 0)
    .map(item => ({ key: item.value, label: item.title, value: values.get(item.value)!, valueLabel: money(values.get(item.value)) }));
});

const filteredRows = computed(() => {
  const term = search.value?.trim().toLocaleLowerCase("es") || "";
  return warehouseRows.value.filter(item =>
    (familyId.value == null || item.familia_id === familyId.value) &&
    (level.value == null || item.nivel === level.value) &&
    [item.codigo_producto, item.producto].some(value => value.toLocaleLowerCase("es").includes(term)),
  );
});
const materialKey = (item: RotationMaterial) => [item.bodega_id, item.producto_id].join("/");
const headers = computed(() => [
  { title: "Material", key: "producto" },
  { title: "Bodega", key: "bodega", sortable: false },
  { title: "Familia", key: "familia" },
  { title: "Clasificación", key: "nivel" },
  { title: "Rotación", key: "rotacion", align: "end" as const },
  { title: "Consumo", key: "unidades_consumidas", align: "end" as const },
  { title: "Stock promedio", key: "stock_promedio", align: "end" as const },
  { title: "Stock al cierre", key: "stock_final", align: "end" as const },
  { title: "Stock actual", key: "stock_actual", align: "end" as const },
  ...(props.showCosts ? [{ title: "Valor actual", key: "costo_inventario", align: "end" as const }] : []),
  { title: "Último movimiento", key: "ultimo_movimiento" },
]);

function selectWarehouse(id: string) {
  warehouseId.value = id;
  showRows(null);
}

function showRows(nextLevel: RotationLevel | null, nextFamily: string | null = null, sort: SortKey = "rotacion") {
  level.value = nextLevel;
  familyId.value = nextFamily;
  search.value = "";
  sortBy.value = [{ key: sort, order: "desc" }];
  page.value = 1;
  void nextTick(() => tableHeading.value?.focus());
}

function showValueClass(key?: string) {
  const selected = levelOptions.find(option => option.value === key)?.value;
  if (selected) showRows(selected, null, "costo_inventario");
}
</script>

<style scoped>
.rotation__intro,
.rotation__filters,
.rotation__scores,
.rotation__charts {
  display: grid;
  gap: 12px;
  margin-bottom: 16px;
  grid-template-columns: repeat(auto-fit, minmax(min(220px, 100%), 1fr));
}
.rotation__intro { align-items: center; margin-top: 4px; }
.rotation__score {
  display: grid;
  gap: 4px;
  text-align: start;
  color: rgb(var(--v-theme-on-surface));
  background: rgba(var(--v-theme-primary), 0.06);
  border: 1px solid rgba(var(--v-theme-primary), 0.22);
  border-radius: 14px;
  padding: 12px 16px;
}
.rotation__score:hover { background: rgba(var(--v-theme-primary), 0.12); }
.rotation__score:focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: 2px; }
.rotation__score strong { font-size: 1.35rem; font-variant-numeric: tabular-nums; }
.rotation__warehouse-table caption { text-align: start; font-weight: 600; margin: 8px 0; }
.rotation__warehouse-button { min-height: 40px; }
.rotation__table-heading { margin: 20px 0 12px; scroll-margin-block-start: 12px; }
.rotation__table-heading p { margin-top: 4px; }
.rotation__materials :deep(td:not(:first-child)),
.rotation__warehouse-table :deep(td:not(:first-child)) { white-space: nowrap; }
.rotation__materials :deep(td:first-child) { min-width: 210px; }
</style>
