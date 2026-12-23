<template>
  <v-alert v-if="!canRead" type="warning" variant="tonal">
    No tienes permisos para visualizar este módulo.
  </v-alert>

  <v-card v-else rounded="xl" class="pa-4 enterprise-surface">
    <div class="responsive-header mb-4">
      <div>
        <div class="text-h6 font-weight-bold">Órdenes de compra</div>
        <div class="text-body-2 text-medium-emphasis">
          Genera órdenes de compra y envía sus materiales por default a la bodega marcada para compras.
        </div>
      </div>
      <div class="d-flex flex-wrap" style="gap: 8px;">
        <v-chip v-if="defaultWarehouseLabel" color="info" variant="tonal" prepend-icon="mdi-warehouse">
          {{ defaultWarehouseLabel }}
        </v-chip>
        <MassPurgeButton endpoint="/kpi_inventory/ordenes-compra/purge-all" module-title="Ordenes de compra"
          @purged="hydrateView" />
        <v-btn variant="text" prepend-icon="mdi-refresh" :loading="loading" @click="hydrateView(); refreshDrafts()">
          Recargar
        </v-btn>
        <v-btn v-if="canCreate" color="primary" prepend-icon="mdi-plus" :disabled="loading || opening" @click="openCreate">
          Nueva orden
        </v-btn>
      </div>
    </div>

    <section v-if="canCreate || canEdit" class="drafts mb-4" aria-label="Borradores de compra">
      <div class="d-flex align-center flex-wrap ga-2">
        <v-icon icon="mdi-file-document-edit-outline" color="primary" />
        <h2 class="text-subtitle-1 font-weight-bold">Borradores</h2>
        <v-chip size="small" color="primary">{{ drafts.length }}</v-chip>
        <v-progress-circular v-if="loadingDrafts" indeterminate size="16" width="2" />
        <span v-else-if="!drafts.length && !unavailable" class="text-body-2 text-medium-emphasis">
          Aquí podrás retomar tus órdenes sin emitir.
        </span>
      </div>
      <v-alert v-if="unavailable" class="mt-2" type="warning" density="compact" variant="tonal">
        No se pudieron consultar los borradores del servidor.
        <v-btn size="small" variant="text" @click="refreshDrafts">Reintentar</v-btn>
      </v-alert>
      <div v-for="row in drafts" :key="row.id" class="draft-row">
        <div class="flex-grow-1">
          <div class="text-body-2 font-weight-bold">
            {{ row.data.editingId ? 'Edición de ' + row.data.form.codigo + ' · ' : '' }}{{ draftSupplier(row) }}
          </div>
          <div class="text-caption text-medium-emphasis">
            {{ draftMaterials(row) }}
            · {{ formatDateTime(row.updatedAt) }}
            <span v-if="row.volatile" class="text-error"> · Sin respaldo local</span>
            <span v-else-if="row.conflict" class="text-warning"> · Copia en conflicto</span>
            <span v-else-if="row.pending" class="text-warning"> · En este dispositivo · Pendiente de sincronizar</span>
          </div>
        </div>
        <v-btn variant="text" color="error" size="small" :disabled="opening || writing || loadingDrafts"
          @click="discarding = row">Descartar</v-btn>
        <v-btn variant="tonal" color="primary" prepend-icon="mdi-pencil" :disabled="opening || loadingDrafts"
          @click="resumeDraft(row)">Continuar</v-btn>
      </div>
    </section>

    <v-row dense class="mb-2">
      <v-col cols="12" md="4">
        <v-text-field v-model="search" label="Buscar por código, proveedor o referencia" variant="outlined"
          density="compact" prepend-inner-icon="mdi-magnify" clearable />
      </v-col>
      <v-col cols="12" sm="6" md="4">
        <v-autocomplete v-model="supplierFilter" :items="supplierOptions" item-title="title" item-value="value"
          label="Proveedor" variant="outlined" density="compact" clearable />
      </v-col>
      <v-col cols="12" sm="6" md="4">
        <v-autocomplete v-model="warehouseFilter" :items="warehouseOptions" item-title="title" item-value="value"
          label="Bodega destino" variant="outlined" density="compact" clearable />
      </v-col>
      <v-col cols="12" sm="6" md="3">
        <v-select v-model="statusFilter" :items="purchaseStatusOptions" label="Estado" variant="outlined"
          density="compact" clearable />
      </v-col>
      <v-col cols="12" sm="6" md="3">
        <v-text-field v-model="dateFromFilter" type="date" label="Desde" variant="outlined" density="compact"
          clearable />
      </v-col>
      <v-col cols="12" sm="6" md="3">
        <v-text-field v-model="dateToFilter" type="date" label="Hasta" variant="outlined" density="compact" clearable />
      </v-col>
      <v-col v-if="canSeeAnnulled" cols="12" sm="6" md="3" class="d-flex align-center">
        <v-checkbox v-model="includeAnnulled" density="compact" hide-details color="error"
          label="Ver órdenes anuladas" @update:model-value="applyFilters" />
      </v-col>
      <v-col cols="12" md="3" class="d-flex align-center justify-end" style="gap: 8px; flex-wrap: wrap;">
        <v-btn variant="tonal" prepend-icon="mdi-filter-check" :loading="loading" @click="applyFilters">Aplicar</v-btn>
        <v-btn variant="text" prepend-icon="mdi-filter-off" :disabled="!hasActiveFilters"
          @click="clearFilters">Limpiar</v-btn>
      </v-col>
    </v-row>

    <v-data-table-server :headers="headers" :items="tableRows" :items-length="serverTotalItems" :loading="loading"
      loading-text="Obteniendo órdenes de compra..." :items-per-page="serverItemsPerPage" :page="serverPage"
      class="elevation-0 enterprise-table" @update:options="handleServerOptionsUpdate">
      <template #item.estado="{ item }">
        <div class="d-flex flex-column" style="gap: 3px; min-width: 180px;">
          <v-chip size="small" variant="tonal" :color="orderStateColor(item.estado)">
            {{ item.estado }}
          </v-chip>
          <span v-if="isAnnulled(item)" class="text-caption text-medium-emphasis">
            Anulada por {{ item.anulado_por || item.updated_by || "SYSTEM" }} ·
            {{ formatDateTime(item.anulado_at || item.updated_at, "-") }}
          </span>
        </div>
      </template>

      <template v-if="canViewCosts" #item.total="{ item }">
        {{ formatCurrency(item.total) }}
      </template>

      <template #item.tiene_transferencia="{ item }">
        <div class="d-flex flex-column" style="gap: 4px">
          <v-chip size="small" variant="tonal" :color="item.tiene_transferencia ? 'info' : 'warning'">
            {{ item.tiene_transferencia ? item.transferencia_codigo || "Traslado registrado" : "Sin traslado" }}
          </v-chip>
          <span v-if="item.transferencia_estado" class="text-caption">{{ transferStateLabel(item.transferencia_estado) }}</span>
        </div>
      </template>

      <template #item.actions="{ item }">
        <v-menu location="bottom end">
          <template #activator="{ props }">
            <v-btn
              v-bind="props"
              size="small"
              variant="tonal"
              color="primary"
              append-icon="mdi-chevron-down"
              :aria-label="`Acciones de la orden de compra ${item.codigo}`"
            >
              Acciones
            </v-btn>
          </template>

          <v-list density="compact" min-width="240">
            <v-list-item
              v-if="canPreviewOrderPdf"
              prepend-icon="mdi-file-pdf-box"
              title="Ver / descargar PDF"
              @click="downloadPdf(item)"
            />
            <v-list-item
              v-if="canEditOrder(item)"
              prepend-icon="mdi-pencil"
              title="Editar"
              @click="openEdit(item)"
            />
            <v-list-item
              v-if="canAnnulOrder(item)"
              prepend-icon="mdi-cancel"
              title="Anular"
              base-color="error"
              @click="openDelete(item)"
            />
            <v-list-item
              v-if="!hasOrderActions(item)"
              prepend-icon="mdi-information-outline"
              title="Sin acciones disponibles"
              disabled
            />
          </v-list>
        </v-menu>
      </template>
    </v-data-table-server>
  </v-card>

  <v-dialog :model-value="!!discarding" max-width="460" :persistent="saving"
    @update:model-value="!$event && (discarding = null)">
    <v-card rounded="xl" title="Descartar borrador">
      <v-card-text>
        ¿Eliminar {{ discarding?.conflict ? 'esta copia local' : 'este borrador' }}?
        Las órdenes emitidas se conservarán.
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn :disabled="saving" @click="discarding = null">Cancelar</v-btn>
        <v-btn color="error" :loading="saving" @click="confirmDiscard">Descartar borrador</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>

  <v-dialog v-model="dialog" persistent :fullscreen="isDialogFullscreen" :max-width="isDialogFullscreen ? undefined : 1440">
    <v-card rounded="xl" class="enterprise-dialog">
      <v-card-title class="d-flex align-center flex-wrap ga-2 text-subtitle-1 font-weight-bold">
        <span>{{ editingId ? "Editar orden de compra" : "Nueva orden de compra" }}</span>
        <v-spacer />
        <span class="draft-status text-caption" role="status"
          :class="active?.pending ? 'text-warning' : 'text-medium-emphasis'">
          {{ draftStatus }}
        </span>
      </v-card-title>
      <v-divider />
      <v-card-text class="pt-4 section-surface" :inert="saving">
        <v-alert v-if="active?.conflict" type="warning" variant="tonal" class="mb-4">
          Otra sesión cambió o cerró este borrador. Revisa las órdenes emitidas antes de continuar.
          Puedes conservar estos cambios como una copia independiente.
          <v-btn variant="outlined" size="small" @click="copyDraft">Crear copia</v-btn>
        </v-alert>
        <v-row dense>
          <v-col cols="12" md="3">
            <v-text-field v-model="form.codigo" readonly label="Código" variant="outlined"
              :hint="editingId ? '' : 'El código definitivo se asigna al emitir.'" persistent-hint />
          </v-col>
          <v-col cols="12" md="3">
            <v-text-field v-model="form.fecha_emision" type="date" label="Fecha de emisión" variant="outlined" />
          </v-col>
          <v-col cols="12" md="3">
            <v-text-field v-model="form.fecha_requerida" type="date" label="Fecha requerida" variant="outlined" />
          </v-col>
          <v-col cols="12" md="3">
            <v-autocomplete v-model="form.proveedor_id" :items="supplierOptions" item-title="title" item-value="value"
              label="Proveedor" variant="outlined" clearable />
          </v-col>
          <v-col cols="12" md="4">
            <v-select v-model="form.bodega_destino_id" :items="warehouseOptions" item-title="title" item-value="value"
              label="Bodega destino" variant="outlined" />
          </v-col>
          <v-col cols="12" md="4">
            <v-text-field v-model="form.vendedor" label="Vendedor / sede emisora" variant="outlined" />
          </v-col>
          <v-col cols="12" md="4">
            <v-text-field v-model="form.condicion_pago" label="Condición de pago" variant="outlined" />
          </v-col>
          <v-col cols="12" md="4">
            <v-text-field v-model="form.referencia" readonly label="Referencia" variant="outlined"
              :hint="editingId ? '' : 'La referencia definitiva se asigna al emitir.'" persistent-hint />
          </v-col>
          <v-col cols="12" md="2">
            <v-text-field v-model="form.moneda" label="Moneda" variant="outlined" />
          </v-col>
          <v-col cols="12" md="2">
            <v-text-field v-model="form.tipo_cambio" label="Tipo de cambio" type="number" min="0" step="0.0001"
              variant="outlined" />
          </v-col>
          <v-col cols="12">
            <v-textarea v-model="form.observacion" label="Observación" variant="outlined" rows="2" auto-grow />
          </v-col>
        </v-row>

        <div class="d-flex align-center justify-space-between mt-4 mb-2" style="gap: 8px; flex-wrap: wrap;">
          <div>
            <div class="text-subtitle-1 font-weight-bold">Materiales de la orden</div>
            <div class="text-body-2 text-medium-emphasis">
              Los materiales se asociarán a la bodega destino seleccionada.
            </div>
          </div>
          <div class="d-flex align-center flex-wrap" style="gap: 8px;">
            <v-btn
              variant="text"
              prepend-icon="mdi-refresh"
              :loading="isRefreshingProducts"
              :disabled="saving"
              @click="refreshCatalogProducts"
            >
              Actualizar materiales
            </v-btn>
            <v-btn color="primary" variant="tonal" prepend-icon="mdi-plus" @click="addDetail">
              Agregar material
            </v-btn>
          </div>
        </div>

        <div class="order-details-table">
          <table class="details-table">
            <thead>
              <tr>
                <th class="material-column">Material</th>
                <th class="compact-column">Cant.</th>
                <th v-if="canViewCosts" class="compact-column">Costo unitario</th>
                <th v-if="canViewCosts" class="compact-column">Desc.</th>
                <th v-if="canViewCosts" class="compact-column">% Desc.</th>
                <th v-if="canViewCosts" class="compact-column">IVA %</th>
                <th v-if="canViewCosts" class="total-column">Total</th>
                <th class="observation-column">Obs.</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="detail in form.detalles" :key="detail.local_id">
                <td class="material-column">
                  <v-autocomplete
                    v-model="detail.producto_id"
                    :items="optionsForDetail(detail)"
                    @update:focused="focusProduct(detail.local_id, $event)"
                    item-title="title"
                    item-value="value"
                    label="Material"
                    variant="outlined"
                    density="comfortable"
                    hide-details
                    :loading="isRefreshingProducts"
                    :disabled="isRefreshingProducts"
                    no-data-text="No hay materiales registrados"
                    @update:model-value="handleDetailProductChange(detail)"
                  />
                </td>
                <td class="compact-column">
                  <v-text-field v-model="detail.cantidad" type="number" min="0" step="0.0001" variant="outlined"
                    hide-details />
                </td>
                <td v-if="canViewCosts" class="compact-column">
                  <v-text-field v-model="detail.costo_unitario" type="number" min="0" step="0.0001" variant="outlined"
                    hide-details />
                </td>
                <td v-if="canViewCosts" class="compact-column">
                  <v-text-field v-model="detail.descuento" type="number" min="0" step="0.0001" variant="outlined"
                    hide-details />
                </td>
                <td v-if="canViewCosts" class="compact-column">
                  <v-text-field v-model="detail.porcentaje_descuento" type="number" min="0" step="0.01"
                    variant="outlined" hide-details />
                </td>
                <td v-if="canViewCosts" class="compact-column">
                  <v-text-field v-model="detail.iva_porcentaje" type="number" min="0" step="0.01" variant="outlined"
                    hide-details />
                </td>
                <td v-if="canViewCosts" class="text-right font-weight-bold total-column">
                  {{ formatCurrency(detailGrandTotal(detail)) }}
                </td>
                <td class="observation-column">
                  <v-text-field v-model="detail.observacion" variant="outlined" hide-details />
                </td>
                <td class="text-center">
                  <v-btn icon="mdi-delete" variant="text" color="error" @click="removeDetail(detail.local_id)" />
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div v-if="canViewCosts" class="d-flex flex-wrap justify-end mt-4 purchase-summary" style="gap: 12px;">
          <v-chip color="info" variant="tonal">Subtotal: {{ formatCurrency(orderTotals.subtotal) }}</v-chip>
          <v-chip color="warning" variant="tonal">Descuento: {{ formatCurrency(orderTotals.descuento) }}</v-chip>
          <v-chip color="secondary" variant="tonal">IVA: {{ formatCurrency(orderTotals.iva) }}</v-chip>
          <v-chip color="success" variant="tonal">Total: {{ formatCurrency(orderTotals.total) }}</v-chip>
        </div>
      </v-card-text>
      <v-divider />
      <v-card-actions class="pa-4 flex-wrap">
        <v-btn variant="text" :disabled="saving" @click="closeForm">Cerrar</v-btn>
        <v-spacer />
        <v-btn color="primary" variant="tonal" :disabled="saving || !!active?.conflict" @click="saveDraft">
          Guardar borrador
        </v-btn>
        <v-btn color="primary" variant="flat" :disabled="!!active?.conflict" :loading="saving" @click="saveOrder">
          Guardar orden
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>

  <v-dialog v-model="deleteDialog" :fullscreen="smAndDown" :max-width="smAndDown ? undefined : 520">
    <v-card rounded="xl" class="enterprise-dialog">
      <v-card-title class="text-subtitle-1 font-weight-bold">Anular orden de compra</v-card-title>
      <v-card-text>
        ¿Seguro que deseas anular la orden
        <strong>{{ deletingOrder?.codigo || "" }}</strong>? El documento se conservará
        con la auditoría del usuario y la fecha de anulación.
      </v-card-text>
      <v-card-actions class="pa-4">
        <v-spacer />
        <v-btn variant="text" @click="deleteDialog = false">Cancelar</v-btn>
        <v-btn color="error" :loading="saving" @click="confirmDelete">
          Anular
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>

  <PdfPreviewDialog
    :state="orderPdfPreview.state"
    :url="orderPdfPreview.url.value"
    @close="orderPdfPreview.close"
    @download="downloadOrderPdfFromPreview"
    @print="orderPdfPreview.openInNewTab"
    @update:visible="orderPdfPreview.handleVisibility"
  />
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from "vue";
import { useDisplay } from "vuetify";
import { api } from "@/app/http/api";
import { useAuthStore } from "@/app/stores/auth.store";
import { usePurchaseOrderDrafts } from "@/app/utils/use-purchase-order-drafts";
import type { OrderDetailForm, PurchaseDraft } from "@/app/utils/purchase-order-drafts";
import { useMenuStore } from "@/app/stores/menu.store";
import { useUiStore } from "@/app/stores/ui.store";
import { hasReportAccess } from "@/app/config/report-access";
import { getPermissionsForAnyComponent } from "@/app/utils/menu-permissions";
import { listAllPages } from "@/app/utils/list-all-pages";
import { fetchPaginatedResource } from "@/app/utils/paginated-resource";
import {
  buildPurchaseOrderPdfBlob,
  purchaseOrderPdfFileName,
} from "@/app/utils/purchase-order-documents";
import { usePdfPreview } from "@/app/utils/pdf-preview";
import PdfPreviewDialog from "@/components/ui/PdfPreviewDialog.vue";
import { formatDateForInput, formatDateOnly, formatDateTime } from "@/app/utils/date-time";
import { DEFAULT_CATALOG_CACHE_TTL_MS } from "@/app/utils/request-cache";
import { buildProductDisplayTitle } from "@/app/utils/product-display";
import {
  canManageAdministrativeOperations,
  canViewAnnulledRecords,
} from "@/app/utils/role-access";
import { isAnnulledStateValue } from "@/app/utils/annulled-records";
import { canManageMaterialCosts, canViewMaterialCosts } from "@/app/utils/role-access";
import MassPurgeButton from "@/components/common/MassPurgeButton.vue";
import { transferStateLabel } from "@/app/utils/warehouse-reception";
import {
  formatCurrencyForDisplay,
  formatNumberForInput,
} from "@/app/utils/number-format";

