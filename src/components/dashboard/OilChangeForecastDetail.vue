<template>
  <section class="oil-forecast" aria-label="Detalle de proyección de cambios de aceite">
    <form class="oil-forecast__filters" @submit.prevent="applyRange(draft)">
      <v-autocomplete
        v-model="central"
        :items="centralOptions"
        label="Central"
        clearable
        variant="outlined"
        density="comfortable"
        hide-details
      />
      <v-autocomplete
        v-model="equipment"
        :items="equipmentOptions"
        label="Equipo"
        clearable
        variant="outlined"
        density="comfortable"
        hide-details
      />
      <v-text-field v-model="draft.desde" type="date" label="Desde" density="comfortable" variant="outlined" hide-details />
      <v-text-field v-model="draft.hasta" type="date" label="Hasta" density="comfortable" variant="outlined" hide-details />
      <v-btn type="submit" color="primary" :disabled="invalidDates" :loading="loading">Aplicar fechas</v-btn>
    </form>
    <div class="d-flex flex-wrap ga-2 mb-4" role="group" aria-label="Horizontes de proyección">
      <v-btn
        v-for="horizon in forecastHorizons"
        :key="horizon.value"
        variant="tonal"
        @click="applyRange(forecastRange(today, horizon.value))"
      >{{ horizon.label }}</v-btn>
    </div>

    <v-alert v-if="invalidDates" type="warning" density="compact" variant="tonal" class="mb-3">
      Seleccione un rango de fechas válido.
    </v-alert>
    <v-progress-linear v-if="loading" color="primary" indeterminate aria-label="Cargando proyección de aceite" />
    <v-alert v-else-if="failed" type="error" variant="tonal">
      No se pudo cargar la proyección de aceite.
      <template #append>
        <v-btn variant="text" @click="applyRange(range)">Reintentar</v-btn>
      </template>
    </v-alert>
    <template v-else-if="snapshot">
      <div class="oil-forecast__totals" aria-label="Resumen de la proyección">
        <article><span>Cambios estimados</span><strong>{{ count(totals.cambios) }}</strong></article>
        <article>
          <span>Galones estimados con respaldo</span>
          <strong>{{ totals.cambios && totals.sinGalones === totals.cambios ? "—" : qty(totals.galones) }}</strong>
          <small v-if="totals.sinGalones">{{ count(totals.sinGalones) }} cambios con consumo pendiente</small>
        </article>
        <article v-if="showCosts">
          <span>Costo estimado con respaldo</span>
          <strong>{{ totals.cambios && totals.sinCosto === totals.cambios ? "—" : money(totals.costo) }}</strong>
          <small v-if="totals.sinCosto">{{ count(totals.sinCosto) }} cambios con costo pendiente</small>
        </article>
      </div>
      <p class="text-body-2 mb-3">
        Proyección del {{ date(snapshot.desde) }} al {{ date(snapshot.hasta) }}, según el ritmo de operación de los últimos 30 días.
        Los cambios vencidos se cuentan desde hoy. Los galones{{ showCosts ? " y el costo" : "" }} se estiman con el último MPG del equipo que registró entrega de aceite en el Kardex.
      </p>
      <v-switch
        v-if="totals.sinFecha"
        v-model="showPending"
        :label="'Mostrar equipos sin fecha (' + count(totals.sinFecha) + ')'"
        color="primary"
        density="compact"
        hide-details
        class="mb-2"
      />

      <v-data-table
        :headers="headers"
        :items="visibleRows"
        item-value="equipo_id"
        :items-per-page="10"
        :items-per-page-options="[10, 25, 50]"
        no-data-text="No hay cambios de aceite proyectados con estos filtros."
        show-expand
      >
        <template #item.equipo_codigo="{ item }">
          <strong>{{ item.equipo_codigo }}</strong>
          <div>{{ item.equipo_nombre }}</div>
          <small v-if="item.marca">{{ item.marca }}</small>
        </template>
        <template #item.fecha_aproximada="{ item }">
          <template v-if="item.fecha_aproximada">
            {{ date(item.fecha_aproximada) }}
            <small v-if="item.cambios && item.cambios > 1"> – {{ date(item.ultimo_cambio_en_rango) }}</small>
          </template>
          <span v-else>—</span>
        </template>
        <template #item.estado="{ item }">
          <v-chip size="small" :color="item.estado === 'VENCIDO' ? 'warning' : item.estado ? 'primary' : undefined" variant="tonal">
            {{ item.estado === "VENCIDO" ? "Vencido" : item.estado ? "Proyectado" : "Sin fecha" }}
          </v-chip>
          <small v-if="item.motivo" class="d-block">{{ item.motivo }}</small>
        </template>
        <template #item.horometro_actual="{ item }">{{ hours(item.horometro_actual) }}</template>
        <template #item.horometro_objetivo_rango="{ item }">{{ hours(item.horometro_objetivo_rango) }}</template>
        <template #item.horas_restantes="{ item }">
          {{ hours(item.horometro_objetivo_rango == null || item.horometro_actual == null
            ? item.horas_restantes : item.horometro_objetivo_rango - Number(item.horometro_actual)) }}
        </template>
        <template #item.cambios="{ item }">{{ item.cambios ? count(item.cambios) : "—" }}</template>
        <template #item.galones_estimados="{ item }">{{ item.galones_estimados == null ? "—" : qty(item.galones_estimados) }}</template>
        <template v-if="showCosts" #item.costo_estimado="{ item }">{{ item.costo_estimado == null ? "—" : money(item.costo_estimado) }}</template>

        <template #expanded-row="{ columns, item }">
          <tr>
            <td :colspan="columns.length">
              <div class="oil-forecast__equipment">
                <div class="oil-forecast__reference">
                  <div><strong>Último MPG</strong><span>{{ item.ultima_ot || "—" }} · {{ date(item.fecha_ultimo_mantenimiento) }}</span></div>
                  <div><strong>Horómetro base</strong><span>{{ hours(item.horometro_base) }}</span></div>
                  <div><strong>Frecuencia</strong><span>{{ item.frecuencia ? count(item.frecuencia) + " " + (item.frecuencia_unidad || "HORAS").toLowerCase() : "—" }}</span></div>
                  <div><strong>Galones del último MPG</strong><span>{{ item.galones_ultimo_mantenimiento == null ? "—" : qty(item.galones_ultimo_mantenimiento) }}</span></div>
                  <div v-if="item.estado === 'VENCIDO' && item.fecha_objetivo"><strong>Fecha original estimada</strong><span>{{ date(item.fecha_objetivo) }}</span></div>
                  <div><strong>OT usada para estimar aceite</strong><span>{{ item.ot_aceite || "—" }} · {{ date(item.fecha_referencia_aceite) }}</span></div>
                </div>
                <p v-if="item.motivo_referencia_estimada" class="text-caption mt-2">{{ item.motivo_referencia_estimada }}</p>
                <v-table v-if="item.aceites.length" density="compact" class="mt-3">
                  <caption>Detalle por producto</caption>
                  <thead>
                    <tr>
                      <th scope="col">Aceite</th>
                      <th scope="col" class="text-end">Galones por cambio</th>
                      <th scope="col" class="text-end">Galones del rango</th>
                      <th v-if="showCosts" scope="col" class="text-end">Costo por cambio</th>
                      <th v-if="showCosts" scope="col" class="text-end">Costo del rango</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="oil in item.aceites" :key="oil.material">
                      <td>{{ oil.material }}</td>
                      <td class="text-end">{{ qty(oil.galones_por_cambio) }}</td>
                      <td class="text-end">{{ oil.galones_estimados == null ? "—" : qty(oil.galones_estimados) }}</td>
                      <td v-if="showCosts" class="text-end">{{ oil.costo_por_cambio == null ? "—" : money(oil.costo_por_cambio) }}</td>
                      <td v-if="showCosts" class="text-end">{{ oil.costo_estimado == null ? "—" : money(oil.costo_estimado) }}</td>
                    </tr>
                  </tbody>
                </v-table>
                <p v-else class="text-caption mt-2">Este equipo aún no tiene una entrega de aceite registrada en un MPG cerrado.</p>
              </div>
            </td>
          </tr>
        </template>
      </v-data-table>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { formatDateOnly } from "@/app/utils/date-time";
