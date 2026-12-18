<template>
  <v-alert v-if="!canRead" type="warning" variant="tonal">
    No tienes permisos para visualizar este módulo.
  </v-alert>

  <v-card v-else rounded="xl" class="pa-4 enterprise-surface">
    <div class="responsive-header mb-4">
      <div>
        <div class="text-h6 font-weight-bold">Transferencias de bodega</div>
        <div class="text-body-2 text-medium-emphasis">
          Registra el traslado pendiente de recepción. El inventario se mueve cuando la bodega destino aprueba lo recibido.
        </div>
      </div>
      <div class="d-flex flex-wrap" style="gap: 8px;">
        <v-chip color="info" variant="tonal">
          {{ pendingOrders.length }} órdenes disponibles para precarga
        </v-chip>
        <MassPurgeButton
          endpoint="/kpi_inventory/transferencias-bodega/purge-all"
          module-title="Transferencias de bodega"
          @purged="hydrateView"
        />
        <v-btn
          v-if="canConfigureSri"
          variant="text"
          prepend-icon="mdi-cog"
          :loading="sriConfigLoading"
          @click="openSriConfigDialog"
        >
          Configuración SRI
        </v-btn>
        <v-btn variant="text" prepend-icon="mdi-refresh" :loading="loading" @click="hydrateView">
          Recargar
        </v-btn>
        <v-btn
          v-if="canCreate"
          color="primary"
          prepend-icon="mdi-swap-horizontal"
          @click="openCreate"
        >
          Nueva transferencia
        </v-btn>
      </div>
    </div>

    <v-alert type="info" variant="tonal" class="mb-4">
      Al guardar, las cantidades quedan reservadas en origen. La guía de remisión puede prepararse antes de recibir; la salida, el ingreso y el Kardex se generan al aprobar en Recepción de bodega.
    </v-alert>

    <v-row dense class="mb-2">
      <v-col cols="12" md="4">
        <v-text-field v-model="transferSearch" label="Código u observación" variant="outlined" density="compact" prepend-inner-icon="mdi-magnify" clearable @keyup.enter="applyTransferFilters" />
      </v-col>
      <v-col cols="12" sm="6" md="4">
        <v-autocomplete v-model="sourceWarehouseFilter" :items="sourceWarehouseOptions" item-title="title" item-value="value" label="Bodega origen" variant="outlined" density="compact" clearable />
      </v-col>
      <v-col cols="12" sm="6" md="4">
        <v-autocomplete v-model="destinationWarehouseFilter" :items="allDestinationWarehouseOptions" item-title="title" item-value="value" label="Bodega destino" variant="outlined" density="compact" clearable />
      </v-col>
      <v-col cols="12" sm="6" md="3">
        <v-select v-model="transferStatusFilter" :items="transferStatusOptions" label="Estado" variant="outlined" density="compact" clearable />
      </v-col>
      <v-col cols="12" sm="6" md="3">
        <v-text-field v-model="transferDateFromFilter" type="date" label="Desde" variant="outlined" density="compact" clearable />
      </v-col>
      <v-col cols="12" sm="6" md="3">
        <v-text-field v-model="transferDateToFilter" type="date" label="Hasta" variant="outlined" density="compact" clearable />
      </v-col>
      <v-col v-if="canSeeAnnulledTransfers" cols="12" sm="6" md="3" class="d-flex align-center">
        <v-checkbox v-model="includeAnnulledTransfers" density="compact" hide-details color="error"
          label="Ver transferencias anuladas" @update:model-value="applyTransferFilters" />
      </v-col>
      <v-col cols="12" md="3" class="d-flex align-center justify-end" style="gap: 8px; flex-wrap: wrap;">
        <v-btn variant="tonal" prepend-icon="mdi-filter-check" :loading="loading" @click="applyTransferFilters">Aplicar</v-btn>
        <v-btn variant="text" prepend-icon="mdi-filter-off" :disabled="!hasActiveTransferFilters" @click="clearTransferFilters">Limpiar</v-btn>
      </v-col>
    </v-row>

    <v-data-table-server
      :headers="headers"
      :items="tableRows"
      :items-length="serverTotalItems"
      :loading="loading"
      loading-text="Obteniendo transferencias de bodega..."
      :items-per-page="serverItemsPerPage"
      :page="serverPage"
      class="elevation-0 enterprise-table"
      @update:options="handleServerOptionsUpdate"
    >
      <template #item.fecha_transferencia="{ item }">
        {{ formatDateOnly(item.fecha_transferencia, "-") }}
      </template>

      <template #item.estado="{ item }">
        <v-chip size="small" :color="transferStateColor(item.estado)" variant="tonal">{{ transferStateLabel(item.estado) }}</v-chip>
      </template>

      <template #item.orden_compra_codigo="{ item }">
        <v-btn
          v-if="item.orden_compra_id && item.orden_compra_codigo"
          size="small"
          variant="text"
          color="info"
          prepend-icon="mdi-open-in-new"
          class="purchase-order-link"
          aria-haspopup="dialog"
          :aria-label="`Ver orden de compra ${item.orden_compra_codigo}`"
          :loading="linkedOrderLoadingId === item.orden_compra_id"
          @click="openLinkedPurchaseOrder(item)"
        >
          {{ item.orden_compra_codigo }}
        </v-btn>
        <v-chip v-else size="small" variant="tonal" color="secondary">
          {{ item.orden_compra_codigo || "Manual" }}
        </v-chip>
      </template>

      <template #item.egreso_bodega_codigo="{ item }">
        <v-chip
          v-if="item.movimiento_salida_id && item.egreso_bodega_codigo"
          size="small"
          variant="tonal"
          color="error"
          link
          class="movement-link"
          :title="`Ver el egreso ${item.egreso_bodega_codigo}`"
          @click="openMovementDocument(item, 'SALIDA')"
        >
          {{ item.egreso_bodega_codigo }}
        </v-chip>
        <v-chip v-else size="small" variant="tonal" color="error">
          {{ item.egreso_bodega_codigo || "-" }}
        </v-chip>
      </template>

      <template #item.ingreso_bodega_codigo="{ item }">
        <v-chip
          v-if="getIncomeMovementId(item) && item.ingreso_bodega_codigo"
          size="small"
          variant="tonal"
          color="success"
          link
          class="movement-link"
          :title="`Ver el ingreso ${item.ingreso_bodega_codigo}`"
          @click="openMovementDocument(item, 'INGRESO')"
        >
          {{ item.ingreso_bodega_codigo }}
        </v-chip>
        <v-chip v-else size="small" variant="tonal" color="success">
          {{ item.ingreso_bodega_codigo || "-" }}
        </v-chip>
      </template>

      <template #item.guia_remision="{ item }">
        <div class="d-flex flex-column" style="gap: 4px; min-width: 180px;">
          <v-chip
            v-if="item.guia_remision_numero"
            size="small"
            variant="tonal"
            :color="guideStateColor(item.guia_remision_estado)"
          >
            {{ item.guia_remision_numero }}
          </v-chip>
          <v-chip
            v-if="item.guia_remision_sri_estado"
            size="small"
            variant="outlined"
            :color="guideSriStateColor(item.guia_remision_sri_estado)"
          >
            {{ item.guia_remision_sri_estado }}
          </v-chip>
          <span v-if="!item.guia_remision_numero" class="text-caption text-medium-emphasis">
            Sin guía
          </span>
        </div>
      </template>

      <template #item.acciones="{ item }">
        <v-menu location="bottom end">
          <template #activator="{ props }">
            <v-btn
              v-bind="props"
              size="small"
              variant="tonal"
              color="primary"
              append-icon="mdi-chevron-down"
              :aria-label="`Acciones de la transferencia ${item.codigo}`"
            >
              Acciones
            </v-btn>
          </template>

          <v-list density="compact" min-width="260">
            <v-list-item
              v-if="canEditWarehouseTransfer(item)"
              prepend-icon="mdi-pencil-outline"
              title="Editar transferencia"
              :disabled="Boolean(editLoadingId)"
              @click="openEdit(item)"
            />
            <v-list-item
              prepend-icon="mdi-printer-eye"
              title="Previsualizar e imprimir"
              :disabled="!item.id || Boolean(transferPdfDownloadingId)"
              @click="downloadTransferPdf(item)"
            />
            <v-list-item
              v-if="canReadReception && !isAnnulledTransfer(item)"
              prepend-icon="mdi-clipboard-check-outline"
              title="Ver recepción de bodega"
              :to="{ name: 'recepciones-bodega', query: { transferencia: item.id } }"
            />
            <v-list-item
              v-if="canGenerateGuide(item)"
              :prepend-icon="
                isGuideAuthorizedSummary(item)
                  ? 'mdi-eye-outline'
                  : 'mdi-file-document-plus-outline'
              "
              :title="guideActionLabel(item)"
              @click="openGuideDialog(item)"
            />
            <v-list-item
              v-if="item.guia_remision_id && !isGuideAuthorizedSummary(item)"
              prepend-icon="mdi-cloud-search-outline"
              title="Consultar SRI"
              :disabled="
                consultingGuideId === item.guia_remision_id ||
                isGuideAuthorizationPendingSummary(item)
              "
              @click="consultGuide(item)"
            />
            <v-list-item
              v-if="item.guia_remision_id && isGuideAuthorizedSummary(item)"
              prepend-icon="mdi-file-code-outline"
              :title="preferredGuideXmlLabel(item)"
              @click="downloadGuideXml(item, preferredGuideXmlKind(item))"
            />
            <v-list-item
              v-if="canAnnulTransfer(item)"
              prepend-icon="mdi-cancel"
              :title="isGuideAuthorizedSummary(item) ? 'Forzar anulación' : 'Anular'"
              base-color="error"
              @click="openAnnulTransfer(item)"
            />
            <v-list-item
              v-if="canReverseTransfer(item)"
              prepend-icon="mdi-undo-variant"
              title="Reversar anulación"
              base-color="warning"
              :disabled="reversingTransferId === item.id"
              @click="openReverseAnnulment(item)"
            />
          </v-list>
        </v-menu>
      </template>
    </v-data-table-server>
  </v-card>

  <v-dialog
    v-model="linkedOrderDialog"
    :fullscreen="isDialogFullscreen"
    :max-width="isDialogFullscreen ? undefined : 1100"
  >
    <v-card rounded="xl" class="enterprise-dialog">
      <v-card-title class="d-flex align-center justify-space-between ga-3">
        <div>
          <div class="text-subtitle-1 font-weight-bold">Orden de compra vinculada</div>
          <div class="text-caption text-medium-emphasis">
            Consulta de solo lectura
          </div>
        </div>
        <v-btn
          icon="mdi-close"
          variant="text"
          aria-label="Cerrar detalle de la orden de compra"
          @click="linkedOrderDialog = false"
        />
      </v-card-title>
      <v-divider />
      <v-progress-linear v-if="linkedOrderLoading" indeterminate color="primary" />
      <v-card-text class="pt-4">
        <v-alert v-if="linkedOrderError" type="error" variant="tonal">
          {{ linkedOrderError }}
        </v-alert>

        <template v-else-if="linkedOrder">
          <div class="purchase-order-summary">
            <article>
              <span>Código</span>
              <strong>{{ linkedOrder.codigo || "-" }}</strong>
            </article>
            <article>
              <span>Fecha de emisión</span>
              <strong>{{ formatDateOnly(linkedOrder.fecha_emision, "-") }}</strong>
            </article>
            <article>
              <span>Fecha requerida</span>
              <strong>{{ formatDateOnly(linkedOrder.fecha_requerida, "-") }}</strong>
            </article>
            <article>
              <span>Estado</span>
              <v-chip size="small" variant="tonal" color="info">
                {{ linkedOrder.estado || "-" }}
              </v-chip>
            </article>
            <article>
              <span>Proveedor</span>
              <strong>{{ linkedOrder.proveedor_nombre || "-" }}</strong>
              <small v-if="linkedOrder.proveedor_identificacion">
                {{ linkedOrder.proveedor_identificacion }}
              </small>
            </article>
            <article>
              <span>Bodega</span>
              <strong>{{ linkedOrder.bodega_label || "-" }}</strong>
            </article>
            <article>
              <span>Referencia</span>
              <strong>{{ linkedOrder.referencia || "-" }}</strong>
            </article>
            <article>
              <span>Condición de pago</span>
              <strong>{{ linkedOrder.condicion_pago || "-" }}</strong>
            </article>
            <article>
              <span>Vendedor / sede</span>
              <strong>{{ linkedOrder.vendedor || "-" }}</strong>
            </article>
            <article class="purchase-order-summary__wide">
              <span>Observación</span>
              <strong>{{ linkedOrder.observacion || "-" }}</strong>
            </article>
          </div>

          <div class="text-subtitle-1 font-weight-bold mt-6 mb-2">Materiales</div>
          <div class="transfer-details-table">
            <table class="details-table purchase-order-details-table">
              <thead>
                <tr>
                  <th>Material</th>
                  <th class="text-right">Cantidad</th>
                  <th v-if="canViewCosts" class="text-right">Costo unitario</th>
                  <th v-if="canViewCosts" class="text-right">Descuento</th>
                  <th v-if="canViewCosts" class="text-right">IVA</th>
                  <th v-if="canViewCosts" class="text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="detail in linkedOrder.detalles || []" :key="detail.id || detail.producto_id">
                  <td>
                    <strong>{{ detail.nombre_producto || detail.codigo_producto || "-" }}</strong>
                    <div v-if="detail.descripcion_producto" class="text-caption text-medium-emphasis">
                      {{ detail.descripcion_producto }}
                    </div>
                  </td>
                  <td class="text-right">{{ formatNumber(detail.cantidad) }}</td>
                  <td v-if="canViewCosts" class="text-right">{{ formatCurrency(detail.costo_unitario) }}</td>
                  <td v-if="canViewCosts" class="text-right">{{ formatCurrency(detail.descuento) }}</td>
                  <td v-if="canViewCosts" class="text-right">{{ formatCurrency(detail.iva_total) }}</td>
                  <td v-if="canViewCosts" class="text-right font-weight-bold">{{ formatCurrency(detail.total) }}</td>
                </tr>
                <tr v-if="!linkedOrder.detalles?.length">
                  <td :colspan="canViewCosts ? 6 : 2" class="text-center text-medium-emphasis py-4">
                    La orden de compra no registra materiales.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div v-if="canViewCosts" class="purchase-order-totals mt-4">
            <span>Subtotal: <strong>{{ formatCurrency(linkedOrder.subtotal) }}</strong></span>
            <span>Descuento: <strong>{{ formatCurrency(linkedOrder.descuento_total) }}</strong></span>
            <span>IVA: <strong>{{ formatCurrency(linkedOrder.iva_total) }}</strong></span>
            <span>Total: <strong>{{ formatCurrency(linkedOrder.total) }}</strong></span>
          </div>
        </template>
      </v-card-text>
      <v-divider />
      <v-card-actions class="pa-4">
        <v-spacer />
        <v-btn variant="text" @click="linkedOrderDialog = false">Cerrar</v-btn>
        <v-btn
          v-if="canViewCosts && canDownloadPurchaseOrderPdf && linkedOrder"
          color="primary"
          prepend-icon="mdi-file-pdf-box"
          :loading="linkedOrderPdfDownloading"
          @click="downloadLinkedPurchaseOrderPdf"
        >
          Descargar OC en PDF
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>

  <v-dialog v-model="annulDialog" :max-width="520">
    <v-card rounded="xl" class="enterprise-dialog">
      <v-card-title class="text-subtitle-1 font-weight-bold">
        {{
          isForcedAuthorizedGuideAnnulment
            ? "Confirmar anulación forzada"
            : "Anular transferencia de bodega"
        }}
      </v-card-title>
      <v-card-text>
        <template v-if="!isForcedAuthorizedGuideAnnulment">
          ¿Seguro que deseas anular la transferencia
          <strong>{{ annullingTransfer?.codigo || "" }}</strong>?
          <template v-if="isMatrixReceipt(annullingTransfer)">
            Las cantidades volverán al saldo pendiente de la OC y el ingreso de compra seguirá vigente.
          </template>
          <template v-else>
            Se liberarán las cantidades pendientes y se revertirá únicamente el inventario de
            las recepciones aprobadas. Se conservará la auditoría.
          </template>
        </template>
        <v-alert
          v-if="isForcedAuthorizedGuideAnnulment"
          type="warning"
          variant="tonal"
          class="mt-2"
        >
          <p class="font-weight-bold mb-2">
            ¿Confirmas que la guía de remisión asociada a la transferencia
            {{ annullingTransfer?.codigo || "" }} ya fue anulada directamente en el SRI?
          </p>
          Justice KPI no anula la guía ante el SRI. Al continuar, solo se anulará la
          transferencia en el sistema, se liberarán pendientes y se revertirán los movimientos de las cantidades aprobadas.
        </v-alert>
      </v-card-text>
      <v-card-actions class="pa-4">
        <v-spacer />
        <v-btn variant="text" @click="annulDialog = false">Cancelar</v-btn>
        <v-btn color="error" :loading="annullingTransferId !== ''" @click="confirmAnnulTransfer">
          {{
            isForcedAuthorizedGuideAnnulment
              ? "Sí, ya fue anulada en el SRI"
              : "Anular"
          }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>

  <v-dialog v-model="reverseAnnulmentDialog" :max-width="560">
    <v-card rounded="xl" class="enterprise-dialog">
      <v-card-title class="text-subtitle-1 font-weight-bold">
        Reversar anulación de la transferencia
      </v-card-title>
      <v-card-text>
        ¿Seguro que deseas reversar la anulación de la transferencia
        <strong>{{ reversingTransfer?.codigo || "" }}</strong>?
        <template v-if="isMatrixReceipt(reversingTransfer)">
          Se aplicarán otra vez las cantidades al saldo de la OC. El inventario de Matriz conservará el ingreso registrado.
        </template>
        <template v-else>
          La transferencia recupera su estado previo: se reaplican las cantidades ya aprobadas y se reservan las pendientes.
          La orden de compra conserva la diferencia entre cantidades comprometidas y transferidas.
        </template>
        <v-alert v-if="!isMatrixReceipt(reversingTransfer)" type="info" variant="tonal" class="mt-3">
          Si el material ya se consumió después de anular, el stock de origen no
          alcanzará para devolverlo y la operación se detendrá sin cambiar nada.
        </v-alert>
        <v-alert
          v-if="reversingTransfer?.guia_remision_id"
          type="warning"
          variant="tonal"
          class="mt-3"
        >
          La guía de remisión vuelve a un estado vigente en Justice KPI, pero el
          SRI es la fuente de verdad: usa "Consultar SRI" después de reversar
          para refrescar su estado real.
        </v-alert>
      </v-card-text>
      <v-card-actions class="pa-4">
        <v-spacer />
        <v-btn variant="text" @click="reverseAnnulmentDialog = false">Cancelar</v-btn>
        <v-btn
          color="warning"
          :loading="reversingTransferId !== ''"
          @click="confirmReverseAnnulment"
        >
          Reversar anulación
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>

  <v-dialog
    v-model="dialog"
    :fullscreen="isDialogFullscreen"
    :max-width="isDialogFullscreen ? undefined : 1440"
  >
    <v-card rounded="xl" class="enterprise-dialog">
      <v-card-title class="text-subtitle-1 font-weight-bold">
        {{ editingTransfer ? `Editar transferencia ${editingTransfer.codigo}` : 'Nueva transferencia de bodega' }}
      </v-card-title>
      <v-divider />
      <v-card-text class="pt-4 section-surface">
        <v-alert v-if="editingTransfer" type="info" variant="tonal" class="mb-4">
          Puedes editar mientras no exista una guía ni recepciones activas. Al guardar se actualizarán las cantidades reservadas.
        </v-alert>
        <fieldset class="guide-form-fieldset" :disabled="saving">
        <v-row dense>
          <v-col cols="12" md="5">
            <v-autocomplete
              v-model="form.orden_compra_id"
              :items="pendingOrderOptions"
              item-title="title"
              item-value="value"
              label="Orden de compra para precarga (opcional)"
              variant="outlined"
              clearable
              :loading="orderLoading"
              :disabled="saving || Boolean(editingTransfer)"
            />
          </v-col>
          <v-col cols="12" md="2">
            <v-text-field
              v-model="form.fecha_transferencia"
              type="date"
              label="Fecha de transferencia"
              variant="outlined"
            />
          </v-col>
          <v-col cols="12" md="5">
            <v-text-field
              :model-value="selectedOrder?.proveedor_nombre || 'Transferencia manual'"
              label="Proveedor / origen de la solicitud"
              variant="outlined"
              readonly
            />
          </v-col>

          <v-col cols="12" md="5">
            <v-text-field
              v-if="selectedOrder"
              :model-value="sourceWarehouseLabel"
              label="Bodega origen"
              variant="outlined"
              readonly
            />
            <v-select
              v-else
              v-model="form.bodega_origen_id"
              :items="editableSourceWarehouseOptions"
              item-title="title"
              item-value="value"
              label="Bodega origen"
              variant="outlined"
            />
          </v-col>

          <v-col cols="12" md="4">
            <v-select
              v-model="form.bodega_destino_id"
              :items="destinationWarehouseOptions"
              item-title="title"
              item-value="value"
              label="Bodega destino"
              variant="outlined"
            />
          </v-col>

          <v-col cols="12">
            <v-textarea
              v-model="form.observacion"
              label="Observación"
              variant="outlined"
              rows="2"
              auto-grow
            />
          </v-col>
        </v-row>
        </fieldset>

        <v-progress-linear
          v-if="orderLoading"
          indeterminate
          color="primary"
          rounded
          class="mb-4"
        />

        <div class="d-flex align-center justify-space-between mb-2" style="gap: 8px; flex-wrap: wrap;">
          <div>
            <div class="text-subtitle-1 font-weight-bold">Materiales de la transferencia</div>
            <div class="text-body-2 text-medium-emphasis">
              {{ matrixReceiptSelected
                ? 'Indica las cantidades que quedarán en Matriz. Al guardar se registrará el ingreso pendiente de la OC y se actualizará su saldo.'
                : selectedOrder
                ? 'Indica las cantidades a enviar desde la compra. Destino confirmará lo recibido en Recepción de bodega.'
                : 'Agrega los materiales que quedarán reservados hasta aprobar su recepción en destino.' }}
            </div>
          </div>
          <v-btn
            color="primary"
            variant="tonal"
            prepend-icon="mdi-plus"
            :disabled="Boolean(selectedOrder) && !availableOrderLineOptions.length"
            @click="addDetail"
          >
            Agregar material
          </v-btn>
        </div>

        <div class="transfer-details-table">
          <table class="details-table">
            <thead>
              <tr>
                <th>Código</th>
                <th>Material</th>
                <th>Cant. nuevo</th>
                <th>Cant. usado</th>
                <th>Stock por condición</th>
                <th>Total transferible</th>
                <th v-if="canViewCosts">Costo ref.</th>
                <th v-if="canViewCosts">Subtotal ref.</th>
                <th>Obs.</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="detail in form.detalles" :key="detail.local_id">
                <td>{{ detail.codigo_producto || "-" }}</td>
                <td>
                  <!-- Con una orden precargada solo se pueden elegir sus propias
                       lineas: el stock que se mueve es el que la orden
                       preaprobo, y un material que no se compro no tiene nada
                       que mover. -->
                  <v-autocomplete
                    v-if="selectedOrder"
                    v-model="detail.orden_compra_det_id"
                    :items="orderLineOptionsFor(detail)"
                    item-title="title"
                    item-value="value"
                    label="Material de la orden"
                    variant="outlined"
                    hide-details
                    :disabled="orderLoading"
                    @update:model-value="handleOrderLineChange(detail)"
                  />
                  <v-autocomplete
                    v-else
                    v-model="detail.producto_id"
                    :items="productOptions"
                    item-title="title"
                    item-value="value"
                    label="Material"
                    variant="outlined"
                    hide-details
                    @update:model-value="handleDetailProductChange(detail)"
                  />
                </td>
                <td>
                  <!-- Editable: muchas veces no llega todo lo que se pidio y la
                       transferencia se hace solo con lo recibido. El tope sigue
                       siendo el saldo preaprobado de la orden. -->
                  <v-text-field
                    v-if="selectedOrder"
                    v-model="detail.cantidad"
                    type="number"
                    min="0"
                    step="0.0001"
                    label="Nuevo"
                    variant="outlined"
                    :disabled="orderLoading || !detail.orden_compra_det_id"
                    :error="detailExceedsStock(detail)"
                    hide-details
                  />
                  <v-text-field
                    v-else-if="usesCriticalStockFallback(getTransferStockRow(detail))"
                    v-model="detail.cantidad_critico"
                    type="number"
                    min="0"
                    step="0.0001"
                    label="Crítico"
                    variant="outlined"
                    :error="detailExceedsStock(detail)"
                    hide-details
                  />
                  <v-text-field
                    v-else
                    v-model="detail.cantidad_nuevo"
                    type="number"
                    min="0"
                    step="0.0001"
                    label="Nuevo"
                    variant="outlined"
                    :disabled="!detail.producto_id || getConditionStock(getTransferStockRow(detail), 'NUEVO') <= 0"
                    :error="detailExceedsStock(detail)"
                    hide-details
                  />
                </td>
                <td>
                  <v-text-field
                    v-model="detail.cantidad_usado"
                    type="number"
                    min="0"
                    step="0.0001"
                    label="Usado"
                    variant="outlined"
                    :disabled="Boolean(selectedOrder) || !detail.producto_id || usesCriticalStockFallback(getTransferStockRow(detail)) || getConditionStock(getTransferStockRow(detail), 'USADO') <= 0"
                    :error="detailExceedsStock(detail)"
                    hide-details
                  />
                </td>
                <td>
                  <div v-if="detail.producto_id" class="stock-breakdown-cell">
                    <div><strong>Nuevo:</strong> {{ formatNumber(getConditionStock(getTransferStockRow(detail), 'NUEVO')) }}</div>
                    <div><strong>Usado:</strong> {{ formatNumber(getConditionStock(getTransferStockRow(detail), 'USADO')) }}</div>
                    <div v-if="getConditionStock(getTransferStockRow(detail), 'CRITICO') > 0">
                      <strong>Crítico:</strong> {{ formatNumber(getConditionStock(getTransferStockRow(detail), 'CRITICO')) }}
                    </div>
                    <div class="text-caption text-medium-emphasis mt-1">
                      Reservado OT: {{ formatNumber(toNumber(getTransferStockRow(detail)?.cantidad_reservada_activa)) }}
                    </div>
                    <div class="text-caption text-medium-emphasis">
                      Pendiente recepción: {{ formatNumber(toNumber(getTransferStockRow(detail)?.cantidad_pendiente_transferencia)) }}
                    </div>
                  </div>
                  <span v-else class="text-caption text-medium-emphasis">Selecciona un material</span>
                </td>
                <td>
                  <!-- Con una orden precargada este es el total que se mueve, y
                       en una transferencia de compra todo entra como NUEVO: es
                       la misma cifra que "Cant. nuevo", enlazada al mismo dato
                       para que se pueda teclear en cualquiera de las dos. El
                       tope preaprobado queda debajo, como referencia. -->
                  <v-text-field
                    v-if="selectedOrder"
                    v-model="detail.cantidad"
                    type="number"
                    min="0"
                    step="0.0001"
                    label="Total a transferir"
                    variant="outlined"
                    :disabled="orderLoading || !detail.orden_compra_det_id"
                    :error="detailExceedsStock(detail)"
                    hide-details
                  />
                  <v-text-field
                    v-else
                    :model-value="formatNumber(getTotalTransferableStock(detail))"
                    label="Disponible real"
                    variant="outlined"
                    readonly
                    hide-details
                  />
                  <div v-if="detail.producto_id" class="text-caption mt-1" :class="detailExceedsStock(detail) ? 'text-error' : 'text-medium-emphasis'">
                    {{ selectedOrder
                      ? `Saldo preaprobado: ${formatNumber(getTotalTransferableStock(detail))}`
                      : `Solicitado: ${formatNumber(getDetailRequestedTotal(detail))}` }}
                  </div>
                  <div v-if="detailExceedsStock(detail)" class="text-caption text-error mt-1">
                    Revisa el reparto Nuevo/Usado: supera el stock de una condición o el total transferible.
                  </div>
                </td>
                <td v-if="canViewCosts" class="text-right font-weight-medium">
                  {{ formatCurrency(detail.costo_unitario) }}
                </td>
                <td v-if="canViewCosts" class="text-right font-weight-bold">
                  {{ formatCurrency(detailSubtotal(detail)) }}
                </td>
                <td>
                  <v-text-field
                    v-model="detail.observacion"
                    variant="outlined"
                    hide-details
                  />
                </td>
                <td class="text-center">
                  <v-btn
                    icon="mdi-delete"
                    variant="text"
                    color="error"
                    @click="removeDetail(detail.local_id)"
                  />
                </td>
              </tr>
              <tr v-if="!form.detalles.length">
                <td :colspan="canViewCosts ? 10 : 8" class="text-center text-medium-emphasis py-4">
                  No hay materiales cargados para esta transferencia.
                </td>
              </tr>
            </tbody>
            <tfoot v-if="canViewCosts">
              <tr>
                <td colspan="6" class="text-right font-weight-bold">Total referencial</td>
                <td></td>
                <td class="text-right font-weight-bold">{{ formatCurrency(totalReferentialAmount) }}</td>
                <td colspan="2" class="text-right font-weight-bold">Cantidad total: {{ formatNumber(totalQuantity) }}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </v-card-text>
      <v-divider />
      <v-card-actions class="justify-end pa-4">
        <v-btn variant="text" :disabled="saving" @click="dialog = false">Cancelar</v-btn>
        <v-btn color="primary" :loading="saving" :disabled="orderLoading" @click="saveTransfer">
          {{ editingTransfer ? 'Guardar cambios' : 'Guardar transferencia' }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>

  <v-dialog
    v-model="sriConfigDialog"
    :fullscreen="isDialogFullscreen"
    :max-width="isDialogFullscreen ? undefined : 1100"
  >
    <v-card rounded="xl" class="enterprise-dialog">
      <v-card-title class="text-subtitle-1 font-weight-bold">
        Configuracion SRI global
      </v-card-title>
      <v-divider />
      <v-card-text class="pt-4 section-surface">
        <v-row dense>
          <v-col cols="12" md="4">
            <v-select
              v-model="sriConfigForm.ambiente_default"
              :items="environmentOptions"
              label="Ambiente por defecto"
              variant="outlined"
            />
          </v-col>
          <v-col cols="12" md="4">
            <v-alert type="info" variant="tonal">
              Configuración global para guías de remisión.
            </v-alert>
          </v-col>
          <v-col cols="12" md="2">
            <v-text-field v-model="sriConfigForm.estab" label="Estab" variant="outlined" maxlength="3" />
          </v-col>
          <v-col cols="12" md="2">
            <v-text-field v-model="sriConfigForm.pto_emi" label="Punto emisor" variant="outlined" maxlength="3" />
          </v-col>

          <v-col cols="12" md="4">
            <v-text-field
              v-model="sriConfigForm.ruc"
              label="RUC emisor"
              variant="outlined"
              maxlength="13"
              :loading="sriTaxpayerLookupLoading"
              hint="Al completar los 13 dígitos se consultará el SRI automáticamente."
              persistent-hint
            />
          </v-col>
          <v-col cols="12" md="4">
            <v-text-field
              model-value="Automático por cada documento"
              label="Código numérico"
              variant="outlined"
              readonly
            />
          </v-col>
          <v-col cols="12" md="4">
            <v-select v-model="sriConfigForm.obligado_contabilidad" :items="yesNoOptions" label="Obligado a llevar contabilidad" variant="outlined" />
          </v-col>

          <v-col cols="12" v-if="sriTaxpayerLookupError">
            <v-alert type="warning" variant="tonal">
              {{ sriTaxpayerLookupError }}
            </v-alert>
          </v-col>

          <v-col cols="12" md="5">
            <v-text-field v-model="sriConfigForm.razon_social" label="Razón social" variant="outlined" />
          </v-col>
          <v-col cols="12" md="4">
            <v-text-field v-model="sriConfigForm.nombre_comercial" label="Nombre comercial" variant="outlined" />
          </v-col>

          <v-col cols="12" md="6">
            <v-text-field v-model="sriConfigForm.dir_matriz" label="Dirección matriz" variant="outlined" />
          </v-col>
          <v-col cols="12" md="6">
            <v-text-field v-model="sriConfigForm.dir_establecimiento" label="Dirección establecimiento" variant="outlined" />
          </v-col>

          <v-col cols="12" md="4">
            <v-switch
              v-model="sriConfigSpecialTaxpayerEnabled"
              color="primary"
              inset
              label="Contribuyente especial"
              hint="Actívalo solo si tienes número de resolución."
              persistent-hint
            />
          </v-col>
          <v-col cols="12" md="4" v-if="sriConfigSpecialTaxpayerEnabled">
            <v-text-field
              v-model="sriConfigForm.contribuyente_especial"
              label="Resolución contribuyente especial"
              variant="outlined"
              maxlength="5"
              hint="Solo números, entre 3 y 5 dígitos."
              persistent-hint
            />
          </v-col>
          <v-col
            cols="12"
            v-if="sriConfigSpecialTaxpayerEnabled && sriConfigMeta.special_taxpayer_reported && !sriConfigForm.contribuyente_especial"
          >
            <v-alert type="info" variant="tonal">
              El SRI reporta al emisor como contribuyente especial, pero no devolvio una resolucion numerica valida. La guia solo enviara este dato cuando exista ese codigo.
            </v-alert>
          </v-col>
          <v-col cols="12" md="4">
            <v-text-field v-model="sriConfigForm.info_adicional_email" label="Email adicional" variant="outlined" />
          </v-col>
          <v-col cols="12" md="4">
            <v-text-field v-model="sriConfigForm.info_adicional_telefono" label="Teléfono adicional" variant="outlined" />
          </v-col>

          <v-col cols="12" md="6">
            <v-text-field v-model="sriConfigForm.dir_partida_default" label="Dirección partida por defecto" variant="outlined" />
          </v-col>
        </v-row>

        <template v-if="canManageSriSignature">
          <v-divider class="my-4" />

        <div class="text-subtitle-2 font-weight-bold mb-2">Firma electrónica global del sistema (.p12)</div>

        <v-row dense>
          <v-col cols="12" md="5">
            <v-file-input
              v-model="sriCertificateFile"
              label="Archivo .p12 global"
              variant="outlined"
              accept=".p12"
              prepend-icon="mdi-lock-outline"
              show-size
            />
          </v-col>
          <v-col cols="12" md="4">
            <v-text-field
              v-model="sriCertificatePassword"
              label="Clave del certificado"
              variant="outlined"
              type="password"
            />
          </v-col>
          <v-col cols="12" md="3" class="d-flex align-center">
            <v-btn
              color="primary"
              block
              prepend-icon="mdi-content-save"
              :loading="sriSignatureSaving"
              @click="saveGlobalSriSignature"
            >
              Guardar firma global
            </v-btn>
          </v-col>
        </v-row>

        <div
          v-if="sriConfigMeta.cert_subject || sriConfigMeta.cert_valid_to"
          class="text-body-2 text-medium-emphasis mt-2"
        >
          Firma global:
          <strong>{{ sriConfigMeta.certificate_filename || 'certificado.p12' }}</strong>
          <span v-if="sriConfigMeta.cert_subject"> - {{ sriConfigMeta.cert_subject }}</span>
          <span v-if="sriConfigMeta.cert_valid_to"> - Vigencia hasta {{ formatDate(sriConfigMeta.cert_valid_to) }}</span>
        </div>
        </template>
      </v-card-text>
      <v-divider />
      <v-card-actions class="justify-end pa-4">
        <v-btn variant="text" @click="sriConfigDialog = false">Cerrar</v-btn>
        <v-btn color="primary" :loading="sriConfigSaving" @click="saveSriConfig">
          Guardar configuración
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>

  <v-dialog
    v-model="guideDialog"
    :fullscreen="isDialogFullscreen"
    :max-width="isDialogFullscreen ? undefined : 1250"
    :persistent="guideSaving || guideAuthorizing || guidePreviewLoading"
  >
    <v-card rounded="xl" class="enterprise-dialog">
      <v-card-title class="text-subtitle-1 font-weight-bold">
        Generar guía de remisión electrónica
      </v-card-title>
      <v-divider />
      <v-card-text class="pt-4 section-surface">

        <v-row dense>
          <v-col cols="12" md="6">
            <v-text-field :model-value="guideContext.transferencia?.codigo || ''" label="Transferencia" variant="outlined" readonly />
          </v-col>
          <v-col cols="12" md="6">
            <v-text-field :model-value="guideContext.sucursal?.nombre || ''" label="Sucursal emisora" variant="outlined" readonly />
          </v-col>
          <v-col cols="12" md="6">
            <v-text-field :model-value="guideContext.transferencia?.bodega_origen_label || ''" label="Bodega origen" variant="outlined" readonly />
          </v-col>
          <v-col cols="12" md="6">
            <v-text-field :model-value="guideContext.transferencia?.bodega_destino_label || ''" label="Bodega destino" variant="outlined" readonly />
          </v-col>

          <v-col cols="12" md="3">
            <div class="d-flex flex-column justify-center h-100">
              <div class="text-caption text-medium-emphasis mb-2">Ambiente SRI configurado</div>
              <div class="d-flex align-center flex-wrap" style="gap: 8px;">
                <v-chip
                  label
                  variant="tonal"
                  prepend-icon="mdi-server-security"
                  :color="guideEnvironmentChipColor"
                >
                  {{ guideEnvironment }}
                </v-chip>
                
              </div>
            </div>
          </v-col>
          <v-col cols="12" md="3">
            <v-text-field v-model="guideForm.fecha_emision" type="date" label="Fecha emisión" variant="outlined" />
          </v-col>
          <v-col cols="12" md="3">
            <v-text-field v-model="guideForm.fecha_ini_transporte" type="date" label="Fecha inicio transporte" variant="outlined" />
          </v-col>
          <v-col cols="12" md="3">
            <v-text-field v-model="guideForm.fecha_fin_transporte" type="date" label="Fecha fin transporte" variant="outlined" />
          </v-col>

          <v-col cols="12" md="6">
            <v-text-field
              v-model="guideForm.dir_partida"
              label="Dirección partida"
              variant="outlined"
              readonly              
            />
          </v-col>
          <v-col cols="12" md="6">
            <v-text-field
              v-model="guideForm.dir_destinatario"
              label="Dirección destinatario"
              variant="outlined"
              readonly              
            />
          </v-col>
          <template v-if="!hasGuideSupplierFromOrder">
            <v-col cols="12" md="3">
              <v-text-field
                v-model="guideForm.proveedor_identificacion"
                label="RUC proveedor"
                variant="outlined"
                maxlength="13"
                :loading="guideProviderLookupLoading"
                hint="Debe tener 13 dígitos."
                persistent-hint
              />
            </v-col>
            <v-col cols="12" md="5">
              <v-text-field
                v-model="guideForm.proveedor_razon_social"
                label="Razón social proveedor"
                variant="outlined"
              />
            </v-col>
            <v-col cols="12" md="4">
              <v-text-field
                v-model="guideForm.proveedor_nombre_comercial"
                label="Nombre comercial proveedor"
                variant="outlined"
              />
            </v-col>
            <v-col cols="12">
              <v-text-field
                v-model="guideForm.proveedor_direccion"
                label="Dirección proveedor"
                variant="outlined"
              />
            </v-col>
            <v-col cols="12" v-if="guideProviderLookupError">
              <v-alert type="warning" variant="tonal">
                {{ guideProviderLookupError }}
              </v-alert>
            </v-col>
          </template>

          <v-col cols="12">
            <v-autocomplete
              v-model="guideTransporterSelection"
              :search="guideTransporterSearch"
              :items="guideTransporterOptions"
              item-title="title"
              item-value="value"
              label="Seleccionar transportista guardado"
              variant="outlined"
              :loading="guideTransportersLoading"
              clearable
              auto-select-first
              no-data-text="Sin transportistas registrados"
              @update:search="handleGuideTransporterSearch"
              @update:model-value="handleGuideTransporterSelection"
            />
          </v-col>
          <v-col cols="12" md="6">
            <v-text-field v-model="guideForm.razon_social_transportista" label="Razón social transportista" variant="outlined" />
          </v-col>
          <v-col cols="12" md="2">
            <v-select v-model="guideForm.tipo_identificacion_transportista" :items="transportIdTypeOptions" label="Tipo ID transportista" variant="outlined" />
          </v-col>
          <v-col cols="12" md="2">
            <v-text-field
              v-model="guideForm.identificacion_transportista"
              :label="transportIdentificationLabel"
              variant="outlined"
              :maxlength="transportIdentificationMaxLength"
              :hint="transportIdentificationHint"
              persistent-hint
              :readonly="guideForm.tipo_identificacion_transportista === '07'"
            />
          </v-col>
          <v-col cols="12" md="2">
            <v-text-field v-model="guideForm.placa" label="Placa" variant="outlined" />
          </v-col>

          <v-col cols="12" md="4">
            <v-combobox
              v-model="guideForm.identificacion_destinatario"
              :search="guideRecipientSearch"
              :items="guideRecipientOptions"
              item-title="title"
              item-value="value"
              label="Identificación destinatario"
              variant="outlined"
              :loading="guideRecipientLookupLoading || guideRecipientsLoading"
              hint="Si ingresas un RUC de 13 dígitos se consultará el SRI."
              persistent-hint
              clearable
              auto-select-first
              no-data-text="Sin destinatarios registrados"
              @update:search="handleGuideRecipientSearch"
              @update:model-value="handleGuideRecipientSelection"
            />
          </v-col>
          <v-col cols="12" md="4">
            <v-text-field v-model="guideForm.razon_social_destinatario" label="Razón social destinatario" variant="outlined" />
          </v-col>
          <v-col cols="12" md="4">
            <v-text-field v-model="guideForm.cod_estab_destino" label="Código estab. destino" variant="outlined" />
          </v-col>

          <v-col cols="12" md="6">
            <v-text-field v-model="guideForm.motivo_traslado" label="Motivo de traslado" variant="outlined" />
          </v-col>
          <v-col cols="12" v-if="guideRecipientLookupError">
            <v-alert type="warning" variant="tonal">
              {{ guideRecipientLookupError }}
            </v-alert>
          </v-col>

          <v-col cols="12" md="6">
            <v-text-field v-model="guideForm.info_adicional_email" label="Info adicional: email" variant="outlined" />
          </v-col>
          <v-col cols="12" md="6">
            <v-text-field v-model="guideForm.info_adicional_telefono" label="Info adicional: teléfono" variant="outlined" />
          </v-col>
        </v-row>

        <div class="d-flex align-center justify-space-between mt-4 mb-2" style="gap: 8px; flex-wrap: wrap;">
          <div>
            <div class="text-subtitle-1 font-weight-bold">Detalle incluido en la guía</div>            
          </div>
        </div>

        <div class="transfer-details-table">
          <table class="details-table compact-table">
            <thead>
              <tr>
                <th>Código</th>
                <th>Descripción</th>
                <th>Cantidad</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="detail in guideContext.transferencia?.detalles || []" :key="detail.id || detail.producto_id">
                <td>{{ detail.codigo_producto || '-' }}</td>
                <td>{{ formatTransferProductLabel(detail.producto_id, detail.nombre_producto) }}</td>
                <td>{{ formatNumber(detail.cantidad) }}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div v-if="generatedGuide" class="mt-4 guide-status-summary">
          <div class="d-flex align-center justify-space-between flex-wrap" style="gap: 8px;">
            <div class="text-body-2">
              Guía <strong>{{ generatedGuide.numero_guia || generatedGuide.clave_acceso || "generada" }}</strong>
              lista para revisión.
            </div>
            <div class="d-flex flex-wrap" style="gap: 8px;">
              <v-chip
                v-if="generatedGuide.estado_emision"
                size="small"
                variant="tonal"
                :color="guideStatusVariant"
              >
                {{ generatedGuide.estado_emision }}
              </v-chip>
              <v-chip
                v-if="generatedGuide.sri_estado"
                size="small"
                variant="outlined"
                :color="guideStatusVariant"
              >
                SRI: {{ generatedGuide.sri_estado }}
              </v-chip>
            </div>
          </div>
          <div
            v-for="(message, index) in summarizeGuideSriMessages(generatedGuide)"
            :key="`${generatedGuide.id}-sri-${index}`"
            class="text-body-2 text-medium-emphasis mt-2"
          >
            {{ message }}
          </div>
          <v-alert
            v-if="isCurrentGuideAuthorizationPending"
            type="info"
            variant="tonal"
            density="comfortable"
            class="mt-3"
          >
            {{ generatedGuide?.estado_emision === "SIN_RESPUESTA"
              ? "El SRI no respondió. Se consultará la clave sin duplicar el envío."
              : "Autorización pendiente. Puedes consultar el estado de la clave sin reenviar la guía." }}
          </v-alert>
          <v-alert
            v-if="isCurrentGuideZeroStatus"
            type="warning"
            variant="tonal"
            density="comfortable"
            class="mt-3"
          >
            El SRI devolvió estado 0. Regenera la guía antes de volver a solicitar autorización.
          </v-alert>
          <v-checkbox
            v-if="isCurrentGuideZeroStatus && canManuallyConfirmGuideAuthorization"
            v-model="manualSriAuthorizationConfirmed"
            class="mt-2"
            color="warning"
            density="comfortable"
            hide-details
            :disabled="manualSriAuthorizationLoading"
            :loading="manualSriAuthorizationLoading"
            label="Confirmo que validé esta guía directamente en el portal SRI y consta como autorizada"
            @update:model-value="confirmManualSriAuthorization"
          />
        </div>

        <div v-if="guidePreviewLoading" class="guide-preview-loading mt-4">
          <div class="text-body-2 font-weight-medium mb-2">Generando vista previa del PDF...</div>
          <v-progress-linear indeterminate color="primary" rounded height="8" />
        </div>

        <v-card
          v-else-if="guidePreviewUrl"
          variant="outlined"
          rounded="xl"
          class="mt-4 guide-preview-card"
        >
          <div class="d-flex align-center justify-space-between flex-wrap px-4 pt-4" style="gap: 8px;">
            <div>
              <div class="text-subtitle-1 font-weight-bold">Vista previa PDF</div>
              <div class="text-body-2 text-medium-emphasis">
                Revisa la guía generada antes de autorizarla en el SRI.
              </div>
            </div>
            <v-btn
              variant="tonal"
              prepend-icon="mdi-open-in-new"
              @click="openGuidePreviewInNewTab"
            >
              Abrir PDF
            </v-btn>
          </div>
          <div class="guide-preview-frame-wrapper">
            <iframe :src="guidePreviewUrl" title="Vista previa de guía de remisión" class="guide-preview-frame" />
          </div>
        </v-card>
      </v-card-text>
      <v-divider />
      <v-card-actions class="justify-end pa-4">
        <v-btn variant="text" @click="closeGuideDialog">Cerrar</v-btn>
        <v-btn
          v-if="generatedGuide?.id"
          variant="text"
          prepend-icon="mdi-download"
          :disabled="guidePreviewLoading"
          @click="downloadCurrentGuideRidePdf"
        >
          RIDE PDF
        </v-btn>
        <v-btn
          v-if="generatedGuide?.id && generatedGuide.has_xml_authorized"
          variant="text"
          prepend-icon="mdi-file-code-outline"
          @click="downloadCurrentGuideXml('authorized')"
        >
          XML autorizado SRI
        </v-btn>
        <v-btn
          v-if="generatedGuide?.id && generatedGuide.has_xml_signed && isCurrentGuideAuthorized"
          variant="text"
          prepend-icon="mdi-download"
          @click="downloadCurrentGuideXml('signed')"
        >
          XML firmado
        </v-btn>
        <v-btn
          v-if="!isCurrentGuideAuthorized || isSuperAdministrator(auth.user)"
          color="primary"
          :loading="guideSaving"
          :disabled="!canGenerateOrRegenerateCurrentGuide"
          @click="generateGuide"
        >
          {{ isGuideRegenerationFlow ? "Regenerar guía" : "Generar guía" }}
        </v-btn>
        <v-btn
          v-if="!isCurrentGuideAuthorized"
          color="success"
          variant="tonal"
          :disabled="!canAuthorizeCurrentGuide"
          :loading="guideAuthorizing"
          @click="authorizeGuide"
        >
          {{ isCurrentGuideAuthorizationPending ? "Consultar por clave" : "Autorizar en SRI" }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>

  <v-dialog
    :model-value="movementDocument.open"
    :fullscreen="mdAndDown"
    :max-width="mdAndDown ? undefined : 1080"
    scrollable
    @update:model-value="(value: boolean) => !value && closeMovementDocument()"
  >
    <v-card rounded="xl" class="enterprise-dialog">
      <v-card-title class="d-flex align-center justify-space-between flex-wrap px-5 py-4" style="gap: 12px">
        <div>
          <div class="text-h6 font-weight-bold">{{ movementDocumentTitle }}</div>
          <div class="text-body-2 text-medium-emphasis">
            {{ movementDocument.documentNumber || "Sin número" }} ·
            transferencia {{ movementDocument.transferCode || "-" }}
          </div>
        </div>
        <v-btn icon="mdi-close" variant="text" density="comfortable" @click="closeMovementDocument" />
      </v-card-title>
      <v-divider />
      <v-card-text class="pa-5">
        <v-progress-linear v-if="movementDocument.loading" indeterminate color="primary" rounded height="8" />
        <v-alert v-else-if="movementDocument.error" type="error" variant="tonal">
          {{ movementDocument.error }}
        </v-alert>
        <template v-else-if="movementDocument.document">
          <div class="movement-summary">
            <article>
              <span>Fecha</span>
              <strong>{{ formatDateTime(movementDocument.document.fecha_movimiento, "-") }}</strong>
            </article>
            <article>
              <span>Bodega</span>
              <strong>{{ movementDocument.document.bodega_label || "-" }}</strong>
            </article>
            <article>
              <span>Referencia</span>
              <strong>{{ movementDocument.document.referencia || "-" }}</strong>
            </article>
            <article>
              <span>Estado</span>
              <strong>{{ movementDocument.document.estado || movementDocument.document.status || "-" }}</strong>
            </article>
            <article>
              <span>Ítems</span>
              <strong>{{ movementDocument.document.total_items || movementDocumentDetails.length }}</strong>
            </article>
            <article>
              <span>Cantidad</span>
              <strong>{{ formatNumber(movementDocument.document.total_cantidad) }}</strong>
            </article>
            <article v-if="canViewCosts">
              <span>Costo total</span>
              <strong>{{ formatCurrency(movementDocument.document.total_costos) }}</strong>
            </article>
            <article>
              <span>Responsable</span>
              <strong>{{ movementDocument.document.created_by || "SYSTEM" }}</strong>
            </article>
          </div>

          <v-alert
            v-if="movementDocument.document.observacion"
            type="info"
            variant="tonal"
            class="mt-4"
            :text="movementDocument.document.observacion"
          />

          <v-table density="comfortable" class="mt-4">
            <thead>
              <tr>
                <th>Código</th>
                <th>Material</th>
                <th>Condición</th>
                <th class="text-right">Cantidad</th>
                <th v-if="canViewCosts" class="text-right">Costo unitario</th>
                <th v-if="canViewCosts" class="text-right">Subtotal</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="detail in movementDocumentDetails" :key="detail.id">
                <td>{{ detail.producto_codigo || "-" }}</td>
                <td>{{ detail.producto_nombre || "-" }}</td>
                <td>{{ detail.condicion_material || "-" }}</td>
                <td class="text-right">{{ formatNumber(detail.cantidad) }}</td>
                <td v-if="canViewCosts" class="text-right">{{ formatCurrency(detail.costo_unitario) }}</td>
                <td v-if="canViewCosts" class="text-right">{{ formatCurrency(detail.subtotal_costo) }}</td>
              </tr>
              <tr v-if="!movementDocumentDetails.length">
                <td :colspan="canViewCosts ? 6 : 4" class="text-center text-medium-emphasis py-4">
                  El documento no registra materiales.
                </td>
              </tr>
            </tbody>
          </v-table>
        </template>
      </v-card-text>
    </v-card>
  </v-dialog>

  <PdfPreviewDialog
    :state="transferPdfPreview.state"
    :url="transferPdfPreview.url.value"
    show-print
    @close="transferPdfPreview.close"
    @download="downloadTransferPdfFromPreview"
    @print="transferPdfPreview.openInNewTab"
    @update:visible="transferPdfPreview.handleVisibility"
  >
    <!-- Solo aparece para quien puede ver importes: a los demas el documento
         ya les sale sin precios y no habria nada que decidir. -->
    <template v-if="canViewCosts" #opciones>
      <v-checkbox
        v-model="transferPdfWithPrices"
        label="Con precio"
        color="primary"
        density="compact"
        hide-details
        :disabled="transferPdfPreview.state.loading"
        class="pdf-price-toggle"
        @update:model-value="renderTransferPdfPreview()"
      />
    </template>
  </PdfPreviewDialog>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import { useDisplay } from "vuetify";
import { liveChannel } from "@/app/utils/live-channel";
import { env } from "@/app/config/env";
import { api } from "@/app/http/api";
import { useAuthStore } from "@/app/stores/auth.store";
import { useMenuStore } from "@/app/stores/menu.store";
import { useUiStore } from "@/app/stores/ui.store";
import { getPermissionsForAnyComponent, getPermissionsForComponent } from "@/app/utils/menu-permissions";
import { transferStateLabel, transferStateColor } from "@/app/utils/warehouse-reception";
import { listAllPages } from "@/app/utils/list-all-pages";
import { fetchPaginatedResource } from "@/app/utils/paginated-resource";
import { formatDateForInput, formatDateOnly, formatDateTime } from "@/app/utils/date-time";
import { buildGuideRemisionPdfBlob } from "@/app/utils/guia-remision-documents";
import { canEditWarehouseTransfer, ownTransferReservation } from "@/app/utils/warehouse-transfer-edit";
import { hasReportAccess } from "@/app/config/report-access";
import {
  buildPurchaseOrderPdfBlob,
  purchaseOrderPdfFileName,
} from "@/app/utils/purchase-order-documents";
import {
  buildWarehouseTransferPdfBlob,
  warehouseTransferPdfFileName,
} from "@/app/utils/warehouse-transfer-documents";
import { usePdfPreview } from "@/app/utils/pdf-preview";
import {
  canManageAdministrativeOperations,
  canViewAnnulledRecords,
  canViewMaterialCosts,
  isAdministrator,
  isSuperAdministrator,
} from "@/app/utils/role-access";
import { isAnnulledStateValue } from "@/app/utils/annulled-records";
import { DEFAULT_CATALOG_CACHE_TTL_MS } from "@/app/utils/request-cache";
import { buildProductDisplayTitle } from "@/app/utils/product-display";
import MassPurgeButton from "@/components/common/MassPurgeButton.vue";
import PdfPreviewDialog from "@/components/ui/PdfPreviewDialog.vue";
import {
  formatCurrencyForDisplay,
  formatNumberForDisplay,
  formatNumberForInput,
} from "@/app/utils/number-format";

type CatalogOption = { value: string; title: string };

type ProductRow = {
  id: string;
  codigo?: string | null;
  nombre?: string | null;
  es_aceite?: boolean | null;
  costo_promedio?: string | number | null;
  ultimo_costo?: string | number | null;
};

type StockRow = {
  id: string;
  bodega_id: string;
  producto_id: string;
  stock_actual?: string | number | null;
  stock_nuevo?: string | number | null;
  stock_usado?: string | number | null;
  stock_critico?: string | number | null;
  stock_disponible?: string | number | null;
  stock_disponible_nuevo?: string | number | null;
  stock_disponible_usado?: string | number | null;
  stock_disponible_critico?: string | number | null;
  cantidad_pendiente_transferencia?: string | number | null;
  cantidad_reservada_activa?: string | number | null;
  costo_promedio_bodega?: string | number | null;
  es_usado?: boolean | null;
};

type PurchaseOrderDetailRow = {
  id?: string;
  producto_id: string;
  codigo_producto?: string | null;
  nombre_producto?: string | null;
  descripcion_producto?: string | null;
  cantidad?: string | number | null;
  cantidad_preaprobada?: string | number | null;
  cantidad_transferida?: string | number | null;
  cantidad_preaprobada_disponible?: string | number | null;
  costo_unitario?: string | number | null;
  descuento?: string | number | null;
  porcentaje_descuento?: string | number | null;
  iva_porcentaje?: string | number | null;
  iva_total?: string | number | null;
  subtotal?: string | number | null;
  total?: string | number | null;
  observacion?: string | null;
};

type PurchaseOrderRow = {
  id: string;
  codigo: string;
  fecha_emision?: string | null;
  fecha_requerida?: string | null;
  proveedor_nombre?: string | null;
  proveedor_identificacion?: string | null;
  bodega_destino_id?: string | null;
  bodega_label?: string | null;
  estado?: string | null;
  referencia?: string | null;
  condicion_pago?: string | null;
  vendedor?: string | null;
  observacion?: string | null;
  moneda?: string | null;
  subtotal?: string | number | null;
  descuento_total?: string | number | null;
  iva_total?: string | number | null;
  total?: string | number | null;
  detalles?: PurchaseOrderDetailRow[];
};

type TransferGuideSummary = {
  guia_remision_id?: string | null;
  guia_remision_estado?: string | null;
  guia_remision_sri_estado?: string | null;
  guia_remision_clave_acceso?: string | null;
  guia_remision_numero?: string | null;
  guia_remision_numero_autorizacion?: string | null;
};

type TransferDetailRow = {
  id?: string;
  orden_compra_det_id?: string | null;
  condicion_material?: string | null;
  producto_id?: string;
  codigo_producto?: string | null;
  nombre_producto?: string | null;
  descripcion_producto?: string | null;
  cantidad?: string | number | null;
  costo_unitario?: string | number | null;
  subtotal?: string | number | null;
  observacion?: string | null;
};

type TransferRow = TransferGuideSummary & {
  id: string;
  codigo: string;
  bodega_origen_id?: string;
  bodega_destino_id?: string;
  puede_editar?: boolean;
  version_edicion?: string;
  bodegas_origen_editables?: string[] | null;
  fecha_transferencia?: string | null;
  orden_compra_id?: string | null;
  orden_compra_codigo?: string | null;
  orden_compra_proveedor?: string | null;
  bodega_origen_label?: string | null;
  bodega_destino_label?: string | null;
  egreso_bodega_codigo?: string | null;
  ingreso_bodega_codigo?: string | null;
  movimiento_salida_id?: string | null;
  movimiento_ingreso_id?: string | null;
  movimiento_recepcion_id?: string | null;
  estado?: string | null;
  total_items?: number;
  total_cantidad?: string | number | null;
  observacion?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  created_by?: string | null;
  updated_by?: string | null;
  anulado?: boolean;
  anulado_por?: string | null;
  anulado_at?: string | null;
  detalles?: TransferDetailRow[];
};

type StockCondition = "NUEVO" | "USADO" | "CRITICO";

type TransferDetailForm = {
  local_id: string;
  orden_compra_det_id: string;
  producto_id: string;
  codigo_producto: string;
  nombre_producto: string;
  condicion_material: StockCondition;
  cantidad: string;
  cantidad_nuevo: string;
  cantidad_usado: string;
  cantidad_critico: string;
  costo_unitario: string;
  observacion: string;
};

type SucursalRow = {
  id: string;
  codigo?: string | null;
  nombre?: string | null;
};

type SriConfigMeta = {
  certificate_filename?: string | null;
  cert_subject?: string | null;
  cert_valid_to?: string | null;
  special_taxpayer_reported?: boolean;
};

type GuideDetailRow = {
  id?: string;
  producto_id?: string;
  codigo_producto?: string | null;
  nombre_producto?: string | null;
  cantidad?: string | number | null;
};

type GuideContext = {
  transferencia?: {
    id: string;
    codigo?: string | null;
    fecha_transferencia?: string | null;
    bodega_origen_label?: string | null;
    bodega_destino_label?: string | null;
    detalles?: GuideDetailRow[];
  };
  sucursal?: SucursalRow;
  proveedor?: {
    id?: string | null;
    identificacion?: string | null;
    razon_social?: string | null;
    nombre_comercial?: string | null;
    direccion?: string | null;
    origen?: string | null;
  } | null;
  config?: Record<string, unknown> | null;
  draft?: Record<string, unknown> | null;
  guia_existente?: Record<string, unknown> | null;
};

type GuideResponse = {
  id: string;
  transferencia_bodega_id?: string | null;
  numero_guia?: string | null;
  clave_acceso?: string | null;
  estado_emision?: string | null;
  sri_estado?: string | null;
  numero_autorizacion?: string | null;
  fecha_autorizacion?: string | null;
  ambiente?: string | null;
  fecha_emision?: string | null;
  fecha_ini_transporte?: string | null;
  fecha_fin_transporte?: string | null;
  dir_partida?: string | null;
  razon_social_transportista?: string | null;
  tipo_identificacion_transportista?: string | null;
  identificacion_transportista?: string | null;
  placa?: string | null;
  identificacion_destinatario?: string | null;
  razon_social_destinatario?: string | null;
  dir_destinatario?: string | null;
  motivo_traslado?: string | null;
  cod_estab_destino?: string | null;
  ruta?: string | null;
  detalle_snapshot?: GuideDetailRow[] | null;
  info_adicional?: Record<string, unknown> | null;
  sri_messages?: Array<{
    identificador?: string | null;
    mensaje?: string | null;
    informacionAdicional?: string | null;
    tipo?: string | null;
  }> | null;
  has_xml_unsigned?: boolean;
  has_xml_signed?: boolean;
  has_xml_authorized?: boolean;
};

type GuideRecipientCatalogRow = {
  identificacion_destinatario?: string | null;
  razon_social_destinatario?: string | null;
  dir_destinatario?: string | null;
  cod_estab_destino?: string | null;
  last_used_at?: string | null;
};

type GuideRecipientOption = GuideRecipientCatalogRow & {
  value: string;
  title: string;
};

type GuideTransporterCatalogRow = {
  razon_social_transportista?: string | null;
  tipo_identificacion_transportista?: string | null;
  identificacion_transportista?: string | null;
  placa?: string | null;
  last_used_at?: string | null;
};

type GuideTransporterOption = GuideTransporterCatalogRow & {
  value: string;
  title: string;
};

const ui = useUiStore();
const transferPdfPreview = usePdfPreview({
  title: "Previsualización de la transferencia",
});

/**
 * Detalle del documento de bodega detras de los codigos IB y EB.
 *
 * La transferencia genera dos movimientos reales de inventario (el egreso de la
 * bodega origen y el ingreso en la destino) y hasta ahora la tabla solo mostraba
 * sus numeros. Ahora el numero es el enlace: se abre el documento que realmente
 * movio el stock, con sus materiales y cantidades.
 */
const movementDocument = reactive({
  open: false,
  loading: false,
  error: "",
  kind: "INGRESO" as "INGRESO" | "SALIDA",
  transferCode: "",
  documentNumber: "",
  document: null as any,
});
let movementDocumentRequestId = 0;
const auth = useAuthStore();
const menuStore = useMenuStore();
const { mdAndDown } = useDisplay();

const perms = computed(() =>
  getPermissionsForAnyComponent(menuStore.tree, [
    "transferencias-bodega",
    "transferencias de bodega",
    "inventario",
  ]),
);
const canRead = computed(() => perms.value.isReaded);
const canReadReception = computed(() => getPermissionsForComponent(menuStore.tree, "recepciones-bodega").isReaded);
const canViewCosts = computed(() => canViewMaterialCosts(auth.user));
const canCreate = computed(() => perms.value.isCreated);
const canEdit = computed(() => perms.value.isEdited);
const canManageAdministrativeDocuments = computed(() =>
  canManageAdministrativeOperations(auth.user),
);
const canForceAuthorizedGuideAnnulment = computed(
  () => isAdministrator(auth.user) || isSuperAdministrator(auth.user),
);
const canDownloadPurchaseOrderPdf = computed(() =>
  canViewCosts.value && hasReportAccess(
    auth.user?.effectiveReportes ?? auth.user?.reportes,
    "inventario",
  ),
);
const canConfigureSri = canManageAdministrativeDocuments;
const canManuallyConfirmGuideAuthorization = computed(
  () => isAdministrator(auth.user) || isSuperAdministrator(auth.user),
);
const canManageSriSignature = computed(
  () => (canCreate.value || canEdit.value) && isSuperAdministrator(auth.user),
);
/**
 * Reversar una anulacion reaplica stock, kardex y movimientos de un documento
 * ya cerrado, asi que queda en manos de una sola persona: el Super
 * Administrador. El backend exige el mismo rol; esto solo evita ofrecer un
 * boton que iba a ser rechazado.
 */
const canReverseTransferAnnulment = computed(() =>
  isSuperAdministrator(auth.user),
);

const loading = ref(false);
const saving = ref(false);
const editingTransfer = ref<TransferRow | null>(null);
const editLoadingId = ref("");
const editHydrating = ref(false);
const orderLoading = ref(false);
const linkedOrderDialog = ref(false);
const linkedOrderLoading = ref(false);
const linkedOrderLoadingId = ref("");
const linkedOrderPdfDownloading = ref(false);
const linkedOrder = ref<PurchaseOrderRow | null>(null);
const linkedOrderError = ref("");
const dialog = ref(false);
const annulDialog = ref(false);
const annullingTransfer = ref<TransferRow | null>(null);
const annullingTransferId = ref("");
const isForcedAuthorizedGuideAnnulment = computed(
  () =>
    Boolean(annullingTransfer.value) &&
    isGuideAuthorizedSummary(annullingTransfer.value as TransferRow),
);
const reverseAnnulmentDialog = ref(false);
const reversingTransfer = ref<TransferRow | null>(null);
const reversingTransferId = ref("");
const sriConfigDialog = ref(false);
const guideDialog = ref(false);
const guideSaving = ref(false);
const guideAuthorizing = ref(false);
const manualSriAuthorizationLoading = ref(false);
const manualSriAuthorizationConfirmed = ref(false);
const guidePreviewLoading = ref(false);
const sriConfigLoading = ref(false);
const sriConfigSaving = ref(false);
const sriSignatureSaving = ref(false);
const sriTaxpayerLookupLoading = ref(false);
const sriTaxpayerLookupMessage = ref("");
const sriTaxpayerLookupError = ref("");
const sriConfigHydrating = ref(false);
const lastSriLookedUpRuc = ref("");
const sriTaxpayerLookupTimer = ref<number | null>(null);
const guideRecipientLookupLoading = ref(false);
const guideRecipientLookupMessage = ref("");
const guideRecipientLookupError = ref("");
const lastGuideRecipientLookedUpRuc = ref("");
const guideRecipientLookupTimer = ref<number | null>(null);
const guideRecipientLookupHydrating = ref(false);
const guideRecipients = ref<GuideRecipientCatalogRow[]>([]);
const guideRecipientsLoading = ref(false);
const guideRecipientSearch = ref("");
const guideRecipientCatalogHydrating = ref(false);
let guideRecipientSearchTimer: ReturnType<typeof setTimeout> | null = null;
const guideTransporters = ref<GuideTransporterCatalogRow[]>([]);
const guideTransportersLoading = ref(false);
const guideTransporterSelection = ref("");
const guideTransporterSearch = ref("");
let guideTransporterSearchTimer: ReturnType<typeof setTimeout> | null = null;
const guideProviderLookupLoading = ref(false);
const guideProviderLookupMessage = ref("");
const guideProviderLookupError = ref("");
const lastGuideProviderLookedUpRuc = ref("");
const guideProviderLookupTimer = ref<number | null>(null);
const guideProviderLookupHydrating = ref(false);
const consultingGuideId = ref("");
const transferPdfDownloadingId = ref("");
/** La transferencia que se esta previsualizando y su detalle ya descargado. */
const transferPdfSource = ref<TransferRow | null>(null);
const transferPdfDetail = ref<TransferRow | null>(null);
const transferPdfWithPrices = ref(true);
const serverPage = ref(1);
const serverItemsPerPage = ref(15);
const serverTotalItems = ref(0);
const transferSearch = ref("");
const sourceWarehouseFilter = ref("");
const destinationWarehouseFilter = ref("");
const transferStatusFilter = ref("");
const includeAnnulledTransfers = ref(false);
const transferDateFromFilter = ref("");
const transferDateToFilter = ref("");
const transfers = ref<TransferRow[]>([]);
const pendingOrders = ref<PurchaseOrderRow[]>([]);
const warehouses = ref<any[]>([]);
const destinationWarehouses = ref<any[]>([]);
const matrixReceiptWarehouseIds = ref<string[]>([]);
const products = ref<ProductRow[]>([]);
const stockRows = ref<StockRow[]>([]);
const warehousesLoaded = ref(false);
const destinationWarehousesLoaded = ref(false);
const productsLoaded = ref(false);
const pendingOrdersLoaded = ref(false);
const stockRowsLoaded = ref(false);
const stockRowsLoading = ref(false);
const transferStatusOptionsBase = [
  { title: "Pendiente de recepción", value: "PENDIENTE_RECEPCION" },
  { title: "Recepción parcial", value: "PARCIALMENTE_RECIBIDA" },
  { title: "Completada", value: "COMPLETADA" },
  { title: "Anulada", value: "ANULADA" },
];
// Sin permiso para ver anuladas, filtrar por ese estado devolveria una lista
// vacia; se oculta la opcion en vez de dejarla muerta.
const transferStatusOptions = computed(() =>
  canSeeAnnulledTransfers.value
    ? transferStatusOptionsBase
    : transferStatusOptionsBase.filter(
        (option) => !isAnnulledStateValue(option.value),
      ),
);
const transferStatusFilterIsAnnulled = computed(() =>
  isAnnulledStateValue(transferStatusFilter.value),
);
const hasActiveTransferFilters = computed(() =>
  [
    transferSearch.value,
    sourceWarehouseFilter.value,
    destinationWarehouseFilter.value,
    transferStatusFilter.value,
    transferDateFromFilter.value,
    transferDateToFilter.value,
  ].some((value) => String(value || "").trim()) ||
  includeAnnulledTransfers.value,
);
const canSeeAnnulledTransfers = computed(() =>
  canViewAnnulledRecords(auth.user),
);
const selectedTransfer = ref<TransferRow | null>(null);
const sriCertificateFile = ref<File | null>(null);
const sriCertificatePassword = ref("");
const guideContext = ref<GuideContext>({});
const generatedGuide = ref<GuideResponse | null>(null);
const guidePreviewUrl = ref("");
const guideAuthorizationPendingIds = ref<Set<string>>(new Set());
const sriConfigMeta = reactive<SriConfigMeta>({});
let guideStatusSocket: ReturnType<typeof liveChannel> | null = null;

const form = reactive({
  orden_compra_id: "",
  bodega_origen_id: "",
  bodega_destino_id: "",
  fecha_transferencia: formatDateForInput(),
  observacion: "",
  detalles: [] as TransferDetailForm[],
});

const sriConfigForm = reactive({
  sucursal_id: "",
  ambiente_default: "PRUEBAS",
  ruc: "",
  razon_social: "",
  nombre_comercial: "",
  dir_matriz: "",
  dir_establecimiento: "",
  estab: "001",
  pto_emi: "001",
  contribuyente_especial: "",
  obligado_contabilidad: "NO",
  dir_partida_default: "",
  info_adicional_email: "",
  info_adicional_telefono: "",
});
const sriConfigSpecialTaxpayerEnabled = ref(false);

const guideForm = reactive({
  ambiente: "PRUEBAS",
  fecha_emision: formatDateForInput(),
  fecha_ini_transporte: formatDateForInput(),
  fecha_fin_transporte: formatDateForInput(),
  dir_partida: "",
  proveedor_identificacion: "",
  proveedor_razon_social: "",
  proveedor_nombre_comercial: "",
  proveedor_direccion: "",
  razon_social_transportista: "",
  tipo_identificacion_transportista: "04",
  identificacion_transportista: "",
  placa: "",
  identificacion_destinatario: "",
  razon_social_destinatario: "",
  dir_destinatario: "",
  motivo_traslado: "",
  cod_estab_destino: "",
  ruta: "",
  info_adicional_email: "",
  info_adicional_telefono: "",
  forzar_regeneracion: true,
});

const headers = [
  { title: "Código", key: "codigo", fixed: true, width: 150 },
  { title: "Fecha", key: "fecha_transferencia" },
  { title: "Orden de compra", key: "orden_compra_codigo" },
  { title: "Origen", key: "bodega_origen_label" },
  { title: "Destino", key: "bodega_destino_label" },
  { title: "Estado", key: "estado" },
  { title: "EB", key: "egreso_bodega_codigo" },
  { title: "IB", key: "ingreso_bodega_codigo" },
  { title: "Guía SRI", key: "guia_remision", sortable: false },
  { title: "Acciones", key: "acciones", sortable: false },
];

const environmentOptions = ["PRUEBAS", "PRODUCCION"];
const yesNoOptions = ["SI", "NO"];
const CONSUMER_FINAL_IDENTIFICATION = "9999999999999";
const transportIdTypeOptions = [
  { title: "RUC (04)", value: "04" },
  { title: "Cédula (05)", value: "05" },
  { title: "Pasaporte (06)", value: "06" },
  { title: "Consumidor final (07)", value: "07" },
];

const isDialogFullscreen = computed(() => mdAndDown.value);
const hasGuideSupplierFromOrder = computed(() => {
  const origin = String(guideContext.value.proveedor?.origen || "")
    .trim()
    .toUpperCase();
  return ["ORDEN_COMPRA", "ORDEN_COMPRA_LOCAL", "SRI_ORDEN_COMPRA"].includes(origin);
});
const guideStatusVariant = computed(() => {
  const emission = String(generatedGuide.value?.estado_emision || "")
    .trim()
    .toUpperCase();
  const sri = String(generatedGuide.value?.sri_estado || "")
    .trim()
    .toUpperCase();
  const status = sri || emission;
  if (status === "AUTORIZADO" || emission === "AUTORIZADA") return "success";
  if (status === "RECIBIDA" || emission === "RECIBIDA") return "info";
  if (status === "SIN_RESPUESTA" || emission === "SIN_RESPUESTA") return "warning";
  if (status === "DEVUELTA" || emission === "DEVUELTA") return "warning";
  if (
    status === "NO AUTORIZADO" ||
    status === "RECHAZADO" ||
    emission === "NO_AUTORIZADA"
  ) return "error";
  return "info";
});
const transportIdentificationLabel = computed(() => {
  if (guideForm.tipo_identificacion_transportista === "05") {
    return "Cédula transportista";
  }
  if (guideForm.tipo_identificacion_transportista === "06") {
    return "Pasaporte transportista";
  }
  if (guideForm.tipo_identificacion_transportista === "07") {
    return "Identificación consumidor final";
  }
  return "RUC transportista";
});
const transportIdentificationHint = computed(() => {
  if (guideForm.tipo_identificacion_transportista === "05") {
    return "Debe tener 10 dígitos.";
  }
  if (guideForm.tipo_identificacion_transportista === "06") {
    return "Ingresa el pasaporte según documento, hasta 13 caracteres.";
  }
  if (guideForm.tipo_identificacion_transportista === "07") {
    return "Se completa automáticamente con el valor por defecto.";
  }
  return "Debe tener 13 dígitos.";
});
const transportIdentificationMaxLength = computed(() =>
  guideForm.tipo_identificacion_transportista === "05" ? 10 : 13,
);
const isGuideRegenerationFlow = computed(() =>
  Boolean(
    generatedGuide.value?.id ||
      (guideContext.value.guia_existente as Record<string, unknown> | null)?.id ||
      selectedTransfer.value?.guia_remision_id,
  ),
);
const selectedOrder = ref<PurchaseOrderRow | null>(null);

const sourceWarehouseOptions = computed<CatalogOption[]>(() =>
  warehouses.value.map((item) => ({
    value: String(item.id),
    title: `${item.codigo || ""} - ${item.nombre || item.id}`.trim(),
  })),
);

const allDestinationWarehouseOptions = computed<CatalogOption[]>(() =>
  destinationWarehouses.value.map((item) => ({
    value: String(item.id),
    title: `${item.codigo || ""} - ${item.nombre || item.id}`.trim(),
  })),
);

const editableSourceWarehouseOptions = computed(() => {
  const allowed = editingTransfer.value?.bodegas_origen_editables;
  return Array.isArray(allowed)
    ? sourceWarehouseOptions.value.filter((item) => allowed.includes(item.value))
    : sourceWarehouseOptions.value;
});

const effectiveSourceWarehouseId = computed(
  () => String(selectedOrder.value?.bodega_destino_id || form.bodega_origen_id || ""),
);

const sourceWarehouseLabel = computed(() => {
  const source = warehouses.value.find(
    (item) => String(item.id) === effectiveSourceWarehouseId.value,
  );
  return source ? `${source.codigo || ""} - ${source.nombre || source.id}`.trim() : "";
});

const canSelectMatrixReceipt = computed(
  () =>
    Boolean(selectedOrder.value?.bodega_destino_id) &&
    matrixReceiptWarehouseIds.value.includes(effectiveSourceWarehouseId.value),
);
const matrixReceiptSelected = computed(
  () => canSelectMatrixReceipt.value &&
    form.bodega_destino_id === effectiveSourceWarehouseId.value,
);

const destinationWarehouseOptions = computed<CatalogOption[]>(() => {
  const options = allDestinationWarehouseOptions.value.filter(
    (item) => item.value !== effectiveSourceWarehouseId.value,
  );
  if (canSelectMatrixReceipt.value) {
    options.push({
      value: effectiveSourceWarehouseId.value,
      title: `${sourceWarehouseLabel.value || "Matriz"} · Ingreso de OC en Matriz`,
    });
  }
  return options;
});

const pendingOrderOptions = computed<CatalogOption[]>(() =>
  pendingOrders.value.map((item) => ({
    value: String(item.id),
    title: `${item.codigo} · ${item.proveedor_nombre || "Sin proveedor"} · ${item.bodega_label || "Sin bodega"}`,
  })),
);

const productOptions = computed<CatalogOption[]>(() =>
  products.value.map((item) => ({
    value: String(item.id),
    title: buildProductDisplayTitle(item),
  })),
);

const guideRecipientOptions = computed<GuideRecipientOption[]>(() =>
  guideRecipients.value
    .map((item) => {
      const identification = String(item.identificacion_destinatario || "").trim();
      if (!identification) return null;
      const businessName = String(item.razon_social_destinatario || "").trim();
      const address = String(item.dir_destinatario || "").trim();
      return {
        ...item,
        value: identification,
        title: [identification, businessName || "Sin razon social", address]
          .filter(Boolean)
          .join(" - "),
      };
    })
    .filter((item): item is GuideRecipientOption => Boolean(item)),
);

const guideTransporterOptions = computed<GuideTransporterOption[]>(() =>
  guideTransporters.value
    .map((item) => {
      const identification = String(item.identificacion_transportista || "").trim();
      if (!identification) return null;
      const plate = String(item.placa || "").trim();
      const businessName = String(item.razon_social_transportista || "").trim();
      return {
        ...item,
        value: `${identification}::${plate}`,
        title: [businessName || "Sin razón social", identification, plate]
          .filter(Boolean)
          .join(" - "),
      };
    })
    .filter((item): item is GuideTransporterOption => Boolean(item)),
);

const currentStockByProduct = computed(() => {
  const map = new Map<string, StockRow>();
  const sourceWarehouseId = effectiveSourceWarehouseId.value;
  if (!sourceWarehouseId) return map;
  for (const row of stockRows.value) {
    if (String(row.bodega_id || "") !== sourceWarehouseId) continue;
    const own = editingTransfer.value?.bodega_origen_id === sourceWarehouseId
      ? ownTransferReservation(editingTransfer.value.detalles || [], row.producto_id)
      : { nuevo: 0, usado: 0, critico: 0, total: 0 };
    map.set(String(row.producto_id || ""), {
      ...row,
      stock_disponible: toNumber(row.stock_disponible ?? row.stock_actual) + own.total,
      stock_disponible_nuevo: toNumber(row.stock_disponible_nuevo ?? row.stock_nuevo) + own.nuevo,
      stock_disponible_usado: toNumber(row.stock_disponible_usado ?? row.stock_usado) + own.usado,
      stock_disponible_critico: toNumber(row.stock_disponible_critico ?? row.stock_critico) + own.critico,
    });
  }
  return map;
});

const orderDetailAvailabilityMap = computed(() => {
  const map = new Map<string, number>();
  for (const detail of selectedOrder.value?.detalles ?? []) {
    const detailId = String(detail?.id || "").trim();
    if (!detailId) continue;
    map.set(
      detailId,
      toNumber(
        detail?.cantidad_preaprobada_disponible ??
          (toNumber(detail?.cantidad_preaprobada) - toNumber(detail?.cantidad_transferida)),
      ) + (detail.cantidad_preaprobada_disponible != null
        ? (editingTransfer.value?.detalles || [])
          .filter((line) => line.orden_compra_det_id === detailId)
          .reduce((sum, line) => sum + toNumber(line.cantidad), 0)
        : 0),
    );
  }
  return map;
});

const tableRows = computed(() => transfers.value);

const totalQuantity = computed(() =>
  form.detalles.reduce((sum, detail) => sum + getDetailRequestedTotal(detail), 0),
);

const totalReferentialAmount = computed(() =>
  form.detalles.reduce((sum, detail) => sum + detailSubtotal(detail), 0),
);

const canAuthorizeCurrentGuide = computed(() => {
  if (
    !generatedGuide.value?.id ||
    guideSaving.value ||
    guidePreviewLoading.value ||
    isGuideZeroStatusSummary(generatedGuide.value) ||
    guideAuthorizing.value
  ) {
    return false;
  }
  const emissionState = String(generatedGuide.value.estado_emision || "").trim().toUpperCase();
  const sriState = String(generatedGuide.value.sri_estado || "").trim().toUpperCase();
  return emissionState !== "AUTORIZADA" && sriState !== "AUTORIZADO";
});

const isCurrentGuideAuthorizationPending = computed(() =>
  isGuideAuthorizationPendingSummary(generatedGuide.value),
);

const isCurrentGuideZeroStatus = computed(() =>
  isGuideZeroStatusSummary(
    generatedGuide.value ||
      (guideContext.value.guia_existente as Record<string, unknown> | null) ||
      selectedTransfer.value,
  ),
);

const canGenerateOrRegenerateCurrentGuide = computed(() => {
  if (isCurrentGuideAuthorizationPending.value) return false;
  if (isSuperAdministrator(auth.user)) return true;
  const currentGuide =
    generatedGuide.value ||
    (guideContext.value.guia_existente as Record<string, unknown> | null) ||
    selectedTransfer.value;
  if (isGuideAuthorizedSummary(currentGuide)) {
    return false;
  }
  return !isCurrentGuideAuthorizationPending.value;
});

const isCurrentGuideAuthorized = computed(() =>
  isGuideAuthorizedSummary(
    generatedGuide.value ||
      (guideContext.value.guia_existente as Record<string, unknown> | null) ||
      selectedTransfer.value,
  ),
);
const guideEnvironment = computed(() =>
  normalizeGuideEnvironment(
    generatedGuide.value?.ambiente ||
      (guideContext.value.guia_existente as Record<string, unknown> | null)?.ambiente ||
      (guideContext.value.draft as Record<string, unknown> | null)?.ambiente ||
      (guideContext.value.config as Record<string, unknown> | null)?.ambiente_default ||
      guideForm.ambiente,
  ),
);
const guideEnvironmentChipColor = computed(() =>
  guideEnvironment.value === "PRODUCCION" ? "success" : "warning",
);

function toNumber(value: unknown) {
  const parsed = Number(String(value ?? "").replace(/,/g, "."));
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatNumber(value: unknown) {
  return formatNumberForDisplay(toNumber(value));
}

function summarizeGuideSriMessages(guide?: GuideResponse | null) {
  const messages = Array.isArray(guide?.sri_messages) ? guide?.sri_messages : [];
  return messages
    .map((item) => {
      const parts = [
        String(item?.identificador || "").trim(),
        String(item?.mensaje || "").trim(),
        String(item?.informacionAdicional || "").trim(),
      ].filter(Boolean);
      return parts.join(" · ");
    })
    .filter(Boolean);
}

function getGuideUiFeedbackVariant(guide?: GuideResponse | null) {
  const emission = String(guide?.estado_emision || "").trim().toUpperCase();
  const sri = String(guide?.sri_estado || "").trim().toUpperCase();
  const status = sri || emission;
  if (status === "AUTORIZADO" || emission === "AUTORIZADA") return "success";
  if (status === "RECIBIDA" || emission === "RECIBIDA") return "info";
  if (status === "SIN_RESPUESTA" || emission === "SIN_RESPUESTA") return "warning";
  if (status === "DEVUELTA" || emission === "DEVUELTA") return "warning";
  if (
    status === "NO AUTORIZADO" ||
    status === "RECHAZADO" ||
    emission === "NO_AUTORIZADA"
  ) return "error";
  return "info";
}

function notifyGuideSriResult(
  apiMessage: string,
  guide?: GuideResponse | null,
) {
  const lines = summarizeGuideSriMessages(guide);
  const detail = lines[0] ? ` ${lines[0]}` : "";
  const text = `${apiMessage}${detail}`.trim();
  const variant = getGuideUiFeedbackVariant(guide);

  if (variant === "success") {
    ui.success(text);
    return;
  }
  if (variant === "warning") {
    ui.open(text, "warning", 7000);
    return;
  }
  if (variant === "error") {
    ui.error(text);
    return;
  }
  ui.open(text, "info", 5000);
}

function formatCurrency(value: unknown) {
  return formatCurrencyForDisplay(value);
}

function formatTransferProductLabel(productId: unknown, fallbackLabel?: unknown) {
  const key = String(productId || "").trim();
  const product = products.value.find((item) => String(item.id || "") === key);
  if (!product) return String(fallbackLabel || "-");
  return buildProductDisplayTitle(product, { fallbackLabel });
}

function formatDate(value: unknown) {
  if (!value) return "";
  return formatDateTime(value, String(value ?? ""));
}

function resolveGuideSocketOrigin() {
  try {
    return new URL(env.baseUrl, window.location.origin).origin;
  } catch {
    return window.location.origin;
  }
}

function isGuideAuthorizedSummary(
  value?: Record<string, unknown> | GuideResponse | TransferGuideSummary | null,
) {
  const emission = String((value as any)?.estado_emision || (value as any)?.guia_remision_estado || "")
    .trim()
    .toUpperCase();
  const sri = String((value as any)?.sri_estado || (value as any)?.guia_remision_sri_estado || "")
    .trim()
    .toUpperCase();
  return emission === "AUTORIZADA" || sri === "AUTORIZADO";
}

function isGuideZeroStatusSummary(
  value?: Record<string, unknown> | GuideResponse | TransferGuideSummary | null,
) {
  const emission = String(
    (value as any)?.estado_emision ||
      (value as any)?.guia_remision_estado ||
      "",
  ).trim();
  const sri = String(
    (value as any)?.sri_estado ||
      (value as any)?.guia_remision_sri_estado ||
      "",
  ).trim();
  return emission === "0" || sri === "0";
}

function isGuidePendingSriSummary(
  value?: Record<string, unknown> | GuideResponse | TransferGuideSummary | null,
) {
  const emission = String((value as any)?.estado_emision || (value as any)?.guia_remision_estado || "")
    .trim()
    .toUpperCase();
  const sri = String((value as any)?.sri_estado || (value as any)?.guia_remision_sri_estado || "")
    .trim()
    .toUpperCase();
  return (
    emission === "SIN_RESPUESTA" || sri === "SIN_RESPUESTA" ||
    emission === "RECIBIDA" ||
    sri === "RECIBIDA" ||
    emission === "PENDIENTE" ||
    sri === "PENDIENTE"
  );
}

function getGuideSummaryId(
  value?: Record<string, unknown> | GuideResponse | TransferGuideSummary | null,
) {
  return String((value as any)?.id || (value as any)?.guia_remision_id || "").trim();
}

function setGuideAuthorizationPending(guideId: unknown, pending: boolean) {
  const normalizedId = String(guideId || "").trim();
  if (!normalizedId) return;
  const next = new Set(guideAuthorizationPendingIds.value);
  if (pending) {
    next.add(normalizedId);
  } else {
    next.delete(normalizedId);
  }
  guideAuthorizationPendingIds.value = next;
}

function isGuideAuthorizationPendingSummary(
  value?: Record<string, unknown> | GuideResponse | TransferGuideSummary | null,
) {
  const guideId = getGuideSummaryId(value);
  if (guideId && guideAuthorizationPendingIds.value.has(guideId)) return true;
  return isGuidePendingSriSummary(value);
}

function guideActionLabel(item: TransferRow) {
  if (isGuideAuthorizedSummary(item)) {
    return isSuperAdministrator(auth.user)
      ? "Ver / regenerar guía"
      : "Ver guía";
  }
  return item.guia_remision_id ? "Regenerar guía" : "Generar guía";
}

function preferredGuideXmlKind(
  value?: Record<string, unknown> | GuideResponse | TransferGuideSummary | null,
): "signed" | "authorized" {
  return isGuideAuthorizedSummary(value) ? "authorized" : "signed";
}

function preferredGuideXmlLabel(
  value?: Record<string, unknown> | GuideResponse | TransferGuideSummary | null,
) {
  return preferredGuideXmlKind(value) === "authorized"
    ? "XML autorizado SRI"
    : "XML firmado";
}

function createLocalId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function createEmptyDetail(): TransferDetailForm {
  return {
    local_id: createLocalId(),
    orden_compra_det_id: "",
    producto_id: "",
    codigo_producto: "",
    nombre_producto: "",
    condicion_material: "NUEVO",
    cantidad: "0",
    cantidad_nuevo: "0",
    cantidad_usado: "0",
    cantidad_critico: "0",
    costo_unitario: "0",
    observacion: "",
  };
}

function getUserName() {
  return auth.user?.nameUser || auth.user?.nameSurname || "SYSTEM";
}

function normalizeRuc(value: unknown) {
  return String(value ?? "")
    .replace(/\D/g, "")
    .slice(0, 13);
}

function normalizeIdentificationByType(type: unknown, value: unknown) {
  const normalizedType = String(type ?? "").trim();
  const text = String(value ?? "").trim().toUpperCase();
  if (normalizedType === "04") {
    return text.replace(/\D/g, "").slice(0, 13);
  }
  if (normalizedType === "05") {
    return text.replace(/\D/g, "").slice(0, 10);
  }
  if (normalizedType === "06") {
    return text.replace(/\s+/g, "").slice(0, 13);
  }
  if (normalizedType === "07") {
    return CONSUMER_FINAL_IDENTIFICATION;
  }
  return text.slice(0, 13);
}

function getIdentificationRequirementLabel(type: unknown) {
  const normalizedType = String(type ?? "").trim();
  if (normalizedType === "05") return "la cédula del transportista";
  if (normalizedType === "06") return "el pasaporte del transportista";
  if (normalizedType === "07") return "la identificación de consumidor final";
  return "el RUC del transportista";
}

function isTransportIdentificationValid(type: unknown, value: unknown) {
  const normalizedType = String(type ?? "").trim();
  const text = String(value ?? "").trim();
  const digits = text.replace(/\D/g, "");
  if (normalizedType === "04") return digits.length === 13;
  if (normalizedType === "05") return digits.length === 10;
  if (normalizedType === "06") return text.length > 0 && text.length <= 13;
  if (normalizedType === "07") return text === CONSUMER_FINAL_IDENTIFICATION;
  return false;
}

function normalizeSpecialTaxpayerResolution(value: unknown) {
  return String(value ?? "")
    .replace(/\D/g, "")
    .slice(0, 5);
}

function isSpecialTaxpayerReported(value: unknown) {
  if (typeof value === "boolean") return value;
  const normalized = String(value ?? "").trim().toUpperCase();
  return Boolean(normalized) && normalized !== "NO";
}

function normalizeGuideEnvironment(value: unknown) {
  return String(value ?? "").trim().toUpperCase() === "PRODUCCION"
    ? "PRODUCCION"
    : "PRUEBAS";
}

function normalizeComparableText(value: unknown) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

function inferGuideIdentificationType(value: unknown) {
  const digits = String(value ?? "").replace(/\D/g, "");
  if (digits.length === 13) return "04";
  if (digits.length === 10) return "05";
  return "";
}

function isGuideIdentificationTypeCompatible(type: unknown, value: unknown) {
  const normalizedType = String(type ?? "").trim();
  const digits = String(value ?? "").replace(/\D/g, "");
  if (!normalizedType || !digits) return true;
  if (normalizedType === "04") return digits.length === 13;
  if (normalizedType === "05") return digits.length === 10;
  return true;
}

function inferGuideTransportIdentification() {
  const current = String(guideForm.identificacion_transportista || "").trim();
  if (current) return current;

  const transportName = normalizeComparableText(
    guideForm.razon_social_transportista,
  );
  if (!transportName) return "";

  const candidatePairs = [
    {
      name: guideForm.razon_social_destinatario,
      identification: guideForm.identificacion_destinatario,
    },
    {
      name: guideForm.proveedor_razon_social || guideContext.value.proveedor?.razon_social,
      identification:
        guideForm.proveedor_identificacion ||
        guideContext.value.proveedor?.identificacion,
    },
    {
      name:
        guideForm.proveedor_nombre_comercial ||
        guideContext.value.proveedor?.nombre_comercial,
      identification:
        guideForm.proveedor_identificacion ||
        guideContext.value.proveedor?.identificacion,
    },
    {
      name: String((guideContext.value.config as Record<string, unknown> | null)?.razon_social || ""),
      identification: String((guideContext.value.config as Record<string, unknown> | null)?.ruc || ""),
    },
    {
      name: String((guideContext.value.config as Record<string, unknown> | null)?.nombre_comercial || ""),
      identification: String((guideContext.value.config as Record<string, unknown> | null)?.ruc || ""),
    },
  ];

  for (const pair of candidatePairs) {
    const candidateId = String(pair.identification || "").trim();
    if (
      candidateId &&
      normalizeComparableText(pair.name) === transportName
    ) {
      return candidateId;
    }
  }

  return "";
}

function applyGuideTransportInference() {
  if (guideForm.tipo_identificacion_transportista === "07") {
    guideForm.identificacion_transportista = CONSUMER_FINAL_IDENTIFICATION;
    return;
  }
  const inferred = inferGuideTransportIdentification();
  if (inferred && !String(guideForm.identificacion_transportista || "").trim()) {
    guideForm.identificacion_transportista = inferred;
  }
  const effectiveIdentification =
    String(guideForm.identificacion_transportista || "").trim() || inferred;
  const inferredType = inferGuideIdentificationType(effectiveIdentification);
  if (
    inferredType &&
    !isGuideIdentificationTypeCompatible(
      guideForm.tipo_identificacion_transportista,
      effectiveIdentification,
    )
  ) {
    guideForm.tipo_identificacion_transportista = inferredType;
  }
}

function clearSriTaxpayerLookupTimer() {
  if (sriTaxpayerLookupTimer.value == null) return;
  window.clearTimeout(sriTaxpayerLookupTimer.value);
  sriTaxpayerLookupTimer.value = null;
}

function clearSriTaxpayerLookupFeedback() {
  sriTaxpayerLookupMessage.value = "";
  sriTaxpayerLookupError.value = "";
}

function clearGuideRecipientLookupTimer() {
  if (guideRecipientLookupTimer.value == null) return;
  window.clearTimeout(guideRecipientLookupTimer.value);
  guideRecipientLookupTimer.value = null;
}

function clearGuideRecipientSearchTimer() {
  if (!guideRecipientSearchTimer) return;
  clearTimeout(guideRecipientSearchTimer);
  guideRecipientSearchTimer = null;
}

function clearGuideTransporterSearchTimer() {
  if (!guideTransporterSearchTimer) return;
  clearTimeout(guideTransporterSearchTimer);
  guideTransporterSearchTimer = null;
}

function clearGuideRecipientLookupFeedback() {
  guideRecipientLookupMessage.value = "";
  guideRecipientLookupError.value = "";
}

function clearGuideProviderLookupTimer() {
  if (guideProviderLookupTimer.value == null) return;
  window.clearTimeout(guideProviderLookupTimer.value);
  guideProviderLookupTimer.value = null;
}

function clearGuideProviderLookupFeedback() {
  guideProviderLookupMessage.value = "";
  guideProviderLookupError.value = "";
}

function clearSriSignatureMeta() {
  sriConfigMeta.certificate_filename = "";
  sriConfigMeta.cert_subject = "";
  sriConfigMeta.cert_valid_to = "";
  sriConfigMeta.special_taxpayer_reported = false;
}

function resetSriSignatureUploadForm() {
  sriCertificateFile.value = null;
  sriCertificatePassword.value = "";
}

function applySriTaxpayerAutofill(payload: Record<string, unknown> | null | undefined) {
  if (!payload) {
    sriConfigMeta.special_taxpayer_reported = false;
    return { hasSpecialTaxpayer: false, hasResolution: false };
  }
  const ruc = normalizeRuc(payload.ruc);
  const razonSocial = String(payload.razon_social || "").trim();
  const nombreComercial = String(
    payload.nombre_comercial || payload.razon_social || "",
  ).trim();
  const obligadoContabilidad = String(
    payload.obligado_contabilidad || "NO",
  ).trim();
  const contribuyenteEspecial = normalizeSpecialTaxpayerResolution(
    payload.contribuyente_especial_codigo || payload.contribuyente_especial,
  );
  const hasSpecialTaxpayer = isSpecialTaxpayerReported(
    payload.es_contribuyente_especial ?? payload.contribuyente_especial,
  );

  if (ruc) {
    sriConfigForm.ruc = ruc;
  }
  if (razonSocial) {
    sriConfigForm.razon_social = razonSocial;
  }
  if (nombreComercial) {
    sriConfigForm.nombre_comercial = nombreComercial;
  }
  sriConfigForm.obligado_contabilidad = obligadoContabilidad || "NO";
  sriConfigMeta.special_taxpayer_reported = hasSpecialTaxpayer;
  sriConfigSpecialTaxpayerEnabled.value = hasSpecialTaxpayer || Boolean(contribuyenteEspecial);
  if (contribuyenteEspecial) {
    sriConfigForm.contribuyente_especial = contribuyenteEspecial;
  } else if (!hasSpecialTaxpayer) {
    sriConfigForm.contribuyente_especial = "";
  }
  sriConfigForm.dir_matriz = String(payload.dir_matriz || sriConfigForm.dir_matriz || "");
  sriConfigForm.dir_establecimiento = String(
    payload.dir_establecimiento || sriConfigForm.dir_establecimiento || sriConfigForm.dir_matriz || "",
  );
  sriConfigForm.estab = String(payload.estab || sriConfigForm.estab || "001");
  return {
    hasSpecialTaxpayer,
    hasResolution: Boolean(contribuyenteEspecial),
  };
}

async function lookupSriTaxpayerByRuc(
  ruc = sriConfigForm.ruc,
  notifyOnError = false,
) {
  const normalizedRuc = normalizeRuc(ruc);
  if (normalizedRuc.length !== 13 || sriConfigHydrating.value) return;

  sriTaxpayerLookupLoading.value = true;
  clearSriTaxpayerLookupFeedback();

  try {
    const { data } = await api.get(
      "/kpi_inventory/guias-remision-sri/catalogo-contribuyente",
      {
        params: { ruc: normalizedRuc },
      },
    );
    const payload = (data?.data ?? data) as Record<string, unknown> | null;
    const autofillResult = applySriTaxpayerAutofill(payload);
    lastSriLookedUpRuc.value = normalizedRuc;
    sriTaxpayerLookupMessage.value =
      autofillResult.hasSpecialTaxpayer && !autofillResult.hasResolution
        ? "Datos tributarios cargados desde el SRI. Se detecto contribuyente especial sin resolucion numerica para enviar en la guia."
        : "Datos tributarios y direcciones cargados desde el SRI.";
  } catch (error: any) {
    lastSriLookedUpRuc.value = "";
    sriTaxpayerLookupError.value =
      error?.response?.data?.message ||
      error?.message ||
      "No se pudo consultar el RUC en el SRI.";
    if (notifyOnError) {
      ui.error(sriTaxpayerLookupError.value);
    }
  } finally {
    sriTaxpayerLookupLoading.value = false;
  }
}

function scheduleSriTaxpayerLookup(force = false) {
  clearSriTaxpayerLookupTimer();
  const normalizedRuc = normalizeRuc(sriConfigForm.ruc);
  if (normalizedRuc !== sriConfigForm.ruc) {
    sriConfigForm.ruc = normalizedRuc;
    return;
  }

  if (normalizedRuc.length < 13) {
    lastSriLookedUpRuc.value = "";
    clearSriTaxpayerLookupFeedback();
    return;
  }

  if (sriConfigHydrating.value) return;
  if (!force && normalizedRuc === lastSriLookedUpRuc.value) return;

  sriTaxpayerLookupTimer.value = window.setTimeout(() => {
    void lookupSriTaxpayerByRuc(normalizedRuc, force);
  }, 450);
}

function getGuideProviderSnapshot() {
  const provider = {
    identificacion: normalizeRuc(guideForm.proveedor_identificacion),
    razon_social: String(guideForm.proveedor_razon_social || "").trim(),
    nombre_comercial: String(guideForm.proveedor_nombre_comercial || "").trim(),
    direccion: String(guideForm.proveedor_direccion || "").trim(),
    origen: "MANUAL",
  };
  if (
    !provider.identificacion &&
    !provider.razon_social &&
    !provider.nombre_comercial &&
    !provider.direccion
  ) {
    return null;
  }
  return provider;
}

function getGuidePreviewProvider() {
  if (hasGuideSupplierFromOrder.value) {
    return guideContext.value.proveedor ?? null;
  }
  return getGuideProviderSnapshot() ?? guideContext.value.proveedor ?? null;
}

function syncManualGuideProviderContext() {
  if (hasGuideSupplierFromOrder.value) return;
  const snapshot = getGuideProviderSnapshot();
  guideContext.value = {
    ...guideContext.value,
    proveedor: snapshot,
  };
}

function applyGuideProviderAutofill(payload: Record<string, unknown> | null | undefined) {
  if (!payload) return;
  const ruc = normalizeRuc(payload.ruc);
  const razonSocial = String(payload.razon_social || "").trim();
  const nombreComercial = String(
    payload.nombre_comercial || payload.razon_social || "",
  ).trim();
  const direccion = String(
    payload.dir_establecimiento || payload.dir_matriz || "",
  ).trim();

  if (ruc) {
    guideForm.proveedor_identificacion = ruc;
  }
  if (razonSocial) {
    guideForm.proveedor_razon_social = razonSocial;
  }
  if (nombreComercial) {
    guideForm.proveedor_nombre_comercial = nombreComercial;
  }
  if (direccion) {
    guideForm.proveedor_direccion = direccion;
  }
  syncManualGuideProviderContext();
}

async function lookupGuideProviderByRuc(
  ruc = guideForm.proveedor_identificacion,
  notifyOnError = false,
) {
  const normalizedRuc = normalizeRuc(ruc);
  if (
    normalizedRuc.length !== 13 ||
    !guideDialog.value ||
    guideProviderLookupHydrating.value ||
    hasGuideSupplierFromOrder.value
  ) return;

  guideProviderLookupLoading.value = true;
  clearGuideProviderLookupFeedback();

  try {
    const { data } = await api.get(
      "/kpi_inventory/guias-remision-sri/catalogo-contribuyente",
      {
        params: { ruc: normalizedRuc },
      },
    );
    const payload = (data?.data ?? data) as Record<string, unknown> | null;
    applyGuideProviderAutofill(payload);
    lastGuideProviderLookedUpRuc.value = normalizedRuc;
    guideProviderLookupMessage.value =
      "Proveedor completado automáticamente desde el SRI.";
  } catch (error: any) {
    lastGuideProviderLookedUpRuc.value = "";
    guideProviderLookupError.value =
      error?.response?.data?.message ||
      error?.message ||
      "No se pudo consultar el proveedor en el SRI.";
    if (notifyOnError) {
      ui.error(guideProviderLookupError.value);
    }
  } finally {
    guideProviderLookupLoading.value = false;
  }
}

function scheduleGuideProviderLookup(force = false) {
  clearGuideProviderLookupTimer();
  const normalizedRuc = normalizeRuc(guideForm.proveedor_identificacion);
  if (normalizedRuc !== guideForm.proveedor_identificacion) {
    guideForm.proveedor_identificacion = normalizedRuc;
    return;
  }

  if (normalizedRuc.length < 13) {
    lastGuideProviderLookedUpRuc.value = "";
    clearGuideProviderLookupFeedback();
    syncManualGuideProviderContext();
    return;
  }

  if (
    !guideDialog.value ||
    guideProviderLookupHydrating.value ||
    hasGuideSupplierFromOrder.value
  ) return;
  if (!force && normalizedRuc === lastGuideProviderLookedUpRuc.value) return;

  guideProviderLookupTimer.value = window.setTimeout(() => {
    void lookupGuideProviderByRuc(normalizedRuc, force);
  }, 450);
}

function applyGuideRecipientAutofill(payload: Record<string, unknown> | null | undefined) {
  if (!payload) return;
  const ruc = normalizeRuc(payload.ruc);
  const razonSocial = String(payload.razon_social || "").trim();

  if (ruc) {
    guideForm.identificacion_destinatario = ruc;
  }
  if (razonSocial) {
    guideForm.razon_social_destinatario = razonSocial;
  }
}

function handleGuideTransporterSelection(value: unknown) {
  const selectedValue = String(value || "");
  const option = guideTransporterOptions.value.find(
    (item) => item.value === selectedValue,
  );
  if (!option) return;
  guideForm.razon_social_transportista = String(
    option.razon_social_transportista || "",
  );
  guideForm.tipo_identificacion_transportista = String(
    option.tipo_identificacion_transportista || "04",
  );
  guideForm.identificacion_transportista = String(
    option.identificacion_transportista || "",
  );
  guideForm.placa = String(option.placa || "");
}

function handleGuideTransporterSearch(value: string) {
  guideTransporterSearch.value = value || "";
  clearGuideTransporterSearchTimer();
  guideTransporterSearchTimer = setTimeout(() => {
    void loadGuideTransporters(guideTransporterSearch.value);
  }, 300);
}

async function loadGuideTransporters(
  search = guideTransporterSearch.value,
  force = false,
) {
  if (guideTransportersLoading.value && !force) return;
  guideTransportersLoading.value = true;
  try {
    const { data } = await api.get(
      "/kpi_inventory/guias-remision-sri/transportistas",
      {
        params: {
          search: String(search || "").trim() || undefined,
          limit: 25,
        },
        meta: { skipGlobalLoading: true },
      } as any,
    );
    const payload = data?.data ?? data;
    guideTransporters.value = Array.isArray(payload) ? payload : [];
  } catch {
    guideTransporters.value = [];
  } finally {
    guideTransportersLoading.value = false;
  }
}

function findGuideRecipientOption(value: unknown) {
  const candidate = typeof value === "object" && value
    ? String((value as GuideRecipientOption).value || (value as GuideRecipientOption).identificacion_destinatario || "")
    : String(value || "");
  const normalized = normalizeRuc(candidate);
  if (!normalized) return null;
  return (
    guideRecipientOptions.value.find((item) => item.value === normalized) ||
    null
  );
}

function applyStoredGuideRecipient(option: GuideRecipientOption | null) {
  if (!option) return;
  guideRecipientCatalogHydrating.value = true;
  guideForm.identificacion_destinatario = option.value;
  if (option.razon_social_destinatario) {
    guideForm.razon_social_destinatario = String(option.razon_social_destinatario);
  }
  if (option.dir_destinatario) {
    guideForm.dir_destinatario = String(option.dir_destinatario);
  }
  if (option.cod_estab_destino) {
    guideForm.cod_estab_destino = String(option.cod_estab_destino);
  }
  lastGuideRecipientLookedUpRuc.value = option.value;
  clearGuideRecipientLookupFeedback();
  window.setTimeout(() => {
    guideRecipientCatalogHydrating.value = false;
  }, 0);
}

function handleGuideRecipientSelection(value: unknown) {
  const option = findGuideRecipientOption(value);
  if (option) {
    applyStoredGuideRecipient(option);
    return;
  }
  const normalized = normalizeRuc(value);
  if (normalized && normalized !== guideForm.identificacion_destinatario) {
    guideForm.identificacion_destinatario = normalized;
  }
}

function handleGuideRecipientSearch(value: string) {
  guideRecipientSearch.value = value || "";
  const normalized = normalizeRuc(value);
  if (normalized && normalized !== guideForm.identificacion_destinatario) {
    guideForm.identificacion_destinatario = normalized;
  }
  clearGuideRecipientSearchTimer();
  guideRecipientSearchTimer = setTimeout(() => {
    void loadGuideRecipients(guideRecipientSearch.value);
  }, 300);
}

async function loadGuideRecipients(search = guideRecipientSearch.value, force = false) {
  if (guideRecipientsLoading.value && !force) return;
  guideRecipientsLoading.value = true;
  try {
    const { data } = await api.get("/kpi_inventory/guias-remision-sri/destinatarios", {
      params: {
        search: String(search || "").trim() || undefined,
        limit: 25,
      },
      meta: { skipGlobalLoading: true },
    } as any);
    const payload = data?.data ?? data;
    guideRecipients.value = Array.isArray(payload) ? payload : [];
  } catch {
    guideRecipients.value = [];
  } finally {
    guideRecipientsLoading.value = false;
  }
}

async function lookupGuideRecipientByRuc(
  ruc = guideForm.identificacion_destinatario,
  notifyOnError = false,
) {
  const normalizedRuc = normalizeRuc(ruc);
  if (
    normalizedRuc.length !== 13 ||
    !guideDialog.value ||
    guideRecipientLookupHydrating.value ||
    guideRecipientCatalogHydrating.value
  ) return;

  guideRecipientLookupLoading.value = true;
  clearGuideRecipientLookupFeedback();

  try {
    const { data } = await api.get(
      "/kpi_inventory/guias-remision-sri/catalogo-contribuyente",
      {
        params: { ruc: normalizedRuc },
      },
    );
    const payload = (data?.data ?? data) as Record<string, unknown> | null;
    applyGuideRecipientAutofill(payload);
    lastGuideRecipientLookedUpRuc.value = normalizedRuc;
    guideRecipientLookupMessage.value =
      "Destinatario completado automáticamente desde el SRI.";
  } catch (error: any) {
    lastGuideRecipientLookedUpRuc.value = "";
    guideRecipientLookupError.value =
      error?.response?.data?.message ||
      error?.message ||
      "No se pudo consultar el destinatario en el SRI.";
    if (notifyOnError) {
      ui.error(guideRecipientLookupError.value);
    }
  } finally {
    guideRecipientLookupLoading.value = false;
  }
}

function scheduleGuideRecipientLookup(force = false) {
  clearGuideRecipientLookupTimer();
  const normalizedRuc = normalizeRuc(guideForm.identificacion_destinatario);
  if (normalizedRuc !== guideForm.identificacion_destinatario) {
    guideForm.identificacion_destinatario = normalizedRuc;
    return;
  }

  if (normalizedRuc.length < 13) {
    lastGuideRecipientLookedUpRuc.value = "";
    clearGuideRecipientLookupFeedback();
    return;
  }

  if (!guideDialog.value || guideRecipientLookupHydrating.value) return;
  if (!force && normalizedRuc === lastGuideRecipientLookedUpRuc.value) return;

  guideRecipientLookupTimer.value = window.setTimeout(() => {
    void lookupGuideRecipientByRuc(normalizedRuc, force);
  }, 450);
}

function getDetailNewQuantity(detail: TransferDetailForm) {
  return selectedOrder.value ? toNumber(detail.cantidad) : toNumber(detail.cantidad_nuevo);
}

function getDetailUsedQuantity(detail: TransferDetailForm) {
  return selectedOrder.value ? 0 : toNumber(detail.cantidad_usado);
}

function getDetailCriticalQuantity(detail: TransferDetailForm) {
  return selectedOrder.value ? 0 : toNumber(detail.cantidad_critico);
}

function getDetailRequestedTotal(detail: TransferDetailForm) {
  return (
    getDetailNewQuantity(detail) +
    getDetailUsedQuantity(detail) +
    getDetailCriticalQuantity(detail)
  );
}

function detailSubtotal(detail: TransferDetailForm) {
  return getDetailRequestedTotal(detail) * toNumber(detail.costo_unitario);
}

function getOrderDetailAvailable(detail: TransferDetailForm) {
  const detailId = String(detail.orden_compra_det_id || "").trim();
  if (!detailId) return 0;
  return orderDetailAvailabilityMap.value.get(detailId) ?? 0;
}

function getTransferStockRow(detail: TransferDetailForm) {
  if (!detail.producto_id) return null;
  return currentStockByProduct.value.get(String(detail.producto_id || "")) ?? null;
}

function usesCriticalStockFallback(row?: StockRow | null) {
  if (!row) return false;
  return (
    toNumber(row.stock_nuevo) <= 0 &&
    toNumber(row.stock_usado) <= 0 &&
    toNumber(row.stock_critico) > 0
  );
}

function syncTransferDetailCondition(detail: TransferDetailForm) {
  if (selectedOrder.value) {
    detail.condicion_material = "NUEVO";
    return;
  }
  detail.condicion_material = usesCriticalStockFallback(getTransferStockRow(detail))
    ? "CRITICO"
    : "NUEVO";
}

function getConditionStock(row: StockRow | null, condition: StockCondition) {
  if (!row) return 0;
  if (condition === "USADO") return Math.max(toNumber(row.stock_disponible_usado ?? row.stock_usado), 0);
  if (condition === "CRITICO") return Math.max(toNumber(row.stock_disponible_critico ?? row.stock_critico), 0);
  const explicitNew = row.stock_disponible_nuevo ?? row.stock_nuevo;
  if (explicitNew !== null && explicitNew !== undefined) return Math.max(toNumber(explicitNew), 0);
  return Math.max(
    toNumber(row.stock_actual) - toNumber(row.stock_usado) - toNumber(row.stock_critico),
    0,
  );
}

function getRequestedQuantityByCondition(
  detail: TransferDetailForm,
  condition: StockCondition,
) {
  if (!detail.producto_id) return 0;
  return form.detalles
    .filter((row) => String(row.producto_id || "") === String(detail.producto_id || ""))
    .reduce((sum, row) => {
      if (condition === "USADO") return sum + getDetailUsedQuantity(row);
      if (condition === "CRITICO") return sum + getDetailCriticalQuantity(row);
      return sum + getDetailNewQuantity(row);
    }, 0);
}

function getRequestedProductQuantity(detail: TransferDetailForm) {
  if (selectedOrder.value || !detail.producto_id) return getDetailRequestedTotal(detail);
  return form.detalles
    .filter((row) => String(row.producto_id || "") === String(detail.producto_id || ""))
    .reduce((sum, row) => sum + getDetailRequestedTotal(row), 0);
}

function getTotalTransferableStock(detail: TransferDetailForm) {
  if (selectedOrder.value) return getOrderDetailAvailable(detail);
  const stock = getTransferStockRow(detail);
  return stock ? Math.max(toNumber(stock.stock_disponible ?? stock.stock_actual), 0) : 0;
}

function detailExceedsStock(detail: TransferDetailForm) {
  if (!detail.producto_id) return false;
  if (selectedOrder.value) {
    return getDetailRequestedTotal(detail) > getOrderDetailAvailable(detail) + 0.000001;
  }

  const stock = getTransferStockRow(detail);
  if (!stock) return getDetailRequestedTotal(detail) > 0;

  const requestedNew = getRequestedQuantityByCondition(detail, "NUEVO");
  const requestedUsed = getRequestedQuantityByCondition(detail, "USADO");
  const requestedCritical = getRequestedQuantityByCondition(detail, "CRITICO");
  const exceedsCondition =
    requestedNew > getConditionStock(stock, "NUEVO") + 0.000001 ||
    requestedUsed > getConditionStock(stock, "USADO") + 0.000001 ||
    requestedCritical > getConditionStock(stock, "CRITICO") + 0.000001;
  const exceedsTotal =
    getRequestedProductQuantity(detail) > getTotalTransferableStock(detail) + 0.000001;

  return exceedsCondition || exceedsTotal;
}

function resetForm() {
  editingTransfer.value = null;
  selectedOrder.value = null;
  form.orden_compra_id = "";
  form.bodega_origen_id = "";
  form.bodega_destino_id = "";
  form.fecha_transferencia = formatDateForInput();
  form.observacion = "";
  form.detalles = [createEmptyDetail()];
}

function resetSriConfigForm() {
  clearSriTaxpayerLookupTimer();
  clearSriTaxpayerLookupFeedback();
  sriTaxpayerLookupLoading.value = false;
  sriConfigHydrating.value = false;
  lastSriLookedUpRuc.value = "";
  sriConfigForm.ambiente_default = "PRUEBAS";
  sriConfigForm.ruc = "";
  sriConfigForm.razon_social = "";
  sriConfigForm.nombre_comercial = "";
  sriConfigForm.dir_matriz = "";
  sriConfigForm.dir_establecimiento = "";
  sriConfigForm.estab = "001";
  sriConfigForm.pto_emi = "001";
  sriConfigForm.contribuyente_especial = "";
  sriConfigSpecialTaxpayerEnabled.value = false;
  sriConfigForm.obligado_contabilidad = "NO";
  sriConfigForm.dir_partida_default = "";
  sriConfigForm.info_adicional_email = "";
  sriConfigForm.info_adicional_telefono = "";
  sriConfigMeta.special_taxpayer_reported = false;
}

function resetGuideForm() {
  clearGuideRecipientLookupTimer();
  clearGuideRecipientSearchTimer();
  clearGuideTransporterSearchTimer();
  clearGuideProviderLookupTimer();
  guideRecipientSearch.value = "";
  guideTransporterSearch.value = "";
  guideTransporterSelection.value = "";
  guideRecipientCatalogHydrating.value = false;
  guideForm.ambiente = "PRUEBAS";
  guideForm.fecha_emision = formatDateForInput();
  guideForm.fecha_ini_transporte = formatDateForInput();
  guideForm.fecha_fin_transporte = formatDateForInput();
  guideForm.dir_partida = "";
  guideForm.proveedor_identificacion = "";
  guideForm.proveedor_razon_social = "";
  guideForm.proveedor_nombre_comercial = "";
  guideForm.proveedor_direccion = "";
  guideForm.razon_social_transportista = "";
  guideForm.tipo_identificacion_transportista = "04";
  guideForm.identificacion_transportista = "";
  guideForm.placa = "";
  guideForm.identificacion_destinatario = "";
  guideForm.razon_social_destinatario = "";
  guideForm.dir_destinatario = "";
  guideForm.motivo_traslado = "";
  guideForm.cod_estab_destino = "";
  guideForm.ruta = "";
  guideForm.info_adicional_email = "";
  guideForm.info_adicional_telefono = "";
  guideForm.forzar_regeneracion = true;
  manualSriAuthorizationConfirmed.value = false;
  guideRecipientLookupLoading.value = false;
  guideRecipientLookupHydrating.value = false;
  guideProviderLookupLoading.value = false;
  guideProviderLookupHydrating.value = false;
  clearGuideRecipientLookupFeedback();
  clearGuideProviderLookupFeedback();
  lastGuideRecipientLookedUpRuc.value = "";
  lastGuideProviderLookedUpRuc.value = "";
}

function revokeGuidePreviewUrl() {
  if (!guidePreviewUrl.value) return;
  window.URL.revokeObjectURL(guidePreviewUrl.value);
  guidePreviewUrl.value = "";
}

function resetGuidePreview() {
  generatedGuide.value = null;
  guidePreviewLoading.value = false;
  guideAuthorizing.value = false;
  revokeGuidePreviewUrl();
}

function closeGuideDialog() {
  if (guideSaving.value || guideAuthorizing.value) return;
  guideDialog.value = false;
  resetGuideForm();
  resetGuidePreview();
  guideContext.value = {};
  selectedTransfer.value = null;
}

async function buildGuidePreviewBlob(guide: GuideResponse) {
  return buildGuideRemisionPdfBlob({
    guide,
    transfer: guideContext.value.transferencia,
    sucursal: guideContext.value.sucursal,
    config: (guideContext.value.config ?? null) as any,
    provider: getGuidePreviewProvider(),
    generatedBy: getUserName(),
  });
}

async function buildGuidePreview(guide: GuideResponse) {
  if (!guide?.id) return;
  guidePreviewLoading.value = true;
  revokeGuidePreviewUrl();
  try {
    const blob = await buildGuidePreviewBlob(guide);
    guidePreviewUrl.value = window.URL.createObjectURL(blob);
  } catch (error: any) {
    ui.error(error?.message || "No se pudo generar la vista previa del PDF.");
  } finally {
    guidePreviewLoading.value = false;
  }
}

async function loadGuidePreviewByTransfer(transferId: string) {
  if (!String(transferId || "").trim()) return;
  try {
    const { data } = await api.get(`/kpi_inventory/guias-remision-sri/transfer/${transferId}`);
    const payload = (data?.data ?? data) as GuideResponse | null;
    if (!payload?.id) {
      resetGuidePreview();
      return;
    }
    generatedGuide.value = payload;
    setGuideAuthorizationPending(payload.id, isGuidePendingSriSummary(payload));
    await buildGuidePreview(payload);
  } catch (error: any) {
    resetGuidePreview();
    ui.error(
      error?.response?.data?.message ||
        error?.message ||
        "No se pudo cargar la guía generada.",
    );
  }
}

function openGuidePreviewInNewTab() {
  if (!guidePreviewUrl.value) return;
  window.open(guidePreviewUrl.value, "_blank", "noopener,noreferrer");
}

/**
 * Lineas de la orden precargada que todavia tienen saldo por transferir.
 *
 * Con una orden de por medio el material no se elige del catalogo: lo que se
 * mueve es el stock que esa orden preaprobo, asi que solo tienen sentido sus
 * propias lineas. Un material que no se compro no tiene nada que mover; para
 * eso esta la transferencia manual.
 */
const availableOrderLineOptions = computed<CatalogOption[]>(() => {
  const enUso = new Set(
    form.detalles
      .map((detail) => String(detail.orden_compra_det_id || "").trim())
      .filter(Boolean),
  );
  return (selectedOrder.value?.detalles ?? [])
    .filter((line: any) => {
      const lineId = String(line?.id || "").trim();
      if (!lineId || enUso.has(lineId)) return false;
      return (orderDetailAvailabilityMap.value.get(lineId) ?? 0) > 0;
    })
    .map((line: any) => ({
      value: String(line.id),
      title: `${line.codigo_producto || ""} - ${line.nombre_producto || ""}`.trim(),
    }));
});

/** Las de arriba mas la que ya tiene la fila, para que no se vacie su propio valor. */
function orderLineOptionsFor(detail: TransferDetailForm): CatalogOption[] {
  const propia = String(detail.orden_compra_det_id || "").trim();
  if (!propia) return availableOrderLineOptions.value;
  const linea = (selectedOrder.value?.detalles ?? []).find(
    (item: any) => String(item?.id || "") === propia,
  );
  if (!linea) return availableOrderLineOptions.value;
  return [
    {
      value: propia,
      title: `${linea.codigo_producto || ""} - ${linea.nombre_producto || ""}`.trim(),
    },
    ...availableOrderLineOptions.value,
  ];
}

/**
 * Al elegir una linea de la orden se copian sus datos y se propone como
 * cantidad todo el saldo disponible, que es el caso corriente; si llego menos,
 * se corrige a mano.
 */
function handleOrderLineChange(detail: TransferDetailForm) {
  const lineId = String(detail.orden_compra_det_id || "").trim();
  const linea = (selectedOrder.value?.detalles ?? []).find(
    (item: any) => String(item?.id || "") === lineId,
  );
  if (!linea) return;
  detail.producto_id = String(linea.producto_id || "");
  detail.codigo_producto = String(linea.codigo_producto || "");
  detail.nombre_producto = String(linea.nombre_producto || "");
  detail.costo_unitario = String(linea.costo_unitario ?? 0);
  detail.condicion_material = "NUEVO";
  detail.cantidad =
    formatNumberForInput(orderDetailAvailabilityMap.value.get(lineId)) || "0";
}

function addDetail() {
  form.detalles.push(createEmptyDetail());
}

function removeDetail(localId: string) {
  form.detalles = form.detalles.filter((detail) => detail.local_id !== localId);
  if (!form.detalles.length) {
    form.detalles = selectedOrder.value ? [] : [createEmptyDetail()];
  }
}

function handleDetailProductChange(detail: TransferDetailForm) {
  const product = products.value.find((item) => String(item.id) === String(detail.producto_id));
  if (!product) return;
  detail.codigo_producto = String(product.codigo || "");
  detail.nombre_producto = String(product.nombre || "");
  // El backend valoriza con el costo de la bodega origen y solo cae al del
  // material cuando esa bodega no tiene precio propio: la sugerencia sigue la
  // misma regla para que lo que se ve sea lo que se guarda.
  const sourceStock = currentStockByProduct.value.get(String(product.id));
  detail.costo_unitario = String(
    toNumber(sourceStock?.costo_promedio_bodega) ||
      product.costo_promedio ||
      product.ultimo_costo ||
      0,
  );
  detail.cantidad_nuevo = "0";
  detail.cantidad_usado = "0";
  detail.cantidad_critico = "0";
  syncTransferDetailCondition(detail);
}

function mapOrderDetails(details: PurchaseOrderDetailRow[] | undefined) {
  return Array.isArray(details)
    ? details.map((detail) => ({
        local_id: createLocalId(),
        orden_compra_det_id: String(detail.id || ""),
        producto_id: String(detail.producto_id || ""),
        codigo_producto: String(detail.codigo_producto || ""),
        nombre_producto: String(detail.nombre_producto || ""),
        condicion_material: "NUEVO" as StockCondition,
        // El saldo llega de la base con seis decimales ("12.000000"); en la
        // caja de texto se teclea, asi que entra recortado a dos y sin ceros
        // de relleno.
        cantidad:
          formatNumberForInput(
            detail.cantidad_preaprobada_disponible ??
              detail.cantidad_preaprobada ??
              detail.cantidad,
          ) || "0",
        cantidad_nuevo:
          formatNumberForInput(
            detail.cantidad_preaprobada_disponible ??
              detail.cantidad_preaprobada ??
              detail.cantidad,
          ) || "0",
        cantidad_usado: "0",
        cantidad_critico: "0",
        costo_unitario: String(detail.costo_unitario || "0"),
        observacion: String(detail.observacion || ""),
      }))
    : [];
}

function guideStateColor(state?: string | null) {
  const normalized = String(state || "").toUpperCase();
  if (normalized.includes("AUTORIZ")) return "success";
  if (normalized.includes("DEVUEL") || normalized.includes("NO AUTORIZ")) return "error";
  if (normalized.includes("RECIB")) return "info";
  return "secondary";
}

function guideSriStateColor(state?: string | null) {
  return guideStateColor(state);
}

function isMatrixReceipt(item?: TransferRow | null) {
  return Boolean(item?.bodega_origen_id && item.bodega_origen_id === item.bodega_destino_id);
}

function getIncomeMovementId(item: TransferRow) {
  return isMatrixReceipt(item) ? item.movimiento_recepcion_id : item.movimiento_ingreso_id;
}

function canReverseTransfer(item: TransferRow) {
  return canReverseTransferAnnulment.value && isAnnulledTransfer(item) &&
    (!isMatrixReceipt(item) || matrixReceiptWarehouseIds.value.includes(item.bodega_origen_id || ""));
}

function canGenerateGuide(item: TransferRow) {
  if (isMatrixReceipt(item)) return false;
  const normalized = String(item.estado || "").toUpperCase();
  return ["PENDIENTE_RECEPCION", "PARCIALMENTE_RECIBIDA", "COMPLETADA", "COMPLETADO", "FINALIZADA", "FINALIZADO", "APROBADA", "APROBADO"].includes(normalized);
}

function canAnnulTransfer(item: TransferRow) {
  if (!canManageAdministrativeDocuments.value || isAnnulledTransfer(item)) {
    return false;
  }
  return (
    !isGuideAuthorizedSummary(item) || canForceAuthorizedGuideAnnulment.value
  );
}

function applyGuideStatusToTransferRow(
  row: TransferRow,
  guide: GuideResponse,
  transferId: string,
) {
  if (String(row.id || "") !== String(transferId || "")) return row;
  return {
    ...row,
    guia_remision_id: guide.id,
    guia_remision_estado: guide.estado_emision ?? row.guia_remision_estado ?? null,
    guia_remision_sri_estado: guide.sri_estado ?? row.guia_remision_sri_estado ?? null,
    guia_remision_clave_acceso: guide.clave_acceso ?? row.guia_remision_clave_acceso ?? null,
    guia_remision_numero: guide.numero_guia ?? row.guia_remision_numero ?? null,
    guia_remision_numero_autorizacion:
      guide.numero_autorizacion ?? row.guia_remision_numero_autorizacion ?? null,
  };
}

async function handleGuideStatusSocketUpdate(payload: {
  transferId?: string;
  guide?: GuideResponse | null;
  source?: string | null;
}) {
  const guide = payload?.guide;
  const transferId = String(
    payload?.transferId || guide?.transferencia_bodega_id || "",
  ).trim();
  if (!guide?.id || !transferId) return;

  const previousGuide = generatedGuide.value;
  const previousRow = transfers.value.find(
    (row) =>
      String(row.id || "") === transferId ||
      String(row.guia_remision_id || "") === guide.id,
  );
  const isCurrentDialogGuide = previousGuide?.id === guide.id;
  const previousSummary = isCurrentDialogGuide ? previousGuide : previousRow;
  const previousAuthorized = isGuideAuthorizedSummary(previousSummary);
  const previousPending = isGuideAuthorizationPendingSummary(previousSummary);
  const nextAuthorized = isGuideAuthorizedSummary(guide);
  const nextPending = isGuidePendingSriSummary(guide);
  setGuideAuthorizationPending(guide.id, nextPending);

  transfers.value = transfers.value.map((row) =>
    applyGuideStatusToTransferRow(row, guide, transferId),
  );

  if (selectedTransfer.value?.id === transferId) {
    selectedTransfer.value = applyGuideStatusToTransferRow(
      selectedTransfer.value,
      guide,
      transferId,
    );
  }

  if (guideContext.value.guia_existente && selectedTransfer.value?.id === transferId) {
    guideContext.value = {
      ...guideContext.value,
      guia_existente: {
        ...(guideContext.value.guia_existente as Record<string, unknown>),
        id: guide.id,
        estado_emision: guide.estado_emision,
        sri_estado: guide.sri_estado,
        clave_acceso: guide.clave_acceso,
        numero_guia: guide.numero_guia,
      },
    };
  }

  if (generatedGuide.value?.id === guide.id) {
    generatedGuide.value = {
      ...generatedGuide.value,
      ...guide,
    };
    await buildGuidePreview(generatedGuide.value);
  }

  if (!previousAuthorized && nextAuthorized) {
    setGuideAuthorizationPending(guide.id, false);
    await loadGuideRecipients("", true);
    await loadTransfers();
    if (!isCurrentDialogGuide && !previousRow) return;
    if (payload?.source === "authorize" && guideAuthorizing.value) return;
    ui.success("La guía fue autorizada por el SRI y la vista se actualizó automáticamente.");
    return;
  }

  if (previousPending && !nextPending && !nextAuthorized && isCurrentDialogGuide) {
    setGuideAuthorizationPending(guide.id, false);
    notifyGuideSriResult("El SRI devolvio un estado final para la guia.", guide);
  }
}

function isAnnulledTransfer(item: TransferRow) {
  if (item?.anulado === true) return true;
  return isAnnulledStateValue(item?.estado);
}

function connectGuideStatusSocket() {
  if (guideStatusSocket || !canRead.value) return;
  const origin = resolveGuideSocketOrigin();
  guideStatusSocket = liveChannel(`${origin}/guide-status`, "kpi_inventory", async () => {
    await loadTransfers();
    const transferId = selectedTransfer.value?.id;
    if (guideDialog.value && transferId && generatedGuide.value?.id) {
      const { data } = await api.get(`/kpi_inventory/guias-remision-sri/transfer/${transferId}`);
      const guide = data?.data ?? data;
      if (guide?.id && transferId === selectedTransfer.value?.id && guideDialog.value) {
        await handleGuideStatusSocketUpdate({ guide, transferId, source: "consult" });
      }
    }
  });
  guideStatusSocket.socket.on("guide-status:update", (payload) => {
    void handleGuideStatusSocketUpdate(payload as any);
  });
}

function disconnectGuideStatusSocket() {
  if (!guideStatusSocket) return;
  guideStatusSocket.close();
  guideStatusSocket = null;
}

async function loadTransfers() {
  const response = await fetchPaginatedResource(
    "/kpi_inventory/transferencias-bodega",
    {
      search: transferSearch.value.trim() || undefined,
      bodega_origen_id: sourceWarehouseFilter.value || undefined,
      bodega_destino_id: destinationWarehouseFilter.value || undefined,
      estado: transferStatusFilter.value || undefined,
      desde: transferDateFromFilter.value || undefined,
      hasta: transferDateToFilter.value || undefined,
      include_annulled:
        includeAnnulledTransfers.value || transferStatusFilterIsAnnulled.value
          ? true
          : undefined,
    },
    {
      page: serverPage.value,
      limit: serverItemsPerPage.value,
    },
  );
  transfers.value = response.data as TransferRow[];
  serverTotalItems.value = Number(response.pagination.total || 0);
}

async function loadPendingOrders() {
  const { data } = await api.get("/kpi_inventory/ordenes-compra/pendientes-transferencia");
  const payload = data?.data ?? data;
  pendingOrders.value = Array.isArray(payload) ? payload : [];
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

async function ensureDestinationWarehousesLoaded(force = false) {
  if (destinationWarehousesLoaded.value && !force) return;
  destinationWarehouses.value = await listAllPages(
    "/kpi_inventory/bodegas/destinos-transferencia",
    {},
    { cacheTtlMs: force ? 0 : DEFAULT_CATALOG_CACHE_TTL_MS },
  );
  destinationWarehousesLoaded.value = true;
}

async function loadMatrixReceiptWarehouses() {
  try {
    const { data } = await api.get("/kpi_inventory/transferencias-bodega/bodegas-recepcion-matriz");
    const ids = data?.data ?? data;
    matrixReceiptWarehouseIds.value = Array.isArray(ids) ? ids : [];
  } catch {
    matrixReceiptWarehouseIds.value = [];
  }
}

async function ensurePendingOrdersLoaded(force = false) {
  if (pendingOrdersLoaded.value && !force) return;
  await loadPendingOrders();
  pendingOrdersLoaded.value = true;
}

async function ensureProductsLoaded(force = false) {
  if (productsLoaded.value && !force) return;
  products.value = (
    await listAllPages(
      "/kpi_inventory/productos",
      {},
      { cacheTtlMs: DEFAULT_CATALOG_CACHE_TTL_MS },
    )
  ) as ProductRow[];
  productsLoaded.value = true;
}

// Tambien con una orden precargada. Antes se saltaba, porque una orden recibia
// en la bodega de compras justo lo que iba a sacar y su existencia previa daba
// igual. Con las transferencias parciales ya no: lo que no se movio quedo ahi,
// y la siguiente tanda de esa misma linea sale de esa existencia. Sin cargarla,
// la columna de stock miente un cero.
async function ensureStockRowsLoaded(force = false) {
  if (stockRowsLoaded.value && !force) return;
  if (stockRowsLoading.value) return;
  stockRowsLoading.value = true;
  try {
    stockRows.value = (await listAllPages("/kpi_inventory/stock-bodega")) as StockRow[];
    stockRowsLoaded.value = true;
  } finally {
    stockRowsLoading.value = false;
  }
}

async function hydrateView() {
  if (!canRead.value) return;
  loading.value = true;
  try {
    await Promise.all([
      loadTransfers(),
      ensureWarehousesLoaded(true),
      ensureDestinationWarehousesLoaded(true),
      ensurePendingOrdersLoaded(true),
      loadMatrixReceiptWarehouses(),
    ]);
  } catch (error: any) {
    ui.error(
      error?.response?.data?.message ||
        error?.message ||
        "No se pudo cargar el módulo de transferencias.",
    );
  } finally {
    loading.value = false;
  }
}

function handleServerOptionsUpdate(options: { page?: number; itemsPerPage?: number }) {
  const nextPage = Number(options?.page || serverPage.value || 1);
  const nextItemsPerPage = Number(options?.itemsPerPage || serverItemsPerPage.value || 15);
  const pageChanged = nextPage !== serverPage.value;
  const limitChanged = nextItemsPerPage !== serverItemsPerPage.value;
  if (!pageChanged && !limitChanged) return;

  serverPage.value = nextPage;
  serverItemsPerPage.value = nextItemsPerPage;
  void hydrateView();
}

async function openCreate() {
  resetForm();
  dialog.value = true;
  await Promise.all([
    ensureWarehousesLoaded(),
    ensureDestinationWarehousesLoaded(true),
    ensurePendingOrdersLoaded(),
    ensureProductsLoaded(),
    loadMatrixReceiptWarehouses(),
  ]);
}

async function openEdit(item: TransferRow) {
  if (!canEditWarehouseTransfer(item) || editLoadingId.value) return;
  editLoadingId.value = item.id;
  editHydrating.value = true;
  try {
    const { data } = await api.get(`/kpi_inventory/transferencias-bodega/${item.id}`);
    const transfer = (data?.data ?? data) as TransferRow;
    if (!canEditWarehouseTransfer(transfer)) {
      ui.error("La transferencia ya no se puede editar. Actualiza el listado.");
      await loadTransfers();
      return;
    }
    await Promise.all([
      ensureWarehousesLoaded(true), ensureDestinationWarehousesLoaded(true),
      ensureProductsLoaded(), ensureStockRowsLoaded(true),
      loadMatrixReceiptWarehouses(),
    ]);
    resetForm();
    editingTransfer.value = transfer;
    if (transfer.orden_compra_id) {
      const response = await api.get(`/kpi_inventory/ordenes-compra/${transfer.orden_compra_id}`);
      selectedOrder.value = (response.data?.data ?? response.data) as PurchaseOrderRow;
      if (!pendingOrders.value.some((order) => order.id === selectedOrder.value?.id)) {
        pendingOrders.value.push(selectedOrder.value);
      }
    }
    form.orden_compra_id = transfer.orden_compra_id || "";
    form.bodega_origen_id = transfer.bodega_origen_id || "";
    form.bodega_destino_id = transfer.bodega_destino_id || "";
    form.fecha_transferencia = String(transfer.fecha_transferencia || "").slice(0, 10);
    form.observacion = transfer.observacion || "";
    form.detalles = (transfer.detalles || []).map((detail) => {
      const condition = String(detail.condicion_material || "NUEVO") as StockCondition;
      const quantity = String(detail.cantidad || "0");
      return {
        ...createEmptyDetail(),
        orden_compra_det_id: detail.orden_compra_det_id || "",
        producto_id: detail.producto_id || "",
        codigo_producto: detail.codigo_producto || "",
        nombre_producto: detail.nombre_producto || "",
        condicion_material: condition,
        cantidad: quantity,
        cantidad_nuevo: condition === "NUEVO" ? quantity : "0",
        cantidad_usado: condition === "USADO" ? quantity : "0",
        cantidad_critico: condition === "CRITICO" ? quantity : "0",
        costo_unitario: String(detail.costo_unitario || "0"),
        observacion: detail.observacion || "",
      };
    });
    dialog.value = true;
    await nextTick();
  } catch (error: any) {
    ui.error(error?.response?.data?.message || "No se pudo abrir la transferencia para editar.");
  } finally {
    editHydrating.value = false;
    editLoadingId.value = "";
  }
}

async function openSriConfigDialog() {
  if (!canConfigureSri.value) return;
  sriConfigDialog.value = true;
  sriConfigLoading.value = true;
  resetSriSignatureUploadForm();
  clearSriSignatureMeta();
  try {
    await Promise.all([
      loadGlobalSriConfig(),
      canManageSriSignature.value
        ? loadGlobalSriSignature()
        : Promise.resolve(),
    ]);
  } catch (error: any) {
    ui.error(error?.response?.data?.message || error?.message || "No se pudo cargar la configuración SRI.");
  } finally {
    sriConfigLoading.value = false;
  }
}

async function loadGlobalSriSignature() {
  clearSriSignatureMeta();
  const { data } = await api.get("/kpi_inventory/guias-remision-sri/config/firma-global");
  const payload = data?.data ?? data;
  if (!payload) return;
  sriConfigMeta.certificate_filename = String(payload.certificate_filename || "");
  sriConfigMeta.cert_subject = String(payload.cert_subject || "");
  sriConfigMeta.cert_valid_to = String(payload.cert_valid_to || "");
}

async function loadGlobalSriConfig() {
  resetSriConfigForm();
  sriConfigHydrating.value = true;
  try {
    const { data } = await api.get("/kpi_inventory/guias-remision-sri/config");
    const payload = data?.data ?? data;
    if (!payload) return;
    sriConfigForm.ambiente_default = String(payload.ambiente_default || "PRUEBAS");
    sriConfigForm.ruc = String(payload.ruc || "");
    sriConfigForm.razon_social = String(payload.razon_social || "");
    sriConfigForm.nombre_comercial = String(payload.nombre_comercial || "");
    sriConfigForm.dir_matriz = String(payload.dir_matriz || "");
    sriConfigForm.dir_establecimiento = String(payload.dir_establecimiento || "");
    sriConfigForm.estab = String(payload.estab || "001");
    sriConfigForm.pto_emi = String(payload.pto_emi || "001");
    sriConfigForm.contribuyente_especial = normalizeSpecialTaxpayerResolution(
      payload.contribuyente_especial_codigo || payload.contribuyente_especial,
    );
    sriConfigMeta.special_taxpayer_reported = isSpecialTaxpayerReported(
      payload.es_contribuyente_especial ?? payload.contribuyente_especial,
    );
    sriConfigSpecialTaxpayerEnabled.value = Boolean(
      sriConfigMeta.special_taxpayer_reported || sriConfigForm.contribuyente_especial,
    );
    sriConfigForm.obligado_contabilidad = String(payload.obligado_contabilidad || "NO");
    sriConfigForm.dir_partida_default = String(payload.dir_partida_default || "");
    sriConfigForm.info_adicional_email = String(payload.info_adicional_email || "");
    sriConfigForm.info_adicional_telefono = String(payload.info_adicional_telefono || "");
    lastSriLookedUpRuc.value = normalizeRuc(payload.ruc);
    clearSriTaxpayerLookupFeedback();
  } catch (error: any) {
    if (error?.response?.status !== 404) {
      throw error;
    }
  } finally {
    sriConfigHydrating.value = false;
  }
}

async function saveSriConfig() {
  if (false) {
    ui.error("Debes seleccionar una sucursal para la configuración SRI.");
    return;
  }
  if (!sriConfigForm.ruc || !sriConfigForm.razon_social || !sriConfigForm.dir_matriz) {
    ui.error("Completa al menos RUC, razón social y dirección matriz.");
    return;
  }
  const normalizedSpecialTaxpayerResolution = sriConfigSpecialTaxpayerEnabled.value
    ? normalizeSpecialTaxpayerResolution(sriConfigForm.contribuyente_especial)
    : "";
  if (
    sriConfigSpecialTaxpayerEnabled.value &&
    normalizedSpecialTaxpayerResolution.length < 3
  ) {
    ui.error(
      "La resolución de contribuyente especial debe tener entre 3 y 5 dígitos.",
    );
    return;
  }
  sriConfigSaving.value = true;
  try {
    const { sucursal_id: _ignoredSucursalId, ...globalSriConfigForm } = sriConfigForm;
    await api.post("/kpi_inventory/guias-remision-sri/config", {
      ...globalSriConfigForm,
      contribuyente_especial: normalizedSpecialTaxpayerResolution,
      created_by: getUserName(),
      updated_by: getUserName(),
    });

    await loadGlobalSriConfig();
    ui.success("Configuración SRI guardada correctamente.");
  } catch (error: any) {
    ui.error(
      error?.response?.data?.message ||
        error?.message ||
        "No se pudo guardar la configuración SRI.",
    );
  } finally {
    sriConfigSaving.value = false;
  }
}

async function saveGlobalSriSignature() {
  if (!canManageSriSignature.value) {
    ui.error("Solo el Super Administrador puede actualizar la firma global SRI.");
    return;
  }
  if (!sriCertificateFile.value || !sriCertificatePassword.value) {
    ui.error("Debes seleccionar el archivo .p12 y su clave para actualizar la firma global.");
    return;
  }

  sriSignatureSaving.value = true;
  try {
    const formData = new FormData();
    formData.append("password", sriCertificatePassword.value);
    formData.append("updated_by", getUserName());
    formData.append("file", sriCertificateFile.value);
    await api.post(
      "/kpi_inventory/guias-remision-sri/config/firma-global/certificate",
      formData,
      {
        headers: { "Content-Type": "multipart/form-data" },
      },
    );

    await loadGlobalSriSignature();
    resetSriSignatureUploadForm();
    ui.success("Firma global SRI actualizada correctamente.");
  } catch (error: any) {
    ui.error(
      error?.response?.data?.message ||
        error?.message ||
        "No se pudo actualizar la firma global SRI.",
    );
  } finally {
    sriSignatureSaving.value = false;
  }
}

async function openGuideDialog(item: TransferRow) {
  if (!canGenerateGuide(item)) {
    ui.error("La guía requiere una transferencia vigente: pendiente de recepción, parcial o completada.");
    return;
  }
  guideDialog.value = true;
  guideSaving.value = false;
  guideAuthorizing.value = false;
  selectedTransfer.value = item;
  resetGuideForm();
  resetGuidePreview();
  void loadGuideRecipients("", true);
  void loadGuideTransporters("", true);
  try {
    const { data } = await api.get(`/kpi_inventory/guias-remision-sri/prepare/${item.id}`);
    const payload = (data?.data ?? data) as GuideContext;
    guideContext.value = payload || {};
    const draft = (payload?.draft ?? {}) as Record<string, unknown>;
    guideRecipientLookupHydrating.value = true;
    guideProviderLookupHydrating.value = true;
    guideForm.ambiente = normalizeGuideEnvironment(
      draft.ambiente ||
        (payload?.config as Record<string, unknown> | null)?.ambiente_default,
    );
    // Por defecto la fecha de la transferencia, no la de hoy: la guia acompana
    // a ese traslado. El servidor ya la propone; esto cubre un draft sin fecha.
    guideForm.fecha_emision = String(
      draft.fecha_emision ||
        formatDateForInput(
          payload?.transferencia?.fecha_transferencia ||
            item.fecha_transferencia ||
            undefined,
        ),
    );
    guideForm.fecha_ini_transporte = String(
      draft.fecha_ini_transporte || guideForm.fecha_emision,
    );
    guideForm.fecha_fin_transporte = String(
      draft.fecha_fin_transporte || guideForm.fecha_ini_transporte,
    );
    guideForm.dir_partida = String(draft.dir_partida || "");
    guideForm.proveedor_identificacion = String(payload?.proveedor?.identificacion || "");
    guideForm.proveedor_razon_social = String(payload?.proveedor?.razon_social || "");
    guideForm.proveedor_nombre_comercial = String(payload?.proveedor?.nombre_comercial || "");
    guideForm.proveedor_direccion = String(payload?.proveedor?.direccion || "");
    guideForm.razon_social_transportista = String(draft.razon_social_transportista || "");
    guideForm.tipo_identificacion_transportista = String(draft.tipo_identificacion_transportista || "04");
    guideForm.identificacion_transportista = String(draft.identificacion_transportista || "");
    guideForm.placa = String(draft.placa || "");
    guideForm.identificacion_destinatario = String(draft.identificacion_destinatario || "");
    guideRecipientSearch.value = guideForm.identificacion_destinatario;
    guideForm.razon_social_destinatario = String(draft.razon_social_destinatario || "");
    guideForm.dir_destinatario = String(draft.dir_destinatario || "");
    guideForm.motivo_traslado = String(draft.motivo_traslado || "");
    guideForm.cod_estab_destino = String(draft.cod_estab_destino || "");
    guideForm.ruta = String(draft.ruta || "");
    guideForm.info_adicional_email = String(draft.info_adicional_email || "");
    guideForm.info_adicional_telefono = String(draft.info_adicional_telefono || "");
    lastGuideRecipientLookedUpRuc.value = normalizeRuc(
      draft.identificacion_destinatario,
    );
    lastGuideProviderLookedUpRuc.value = normalizeRuc(
      payload?.proveedor?.identificacion,
    );
    clearGuideRecipientLookupFeedback();
    clearGuideProviderLookupFeedback();
    guideRecipientLookupHydrating.value = false;
    guideProviderLookupHydrating.value = false;
    applyGuideTransportInference();
    guideForm.forzar_regeneracion = Boolean(
      payload?.guia_existente &&
        !isGuideAuthorizedSummary(payload.guia_existente as Record<string, unknown>),
    );
    if (payload?.guia_existente) {
      await loadGuidePreviewByTransfer(item.id);
    }
  } catch (error: any) {
    closeGuideDialog();
    ui.error(
      error?.response?.data?.message ||
        error?.message ||
        "No se pudo preparar la guía de remisión.",
    );
  }
}

async function generateGuide() {
  if (!selectedTransfer.value?.id) {
    ui.error("No se encontró la transferencia seleccionada.");
    return;
  }
  if (isCurrentGuideAuthorized.value) {
    if (!isSuperAdministrator(auth.user)) {
      ui.error(
        "Solo el Super Administrador puede regenerar una guía autorizada.",
      );
      return;
    }
  }
  const isRegeneration = isGuideRegenerationFlow.value;
  guideForm.forzar_regeneracion = isRegeneration;
  applyGuideTransportInference();
  if (!guideForm.razon_social_transportista || !guideForm.placa) {
    ui.error("Completa al menos el nombre del transportista y la placa.");
    return;
  }
  if (!guideForm.identificacion_transportista) {
    ui.error(`Completa ${getIdentificationRequirementLabel(guideForm.tipo_identificacion_transportista)} para generar la guía.`);
    return;
  }
  if (
    !isTransportIdentificationValid(
      guideForm.tipo_identificacion_transportista,
      guideForm.identificacion_transportista,
    )
  ) {
    ui.error(`Verifica ${getIdentificationRequirementLabel(guideForm.tipo_identificacion_transportista)} según el tipo seleccionado.`);
    return;
  }
  const inferredTransportType = inferGuideIdentificationType(
    guideForm.identificacion_transportista,
  );
  if (
    inferredTransportType &&
    !isGuideIdentificationTypeCompatible(
      guideForm.tipo_identificacion_transportista,
      guideForm.identificacion_transportista,
    )
  ) {
    guideForm.tipo_identificacion_transportista = inferredTransportType;
  }
  if (
    !guideForm.identificacion_destinatario ||
    !guideForm.razon_social_destinatario ||
    !guideForm.dir_destinatario ||
    !guideForm.cod_estab_destino
  ) {
    ui.error("Completa los datos obligatorios del destinatario de la guía.");
    return;
  }
  if (
    !hasGuideSupplierFromOrder.value &&
    (!guideForm.proveedor_identificacion || !guideForm.proveedor_razon_social)
  ) {
    ui.error("Completa el RUC y la razón social del proveedor para generar la guía.");
    return;
  }
  guideSaving.value = true;
  try {
    const { data } = await api.post(`/kpi_inventory/guias-remision-sri/transfer/${selectedTransfer.value.id}/generate`, {
      ...guideForm,
      ambiente: guideEnvironment.value,
      proveedor_identificacion: guideForm.proveedor_identificacion,
      proveedor_razon_social: guideForm.proveedor_razon_social,
      proveedor_nombre_comercial: guideForm.proveedor_nombre_comercial,
      proveedor_direccion: guideForm.proveedor_direccion,
      emitir_y_enviar: false,
      created_by: getUserName(),
      updated_by: getUserName(),
    });
    const payload = (data?.data ?? data) as GuideResponse;
    generatedGuide.value = payload;
    setGuideAuthorizationPending(payload.id, false);
    guideForm.forzar_regeneracion = true;
    guideContext.value = {
      ...guideContext.value,
      guia_existente: {
        id: payload.id,
        estado_emision: payload.estado_emision,
        sri_estado: payload.sri_estado,
        clave_acceso: payload.clave_acceso,
        numero_guia: payload.numero_guia,
      },
    };
    await buildGuidePreview(payload);
    await Promise.all([
      loadGuideRecipients("", true),
      loadGuideTransporters("", true),
    ]);
    ui.success("Guía generada correctamente. Revisa la vista previa y luego autorízala en el SRI.");
    await loadTransfers();
  } catch (error: any) {
    ui.error(
      error?.response?.data?.message ||
        error?.message ||
        "No se pudo generar la guía de remisión.",
    );
  } finally {
    guideSaving.value = false;
  }
}

async function authorizeGuide() {
  if (guideAuthorizing.value) return;
  if (!generatedGuide.value?.id) {
    ui.error("Primero debes generar la guía antes de autorizarla.");
    return;
  }
  if (isGuideZeroStatusSummary(generatedGuide.value)) {
    ui.error(
      "La guía tiene estado SRI 0. Debes regenerarla antes de solicitar autorización nuevamente.",
    );
    return;
  }
  const guideId = generatedGuide.value.id;
  const consultOnly = isCurrentGuideAuthorizationPending.value;
  setGuideAuthorizationPending(guideId, true);
  ui.open(
    consultOnly ? "Consultando el estado de la clave…" : "Solicitando autorización al SRI…",
    "info",
    7000,
  );
  guideAuthorizing.value = true;
  try {
    const response = await api.post(
      `/kpi_inventory/guias-remision-sri/${guideId}/${consultOnly ? "consultar-autorizacion" : "autorizar"}`,
      {
        updated_by: getUserName(),
      },
    );
    const payload = (response.data?.data ?? response.data) as GuideResponse;
    generatedGuide.value = payload;
    await buildGuidePreview(payload);
    setGuideAuthorizationPending(
      payload.id,
      isGuidePendingSriSummary(payload) && !isGuideAuthorizedSummary(payload),
    );
    notifyGuideSriResult(
      String(response.data?.message || "Estado SRI actualizado."),
      payload,
    );
    await loadTransfers();
  } catch (error: any) {
    ui.error(
      error?.response?.data?.message ||
        error?.message ||
        "No se pudo autorizar la guía en el SRI.",
    );
    setGuideAuthorizationPending(guideId, consultOnly || !error?.response || error.response.status >= 500);
  } finally {
    guideAuthorizing.value = false;
  }
}

async function confirmManualSriAuthorization(value: boolean | null) {
  manualSriAuthorizationConfirmed.value = Boolean(value);
  if (!value) return;
  if (
    !canManuallyConfirmGuideAuthorization.value ||
    !generatedGuide.value?.id ||
    !isGuideZeroStatusSummary(generatedGuide.value)
  ) {
    manualSriAuthorizationConfirmed.value = false;
    return;
  }

  manualSriAuthorizationLoading.value = true;
  try {
    const response = await api.post(
      `/kpi_inventory/guias-remision-sri/${generatedGuide.value.id}/confirmar-autorizacion-manual`,
      {
        confirmed: true,
        updated_by: getUserName(),
      },
    );
    const payload = (response.data?.data ?? response.data) as GuideResponse;
    generatedGuide.value = payload;
    setGuideAuthorizationPending(payload.id, false);
    await buildGuidePreview(payload);
    await loadTransfers();
    ui.success(
      "Guía marcada como autorizada con validación administrativa registrada.",
    );
  } catch (error: any) {
    ui.error(
      error?.response?.data?.message ||
        error?.message ||
        "No se pudo confirmar administrativamente la autorización SRI.",
    );
  } finally {
    manualSriAuthorizationConfirmed.value = false;
    manualSriAuthorizationLoading.value = false;
  }
}

function applyTransferFilters() {
  serverPage.value = 1;
  void hydrateView();
}

function clearTransferFilters() {
  transferSearch.value = "";
  sourceWarehouseFilter.value = "";
  destinationWarehouseFilter.value = "";
  transferStatusFilter.value = "";
  transferDateFromFilter.value = "";
  transferDateToFilter.value = "";
  includeAnnulledTransfers.value = false;
  serverPage.value = 1;
  void hydrateView();
}

function openAnnulTransfer(item: TransferRow) {
  if (
    !canManageAdministrativeDocuments.value ||
    isAnnulledTransfer(item) ||
    (isGuideAuthorizedSummary(item) && !canForceAuthorizedGuideAnnulment.value)
  ) {
    return;
  }
  annullingTransfer.value = item;
  annulDialog.value = true;
}

async function confirmAnnulTransfer() {
  const transferId = String(annullingTransfer.value?.id || "").trim();
  if (!transferId || annullingTransferId.value) return;
  annullingTransferId.value = transferId;
  try {
    await api.patch(
      `/kpi_inventory/transferencias-bodega/${transferId}/anular`,
      undefined,
      {
        params: {
          forzar_guia_autorizada: isForcedAuthorizedGuideAnnulment.value || undefined,
        },
      },
    );
    ui.success("Transferencia anulada y stock revertido correctamente.");
    annulDialog.value = false;
    annullingTransfer.value = null;
    stockRowsLoaded.value = false;
    await hydrateView();
  } catch (error: any) {
    ui.error(
      error?.response?.data?.message ||
        error?.message ||
        "No se pudo anular la transferencia.",
    );
  } finally {
    annullingTransferId.value = "";
  }
}

function openReverseAnnulment(item: TransferRow) {
  if (!canReverseTransfer(item)) return;
  reversingTransfer.value = item;
  reverseAnnulmentDialog.value = true;
}

async function confirmReverseAnnulment() {
  const transferId = String(reversingTransfer.value?.id || "").trim();
  if (!transferId || reversingTransferId.value) return;
  reversingTransferId.value = transferId;
  try {
    await api.patch(
      `/kpi_inventory/transferencias-bodega/${transferId}/reversar-anulacion`,
    );
    ui.success("Anulación reversada: la transferencia volvió a aplicarse.");
    reverseAnnulmentDialog.value = false;
    reversingTransfer.value = null;
    stockRowsLoaded.value = false;
    await hydrateView();
  } catch (error: any) {
    ui.error(
      error?.response?.data?.message ||
        error?.message ||
        "No se pudo reversar la anulación de la transferencia.",
    );
  } finally {
    reversingTransferId.value = "";
  }
}

/**
 * Arma la previsualizacion de la transferencia con o sin importes.
 *
 * El documento se usa para dos cosas distintas: como respaldo interno, donde
 * el costo importa, y como guia que acompana la mercaderia, donde no tiene por
 * que ir. Se separa la generacion del disparador para poder rehacerla cuando
 * se cambia la casilla sin volver a pedir la transferencia al servidor.
 */
async function renderTransferPdfPreview() {
  const item = transferPdfSource.value;
  if (!item) return;
  await transferPdfPreview.open({
    title: `Transferencia ${item.codigo || ""}`.trim(),
    subtitle: [item.bodega_origen_label, item.bodega_destino_label]
      .filter(Boolean)
      .join(" → "),
    fileName: warehouseTransferPdfFileName(item as any),
    build: async () => {
      if (!transferPdfDetail.value) {
        const { data } = await api.get(
          `/kpi_inventory/transferencias-bodega/${String(item.id || "")}`,
          { meta: { skipGlobalLoading: true } } as any,
        );
        transferPdfDetail.value = (data?.data ?? data) as TransferRow;
      }
      // El permiso manda sobre la casilla: quien no ve importes nunca los
      // imprime, marque lo que marque.
      return buildWarehouseTransferPdfBlob(
        transferPdfDetail.value as any,
        getUserName(),
        canViewCosts.value && transferPdfWithPrices.value,
      );
    },
  });
}

async function downloadTransferPdf(item: TransferRow) {
  const transferId = String(item?.id || "").trim();
  if (!transferId || transferPdfDownloadingId.value) return;

  transferPdfDownloadingId.value = transferId;
  transferPdfSource.value = item;
  transferPdfDetail.value = null;
  // Cada documento abre con precios, que es el caso corriente.
  transferPdfWithPrices.value = true;
  try {
    await renderTransferPdfPreview();
  } finally {
    transferPdfDownloadingId.value = "";
  }
}

async function openLinkedPurchaseOrder(item: TransferRow) {
  const orderId = String(item.orden_compra_id || "").trim();
  if (!orderId || linkedOrderLoading.value) return;

  linkedOrder.value = null;
  linkedOrderError.value = "";
  linkedOrderDialog.value = true;
  linkedOrderLoading.value = true;
  linkedOrderLoadingId.value = orderId;
  try {
    const { data } = await api.get(`/kpi_inventory/ordenes-compra/${orderId}`);
    linkedOrder.value = (data?.data ?? data) as PurchaseOrderRow;
  } catch (error: any) {
    linkedOrderError.value =
      error?.response?.data?.message ||
      error?.message ||
      "No se pudo cargar la orden de compra vinculada.";
  } finally {
    linkedOrderLoading.value = false;
    linkedOrderLoadingId.value = "";
  }
}

async function downloadLinkedPurchaseOrderPdf() {
  if (!linkedOrder.value || linkedOrderPdfDownloading.value) return;
  if (!canDownloadPurchaseOrderPdf.value) {
    ui.error("No tienes permisos para descargar este reporte.");
    return;
  }

  linkedOrderPdfDownloading.value = true;
  try {
    await transferPdfPreview.open({
      title: `Orden de compra ${linkedOrder.value?.codigo || ""}`.trim(),
      subtitle: linkedOrder.value?.proveedor_nombre || "",
      fileName: purchaseOrderPdfFileName(linkedOrder.value as any),
      build: () => buildPurchaseOrderPdfBlob(linkedOrder.value as any, getUserName()),
    });
  } catch (error: any) {
    ui.error(
      error?.message || "No se pudo generar el PDF de la orden de compra.",
    );
  } finally {
    linkedOrderPdfDownloading.value = false;
  }
}

function downloadTransferPdfFromPreview() {
  transferPdfPreview.download();
  ui.success("PDF de la transferencia descargado correctamente.");
}

const movementDocumentDetails = computed(() => {
  const details = movementDocument.document?.detalles;
  return Array.isArray(details) ? details : [];
});

const movementDocumentTitle = computed(() =>
  movementDocument.kind === "INGRESO"
    ? "Ingreso de bodega (IB)"
    : "Egreso de bodega (EB)",
);

async function openMovementDocument(
  item: TransferRow,
  kind: "INGRESO" | "SALIDA",
) {
  const documentId = String(
    (kind === "INGRESO" ? getIncomeMovementId(item) : item.movimiento_salida_id) ||
      "",
  ).trim();
  if (!documentId) return;
  const requestId = ++movementDocumentRequestId;
  movementDocument.open = true;
  movementDocument.loading = true;
  movementDocument.error = "";
  movementDocument.kind = kind;
  movementDocument.transferCode = String(item?.codigo || "");
  movementDocument.documentNumber = String(
    (kind === "INGRESO" ? item?.ingreso_bodega_codigo : item?.egreso_bodega_codigo) ||
      "",
  );
  movementDocument.document = null;
  try {
    const { data } = await api.get(
      `/kpi_inventory/kardex/documentos/${documentId}`,
      {
        params: { include_annulled: isAnnulledTransfer(item) ? true : undefined },
      },
    );
    if (requestId !== movementDocumentRequestId) return;
    movementDocument.document = data?.data ?? data ?? null;
    if (!movementDocument.document) {
      throw new Error("El documento no devolvió información.");
    }
  } catch (error: any) {
    if (requestId !== movementDocumentRequestId) return;
    movementDocument.error =
      error?.response?.data?.message ||
      error?.message ||
      "No se pudo consultar el documento de bodega.";
  } finally {
    if (requestId === movementDocumentRequestId) movementDocument.loading = false;
  }
}

function closeMovementDocument() {
  movementDocumentRequestId += 1;
  movementDocument.open = false;
  movementDocument.loading = false;
  movementDocument.error = "";
  movementDocument.document = null;
}

async function consultGuide(item: TransferRow) {
  if (!item.guia_remision_id) return;
  consultingGuideId.value = item.guia_remision_id;
  try {
    const response = await api.post(`/kpi_inventory/guias-remision-sri/${item.guia_remision_id}/consultar-autorizacion`, {
      updated_by: getUserName(),
    });
    const payload = (response.data?.data ?? response.data) as GuideResponse;
    notifyGuideSriResult(
      String(response.data?.message || "Consulta de autorización ejecutada."),
      payload,
    );
    await hydrateView();
  } catch (error: any) {
    ui.error(error?.response?.data?.message || error?.message || "No se pudo consultar el estado en SRI.");
  } finally {
    consultingGuideId.value = "";
  }
}

async function downloadGuideXml(
  item: TransferRow,
  kind: "unsigned" | "signed" | "authorized",
) {
  if (!item.guia_remision_id) return;
  try {
    const response = await api.get(`/kpi_inventory/guias-remision-sri/${item.guia_remision_id}/xml`, {
      params: { kind },
      responseType: "blob",
    });
    const blob = new Blob([response.data], { type: "application/xml" });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${item.guia_remision_numero || item.codigo || 'guia'}-${kind}.xml`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
  } catch (error: any) {
    ui.error(error?.response?.data?.message || error?.message || "No se pudo descargar el XML.");
  }
}

async function downloadCurrentGuideXml(kind: "unsigned" | "signed" | "authorized") {
  if (!generatedGuide.value?.id) return;
  await downloadGuideXml(
    {
      id: String(selectedTransfer.value?.id || ""),
      codigo:
        String(
          selectedTransfer.value?.codigo ||
            generatedGuide.value.numero_guia ||
            generatedGuide.value.clave_acceso ||
            "guia",
        ),
      guia_remision_id: generatedGuide.value.id,
      guia_remision_numero:
        generatedGuide.value.numero_guia ||
        selectedTransfer.value?.guia_remision_numero ||
        null,
    },
    kind,
  );
}

async function downloadCurrentGuideRidePdf() {
  if (!generatedGuide.value?.id) return;
  try {
    const blob = await buildGuidePreviewBlob(generatedGuide.value);
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${
      generatedGuide.value.numero_guia ||
      generatedGuide.value.clave_acceso ||
      selectedTransfer.value?.codigo ||
      "guia"
    }-ride.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
  } catch (error: any) {
    ui.error(
      error?.message || "No se pudo descargar el RIDE en PDF.",
    );
  }
}

async function loadSelectedOrder(orderId: string) {
  const normalizedId = String(orderId || "").trim();
  if (!normalizedId) {
    selectedOrder.value = null;
    form.bodega_origen_id = "";
    form.detalles = [createEmptyDetail()];
    if (dialog.value) {
      void ensureProductsLoaded();
      void ensureStockRowsLoaded();
    }
    return;
  }

  orderLoading.value = true;
  try {
    await ensurePendingOrdersLoaded();
    const fallback =
      pendingOrders.value.find((item) => String(item.id) === normalizedId) || null;
    if (fallback) {
      selectedOrder.value = fallback;
      form.bodega_origen_id = String(fallback.bodega_destino_id || "");
      form.detalles = mapOrderDetails(fallback.detalles);
    }

    const { data } = await api.get(`/kpi_inventory/ordenes-compra/${normalizedId}`);
    const order = (data?.data ?? data) as PurchaseOrderRow;
    selectedOrder.value = order;
    form.bodega_origen_id = String(order?.bodega_destino_id || "");
    form.detalles = mapOrderDetails(order?.detalles);
    // La bodega de compras puede venir con el remanente de una tanda anterior
    // de esta misma orden, y eso es lo que se va a mover esta vez.
    void ensureStockRowsLoaded();
  } catch (error: any) {
    selectedOrder.value = null;
    form.bodega_origen_id = "";
    form.detalles = [createEmptyDetail()];
    ui.error(
      error?.response?.data?.message ||
        error?.message ||
        "No se pudo cargar la orden de compra seleccionada.",
    );
  } finally {
    orderLoading.value = false;
  }
}

function validateForm() {
  if (!effectiveSourceWarehouseId.value) {
    ui.error("Debes seleccionar la bodega origen.");
    return false;
  }
  if (!form.bodega_destino_id) {
    ui.error("Debes seleccionar la bodega destino.");
    return false;
  }
  if (effectiveSourceWarehouseId.value === form.bodega_destino_id && !matrixReceiptSelected.value) {
    ui.error("El ingreso en la misma bodega requiere una OC de Matriz y acceso a esa sucursal.");
    return false;
  }
  if (!form.detalles.length) {
    ui.error("Debes agregar al menos un material para transferir.");
    return false;
  }
  // Con una orden precargada, una linea en cero significa "ese material no
  // llego": se deja fuera de la transferencia en vez de bloquear el guardado.
  // Lo mismo una fila recien agregada a la que todavia no se le eligio nada.
  const detallesATransferir = selectedOrder.value
    ? form.detalles.filter(
        (detail) =>
          String(detail.orden_compra_det_id || "").trim() &&
          getDetailRequestedTotal(detail) > 0,
      )
    : form.detalles;

  if (selectedOrder.value && !detallesATransferir.length) {
    ui.error(
      "Indica la cantidad a enviar de al menos un material de la orden para registrar la transferencia.",
    );
    return false;
  }

  for (const detail of detallesATransferir) {
    syncTransferDetailCondition(detail);
    if (!detail.producto_id) {
      ui.error("Todos los materiales de la transferencia deben estar seleccionados.");
      return false;
    }

    const newQuantity = getDetailNewQuantity(detail);
    const usedQuantity = getDetailUsedQuantity(detail);
    const criticalQuantity = getDetailCriticalQuantity(detail);
    if (newQuantity < 0 || usedQuantity < 0 || criticalQuantity < 0) {
      ui.error("Las cantidades de stock nuevo, usado o crítico no pueden ser negativas.");
      return false;
    }
    if (!(getDetailRequestedTotal(detail) > 0)) {
      ui.error("Debes indicar una cantidad de stock nuevo o usado mayor a cero para cada material.");
      return false;
    }
    if (detailExceedsStock(detail)) {
      const materialLabel =
        detail.codigo_producto || detail.nombre_producto || "el material seleccionado";
      const stock = getTransferStockRow(detail);
      ui.error(
        `${materialLabel}: solicitado Nuevo ${formatNumber(getRequestedQuantityByCondition(detail, "NUEVO"))} / Usado ${formatNumber(getRequestedQuantityByCondition(detail, "USADO"))}, disponible Nuevo ${formatNumber(getConditionStock(stock, "NUEVO"))} / Usado ${formatNumber(getConditionStock(stock, "USADO"))}, total transferible ${formatNumber(getTotalTransferableStock(detail))}.`,
      );
      return false;
    }
  }
  return true;
}

async function saveTransfer() {
  if (saving.value || orderLoading.value) return;
  if (!validateForm()) return;
  if (editingTransfer.value ? !canEditWarehouseTransfer(editingTransfer.value) : !canCreate.value) {
    ui.error("No tienes permisos para registrar transferencias.");
    return;
  }
  saving.value = true;
  const matrixReceipt = matrixReceiptSelected.value;
  try {
    const transferDetails = selectedOrder.value
      ? // Se envian solo las lineas con material elegido y cantidad: desde que
        // las cantidades se pueden ajustar, una fila puede quedar en cero
        // porque ese material no llego, y una recien agregada sin elegir.
        form.detalles
          .filter(
            (detail) =>
              String(detail.orden_compra_det_id || "").trim() &&
              toNumber(detail.cantidad) > 0,
          )
          .map((detail) => ({
            orden_compra_det_id: detail.orden_compra_det_id || undefined,
            producto_id: detail.producto_id,
            condicion_material: "NUEVO" as StockCondition,
            cantidad: toNumber(detail.cantidad),
            observacion: detail.observacion || undefined,
          }))
      : form.detalles.flatMap((detail) => {
          const rows: Array<Record<string, unknown>> = [];
          const newQuantity = getDetailNewQuantity(detail);
          const usedQuantity = getDetailUsedQuantity(detail);
          const criticalQuantity = getDetailCriticalQuantity(detail);
          if (newQuantity > 0) {
            rows.push({
              producto_id: detail.producto_id,
              condicion_material: "NUEVO",
              cantidad: newQuantity,
              observacion: detail.observacion || undefined,
            });
          }
          if (usedQuantity > 0) {
            rows.push({
              producto_id: detail.producto_id,
              condicion_material: "USADO",
              cantidad: usedQuantity,
              observacion: detail.observacion || undefined,
            });
          }
          if (criticalQuantity > 0) {
            rows.push({
              producto_id: detail.producto_id,
              condicion_material: "CRITICO",
              cantidad: criticalQuantity,
              observacion: detail.observacion || undefined,
            });
          }
          return rows;
        });

    const payload = {
      orden_compra_id: form.orden_compra_id || undefined,
      bodega_origen_id: effectiveSourceWarehouseId.value,
      bodega_destino_id: form.bodega_destino_id,
      fecha_transferencia: form.fecha_transferencia || undefined,
      observacion: form.observacion || undefined,
      created_by: getUserName(),
      updated_by: getUserName(),
      detalles: transferDetails,
    };
    if (editingTransfer.value) {
      await api.patch(`/kpi_inventory/transferencias-bodega/${editingTransfer.value.id}`, {
        ...payload, expected_version: editingTransfer.value.version_edicion,
      });
    } else {
      await api.post("/kpi_inventory/transferencias-bodega", payload);
    }
    if (matrixReceipt) {
      ui.success("Ingreso en Matriz registrado. Se actualizó el saldo de la orden de compra.");
    } else if (editingTransfer.value) {
      ui.success("Transferencia actualizada. Se recalcularon las cantidades reservadas.");
    } else {
      ui.success("Transferencia registrada y reservada. La bodega destino debe aprobar la recepción para mover el inventario.");
    }
    stockRowsLoaded.value = false;
    dialog.value = false;
    await hydrateView();
  } catch (error: any) {
    ui.error(
      error?.response?.data?.message ||
        error?.message ||
        "No se pudo guardar la transferencia.",
    );
  } finally {
    saving.value = false;
  }
}

watch(
  () => form.orden_compra_id,
  (orderId) => {
    if (editHydrating.value || editingTransfer.value) return;
    void loadSelectedOrder(String(orderId || ""));
  },
);

watch(
  () => effectiveSourceWarehouseId.value,
  () => {
    if (editHydrating.value) return;
    if (dialog.value && effectiveSourceWarehouseId.value) {
      void ensureStockRowsLoaded();
    }
    const otherDestinations = destinationWarehouseOptions.value.filter(
      (item) => item.value !== effectiveSourceWarehouseId.value,
    );
    if (!otherDestinations.some((item) => item.value === form.bodega_destino_id)) {
      form.bodega_destino_id = otherDestinations[0]?.value || "";
    }
  },
);

watch(
  () => sriConfigForm.ruc,
  (value) => {
    if (!sriConfigDialog.value) return;
    const normalizedRuc = normalizeRuc(value);
    if (normalizedRuc !== value) {
      sriConfigForm.ruc = normalizedRuc;
      return;
    }
    scheduleSriTaxpayerLookup(false);
  },
);

watch(
  () => sriConfigSpecialTaxpayerEnabled.value,
  (enabled) => {
    if (!enabled) {
      sriConfigForm.contribuyente_especial = "";
    }
  },
);

watch(
  () => sriConfigForm.contribuyente_especial,
  (value) => {
    const normalized = normalizeSpecialTaxpayerResolution(value);
    if (normalized !== value) {
      sriConfigForm.contribuyente_especial = normalized;
    }
  },
);

watch(
  () => guideForm.tipo_identificacion_transportista,
  (value, previous) => {
    if (!guideDialog.value) return;
    const current = String(guideForm.identificacion_transportista || "").trim();
    if (
      previous === "07" &&
      value !== "07" &&
      current === CONSUMER_FINAL_IDENTIFICATION
    ) {
      guideForm.identificacion_transportista = "";
      return;
    }
    const normalized = normalizeIdentificationByType(
      value,
      guideForm.identificacion_transportista,
    );
    if (normalized !== guideForm.identificacion_transportista) {
      guideForm.identificacion_transportista = normalized;
      return;
    }
    if (value === "07" && !current) {
      guideForm.identificacion_transportista = CONSUMER_FINAL_IDENTIFICATION;
    }
  },
);

watch(
  () => guideForm.identificacion_transportista,
  (value) => {
    if (!guideDialog.value) return;
    const normalized = normalizeIdentificationByType(
      guideForm.tipo_identificacion_transportista,
      value,
    );
    if (normalized !== value) {
      guideForm.identificacion_transportista = normalized;
    }
  },
);

watch(
  () => guideForm.identificacion_destinatario,
  (value) => {
    if (!guideDialog.value) return;
    if (guideRecipientCatalogHydrating.value) return;
    const normalizedRuc = normalizeRuc(value);
    if (normalizedRuc !== value) {
      guideForm.identificacion_destinatario = normalizedRuc;
      return;
    }
    scheduleGuideRecipientLookup(false);
  },
);

watch(
  () => guideForm.proveedor_identificacion,
  (value) => {
    if (!guideDialog.value || hasGuideSupplierFromOrder.value) return;
    const normalizedRuc = normalizeRuc(value);
    if (normalizedRuc !== value) {
      guideForm.proveedor_identificacion = normalizedRuc;
      return;
    }
    scheduleGuideProviderLookup(false);
  },
);

watch(
  () => [
    guideForm.proveedor_identificacion,
    guideForm.proveedor_razon_social,
    guideForm.proveedor_nombre_comercial,
    guideForm.proveedor_direccion,
  ],
  () => {
    if (!guideDialog.value || hasGuideSupplierFromOrder.value) return;
    syncManualGuideProviderContext();
  },
  { deep: true },
);

watch(
  () => [
    guideForm.razon_social_transportista,
    guideForm.razon_social_destinatario,
    guideForm.identificacion_destinatario,
    guideForm.proveedor_razon_social,
    guideForm.proveedor_identificacion,
  ],
  () => {
    if (!guideDialog.value) return;
    applyGuideTransportInference();
  },
  { deep: true },
);

watch(
  () => guideDialog.value,
  (open, previous) => {
    if (open || !previous) return;
    resetGuideForm();
    resetGuidePreview();
    guideContext.value = {};
    selectedTransfer.value = null;
  },
);

onMounted(async () => {
  if (!canRead.value) return;
  connectGuideStatusSocket();
  await hydrateView();
});

onBeforeUnmount(() => {
  clearSriTaxpayerLookupTimer();
  clearGuideRecipientLookupTimer();
  clearGuideRecipientSearchTimer();
  clearGuideTransporterSearchTimer();
  clearGuideProviderLookupTimer();
  disconnectGuideStatusSocket();
  revokeGuidePreviewUrl();
});
</script>

<style scoped>
/* El codigo identifica la transferencia durante el desplazamiento horizontal. */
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

.purchase-order-link {
  min-width: 0;
  padding-inline: 4px;
  text-decoration: underline;
  text-underline-offset: 3px;
}

.purchase-order-summary {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(190px, 100%), 1fr));
  gap: 12px;
}

.purchase-order-summary article {
  min-width: 0;
  padding: 12px 14px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  border-radius: 14px;
}

.purchase-order-summary span,
.purchase-order-summary small {
  display: block;
  color: rgb(var(--v-theme-on-surface-variant, 100 116 139));
}

.purchase-order-summary span {
  margin-bottom: 3px;
  font-size: 0.76rem;
}

.purchase-order-summary strong {
  display: block;
  overflow-wrap: anywhere;
}

.purchase-order-summary__wide {
  grid-column: 1 / -1;
}

.purchase-order-details-table {
  min-width: 760px;
}

.purchase-order-totals {
  display: flex;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 8px 18px;
  font-size: 0.9rem;
}

/* Los codigos IB y EB dejan de ser una etiqueta: abren el documento que movio
   el stock, y por eso se comportan (y se ven) como un enlace. */
.movement-link {
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 2px;
}

.movement-summary {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(180px, 100%), 1fr));
  gap: 12px;
}

.movement-summary article {
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  border-radius: 14px;
  padding: 10px 14px;
  min-width: 0;
}

.movement-summary span {
  display: block;
  font-size: 0.76rem;
  color: rgb(var(--v-theme-on-surface-variant, 100 116 139));
}

.movement-summary strong {
  display: block;
  font-size: 0.92rem;
  overflow-wrap: anywhere;
}

.guide-form-fieldset {
  border: 0;
  margin: 0;
  padding: 0;
  min-width: 0;
}

.transfer-details-table {
  overflow-x: auto;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  border-radius: 18px;
}

.details-table {
  width: 100%;
  min-width: 980px;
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

.compact-table {
  min-width: 600px;
}

.quantity-cell {
  min-width: 180px;
}

.available-stock-field {
  min-width: 260px;
}

.guide-status-summary {
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  border-radius: 18px;
  padding: 14px 16px;
  background: rgba(var(--v-theme-surface), 0.72);
}

.guide-preview-loading {
  border: 1px solid rgba(var(--v-theme-on-surface), 0.1);
  border-radius: 18px;
  padding: 18px;
  background: rgba(var(--v-theme-surface), 0.75);
}

.guide-preview-card {
  overflow: hidden;
  border-color: rgba(var(--v-theme-primary), 0.2);
}

.guide-preview-frame-wrapper {
  padding: 16px;
}

.guide-preview-frame {
  width: 100%;
  min-height: 720px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.1);
  border-radius: 16px;
  background: white;
}
</style>