type CatalogOption = { value: string; title: string };

type PurchaseOrderRow = {
  id: string;
  codigo: string;
  fecha_emision?: string | null;
  proveedor_nombre?: string | null;
  referencia?: string | null;
  bodega_label?: string | null;
  estado?: string | null;
  total?: string | number | null;
  tiene_transferencia?: boolean;
  transferencia_codigo?: string | null;
  transferencia_estado?: string | null;
  updated_at?: string | null;
  updated_by?: string | null;
  anulado?: boolean;
  anulado_por?: string | null;
  anulado_at?: string | null;
};

const ui = useUiStore();
const orderPdfPreview = usePdfPreview({
  title: "Previsualización de la orden de compra",
});
const auth = useAuthStore();
const menuStore = useMenuStore();
const { mdAndDown, smAndDown } = useDisplay();
const isDialogFullscreen = computed(() => mdAndDown.value);

const perms = computed(() =>
  getPermissionsForAnyComponent(menuStore.tree, [
    "ordenes-compra",
    "ordenes de compra",
    "compras",
    "inventario",
  ]),
);
const canRead = computed(() => perms.value.isReaded);
const canViewCosts = computed(() => canViewMaterialCosts(auth.user));
const canCreate = computed(() => perms.value.isCreated && canManageMaterialCosts(auth.user));
const canEdit = computed(() => perms.value.isEdited && canManageMaterialCosts(auth.user));
const canAnnulDocuments = computed(() => canManageAdministrativeOperations(auth.user));
const canDownloadPdf = computed(() =>
  canViewCosts.value && hasReportAccess(auth.user?.effectiveReportes ?? auth.user?.reportes, "inventario"),
);