import {
  forecastHorizons,
  forecastRange,
  forecastTotals,
  type ForecastEquipment,
  type ForecastRange,
  type ForecastSnapshot,
} from "@/app/utils/oil-change-forecast";
import {
  formatCountForDisplay as count,
  formatCurrencyForDisplay as money,
  formatNumberForDisplay as qty,
} from "@/app/utils/number-format";

const props = defineProps<{
  today: string;
  range: ForecastRange;
  snapshot: ForecastSnapshot | null;
  loading: boolean;
  failed: boolean;
  showCosts: boolean;
  initialCentral: string | null;
}>();
const emit = defineEmits<{ (event: "apply-range", range: ForecastRange): void }>();
const central = ref<string | null>(props.initialCentral);
const equipment = ref<string | null>(null);
const showPending = ref(false);
const draft = ref<ForecastRange>({ ...props.range });
const invalidDates = computed(() => !draft.value.desde || !draft.value.hasta || draft.value.desde > draft.value.hasta);
const date = (value: unknown) => formatDateOnly(value, "—");
const hours = (value: unknown) => value == null ? "—" : count(value);
const centralKey = (row: ForecastEquipment) => row.central_id ?? "sin-central";
const catalog = computed(() => props.snapshot?.equipos ?? []);
const centralOptions = computed(() => [...new Map(catalog.value.map(row => [centralKey(row), row.central]))]
  .map(([value, title]) => ({ value, title })).sort((a, b) => a.title.localeCompare(b.title, "es")));
