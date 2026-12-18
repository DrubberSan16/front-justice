<template>
  <v-data-table
    :headers="headers"
    :items="items"
    :loading="loading"
    loading-text="Obteniendo consumos de la orden..."
    :density="preview ? 'compact' : 'comfortable'"
    class="table-enterprise enterprise-table"
    :items-per-page="preview ? 10 : 5"
  >
    <template #item.producto_label="{ item, internalItem, toggleExpand, isExpanded }">
      <div>{{ item.producto_label }}</div>
      <v-btn
        size="small" color="primary" variant="text" class="px-0"
        :prepend-icon="isExpanded(internalItem) ? 'mdi-chevron-up' : 'mdi-chevron-down'"
        :aria-expanded="isExpanded(internalItem)"
        :aria-label="(isExpanded(internalItem) ? 'Ocultar' : 'Ver') + ' solicitudes de ' + item.producto_label"
        @click="toggleExpand(internalItem)"
      >
        {{ item.solicitudes.length }} {{ item.solicitudes.length === 1 ? "solicitud" : "solicitudes" }}
      </v-btn>
    </template>
    <template #item.costo_unitario="{ item }">
      {{ formatNumberForDisplay(item.costo_unitario) }}
      <div v-if="item.costos_distintos" class="text-caption text-medium-emphasis">Promedio ponderado</div>
    </template>
    <template #item.subtotal="{ item }">{{ formatNumberForDisplay(item.subtotal) }}</template>
    <template #item.actions="{ item, internalItem, toggleExpand, isExpanded }">
      <slot v-if="item.solicitudes.length === 1" name="actions" :line="item.solicitudes[0]" />
      <v-btn v-else size="small" variant="text" :aria-expanded="isExpanded(internalItem)" @click="toggleExpand(internalItem)">
        {{ isExpanded(internalItem) ? "Ocultar detalle" : "Ver detalle" }}
      </v-btn>
    </template>
    <template #expanded-row="{ columns, item }">
      <tr>
        <td :colspan="columns.length" class="pa-3 bg-surface-light">
          <v-table density="compact" class="rounded">
            <thead>
              <tr>
                <th>Fecha de solicitud</th>
                <th class="text-right">Cantidad solicitada</th>
                <th v-if="showCosts" class="text-right">Costo unitario</th>
                <th v-if="showCosts" class="text-right">Subtotal</th>
                <th>Observación</th>
                <th v-if="editable && item.solicitudes.length > 1">Acciones</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(line, index) in item.solicitudes" :key="line.id ?? index">
                <td>{{ formatDateTime(line.created_at, "Sin fecha") }}</td>
                <td class="text-right">{{ line.cantidad }}</td>
                <td v-if="showCosts" class="text-right">{{ formatNumberForDisplay(line.costo_unitario) }}</td>
                <td v-if="showCosts" class="text-right">{{ formatNumberForDisplay(line.subtotal) }}</td>
                <td>{{ line.observacion }}</td>
                <td v-if="editable && item.solicitudes.length > 1"><slot name="actions" :line="line" /></td>
              </tr>
            </tbody>
          </v-table>
        </td>
      </tr>
    </template>
    <template #no-data>
      <div class="pa-4 text-medium-emphasis">No hay consumos disponibles para esta orden de trabajo.</div>
    </template>
  </v-data-table>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { formatDateTime } from "@/app/utils/date-time";
import { formatNumberForDisplay } from "@/app/utils/number-format";
import type { WorkOrderConsumptionGroup } from "@/app/utils/work-order-consumption";

const props = defineProps<{
  items: WorkOrderConsumptionGroup[];
  showCosts: boolean;
  loading?: boolean;
  preview?: boolean;
  editable?: boolean;
}>();

const headers = computed(() => [
  { title: "Bodega", key: "bodega_label" },
  { title: "Material", key: "producto_label" },
  { title: "Reservado", key: "cantidad_reservada" },
  { title: "Emitido", key: "cantidad_emitida" },
  { title: "Pendiente", key: "cantidad_pendiente" },
  ...(props.showCosts ? [
    { title: "Costo unitario", key: "costo_unitario" },
    { title: "Subtotal", key: "subtotal" },
  ] : []),
  ...(!props.preview ? [{ title: "Observación", key: "observacion" }] : []),
  ...(props.editable ? [{ title: "Acciones", key: "actions", sortable: false }] : []),
]);
</script>