/**
 * Que puede hacer de verdad esta sesion sobre cada orden.
 *
 * El menu de acciones lista solo lo ejecutable: una opcion deshabilitada ocupa
 * el mismo sitio que una util y obliga a leerla para descartarla. Las reglas de
 * negocio siguen siendo las mismas de antes: una orden ya transferida no se
 * edita ni se anula, y una anulada no se toca.
 */
const canPreviewOrderPdf = computed(() => canDownloadPdf.value);

function canEditOrder(item: PurchaseOrderRow) {
  return canEdit.value && !item?.tiene_transferencia && !isAnnulled(item);
}

function canAnnulOrder(item: PurchaseOrderRow) {
  return (
    canAnnulDocuments.value && !isAnnulled(item) && !item?.tiene_transferencia
  );
}

function hasOrderActions(item: PurchaseOrderRow) {
  return canPreviewOrderPdf.value || canEditOrder(item) || canAnnulOrder(item);
}

const loading = ref(false);
const saving = ref(false);
const dialog = ref(false);
const deleteDialog = ref(false);
const editingId = ref<string | null>(null);
const search = ref("");
const supplierFilter = ref("");
const warehouseFilter = ref("");
const statusFilter = ref("");
const includeAnnulled = ref(false);
const dateFromFilter = ref("");
const dateToFilter = ref("");
const serverPage = ref(1);
const serverItemsPerPage = ref(15);
const serverTotalItems = ref(0);
let serverFetchTimer: ReturnType<typeof setTimeout> | null = null;
let serverRequestId = 0;
const PURCHASE_ORDER_DEFAULT_IVA = 15;
const orders = ref<PurchaseOrderRow[]>([]);
const suppliers = ref<any[]>([]);
const products = ref<any[]>([]);
const warehouses = ref<any[]>([]);
const deletingOrder = ref<PurchaseOrderRow | null>(null);
const suppliersLoaded = ref(false);
const productsLoaded = ref(false);
const warehousesLoaded = ref(false);
const purchaseStatusOptionsBase = [
  { title: "Emitida", value: "EMITIDA" },
  { title: "Transferida", value: "TRANSFERIDA" },
  { title: "Anulada", value: "ANULADA" },
];
// Sin permiso para ver anuladas, filtrar por ese estado devolveria una lista
// vacia; se oculta la opcion en vez de dejarla muerta.
const purchaseStatusOptions = computed(() =>
  canSeeAnnulled.value
    ? purchaseStatusOptionsBase
    : purchaseStatusOptionsBase.filter(
        (option) => !isAnnulledStateValue(option.value),
      ),
);
const statusFilterIsAnnulled = computed(() =>
  isAnnulledStateValue(statusFilter.value),
);
const hasActiveFilters = computed(() =>
  [
    search.value,
    supplierFilter.value,
    warehouseFilter.value,
    statusFilter.value,
    dateFromFilter.value,
    dateToFilter.value,
  ].some((value) => String(value || "").trim()) || includeAnnulled.value,
);