const equipmentOptions = computed(() => catalog.value
  .filter(row => !central.value || centralKey(row) === central.value)
  .map(row => ({ value: row.equipo_id, title: [row.equipo_codigo, row.equipo_nombre].join(" · ") })));
watch(() => props.range, range => { draft.value = { ...range }; });
watch([() => props.snapshot, central], () => {
  if (!props.snapshot) return;
  if (central.value && !centralOptions.value.some(option => option.value === central.value)) central.value = null;
  if (equipment.value && !equipmentOptions.value.some(option => option.value === equipment.value)) equipment.value = null;
});
const filteredRows = computed(() => (props.snapshot?.filas ?? []).filter(row =>
  (!central.value || centralKey(row) === central.value) &&
  (!equipment.value || row.equipo_id === equipment.value),
));
const totals = computed(() => forecastTotals(filteredRows.value));
const visibleRows = computed(() => filteredRows.value
  .filter(row => row.cambios || showPending.value)
  .sort((a, b) => (a.fecha_aproximada ?? "9999").localeCompare(b.fecha_aproximada ?? "9999") ||
    a.equipo_codigo.localeCompare(b.equipo_codigo, "es")));
const headers = computed(() => [
  { title: "Equipo", key: "equipo_codigo" },
  { title: "Central", key: "central" },
  { title: "Fecha aproximada", key: "fecha_aproximada" },
  { title: "Estado", key: "estado" },
  { title: "Horómetro actual", key: "horometro_actual", align: "end" as const },
  { title: "Próximo objetivo", key: "horometro_objetivo_rango", align: "end" as const },
  { title: "Horas restantes", key: "horas_restantes", align: "end" as const, sortable: false },
  { title: "Cambios", key: "cambios", align: "end" as const },
  { title: "Galones estimados", key: "galones_estimados", align: "end" as const },
  ...(props.showCosts ? [{ title: "Costo estimado", key: "costo_estimado", align: "end" as const }] : []),
]);

function applyRange(range: ForecastRange) {
  if (range.desde && range.hasta && range.desde <= range.hasta) emit("apply-range", { ...range });
}
</script>

<style scoped>
.oil-forecast__filters,
.oil-forecast__totals,
.oil-forecast__reference {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(180px, 100%), 1fr));
  gap: 12px;
  margin-bottom: 16px;
}
.oil-forecast__filters { align-items: center; }
.oil-forecast__totals article {
  display: grid;
  gap: 4px;
  border: 1px solid rgba(var(--v-theme-primary), 0.22);
  border-radius: 14px;
  background: rgba(var(--v-theme-primary), 0.06);
  padding: 12px 16px;
}
.oil-forecast__totals strong { font-size: 1.3rem; font-variant-numeric: tabular-nums; }
.oil-forecast__equipment { padding: 14px 0; }
.oil-forecast__reference > div { display: grid; gap: 2px; }
.oil-forecast__equipment caption { text-align: start; padding-block: 6px; font-weight: 600; }
</style>