const canSeeAnnulled = computed(() => canViewAnnulledRecords(auth.user));

const form = reactive({
  codigo: "",
  fecha_emision: formatDateForInput(),
  fecha_requerida: "",
  proveedor_id: "",
  bodega_destino_id: "",
  vendedor: "",
  condicion_pago: "CREDITO 90 DIAS",
  referencia: "",
  observacion: "",
  moneda: "USD",
  tipo_cambio: "1",
  detalles: [] as OrderDetailForm[],
});

const isRefreshingProducts = ref(false);
const opening = ref(false);
const discarding = ref<PurchaseDraft | null>(null);
const mayDraft = (id: string | null) => canRead.value && (id ? canEdit.value : canCreate.value);
const {
  drafts, active, draftStatus, loadingDrafts, unavailable, writing,
  begin, capture, finish, flush, refreshDrafts, discard,
} = usePurchaseOrderDrafts(form, mayDraft);

const headers = computed(() => [
  { title: "Código", key: "codigo" },
  { title: "Fecha", key: "fecha_emision_label" },
  { title: "Proveedor", key: "proveedor_nombre" },
  { title: "Bodega", key: "bodega_label" },
  { title: "Estado", key: "estado" },
  ...(canViewCosts.value ? [{ title: "Total", key: "total" }] : []),
  { title: "Transferencia", key: "tiene_transferencia" },
  { title: "Acciones", key: "actions", sortable: false },
]);

const defaultWarehouse = computed(
  () =>
    warehouses.value.find((item) => item.es_default_compra) ||
    warehouses.value.find((item) => item.es_principal) ||
    warehouses.value[0] ||
    null,
);

const defaultWarehouseLabel = computed(() => {
  const warehouse = defaultWarehouse.value;
  if (!warehouse) return "";
  return `Default compras: ${warehouse.codigo || ""} - ${warehouse.nombre || ""}`.trim();
});

const supplierOptions = computed<CatalogOption[]>(() =>
  suppliers.value.map((item) => ({
    value: String(item.id),
    title: `${item.identificacion ? `${item.identificacion} - ` : ""}${item.razon_social || item.nombre_comercial || item.id}`,
  })),
);

const warehouseOptions = computed<CatalogOption[]>(() =>
  warehouses.value.map((item) => ({
    value: String(item.id),
    title: `${item.codigo || ""} - ${item.nombre || item.id}`.trim(),
  })),
);

const purchaseProducts = computed(() =>
  products.value.filter((item) => !item?.es_servicio),
);

/**
 * El selector lleva el codigo; el documento impreso no.
 *
 * Son dos cosas distintas: la orden nombra el material como `nombre
 * (descripcion)` porque el codigo interno no le dice nada al proveedor, y eso
 * lo arma el PDF por su cuenta. Aqui elige quien compra, entre miles de
 * materiales que comparten nombre —hay cientos llamados solo "SUMINISTRO"—, y
 * sin el codigo no puede distinguirlos ni encontrar el que acaba de crear: el
 * buscador solo mira este texto.
 */
const catalogProductOptions = computed<CatalogOption[]>(() =>
  purchaseProducts.value.map((item) => ({
    value: String(item.id),
    title: canViewCosts.value
      ? `${buildProductDisplayTitle(item)} - costo ${formatCurrency(item.costo_promedio || item.ultimo_costo || 0)}`
      : buildProductDisplayTitle(item),
  })),
);

// Cada autocompletado construye un índice de sus opciones. Solo el que
// está en uso necesita el catálogo completo, incluso en órdenes de 95 filas.
const focusedProduct = ref("");
const selectedOptions = computed(() => new Map(catalogProductOptions.value.map(option => [option.value, [option]])));
const noOptions: CatalogOption[] = [];
function focusProduct(id: string, focused: boolean) {
  if (focused) focusedProduct.value = id;
  else if (focusedProduct.value === id) focusedProduct.value = "";
}
function optionsForDetail(detail: OrderDetailForm) {
  return focusedProduct.value === detail.local_id
    ? catalogProductOptions.value
    : selectedOptions.value.get(detail.producto_id) ?? noOptions;
}

async function refreshCatalogProducts() {
  if (isRefreshingProducts.value) return;
  isRefreshingProducts.value = true;
  try {
    await ensureProductsLoaded(true);
    ui.success("Listado de materiales actualizado.");
  } catch (error: any) {
    ui.error(
      error?.response?.data?.message ||
      error?.message ||
      "No se pudo actualizar el listado de materiales.",
    );
  } finally {
    isRefreshingProducts.value = false;
  }
}
const tableRows = computed(() => {
  return orders.value
    .map((item) => ({
      ...item,
      fecha_emision_label: formatDate(item.fecha_emision),
    }));
});

const orderTotals = computed(() => {
  return form.detalles.reduce(
    (acc, detail) => {
      const quantity = toNumber(detail.cantidad);
      const unitCost = toNumber(detail.costo_unitario);
      const gross = quantity * unitCost;
      const discount =
        toNumber(detail.descuento) > 0
          ? toNumber(detail.descuento)
          : gross * (toNumber(detail.porcentaje_descuento) / 100);
      const subtotal = Math.max(0, gross - discount);
      const iva =
        subtotal *
        (toNumber(detail.iva_porcentaje || PURCHASE_ORDER_DEFAULT_IVA) / 100);
      acc.subtotal += subtotal;
      acc.descuento += discount;
      acc.iva += iva;
      acc.total += subtotal + iva;
      return acc;
    },
    { subtotal: 0, descuento: 0, iva: 0, total: 0 },
  );
});

function toNumber(value: unknown) {
  const parsed = Number(String(value ?? "").replace(/,/g, "."));
  return Number.isFinite(parsed) ? parsed : 0;
}

function repairText(value: unknown) {
  const raw = String(value ?? "");
  if (!/[ÃƒÃ‚Ã¢]/.test(raw)) return raw;
  try {
    return decodeURIComponent(escape(raw));
  } catch {
    return raw;
  }
}

function formatCurrency(value: unknown) {
  return formatCurrencyForDisplay(value, { currency: form.moneda || "USD" });
}

function formatDate(value: unknown) {
  if (!value) return "";
  return formatDateOnly(value, String(value ?? ""));
}

function createLocalId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function nextPurchaseOrderCode(lastCode: string | null) {
  const currentNumber = getPurchaseOrderCodeRank(lastCode || "");
  return `JCTI-OC${String(Math.max(0, currentNumber) + 1).padStart(6, "0")}`;
}

function getPurchaseOrderCodeRank(code: string) {
  const normalized = String(code || "").trim();
  const currentMatch = /^JCTI-OC(\d+)$/i.exec(normalized);
  if (currentMatch) return Number(currentMatch[1] ?? "0");
  const legacyMatch = /^OC-([A-Z])(\d{5})$/i.exec(normalized);
  if (!legacyMatch) return -1;
  const letterRank = (legacyMatch[1] ?? "A").toUpperCase().charCodeAt(0) - 65;
  const number = Number(legacyMatch[2] ?? "0");
  return letterRank * 99999 + number;
}

function getHighestPurchaseOrderCode(codes: string[]) {
  const normalized = codes
    .map((item) => String(item || "").trim())
    .filter((item) => getPurchaseOrderCodeRank(item) >= 0)
    .sort((a, b) => getPurchaseOrderCodeRank(b) - getPurchaseOrderCodeRank(a));
  return normalized[0] ?? null;
}

function nextPurchaseOrderReference(lastReference: string | null) {
  const match = /^IB-(\d{8})$/i.exec(String(lastReference || "").trim());
  if (!match) return "IB-00000001";
  const currentNumber = Number(match[1] ?? "0");
  return `IB-${String(currentNumber + 1).padStart(8, "0")}`;
}

function getHighestPurchaseOrderReference(references: string[]) {
  const normalized = references
    .map((item) => String(item || "").trim())
    .filter((item) => /^IB-\d{8}$/i.test(item))
    .sort((a, b) => {
      const aNumber = Number(/^IB-(\d{8})$/i.exec(a)?.[1] ?? "0");
      const bNumber = Number(/^IB-(\d{8})$/i.exec(b)?.[1] ?? "0");
      return bNumber - aNumber;
    });
  return normalized[0] ?? null;
}

function createEmptyDetail(): OrderDetailForm {
  return {
    local_id: createLocalId(),
    producto_id: "",
    cantidad: "1",
    costo_unitario: "0",
    descuento: "0",
    porcentaje_descuento: "0",
    iva_porcentaje: String(PURCHASE_ORDER_DEFAULT_IVA),
    observacion: "",
  };
}

function getUserName() {
  return auth.user?.nameUser || auth.user?.nameSurname || "SYSTEM";
}

function orderStateColor(value: string | null | undefined) {
  const normalized = String(value || "").toUpperCase();
  if (normalized === "TRANSFERIDA") return "success";
  if (normalized === "ANULADA") return "error";
  return "info";
}

function detailGrandTotal(detail: OrderDetailForm) {
  const quantity = toNumber(detail.cantidad);
  const unitCost = toNumber(detail.costo_unitario);
  const gross = quantity * unitCost;
  const discount =
    toNumber(detail.descuento) > 0
      ? toNumber(detail.descuento)
      : gross * (toNumber(detail.porcentaje_descuento) / 100);
  const subtotal = Math.max(0, gross - discount);
  const iva =
    subtotal *
    (toNumber(detail.iva_porcentaje || PURCHASE_ORDER_DEFAULT_IVA) / 100);
  return subtotal + iva;
}

function resetForm() {
  const lastCode = getHighestPurchaseOrderCode(orders.value.map((item) => item?.codigo || ""));
  const lastReference = getHighestPurchaseOrderReference(
    orders.value.map((item) => item?.referencia || ""),
  );
  form.codigo = nextPurchaseOrderCode(lastCode);
  form.fecha_emision = formatDateForInput();
  form.fecha_requerida = "";
  form.proveedor_id = "";
  form.bodega_destino_id = String(defaultWarehouse.value?.id || "");
  form.vendedor = String(defaultWarehouse.value?.nombre || "MATRIZ");
  form.condicion_pago = "CREDITO 90 DIAS";
  form.referencia = nextPurchaseOrderReference(lastReference);
  form.observacion = "";
  form.moneda = "USD";
  form.tipo_cambio = "1";
  form.detalles = [createEmptyDetail()];
}

function addDetail() {
  form.detalles.push(createEmptyDetail());
}

function removeDetail(localId: string) {
  form.detalles = form.detalles.filter((detail) => detail.local_id !== localId);
  if (!form.detalles.length) {
    form.detalles = [createEmptyDetail()];
  }
}

function handleDetailProductChange(detail: OrderDetailForm) {
  const product = purchaseProducts.value.find(
    (item) => String(item.id) === String(detail.producto_id),
  );
  if (!product) return;
  detail.costo_unitario = String(product.costo_promedio || product.ultimo_costo || 0);
  if (!detail.iva_porcentaje) {
    detail.iva_porcentaje = String(PURCHASE_ORDER_DEFAULT_IVA);
  }
}

async function loadCatalogs(forceProducts = false) {
  await Promise.all([
    ensureSuppliersLoaded(),
    ensureProductsLoaded(forceProducts),
    ensureWarehousesLoaded(),
  ]);
}

async function loadOrders() {
  const requestId = ++serverRequestId;
  const response = await fetchPaginatedResource(
    "/kpi_inventory/ordenes-compra",
    {
      search: repairText(search.value).trim() || undefined,
      proveedor_id: supplierFilter.value || undefined,
      bodega_destino_id: warehouseFilter.value || undefined,
      estado: statusFilter.value || undefined,
      desde: dateFromFilter.value || undefined,
      hasta: dateToFilter.value || undefined,
      include_annulled:
        includeAnnulled.value || statusFilterIsAnnulled.value ? true : undefined,
    },
    {
      page: serverPage.value,
      limit: serverItemsPerPage.value,
    },
  );
  if (requestId !== serverRequestId) return;
  orders.value = response.data as PurchaseOrderRow[];
  serverTotalItems.value = Number(response.pagination.total || 0);
}

async function ensureSuppliersLoaded(force = false) {
  if (suppliersLoaded.value && !force) return;
  suppliers.value = await listAllPages(
    "/kpi_inventory/terceros",
    {},
    { cacheTtlMs: DEFAULT_CATALOG_CACHE_TTL_MS },
  );
  suppliersLoaded.value = true;
}

async function ensureProductsLoaded(force = false) {
  if (productsLoaded.value && !force) return;
  products.value = await listAllPages(
    "/kpi_inventory/productos",
    { es_servicio: false },
    { cacheTtlMs: force ? 0 : DEFAULT_CATALOG_CACHE_TTL_MS },
  );
  productsLoaded.value = true;
}

async function ensureWarehousesLoaded(force = false) {
  if (warehousesLoaded.value && !force) return;
  warehouses.value = await listAllPages(
    "/kpi_inventory/bodegas",
    {},
    { cacheTtlMs: DEFAULT_CATALOG_CACHE_TTL_MS },
  );
  warehousesLoaded.value = true;
}

async function hydrateView() {
  if (!canRead.value) return;
  loading.value = true;
  try {
    await Promise.all([
      loadOrders(),
      ensureWarehousesLoaded(),
      ensureSuppliersLoaded(),
    ]);
  } catch (error: any) {
    ui.error(
      error?.response?.data?.message ||
      error?.message ||
      "No se pudo cargar el módulo de órdenes de compra.",
    );
  } finally {
    loading.value = false;
  }
}

function handleServerOptionsUpdate(options: {
  page?: number;
  itemsPerPage?: number;
}) {
  const nextPage = Number(options?.page || serverPage.value || 1);
  const nextItemsPerPage = Number(
    options?.itemsPerPage || serverItemsPerPage.value || 15,
  );
  const pageChanged = nextPage !== serverPage.value;
  const limitChanged = nextItemsPerPage !== serverItemsPerPage.value;
  if (!pageChanged && !limitChanged) return;

  serverPage.value = nextPage;
  serverItemsPerPage.value = nextItemsPerPage;
  void hydrateView();
}

function scheduleServerFetch() {
  if (serverFetchTimer) {
    clearTimeout(serverFetchTimer);
  }
  loading.value = true;
  serverFetchTimer = setTimeout(() => {
    serverFetchTimer = null;
    serverPage.value = 1;
    void hydrateView();
  }, 350);
}

function isAnnulled(item: PurchaseOrderRow) {
  return item?.anulado === true || isAnnulledStateValue(item?.estado);
}

function applyFilters() {
  serverPage.value = 1;
  void hydrateView();
}

function clearFilters() {
  search.value = "";
  supplierFilter.value = "";
  warehouseFilter.value = "";
  statusFilter.value = "";
  dateFromFilter.value = "";
  dateToFilter.value = "";
  includeAnnulled.value = false;
  serverPage.value = 1;
}

function draftSupplier(row: PurchaseDraft) {
  return supplierOptions.value.find(item => item.value === row.data.form.proveedor_id)?.title || "Sin proveedor";
}

function draftMaterials(row: PurchaseDraft) {
  const count = row.data.form.detalles.filter(line => line.producto_id).length;
  return count === 1 ? "1 material" : `${count} materiales`;
}

async function resumeDraft(row: PurchaseDraft) {
  if (opening.value || !mayDraft(row.data.editingId)) return;
  opening.value = true;
  try {
    await loadCatalogs(true);
    const current = drafts.value.find(item => item.id === row.id);
    if (!current) return;
    editingId.value = current.data.editingId;
    Object.assign(form, JSON.parse(JSON.stringify(current.data.form)));
    begin(editingId.value, current.data.originalUpdatedAt, current.id);
    dialog.value = true;
  } catch {
    ui.error("No se pudo cargar el catálogo. Tu borrador se conserva.");
  } finally {
    opening.value = false;
  }
}

function copyDraft() {
  if (!active.value?.conflict) return;
  const row = active.value;
  finish(true);
  begin(row.data.editingId, row.data.originalUpdatedAt);
  capture();
}

async function confirmDiscard() {
  if (!discarding.value || saving.value) return;
  saving.value = true;
  try {
    await discard(discarding.value);
    ui.success("Borrador descartado.");
  } catch {
    ui.error("No se pudo descartar el borrador. Recarga la lista y verifica la versión.");
  } finally {
    discarding.value = null;
    saving.value = false;
  }
}

async function closeForm() {
  if (saving.value) return;
  if (active.value?.volatile) {
    ui.error("No hay respaldo. Guarda el borrador antes de cerrar.");
    return;
  }
  if (active.value?.pending && !active.value.conflict) return saveDraft();
  finish();
  dialog.value = false;
  if (!writing.value) void refreshDrafts();
}

async function saveDraft() {
  if (saving.value) return;
  saving.value = true;
  try {
    const row = await flush();
    if (!row || row.conflict) return;
    if (row.volatile) return ui.error("No se pudo guardar. Mantén abierta esta ventana y vuelve a intentarlo.");
    if (row.pending) ui.open("Borrador guardado en este dispositivo. Se sincronizará al volver a conectar con KPI desde este navegador.", "info", 7000);
    else ui.success("Borrador guardado. Puedes continuar desde Borradores.");
    finish();
    dialog.value = false;
  } finally {
    saving.value = false;
  }
}

async function openCreate() {
  if (opening.value || !canCreate.value) return;
  editingId.value = null;
  resetForm();
  begin(null, null);
  dialog.value = true;
  try {
    await loadCatalogs(true);
  } catch {
    ui.error("No se pudo cargar el catálogo. Usa Actualizar materiales para reintentar.");
  }
}

async function openEdit(item: PurchaseOrderRow) {
  if (opening.value || !canEditOrder(item)) return;
  opening.value = true;
  editingId.value = item.id;
  loading.value = true;
  try {
    await loadCatalogs(true);
    const { data } = await api.get(`/kpi_inventory/ordenes-compra/${item.id}`);
    const order = (data?.data ?? data) as any;
    form.codigo = String(order.codigo || "");
    form.fecha_emision = String(order.fecha_emision || "").slice(0, 10);
    form.fecha_requerida = String(order.fecha_requerida || "").slice(0, 10);
    form.proveedor_id = String(order.proveedor_id || "");
    form.bodega_destino_id = String(order.bodega_destino_id || defaultWarehouse.value?.id || "");
    form.vendedor = String(order.vendedor || "");
    form.condicion_pago = String(order.condicion_pago || "");
    form.referencia = String(order.referencia || "");
    form.observacion = String(order.observacion || "");
    form.moneda = String(order.moneda || "USD");
    form.tipo_cambio = formatNumberForInput(order.tipo_cambio) || "1";
    form.detalles = Array.isArray(order.detalles) && order.detalles.length
      ? order.detalles.map((detail: any) => ({
        local_id: createLocalId(),
        producto_id: String(detail.producto_id || ""),
        // Las cifras llegan con la precision de la base (cantidades con seis
        // decimales, costos con cuatro) y aqui van dentro de campos que se
        // teclean: entran recortadas a dos y sin ceros de relleno.
        cantidad: formatNumberForInput(detail.cantidad) || "1",
        costo_unitario: formatNumberForInput(detail.costo_unitario) || "0",
        descuento: formatNumberForInput(detail.descuento) || "0",
        porcentaje_descuento:
          formatNumberForInput(detail.porcentaje_descuento) || "0",
        iva_porcentaje:
          formatNumberForInput(detail.iva_porcentaje) ||
          String(PURCHASE_ORDER_DEFAULT_IVA),
        observacion: String(detail.observacion || ""),
      }))
      : [createEmptyDetail()];
    begin(item.id, order.draftVersion || null);
    dialog.value = true;
  } catch (error: any) {
    ui.error(
      error?.response?.data?.message ||
      error?.message ||
      "No se pudo cargar la orden de compra.",
    );
  } finally {
    opening.value = false;
    loading.value = false;
  }
}

function openDelete(item: PurchaseOrderRow) {
  if (!canAnnulDocuments.value || isAnnulled(item)) return;
  deletingOrder.value = item;
  deleteDialog.value = true;
}

function validateForm() {
  if (!form.proveedor_id) {
    ui.error("Debes seleccionar un proveedor.");
    return false;
  }
  if (!form.bodega_destino_id) {
    ui.error("Debes seleccionar la bodega destino.");
    return false;
  }
  if (!form.detalles.length) {
    ui.error("Debes agregar al menos un material.");
    return false;
  }
  for (const detail of form.detalles) {
    if (!detail.producto_id) {
      ui.error("Todos los detalles deben tener un material seleccionado.");
      return false;
    }
    if (!(toNumber(detail.cantidad) > 0)) {
      ui.error("La cantidad de cada material debe ser mayor a cero.");
      return false;
    }
  }
  return true;
}

function buildPayload() {
  return {
    fecha_emision: form.fecha_emision || undefined,
    fecha_requerida: form.fecha_requerida || undefined,
    proveedor_id: form.proveedor_id || undefined,
    bodega_destino_id: form.bodega_destino_id || undefined,
    vendedor: form.vendedor || undefined,
    condicion_pago: form.condicion_pago || undefined,
    referencia: editingId.value ? form.referencia || undefined : undefined,
    observacion: form.observacion || undefined,
    moneda: form.moneda || "USD",
    tipo_cambio: toNumber(form.tipo_cambio || 1),
    created_by: getUserName(),
    updated_by: getUserName(),
    detalles: form.detalles.map((detail) => ({
      producto_id: detail.producto_id,
      cantidad: toNumber(detail.cantidad),
      costo_unitario: toNumber(detail.costo_unitario),
      descuento: toNumber(detail.descuento),
      porcentaje_descuento: toNumber(detail.porcentaje_descuento),
      iva_porcentaje: toNumber(
        detail.iva_porcentaje || PURCHASE_ORDER_DEFAULT_IVA,
      ),
      observacion: detail.observacion || undefined,
    })),
  };
}

async function saveOrder() {
  if (saving.value || active.value?.conflict) return;
  if (!validateForm()) return;
  if (!editingId.value && !canCreate.value) {
    ui.error("No tienes permisos para crear órdenes de compra.");
    return;
  }
  if (editingId.value && !canEdit.value) {
    ui.error("No tienes permisos para editar órdenes de compra.");
    return;
  }

  saving.value = true;
  try {
    const row = await flush();
    if (!row || row.pending || row.conflict) {
      ui.error("No se pudo confirmar el borrador. Revisa la conexión o la versión antes de emitir.");
      return;
    }
    const payload = { ...buildPayload(), borrador: { id: row.id, revision: row.revision } };
    if (editingId.value) {
      await api.patch(`/kpi_inventory/ordenes-compra/${editingId.value}`, payload);
      ui.success("Orden de compra actualizada correctamente.");
    } else {
      await api.post("/kpi_inventory/ordenes-compra", payload);
      ui.success("Orden de compra generada correctamente.");
    }
    finish(true);
    dialog.value = false;
    await Promise.all([loadOrders().catch(() => ui.open("La orden se guardó. Recarga el listado.", "warning")), refreshDrafts()]);
  } catch (error: any) {
    ui.error(
      error?.response?.data?.message ||
      error?.message ||
      "No se pudo guardar la orden de compra.",
    );
  } finally {
    saving.value = false;
  }
}

async function confirmDelete() {
  if (!deletingOrder.value) return;
  saving.value = true;
  try {
    await api.patch(`/kpi_inventory/ordenes-compra/${deletingOrder.value.id}/anular`);
    ui.success("Orden de compra anulada correctamente.");
    deleteDialog.value = false;
    deletingOrder.value = null;
    await loadOrders();
  } catch (error: any) {
    ui.error(
      error?.response?.data?.message ||
      error?.message ||
      "No se pudo anular la orden de compra.",
    );
  } finally {
    saving.value = false;
  }
}

async function downloadPdf(item: PurchaseOrderRow) {
  if (!canDownloadPdf.value) {
    ui.error("No tienes permisos para descargar este reporte.");
    return;
  }
  await orderPdfPreview.open({
    title: `Orden de compra ${item.codigo || ""}`.trim(),
    subtitle: item.proveedor_nombre || "",
    fileName: purchaseOrderPdfFileName(item as any),
    build: async () => {
      const { data } = await api.get(`/kpi_inventory/ordenes-compra/${item.id}`);
      return buildPurchaseOrderPdfBlob(data?.data ?? data, getUserName());
    },
  });
}

function downloadOrderPdfFromPreview() {
  orderPdfPreview.download();
  ui.success("PDF de la orden de compra descargado correctamente.");
}

onMounted(async () => {
  if (!canRead.value) return;
  await hydrateView();
});

watch(
  () => [
    search.value,
    supplierFilter.value,
    warehouseFilter.value,
    statusFilter.value,
    dateFromFilter.value,
    dateToFilter.value,
  ],
  () => {
    scheduleServerFetch();
  },
);
</script>

<style scoped>
.drafts {
  padding: 12px 16px;
  border: 1px solid rgba(var(--v-theme-primary), 0.2);
  background: rgba(var(--v-theme-primary), 0.035);
  border-radius: 14px;
}
.draft-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.1);
}
.draft-status {
  white-space: normal;
}

.order-details-table {
  overflow-x: auto;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  border-radius: 18px;
}

.details-table {
  width: 100%;
  min-width: 1380px;
  border-collapse: collapse;
}

.details-table th,
.details-table td {
  padding: 10px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  vertical-align: top;
}

.details-table th {
  background: rgba(var(--v-theme-primary), 0.08);
  font-size: 0.78rem;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.details-table :deep(.v-field) {
  min-width: 100%;
}

.material-column {
  min-width: 420px;
  width: 420px;
}

.compact-column {
  min-width: 120px;
  width: 120px;
}

.total-column {
  min-width: 140px;
  width: 140px;
}

.observation-column {
  min-width: 220px;
  width: 220px;
}

.purchase-summary :deep(.v-chip__content) {
  font-weight: 600;
}

/* El codigo identifica la orden durante el desplazamiento horizontal.
   Mismo patron que la tabla de transferencias de bodega. */
.enterprise-table :deep(th:first-child),
.enterprise-table :deep(td:first-child) {
  position: sticky;
  left: 0;
  z-index: 2;
  background: rgb(var(--v-theme-surface));
  box-shadow: 1px 0 rgba(var(--v-theme-on-surface), 0.1);
}

.enterprise-table :deep(th:first-child) {
  z-index: 3;
}
</style>
