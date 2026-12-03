<template>
  <div :ref="setMotionRoot" class="detailed-report">
    <v-alert v-if="!canAccess" type="warning" variant="tonal" rounded="xl">
      Este reporte está disponible para Gerencia General y Super Administración.
    </v-alert>

    <template v-else>
      <section
        class="report-heading js-hero-reveal"
        aria-labelledby="detailed-report-title"
      >
        <div>
          <div class="report-heading__eyebrow">Vista gerencial</div>
          <h1 id="detailed-report-title">Dashboard Gerencia</h1>
          <p>
            Órdenes, aceite, inventario y reportes del sistema en un solo
            tablero.
          </p>
        </div>
        <div class="report-heading__actions" aria-label="Rango del reporte">
          <div class="report-heading__dates">
            <v-text-field
              v-model="startDate"
              type="date"
              label="Fecha de inicio"
              variant="outlined"
              density="comfortable"
              hide-details
            />
            <v-text-field
              v-model="endDate"
              type="date"
              label="Fecha de fin"
              variant="outlined"
              density="comfortable"
              hide-details
            />
            <v-btn
              color="primary"
              size="large"
              prepend-icon="mdi-filter-check-outline"
              :loading="loading || systemLoading"
              :disabled="invalidDateRange"
              @click="refreshRange"
              >Mostrar</v-btn
            >
          </div>

          <!-- Rangos de uso diario. Escribir dos fechas para preguntar "como
               vamos este mes" es mas trabajo del que la pregunta merece. -->
          <div class="range-presets" role="group" aria-label="Rangos rapidos">
            <v-btn
              v-for="preset in rangePresets"
              :key="preset.key"
              class="range-presets__btn"
              :variant="preset.active ? 'flat' : 'tonal'"
              :color="preset.active ? 'primary' : undefined"
              :aria-pressed="preset.active"
              size="large"
              @click="applyRangePreset(preset)"
              >{{ preset.label }}</v-btn
            >
          </div>
          <div class="d-flex flex-wrap ga-3 mt-3">
            <v-select v-model="controlScope" :items="[{ title: 'Todos los tipos de OT', value: 'all' }, { title: 'Solo OT de cebado', value: 'cebado' }]" label="Control de cebado y aceite · Tipo de OT" variant="outlined" density="comfortable" hide-details style="min-width:240px" />
            <v-autocomplete v-model="controlEquipmentId" :items="controlEquipmentOptions" label="Control de cebado y aceite · Equipo" clearable variant="outlined" density="comfortable" hide-details style="min-width:240px" />
          </div>
        </div>
      </section>

      <v-alert
        v-if="invalidDateRange"
        type="warning"
        variant="tonal"
        rounded="xl"
        >La fecha de inicio no puede ser posterior a la fecha de fin.</v-alert
      >
      <v-alert
        v-else-if="error"
        type="warning"
        variant="tonal"
        rounded="xl"
        :text="error"
      />

      <!-- Resumen visual: todo el tablero cabe aqui sin bajar la pagina. Cada
           tarjeta resume una seccion y su boton lleva al detalle. -->
      <section
        v-if="!invalidDateRange"
        class="simple-section summary-deck"
        aria-label="Resumen visual del período"
      >
        <KpiCardRail
          title="Resumen del período"
          :subtitle="`${rangeLabel} · Abra un consolidado o recorra las tarjetas de izquierda a derecha.`"
          aria-label="Resumen del período"
          :show-pagination="false"
        >
          <KpiInsightCard
            title="Órdenes de trabajo"
            subtitle="Reparto por estado"
            icon="mdi-clipboard-list-outline"
            :accent="orderStatusColors.planned"
            :value="formatCount(totalOrders)"
            value-caption="órdenes"
            :helper="rangeLabel"
            variant="donut"
            :points="orderStatusPoints"
            :loading="loading"
            empty-text="No hay órdenes de trabajo en este rango."
            action-label="Abrir detalle"
            preview-label="Vista PDF"
            @action="openSectionWorkspace('orders')"
            @preview="previewSummaryPdf('orders')"
          />

          <KpiInsightCard
            title="Control de cebado y aceite"
            subtitle="Equipos con mayor consumo"
            icon="mdi-oil"
            :accent="seriesColor(1, isDark)"
            :value="formatNumber(oilTotals.total_cantidad)"
            value-caption="galones"
            :helper="
              topOilEquipment
                ? `Encabeza ${equipmentLabel(topOilEquipment)}`
                : 'Sin consumo registrado en el rango.'
            "
            variant="bars"
            :points="topOilEquipmentPoints"
            :loading="loading"
            empty-text="No hay consumo de aceite en este rango."
            action-label="Abrir detalle"
            preview-label="Vista PDF"
            @action="openSectionWorkspace('oil')"
            @preview="previewSummaryPdf('oil')"
          />

          <KpiInsightCard
            title="Proyección de cambios de aceite"
            subtitle="Galones estimados por central"
            icon="mdi-calendar-clock"
            :accent="seriesColor(1, isDark)"
            :value="oilForecastValue"
            value-caption="galones con respaldo"
            :helper="oilForecastSummaryLabel"
            :points="oilForecastPoints"
            :loading="oilForecastLoading"
            :empty-text="oilForecastFailed ? 'No se pudo cargar la proyección.' : 'Sin galones estimados para graficar.'"
            action-label="Abrir proyección de aceite"
            interactive
            @action="openOilForecast()"
            @point="openOilForecast($event.key)"
          />

          <KpiInsightCard
            title="Inventario del período"
            subtitle="Entradas y salidas del Kardex"
            icon="mdi-package-variant-closed"
            :accent="chartStatus(isDark).good"
            :value="formatCount(inventoryTotals.movimientos)"
            value-caption="movimientos"
            :helper="inventorySummaryHelper"
            variant="line"
            :points="inventoryFlowPoints"
            :loading="loading || inventoryLoading"
            empty-text="No hay movimientos de inventario en este rango."
            action-label="Abrir detalle"
            preview-label="Vista PDF"
            @action="openSectionWorkspace('inventory')"
            @preview="previewSummaryPdf('inventory')"
          />

          <KpiInsightCard
            title="Alta rotación por bodega"
            subtitle="Bodegas con más referencias de alta rotación"
            icon="mdi-package-variant"
            :accent="chartStatus(isDark).good"
            :value="rotationSummary ? formatCount(rotationHighCount) : '—'"
            value-caption="referencias"
            :points="rotationWarehousePoints"
            :loading="rotationLoading"
            :empty-text="rotationError ? 'No se pudo cargar la rotación.' : 'Sin referencias de alta rotación.'"
            action-label="Abrir rotación por bodega"
            interactive
            @action="openRotation()"
            @point="openRotation($event.key)"
          />

          <KpiInsightCard
            title="Reportes del sistema"
            subtitle="Filas disponibles por reporte"
            icon="mdi-file-chart-outline"
            :accent="seriesColor(4, isDark)"
            :value="formatCount(systemTotalRows)"
            value-caption="filas"
            helper="Horas, responsables, materiales e inventario."
            variant="bars"
            :points="systemVolumePoints"
            :loading="systemLoading"
            empty-text="No hay datos para estos reportes con los filtros actuales."
            action-label="Abrir detalle"
            preview-label="Vista PDF"
            @action="openSectionWorkspace('system')"
            @preview="previewSummaryPdf('system')"
          />

          <KpiInsightCard
            v-if="canViewCosts"
            title="Costo de mantenimiento"
            subtitle="Generación, otros equipos y total"
            icon="mdi-cash-multiple"
            :accent="seriesColor(3, isDark)"
            :value="formatCurrency(maintenanceCostTotal)"
            :helper="maintenanceCostRangeLabel"
            variant="donut"
            :points="maintenanceCostPoints"
            :loading="maintenanceCostLoading"
            empty-text="No hay costos de mantenimiento con los filtros actuales."
            action-label="Abrir detalle"
            preview-label="Vista PDF"
            @action="openSectionWorkspace('maintenance-cost')"
            @preview="previewSummaryPdf('maintenance-cost')"
          />
        </KpiCardRail>
      </section>

      <v-dialog
        v-model="sectionWorkspaceOpen"
        class="section-workspace-overlay"
        max-width="1840"
        width="calc(100% - 24px)"
        scrollable
      >
        <v-card class="section-workspace" rounded="xl">
          <header class="section-workspace__header">
            <v-btn
              icon="mdi-arrow-left"
              variant="tonal"
              color="primary"
              aria-label="Regresar al resumen gerencial"
              @click="closeSectionWorkspace"
            />
            <div class="section-workspace__heading">
              <span>Detalle del período · {{ workspaceRangeLabel }}</span>
              <h2>{{ activeSectionWorkspace.title }}</h2>
            </div>
            <v-spacer />
            <v-btn
              icon="mdi-close"
              variant="text"
              aria-label="Cerrar detalle"
              @click="closeSectionWorkspace"
            />
          </header>
          <v-divider />
          <v-card-text class="section-workspace__body">
      <InventoryRotationDetail
        v-if="sectionWorkspace === 'rotation'"
        :range="rotationRange"
        :initial-warehouse="rotationWarehouseId"
        :show-costs="canViewCosts"
      />
      <OilChangeForecastDetail
        v-if="sectionWorkspace === 'oil-forecast'"
        :today="today"
        :range="oilForecastRange"
        :snapshot="oilForecast"
        :loading="oilForecastLoading"
        :failed="oilForecastFailed"
        :show-costs="canViewCosts"
        :initial-central="oilForecastCentral"
        @apply-range="oilForecastRange = $event"
      />
      <section v-if="sectionWorkspace === 'orders'" class="simple-section simple-section--workspace" aria-labelledby="orders-title">
        <div class="section-title-row">
          <div>
            <h2 id="orders-title">Órdenes de trabajo</h2>
            <p>
              {{ rangeLabel }} · Cada tarjeta muestra cómo evolucionó el estado
              dentro del rango.
            </p>
          </div>
        </div>
        <KpiCardRail
          aria-label="Estados de órdenes de trabajo"
          :show-pagination="false"
        >
          <KpiInsightCard
            v-for="status in statusRailCards"
            :key="status.key"
            :title="status.label"
            :subtitle="status.helper"
            :icon="status.icon"
            :accent="status.accent"
            :value="formatCount(status.count)"
            value-caption="órdenes"
            helper="Evolución dentro del rango."
            variant="line"
            :points="status.points"
            :loading="loading"
            empty-text="Sin órdenes en este estado dentro del rango."
            action-label="Ver órdenes"
            @action="openOrdersModal(status.key)"
          />
        </KpiCardRail>
      </section>

      <section v-if="sectionWorkspace === 'oil'" class="simple-section simple-section--workspace" aria-labelledby="oil-title">
        <div class="section-title-row">
          <div>
            <h2 id="oil-title">Control de cebado y aceite</h2>
            <p>{{ rangeLabel }} · Galones y costo registrados.</p>
          </div>
          <div class="d-flex align-center flex-wrap ga-2">
            <v-select v-model="oilExportSection" :items="OIL_EXPORT_SECTIONS" label="Reporte a imprimir" variant="outlined" density="compact" hide-details style="min-width:240px" />
            <SectionExportButtons
              :preview="sectionPreview"
              title="Control de cebado y aceite"
              :subtitle="controlFilterLabel"
              file-name="gerencia_cebado_aceite"
              :columns="[]"
              :rows="oilWorkOrders"
              :load-report="loadOilExportReport"
            />
          </div>
        </div>
        <div class="d-flex flex-wrap ga-3 mb-5">
          <v-select v-model="controlScope" :items="[{ title: 'Todos los tipos de OT', value: 'all' }, { title: 'Solo OT de cebado', value: 'cebado' }]" label="Tipo de OT" variant="outlined" hide-details style="min-width:220px" />
          <v-autocomplete v-model="controlEquipmentId" :items="controlEquipmentOptions" label="Equipo" clearable variant="outlined" hide-details style="min-width:220px" />
          <v-select v-model="controlStatus" :items="CONTROL_STATUS_OPTIONS" label="Estado de OT" variant="outlined" hide-details style="min-width:220px" />
          <v-select v-model="controlBrand" :items="controlBrandOptions" label="Marca del equipo" clearable variant="outlined" hide-details style="min-width:220px" />
          <v-select v-model="controlProcedureHours" :items="controlProcedureHourOptions" label="Procedimiento MPG (h)" clearable variant="outlined" hide-details style="min-width:220px" />
        </div>
        <v-alert v-if="controlError" type="error" variant="tonal" class="mb-4">{{ controlError }}</v-alert>
        <!-- Cuadricula de dos columnas y no el riel del resumen: en el riel cada
             tarjeta medía un tercio de pantalla, las barras partían el nombre
             del equipo en cuatro renglones y a la derecha sobraba medio
             tablero. Aquí cada gráfico tiene el ancho para leerse entero. -->
        <div
          class="oil-insights"
          role="group"
          aria-label="Indicadores de consumo de aceite"
        >
          <KpiInsightCard title="Órdenes por nivel de consumo" subtitle="Control de cebado y aceite" icon="mdi-water-pump" :accent="chartStatus(isDark).warning" :value="formatCount(primingTotals.orders)" value-caption="órdenes" variant="donut" :points="primingLevelPoints" :loading="loading || primingLoading" empty-text="Sin OT en este rango." />
          <KpiInsightCard
            title="Total usado"
            subtitle="Reparto por equipo"
            icon="mdi-oil-level"
            :accent="seriesColor(0, isDark)"
            :value="formatNumber(oilTotals.total_cantidad)"
            value-caption="gal"
            :helper="`${formatCount(equipmentWithUsageCount)} equipos con consumo`"
            variant="donut"
            chart-height="216px"
            show-share
            fill
            :points="oilSharePoints"
            :loading="loading || primingLoading"
            empty-text="No hay consumo de aceite en este rango."
          />
          <KpiInsightCard
            title="Mayor consumo por equipo"
            :subtitle="
              topOilEquipment ? equipmentLabel(topOilEquipment) : 'Sin consumo'
            "
            icon="mdi-engine-outline"
            :accent="seriesColor(1, isDark)"
            :value="
              topOilEquipment
                ? formatNumber(topOilEquipment.total_cantidad)
                : formatNumber(0)
            "
            value-caption="gal"
            helper="Presione una barra o un nombre para abrir el detalle del equipo."
            variant="hbars"
            :chart-height="rankingChartHeight(oilEquipmentRankingPoints.length)"
            fill
            interactive
            :points="oilEquipmentRankingPoints"
            :loading="loading || primingLoading"
            empty-text="No hay consumo de aceite en este rango."
            :action-label="topOilEquipment ? 'Ver detalle del equipo' : ''"
            @action="topOilEquipment && openEquipmentDetail(topOilEquipment)"
            @point="openEquipmentFromChart"
          />
          <KpiInsightCard
            title="Mayor consumo por orden"
            :subtitle="topOilOrder?.work_order_code || 'Sin consumo'"
            icon="mdi-clipboard-text-outline"
            :accent="seriesColor(2, isDark)"
            :value="
              topOilOrder ? formatNumber(topOilOrder.cantidad) : formatNumber(0)
            "
            value-caption="gal"
            helper="Presione una barra para abrir la orden de trabajo."
            variant="hbars"
            :chart-height="rankingChartHeight(oilOrderRankingPoints.length)"
            fill
            interactive
            :points="oilOrderRankingPoints"
            :loading="loading || primingLoading"
            empty-text="Ninguna orden registró consumo en este rango."
            @point="openOilOrderFromChart"
          />
          <KpiInsightCard
            v-if="muestraCostos"
            title="Costo de aceite"
            subtitle="Equipos con mayor costo"
            icon="mdi-cash"
            :accent="seriesColor(3, isDark)"
            :value="formatCurrency(oilTotals.total_costo)"
            helper="Presione una barra para abrir el detalle del equipo."
            variant="hbars"
            :chart-height="rankingChartHeight(oilCostPoints.length)"
            fill
            interactive
            :points="oilCostPoints"
            :loading="loading || primingLoading"
            empty-text="No hay costo de aceite en este rango."
            @point="openEquipmentFromChart"
          />
        </div>
        <!-- Lectura financiera pedida por Gerencia: cebado y MPG separados por
             generador, cada uno con su costo, y una fila de total al final. Es
             la misma tabla que abre el PDF y el Excel. -->
        <div class="equipment-heading">
          <h3>Consumo y costo de aceite por generador</h3>
        </div>
        <p v-if="oilFinancial.total.gal_otros || oilFinancial.total.costo_otros" class="text-caption mb-3">El total incluye el aceite de correctivos y proyectos, disponible en el detalle por OT.</p>
        <v-data-table
          :headers="oilGeneratorHeaders"
          :items="oilGeneratorDisplayRows"
          :items-per-page="-1"
          hide-default-footer
          density="comfortable"
          class="manager-table mb-6"
          :loading="loading || primingLoading"
          no-data-text="Sin órdenes de trabajo para los filtros seleccionados."
        >
          <template #item.horometros_mpg="{ item }"><span style="white-space: pre-line">{{ item.horometros_mpg }}</span></template>
          <template #body.append>
            <tr v-if="oilGeneratorDisplayRows.length" class="totals-row">
              <td
                v-for="header in oilGeneratorHeaders"
                :key="`oil-total-${header.key}`"
                :class="header.align === 'end' ? 'text-end' : ''"
              >{{ oilGeneratorCell(oilFinancial.total, header.key) }}</td>
            </tr>
          </template>
        </v-data-table>
        <template v-if="oilInventoryRows.length">
          <div class="equipment-heading">
            <h3>Movimiento de inventario · Aceite</h3>
            <span v-if="controlInventory" class="equipment-heading__tools">
              Saldo actual en bodega:
              {{ formatNumber(controlInventory.saldo_actual?.cantidad) }} gal
            </span>
          </div>
          <p class="text-caption mb-3">Inventario de toda la sucursal y período; los filtros de equipo, marca, procedimiento, tipo y estado se aplican únicamente a las OT.</p>
          <v-table density="comfortable" class="manager-table oil-inventory-table mb-2">
            <thead>
              <tr>
                <th>Concepto</th>
                <th class="text-end">Cantidad (gal)</th>
                <th v-if="canViewCosts" class="text-end">Costo unitario (USD/gal)</th>
                <th v-if="canViewCosts" class="text-end">Total (USD)</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="line in oilInventoryRows"
                :key="line.concepto"
                :class="{ 'totals-row': line.kind === 'total', 'oil-inventory-table__opening': line.kind === 'group' }"
              >
                <td>{{ line.concepto }}</td>
                <td class="text-end">{{ formatNumber(line.cantidad) }}</td>
                <td v-if="canViewCosts" class="text-end">{{ formatCurrency(line.costo_unitario) }}</td>
                <td v-if="canViewCosts" class="text-end">{{ formatCurrency(line.costo_total) }}</td>
              </tr>
            </tbody>
          </v-table>
          <p v-if="oilReconciliation" class="oil-reconciliation mb-6">
            Conciliación: bodega entregó {{ formatNumber(oilReconciliation.outputs) }} gal a órdenes de trabajo<template v-if="oilReconciliation.otherBranches">,
            {{ formatNumber(oilReconciliation.otherBranches) }} de ellos a OT de otras sucursales
            ({{ (controlInventory?.salidas_otra_sucursal_detalle || []).map((item) => item.work_order_code).join(", ") }})</template>;
            las OT de este reporte suman {{ formatNumber(oilReconciliation.orders) }} gal
            (diferencia {{ formatNumber(oilReconciliation.difference) }} gal). Los filtros de OT pueden excluir salidas de esta comparación; esa diferencia no representa un descuadre de bodega.
          </p>
        </template>
        <div class="equipment-heading">
          <h3>Consumo por equipo</h3>
          <div class="equipment-heading__tools">
            <span
              >{{ equipmentWithUsageCount }} de
              {{ equipmentRows.length }} con consumo</span
            >
            <v-btn-toggle
              v-model="equipmentListFilter"
              density="comfortable"
              variant="outlined"
              divided
              mandatory
              class="equipment-filter"
            >
              <v-btn value="todos" size="small">Todos</v-btn>
              <v-btn value="con-consumo" size="small">Con consumo</v-btn>
            </v-btn-toggle>
          </div>
        </div>
        <div v-if="visibleEquipmentRows.length" class="equipment-report">
          <div class="equipment-report__head" aria-hidden="true">
            <span>Equipo</span>
            <span>Galones</span>
            <span v-if="muestraCostos">Costo</span>
            <span>Órdenes</span>
            <span></span>
          </div>
          <div class="equipment-report__scroll">
            <button
              v-for="equipment in visibleEquipmentRows"
              :key="equipmentKey(equipment)"
              type="button"
              class="equipment-report__row"
              :class="{
                'equipment-report__row--idle':
                  Number(equipment.total_cantidad || 0) <= 0,
              }"
              @click="openEquipmentDetail(equipment)"
            >
              <span class="equipment-report__name">
                <v-icon icon="mdi-engine-outline" size="20" aria-hidden="true" />
                <strong>{{ equipmentLabel(equipment) }}</strong>
              </span>
              <span class="equipment-report__value"
                >{{ formatNumber(equipment.total_cantidad) }} gal</span
              >
              <span v-if="muestraCostos" class="equipment-report__value">{{
                formatCurrency(equipment.total_costo)
              }}</span>
              <span class="equipment-report__value">{{
                formatCount(equipment.total_ordenes)
              }}</span>
              <v-icon icon="mdi-chevron-right" size="20" aria-hidden="true" />
            </button>
          </div>
        </div>
        <div v-else class="compact-empty">
          No hay consumo de aceite en este rango.
        </div>
      </section>

      <section v-if="sectionWorkspace === 'oil' || sectionWorkspace === 'priming'" class="simple-section simple-section--workspace" aria-labelledby="priming-title">
        <div class="section-title-row">
          <div>
            <h2 id="priming-title">Control por equipo</h2>
            <p>
              Galones por máquina, acumulado semanal y mensual, con nivel por
              orden.
            </p>
          </div>
          <div class="d-flex flex-wrap align-center ga-2">
            <v-select v-model="oilExportSection" :items="OIL_EXPORT_SECTIONS" label="Reporte a imprimir" variant="outlined" density="compact" hide-details style="min-width:220px" />
            <SectionExportButtons
              :preview="sectionPreview"
              title="Control de cebado y aceite"
              :subtitle="rangeLabel"
              file-name="gerencia_cebado"
              :columns="[]"
              :rows="primingRows"
              :load-report="loadPrimingExportReport"
            />
            <v-icon icon="mdi-oil" size="34" color="primary" aria-hidden="true" />
          </div>
        </div>
        <div class="priming-legend" aria-label="Niveles de consumo por orden">
          <span
            ><i class="priming-dot priming-dot--green" />0 a 5 gal ·
            normal</span
          >
          <span
            ><i class="priming-dot priming-dot--amber" />Más de 5 y menos de 10
            gal · seguimiento</span
          >
          <span
            ><i class="priming-dot priming-dot--red" />10 gal o más ·
            crítico</span
          >
        </div>
        <v-select v-model="primingCentral" :items="primingCentralOptions" label="Filtrar por central / ubicación" clearable hide-details class="mb-4" variant="outlined" />
        <div v-if="sectionWorkspace === 'priming'" class="d-flex flex-wrap ga-3 mb-4">
          <v-select v-model="controlBrand" :items="controlBrandOptions" label="Marca del equipo" clearable variant="outlined" hide-details style="min-width:220px" />
          <v-select v-model="controlProcedureHours" :items="controlProcedureHourOptions" label="Procedimiento MPG (h)" clearable variant="outlined" hide-details style="min-width:220px" />
        </div>
        <h3 class="mb-3">Detalle por OT</h3>
        <v-data-table :headers="controlOrderHeaders" :items="oilWorkOrders" :loading="loading || primingLoading" :items-per-page="10" class="manager-table mb-6" no-data-text="Sin OT para los filtros seleccionados.">
          <template #item.work_order_code="{ item }"><button type="button" class="order-link" @click="openOrderDetail({ ...item, id: item.work_order_id, code: item.work_order_code })">{{ item.work_order_code }}</button></template>
          <template #item.fecha_referencia="{ item }">{{ formatShortDate(item.fecha_referencia) }}</template>
          <template #item.fecha_salida="{ item }">{{ item.fecha_salida ? formatShortDate(item.fecha_salida) : 'Sin salida' }}</template>
          <template #item.fecha_ot="{ item }">{{ formatShortDate(item.fecha_ot) }}</template>
          <template #item.equipment_name="{ item }">{{ equipmentLabel(item) }}</template>
          <template #item.procedimiento_horas="{ item }">{{ item.procedimiento_horas != null ? `${formatCount(item.procedimiento_horas)} h` : '—' }}</template>
          <template #item.es_reserva="{ item }"><v-chip size="small" :color="item.es_reserva ? 'info' : 'secondary'" variant="tonal">{{ item.es_reserva ? 'En reserva' : 'Sin reserva' }}</v-chip></template>
          <template #item.horometro_inicial="{ item }">{{ item.maintenance_kind === 'CEBADO' ? '—' : formatHorometro(item.horometro_inicial) }}</template>
          <template #item.horometro_final="{ item }">{{ item.maintenance_kind === 'CEBADO' ? '—' : item.horometro_final == null ? 'Sin lectura registrada' : formatHorometro(item.horometro_final) }}</template>
          <template #item.horas_trabajadas="{ item }">{{ item.maintenance_kind === 'CEBADO' && item.horas_trabajadas != null ? formatWorkedDuration(item.horas_trabajadas) : '—' }}</template>
          <template #item.cantidad="{ item }">{{ formatNumber(item.cantidad) }} gal</template>
          <template #item.subtotal="{ item }">{{ formatCurrency(item.subtotal) }}</template>
          <template #item.semaforo="{ item }"><v-chip size="small" :color="primingSemaforoColor(item.semaforo)" variant="tonal">{{ item.semaforo?.etiqueta }}</v-chip></template>
        </v-data-table>
        <v-data-table
          :headers="primingHeaders"
          :items="primingRows"
          :loading="primingLoading"
          :items-per-page="10"
          density="comfortable"
          class="manager-table"
          :no-data-text="primingCentral
            ? `Sin consumo de aceite en ${primingCentral} durante el período seleccionado. Prueba con otras fechas o limpia el filtro.`
            : 'Sin consumo de aceite registrado en cebado durante el período seleccionado. Prueba con otras fechas.'"
        >
          <template #item.equipo_nombre="{ item }">
            <button type="button" class="order-link"
              :aria-label="`Ver órdenes del control de ${equipmentLabel(item)}`"
              @click="openPrimingDetail(item)">{{ equipmentLabel(item) }}</button>
            <div v-if="item.equipo_descripcion" class="material-attrs">
              {{ item.equipo_descripcion }}
            </div>
          </template>
          <template #item.es_reserva="{ item }"><v-chip size="small" :color="item.es_reserva ? 'info' : 'secondary'" variant="tonal">{{ item.es_reserva ? 'En reserva' : 'Sin reserva' }}</v-chip></template>
          <template #item.horas_trabajadas="{ item }">{{ formatWorkedDuration(item.horas_trabajadas, { empty: '00:00:00' }) }}</template>
          <template #item.galones_periodo="{ item }"
            >{{ formatNumber(item.galones_periodo) }} gal</template
          >
          <template #item.galones_semana="{ item }"
            >{{ formatNumber(item.galones_semana) }} gal</template
          >
          <template #item.galones_mes="{ item }"
            >{{ formatNumber(item.galones_mes) }} gal</template
          >
          <template #item.galones_max_orden="{ item }"
            >{{ formatNumber(item.galones_max_orden) }} gal</template
          >
          <!-- Con que horometro llego la maquina al primer cebado del periodo y
               con cual quedo tras el ultimo: el consumo se lee contra el
               recorrido, no solo. -->
          <template #item.horometro_inicial="{ item }">{{
            formatHorometro(item.horometro_inicial)
          }}</template>
          <template #item.costo_aceite="{ item }">{{ formatCurrency(item.costo_aceite) }}</template>
          <template #item.horometro_final="{ item }">{{
            formatHorometro(item.horometro_final)
          }}</template>
          <template #item.niveles="{ item }">
            <div class="priming-levels">
              <span
                v-if="item.ots_criticas"
                class="priming-chip priming-chip--red"
                >{{ item.ots_criticas }} crítica(s)</span
              >
              <span
                v-if="item.ots_seguimiento"
                class="priming-chip priming-chip--amber"
                >{{ item.ots_seguimiento }} seguimiento</span
              >
              <span
                v-if="!item.ots_criticas && !item.ots_seguimiento"
                class="priming-chip priming-chip--green"
                >Todas normales</span
              >
            </div>
          </template>
          <template #item.acciones="{ item }">
            <v-btn
              icon="mdi-magnify-expand"
              size="small"
              variant="text"
              color="primary"
              :aria-label="`Ver detalle de ${equipmentLabel(item)}`"
              @click="openPrimingDetail(item)"
            />
          </template>
        </v-data-table>
      </section>

      <section v-if="sectionWorkspace === 'inventory'" class="simple-section simple-section--workspace" aria-labelledby="inventory-title">
        <div class="section-title-row">
          <div>
            <h2 id="inventory-title">Inventario del período</h2>
            <p>{{ rangeLabel }} · Resumen compacto basado en el Kardex.</p>
            <SectionExportButtons
              :preview="sectionPreview"
              title="Inventario del período"
              :subtitle="rangeLabel"
              file-name="gerencia_inventario"
              :columns="inventoryExportColumns"
              :rows="inventoryReportRows"
              :load-report="loadInventoryExportReport"
            />
          </div>
          <div class="inventory-searches">
            <v-text-field
              v-model="inventorySearch"
              label="Buscar material"
              prepend-inner-icon="mdi-magnify"
              variant="outlined"
              density="comfortable"
              clearable
              hide-details
              @update:model-value="scheduleInventoryReload"
            />
            <v-autocomplete
              v-model="inventoryEquipmentId"
              :items="generationEquipmentOptions"
              item-title="title"
              item-value="value"
              label="Unidad de generación"
              prepend-inner-icon="mdi-engine-outline"
              variant="outlined"
              density="comfortable"
              clearable
              hide-details
              no-data-text="No hay unidades de generación"
              @update:model-value="applyInventoryEquipmentFilter"
            />
          </div>
        </div>

        <v-data-table-server
          v-model:page="inventoryPage"
          v-model:items-per-page="inventoryItemsPerPage"
          :headers="inventoryHeaders"
          :items="inventoryRows"
          :items-length="inventoryTotalItems"
          :loading="inventoryLoading"
          :items-per-page-options="[10, 25, 50]"
          density="comfortable"
          class="manager-table"
          @update:options="loadInventoryReport"
        >
          <template #item.material_label="{ item }">
            <strong>{{ materialLabel(item) }}</strong>
            <div v-if="item.unidad_label" class="material-attrs">
              {{ item.unidad_label }}
            </div>
          </template>
          <template #item.stock_inicial="{ item }">{{
            formatNumber(item.stock_inicial)
          }}</template>
          <template #item.entradas="{ item }"
            ><span class="value-positive"
              >+{{ formatNumber(item.entradas) }}</span
            ></template
          >
          <template #item.salidas="{ item }"
            ><span class="value-negative"
              >-{{ formatNumber(item.salidas) }}</span
            ></template
          >
          <template #item.stock_final="{ item }"
            ><strong>{{ formatNumber(item.stock_final) }}</strong></template
          >
          <template v-if="canViewCosts" #item.costo_unitario="{ item }">
            <strong>{{ formatCurrency(item.costo_unitario) }}</strong>
          </template>
          <template #no-data
            ><div class="empty-table">
              No hay movimientos de inventario en este rango.
            </div></template
          >
        </v-data-table-server>
        <div
          class="inventory-totals"
          aria-label="Totales del inventario del período"
        >
          <article>
            <span>Ingresó</span>
            <strong class="value-positive"
              >+{{ formatNumber(inventoryTotals.entradas) }}</strong
            >
            <small v-if="canViewCosts"
              >{{ formatCurrency(inventoryTotals.costo_entradas) }} en
              material</small
            >
          </article>
          <article>
            <span>Salió</span>
            <strong class="value-negative"
              >-{{ formatNumber(inventoryTotals.salidas) }}</strong
            >
            <small v-if="canViewCosts"
              >{{ formatCurrency(inventoryTotals.costo_salidas) }} en
              material</small
            >
          </article>
          <article v-if="canViewCosts" class="inventory-totals__grand">
            <span
              >Gasto total<template v-if="selectedInventoryEquipmentLabel">
                · {{ selectedInventoryEquipmentLabel }}</template
              ></span
            >
            <strong>{{ formatCurrency(inventoryTotals.costo_total) }}</strong>
            <small
              >{{ formatNumber(inventoryTotals.movimientos, 0) }} movimientos ·
              {{
                formatNumber(inventoryTotals.materiales, 0)
              }}
              materiales</small
            >
          </article>
        </div>
      </section>

      <section v-if="sectionWorkspace === 'system'" class="simple-section simple-section--workspace" aria-labelledby="system-reports-title">
        <div class="section-title-row">
          <div>
            <h2 id="system-reports-title">Reportes del sistema</h2>
            <p>
              Horas, costos, responsables e inventario del rango seleccionado.
            </p>
          </div>
          <v-btn
            variant="tonal"
            color="primary"
            prepend-icon="mdi-refresh"
            :loading="systemLoading"
            @click="loadSystemReports"
            >Actualizar</v-btn
          >
        </div>

        <div class="system-filters">
          <v-select
            v-model="systemGroupBy"
            :items="systemGroupOptions"
            item-title="title"
            item-value="value"
            label="Agrupar por"
            variant="outlined"
            density="comfortable"
            hide-details
            @update:model-value="loadSystemReports"
          />
          <v-select
            v-model="systemEquipmentId"
            :items="systemEquipmentOptions"
            item-title="label"
            item-value="id"
            label="Equipo"
            variant="outlined"
            density="comfortable"
            hide-details
            clearable
            @update:model-value="loadSystemReports"
          />
          <v-select
            v-model="systemWarehouseId"
            :items="systemWarehouseOptions"
            item-title="label"
            item-value="id"
            label="Bodega"
            variant="outlined"
            density="comfortable"
            hide-details
            clearable
            @update:model-value="loadSystemReports"
          />
        </div>

        <v-alert
          v-if="systemError"
          type="warning"
          variant="tonal"
          rounded="xl"
          class="mb-3"
          :text="systemError"
        />

        <v-tabs v-model="systemTab" color="primary" show-arrows>
          <v-tab
            v-for="section in systemSections"
            :key="section.key"
            :value="section.key"
            :prepend-icon="section.icon"
            >{{ section.title }} ({{ section.count }})</v-tab
          >
        </v-tabs>

        <v-window v-model="systemTab">
          <v-window-item
            v-for="section in systemSections"
            :key="section.key"
            :value="section.key"
          >
            <div class="system-section-head">
              <div>
                <strong>{{ section.title }}</strong>
                <span>{{ section.subtitle }}</span>
              </div>
              <v-chip label color="secondary" variant="tonal" size="small">{{
                section.groupLabel
              }}</v-chip>
            </div>

            <v-data-table
              :headers="section.headers"
              :items="section.rows"
              :loading="systemLoading"
              :items-per-page="10"
              density="comfortable"
              class="manager-table system-table"
            >
              <template #item.work_order_code="{ item }">
                <button
                  v-if="systemRawRow(item).work_order_id"
                  type="button"
                  class="order-link"
                  @click="openOrderFromSystemRow(item)"
                >
                  {{ systemRow(item).work_order_code }}
                </button>
                <span v-else>{{ systemRow(item).work_order_code }}</span>
              </template>
              <template #item.equipment_name="{ item }">
                <span class="system-cell system-cell--equipment">{{ systemRow(item).equipment_name }}</span>
              </template>
              <template #item.equipment_label="{ item }">
                <span class="system-cell system-cell--equipment">{{ systemRow(item).equipment_label }}</span>
              </template>
              <template #item.plan_name="{ item }">
                <span class="system-cell system-cell--plan">{{ systemRow(item).plan_name }}</span>
              </template>
              <template
                v-for="listKey in LIST_CELL_KEYS"
                :key="listKey"
                #[`item.${listKey}`]="{ item }"
              >
                <v-btn
                  v-if="listCellItems(item, listKey).length"
                  size="small"
                  variant="tonal"
                  color="primary"
                  prepend-icon="mdi-format-list-bulleted"
                  @click="openListCell(item, listKey)"
                >
                  Ver
                  {{ (LIST_CELL_LABELS[listKey] || listKey).toLowerCase() }} ({{
                    listCellItems(item, listKey).length
                  }})
                </v-btn>
                <span v-else class="list-cell-empty">Sin datos</span>
              </template>
              <template #item.detalle_ordenes="{ item }">
                <v-btn
                  v-if="ordenDetalleRows(item).length"
                  size="small"
                  variant="tonal"
                  color="primary"
                  prepend-icon="mdi-file-document-outline"
                  @click="openOrdenesDetalle(item)"
                >
                  Ver detalle ({{ ordenDetalleRows(item).length }})
                </v-btn>
                <span v-else class="list-cell-empty">Sin órdenes</span>
              </template>
              <template #item.responsables="{ item }">
                <v-btn
                  v-if="rowResponsables(item).length"
                  size="small"
                  variant="tonal"
                  color="primary"
                  prepend-icon="mdi-account-group-outline"
                  @click="openResponsablesFromRow(item)"
                  >Ver responsables</v-btn
                >
                <span v-else class="muted-empty">Sin responsables</span>
              </template>
              <template #no-data
                ><div class="empty-table">
                  No hay datos para este reporte con los filtros actuales.
                </div></template
              >
            </v-data-table>
          </v-window-item>
        </v-window>
      </section>

      <section v-if="sectionWorkspace === 'maintenance-cost' && canViewCosts" class="simple-section simple-section--workspace" aria-labelledby="maintenance-cost-title">
        <div class="section-title-row">
          <div>
            <h2 id="maintenance-cost-title">Costo de mantenimiento</h2>
            <p>
              Materiales y mano de obra de las órdenes de mantenimiento,
              separados por tipo de equipo.
            </p>
          </div>
          <div class="d-flex align-center flex-wrap ga-2">
            <v-select v-model="maintenanceExportSection" :items="MAINTENANCE_EXPORT_SECTIONS" label="Reporte a imprimir" variant="outlined" density="compact" hide-details style="min-width:260px" />
            <!-- Gerencia no podia imprimir esta seccion: no tenia exportacion.
                 El archivo es el reporte financiero de repuestos con los
                 filtros que estan aplicados en pantalla. -->
            <SectionExportButtons
              :preview="sectionPreview"
              title="Reporte financiero de repuestos y mantenimiento"
              :subtitle="maintenanceCostFiltersLabel"
              file-name="gerencia_costo_mantenimiento"
              :columns="[]"
              :rows="maintenanceCostRawRows"
              :load-report="loadMaintenanceFinancialReport"
            />
            <v-btn
              variant="tonal"
              color="primary"
              prepend-icon="mdi-refresh"
              :loading="maintenanceCostLoading"
              :disabled="invalidMaintenanceCostRange"
              @click="loadMaintenanceCostReport"
              >Actualizar</v-btn
            >
          </div>
        </div>

        <div class="system-filters system-filters--cost">
          <v-chip
            prepend-icon="mdi-calendar-range"
            color="primary"
            variant="tonal"
            size="large"
          >
            Rango global: {{ rangeLabel }}
          </v-chip>
          <v-select
            v-model="maintenanceCostWarehouseId"
            :items="maintenanceCostWarehouseOptions"
            item-title="label"
            item-value="id"
            label="Bodega"
            variant="outlined"
            density="comfortable"
            hide-details
            clearable
            @update:model-value="loadMaintenanceCostReport"
          />
          <v-autocomplete
            v-model="maintenanceCostEquipmentFilter"
            :items="maintenanceCostEquipmentOptions"
            label="Equipo / generador"
            variant="outlined"
            density="comfortable"
            hide-details
            clearable
          />
          <v-select
            v-model="maintenanceCostKindFilter"
            :items="maintenanceCostKindOptions"
            label="Tipo de OT"
            variant="outlined"
            density="comfortable"
            hide-details
            clearable
          />
          <v-select
            v-model="maintenanceCostCategoryFilter"
            :items="MAINTENANCE_COST_CATEGORY_OPTIONS"
            label="Categoría de material"
            variant="outlined"
            density="comfortable"
            hide-details
            clearable
          />
          <v-text-field
            v-model="maintenanceCostSearch"
            label="Buscar OT o artículo"
            prepend-inner-icon="mdi-magnify"
            variant="outlined"
            density="comfortable"
            hide-details
            clearable
          />
        </div>

        <p class="text-caption mb-3">Para consultar los repuestos de cada OT, selecciona la categoría Repuestos y el reporte Detalle de materiales / repuestos por OT. PDF y Excel conservan los filtros de la tabla.</p>

        <v-alert
          v-if="invalidMaintenanceCostRange"
          type="warning"
          variant="tonal"
          rounded="xl"
          class="mb-3"
          >La fecha de inicio no puede ser posterior a la fecha de fin.</v-alert
        >
        <v-alert
          v-else-if="maintenanceCostError"
          type="warning"
          variant="tonal"
          rounded="xl"
          class="mb-3"
          :text="maintenanceCostError"
        />

        <v-tabs v-model="maintenanceCostTab" color="primary" show-arrows>
          <v-tab
            v-for="tab in maintenanceCostTabs"
            :key="tab.key"
            :value="tab.key"
            :prepend-icon="tab.icon"
            >{{ tab.title }} ({{ tab.rows.length }})</v-tab
          >
        </v-tabs>

        <v-window v-model="maintenanceCostTab">
          <v-window-item
            v-for="tab in maintenanceCostTabs"
            :key="tab.key"
            :value="tab.key"
          >
            <div class="system-section-head">
              <div>
                <strong>{{ tab.title }}</strong>
                <span>{{ tab.subtitle }}</span>
              </div>
              <v-chip label color="secondary" variant="tonal" size="small">{{
                maintenanceCostRangeLabel
              }}</v-chip>
            </div>

            <v-data-table
              :headers="maintenanceCostHeaders"
              :items="tab.rows"
              :loading="maintenanceCostLoading"
              :items-per-page="10"
              density="comfortable"
              class="manager-table system-table"
            >
              <template #item.work_order_code="{ item }">
                <button
                  v-if="systemRawRow(item).work_order_id"
                  type="button"
                  class="order-link"
                  @click="openOrderFromSystemRow(item)"
                >
                  {{ systemRow(item).work_order_code }}
                </button>
                <span v-else>{{ systemRow(item).work_order_code }}</span>
              </template>
              <template #item.equipment_name="{ item }">
                <span class="system-cell system-cell--equipment">{{ systemRow(item).equipment_name }}</span>
              </template>
              <template #item.equipment_label="{ item }">
                <span class="system-cell system-cell--equipment">{{ systemRow(item).equipment_label }}</span>
              </template>
              <template #item.plan_name="{ item }">
                <span class="system-cell system-cell--plan">{{ systemRow(item).plan_name }}</span>
              </template>
              <template #item.materiales="{ item }">
                <v-btn
                  v-if="listCellItems(item, 'materiales').length"
                  size="small"
                  variant="tonal"
                  color="primary"
                  prepend-icon="mdi-format-list-bulleted"
                  @click="openListCell(item, 'materiales')"
                >
                  Ver materiales ({{
                    listCellItems(item, "materiales").length
                  }})
                </v-btn>
                <span v-else class="list-cell-empty">Sin datos</span>
              </template>
              <template #body.append>
                <tr v-if="tab.rows.length" class="totals-row">
                  <td
                    v-for="(header, index) in maintenanceCostHeaders"
                    :key="`total-${header.key}`"
                  >
                    <template v-if="index === 0">Total del tab</template>
                    <template v-else-if="header.key.startsWith('costo_') || header.key === 'total_costo'">{{
                      formatCurrency(sumMaintenanceCost(tab.rawRows, header.key))
                    }}</template>
                    <template v-else-if="header.key === 'total_cantidad'">{{
                      formatNumber(tab.totalCantidad, 4)
                    }}</template>
                  </td>
                </tr>
              </template>
              <template #no-data
                ><div class="empty-table">
                  No hay costos de mantenimiento para este tipo de equipo con
                  los filtros actuales.
                </div></template
              >
            </v-data-table>
          </v-window-item>
        </v-window>
      </section>
          </v-card-text>
        </v-card>
      </v-dialog>
    </template>

    <v-dialog v-model="primingDetailDialog" max-width="1080" scrollable>
      <v-card rounded="xl" class="detail-dialog">
        <v-card-title class="dialog-header priming-dialog-header">
          <div>
            <span>Detalle de cebado y aceite</span>
            <strong>{{ equipmentLabel(primingDetailEquipment || {}) }}</strong>
            <small>{{ primingDetailEquipment?.equipo_descripcion }}</small>
          </div>
          <div class="d-flex align-center" style="gap:8px">
            <SectionExportButtons
              :preview="sectionPreview"
              :title="`Cebado y aceite · ${equipmentLabel(primingDetailEquipment || {})}`"
              :subtitle="rangeLabel"
              file-name="gerencia_cebado_detalle"
              sheet-name="Órdenes del control"
              :columns="primingDetailExportColumns"
              :rows="primingDetailExportRows"
            />
            <v-btn
              icon="mdi-close"
              variant="text"
              aria-label="Cerrar detalle de cebado"
              @click="primingDetailDialog = false"
            />
          </div>
        </v-card-title>
        <v-card-text class="detail-dialog__body">
          <v-alert type="info" variant="tonal" density="comfortable">
            Cada fila corresponde a una OT del control. La tendencia compara su
            consumo con la orden anterior del mismo equipo.
          </v-alert>
          <div v-if="primingDetailLoading" class="detail-loading">
            <v-progress-circular indeterminate size="30" />
            <span>Cargando detalle…</span>
          </div>
          <template v-else>
            <EChart
              v-if="primingChartOption"
              :option="primingChartOption"
              height="clamp(150px, 24vh, 280px)"
            />
            <v-data-table
              :headers="primingDetailHeaders"
              :items="primingDetailRows"
              :items-per-page="10"
              density="comfortable"
              class="manager-table"
              no-data-text="Sin OT para los filtros seleccionados"
            >
              <template #item.orden="{ item }">
                <button
                  v-if="item.work_order_id"
                  type="button"
                  class="order-link"
                  :aria-label="`Ver detalle de la orden ${item.orden}`"
                  @click="openOrderDetail({ ...item, id: item.work_order_id, code: item.orden })"
                >
                  {{ item.orden }}
                </button>
                <span v-else>{{ item.orden }}</span>
              </template>
              <template #item.fecha="{ item }">{{
                formatShortDate(item.fecha)
              }}</template>
              <template #item.horometro_anterior="{ item }">{{
                formatHorometro(item.horometro_anterior)
              }}</template>
              <template #item.horometro_actual="{ item }">{{
                formatHorometro(item.horometro_actual)
              }}</template>
              <template #item.horas_trabajadas="{ item }">{{ item.maintenance_kind === 'CEBADO' && item.horas_trabajadas != null ? formatWorkedDuration(item.horas_trabajadas) : '—' }}</template>
              <template #item.galones="{ item }"
                >{{ formatNumber(item.galones) }} gal</template
              >
              <template #item.tendencia="{ item }">
                <span
                  v-if="item.tendencia && item.tendencia !== 'SIN_REFERENCIA'"
                  class="priming-trend"
                >
                  <v-icon :icon="primingTrendIcon(item.tendencia)" size="16" />
                  {{ primingTrendLabel(item.tendencia) }}
                </span>
                <span v-else class="text-medium-emphasis">Primera orden</span>
              </template>
              <template #item.semaforo="{ item }">
                <span
                  v-if="item.semaforo"
                  :class="[
                    'priming-chip',
                    `priming-chip--${String(item.semaforo.nivel || '').toLowerCase()}`,
                  ]"
                  >{{ item.semaforo.etiqueta }}</span
                >
              </template>
              <template #item.costo="{ item }">{{
                formatCurrency(item.costo)
              }}</template>
              <template #body.append>
                <tr v-if="primingDetailRows.length" class="totals-row">
                  <td
                    v-for="(header, index) in primingDetailHeaders"
                    :key="`total-${header.key}`"
                    :class="header.align === 'end' ? 'text-end' : ''"
                  >
                    <template v-if="index === 0">Total del equipo</template>
                    <template v-else-if="header.key === 'galones'"
                      >{{ formatNumber(primingDetailTotals.galones) }} gal</template
                    >
                    <template v-else-if="header.key === 'costo'">{{
                      formatCurrency(primingDetailTotals.costo)
                    }}</template>
                  </td>
                </tr>
              </template>
            </v-data-table>
          </template>
        </v-card-text>
      </v-card>
    </v-dialog>

    <v-dialog v-model="ordersDialog" max-width="1240" scrollable>
      <v-card rounded="xl" class="list-dialog">
        <v-card-title class="dialog-header">
          <v-btn
            v-if="canGoBackModal"
            icon="mdi-arrow-left"
            variant="text"
            class="dialog-header__nav"
            aria-label="Volver a la pantalla anterior"
            @click="goBackModal('orders')"
          />
          <div class="dialog-header__copy">
            <span>Órdenes de trabajo</span
            ><strong>{{ selectedStatusCard?.label || "Órdenes" }}</strong
            ><small>{{ rangeLabel }}</small>
          </div>
          <v-btn
            icon="mdi-close"
            variant="text"
            class="dialog-header__nav"
            aria-label="Cerrar listado"
            @click="closeModal('orders')"
          />
        </v-card-title>
        <v-divider />
        <v-card-text class="list-dialog__body">
          <v-text-field
            v-model="orderSearch"
            label="Buscar orden o equipo"
            prepend-inner-icon="mdi-magnify"
            variant="outlined"
            density="comfortable"
            clearable
            hide-details
            autofocus
          />
          <div v-if="loading" class="orders-loading">
            <v-skeleton-loader v-for="index in 3" :key="index" type="article" />
          </div>
          <div v-else-if="!visibleOrders.length" class="empty-panel">
            <v-icon icon="mdi-clipboard-text-off-outline" size="42" /><strong
              >No hay órdenes para mostrar</strong
            >
          </div>
          <div v-else class="orders-list">
            <button
              v-for="order in visibleOrders"
              :key="orderKey(order)"
              type="button"
              class="order-card"
              @click="openOrderFromList(order)"
            >
              <div class="order-card__main">
                <div class="order-card__code">{{ orderCode(order) }}</div>
                <div class="order-card__title">{{ orderTitle(order) }}</div>
                <div class="order-card__equipment">
                  {{ equipmentLabel(order) }}
                </div>
              </div>
              <div class="order-card__facts">
                <span
                  ><small>Apertura</small
                  >{{ formatTime(order.started_at || order.created_at) }}</span
                ><span
                  ><small>Finalización</small
                  >{{ formatTime(order.closed_at) }}</span
                ><span v-if="!['CEBADO', 'PROYECTO'].includes(order.maintenance_kind)"
                  ><small>Horómetro anterior</small
                  >{{ formatHorometro(order.horometro_anterior) }}</span
                ><span v-if="!['CEBADO', 'PROYECTO'].includes(order.maintenance_kind)"
                  ><small>Horómetro actual</small
                  >{{ formatHorometro(order.horometro_actual) }}</span
                >
                <span v-if="order.maintenance_kind === 'CEBADO'"><small>Horas trabajadas</small>{{ order.horas_trabajadas == null ? 'Sin registro de inicio' : formatWorkedDuration(order.horas_trabajadas) }}</span>
                <span v-if="order.maintenance_kind === 'PROYECTO'"><small>Días de apertura</small>{{ formatWorkOrderOpenDays(workOrderOpenDays(order)) }}</span>
              </div>
              <div class="order-card__action">
                Ver detalle <v-icon icon="mdi-chevron-right" />
              </div>
            </button>
          </div>
        </v-card-text>
      </v-card>
    </v-dialog>

    <v-dialog v-model="equipmentDialog" max-width="920" scrollable>
      <v-card rounded="xl" class="list-dialog">
        <v-card-title class="dialog-header">
          <v-btn
            v-if="canGoBackModal"
            icon="mdi-arrow-left"
            variant="text"
            class="dialog-header__nav"
            aria-label="Volver a la pantalla anterior"
            @click="goBackModal('equipment')"
          />
          <div class="dialog-header__copy">
            <span>Consumo del equipo</span
            ><strong>{{ equipmentLabel(selectedEquipment || {}) }}</strong
            ><small>{{ rangeLabel }}</small>
          </div>
          <v-btn
            icon="mdi-close"
            variant="text"
            class="dialog-header__nav"
            aria-label="Cerrar detalle del equipo"
            @click="closeModal('equipment')"
          />
        </v-card-title>
        <v-divider />
        <v-card-text class="list-dialog__body">
          <div class="equipment-summary">
            <article>
              <span>Galones usados</span
              ><strong
                >{{
                  formatNumber(selectedEquipment?.total_cantidad)
                }}
                gal</strong
              >
            </article>
            <article v-if="muestraCostos">
              <span>Costo</span
              ><strong>{{
                formatCurrency(selectedEquipment?.total_costo)
              }}</strong>
            </article>
            <article>
              <span>Órdenes</span
              ><strong>{{ selectedEquipmentOrders.length }}</strong>
            </article>
          </div>
          <div class="equipment-orders-title">Órdenes donde se usó aceite</div>
          <div
            v-if="selectedEquipmentOrders.length"
            class="equipment-order-list"
          >
            <button
              v-for="order in selectedEquipmentOrders"
              :key="orderKey(order)"
              type="button"
              @click="openOrderFromEquipment(order)"
            >
              <span
                ><strong>{{ orderCode(order) }}</strong
                ><small>{{
                  formatDateTime(order.fecha || order.created_at)
                }}</small></span
              >
              <span class="equipment-order-list__amount"
                >{{ formatNumber(order.cantidad) }} gal<small v-if="muestraCostos">{{
                  formatCurrency(order.subtotal || order.total_costo)
                }}</small></span
              ><v-icon icon="mdi-chevron-right" />
            </button>
          </div>
          <div v-else class="compact-empty">
            No hay órdenes asociadas para este equipo.
          </div>
        </v-card-text>
      </v-card>
    </v-dialog>

    <v-dialog v-model="detailDialog" max-width="1080" scrollable>
      <v-card rounded="xl" class="detail-dialog">
        <v-card-title class="dialog-header">
          <v-btn
            v-if="canGoBackModal"
            icon="mdi-arrow-left"
            variant="text"
            class="dialog-header__nav"
            aria-label="Volver a la pantalla anterior"
            @click="goBackModal('detail')"
          />
          <div class="dialog-header__copy">
            <span>{{ orderCode(selectedOrder || {}) }}</span
            ><strong>{{ orderTitle(selectedOrder || {}) }}</strong
            ><small>{{ equipmentLabel(selectedOrder || {}) }}</small>
          </div>
          <v-btn
            icon="mdi-close"
            variant="text"
            class="dialog-header__nav"
            aria-label="Cerrar detalle"
            @click="closeModal('detail')"
          />
          <div class="dialog-header__cta">
            <v-btn variant="tonal" color="success" prepend-icon="mdi-file-excel" :disabled="detailLoading" @click="downloadOrderReport">Descargar Excel</v-btn>
            <v-btn
              variant="tonal"
              color="primary"
              prepend-icon="mdi-file-pdf-box"
              :disabled="detailLoading"
              @click="openPdfPreview"
              >Previsualizar PDF</v-btn
            >
          </div>
        </v-card-title>
        <v-divider />
        <v-card-text class="detail-dialog__body">
          <div v-if="detailLoading" class="detail-loading">
            <v-progress-circular indeterminate color="primary" />Cargando
            detalle de la orden...
          </div>
          <template v-else>
            <v-alert
              v-if="detailError"
              type="warning"
              variant="tonal"
              rounded="xl"
              :text="detailError"
            />
            <div class="detail-summary">
              <article>
                <span>Abierta</span
                ><strong>{{
                  formatDateTime(
                    detailHeader.started_at || detailHeader.created_at,
                  )
                }}</strong>
              </article>
              <article>
                <span>Finalizada</span
                ><strong>{{ formatDateTime(detailHeader.closed_at) }}</strong>
              </article>
              <article v-if="!['CEBADO', 'PROYECTO'].includes(detailHeader.maintenance_kind)">
                <span>Horómetro anterior</span
                ><strong>{{
                  formatHorometro(detailHeader.horometro_anterior)
                }}</strong>
              </article>
              <article v-if="!['CEBADO', 'PROYECTO'].includes(detailHeader.maintenance_kind)">
                <span>Horómetro actual</span
                ><strong>{{
                  formatHorometro(detailHeader.horometro_actual)
                }}</strong>
              </article>
              <article v-if="detailHeader.maintenance_kind === 'CEBADO'"><span>Horas trabajadas</span><strong>{{ detailWorkedHours == null ? 'Sin registro de inicio' : `${formatNumber(detailWorkedHours)} h` }}</strong></article>
              <article v-if="detailHeader.maintenance_kind === 'PROYECTO'"><span>Días de apertura</span><strong>{{ formatWorkOrderOpenDays(workOrderOpenDays(detailHeader, detailHistory)) }}</strong></article>
              <article>
                <span>Horas de trabajo</span
                ><strong>{{ formatNumber(totalResponsibleHours) }} h</strong>
              </article>
              <article v-if="muestraCostos">
                <span>Costo total</span
                ><strong>{{ formatCurrency(totalWorkCost) }}</strong>
              </article>
            </div>
            <div class="detail-block">
              <h3>Responsables</h3>
              <div v-if="responsibleRows.length" class="responsible-list">
                <div v-for="row in responsibleRows" :key="row.key">
                  <span>{{ row.label }}</span
                  ><strong
                    >{{ formatNumber(row.hours) }} h<template v-if="muestraCostos">
                      · {{ formatCurrency(row.hourlyCost) }} por hora ·
                      {{ formatCurrency(row.cost) }}</template
                    ></strong
                  >
                </div>
                <div v-if="muestraCostos">
                  <span>Total mano de obra</span
                  ><strong
                    >{{ formatNumber(totalResponsibleHours) }} h ·
                    {{ formatCurrency(laborCost) }}</strong
                  >
                </div>
              </div>
              <p v-else class="muted-empty">No hay horas registradas.</p>
            </div>
            <div class="detail-block">
              <h3>Materiales cambiados</h3>
              <div v-if="materialRows.length" class="material-list">
                <div
                  v-for="row in materialRows"
                  :key="row.key"
                  class="material-row"
                >
                  <strong>{{ row.label }}</strong
                  ><span
                    >Entregado:
                    <b>{{ formatNumber(row.delivered) }}</b></span
                  ><span class="material-condition"
                    >Condición:
                    <b>{{ materialConditionSummary(row) }}</b></span
                  ><span
                    >Viejo a chatarra:
                    <b>{{ formatNumber(row.scrapped) }}</b></span
                  ><v-chip
                    :color="
                      row.delivered > 0 && row.scrapped > 0
                        ? 'success'
                        : 'warning'
                    "
                    variant="tonal"
                    size="small"
                    >{{
                      row.delivered > 0 && row.scrapped > 0
                        ? "Flujo completo"
                        : "Revisar"
                    }}</v-chip
                  >
                </div>
              </div>
              <p v-else class="muted-empty">No hay materiales registrados.</p>
            </div>
            <div class="detail-block">
              <h3>Aceite</h3>
              <div class="oil-detail">
                <article>
                  <span>Usado en esta orden</span
                  ><strong>{{ formatNumber(orderOilQuantity) }} gal</strong>
                </article>
                <article>
                  <span>Entregado por bodega</span
                  ><strong>{{ oilDelivered ? "Sí" : "No registrado" }}</strong>
                </article>
                <article v-if="muestraCostos">
                  <span>Costo</span
                  ><strong>{{ formatCurrency(orderOilCost) }}</strong>
                </article>
              </div>
            </div>
            <div class="detail-block">
              <h3>Registro de la orden</h3>
              <div class="audit-grid">
                <span
                  >Creada por<strong>{{
                    detailActors.createdBy ||
                    "Sin registro"
                  }}</strong></span
                ><span
                  >Iniciada o procesada por<strong>{{
                    detailActors.processedBy ||
                    "Sin registro"
                  }}</strong></span
                ><span
                  >Última edición por<strong>{{
                    detailActors.updatedBy ||
                    "Sin registro"
                  }}</strong></span
                >
              </div>
            </div>
          </template>
        </v-card-text>
      </v-card>
    </v-dialog>

    <v-dialog v-model="responsablesDialog" max-width="520" scrollable>
      <v-card rounded="xl" class="list-dialog">
        <v-card-title class="dialog-header">
          <v-btn
            v-if="canGoBackModal"
            icon="mdi-arrow-left"
            variant="text"
            class="dialog-header__nav"
            aria-label="Volver a la pantalla anterior"
            @click="goBackModal('responsables')"
          />
          <div class="dialog-header__copy">
            <span>Responsables</span><strong>{{ responsablesOrder }}</strong
            ><small>Horas registradas por cada persona</small>
          </div>
          <v-btn
            icon="mdi-close"
            variant="text"
            class="dialog-header__nav"
            aria-label="Cerrar responsables"
            @click="closeModal('responsables')"
          />
        </v-card-title>
        <v-divider />
        <v-card-text class="list-dialog__body">
          <div v-if="responsablesRows.length" class="responsible-list">
            <div v-for="row in responsablesRows" :key="row.label">
              <span>{{ row.label }}</span
              ><strong>{{ formatNumber(row.hours) }} h</strong>
            </div>
          </div>
          <p v-else class="muted-empty">
            No hay horas registradas para esta orden.
          </p>
        </v-card-text>
      </v-card>
    </v-dialog>

    <v-dialog v-model="listaDialog" max-width="560" scrollable>
      <v-card rounded="xl" class="list-dialog">
        <v-card-title class="dialog-header">
          <v-btn
            v-if="canGoBackModal"
            icon="mdi-arrow-left"
            variant="text"
            class="dialog-header__nav"
            aria-label="Volver a la pantalla anterior"
            @click="goBackModal('lista')"
          />
          <div class="dialog-header__copy">
            <span>{{ listaTitulo }}</span
            ><strong>{{ listaSubtitulo || listaTitulo }}</strong
            ><small>{{ listaItems.length }} registros</small>
          </div>
          <v-btn
            icon="mdi-close"
            variant="text"
            class="dialog-header__nav"
            aria-label="Cerrar listado"
            @click="closeModal('lista')"
          />
        </v-card-title>
        <v-divider />
        <v-card-text class="list-dialog__body">
          <div v-if="listaItems.length" class="responsible-list">
            <div
              v-for="(entry, index) in listaItems"
              :key="`${entry}-${index}`"
            >
              <span>{{ entry }}</span>
            </div>
          </div>
          <p v-else class="muted-empty">No hay registros para mostrar.</p>
        </v-card-text>
      </v-card>
    </v-dialog>

    <v-dialog v-model="ordenesDialog" max-width="780" scrollable>
      <v-card rounded="xl" class="list-dialog">
        <v-card-title class="dialog-header">
          <v-btn
            v-if="canGoBackModal"
            icon="mdi-arrow-left"
            variant="text"
            class="dialog-header__nav"
            aria-label="Volver a la pantalla anterior"
            @click="goBackModal('ordenes')"
          />
          <div class="dialog-header__copy">
            <span>Órdenes de trabajo</span
            ><strong>{{ ordenesSubtitulo }}</strong
            ><small
              >{{ ordenesRows.length }} órdenes · toca el número para ver el
              informe</small
            >
          </div>
          <v-btn
            icon="mdi-close"
            variant="text"
            class="dialog-header__nav"
            aria-label="Cerrar listado"
            @click="closeModal('ordenes')"
          />
        </v-card-title>
        <v-divider />
        <v-card-text class="list-dialog__body">
          <v-table
            v-if="ordenesRows.length"
            density="compact"
            class="ordenes-table"
          >
            <thead>
              <tr>
                <th>N.º de orden</th>
                <th>Equipo</th>
                <th>Tipo</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="(orden, index) in ordenesRows"
                :key="`${orden.work_order_code}-${index}`"
              >
                <td>
                  <button
                    v-if="orden.work_order_id"
                    type="button"
                    class="order-link"
                    @click="openOrderFromDetalle(orden)"
                  >
                    {{ orden.work_order_code || "Sin código" }}
                  </button>
                  <span v-else>{{
                    orden.work_order_code || "Sin código"
                  }}</span>
                </td>
                <td>{{ orden.equipment_name || "Sin equipo" }}</td>
                <td>{{ orden.maintenance_kind_label || "Sin definir" }}</td>
              </tr>
            </tbody>
          </v-table>
          <p v-else class="muted-empty">No hay órdenes para mostrar.</p>
        </v-card-text>
      </v-card>
    </v-dialog>

    <v-dialog v-model="pdfDialog" max-width="1000" scrollable>
      <v-card rounded="xl" class="list-dialog">
        <v-card-title class="dialog-header">
          <div class="dialog-header__copy">
            <span>Informe en PDF</span
            ><strong>{{ orderCode(selectedOrder || {}) }}</strong
            ><small>Revisa el informe antes de descargarlo</small>
          </div>
          <v-btn
            icon="mdi-close"
            variant="text"
            class="dialog-header__nav"
            aria-label="Cerrar previsualización"
            @click="closePdfPreview"
          />
          <div class="dialog-header__cta">
            <v-btn
              variant="tonal"
              color="primary"
              prepend-icon="mdi-download"
              :disabled="pdfLoading"
              @click="downloadCanonicalPdf"
              >Descargar PDF</v-btn
            >
          </div>
        </v-card-title>
        <v-divider />
        <v-card-text class="pdf-preview__body">
          <div v-if="pdfLoading" class="detail-loading">
            <v-progress-circular indeterminate color="primary" />Generando el
            informe...
          </div>
          <v-alert
            v-else-if="pdfError"
            type="warning"
            variant="tonal"
            rounded="xl"
            :text="pdfError"
          />
          <iframe
            v-else-if="pdfUrl"
            :src="pdfUrl"
            title="Informe de la orden de trabajo"
            class="pdf-preview__frame"
          />
        </v-card-text>
      </v-card>
    </v-dialog>

    <ReportPreviewDialogs :preview="sectionPreview" />
  </div>
</template>

<script setup lang="ts">
import {
  buildOilFinancialReport,
  oilInventoryLines,
  oilReconciliation as buildOilReconciliation,
  summarizeOilByGenerator,
  filterOilControlRows,
  oilProcedureHourOptions,
  type OilInventory,
  type OilReportSection,
} from "@/app/utils/oil-consumption-report";
import { buildMaintenanceFinancialReport, type MaintenanceFinancialSection } from "@/app/utils/maintenance-cost-financial-report";
import { useBranchScopeStore } from "@/app/stores/branch-scope.store";
import { fetchCanonicalWorkOrderReport } from "@/app/utils/canonical-work-order-report";
import {
  buildReportPdfBlob,
  type ReportChart,
  type ReportRowKind,
} from "@/app/utils/maintenance-intelligence-reports";
import { buildPrimingCentralOptions, filterPrimingRows } from "@/app/utils/priming-central-filter";
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { buildOilControlSummary } from "@/app/utils/oil-control-summary";
import { workOrderWorkedHours } from "@/app/utils/work-order-hours";
import { workOrderOpenDays, formatWorkOrderOpenDays } from "@/app/utils/project-work-order-metrics";
import { resolveWorkOrderReportActors } from "@/app/utils/work-order-audit";
import { useTheme } from "vuetify";
import { api } from "@/app/http/api";
import EChart from "@/components/charts/EChart.vue";
import KpiCardRail from "@/components/dashboard/KpiCardRail.vue";
import KpiInsightCard from "@/components/dashboard/KpiInsightCard.vue";
import InventoryRotationDetail from "@/components/dashboard/InventoryRotationDetail.vue";
import { loadInventoryRotation, type RotationRange, type RotationSnapshot } from "@/app/utils/inventory-rotation";
import OilChangeForecastDetail from "@/components/dashboard/OilChangeForecastDetail.vue";
import { forecastRange, forecastTotals, loadOilForecast, type ForecastSnapshot } from "@/app/utils/oil-change-forecast";
import SectionExportButtons from "@/components/ui/SectionExportButtons.vue";
import ReportPreviewDialogs from "@/components/ui/ReportPreviewDialogs.vue";
import { useReportPreview } from "@/app/utils/report-preview";
import { chartBase, chartStatus, seriesColor } from "@/app/config/chart-theme";
import { resolveMotionElement, useRevealMotion } from "@/app/motion";
import { useAuthStore } from "@/app/stores/auth.store";
import { useMenuStore } from "@/app/stores/menu.store";
import {
  currentDateInputValue,
  formatDateOnly as formatAppDateOnly,
  formatDateTime as formatAppDateTime,
} from "@/app/utils/date-time";
import {
  resolveEquipmentBrand,
  resolveEquipmentModel,
} from "@/app/utils/equipment-display";
import { getPermissionsForAnyComponent } from "@/app/utils/menu-permissions";
import { listAllPages } from "@/app/utils/list-all-pages";
import { DEFAULT_CONTEXT_CACHE_TTL_MS } from "@/app/utils/request-cache";
import {
  formatCountForDisplay,
  formatCurrencyForDisplay,
  formatHorometerForDisplay,
  formatNumberForDisplay,
  formatWorkedDuration,
} from "@/app/utils/number-format";
import {
  buildSectionReport,
  type SectionReportColumn,
} from "@/app/utils/section-report";
import {
  canViewMaterialCosts,
  isGeneralManager,
  isSuperAdministrator,
} from "@/app/utils/role-access";

type AnyRow = Record<string, any>;
type StatusKey =
  | "planned"
  | "open"
  | "in_progress"
  | "review"
  | "closed"
  | "annulled";
type SectionWorkspaceKey =
  | "orders"
  | "oil"
  | "oil-forecast"
  | "priming"
  | "inventory"
  | "rotation"
  | "system"
  | "maintenance-cost";
const auth = useAuthStore();
const canViewCosts = computed(() => canViewMaterialCosts(auth.user));
const menuStore = useMenuStore();
const theme = useTheme();

/**
 * Este tablero absorbio "Reportes del sistema", que vivia en un modulo aparte y
 * llego a tener dos entradas de menu distintas ("Reporte Gerencial" y "Reporte
 * Sistema") apuntando ambas a `reportes-sistema`.
 *
 * La busqueda es por `urlComponent`, nunca por el nombre visible del menu, asi
 * que aqui solo tienen sentido los dos componentes. Los permisos ya se
 * consolidaron sobre `dashboard-gerencia`; `reportes-sistema` queda como red de
 * seguridad por si alguna asignacion vieja sobrevive.
 */
const managerPerms = computed(() =>
  getPermissionsForAnyComponent(menuStore.tree, [
    "dashboard-gerencia",
    "reportes-sistema",
  ]),
);
const canAccess = computed(
  () =>
    import.meta.env.DEV ||
    managerPerms.value.isReaded ||
    isGeneralManager(auth.user) ||
    isSuperAdministrator(auth.user),
);
const today = currentDateInputValue();
const startDate = ref(`${today.slice(0, 7)}-01`);
const endDate = ref(today);
const loading = ref(false);
const inventoryLoading = ref(false);
const error = ref<string | null>(null);
const orders = ref<AnyRow[]>([]);
const activeStatus = ref<StatusKey>("open");
const orderSearch = ref("");
const inventorySearch = ref("");
const inventoryRows = ref<AnyRow[]>([]);
const inventoryPage = ref(1);
const inventoryItemsPerPage = ref(10);
const inventoryTotalItems = ref(0);
const inventoryEquipmentId = ref<string | null>(null);
const inventoryTotals = ref<AnyRow>({
  materiales: 0,
  movimientos: 0,
  entradas: 0,
  salidas: 0,
  costo_entradas: 0,
  costo_salidas: 0,
  costo_total: 0,
});
const generationEquipments = ref<AnyRow[]>([]);
const controlRows = ref<AnyRow[]>([]);
const controlError = ref<string | null>(null);
const controlEquipments = ref<AnyRow[]>([]);
const controlInventory = ref<OilInventory | null>(null);
const controlScope = ref("all");
const controlEquipmentId = ref<string | null>(null);
const controlBrand = ref<string | null>(null);
const controlProcedureHours = ref<number | null>(null);
const controlHasDetailFilters = computed(() => Boolean(controlEquipmentId.value || controlBrand.value || controlProcedureHours.value || controlScope.value !== "all" || controlStatus.value !== "all" || primingCentral.value));
const oilExportSection = ref<OilReportSection>("generators");
const controlProcedureHourOptions = computed(() => oilProcedureHourOptions(controlRows.value));
const OIL_EXPORT_SECTIONS = computed(() => [
  { title: "Consumo por generador", value: "generators" },
  { title: "Detalle por OT", value: "orders" },
  { title: "Movimiento de inventario", value: "inventory" },
  { title: "Conciliación con bodega", value: "reconciliation" },
  { title: "Informe completo", value: "all" },
].filter(option => !controlHasDetailFilters.value || !["inventory", "reconciliation"].includes(option.value)));
const controlBrandOptions = computed(() => [...new Set([
  "CATERPILLAR", "MTU", "CUMMINS",
  ...controlRows.value.map(row => String(row.equipment_brand_name || "").trim().toUpperCase()).filter(Boolean),
])].sort((a, b) => a.localeCompare(b, "es")));
/**
 * Estado de la OT, pedido por Gerencia junto a fechas, central, equipo y tipo:
 * el costo cerrado del período se lee con las OT cerradas, y las abiertas
 * muestran lo que todavía se está consumiendo.
 */
const controlStatus = ref<"all" | "closed" | "open">("all");
const CONTROL_STATUS_OPTIONS = [
  { title: "Todos los estados", value: "all" },
  { title: "Solo OT cerradas", value: "closed" },
  { title: "OT abiertas o en proceso", value: "open" },
];
const branchScope = useBranchScopeStore();
const oilForecastRange = ref(forecastRange(today, "1-mes"));
const oilForecastCentral = ref<string | null>(null);
const oilForecast = ref<ForecastSnapshot | null>(null);
const oilForecastLoading = ref(false);
const oilForecastFailed = ref(false);
const oilForecastRangeLabel = computed(() =>
  [oilForecastRange.value.desde, oilForecastRange.value.hasta].map(value => formatAppDateOnly(value)).join(" – "),
);
const oilForecastTotal = computed(() => forecastTotals(oilForecast.value?.filas ?? []));
const oilForecastValue = computed(() => !oilForecast.value ||
  (oilForecastTotal.value.cambios > 0 && oilForecastTotal.value.sinGalones === oilForecastTotal.value.cambios)
  ? "—" : formatNumberForDisplay(oilForecastTotal.value.galones),
);
const oilForecastSummaryLabel = computed(() => oilForecast.value
  ? [formatCountForDisplay(oilForecastTotal.value.cambios) + " cambios", oilForecastRangeLabel.value].join(" · ")
  : oilForecastRangeLabel.value,
);
const oilForecastPoints = computed(() => {
  const totals = new Map<string, { key: string; label: string; value: number }>();
  for (const row of oilForecast.value?.filas ?? []) {
    if (row.galones_estimados == null || row.galones_estimados <= 0) continue;
    const key = row.central_id ?? "sin-central";
    const point = totals.get(key) ?? { key, label: row.central, value: 0 };
    point.value += row.galones_estimados;
    totals.set(key, point);
  }
  return [...totals.values()].sort((a, b) => b.value - a.value).slice(0, 5)
    .map(point => ({ ...point, valueLabel: formatNumberForDisplay(point.value) + " gal" }));
});
watch(
  [oilForecastRange, () => branchScope.effectiveSelectedSucursalId, canAccess],
  async ([range, , access], _, onCleanup) => {
    oilForecast.value = null;
    oilForecastFailed.value = false;
    oilForecastLoading.value = false;
    if (!access) return;
    const request = new AbortController();
    onCleanup(() => request.abort());
    oilForecastLoading.value = true;
    try {
      const result = await loadOilForecast(range, request.signal);
      if (!request.signal.aborted) oilForecast.value = result;
    } catch {
      if (!request.signal.aborted) oilForecastFailed.value = true;
    } finally {
      if (!request.signal.aborted) oilForecastLoading.value = false;
    }
  },
  { immediate: true },
);
const rotationRange = ref<RotationRange>({ desde: startDate.value, hasta: endDate.value });
const rotationRangeLabel = computed(() =>
  [rotationRange.value.desde, rotationRange.value.hasta].map(value => formatAppDateOnly(value)).join(" – "),
);
const rotationSummary = ref<RotationSnapshot | null>(null);
const rotationWarehouseId = ref<string | null>(null);
const rotationLoading = ref(false);
const rotationError = ref(false);
const rotationHighCount = computed(() =>
  (rotationSummary.value?.bodegas ?? []).reduce((sum, warehouse) => sum + warehouse.alta_rotacion, 0),
);
const rotationWarehousePoints = computed(() => (rotationSummary.value?.bodegas ?? [])
  .filter(warehouse => warehouse.alta_rotacion > 0)
  .sort((a, b) => b.alta_rotacion - a.alta_rotacion)
  .slice(0, 5)
  .map(warehouse => ({
    key: warehouse.bodega_id,
    label: warehouse.codigo,
    tooltipLabel: [warehouse.codigo, warehouse.nombre].join(" · "),
    value: warehouse.alta_rotacion,
    valueLabel: formatCountForDisplay(warehouse.alta_rotacion),
  })),
);
watch(
  [rotationRange, () => branchScope.effectiveSelectedSucursalId, canAccess],
  async ([range, , access], _, onCleanup) => {
    rotationSummary.value = null;
    rotationError.value = false;
    rotationLoading.value = false;
    if (!access || !range.desde || !range.hasta || range.desde > range.hasta) return;
    const request = new AbortController();
    onCleanup(() => request.abort());
    rotationLoading.value = true;
    try {
      const result = await loadInventoryRotation(range, false, request.signal);
      if (!request.signal.aborted) rotationSummary.value = result;
    } catch {
      if (!request.signal.aborted) rotationError.value = true;
    } finally {
      if (!request.signal.aborted) rotationLoading.value = false;
    }
  },
  { immediate: true },
);
const controlEquipmentOptions = computed(() => controlEquipments.value.map(row => ({ value: String(row.id), title: [row.codigo, row.nombre].filter(Boolean).join(" - ") })));
const controlFilterLabel = computed(() => [
  rangeLabel.value,
  `Central: ${branchScope.selectedLabel || "Todas"}`,
  controlScope.value === "cebado" ? "Solo OT de cebado" : "Todos los tipos de OT",
  controlEquipmentOptions.value.find(row => row.value === controlEquipmentId.value)?.title || "Todos los equipos",
  CONTROL_STATUS_OPTIONS.find(option => option.value === controlStatus.value)?.title || "",
  primingCentral.value || "",
  controlBrand.value ? `Marca: ${controlBrand.value}` : "",
  controlProcedureHours.value ? `Procedimiento MPG: ${controlProcedureHours.value} h` : "",
].filter(Boolean).join(" · "));
const primingLocations = ref<AnyRow[]>([]);
const primingCentral = ref<string | null>(null);
watch(controlHasDetailFilters, filtered => { if (filtered && ["inventory", "reconciliation"].includes(oilExportSection.value)) oilExportSection.value = "orders"; });

const primingCentralOptions = computed(() => buildPrimingCentralOptions(primingLocations.value, controlRows.value));
const statusFilteredControlRows = computed(() => controlStatus.value === "all"
  ? controlRows.value
  : controlRows.value.filter(row => (String(row.work_order_status || "").toUpperCase() === "CLOSED") === (controlStatus.value === "closed")));
const oilReport = computed(() => {
  const rows = filterOilControlRows(filterPrimingRows(statusFilteredControlRows.value, primingCentral.value),
    { brand: controlBrand.value, hours: controlProcedureHours.value });
  const equipmentIds = new Set(rows.map(row => String(row.equipment_id)));
  const equipments = filterPrimingRows(controlEquipments.value.filter(row =>
    (!controlEquipmentId.value || String(row.id) === controlEquipmentId.value)
    && (!controlBrand.value || String(row.equipment_brand_name || "").trim().toUpperCase() === controlBrand.value)
    && (!controlProcedureHours.value || equipmentIds.has(String(row.id)))), primingCentral.value);
  return buildOilControlSummary(rows, equipments, endDate.value);
});
const rawPrimingRows = computed(() => oilReport.value.priming);
const primingRows = computed(() => filterPrimingRows(rawPrimingRows.value, primingCentral.value));
const primingLoading = ref(false);
const primingDetailDialog = ref(false);
const primingDetailLoading = ref(false);
const primingDetailEquipment = ref<AnyRow | null>(null);
const primingDetailRows = ref<AnyRow[]>([]);
const equipmentCatalog = ref<AnyRow[]>([]);
const ordersDialog = ref(false);
const equipmentDialog = ref(false);
const selectedEquipment = ref<AnyRow | null>(null);
const detailDialog = ref(false);
const detailLoading = ref(false);
const detailError = ref<string | null>(null);
const selectedOrder = ref<AnyRow | null>(null);
const detailHeader = ref<AnyRow>({});
const detailTasks = ref<AnyRow[]>([]);
const detailConsumptions = ref<AnyRow[]>([]);
const detailIssues = ref<AnyRow[]>([]);
const detailScraps = ref<AnyRow[]>([]);
const detailHistory = ref<AnyRow[]>([]);
const detailWorkedHours = computed(() => workOrderWorkedHours(detailHeader.value, detailHistory.value));
const sectionWorkspace = ref<SectionWorkspaceKey | null>(null);
const sectionWorkspaceOpen = computed({
  get: () => sectionWorkspace.value !== null,
  set: (open: boolean) => {
    if (!open) sectionWorkspace.value = null;
  },
});
const SECTION_WORKSPACES: Record<SectionWorkspaceKey, { title: string }> = {
  orders: { title: "Órdenes de trabajo" },
  oil: { title: "Control de cebado y aceite" },
  "oil-forecast": { title: "Proyección de cambios de aceite" },
  priming: { title: "Control de cebado y aceite" },
  inventory: { title: "Inventario del período" },
  rotation: { title: "Rotación de inventario por bodega" },
  system: { title: "Reportes del sistema" },
  "maintenance-cost": { title: "Costo de mantenimiento" },
};
const activeSectionWorkspace = computed(
  () =>
    SECTION_WORKSPACES[sectionWorkspace.value ?? "orders"] ??
    SECTION_WORKSPACES.orders,
);
const workspaceRangeLabel = computed(() => {
  if (sectionWorkspace.value === "oil-forecast") return oilForecastRangeLabel.value;
  if (sectionWorkspace.value === "rotation") return rotationRangeLabel.value;
  return rangeLabel.value;
});

function openSectionWorkspace(section: SectionWorkspaceKey) {
  if (section === "maintenance-cost" && !canViewCosts.value) return;
  sectionWorkspace.value = section;
}

function closeSectionWorkspace() {
  sectionWorkspace.value = null;
}

function openRotation(warehouseId?: string) {
  rotationWarehouseId.value = warehouseId ?? null;
  openSectionWorkspace("rotation");
}

function openOilForecast(centralId?: string) {
  oilForecastCentral.value = centralId ?? null;
  openSectionWorkspace("oil-forecast");
}

const inventoryHeaders = computed(() => [
  { title: "Material", key: "material_label" },
  {
    title: "Stock Inicial",
    key: "stock_inicial",
    align: "end" as const,
  },
  { title: "Ingresó", key: "entradas", align: "end" as const },
  { title: "Salió", key: "salidas", align: "end" as const },
  {
    title: "Stock Final",
    key: "stock_final",
    align: "end" as const,
  },
  ...(canViewCosts.value
    ? [{ title: "Costo por ítem", key: "costo_unitario", align: "end" as const }]
    : []),
]);

/**
 * Visor aparte del PDF del informe: cada seccion exporta lo que muestra, con
 * las mismas columnas y filas que estan en pantalla.
 */
const sectionPreview = useReportPreview({
  title: "Previsualización de la sección",
});
/**
 * Las dos exportaciones del control (la sección y la tarjeta del resumen) y la
 * del Dashboard Administración arman el mismo reporte operativo-financiero.
 */
async function loadOilExportReport() {
  if (invalidDateRange.value) throw new Error("Revisa el rango de fechas.");
  if (primingLoading.value) throw new Error("Espera a que termine de actualizar el control.");
  return buildOilFinancialReport({
    rows: oilWorkOrders.value,
    inventory: controlHasDetailFilters.value ? null : controlInventory.value,
    filtersLabel: controlFilterLabel.value,
    fileName: `gerencia_cebado_aceite_${startDate.value}_${endDate.value}`,
    showCosts: canViewCosts.value,
    section: oilExportSection.value,
    showMpgHorometers: Boolean(controlProcedureHours.value),
  });
}
const loadPrimingExportReport = loadOilExportReport;

/** Consumo y costo por generador, con su fila de total, para la pantalla. */
const oilFinancial = computed(() => summarizeOilByGenerator(oilWorkOrders.value));
const oilInventoryRows = computed(() => oilInventoryLines(controlHasDetailFilters.value ? null : controlInventory.value));
const oilGeneratorHeaders = computed(() => [
  { title: "Equipo", key: "equipo" },
  ...(controlProcedureHours.value ? [{ title: "Horómetros MPG: inicial / final (h)", key: "horometros_mpg" }] : []),
  { title: "Horas trabajadas cebado", key: "horas_cebado", align: "end" as const },
  { title: "Aceite cebado (gal)", key: "gal_cebado", align: "end" as const },
  ...(canViewCosts.value ? [{ title: "Costo cebado", key: "costo_cebado", align: "end" as const }] : []),
  { title: "OT MPG", key: "ot_mpg", align: "end" as const },
  { title: "Aceite MPG (gal)", key: "gal_mpg", align: "end" as const },
  ...(canViewCosts.value ? [{ title: "Costo MPG", key: "costo_mpg", align: "end" as const }] : []),
  { title: "Total aceite (gal)", key: "gal_total", align: "end" as const },
  ...(canViewCosts.value ? [{ title: "Total costo aceite", key: "costo_total", align: "end" as const }] : []),
]);
function oilGeneratorCell(row: AnyRow, key: string) {
  if (key === "equipo" || key === "horometros_mpg") return row[key];
  if (key === "horas_cebado") return formatWorkedDuration(row.horas_cebado, { empty: "00:00:00" });
  if (key.startsWith("ot_")) return formatCount(row[key]);
  if (key.startsWith("costo_")) return formatCurrency(row[key]);
  return formatNumber(row[key]);
}
const oilGeneratorDisplayRows = computed(() =>
  oilFinancial.value.generators.map((row) => Object.fromEntries(
    oilGeneratorHeaders.value.map((header) => [header.key, oilGeneratorCell(row, header.key)]),
  )),
);
/** Galones de las OT frente a lo que salió de bodega en el mismo período. */
const oilReconciliation = computed(() =>
  buildOilReconciliation(
    oilFinancial.value.total.gal_total,
    oilFinancial.value.total.costo_total,
    controlHasDetailFilters.value ? null : controlInventory.value,
  ),
);
const inventoryExportColumns = computed(() =>
  inventoryHeaders.value.map((header: any) => ({
    key: String(header.key),
    title: String(header.title || header.key),
  })),
);

/**
 * Filas del reporte de inventario.
 *
 * La columna del material se llama `material_label`, pero eso no es un campo
 * de la fila: la pantalla lo compone con `materialLabel()` a partir del codigo,
 * el nombre y la descripcion. El reporte leia la clave tal cual y salia en
 * blanco -- numeros correctos y la primera columna vacia. Aqui se materializa
 * antes de exportar.
 */
const inventoryReportRows = computed(() =>
  inventoryRows.value.map((row: AnyRow) => ({
    ...row,
    material_label: materialLabel(row),
  })),
);

/**
 * Inventario del período completo para exportar.
 *
 * La tabla pagina en el servidor (10 materiales por página) y el PDF tomaba
 * solo la página visible: salía una hoja y sin el costo total, aunque en
 * pantalla había más materiales. Aquí se recorren todas las páginas con los
 * mismos filtros y el reporte cierra con la fila de totales del servidor.
 */
async function loadInventoryExportReport() {
  if (invalidDateRange.value) throw new Error("Revisa el rango de fechas.");
  const groups: AnyRow[] = [];
  let totals: AnyRow = inventoryTotals.value;
  for (let page = 1; page <= 100; page += 1) {
    const { data } = await api.get("/kpi_inventory/kardex/resumen-material", {
      params: {
        desde: startDate.value,
        hasta: endDate.value,
        search: inventorySearch.value.trim() || undefined,
        equipment_id: inventoryEquipmentId.value || undefined,
        page,
        limit: 1000,
      },
    });
    const payload = unwrap(data);
    const pageRows: AnyRow[] = Array.isArray(payload?.groups) ? payload.groups : [];
    groups.push(...pageRows);
    totals = payload?.totals || totals;
    if (!pageRows.length || page >= Number(payload?.pagination?.totalPages || 1)) break;
  }
  const costs = canViewCosts.value;
  const rows = groups.map((row) => ({
    material: materialLabel(row),
    unidad: row.unidad_label || "",
    stock_inicial: Number(row.stock_inicial || 0),
    entradas: Number(row.entradas || 0),
    salidas: Number(row.salidas || 0),
    stock_final: Number(row.stock_final || 0),
    ...(costs
      ? {
          costo_unitario: Number(row.costo_unitario || 0),
          costo_entradas: Number(row.costo_entradas || 0),
          costo_salidas: Number(row.costo_salidas || 0),
        }
      : {}),
  }));
  const totalRow = {
    material: `TOTAL · ${formatCount(groups.length)} materiales`,
    entradas: Number(totals?.entradas || 0),
    salidas: Number(totals?.salidas || 0),
    ...(costs
      ? {
          costo_entradas: Number(totals?.costo_entradas || 0),
          costo_salidas: Number(totals?.costo_salidas || 0),
        }
      : {}),
  };
  const equipment = selectedInventoryEquipmentLabel.value;
  return buildSectionReport({
    title: "Inventario del período",
    subtitle: [
      rangeLabel.value,
      `Central: ${branchScope.selectedLabel || "Todas"}`,
      equipment ? `Unidad: ${equipment}` : "",
      inventorySearch.value.trim() ? `Búsqueda: ${inventorySearch.value.trim()}` : "",
    ].filter(Boolean).join(" · "),
    fileName: `gerencia_inventario_${startDate.value}_${endDate.value}`,
    sheetName: "Inventario del período",
    orientation: "landscape",
    // Resumen, gráfico y tabla seguidos: sin esto la primera hoja quedaba con
    // solo las cifras y el gráfico iba solo en otra.
    compactPdf: true,
    columns: [
      { key: "material", title: "Material", width: 40 },
      { key: "unidad", title: "Unidad", width: 10 },
      { key: "stock_inicial", title: "Stock inicial", format: "number", width: 11 },
      { key: "entradas", title: "Ingresó", format: "number", width: 11 },
      { key: "salidas", title: "Salió", format: "number", width: 11 },
      { key: "stock_final", title: "Stock final", format: "number", width: 11 },
      ...(costs
        ? ([
            { key: "costo_unitario", title: "Costo por ítem", format: "currency", width: 12 },
            { key: "costo_entradas", title: "Valor ingresado", format: "currency", width: 13 },
            { key: "costo_salidas", title: "Valor salido", format: "currency", width: 13 },
          ] as SectionReportColumn[])
        : []),
    ],
    rows: [...rows, totalRow],
    rowKinds: [...rows.map(() => null), "total"],
    summary: [
      { label: "Materiales", value: formatCount(groups.length) },
      { label: "Movimientos", value: formatCount(totals?.movimientos || 0) },
      { label: "Ingresó", value: formatNumber(totals?.entradas || 0) },
      { label: "Salió", value: formatNumber(totals?.salidas || 0) },
      ...(costs
        ? [
            { label: "Valor ingresado", value: formatCurrency(totals?.costo_entradas || 0) },
            { label: "Valor salido", value: formatCurrency(totals?.costo_salidas || 0) },
            { label: "Gasto total", value: formatCurrency(totals?.costo_total || 0) },
          ]
        : []),
    ],
    charts: [
      {
        title: "Entradas y salidas del Kardex",
        type: "bar",
        unit: "cantidad",
        heightScale: 0.6,
        points: reportChartPoints(inventoryFlowPoints.value),
      },
    ],
    note: costs
      ? "Gasto total = valor ingresado + valor salido del período, igual que en pantalla. Las cantidades suman unidades de medida distintas: léalas por material."
      : "Las cantidades suman unidades de medida distintas: léalas por material.",
  });
}

/**
 * Cabeceras del control de cebado.
 *
 * "Galones periodo", "Semana" y "Mes" no decian de que hablaban: se leia una
 * columna de numeros sin unidad. Ahora cada una dice que mide y en que unidad.
 * Se agregan el horometro con el que la maquina llego al primer cebado del
 * periodo y con el que quedo tras el ultimo, que es lo que permite leer el
 * consumo contra el recorrido.
 */
const primingHeaders = computed(() => [
  { title: "Equipo", key: "equipo_nombre" },
  { title: "Central / ubicación", key: "central" },
  { title: "Total galones", key: "galones_periodo", align: "end" as const },
  { title: "Órdenes", key: "ots_cebado", align: "end" as const },
  { title: "Reserva", key: "es_reserva" },
  { title: "Gal x Semana", key: "galones_semana", align: "end" as const },
  { title: "Gal x Mes", key: "galones_mes", align: "end" as const },
  ...(controlScope.value === "cebado" ? [{ title: "Horas trabajadas (hh:mm:ss)", key: "horas_trabajadas", align: "end" as const }] : [
    { title: "Horómetro inicial (h)", key: "horometro_inicial", align: "end" as const },
    { title: "Horómetro final (h)", key: "horometro_final", align: "end" as const },
  ]),
  ...(canViewCosts.value ? [{ title: "Costo aceite", key: "costo_aceite", align: "end" as const }] : []),
  { title: "Mayor orden", key: "galones_max_orden", align: "end" as const },
  { title: "Órdenes por nivel", key: "niveles", sortable: false },
  { title: "", key: "acciones", sortable: false, align: "end" as const },
]);

const controlOrderHeaders = computed(() => [
  { title: "OT", key: "work_order_code" }, { title: "Fecha salida bodega", key: "fecha_salida" },
  { title: "Inicio en OT", key: "fecha_ot" },
  { title: "Equipo", key: "equipment_name" }, { title: "Reserva", key: "es_reserva" },
  { title: "Tipo", key: "maintenance_kind_label" },
  { title: "Marca", key: "equipment_brand_name" },
  { title: "Procedimiento MPG (h)", key: "procedimiento_horas", align: "end" as const },
  ...(controlScope.value === "cebado" ? [] : [
    { title: "Horómetro inicial", key: "horometro_inicial" }, { title: "Horómetro final", key: "horometro_final" },
  ]),
  { title: "Horas trabajadas cebado (hh:mm:ss)", key: "horas_trabajadas" },
  { title: "Aceite consumido", key: "cantidad" }, { title: "Control", key: "semaforo" },
  ...(canViewCosts.value ? [{ title: "Costo aceite", key: "subtotal" }] : []),
  ...(oilWorkOrders.value.some((row: AnyRow) => row?.observacion)
    ? [{ title: "Observación", key: "observacion", sortable: false }]
    : []),
]);
function primingSemaforoColor(value: AnyRow) { return value?.nivel === 'ROJO' ? 'error' : value?.nivel === 'AMARILLO' ? 'warning' : 'success'; }

const primingDetailHeaders = computed(() => {
  const headers: AnyRow[] = [
    { title: "Orden", key: "orden" },
    { title: "Fecha", key: "fecha" },
    { title: "Producto", key: "producto" },
    ...(primingDetailRows.value.some(row => row.maintenance_kind !== 'CEBADO') ? [{
      title: "Horómetro anterior",
      key: "horometro_anterior",
      align: "end" as const,
    },
    {
      title: "Horómetro final",
      key: "horometro_actual",
      align: "end" as const,
    }] : []),
    ...(primingDetailRows.value.some(row => row.maintenance_kind === 'CEBADO') ? [{ title: "Horas trabajadas cebado (hh:mm:ss)", key: "horas_trabajadas", align: "end" as const }] : []),
    { title: "Galones", key: "galones", align: "end" as const },
    { title: "Tendencia", key: "tendencia" },
    { title: "Nivel", key: "semaforo" },
  ];
  if (canViewCosts.value && primingDetailRows.value.some((item) => "costo" in item)) {
    headers.push({ title: "Costo", key: "costo", align: "end" as const });
  }
  return headers;
});

/**
 * Columnas del consolidado que se exporta desde la modal del equipo.
 *
 * Se aplanan tendencia y semaforo: en pantalla son un icono y un distintivo de
 * color, y en papel tienen que ser texto o salen en blanco.
 *
 * Anchos explicitos: sin ellos el generador reparte por el largo del
 * encabezado, y "Horóm. del cebado" se llevaba el doble que el producto, que
 * es el texto largo de la fila y salia partido en tres renglones.
 */
const primingDetailExportColumns = computed(() => {
  const columnas: SectionReportColumn[] = [
    { key: "orden", title: "Orden", width: 11 },
    { key: "fecha", title: "Fecha", width: 11 },
    { key: "producto", title: "Producto", width: 30 },
    ...(primingDetailRows.value.some(row => row.maintenance_kind !== 'CEBADO') ? [
      { key: "horometro_anterior", title: "Horóm. anterior", format: "horometer" as const, width: 12 },
      { key: "horometro_actual", title: "Horóm. final", format: "horometer" as const, width: 12 },
    ] : []),
    ...(primingDetailRows.value.some(row => row.maintenance_kind === 'CEBADO') ? [{ key: "horas_trabajadas", title: "Horas trabajadas cebado (hh:mm:ss)", format: "text" as const, width: 12 }] : []),
    { key: "galones", title: "Galones", format: "number", width: 9 },
    { key: "tendencia", title: "Tendencia", width: 11 },
    { key: "nivel", title: "Nivel", width: 13 },
  ];
  if (canViewCosts.value && primingDetailRows.value.some((item) => "costo" in item)) {
    columnas.push({ key: "costo", title: "Costo", format: "currency", width: 10 });
  }
  return columnas;
});

/**
 * Los horometros viajan como numero, no como el texto de la pantalla. La
 * columna es de tipo horometro y el generador le da el formato: si recibe
 * "23.266 h" no lo puede leer como cifra y el PDF salia con la columna en
 * blanco, aunque la modal si los mostraba.
 */
const primingDetailExportRows = computed(() => {
  const filas = primingDetailRows.value.map((row: AnyRow) => ({
    orden: row?.orden || "",
    fecha: formatShortDate(row?.fecha),
    producto: row?.producto || "",
    horometro_anterior: row?.horometro_anterior ?? null,
    horometro_actual: row?.horometro_actual ?? null,
    horas_trabajadas: row.maintenance_kind === 'CEBADO' ? formatWorkedDuration(row.horas_trabajadas, { empty: '' }) : '',
    galones: Number(row?.galones || 0),
    tendencia:
      row?.tendencia && row.tendencia !== "SIN_REFERENCIA"
        ? primingTrendLabel(row.tendencia)
        : "Primera orden",
    nivel: row?.semaforo?.etiqueta || "",
    ...(canViewCosts.value ? { costo: Number(row?.costo || 0) } : {}),
  }));
  if (!filas.length) return filas;
  return [
    ...filas,
    {
      orden: "TOTAL",
      fecha: "",
      producto: "",
      horometro_anterior: "",
      horometro_actual: "",
      galones: primingDetailTotals.value.galones,
      tendencia: "",
      nivel: "",
      ...(canViewCosts.value ? { costo: primingDetailTotals.value.costo } : {}),
    },
  ];
});

/**
 * Suma de lo que muestra la modal, no solo de la pagina visible de la tabla.
 * La pregunta que se hace quien la abre es cuanto aceite lleva ese equipo en el
 * periodo, y esa cifra no puede depender de en que pagina de la tabla este.
 */
const primingDetailTotals = computed(() => ({
  galones: primingDetailRows.value.reduce(
    (acc, row) => acc + Number(row?.galones || 0),
    0,
  ),
  costo: primingDetailRows.value.reduce(
    (acc, row) => acc + Number(row?.costo || 0),
    0,
  ),
}));

const primingChartOption = computed(() => {
  if (!primingDetailRows.value.length) return null;
  const base = chartBase(theme.global.current.value.dark);
  return {
    ...base,
    tooltip: { ...base.tooltip, trigger: "item" as const },
    xAxis: {
      ...base.xAxis,
      data: primingDetailRows.value.map((item) => item.orden),
    },
    yAxis: { ...base.yAxis, name: "Galones" },
    series: [
      {
        name: "Galones",
        type: "bar" as const,
        barMaxWidth: 26,
        itemStyle: {
          color: seriesColor(0, theme.global.current.value.dark),
          borderRadius: [4, 4, 0, 0],
        },
        label: {
          show: true,
          position: "top" as const,
          color: base.textStyle.color,
          fontSize: 11,
        },
        data: primingDetailRows.value.map((item) => Number(item.galones || 0)),
      },
    ],
  };
});

function unwrap(payload: any): any {
  return payload?.data?.data ?? payload?.data ?? payload ?? null;
}
function asArray(payload: any): AnyRow[] {
  const value = unwrap(payload);
  if (Array.isArray(value)) return value;
  for (const key of ["items", "rows", "results", "work_orders"])
    if (Array.isArray(value?.[key])) return value[key];
  return [];
}
function normalizeStatus(value: unknown) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toUpperCase();
}
function orderStatus(order: AnyRow): StatusKey {
  const values = [
    order.status_workflow,
    order.status,
    order.approval_action,
    order.valor_json?.approval_action,
  ].map(normalizeStatus);
  const has = (tokens: string[]) => values.some((value) => tokens.includes(value));
  if (
    has([
      "ANNULLED",
      "ANULADA",
      "ANULADO",
      "CANCELLED",
      "CANCELED",
      "CANCELADA",
      "CANCELADO",
      "VOID",
      "VOIDED",
    ])
  )
    return "annulled";
  const status = values[0] || values[1] || "";
  if (
    [
      "REVIEW",
      "IN_REVIEW",
      "IN REVIEW",
      "EN_REVISION",
      "EN REVISION",
      "REVISION",
      "REVISANDO",
    ].includes(status)
  )
    return "review";
  if (
    [
      "IN_PROGRESS",
      "IN PROGRESS",
      "EN_PROCESO",
      "EN PROCESO",
      "PROCESSING",
    ].includes(status)
  )
    return "in_progress";
  if (
    [
      "CLOSED",
      "CERRADA",
      "CERRADO",
      "COMPLETED",
      "FINALIZADA",
      "FINALIZADO",
    ].includes(status)
  )
    return "closed";
  if (
    [
      "PLANNED",
      "PLANIFICADA",
      "PLANIFICADO",
      "SCHEDULED",
      "PROGRAMADA",
      "PROGRAMADO",
    ].includes(status)
  )
    return "planned";
  return "open";
}

const invalidDateRange = computed(
  () => !startDate.value || !endDate.value || startDate.value > endDate.value,
);
const rangeLabel = computed(() => {
  const formatter = new Intl.DateTimeFormat("es-EC", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
  const from = new Date(`${startDate.value}T12:00:00`);
  const to = new Date(`${endDate.value}T12:00:00`);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()))
    return "Rango sin definir";
  return `${formatter.format(from)} al ${formatter.format(to)}`;
});
const groupedOrders = computed<Record<StatusKey, AnyRow[]>>(() => ({
  planned: orders.value.filter((row) => orderStatus(row) === "planned"),
  open: orders.value.filter((row) => orderStatus(row) === "open"),
  in_progress: orders.value.filter((row) => orderStatus(row) === "in_progress"),
  review: orders.value.filter((row) => orderStatus(row) === "review"),
  closed: orders.value.filter((row) => orderStatus(row) === "closed"),
  annulled: orders.value.filter((row) => orderStatus(row) === "annulled"),
}));
const statusCards = computed(() => [
  {
    key: "planned" as const,
    label: "Órdenes planificadas",
    helper: "Trabajo por iniciar",
    icon: "mdi-calendar-clock",
    count: groupedOrders.value.planned.length,
  },
  {
    key: "open" as const,
    label: "Órdenes abiertas",
    helper: "Pendientes de iniciar",
    icon: "mdi-clipboard-text-clock-outline",
    count: groupedOrders.value.open.length,
  },
  {
    key: "in_progress" as const,
    label: "Órdenes en proceso",
    helper: "Trabajo en ejecución",
    icon: "mdi-progress-wrench",
    count: groupedOrders.value.in_progress.length,
  },
  {
    key: "review" as const,
    label: "Órdenes en revisión",
    helper: "Pendientes de aprobación",
    icon: "mdi-clipboard-search-outline",
    count: groupedOrders.value.review.length,
  },
  {
    key: "closed" as const,
    label: "Órdenes cerradas",
    helper: "Trabajo finalizado",
    icon: "mdi-clipboard-check-outline",
    count: groupedOrders.value.closed.length,
  },
  {
    key: "annulled" as const,
    label: "Órdenes anuladas",
    helper: "Órdenes sin efecto",
    icon: "mdi-clipboard-remove-outline",
    count: groupedOrders.value.annulled.length,
  },
]);
const selectedStatusCard = computed(() =>
  statusCards.value.find((status) => status.key === activeStatus.value),
);
const visibleOrders = computed(() => {
  const search = orderSearch.value.trim().toLocaleLowerCase("es");
  const rows = groupedOrders.value[activeStatus.value];
  if (!search) return rows;
  return rows.filter((row) =>
    [orderCode(row), orderTitle(row), equipmentLabel(row)].some((value) =>
      value.toLocaleLowerCase("es").includes(search),
    ),
  );
});
const oilTotals = computed<AnyRow>(() => oilReport.value?.totals ?? {});
const equipmentRows = computed<AnyRow[]>(() =>
  Array.isArray(oilReport.value?.by_equipment)
    ? oilReport.value.by_equipment
    : [],
);
const oilWorkOrders = computed<AnyRow[]>(() =>
  Array.isArray(oilReport.value?.work_orders)
    ? oilReport.value.work_orders
    : [],
);
/**
 * La lista trae ahora TODOS los equipos, tambien los que no consumieron: un
 * equipo en cero es informacion (esta parado, recien entregado o consumiendo
 * por otro lado) y desaparecer de la tabla lo deja fuera del radar. Como eso
 * alarga mucho la seccion, se presenta como informe -- una fila por equipo,
 * con la altura acotada -- y con un filtro para volver a ver solo los que
 * gastaron.
 */
const equipmentListFilter = ref<"todos" | "con-consumo">("todos");
const equipmentWithUsageCount = computed(
  () =>
    equipmentRows.value.filter((row) => Number(row.total_cantidad || 0) > 0)
      .length,
);
const visibleEquipmentRows = computed<AnyRow[]>(() =>
  equipmentListFilter.value === "con-consumo"
    ? equipmentRows.value.filter((row) => Number(row.total_cantidad || 0) > 0)
    : equipmentRows.value,
);

const topOilEquipment = computed<AnyRow | null>(
  () => equipmentRows.value.find(row => Number(row.total_cantidad) > 0) ?? null,
);
/**
 * Consumo por orden, de mayor a menor.
 *
 * El servicio agrupa por orden Y material, asi que una orden que uso dos
 * aceites llega en dos filas; aqui se suma por orden para que la barra y la
 * cifra de cabecera digan cuanto gasto la orden entera.
 */
const oilOrdersRanked = computed<AnyRow[]>(() => {
  const byOrder = new Map<string, AnyRow>();
  for (const row of oilWorkOrders.value) {
    const key = String(row.work_order_id || row.work_order_code || "").trim();
    if (!key) continue;
    const current = byOrder.get(key);
    if (current) {
      current.cantidad += Number(row.cantidad || 0);
      current.subtotal += Number(row.subtotal || 0);
    } else {
      byOrder.set(key, {
        ...row,
        cantidad: Number(row.cantidad || 0),
        subtotal: Number(row.subtotal || 0),
      });
    }
  }
  return [...byOrder.values()]
    .filter((row) => row.cantidad > 0)
    .sort((a, b) => b.cantidad - a.cantidad);
});
const topOilOrder = computed<AnyRow | null>(
  () => oilOrdersRanked.value[0] ?? null,
);
const selectedEquipmentOrders = computed(() => {
  if (!selectedEquipment.value) return [];
  const selectedId = String(
    selectedEquipment.value.equipment_id ||
      selectedEquipment.value.equipo_id ||
      "",
  );
  const selectedLabel = equipmentLabel(selectedEquipment.value);
  return oilWorkOrders.value.filter((row) => {
    const rowId = String(row.equipment_id || row.equipo_id || "");
    return (
      (selectedId && rowId === selectedId) ||
      equipmentLabel(row) === selectedLabel
    );
  });
});
const generationEquipmentOptions = computed(() =>
  generationEquipments.value
    .map((equipment) => ({
      value: String(equipment.id),
      title: equipmentLabel(equipment),
    }))
    .sort((left, right) => left.title.localeCompare(right.title, "es")),
);

const selectedInventoryEquipmentLabel = computed(
  () =>
    generationEquipmentOptions.value.find(
      (item) => item.value === inventoryEquipmentId.value,
    )?.title || "",
);

function isGenerationEquipmentType(type: AnyRow) {
  const normalized = String(type?.nombre || type?.codigo || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase();
  return normalized.includes("GENERACION") || normalized.includes("GENERADOR");
}

function findEquipmentCatalogItem(item: AnyRow) {
  const equipmentId = String(
    item?.equipment_id || item?.equipo_id || "",
  ).trim();
  const directCode = String(
    item?.equipment_codigo ||
      item?.equipo_codigo ||
      item?.equipment_code ||
      item?.codigo ||
      "",
  ).trim();
  const byId = equipmentCatalog.value.find(row => equipmentId && String(row.id) === equipmentId);
  if (byId) return byId;
  return equipmentCatalog.value.find((row) => {
    const rowId = String(row?.id || "").trim();
    const rowCode = String(row?.codigo || "").trim();
    return (
      (equipmentId && rowId === equipmentId) ||
      (directCode && rowCode.toUpperCase() === directCode.toUpperCase())
    );
  });
}

/** El `nombre` del equipo (JC - UG21): como se lo conoce en campo. */
function equipmentName(item: AnyRow, catalogItem = findEquipmentCatalogItem(item)) {
  return String(
    catalogItem?.nombre ||
      item?.equipment_nombre ||
      item?.equipo_nombre ||
      item?.equipment_name ||
      item?.nombre ||
      "",
  ).trim();
}

function equipmentLabel(item: AnyRow) {
  const equipmentId = String(
    item?.equipment_id || item?.equipo_id || "",
  ).trim();
  const catalogItem = findEquipmentCatalogItem(item);
  const name = equipmentName(item, catalogItem);
  if (!name)
    return String(item?.equipment_label || equipmentId || "Sin equipo");
  const source = { ...item, ...catalogItem, nombre: name };
  // Misma identidad que muestran las tablas del reporte:
  // `marca | nombre - modelo (nombre real)`.
  const brand = resolveEquipmentBrand(source);
  const model = resolveEquipmentModel(source);
  const realName = String(
    catalogItem?.nombre_real || item?.equipment_nombre_real || "",
  ).trim();
  const identity = [name, model].filter(Boolean).join(" - ");
  const withBrand = brand ? `${brand} | ${identity}` : identity;
  return realName ? `${withBrand} (${realName})` : withBrand;
}

/**
 * Etiqueta breve para ejes: el nombre de campo (JC - UG21), que es como se
 * conoce la unidad. Antes era el codigo interno (EQ-A00017), que el reporte no
 * muestra en ningun otro lado. La tabla, el tooltip y el PDF conservan el
 * nombre completo.
 */
function equipmentChartLabel(item: AnyRow) {
  return equipmentName(item) || equipmentLabel(item);
}

/**
 * Marca del equipo (MTU, CUMMINS...). Las filas del reporte de sistema no la
 * traen suelta: sale del catalogo por el id del equipo -- el del tablero o el
 * que viaja con el propio reporte -- y, si falta, del prefijo de la etiqueta
 * `marca | nombre`.
 */
function isSsaReportRow(item: AnyRow, extraCatalog: AnyRow[] = []) {
  const id = String(item?.equipment_id || item?.equipo_id || "").trim();
  const equipment = findEquipmentCatalogItem(item);
  const reportEquipment = extraCatalog.find((row) => String(row?.id || "").trim() === id);
  const typeId = item?.equipment_type_id || equipment?.equipo_tipo_id;
  const equipmentType = maintenanceCostTypeCatalog.value.find((type) => type.id === typeId);
  return [
    item?.maintenance_kind,
    item?.maintenance_kind_label,
    item?.equipment_type_label,
    item?.equipment_type_name,
    item?.tipo_equipo_nombre,
    equipmentType?.nombre,
    equipment?.nombre,
    reportEquipment?.nombre,
    item?.equipment_nombre,
    item?.equipo_nombre,
  ].some((value) => String(value || "").trim().toUpperCase() === "SSA");
}

function equipmentBrand(item: AnyRow, extraCatalog: AnyRow[] = []) {
  if (isSsaReportRow(item, extraCatalog)) return "SSA";
  const id = String(item?.equipment_id || item?.equipo_id || "").trim();
  const fromReport = id
    ? extraCatalog.find((row) => String(row?.id || "").trim() === id)
    : null;
  const catalogItem = findEquipmentCatalogItem(item);
  const brand = resolveEquipmentBrand({
    ...item,
    ...(catalogItem ?? {}),
    ...(fromReport ?? {}),
  });
  if (brand) return brand.trim().toUpperCase();
  const label = String(item?.equipment_label || item?.equipment_name || item?.equipo_nombre || "");
  const prefix = label.includes(" | ") ? (label.split(" | ")[0] ?? "").trim() : "";
  return prefix.toUpperCase() || "Sin marca";
}

function materialLabel(item: AnyRow) {
  const code = String(item?.producto_codigo || item?.codigo || "").trim();
  const name = String(
    item?.producto_nombre || item?.nombre || "Material sin nombre",
  ).trim();
  const description = String(
    item?.producto_descripcion || item?.descripcion || "",
  ).trim();
  const base =
    [code, name].filter(Boolean).join(" - ") ||
    String(item?.material_label || "Material sin nombre");
  return description ? `${base} (${description})` : base;
}
function orderCode(order: AnyRow) {
  return String(
    order?.code || order?.codigo || order?.work_order_code || "Sin código",
  );
}
function orderTitle(order: AnyRow) {
  return String(
    order?.title || order?.titulo || order?.nombre || "Orden sin título",
  );
}
function orderKey(order: AnyRow) {
  return String(
    order?.id ||
      order?.work_order_id ||
      `${orderCode(order)}-${order?.fecha || ""}`,
  );
}
function equipmentKey(equipment: AnyRow) {
  return String(
    equipment?.equipment_id ||
      equipment?.equipo_id ||
      equipmentLabel(equipment),
  );
}
function formatNumber(value: unknown, digits = 2) {
  return formatNumberForDisplay(Number(value ?? 0), digits);
}
/** Conteos: ordenes, equipos, movimientos. Sin decimales. */
function formatCount(value: unknown) {
  return formatCountForDisplay(value);
}
function formatShortDate(value: unknown) {
  const date = new Date(String(value || ""));
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("es-EC", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}
function primingTrendIcon(value: string) {
  if (value === "AL_ALZA") return "mdi-trending-up";
  if (value === "A_LA_BAJA") return "mdi-trending-down";
  return "mdi-trending-neutral";
}
function primingTrendLabel(value: string) {
  if (value === "AL_ALZA") return "Al alza";
  if (value === "A_LA_BAJA") return "A la baja";
  return "Estable";
}
/**
 * Si esta sesion recibe importes de materiales.
 *
 * No se pregunta por el rol: se mira si el servidor mando el campo. El backend
 * ya decide quien puede verlos, y comprobar el dato mantiene ambas partes
 * sincronizadas sin duplicar la regla. Importa porque `formatCurrency` de un
 * campo ausente imprime "$0,00", y un cero inventado desinforma mas que un
 * hueco.
 */
const muestraCostos = computed(() => {
  if (!canViewCosts.value) return false;
  const totales = oilReport.value?.totals;
  if (totales && typeof totales === "object") {
    return Object.prototype.hasOwnProperty.call(totales, "total_costo");
  }
  return true;
});

function formatCurrency(value: unknown) {
  return formatCurrencyForDisplay(value);
}
function formatTime(value: unknown) {
  if (!value) return "Sin registro";
  const date = new Date(String(value));
  return Number.isNaN(date.getTime())
    ? "Sin registro"
    : new Intl.DateTimeFormat("es-EC", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).format(date);
}
function formatDateTime(value: unknown) {
  return value ? formatAppDateTime(value, "Sin registro") : "Sin registro";
}
function openOrdersModal(status: StatusKey) {
  activeStatus.value = status;
  orderSearch.value = "";
  modalTrail.value = [];
  ordersDialog.value = true;
}
function openEquipmentDetail(equipment: AnyRow) {
  selectedEquipment.value = equipment;
  modalTrail.value = [];
  equipmentDialog.value = true;
}
function openOrderFromList(order: AnyRow) {
  navigateModal("orders", "detail");
  void openOrderDetail(order);
}
function openOrderFromEquipment(order: AnyRow) {
  navigateModal("equipment", "detail");
  void openOrderDetail(order);
}

async function loadWorkOrders() {
  const { data } = await api.get("/kpi_maintenance/work-orders", {
    params: { fecha_desde: startDate.value, fecha_hasta: endDate.value },
  });
  orders.value = asArray(data);
}
async function loadEquipmentCatalog() {
  // Sin recorrer las paginas solo llegaban los 10 primeros equipos, y al resto
  // no se le resolvia la marca: aparecian como "Sin marca" pese a tenerla.
  const rows = await listAllPages(
    "/kpi_maintenance/equipos",
    {},
    { cacheTtlMs: DEFAULT_CONTEXT_CACHE_TTL_MS },
  );
  equipmentCatalog.value = Array.isArray(rows) ? rows : [];
}
async function loadGenerationEquipments() {
  try {
    const types = await listAllPages(
      "/kpi_maintenance/tipo-equipo",
      {},
      { cacheTtlMs: DEFAULT_CONTEXT_CACHE_TTL_MS },
    );
    const typeIds = (Array.isArray(types) ? types : [])
      .filter(isGenerationEquipmentType)
      .map((type) => String(type?.id || "").trim())
      .filter(Boolean);
    const pages = await Promise.all(
      typeIds.map((equipmentTypeId) =>
        listAllPages(
          "/kpi_maintenance/equipos",
          { equipo_tipo_id: equipmentTypeId },
          { cacheTtlMs: DEFAULT_CONTEXT_CACHE_TTL_MS },
        ),
      ),
    );
    const byId = new Map<string, AnyRow>();
    for (const equipment of pages.flat()) {
      const id = String(equipment?.id || "").trim();
      if (id) byId.set(id, equipment);
    }
    generationEquipments.value = [...byId.values()];
  } catch {
    generationEquipments.value = [];
  }
}
async function loadInventoryReport(options?: {
  page?: number;
  itemsPerPage?: number;
}) {
  if (invalidDateRange.value) return;
  if (options?.page) inventoryPage.value = options.page;
  if (options?.itemsPerPage) inventoryItemsPerPage.value = options.itemsPerPage;
  inventoryLoading.value = true;
  try {
    const { data } = await api.get("/kpi_inventory/kardex/resumen-material", {
      params: {
        desde: startDate.value,
        hasta: endDate.value,
        search: inventorySearch.value.trim() || undefined,
        equipment_id: inventoryEquipmentId.value || undefined,
        page: inventoryPage.value,
        limit: inventoryItemsPerPage.value,
      },
    });
    const payload = unwrap(data);
    inventoryRows.value = Array.isArray(payload?.groups) ? payload.groups : [];
    inventoryTotals.value = payload?.totals || {};
    inventoryTotalItems.value = Number(payload?.pagination?.total || 0);
  } finally {
    inventoryLoading.value = false;
  }
}
let inventoryReloadTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleInventoryReload() {
  if (inventoryReloadTimer) clearTimeout(inventoryReloadTimer);
  inventoryPage.value = 1;
  inventoryReloadTimer = setTimeout(() => void loadInventoryReport(), 350);
}
function applyInventoryEquipmentFilter() {
  inventoryPage.value = 1;
  void loadInventoryReport();
}
async function loadPrimingLocations() {
  primingLocations.value = await listAllPages(
    "/kpi_maintenance/locaciones",
  );
}
async function openPrimingDetail(equipment: AnyRow) {
  primingDetailEquipment.value = equipment;
  primingDetailRows.value = [];
  primingDetailDialog.value = true;
  primingDetailLoading.value = true;
  try {
    primingDetailRows.value = oilWorkOrders.value.filter(row => String(row.equipment_id || '') === String(equipment.equipo_id || ''));
  } finally {
    primingDetailLoading.value = false;
  }
}
let controlRequest = 0;
async function loadOilReport() {
  if (invalidDateRange.value) return;
  const request = ++controlRequest;
  primingLoading.value = true;
  controlError.value = null;
  try {
  const { data } = await api.get(
    "/kpi_maintenance/dashboard-administracion/control-cebado-aceite",
    {
      params: {
        desde: startDate.value, hasta: endDate.value,
        equipo_id: controlEquipmentId.value || undefined,
        solo_cebado: controlScope.value === "cebado",
      },
    },
  );
  if (request !== controlRequest) return;
  const payload = unwrap(data);
  controlRows.value = Array.isArray(payload?.filas) ? payload.filas : [];
  controlEquipments.value = Array.isArray(payload?.equipos) ? payload.equipos : [];
  controlInventory.value = payload?.inventario ?? null;
  primingDetailDialog.value = false;
  } catch (cause: any) {
    if (request !== controlRequest) return;
    controlRows.value = [];
    controlInventory.value = null;
    controlError.value = cause?.response?.data?.message || "No se pudo actualizar el control de cebado y aceite.";
    throw cause;
  } finally {
    if (request === controlRequest) primingLoading.value = false;
  }
}
watch([controlScope, controlEquipmentId], () => {
  void loadOilReport().catch((e: any) => { error.value = e?.response?.data?.message || "No se pudo actualizar el control de cebado y aceite."; });
});
async function loadReport() {
  if (!canAccess.value || invalidDateRange.value) return;
  loading.value = true;
  error.value = null;
  try {
    await Promise.all([
      loadEquipmentCatalog(),
      loadGenerationEquipments(),
      loadWorkOrders(),
      loadInventoryReport(),
      loadOilReport(),
      loadPrimingLocations(),
    ]);
  } catch (requestError: any) {
    const message = requestError?.response?.data?.message;
    error.value = Array.isArray(message)
      ? message.join(". ")
      : message || "No se pudo cargar el reporte detallado para este rango.";
  } finally {
    loading.value = false;
  }
}

function detailLines(rows: AnyRow[]) {
  return rows.flatMap((header) => {
    const details = header?.detalles || header?.details || header?.items || [];
    return Array.isArray(details) && details.length
      ? details.map((detail: AnyRow) => ({ ...header, ...detail }))
      : [header];
  });
}
const responsibleRows = computed(() => {
  const rows = new Map<
    string,
    { key: string; label: string; hours: number; cost: number }
  >();
  for (const task of detailTasks.value)
    for (const responsible of Array.isArray(task?.responsables)
      ? task.responsables
      : []) {
      const key = String(
        responsible?.empleado_id
          ? `E:${responsible.empleado_id}`
          : responsible?.user_id ||
              responsible?.id ||
              responsible?.username ||
              responsible?.display_name ||
              "SIN_USUARIO",
      );
      const current = rows.get(key) ?? {
        key,
        label: String(
          responsible?.display_name ||
            responsible?.nameSurname ||
            responsible?.username ||
            "Responsable",
        ),
        hours: 0,
        cost: 0,
      };
      const hours = Number(responsible?.horas || 0);
      current.hours += hours;
      current.cost += hours * Number(responsible?.costo_hora || 0);
      rows.set(key, current);
    }
  return [...rows.values()]
    .map((row) => ({
      ...row,
      hourlyCost: row.hours > 0 ? row.cost / row.hours : 0,
    }))
    .sort((a, b) => b.hours - a.hours);
});
const totalResponsibleHours = computed(() =>
  responsibleRows.value.reduce((sum, row) => sum + row.hours, 0),
);
const materialCost = computed(() =>
  detailConsumptions.value.reduce(
    (sum, row) => sum + Number(row?.subtotal || row?.subtotal_costo || 0),
    0,
  ),
);
const laborCost = computed(() =>
  responsibleRows.value.reduce((sum, row) => sum + row.cost, 0),
);
const contractedCost = computed(() =>
  (Array.isArray(detailHeader.value?.proyecto_personal)
    ? detailHeader.value.proyecto_personal
    : []
  ).reduce(
    (sum: number, row: AnyRow) =>
      sum + Number(row?.dias_laborados || 0) * Number(row?.valor_dia || 0),
    0,
  ),
);
const totalWorkCost = computed(
  () => materialCost.value + laborCost.value + contractedCost.value,
);
function isOil(row: AnyRow) {
  return (
    row?.es_aceite === true ||
    row?.producto_es_aceite === true ||
    /ACEITE|LUBRICANTE/.test(
      materialLabel(row)
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toUpperCase(),
    )
  );
}
const oilConsumptionRows = computed(() =>
  detailConsumptions.value.filter(isOil),
);
const orderOilQuantity = computed(() =>
  oilConsumptionRows.value.reduce(
    (sum, row) => sum + Number(row?.cantidad || 0),
    0,
  ),
);
const orderOilCost = computed(() =>
  oilConsumptionRows.value.reduce(
    (sum, row) => sum + Number(row?.subtotal || row?.subtotal_costo || 0),
    0,
  ),
);
const oilDelivered = computed(() => {
  const ids = new Set(
    oilConsumptionRows.value
      .map((row) => String(row?.producto_id || ""))
      .filter(Boolean),
  );
  return detailLines(detailIssues.value).some(
    (row) =>
      ids.has(String(row?.producto_id || "")) && Number(row?.cantidad || 0) > 0,
  );
});
/**
 * Un repuesto puede salir de bodega nuevo o usado, y no es lo mismo para
 * quien lee el informe: el usado se reacondiciono y vuelve a la maquina, el
 * nuevo se compro. El detalle guardaba la condicion y no la mostraba.
 */
function issueConditionLabel(value: unknown) {
  return String(value || "").trim().toUpperCase() === "USADO"
    ? "Usado"
    : "Nuevo";
}

const materialRows = computed(() => {
  const rows = new Map<
    string,
    {
      key: string;
      label: string;
      delivered: number;
      deliveredNuevo: number;
      deliveredUsado: number;
      scrapped: number;
    }
  >();
  const emptyRow = (key: string, label: string) => ({
    key,
    label,
    delivered: 0,
    deliveredNuevo: 0,
    deliveredUsado: 0,
    scrapped: 0,
  });
  for (const item of detailLines(detailIssues.value)) {
    const key = String(item?.producto_id || materialLabel(item));
    const current = rows.get(key) ?? emptyRow(key, materialLabel(item));
    const cantidad = Number(item?.cantidad || 0);
    current.delivered += cantidad;
    if (issueConditionLabel(item?.condicion_material) === "Usado") {
      current.deliveredUsado += cantidad;
    } else {
      current.deliveredNuevo += cantidad;
    }
    rows.set(key, current);
  }
  for (const item of detailLines(detailScraps.value)) {
    const key = String(item?.producto_id || materialLabel(item));
    const current = rows.get(key) ?? emptyRow(key, materialLabel(item));
    current.scrapped += Number(item?.cantidad || 0);
    rows.set(key, current);
  }
  return [...rows.values()].sort((a, b) =>
    a.label.localeCompare(b.label, "es"),
  );
});
/**
 * "Nuevo", "Usado" o el desglose cuando la misma linea llevo de los dos.
 */
function materialConditionSummary(row: {
  deliveredNuevo: number;
  deliveredUsado: number;
}) {
  const nuevo = Number(row.deliveredNuevo || 0);
  const usado = Number(row.deliveredUsado || 0);
  if (nuevo > 0 && usado > 0) {
    return `${formatNumber(nuevo)} nuevo · ${formatNumber(usado)} usado`;
  }
  if (usado > 0) return "Usado";
  if (nuevo > 0) return "Nuevo";
  return "Sin salida";
}

/** Horometro: entero con separador de miles, o un guion si nunca se anoto. */
function formatHorometro(value: unknown) {
  return formatHorometerForDisplay(value);
}

const detailActors = computed(
  () => resolveWorkOrderReportActors(detailHeader.value || {}, detailHistory.value),
);
async function safeGetList(url: string) {
  try {
    const { data } = await api.get(url);
    return asArray(data);
  } catch {
    return [];
  }
}
async function openOrderDetail(order: AnyRow) {
  selectedOrder.value = order;
  detailDialog.value = true;
  detailLoading.value = true;
  detailHeader.value = { ...order };
  detailError.value = null;
  const id = String(order?.id || order?.work_order_id || "").trim();
  try {
    const [headerResponse, tasks, consumptions, issues, scraps, history] =
      await Promise.all([
        api.get(`/kpi_maintenance/work-orders/${id}`),
        safeGetList(`/kpi_maintenance/work-orders/${id}/tareas`),
        safeGetList(`/kpi_maintenance/work-orders/${id}/consumos`),
        safeGetList(`/kpi_maintenance/work-orders/${id}/issue-materials`),
        safeGetList(`/kpi_maintenance/work-orders/${id}/scrap-materials`),
        safeGetList(`/kpi_maintenance/work-orders/${id}/history`),
      ]);
    detailHeader.value = { ...order, ...(unwrap(headerResponse.data) || {}) };
    detailTasks.value = tasks;
    detailConsumptions.value = consumptions;
    detailIssues.value = issues;
    detailScraps.value = scraps;
    detailHistory.value = history;
  } catch (requestError: any) {
    detailError.value =
      requestError?.response?.data?.message ||
      "No se pudo cargar el detalle de la orden.";
  } finally {
    detailLoading.value = false;
  }
}
/* ------------------------------------------------------------------------
 * Reportes del sistema (antes un modulo aparte)
 * --------------------------------------------------------------------- */

const systemPayload = ref<AnyRow | null>(null);
const systemLoading = ref(false);
const systemError = ref<string | null>(null);
const systemTab = ref("horas_trabajadas");
const systemGroupBy = ref("OT");
const systemWarehouseId = ref<string | null>(null);
const systemEquipmentId = ref<string | null>(null);
const userCatalogRows = ref<AnyRow[]>([]);

const systemGroupOptions = [
  { title: "OT", value: "OT" },
  { title: "Bodega", value: "BODEGA" },
  { title: "Equipo", value: "EQUIPO" },
  { title: "Responsable", value: "RESPONSABLE" },
  { title: "Material", value: "MATERIAL" },
  { title: "Mes", value: "MES" },
];

const SYSTEM_SECTION_DEFS = [
  {
    key: "horas_trabajadas",
    title: "Horas trabajadas",
    subtitle:
      "Horas registradas por OT, responsable o agrupacion seleccionada.",
    icon: "mdi-timer-outline",
  },
  {
    key: "responsables_ot",
    title: "Quienes trabajaron",
    subtitle: "Responsables con horas registradas por orden de trabajo.",
    icon: "mdi-account-hard-hat-outline",
  },
  {
    key: "costo_inventario",
    title: "Costo del inventario",
    subtitle: "Inventario valorizado por bodega o material.",
    icon: "mdi-warehouse",
  },
  {
    key: "repuestos_cambiados",
    title: "Repuestos cambiados",
    subtitle:
      "Solo reemplazos con flujo completo: salio el repuesto nuevo de bodega y el viejo entro a chatarra.",
    icon: "mdi-cog-transfer-outline",
  },
  {
    key: "inventario_consumido",
    title: "Inventario consumido",
    subtitle: "Materiales usados en las ordenes segun la agrupacion activa.",
    icon: "mdi-package-variant-minus",
  },
  {
    key: "top_materiales_utilizados",
    title: "Top 10 materiales",
    subtitle: "Materiales mas usados en el rango consultado.",
    icon: "mdi-podium-gold",
  },
];

/**
 * `total_horas` son las horas que realmente reportaron los responsables y
 * `horas_a_realizar_ot` la hora pactada en la OT. Las etiquetas estaban al
 * reves, que es justo el par que se presta a confusion.
 */
const SYSTEM_FIELD_LABELS: Record<string, string> = {
  fecha_referencia: "Fecha",
  periodo: "Periodo",
  work_order_code: "Codigo OT",
  work_order_title: "Titulo OT",
  work_order_status: "Estado OT",
  maintenance_kind_label: "Tipo",
  equipment_label: "Equipo",
  equipment_name: "Equipo",
  plan_name: "Plan",
  procedure_label: "Plantilla",
  consumo_bodegas: "Bodegas consumo",
  horometro_actual_ot: "Horometro actual",
  horas_a_realizar_ot: "Horas",
  responsable: "Responsable",
  responsables: "Responsables",
  ordenes_trabajo: "Ordenes trabajo",
  equipos: "Equipos",
  bodegas: "Bodegas",
  bodega_label: "Bodega",
  material_label: "Material",
  detalle_ordenes: "Detalle",
  total_horas: "Horas - hombre",
  total_responsables: "Cantidad responsables",
  total_ordenes: "OT",
  total_items: "Registros",
  total_materiales: "Total ítems",
  materiales: "Materiales",
  total_cantidad: "Cantidad",
  costo_repuestos: "Repuestos",
  costo_aceite: "Aceite",
  costo_insumos: "Insumos",
  costo_materiales: "Costo materiales",
  costo_mano_obra: "Mano de obra",
  total_costo: "Costo total",
  total_stock: "Total materiales",
  stock_actual: "Total materiales",
  costo_unitario: "Costo unitario",
  costo_unitario_promedio: "Costo unitario promedio",
  total_costo_inventario: "Costo inventario",
};

const SYSTEM_OT_COLUMNS = [
  "work_order_code",
  "work_order_status",
  "maintenance_kind_label",
  "fecha_referencia",
  "equipment_name",
  "plan_name",
  "horometro_actual_ot",
  "horas_a_realizar_ot",
];

const SYSTEM_COLUMN_OVERRIDES: Record<string, Record<string, string[]>> = {
  horas_trabajadas: {
    OT: [
      ...SYSTEM_OT_COLUMNS,
      "total_horas",
      "total_responsables",
      "responsables",
    ],
  },
  // El costo de una OT es materiales mas mano de obra, igual que en su informe
  // individual y en el consolidado de ordenes; las dos partes van a la vista.
  costo_mantenimiento: {
    OT: [
      ...SYSTEM_OT_COLUMNS,
      // Repuestos + aceite + insumos = costo de materiales (categorias
      // excluyentes que clasifica el servidor).
      "costo_repuestos",
      "costo_aceite",
      "costo_insumos",
      "costo_materiales",
      "costo_mano_obra",
      "total_costo",
      "total_cantidad",
      "total_materiales",
      "materiales",
    ],
  },
  responsables_ot: {
    OT: [
      ...SYSTEM_OT_COLUMNS,
      "total_horas",
      "total_responsables",
      "responsables",
    ],
  },
  repuestos_cambiados: {
    OT: [
      ...SYSTEM_OT_COLUMNS,
      "material_label",
      "total_cantidad",
      "total_costo",
    ],
  },
  inventario_consumido: {
    OT: [
      ...SYSTEM_OT_COLUMNS,
      "material_label",
      "total_cantidad",
      "total_costo",
    ],
  },
  // Primero cuantos materiales distintos hay y despues cuanto material hay:
  // se lee "12 items, 340 unidades" en ese orden, no al reves.
  costo_inventario: {
    BODEGA: [
      "bodega_label",
      "total_materiales",
      "total_stock",
      "total_costo_inventario",
    ],
    MATERIAL: [
      "bodega_label",
      "material_label",
      "stock_actual",
      "costo_unitario",
      "total_costo_inventario",
    ],
  },
};

/**
 * Campos que nunca son columna: identificadores internos y duplicados.
 *
 * La bodega se retira de la vista por OT (no aporta al leer y competia por el
 * ancho con el equipo y el material), pero NO se oculta globalmente: al agrupar
 * por bodega es justo la columna que identifica la fila. Lo mismo vale para
 * `equipment_label` al agrupar por equipo. Quitarlas de aqui y dejar que la
 * lista de columnas por OT decida es lo que mantiene ambas vistas legibles.
 */
const SYSTEM_HIDDEN_FIELDS = new Set([
  "work_order_id",
  "equipos",
  "equipos_lista",
  "bodegas",
  "consumo_bodegas",
  "ordenes_trabajo",
  "equipment_id",
  "equipment_code",
  "plan_id",
  "plan_code",
  "procedure_id",
  "procedure_code",
  "procedure_name",
  "bodega_id",
  "producto_id",
  "user_id",
  "work_order_type",
  "maintenance_kind",
  "is_maintenance",
  "responsables_meta",
  "equipos_lista",
  "period_key",
  // Detalle por material del costo de mantenimiento: se lee en el reporte
  // financiero de repuestos, no como columna.
  "materiales_detalle",
  // El tipo de equipo solo lo usa la seccion de costo de mantenimiento, que
  // arma sus pestanas con el; como columna repetiria lo que ya dice el equipo.
  "equipment_type_id",
  "equipment_type_label",
  "_raw",
]);

const systemWarehouseOptions = computed<AnyRow[]>(() =>
  Array.isArray(systemPayload.value?.catalogs?.bodegas)
    ? systemPayload.value.catalogs.bodegas
    : [],
);
const systemEquipmentOptions = computed<AnyRow[]>(() =>
  Array.isArray(systemPayload.value?.catalogs?.equipos)
    ? systemPayload.value.catalogs.equipos
    : [],
);

const userCatalogMap = computed(
  () =>
    new Map(
      userCatalogRows.value.map(
        (item) => [String(item?.id || "").trim(), item] as const,
      ),
    ),
);

function isUuidLike(value: unknown) {
  const normalized = String(value ?? "").trim();
  if (!normalized) return false;
  return (
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      normalized,
    ) || /^[0-9a-f]{32}$/i.test(normalized)
  );
}

function buildUserDisplayName(user: AnyRow | null | undefined) {
  const label = String(
    user?.nameSurname || user?.nameUser || user?.email || "",
  ).trim();
  if (label) return label;
  const fallbackId = String(user?.id || "").trim();
  return fallbackId && !isUuidLike(fallbackId)
    ? fallbackId
    : "Usuario asignado";
}

function resolveResponsibleLabel(value: unknown, userId?: unknown) {
  const normalizedUserId = String(userId ?? "").trim();
  if (normalizedUserId) {
    const catalogUser = userCatalogMap.value.get(normalizedUserId);
    if (catalogUser) return buildUserDisplayName(catalogUser);
  }
  const raw = String(value ?? "").trim();
  if (raw && !isUuidLike(raw)) return raw;
  if (raw) {
    const catalogUser = userCatalogMap.value.get(raw);
    if (catalogUser) return buildUserDisplayName(catalogUser);
  }
  return "Usuario asignado";
}

function looksLikeDate(value: unknown) {
  return /^\d{4}-\d{2}-\d{2}/.test(String(value ?? "").trim());
}

const SYSTEM_STATUS_LABELS: Record<string, string> = {
  REVIEW: "EN REVISIÓN",
  IN_REVIEW: "EN REVISIÓN",
  CLOSED: "CERRADA",
  COMPLETED: "FINALIZADA",
  PLANNED: "PLANIFICADA",
  SCHEDULED: "PROGRAMADA",
  OPEN: "ABIERTA",
  IN_PROGRESS: "EN PROGRESO",
  BLOCKED: "BLOQUEADA",
  CANCELLED: "CANCELADA",
  CANCELED: "CANCELADA",
  VOIDED: "ANULADA",
  ANNULLED: "ANULADA",
};

function formatSystemStatus(value: unknown) {
  const normalized = normalizeStatus(value).replace(/[\s-]+/g, "_");
  return SYSTEM_STATUS_LABELS[normalized] || String(value || "");
}

function formatSystemCell(key: string, value: unknown) {
  if (value === null || value === undefined || value === "") return "";
  if (Array.isArray(value)) return value.join(" | ");
  if (typeof value === "boolean") return value ? "Si" : "No";
  if (typeof value === "object") return JSON.stringify(value);
  if (/status|estado/i.test(key)) return formatSystemStatus(value);
  if (looksLikeDate(value) && /fecha|date|(?:^|_)at$|inicio|fin|periodo/i.test(key))
    return formatAppDateOnly(value, String(value));
  const numeric = Number(value);
  if (Number.isFinite(numeric) && String(value).trim() !== "") {
    if (/costo|valor/i.test(key)) return formatCurrency(numeric);
    if (/hora/i.test(key)) return `${formatNumber(numeric)} h`;
    return formatNumber(
      numeric,
      /ordenes|items|materiales|responsables/i.test(key) ? 0 : 4,
    );
  }
  return String(value);
}

function systemVisibleKeys(rows: AnyRow[], preferred?: string[]) {
  const keys = new Set<string>();
  for (const row of rows)
    for (const key of Object.keys(row || {}))
      if (!SYSTEM_HIDDEN_FIELDS.has(key)) keys.add(key);
  return preferred?.length
    ? preferred.filter((key) => keys.has(key))
    : [...keys];
}

const systemSections = computed(() =>
  SYSTEM_SECTION_DEFS.filter(
    (section) => canViewCosts.value || section.key !== "costo_inventario",
  ).map((section) => {
    const source = systemPayload.value?.reports?.[section.key] ?? {};
    const rawRows: AnyRow[] = Array.isArray(source?.rows) ? source.rows : [];
    const groupBy = String(
      source?.group_by || systemPayload.value?.filters?.group_by || "OT",
    )
      .trim()
      .toUpperCase();
    const keys = systemVisibleKeys(
      rawRows,
      SYSTEM_COLUMN_OVERRIDES[section.key]?.[groupBy],
    );
    return {
      ...section,
      count: rawRows.length,
      groupLabel: `Agrupado por ${groupBy}`,
      headers: keys.map((key) => ({
        title: SYSTEM_FIELD_LABELS[key] ?? key,
        key,
      })),
      // Se guarda la fila cruda junto a la formateada: el enlace de la OT y el
      // boton de responsables necesitan los identificadores que la tabla oculta.
      rows: rawRows.map((row) => ({
        ...Object.fromEntries(
          keys.map((key) => [key, formatSystemCell(key, row?.[key])]),
        ),
        _raw: row,
      })),
    };
  }),
);

function systemRow(item: AnyRow): AnyRow {
  return (item?.raw ?? item) as AnyRow;
}

function systemRawRow(item: AnyRow): AnyRow {
  return (systemRow(item)?._raw ?? systemRow(item)) as AnyRow;
}

function rowResponsables(item: AnyRow) {
  const raw = systemRawRow(item);
  const meta = Array.isArray(raw?.responsables_meta)
    ? raw.responsables_meta
    : [];
  if (meta.length) {
    return meta.map((entry: AnyRow) => ({
      label: resolveResponsibleLabel(
        entry?.display_name ??
          entry?.nameSurname ??
          entry?.username ??
          entry?.user_id,
        entry?.user_id,
      ),
      hours: Number(entry?.horas || 0),
    }));
  }
  return String(raw?.responsables || "")
    .split("|")
    .map((chunk) => String(chunk || "").trim())
    .filter(Boolean)
    .map((chunk) => {
      const match = chunk.match(/^(.*?)\s*\(([\d.,]+)\s*h\)$/);
      return match
        ? {
            label: resolveResponsibleLabel(match[1]),
            hours: Number(String(match[2]).replace(",", ".")) || 0,
          }
        : { label: resolveResponsibleLabel(chunk), hours: 0 };
    });
}

async function loadSystemReports() {
  if (!canAccess.value || invalidDateRange.value) return;
  systemLoading.value = true;
  systemError.value = null;
  try {
    const { data } = await api.get(
      "/kpi_maintenance/inteligencia/reportes-sistema",
      {
        params: {
          from: startDate.value,
          to: endDate.value,
          bodega_id: systemWarehouseId.value || undefined,
          equipment_id: systemEquipmentId.value || undefined,
          group_by: systemGroupBy.value || undefined,
        },
      },
    );
    systemPayload.value = unwrap(data);
  } catch (requestError: any) {
    systemError.value =
      requestError?.response?.data?.message ||
      "No se pudieron generar los reportes del sistema.";
  } finally {
    systemLoading.value = false;
  }
}

async function loadUserCatalog() {
  try {
    const rows = await listAllPages(
      "/kpi_security/users",
      { includeDeleted: false },
      { cacheTtlMs: DEFAULT_CONTEXT_CACHE_TTL_MS },
    );
    userCatalogRows.value = Array.isArray(rows) ? rows : [];
  } catch {
    userCatalogRows.value = [];
  }
}

/* ------------------------------------------------------------------------
 * Costo de mantenimiento
 *
 * Vive en su propia seccion, no como una pestana mas de "Reportes del
 * sistema". Usa el rango global y conserva el filtro de bodega; sus tres
 * pestanas separan unidades de generacion, otros equipos y el totalizado.
 * --------------------------------------------------------------------- */

const MAINTENANCE_COST_TOTAL_TAB = "__TOTALIZADO__";
const MAINTENANCE_COST_GENERATION_TAB = "__GENERACION__";
const MAINTENANCE_COST_OTHER_TAB = "__OTROS_EQUIPOS__";

const maintenanceCostPayload = ref<AnyRow | null>(null);
const orderCostsPayload = ref<AnyRow | null>(null);

/**
 * Mano de obra de cada OT: horas de cada responsable por su costo por hora,
 * mas el personal contratado (dias por valor del dia) de las OT Proyecto.
 *
 * `costo_mantenimiento` del servidor solo valoriza materiales, y el
 * consolidado de ordenes sumaba ademas esta mano de obra: el mismo periodo
 * daba dos costos totales distintos. Ahora ambos consolidados la suman.
 */
function laborCostByOrder(payload: AnyRow | null | undefined) {
  const result = new Map<string, number>();
  const rows = payload?.reports?.horas_trabajadas?.rows;
  for (const row of Array.isArray(rows) ? rows : []) {
    const id = String(row?.work_order_id || "").trim();
    if (!id) continue;
    const people: AnyRow[] = Array.isArray(row?.responsables_meta)
      ? row.responsables_meta
      : [];
    const labor = people.reduce(
      (sum, person) =>
        sum +
        Number(
          person?.costo_total ??
            Number(person?.horas || 0) * Number(person?.costo_hora || 0),
        ),
      0,
    );
    result.set(
      id,
      (result.get(id) || 0) + labor + Number(row?.costo_personal_contratado || 0),
    );
  }
  return result;
}

/**
 * Materiales de cada OT segun `inventario_consumido`. Solo hace falta para las
 * OT Proyecto: `costo_mantenimiento` no las incluye porque no son
 * mantenimiento, pero sus materiales tambien son costo.
 */
function consumedMaterialCostByOrder(payload: AnyRow | null | undefined) {
  const result = new Map<string, number>();
  const rows = payload?.reports?.inventario_consumido?.rows;
  for (const row of Array.isArray(rows) ? rows : []) {
    const id = String(row?.work_order_id || "").trim();
    if (!id) continue;
    result.set(id, (result.get(id) || 0) + Number(row?.total_costo || 0));
  }
  return result;
}

/**
 * Filas de `costo_mantenimiento` con la mano de obra al lado: el costo de los
 * materiales pasa a `costo_materiales` y `total_costo` queda como la suma de
 * las dos partes.
 */
function enrichMaintenanceCostRows(
  rows: AnyRow[],
  labor: Map<string, number>,
): AnyRow[] {
  return rows.map((row) => {
    const materiales = Number(row?.total_costo || 0);
    const manoObra = labor.get(String(row?.work_order_id || "").trim()) || 0;
    return {
      ...row,
      costo_materiales: materiales,
      costo_mano_obra: manoObra,
      total_costo: materiales + manoObra,
    };
  });
}

const maintenanceCostLoading = ref(false);
const maintenanceCostError = ref<string | null>(null);
const maintenanceCostStart = ref(startDate.value);
const maintenanceCostEnd = ref(endDate.value);
const maintenanceCostWarehouseId = ref<string | null>(null);
const maintenanceCostTab = ref(MAINTENANCE_COST_TOTAL_TAB);

const invalidMaintenanceCostRange = computed(
  () =>
    !maintenanceCostStart.value ||
    !maintenanceCostEnd.value ||
    maintenanceCostStart.value > maintenanceCostEnd.value,
);

const maintenanceCostRangeLabel = computed(() => {
  const formatter = new Intl.DateTimeFormat("es-EC", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
  const from = new Date(`${maintenanceCostStart.value}T12:00:00`);
  const to = new Date(`${maintenanceCostEnd.value}T12:00:00`);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()))
    return "Rango sin definir";
  return `${formatter.format(from)} al ${formatter.format(to)}`;
});

/**
 * Las bodegas llegan dentro del propio reporte. Mientras no haya respuesta se
 * reutilizan las del bloque de sistema para que el selector no aparezca vacio.
 */
const maintenanceCostWarehouseOptions = computed<AnyRow[]>(() => {
  const own = maintenanceCostPayload.value?.catalogs?.bodegas;
  if (Array.isArray(own) && own.length) return own;
  return systemWarehouseOptions.value;
});

const maintenanceCostAllRows = computed<AnyRow[]>(() => {
  const rows = maintenanceCostPayload.value?.reports?.costo_mantenimiento?.rows;
  return Array.isArray(rows)
    ? enrichMaintenanceCostRows(rows, laborCostByOrder(maintenanceCostPayload.value))
    : [];
});

/**
 * Filtros del reporte financiero de repuestos: generador, tipo de OT,
 * categoria del material y una busqueda por OT o articulo. El periodo, la
 * central (sucursal activa) y la bodega ya filtran en el servidor.
 */
const maintenanceCostEquipmentFilter = ref<string | null>(null);
const maintenanceCostKindFilter = ref<string | null>(null);
const maintenanceCostCategoryFilter = ref<string | null>(null);
const maintenanceCostSearch = ref<string | null>("");
const maintenanceExportSection = ref<MaintenanceFinancialSection>("orders");
const MAINTENANCE_EXPORT_SECTIONS = [
  { title: "Composición del costo por OT", value: "orders" },
  { title: "Costo por máquina", value: "equipment" },
  { title: "Costo por tipo de OT", value: "kind" },
  { title: "Costo por período", value: "period" },
  { title: "Costo por artículo", value: "articles" },
  { title: "Detalle de materiales / repuestos por OT", value: "materials" },
  { title: "Informe completo", value: "all" },
];
const MAINTENANCE_COST_CATEGORY_OPTIONS = [
  { title: "Repuestos", value: "REPUESTOS" },
  { title: "Aceite", value: "ACEITE" },
  { title: "Insumos", value: "INSUMOS" },
];
const maintenanceCostEquipmentOptions = computed(() => {
  const options = new Map<string, string>();
  for (const row of maintenanceCostAllRows.value) {
    const id = String(row?.equipment_id || "").trim();
    if (id) options.set(id, maintenanceCostEquipmentLabel(row) || "Sin equipo");
  }
  return [...options.entries()]
    .map(([value, title]) => ({ value, title }))
    .sort((left, right) => left.title.localeCompare(right.title, "es", { numeric: true }));
});
const maintenanceCostKindOptions = computed(() =>
  [...new Set(maintenanceCostAllRows.value
    .map((row) => String(row?.maintenance_kind_label || "").trim())
    .filter(Boolean))].sort((left, right) => left.localeCompare(right, "es")),
);
const maintenanceCostRawRows = computed<AnyRow[]>(() => {
  const search = (maintenanceCostSearch.value || "").trim().toLowerCase();
  const category = maintenanceCostCategoryFilter.value;
  return maintenanceCostAllRows.value.filter((row) => {
    if (maintenanceCostEquipmentFilter.value && String(row?.equipment_id || "") !== maintenanceCostEquipmentFilter.value) return false;
    if (maintenanceCostKindFilter.value && String(row?.maintenance_kind_label || "") !== maintenanceCostKindFilter.value) return false;
    const materials: AnyRow[] = Array.isArray(row?.materiales_detalle) ? row.materiales_detalle : [];
    if (category && !materials.some((material) => material?.categoria_costo === category)) return false;
    if (!search) return true;
    return [row?.work_order_code, maintenanceCostEquipmentLabel(row), ...materials.flatMap((material) => [material?.material_codigo, material?.material_label])]
      .some((value) => String(value || "").toLowerCase().includes(search));
  });
});

const maintenanceCostFiltersLabel = computed(() => [
  rangeLabel.value,
  `Central: ${branchScope.selectedLabel || "Todas"}`,
  maintenanceCostWarehouseOptions.value.find((item) => item.id === maintenanceCostWarehouseId.value)?.label || "Todas las bodegas",
  maintenanceCostEquipmentOptions.value.find((item) => item.value === maintenanceCostEquipmentFilter.value)?.title || "Todos los equipos",
  maintenanceCostKindFilter.value || "Todos los tipos de OT",
  MAINTENANCE_COST_CATEGORY_OPTIONS.find((item) => item.value === maintenanceCostCategoryFilter.value)?.title || "",
  (maintenanceCostSearch.value || "").trim() ? `Búsqueda: ${(maintenanceCostSearch.value || "").trim()}` : "",
].filter(Boolean).join(" · "));

async function loadMaintenanceFinancialReport() {
  if (invalidMaintenanceCostRange.value) throw new Error("Revisa el rango de fechas.");
  if (maintenanceCostLoading.value) throw new Error("Espera a que termine de actualizar el costo de mantenimiento.");
  return buildMaintenanceFinancialReport({
    rows: maintenanceCostRawRows.value,
    filtersLabel: maintenanceCostFiltersLabel.value,
    fileName: `gerencia_costo_mantenimiento_${maintenanceCostStart.value}_${maintenanceCostEnd.value}`,
    equipmentLabel: maintenanceCostEquipmentLabel,
    category: maintenanceCostCategoryFilter.value,
    section: maintenanceExportSection.value,
  });
}

const maintenanceCostHeaders = computed(() => {
  const keys = systemVisibleKeys(
    maintenanceCostRawRows.value,
    SYSTEM_COLUMN_OVERRIDES.costo_mantenimiento?.OT,
  );
  return keys.map((key) => ({
    title: key === "total_materiales" ? "Ítems" : SYSTEM_FIELD_LABELS[key] ?? key,
    key,
  }));
});

function buildMaintenanceCostRow(row: AnyRow) {
  return {
    ...Object.fromEntries(
      maintenanceCostHeaders.value.map((header) => [
        header.key,
        formatSystemCell(header.key, header.key === "equipment_name"
          ? maintenanceCostEquipmentLabel(row)
          : row?.[header.key]),
      ]),
    ),
    _raw: row,
  };
}

function sumMaintenanceCost(rows: AnyRow[], key: string) {
  return rows.reduce((acc, row) => acc + Number(row?.[key] || 0), 0);
}

/**
 * Catalogo de tipos de equipo usado para reconocer las unidades de generacion
 * incluso cuando el reporte no trae una etiqueta normalizada.
 */
const maintenanceCostTypeCatalog = computed<AnyRow[]>(() => {
  const rows = maintenanceCostPayload.value?.catalogs?.tipos_equipo;
  return Array.isArray(rows) ? rows : [];
});

function buildMaintenanceCostTab(
  key: string,
  title: string,
  subtitle: string,
  icon: string,
  rows: AnyRow[],
) {
  return {
    key,
    title,
    subtitle,
    icon,
    rows: rows.map(buildMaintenanceCostRow),
    rawRows: rows,
    totalMateriales: sumMaintenanceCost(rows, "costo_materiales"),
    totalManoObra: sumMaintenanceCost(rows, "costo_mano_obra"),
    totalCosto: sumMaintenanceCost(rows, "total_costo"),
    totalCantidad: sumMaintenanceCost(rows, "total_cantidad"),
  };
}

const maintenanceCostTabs = computed(() => {
  const generationTypeIds = new Set(
    maintenanceCostTypeCatalog.value
      .filter(isGenerationEquipmentType)
      .map((type) => String(type?.id || "").trim())
      .filter(Boolean),
  );
  const generationRows: AnyRow[] = [];
  const otherRows: AnyRow[] = [];
  for (const row of maintenanceCostRawRows.value) {
    const typeId = String(row?.equipment_type_id || "").trim();
    const rowType = {
      nombre: row?.equipment_type_name || row?.tipo_equipo_nombre,
      codigo: row?.equipment_type_code || row?.tipo_equipo_codigo,
    };
    if (generationTypeIds.has(typeId) || isGenerationEquipmentType(rowType)) {
      generationRows.push(row);
    } else {
      otherRows.push(row);
    }
  }

  return [
    buildMaintenanceCostTab(
      MAINTENANCE_COST_GENERATION_TAB,
      "Unidades de generación",
      "Costos de las unidades y equipos clasificados como generación.",
      "mdi-engine-outline",
      generationRows,
    ),
    buildMaintenanceCostTab(
      MAINTENANCE_COST_OTHER_TAB,
      "Otros equipos",
      "Costos de mantenimiento del resto de equipos.",
      "mdi-tools",
      otherRows,
    ),
    buildMaintenanceCostTab(
      MAINTENANCE_COST_TOTAL_TAB,
      "Totalizado",
      "Todos los tipos de equipo sumados en un solo listado.",
      "mdi-sigma",
      maintenanceCostRawRows.value,
    ),
  ];
});

async function loadMaintenanceCostReport() {
  if (!canAccess.value || invalidMaintenanceCostRange.value) return;
  maintenanceCostLoading.value = true;
  maintenanceCostError.value = null;
  try {
    const { data } = await api.get(
      "/kpi_maintenance/inteligencia/reportes-sistema",
      {
        params: {
          from: maintenanceCostStart.value,
          to: maintenanceCostEnd.value,
          bodega_id: maintenanceCostWarehouseId.value || undefined,
          // Siempre por OT: las pestanas ya separan por tipo de equipo y el
          // totalizado suma esas mismas filas.
          group_by: "OT",
        },
      },
    );
    maintenanceCostPayload.value = unwrap(data);
    if (!maintenanceCostWarehouseId.value && maintenanceCostStart.value === startDate.value && maintenanceCostEnd.value === endDate.value) orderCostsPayload.value = maintenanceCostPayload.value;
  } catch (requestError: any) {
    maintenanceCostError.value =
      requestError?.response?.data?.message ||
      "No se pudo generar el costo de mantenimiento.";
  } finally {
    maintenanceCostLoading.value = false;
  }
}

/* ------------------------------------------------------------------------
 * Navegacion entre modales
 * --------------------------------------------------------------------- */

type ModalName =
  "orders" | "equipment" | "detail" | "responsables" | "lista" | "ordenes";

/**
 * Rastro de modales visitadas para poder volver atras.
 *
 * Encadenar modales cerrando la anterior perdia el hilo: quien entraba a una
 * orden desde la lista no tenia forma de regresar a la lista. El rastro guarda
 * de donde se vino; el estado de cada modal vive en sus propios refs, asi que
 * volver es simplemente reabrir la bandera correspondiente.
 */
const modalTrail = ref<ModalName[]>([]);
const responsablesDialog = ref(false);
const responsablesRows = ref<Array<{ label: string; hours: number }>>([]);
const responsablesOrder = ref<string>("");

/**
 * Celdas que traen una lista unida por "|" (equipos, materiales, ordenes).
 *
 * Puestas en linea desbordaban la tabla: un solo material podia arrastrar la
 * lista de una decena de unidades y estirar la pantalla entera. Se resumen con
 * un boton y el contenido se lee en una modal.
 */
const listaDialog = ref(false);
const listaTitulo = ref("");
const listaSubtitulo = ref("");
const listaItems = ref<string[]>([]);

/**
 * Celdas que siguen siendo una lista simple.
 *
 * Equipos, ordenes y bodegas se retiraron como columnas propias: eran tres
 * botones seguidos diciendo casi lo mismo. Ahora una sola columna de detalle
 * lleva las ordenes con su equipo y su tipo, que es lo que explica la fila.
 */
const LIST_CELL_LABELS: Record<string, string> = {
  materiales: "Materiales",
};

const LIST_CELL_KEYS = Object.keys(LIST_CELL_LABELS);

/**
 * Ordenes que explican una fila resumida, con su equipo y su tipo.
 *
 * El numero de orden queda enlazado al informe: desde aqui se entra al detalle
 * y la flecha de volver devuelve a esta lista.
 */
type OrdenDetalle = {
  work_order_id?: string | null;
  work_order_code?: string | null;
  equipment_name?: string | null;
  maintenance_kind_label?: string | null;
};

const ordenesDialog = ref(false);
const ordenesRows = ref<OrdenDetalle[]>([]);
const ordenesSubtitulo = ref("");

function ordenDetalleRows(item: AnyRow): OrdenDetalle[] {
  const raw = systemRawRow(item)?.detalle_ordenes;
  return Array.isArray(raw) ? (raw as OrdenDetalle[]) : [];
}

function openOrdenesDetalle(item: AnyRow) {
  const raw = systemRawRow(item);
  ordenesRows.value = ordenDetalleRows(item);
  ordenesSubtitulo.value = String(
    raw?.material_label ||
      raw?.responsable ||
      raw?.equipment_name ||
      raw?.bodega_label ||
      raw?.periodo ||
      "Resumen",
  );
  modalTrail.value = [];
  navigateModal(null, "ordenes");
}

async function openOrderFromDetalle(orden: OrdenDetalle) {
  const id = String(orden?.work_order_id || "").trim();
  if (!id) return;
  navigateModal("ordenes", "detail");
  await openOrderDetail({
    id,
    code: orden.work_order_code,
    equipment_label: orden.equipment_name,
  });
}

function splitListCell(value: unknown) {
  return String(value ?? "")
    .split("|")
    .map((chunk) => chunk.trim())
    .filter(Boolean);
}

/**
 * La lista real de una celda agregada.
 *
 * Se prefiere el arreglo `<campo>_lista` cuando el backend lo manda: la
 * etiqueta del equipo contiene " | " (marca | nombre), asi que partir la
 * cadena unida por ese mismo separador trocearia cada nombre en dos.
 */
function listCellItems(item: AnyRow, key: string) {
  const raw = systemRawRow(item);
  const lista = raw?.[`${key}_lista`];
  if (Array.isArray(lista)) {
    return lista.map((entry) => String(entry ?? "").trim()).filter(Boolean);
  }
  return splitListCell(raw?.[key]);
}

function openListCell(item: AnyRow, key: string) {
  const raw = systemRawRow(item);
  listaItems.value = listCellItems(item, key);
  listaTitulo.value = LIST_CELL_LABELS[key] ?? key;
  listaSubtitulo.value = String(
    raw?.material_label || raw?.work_order_code || raw?.equipment_name || "",
  );
  modalTrail.value = [];
  navigateModal(null, "lista");
}

function setModal(name: ModalName, open: boolean) {
  if (name === "orders") ordersDialog.value = open;
  else if (name === "equipment") equipmentDialog.value = open;
  else if (name === "detail") detailDialog.value = open;
  else if (name === "lista") listaDialog.value = open;
  else if (name === "ordenes") ordenesDialog.value = open;
  else responsablesDialog.value = open;
}

function navigateModal(from: ModalName | null, to: ModalName) {
  if (from) {
    modalTrail.value.push(from);
    setModal(from, false);
  }
  setModal(to, true);
}

const canGoBackModal = computed(() => modalTrail.value.length > 0);

function goBackModal(current: ModalName) {
  const previous = modalTrail.value.pop();
  if (!previous) return;
  setModal(current, false);
  setModal(previous, true);
}

function closeModal(current: ModalName) {
  setModal(current, false);
  modalTrail.value = [];
}

function openResponsablesFromRow(item: AnyRow) {
  const raw = systemRawRow(item);
  responsablesRows.value = rowResponsables(item);
  responsablesOrder.value = String(raw?.work_order_code || "Orden");
  modalTrail.value = [];
  navigateModal(null, "responsables");
}

async function openOrderFromSystemRow(item: AnyRow) {
  const raw = systemRawRow(item);
  const id = String(raw?.work_order_id || "").trim();
  if (!id) return;
  modalTrail.value = [];
  navigateModal(null, "detail");
  await openOrderDetail({
    id,
    code: raw?.work_order_code,
    title: raw?.work_order_title,
    equipment_label: raw?.equipment_name,
  });
}

/* ------------------------------------------------------------------------
 * Previsualizacion del informe en PDF
 * --------------------------------------------------------------------- */

const pdfDialog = ref(false);
const pdfLoading = ref(false);
const pdfError = ref<string | null>(null);
const pdfUrl = ref<string | null>(null);

function releasePdfUrl() {
  if (pdfUrl.value) URL.revokeObjectURL(pdfUrl.value);
  pdfUrl.value = null;
}

/**
 * La previsualizacion se superpone al detalle a proposito: quien mira el PDF
 * sigue teniendo debajo la orden de la que salio.
 */
async function openPdfPreview() {
  pdfDialog.value = true;
  pdfLoading.value = true;
  pdfError.value = null;
  releasePdfUrl();
  try {
    const report = await fetchCanonicalWorkOrderReport(String(detailHeader.value?.id || selectedOrder.value?.id), muestraCostos.value);
    const blob = await buildReportPdfBlob(report);
    pdfUrl.value = URL.createObjectURL(blob);
  } catch (requestError: any) {
    pdfError.value =
      requestError?.message || "No se pudo generar el informe en PDF.";
  } finally {
    pdfLoading.value = false;
  }
}

function closePdfPreview() {
  pdfDialog.value = false;
  releasePdfUrl();
}

function downloadCanonicalPdf() {
  if (!pdfUrl.value) return;
  const link = document.createElement("a");
  link.href = pdfUrl.value;
  link.download = `informe_ot_${detailHeader.value?.code || selectedOrder.value?.code || "detalle"}.pdf`;
  link.click();
}
async function downloadOrderReport() {
  try {
    await sectionPreview.open("excel", await fetchCanonicalWorkOrderReport(String(detailHeader.value?.id || selectedOrder.value?.id), muestraCostos.value));
  } catch (requestError: any) {
    pdfError.value =
      requestError?.message || "No se pudo descargar el informe en Excel.";
  }
}

/* ──────────────────────────────────────────────────────────────────────────
 * Resumen visual del periodo
 *
 * Quien lee este tablero a diario es Gerencia, y pidio expresamente no tener
 * que desplazar la pantalla hacia abajo. La respuesta es un riel horizontal de
 * tarjetas arriba del todo: cada seccion larga deja aqui su cifra, un grafico
 * de apoyo y un boton que lleva a la seccion solo cuando hace falta el detalle.
 *
 * Ninguna tarjeta pide datos nuevos al servidor: todas se derivan de lo que las
 * secciones ya cargaron. Anadir llamadas para el resumen habria duplicado el
 * trafico de una pantalla que ya dispara cuatro peticiones al abrirse.
 * ───────────────────────────────────────────────────────────────────────── */

const isDark = computed(() => theme.global.current.value.dark);

/**
 * Raiz del motor de revelado del design system. La clave de reinicio vuelve a
 * enganchar la cascada cuando llegan datos nuevos: sin ella, las tarjetas que se
 * montan despues de la primera carga se quedarian con la opacidad en cero que
 * les puso el motor.
 */
const motionRoot = useRevealMotion<HTMLElement>(() =>
  [
    orders.value.length,
    equipmentRows.value.length,
    primingRows.value.length,
    systemSections.value.length,
    maintenanceCostTabs.value.length,
  ].join("|"),
);

/* --- Rango del reporte --------------------------------------------------- */

/** `Date` local -> `YYYY-MM-DD`, que es lo que espera un `input[type=date]`. */
function toInputDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Hoy como `Date`, construido al mediodia.
 *
 * Partir de `currentDateInputValue()` y no de `new Date()` mantiene el tablero
 * pegado a la misma nocion de "hoy" que ya usa el resto de la vista; el mediodia
 * evita que sumar o restar dias cruce de fecha por el cambio de horario.
 */
function todayAtNoon(): Date {
  return new Date(`${currentDateInputValue()}T12:00:00`);
}

/**
 * Rangos de uso diario.
 *
 * "Mes anterior" existe porque es la comparacion que se pide en cada cierre, y
 * calcularla a mano es justo donde se cuela un dia de mas o de menos.
 */
const rangePresets = computed(() => {
  const today = todayAtNoon();
  const hoy = toInputDate(today);

  const haceSieteDias = new Date(today);
  haceSieteDias.setDate(haceSieteDias.getDate() - 6);

  const inicioDeMes = new Date(today.getFullYear(), today.getMonth(), 1, 12);
  // Dia 0 del mes actual es el ultimo del anterior: asi no hay que saber si el
  // mes tenia 28, 30 o 31 dias.
  const finMesAnterior = new Date(today.getFullYear(), today.getMonth(), 0, 12);
  const inicioMesAnterior = new Date(
    finMesAnterior.getFullYear(),
    finMesAnterior.getMonth(),
    1,
    12,
  );

  return [
    { key: "hoy", label: "Hoy", from: hoy, to: hoy },
    {
      key: "semana",
      label: "Últimos 7 días",
      from: toInputDate(haceSieteDias),
      to: hoy,
    },
    {
      key: "mes",
      label: "Este mes",
      from: toInputDate(inicioDeMes),
      to: hoy,
    },
    {
      key: "mes-anterior",
      label: "Mes anterior",
      from: toInputDate(inicioMesAnterior),
      to: toInputDate(finMesAnterior),
    },
  ].map((preset) => ({
    ...preset,
    active: preset.from === startDate.value && preset.to === endDate.value,
  }));
});

function applyRangePreset(preset: { from: string; to: string }) {
  startDate.value = preset.from;
  endDate.value = preset.to;
  void refreshRange();
}

/**
 * Recarga TODO lo que cuelga del rango principal.
 *
 * "Reportes del sistema" tambien se alimenta de `startDate`/`endDate`, pero
 * hasta ahora solo se refrescaba con su propio boton "Actualizar": cambiar el
 * rango arriba dejaba esa seccion mostrando el rango viejo sin avisar. Con el
 * resumen en tarjetas eso pasaba a ser visible — dos tarjetas lado a lado
 * hablando de periodos distintos — asi que el boton "Mostrar" recarga las dos.
 *
 * El costo comparte el mismo rango. Así, cualquier ventana de detalle abierta
 * representa exactamente los filtros visibles en la cabecera.
 */
async function refreshRange() {
  rotationRange.value = { desde: startDate.value, hasta: endDate.value };
  maintenanceCostStart.value = startDate.value;
  maintenanceCostEnd.value = endDate.value;
  await Promise.all([
    loadReport(),
    loadSystemReports(),
    loadMaintenanceCostReport(),
  ]);
}

/**
 * El `ref` de plantilla se resuelve por funcion, no por cadena: en este repo la
 * raiz puede ser un componente y ahi `ref="x"` devolveria la instancia, no el
 * elemento, dejando al motor sin raiz y en silencio.
 */
function setMotionRoot(el: unknown) {
  motionRoot.value = resolveMotionElement(el);
}

/**
 * Azul / ambar / verde, el mismo semaforo que ya usaban las tarjetas de estado.
 * Se toma de `chart-theme.ts` en vez de escribir los hex a mano porque esos
 * tonos ya estan verificados contra las dos superficies y en modo oscuro.
 */
const orderStatusColors = computed<Record<StatusKey, string>>(() => {
  const estado = chartStatus(isDark.value);
  return {
    planned: seriesColor(0, isDark.value),
    open: estado.warning,
    in_progress: seriesColor(2, isDark.value),
    review: seriesColor(3, isDark.value),
    closed: estado.good,
    annulled: estado.critical,
  };
});

const totalOrders = computed(() => orders.value.length);

const orderStatusPoints = computed(() =>
  statusCards.value.map((status) => ({
    label: status.label.replace(/^Órdenes\s+/i, ""),
    value: status.count,
    valueLabel: `${formatCount(status.count)} OT`,
    color: orderStatusColors.value[status.key],
  })),
);

/* --- Tendencia de ordenes ------------------------------------------------ */

/** Cuantos puntos dibuja la linea. Mas de ocho en 116px de alto no se leen. */
const TREND_BUCKETS = 8;
const TREND_LABEL_FORMAT = new Intl.DateTimeFormat("es-EC", {
  day: "2-digit",
  month: "short",
});
const DAY_MS = 86_400_000;

/**
 * Tramos del rango. Con rangos cortos cada tramo es un dia; con rangos largos se
 * agrupan para que la linea siga teniendo como mucho ocho puntos.
 */
const trendBuckets = computed<{ start: number; label: string }[]>(() => {
  const from = Date.parse(`${startDate.value}T12:00:00`);
  const to = Date.parse(`${endDate.value}T12:00:00`);
  if (Number.isNaN(from) || Number.isNaN(to) || to < from) return [];

  const totalDays = Math.round((to - from) / DAY_MS) + 1;
  const size = Math.max(1, Math.ceil(totalDays / TREND_BUCKETS));
  const buckets: { start: number; label: string }[] = [];
  for (let day = 0; day < totalDays; day += size) {
    const at = from + day * DAY_MS;
    buckets.push({ start: at, label: TREND_LABEL_FORMAT.format(new Date(at)) });
  }
  return buckets;
});

/**
 * La fecha se recorta a `YYYY-MM-DD` y se reconstruye al mediodia. Interpretar
 * `2026-09-01` con `new Date()` da medianoche UTC, que en UTC-5 cae en el dia
 * anterior: la orden saltaria de tramo.
 */
function orderBucketIndex(order: AnyRow): number {
  const buckets = trendBuckets.value;
  if (!buckets.length) return -1;

  const iso = String(
    order?.fecha || order?.created_at || order?.started_at || "",
  ).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return -1;

  const at = Date.parse(`${iso}T12:00:00`);
  if (Number.isNaN(at)) return -1;

  let index = -1;
  buckets.forEach((bucket, position) => {
    if (at >= bucket.start) index = position;
  });
  return index;
}

function orderTrendPoints(status: StatusKey) {
  const buckets = trendBuckets.value;
  if (!buckets.length) return [];

  const counts = new Array<number>(buckets.length).fill(0);
  for (const order of groupedOrders.value[status]) {
    const index = orderBucketIndex(order);
    if (index >= 0) counts[index] = (counts[index] ?? 0) + 1;
  }
  return buckets.map((bucket, index) => {
    const total = counts[index] ?? 0;
    return {
      label: bucket.label,
      value: total,
      valueLabel: `${formatCount(total)} órdenes`,
    };
  });
}

const statusRailCards = computed(() =>
  statusCards.value.map((status) => ({
    ...status,
    accent: orderStatusColors.value[status.key],
    points: orderTrendPoints(status.key),
  })),
);

/* --- Aceite -------------------------------------------------------------- */

/**
 * Tope de columnas en las tarjetas del resumen: en su ancho, mas de cinco
 * etiquetas no caben sin truncar.
 */
const CHART_TOP = 5;

/**
 * Tope de barras de los rankings del detalle. Son horizontales y el nombre va
 * entero a la izquierda, asi que caben mas; el resto sigue en la tabla.
 */
const RANKING_TOP = 8;

/**
 * Alto de un ranking horizontal: una banda fija por barra, para que con pocas
 * barras no queden gruesas ni separadas por un vacio. Con `fill` la tarjeta
 * centra el grafico en el alto que le sobre.
 */
function rankingChartHeight(count: number) {
  return `${Math.max(count, 3) * 32 + 8}px`;
}

const sortedOilEquipment = computed(() =>
  [...equipmentRows.value]
    .map((row) => ({
      row,
      key: equipmentKey(row),
      label: equipmentLabel(row),
      cantidad: Number(row.total_cantidad || 0),
      costo: Number(row.total_costo || 0),
    }))
    .filter((entry) => entry.cantidad > 0)
    .sort((left, right) => right.cantidad - left.cantidad),
);

const topOilEquipmentPoints = computed(() =>
  sortedOilEquipment.value.slice(0, CHART_TOP).map((entry, index) => ({
    key: entry.key,
    label: equipmentChartLabel(entry.row),
    tooltipLabel: entry.label,
    value: entry.cantidad,
    valueLabel: `${formatNumber(entry.cantidad)} gal`,
    color: seriesColor(index, isDark.value),
  })),
);

/**
 * Ranking del detalle: una sola serie y por tanto un solo color, el de la
 * tarjeta. El eje lleva el nombre de campo y el tooltip la etiqueta completa.
 */
const oilEquipmentRankingPoints = computed(() =>
  sortedOilEquipment.value.slice(0, RANKING_TOP).map((entry) => ({
    key: entry.key,
    label: equipmentChartLabel(entry.row),
    tooltipLabel: entry.label,
    value: entry.cantidad,
    valueLabel: `${formatNumber(entry.cantidad)} gal`,
  })),
);

/**
 * Reparto del consumo. A partir del quinto equipo se pliega en "Otros equipos":
 * es la regla de `chart-theme.ts` — la paleta validada tiene cinco tonos y no se
 * cicla para no repetir color entre equipos distintos.
 */
const oilSharePoints = computed(() => {
  const rows = sortedOilEquipment.value;
  const points = rows.slice(0, 4).map((entry, index) => ({
    key: entry.key,
    label: entry.label,
    value: entry.cantidad,
    valueLabel: `${formatNumber(entry.cantidad)} gal`,
    color: seriesColor(index, isDark.value),
  }));

  const resto = rows
    .slice(4)
    .reduce((acc, entry) => acc + entry.cantidad, 0);
  if (resto > 0) {
    points.push({
      key: "otros-equipos",
      label: `Otros equipos (${formatCount(rows.length - 4)})`,
      value: resto,
      valueLabel: `${formatNumber(resto)} gal`,
      color: seriesColor(4, isDark.value),
    });
  }
  return points;
});

/**
 * La barra devuelve la clave de su equipo, no solo la etiqueta: hay equipos
 * homonimos ("SSA", "SUB ESTACION") y por nombre se abria el que no era.
 */
function openEquipmentFromChart(point: { key?: string; label: string }) {
  const match = equipmentRows.value.find((row) =>
    point.key
      ? equipmentKey(row) === point.key
      : equipmentChartLabel(row) === point.label,
  );
  if (match) openEquipmentDetail(match);
}

const oilOrderRankingPoints = computed(() =>
  oilOrdersRanked.value.slice(0, RANKING_TOP).map((row) => {
    const code = String(row.work_order_code || "Sin código");
    const equipment = String(row.equipment_label || "").trim();
    return {
      key: String(row.work_order_id || code),
      label: code,
      tooltipLabel: equipment ? `${code} · ${equipment}` : code,
      value: Number(row.cantidad || 0),
      valueLabel: `${formatNumber(row.cantidad)} gal`,
    };
  }),
);

function openOilOrderFromChart(point: { key?: string }) {
  const row = oilOrdersRanked.value.find(
    (order) => String(order.work_order_id || order.work_order_code) === point.key,
  );
  if (!row?.work_order_id) return;
  void openOrderDetail({
    ...row,
    id: row.work_order_id,
    code: row.work_order_code,
  });
}

const oilCostPoints = computed(() =>
  [...sortedOilEquipment.value]
    .filter((entry) => entry.costo > 0)
    .sort((left, right) => right.costo - left.costo)
    .slice(0, RANKING_TOP)
    .map((entry) => ({
      key: entry.key,
      label: equipmentChartLabel(entry.row),
      tooltipLabel: entry.label,
      value: entry.costo,
      valueLabel: formatCurrency(entry.costo),
    })),
);

/* --- Cebado -------------------------------------------------------------- */

const primingTotals = computed(() =>
  primingRows.value.reduce(
    (acc, row) => {
      const criticas = Number(row?.ots_criticas || 0);
      const seguimiento = Number(row?.ots_seguimiento || 0);
      const cebados = Number(row?.ots_cebado || 0);
      acc.critical += criticas;
      acc.warning += seguimiento;
      // Lo que no esta marcado como critico ni en seguimiento es normal. No
      // viene como columna propia: se deduce del total de cebados.
      acc.good += Math.max(0, cebados - criticas - seguimiento);
      acc.orders += cebados;
      acc.gallons += Number(row?.galones_periodo || 0);
      acc.cost += Number(row?.costo_aceite || 0);
      return acc;
    },
    { good: 0, warning: 0, critical: 0, orders: 0, gallons: 0, cost: 0 },
  ),
);

const primingLevelPoints = computed(() => {
  const estado = chartStatus(isDark.value);
  const totals = primingTotals.value;
  return [
    {
      label: "Normal",
      value: totals.good,
      valueLabel: `${formatCount(totals.good)} OT`,
      color: estado.good,
    },
    {
      label: "Seguimiento",
      value: totals.warning,
      valueLabel: `${formatCount(totals.warning)} OT`,
      color: estado.warning,
    },
    {
      label: "Crítico",
      value: totals.critical,
      valueLabel: `${formatCount(totals.critical)} OT`,
      color: estado.critical,
    },
  ];
});

/* --- Inventario ---------------------------------------------------------- */

const inventoryFlowPoints = computed(() => {
  const estado = chartStatus(isDark.value);
  return [
    {
      label: "Ingresó",
      value: Number(inventoryTotals.value.entradas || 0),
      valueLabel: formatNumber(inventoryTotals.value.entradas),
      color: estado.good,
    },
    {
      label: "Salió",
      value: Number(inventoryTotals.value.salidas || 0),
      valueLabel: formatNumber(inventoryTotals.value.salidas),
      color: seriesColor(1, isDark.value),
    },
  ];
});

const inventorySummaryHelper = computed(() => {
  const materiales = `${formatNumber(inventoryTotals.value.materiales, 0)} materiales`;
  return canViewCosts.value
    ? `${materiales} · ${formatCurrency(inventoryTotals.value.costo_total)}`
    : materiales;
});

/* --- Reportes del sistema y costo de mantenimiento ------------------------ */

const systemVolumePoints = computed(() =>
  systemSections.value.map((section, index) => ({
    label: section.title,
    value: section.count,
    valueLabel: `${formatCount(section.count)} filas`,
    color: seriesColor(index, isDark.value),
  })),
);

const systemTotalRows = computed(() =>
  systemSections.value.reduce((acc, section) => acc + section.count, 0),
);

/** Las pestanas por tipo de equipo, sin el "Totalizado", que es su suma. */
const maintenanceCostTypeTabs = computed(() =>
  maintenanceCostTabs.value.filter(
    (tab) => tab.key !== MAINTENANCE_COST_TOTAL_TAB,
  ),
);

const maintenanceCostPoints = computed(() =>
  [...maintenanceCostTypeTabs.value]
    .filter((tab) => tab.totalCosto > 0)
    .sort((left, right) => right.totalCosto - left.totalCosto)
    .slice(0, CHART_TOP)
    .map((tab, index) => ({
      label: tab.title,
      value: tab.totalCosto,
      valueLabel: formatCurrency(tab.totalCosto),
      color: seriesColor(index, isDark.value),
    })),
);

const maintenanceCostTotalTab = computed(() =>
  maintenanceCostTabs.value.find(
    (tab) => tab.key === MAINTENANCE_COST_TOTAL_TAB,
  ),
);

const maintenanceCostTotal = computed(
  () => maintenanceCostTotalTab.value?.totalCosto ?? 0,
);

function reportChartPoints(points: Array<{ label: string; value: number }>) {
  return points.map((point) => ({
    label: point.label,
    value: Number(point.value || 0),
  }));
}

/* --- Consolidados por marca ----------------------------------------------- */

type ConsolidatedOrder = {
  id: string;
  status: StatusKey;
  brand: string;
  materials: number;
  labor: number;
  total: number;
};

type OrderTotals = {
  count: number;
  materials: number;
  labor: number;
  total: number;
};

/** Estados que suman al costo de mantenimiento; las anuladas van aparte. */
const CONSOLIDATED_STATUS_KEYS: StatusKey[] = [
  "planned",
  "open",
  "in_progress",
  "review",
  "closed",
];

const PROJECT_STACK_LABEL = "OT Proyecto";

function isProjectOrder(order: AnyRow) {
  return (
    order?.es_proyecto === true ||
    String(order?.type || "").trim().toUpperCase() === "PROYECTO" ||
    String(order?.maintenance_kind || "").trim().toUpperCase() === "PROYECTO"
  );
}

function statusShortLabel(status: StatusKey) {
  const card = statusCards.value.find((item) => item.key === status);
  return String(card?.label || status).replace(/^Órdenes\s+/i, "");
}

function capitalizeLabel(value: string) {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}

function sumConsolidated(list: ConsolidatedOrder[]): OrderTotals {
  return list.reduce<OrderTotals>(
    (acc, order) => ({
      count: acc.count + 1,
      materials: acc.materials + order.materials,
      labor: acc.labor + order.labor,
      total: acc.total + order.total,
    }),
    { count: 0, materials: 0, labor: 0, total: 0 },
  );
}

/** Desglose por marca, de la que mas costo a la que menos. */
function brandBreakdown(list: ConsolidatedOrder[]) {
  const byBrand = new Map<string, ConsolidatedOrder[]>();
  for (const order of list) {
    byBrand.set(order.brand, [...(byBrand.get(order.brand) ?? []), order]);
  }
  return [...byBrand.entries()]
    .map(([brand, items]) => ({ brand, ...sumConsolidated(items) }))
    .sort(
      (left, right) =>
        right.total - left.total ||
        right.count - left.count ||
        left.brand.localeCompare(right.brand, "es"),
    );
}

/**
 * El consolidado de OT es el costo de mantenimiento partido por estado.
 *
 * Antes se armaba desde el listado de OT: contaba tambien las OT Proyecto (que
 * el costo de mantenimiento no incluye) y sumaba mano de obra que el otro no
 * sumaba, asi que el mismo periodo daba dos totales. Ahora las ordenes de
 * mantenimiento salen de las MISMAS filas de `costo_mantenimiento`, con la
 * misma mano de obra, y lo que no es mantenimiento (OT Proyecto) o no suma
 * (anuladas) se muestra aparte.
 */
function buildOrdersConsolidation(payload: AnyRow | null) {
  const labor = laborCostByOrder(payload);
  const consumed = consumedMaterialCostByOrder(payload);
  const reportCatalog: AnyRow[] = Array.isArray(payload?.catalogs?.equipos)
    ? payload.catalogs.equipos
    : [];
  const listed = new Map(
    orders.value.map((row) => [String(row?.id || "").trim(), row]),
  );
  const costRows = payload?.reports?.costo_mantenimiento?.rows;
  const maintenance: ConsolidatedOrder[] = enrichMaintenanceCostRows(
    Array.isArray(costRows) ? costRows : [],
    labor,
  ).map((row) => {
    const id = String(row.work_order_id || "").trim();
    const listRow = listed.get(id);
    return {
      id,
      status: orderStatus(listRow ?? { status_workflow: row.work_order_status }),
      brand: equipmentBrand(listRow ? { ...row, ...listRow } : row, reportCatalog),
      materials: Number(row.costo_materiales || 0),
      labor: Number(row.costo_mano_obra || 0),
      total: Number(row.total_costo || 0),
    };
  });

  const maintenanceIds = new Set(maintenance.map((order) => order.id));
  const projects: ConsolidatedOrder[] = [];
  const others: ConsolidatedOrder[] = [];
  const annulled: ConsolidatedOrder[] = [];
  for (const row of orders.value) {
    const id = String(row?.id || "").trim();
    if (!id || maintenanceIds.has(id)) continue;
    const status = orderStatus(row);
    const brand = equipmentBrand(row, reportCatalog);
    if (status === "annulled") {
      annulled.push({ id, status, brand, materials: 0, labor: 0, total: 0 });
      continue;
    }
    const materials = consumed.get(id) || 0;
    const manoObra = labor.get(id) || 0;
    const entry = {
      id,
      status,
      brand,
      materials,
      labor: manoObra,
      total: materials + manoObra,
    };
    if (isProjectOrder(row)) projects.push(entry);
    else others.push(entry);
  }
  return { maintenance, projects, others, annulled };
}

type OrdersConsolidation = ReturnType<typeof buildOrdersConsolidation>;

/**
 * Tabla del consolidado: cada estado con sus marcas sangradas debajo, el total
 * de mantenimiento y, aparte, lo que no suma a ese total.
 */
function ordersConsolidationTable(data: OrdersConsolidation) {
  const rows: AnyRow[] = [];
  const kinds: ReportRowKind[] = [];
  const push = (kind: ReportRowKind, label: string, totals: OrderTotals, withCost = true) => {
    rows.push({
      estado: label,
      ordenes: totals.count,
      materiales: withCost ? totals.materials : "",
      mano_obra: withCost ? totals.labor : "",
      costo: withCost ? totals.total : "",
    });
    kinds.push(kind);
  };

  for (const status of CONSOLIDATED_STATUS_KEYS) {
    const inStatus = data.maintenance.filter((order) => order.status === status);
    const card = statusCards.value.find((item) => item.key === status);
    push("group", String(card?.label || status), sumConsolidated(inStatus));
    for (const brand of brandBreakdown(inStatus)) push("detail", brand.brand, brand);
  }
  push("total", "Total mantenimiento", sumConsolidated(data.maintenance));

  if (data.projects.length) {
    push(
      "group",
      `${PROJECT_STACK_LABEL} · fuera del costo de mantenimiento`,
      sumConsolidated(data.projects),
    );
    for (const status of CONSOLIDATED_STATUS_KEYS) {
      const inStatus = data.projects.filter((order) => order.status === status);
      if (inStatus.length) {
        push("detail", capitalizeLabel(statusShortLabel(status)), sumConsolidated(inStatus));
      }
    }
  }
  if (data.others.length) {
    push("group", "Otras OT · fuera del costo de mantenimiento", sumConsolidated(data.others));
    for (const brand of brandBreakdown(data.others)) push("detail", brand.brand, brand);
  }
  if (data.annulled.length) {
    push("group", "Órdenes anuladas · no suman", sumConsolidated(data.annulled), false);
    for (const brand of brandBreakdown(data.annulled)) {
      push("detail", brand.brand, brand, false);
    }
  }
  return { rows, kinds };
}

/**
 * Barras de ordenes por estado partidas por marca. Las OT Proyecto llevan su
 * propio tramo: su "marca" es la del modulo de proyectos, que no es un equipo.
 */
function ordersConsolidationChart(data: OrdersConsolidation): ReportChart {
  const statuses: StatusKey[] = [...CONSOLIDATED_STATUS_KEYS, "annulled"];
  const branded = [...data.maintenance, ...data.others, ...data.annulled];
  const brandCounts = new Map<string, number>();
  for (const order of branded) {
    brandCounts.set(order.brand, (brandCounts.get(order.brand) || 0) + 1);
  }
  const brands = [...brandCounts.entries()]
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0], "es"))
    .map(([brand]) => brand);
  const countIn = (list: ConsolidatedOrder[], status: StatusKey, brand?: string) =>
    list.filter(
      (order) => order.status === status && (brand === undefined || order.brand === brand),
    ).length;

  const stacks = brands.map((brand) => ({
    name: brand,
    values: statuses.map((status) => countIn(branded, status, brand)),
  }));
  if (data.projects.length) {
    stacks.push({
      name: PROJECT_STACK_LABEL,
      values: statuses.map((status) => countIn(data.projects, status)),
    });
  }
  return {
    title: "Órdenes por estado y marca",
    type: "bar",
    heightScale: 1.2,
    unit: "órdenes",
    points: statuses.map((status) => ({
      label: capitalizeLabel(statusShortLabel(status)),
      value: countIn(branded, status) + countIn(data.projects, status),
    })),
    stacks,
  };
}

/**
 * Costo por marca de las unidades de generacion. El grafico decia una sola
 * barra, "Unidades de generacion", que no informa nada cuando casi todo el
 * mantenimiento es de UG; partido por marca se ve cuanto se lleva cada
 * fabricante. SSA tiene su propia barra y el resto conserva "Otros equipos".
 */
function maintenanceCostBrandPoints() {
  const generation = maintenanceCostTabs.value.find(
    (tab) => tab.key === MAINTENANCE_COST_GENERATION_TAB,
  );
  const other = maintenanceCostTabs.value.find(
    (tab) => tab.key === MAINTENANCE_COST_OTHER_TAB,
  );
  const reportCatalog: AnyRow[] = Array.isArray(
    maintenanceCostPayload.value?.catalogs?.equipos,
  )
    ? maintenanceCostPayload.value.catalogs.equipos
    : [];
  const byBrand = new Map<string, number>();
  for (const row of generation?.rawRows ?? []) {
    const brand = equipmentBrand(row, reportCatalog);
    byBrand.set(brand, (byBrand.get(brand) || 0) + Number(row?.total_costo || 0));
  }
  let otherCost = 0;
  for (const row of other?.rawRows ?? []) {
    const cost = Number(row?.total_costo || 0);
    if (isSsaReportRow(row, reportCatalog)) {
      byBrand.set("SSA", (byBrand.get("SSA") || 0) + cost);
    } else {
      otherCost += cost;
    }
  }
  const points = [...byBrand.entries()]
    .filter(([, value]) => value > 0)
    .sort((left, right) => right[1] - left[1])
    .map(([brand, value]) => ({ label: brand, value }));
  if (otherCost > 0) {
    points.push({ label: "Otros equipos", value: otherCost });
  }
  return points;
}

/**
 * Columnas del PDF del costo de mantenimiento, con ancho declarado para que
 * conserven su legibilidad en un A4. La lista de materiales se reemplaza por cuantos son
 * ("Ítems"): impresa, una fila con trece materiales ocupaba media pagina.
 */
const MAINTENANCE_COST_PDF_COLUMNS: SectionReportColumn[] = [
  { key: "work_order_code", title: "OT", width: 10 },
  { key: "work_order_status", title: "Estado", width: 10 },
  { key: "maintenance_kind_label", title: "Tipo", width: 10 },
  { key: "fecha_referencia", title: "Fecha", width: 10 },
  { key: "equipment_name", title: "Equipo", width: 26 },
  { key: "plan_name", title: "Plan", width: 17 },
  { key: "horometro_actual_ot", title: "Horómetro", format: "horometer", width: 10 },
  { key: "horas_a_realizar_ot", title: "Horas", format: "hours", width: 10 },
  { key: "total_costo", title: "Costo total", format: "currency", width: 11 },
  { key: "total_cantidad", title: "Cantidad", format: "number", width: 10 },
  { key: "items", title: "Ítems", width: 10 },
];

function maintenanceCostEquipmentLabel(row: AnyRow) {
  const label = String(row?.equipment_name || row?.equipment_label || "");
  return isSsaReportRow(row)
    ? label.replace(/^N\/A\s*\|\s*/i, "SSA | ")
    : label;
}

function maintenanceCostPdfRow(row: AnyRow) {
  const horometro = Number(row?.horometro_actual_ot);
  return {
    work_order_code: row?.work_order_code || "",
    work_order_status: formatSystemStatus(row?.work_order_status),
    maintenance_kind_label: row?.maintenance_kind_label || "",
    fecha_referencia: formatAppDateOnly(row?.fecha_referencia, ""),
    equipment_name: maintenanceCostEquipmentLabel(row),
    plan_name: row?.plan_name || "",
    horometro_actual_ot: Number.isFinite(horometro) && horometro > 0 ? horometro : "",
    horas_a_realizar_ot: Number(row?.horas_a_realizar_ot || 0),
    total_costo: Number(row?.total_costo || 0),
    total_cantidad: Number(row?.total_cantidad || 0),
    items: Number(row?.total_materiales || 0),
  };
}

/**
 * Previsualiza el consolidado de la tarjeta usando exactamente los datos ya
 * filtrados en pantalla. El PDF incluye cifra, gráfico y tabla; no dispara una
 * consulta paralela que pudiera devolver un rango distinto.
 */
async function previewSummaryPdf(section: SectionWorkspaceKey) {
  const common = {
    subtitle: `Período: ${rangeLabel.value}`,
    fileName: `dashboard-gerencia-${section}-${startDate.value}-${endDate.value}`,
    compactPdf: true,
  };

  if (section === "orders") {
    // Siempre con el reporte de sistema, tambien sin permiso de costos: de ahi
    // sale que OT son de mantenimiento, para que el conteo cuadre con el
    // consolidado de costo de mantenimiento. Los importes se ocultan igual.
    const { data } = await api.get("/kpi_maintenance/inteligencia/reportes-sistema", {
      params: { from: startDate.value, to: endDate.value, group_by: "OT" },
    });
    orderCostsPayload.value = unwrap(data);
    const consolidation = buildOrdersConsolidation(orderCostsPayload.value);
    const table = ordersConsolidationTable(consolidation);
    const maintenanceTotals = sumConsolidated(consolidation.maintenance);
    await sectionPreview.open(
      "pdf",
      buildSectionReport({
        ...common,
        title: "Consolidado de órdenes de trabajo",
        columns: [
          { key: "estado", title: "Estado / marca", width: 34 },
          { key: "ordenes", title: "Órdenes", width: 10 },
          ...(canViewCosts.value
            ? ([
                { key: "materiales", title: "Materiales", format: "currency", width: 14 },
                { key: "mano_obra", title: "Mano de obra", format: "currency", width: 14 },
                { key: "costo", title: "Costo total", format: "currency", width: 14 },
              ] as SectionReportColumn[])
            : []),
        ],
        rows: table.rows,
        rowKinds: table.kinds,
        note: canViewCosts.value
          ? "Costo total = materiales + mano de obra. El total de mantenimiento es el mismo del consolidado de costo de mantenimiento; las OT Proyecto y las anuladas van aparte y no suman."
          : "Las OT Proyecto y las anuladas van aparte del total de mantenimiento.",
        summary: [
          { label: "Órdenes de mantenimiento", value: maintenanceTotals.count },
          ...(canViewCosts.value
            ? [{ label: "Costo de mantenimiento", value: formatCurrency(maintenanceTotals.total) }]
            : []),
          ...(consolidation.projects.length
            ? [{ label: "OT Proyecto (aparte)", value: consolidation.projects.length }]
            : []),
          ...(consolidation.annulled.length
            ? [{ label: "Anuladas (no suman)", value: consolidation.annulled.length }]
            : []),
        ],
        charts: [ordersConsolidationChart(consolidation)],
      }),
    );
    return;
  }

  if (section === "oil") {
    await sectionPreview.open("pdf", await loadOilExportReport());
    return;
  }

  if (section === "priming") {
    await sectionPreview.open("pdf", await loadPrimingExportReport());
    return;
  }

  if (section === "inventory") {
    await sectionPreview.open("pdf", await loadInventoryExportReport());
    return;
  }

  if (section === "system") {
    await sectionPreview.open(
      "pdf",
      buildSectionReport({
        ...common,
        title: "Consolidado de reportes del sistema",
        columns: [
          { key: "reporte", title: "Reporte" },
          { key: "filas", title: "Filas", format: "number" },
        ],
        rows: systemSections.value.map((item) => ({
          reporte: item.title,
          filas: item.count,
        })),
        summary: [{ label: "Filas disponibles", value: systemTotalRows.value }],
        charts: [
          {
            title: "Volumen por reporte",
            type: "bar",
            unit: "filas",
            points: reportChartPoints(systemVolumePoints.value),
          },
        ],
      }),
    );
    return;
  }

  const totalTab = maintenanceCostTotalTab.value;
  await sectionPreview.open(
    "pdf",
    buildSectionReport({
      ...common,
      title: "Consolidado de costo de mantenimiento",
      // Las once columnas no se leen bien de pie. La orientación automática
      // elige horizontal y fitColumnsToPage evita fragmentarlas entre hojas.
      columns: MAINTENANCE_COST_PDF_COLUMNS,
      rows: (totalTab?.rawRows ?? []).map(maintenanceCostPdfRow),
      summary: [
        { label: "Costo materiales", value: formatCurrency(totalTab?.totalMateriales ?? 0) },
        { label: "Mano de obra", value: formatCurrency(totalTab?.totalManoObra ?? 0) },
        { label: "Costo total", value: formatCurrency(maintenanceCostTotal.value) },
        { label: "Registros", value: totalTab?.rows.length ?? 0 },
      ],
      charts: [
        {
          title: "Costo por marca de generación y SSA",
          type: "bar",
          unit: "USD",
          points: maintenanceCostBrandPoints(),
        },
      ],
    }),
  );
}

onBeforeUnmount(() => {
  releasePdfUrl();
  if (inventoryReloadTimer) clearTimeout(inventoryReloadTimer);
});

onMounted(() => {
  void loadReport();
  void loadUserCatalog();
  void loadSystemReports();
  void loadMaintenanceCostReport();
});
</script>

<style scoped>
.system-filters {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(220px, 100%), 1fr));
  gap: 12px;
  margin-bottom: 16px;
}

.inventory-searches {
  display: grid;
  width: min(720px, 100%);
  grid-template-columns: repeat(2, minmax(240px, 1fr));
  gap: 12px;
}

.inventory-totals {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1px;
  overflow: hidden;
  margin-top: 12px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.11);
  border-radius: 16px;
  background: rgba(var(--v-theme-on-surface), 0.11);
}

.inventory-totals article {
  display: grid;
  gap: 5px;
  min-height: 104px;
  align-content: center;
  padding: 16px 20px;
  background: rgb(var(--v-theme-surface));
}

.inventory-totals span,
.inventory-totals small {
  color: rgba(var(--v-theme-on-surface), 0.68);
}

.inventory-totals strong {
  font-size: 1.28rem;
  font-variant-numeric: tabular-nums;
}

.inventory-totals__grand {
  background: rgba(var(--manager-blue), 0.07) !important;
}

.priming-legend,
.priming-levels {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 16px;
}

.priming-legend {
  margin-bottom: 16px;
  color: rgba(var(--v-theme-on-surface), 0.72);
  font-size: 0.86rem;
}

.priming-legend span,
.priming-trend {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.priming-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
}

.priming-dot--green,
.priming-chip--verde,
.priming-chip--green {
  --priming-color: 21, 128, 61;
}

.priming-dot--amber,
.priming-chip--amarillo,
.priming-chip--amber {
  --priming-color: 180, 83, 9;
}

.priming-dot--red,
.priming-chip--rojo,
.priming-chip--red {
  --priming-color: 185, 28, 28;
}

.priming-dot {
  background: rgb(var(--priming-color));
}

.priming-chip {
  display: inline-flex;
  align-items: center;
  min-height: 28px;
  padding: 4px 10px;
  border: 1px solid rgba(var(--priming-color), 0.35);
  border-radius: 999px;
  color: rgb(var(--priming-color));
  background: rgba(var(--priming-color), 0.1);
  font-size: 0.76rem;
  font-weight: 800;
}

.priming-dialog-header {
  grid-template-columns: minmax(0, 1fr) auto;
}

.system-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 14px 2px 10px;
}

.system-section-head strong {
  display: block;
  font-size: 0.98rem;
}

.system-section-head span {
  display: block;
  font-size: 0.82rem;
  color: rgb(var(--v-theme-on-surface-variant, 100 116 139));
}

/* Atributos del material bajo su nombre: explican por que una fila sobrevive
   a los filtros de marca, categoria, unidad o aceite. */
.material-attrs {
  font-size: 0.76rem;
  color: rgb(var(--v-theme-on-surface-variant, 100 116 139));
}

/* La sumatoria cierra la tabla: se despega del zebra con un borde superior y
   se lee en negrita para no confundirla con un registro mas. */
.totals-row td {
  font-weight: 700;
  border-top: 2px solid rgb(var(--v-theme-primary, 47 108 171));
  background: rgba(var(--v-theme-primary, 47 108 171), 0.06);
  font-variant-numeric: tabular-nums;
}

/* El codigo de OT es el punto de entrada al informe: se ve como enlace pero
   sigue siendo un boton, que es lo que de verdad hace. */
.order-link {
  background: none;
  border: 0;
  padding: 0;
  font: inherit;
  font-weight: 600;
  color: rgb(var(--v-theme-primary));
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 3px;
}

.order-link:hover,
.order-link:focus-visible {
  text-decoration-thickness: 2px;
}

.pdf-preview__body {
  padding: 0;
  min-height: 60vh;
}

.pdf-preview__frame {
  width: 100%;
  height: 70vh;
  border: 0;
  display: block;
}

/* Solo las columnas cortas evitan el salto de linea. Aplicarlo a todas hacia
   la tabla desmesuradamente ancha por culpa de las celdas de texto largo. */
.system-table :deep(th) {
  white-space: nowrap;
}

.system-table :deep(td) {
  white-space: normal;
  word-break: break-word;
}

.system-table :deep(table) {
  min-width: 1120px;
}

.system-cell {
  display: -webkit-box;
  overflow: hidden;
  line-height: 1.35;
  white-space: normal;
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.system-cell--equipment {
  min-width: 260px;
}

.system-cell--plan {
  min-width: 210px;
}

.system-table :deep(td:first-child),
.system-table :deep(td:nth-child(2)),
.system-table :deep(td:nth-child(3)),
.system-table :deep(td:nth-child(4)) {
  white-space: nowrap;
}

.ordenes-table {
  border: 1px solid rgba(var(--v-theme-on-surface), 0.11);
  border-radius: 14px;
  overflow: hidden;
}

.ordenes-table :deep(td),
.ordenes-table :deep(th) {
  white-space: normal;
}

.list-cell-empty {
  color: rgba(var(--v-theme-on-surface), 0.55);
}

.detailed-report {
  --manager-blue: 37, 99, 235;
  --manager-amber: 180, 83, 9;
  --manager-green: 21, 128, 61;
  display: grid;
  /* Sin columna declarada, la pista implicita se dimensiona al contenido mas
     ancho: una tabla larga estiraba TODAS las secciones (incluida la cabecera)
     y la pantalla perdia el lado derecho. `minmax(0, 1fr)` fija el ancho al
     contenedor y `min-width: 0` permite que cada seccion encoja; lo que no
     quepa se desplaza dentro de su propia caja, no empujando la pagina. */
  grid-template-columns: minmax(0, 1fr);
  width: 100%;
  max-width: none;
  margin: 0;
  gap: clamp(14px, 1.5vw, 22px);
  color: rgb(var(--v-theme-on-surface));
}

.detailed-report > * {
  min-width: 0;
}
.report-heading,
.simple-section,
.order-card,
.empty-panel {
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  background: rgb(var(--v-theme-surface));
}
.report-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding: clamp(16px, 1.5vw, 22px);
  border-radius: 24px;
  background:
    linear-gradient(135deg, rgba(var(--manager-blue), 0.11), transparent 58%),
    rgb(var(--v-theme-surface));
}
.report-heading__eyebrow {
  margin-bottom: 6px;
  color: rgb(var(--v-theme-primary));
  font-size: 0.82rem;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
.report-heading h1,
.section-title-row h2 {
  margin: 0;
  letter-spacing: -0.025em;
}
.report-heading h1 {
  font-size: clamp(1.85rem, 3vw, 2.65rem);
}
.report-heading p,
.section-title-row p {
  margin: 7px 0 0;
  color: rgba(var(--v-theme-on-surface), 0.72);
  font-size: 1rem;
}
.report-heading__actions {
  display: grid;
  min-width: min(650px, 52vw);
  gap: 12px;
}
.report-heading__dates {
  display: grid;
  grid-template-columns: repeat(2, minmax(180px, 1fr)) auto;
  align-items: center;
  gap: 12px;
}
.range-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
/* La altura (52px) la da la regla comun de la barra, unas lineas mas abajo.
   Aqui solo el texto: en mayusculas y apretado, "Últimos 7 días" se lee peor
   justo para quien mas lo necesita. */
.range-presets__btn.v-btn {
  border-radius: 12px;
  font-weight: 700;
  letter-spacing: 0;
  text-transform: none;
}
.report-heading__actions .v-btn {
  min-height: 52px;
}
.section-title-row {
  display: flex;
  align-items: end;
  justify-content: space-between;
  gap: 18px;
  margin-bottom: 18px;
}
.section-title-row h2 {
  font-size: clamp(1.4rem, 2.5vw, 1.9rem);
}
.order-search,
.oil-select {
  max-width: 380px;
}
.order-card:focus-visible,
.equipment-order-list button:focus-visible {
  outline: 4px solid rgba(var(--manager-blue), 0.28);
  outline-offset: 3px;
}
.simple-section {
  padding: clamp(22px, 3vw, 32px);
  border-radius: 24px;
}

/* Riel de resumen: es la primera pantalla del tablero, asi que sus tarjetas van
   algo mas anchas que las de los rieles de seccion — llevan grafico, leyenda y
   acciones de PDF y detalle.

   Sin degradado de fondo a proposito: el difuminado de los bordes del riel se
   funde con el color de la superficie, y sobre un degradado se notaria el corte.
   La jerarquia la lleva el titulo del riel, que es lo que toca en estilo Swiss. */
.summary-deck {
  --kpi-rail-card: clamp(400px, 30vw, 480px);
  min-height: 0;
  overflow: hidden;
}

.summary-deck :deep(.kpi-rail),
.summary-deck :deep(.kpi-rail__viewport),
.summary-deck :deep(.kpi-rail__track) {
  min-height: 0;
}

.summary-deck :deep(.kpi-insight) {
  gap: 8px;
  min-height: 366px;
  padding: 16px;
}

.section-workspace {
  display: flex;
  width: 100%;
  height: min(94dvh, 1080px);
  max-height: calc(100dvh - 24px);
  overflow: hidden;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.16);
  background: rgb(var(--v-theme-background));
}

.section-workspace__header {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 14px;
  min-width: 0;
  padding: 14px 18px;
  background: rgb(var(--v-theme-surface));
}

.section-workspace__heading {
  min-width: 0;
}

.section-workspace__heading span {
  display: block;
  color: rgba(var(--v-theme-on-surface), 0.66);
  font-size: 0.82rem;
  overflow-wrap: anywhere;
}

.section-workspace__heading h2 {
  margin: 1px 0 0;
  font-size: clamp(1.25rem, 2vw, 1.7rem);
  line-height: 1.2;
  overflow-wrap: anywhere;
}

.section-workspace__body {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  padding: clamp(16px, 2vw, 28px);
  overflow: auto;
  overscroll-behavior: contain;
}

.simple-section--workspace {
  min-width: 0;
  padding: 0;
  border: 0;
  background: transparent;
}

/* Indicadores de aceite: dos columnas que llenan el ancho de la ventana. Por
   debajo de 1100px, una: la barra horizontal necesita ancho para la etiqueta
   y la cifra. */
.oil-insights {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
  min-width: 0;
}

/* Sin la tarjeta de costo quedan tres: la ultima ocupa la fila entera en vez
   de dejar media fila vacia. */
.oil-insights > :last-child:nth-child(odd) {
  grid-column: 1 / -1;
}

@media (max-width: 1100px) {
  .oil-insights {
    grid-template-columns: minmax(0, 1fr);
  }
}

.system-filters--cost {
  grid-template-columns: repeat(auto-fit, minmax(min(210px, 100%), 1fr));
  align-items: center;
}
/* El rango va en su propia fila: los cinco filtros del reporte financiero se
   reparten debajo sin que la etiqueta larga del rango les quite ancho. */
.system-filters--cost > .v-chip {
  grid-column: 1 / -1;
  justify-self: start;
}

@media (min-width: 960px) and (min-height: 700px) {
  .detailed-report {
    height: calc(100dvh - 120px);
    min-height: 590px;
    grid-template-rows: auto auto minmax(0, 1fr);
    overflow: hidden;
  }

  .summary-deck {
    height: 100%;
    padding: clamp(14px, 1.3vw, 18px);
  }
}
.equipment-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin: 26px 0 12px;
}
.equipment-heading h3 {
  margin: 0;
  font-size: 1.08rem;
}
.equipment-heading span {
  color: rgba(var(--v-theme-on-surface), 0.65);
  font-size: 0.88rem;
}
/* Informe de equipos: una fila por maquina, columnas alineadas y altura
   acotada. Con la flota completa en pantalla, la cuadricula de tarjetas
   ocupaba media pagina y obligaba a barrer en zigzag para comparar dos
   cifras. */
.equipment-report {
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  border-radius: 16px;
  background: rgb(var(--v-theme-surface));
  overflow: hidden;
}
.equipment-report__head,
.equipment-report__row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 120px 120px 96px 28px;
  align-items: center;
  gap: 12px;
  padding: 10px 18px;
  text-align: left;
}
.equipment-report__head {
  background: rgba(var(--v-theme-on-surface), 0.045);
  color: rgba(var(--v-theme-on-surface), 0.7);
  font-size: 0.82rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.equipment-report__head span:not(:first-child),
.equipment-report__value {
  text-align: right;
}
/* Altura acotada: la seccion no puede crecer con la flota. */
.equipment-report__scroll {
  max-height: 420px;
  overflow-y: auto;
}
.equipment-report__row {
  width: 100%;
  min-height: 52px;
  border: 0;
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  background: transparent;
  color: inherit;
  font-size: 1rem;
  cursor: pointer;
  transition:
    background-color 200ms ease,
    color 200ms ease;
}
.equipment-report__scroll > .equipment-report__row:first-child {
  border-top: 0;
}
.equipment-report__row:nth-child(even) {
  background: rgba(var(--v-theme-on-surface), 0.022);
}
.equipment-report__row:hover {
  background: rgba(var(--manager-blue), 0.075);
}
.equipment-report__row:focus-visible {
  outline: 4px solid rgba(var(--manager-blue), 0.28);
  outline-offset: -4px;
}
.equipment-report__name {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.equipment-report__name strong {
  font-size: 1rem;
  font-weight: 650;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.equipment-report__value {
  font-variant-numeric: tabular-nums;
  font-size: 0.98rem;
}
/* El equipo sin consumo se atenua, pero sigue legible: es informacion, no
   ruido. Se mantiene por encima del minimo de contraste. */
.equipment-report__row--idle .equipment-report__value,
.equipment-report__row--idle .equipment-report__name strong {
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-weight: 500;
}
.equipment-heading__tools {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.oil-inventory-table {
  max-width: 760px;
}
.oil-inventory-table__opening td {
  font-weight: 600;
}
.oil-reconciliation {
  color: rgba(var(--v-theme-on-surface), 0.7);
  font-size: 0.88rem;
}
.equipment-filter {
  border-radius: 10px;
}
.compact-empty {
  padding: 22px;
  border-radius: 14px;
  color: rgba(var(--v-theme-on-surface), 0.65);
  background: rgba(var(--v-theme-on-surface), 0.045);
  text-align: center;
}
.manager-table {
  overflow: hidden;
  min-width: 0;
  max-width: 100%;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.11);
  border-radius: 18px;
}

/* El desplazamiento horizontal vive aqui dentro: la tabla ancha se recorre
   sola en vez de arrastrar el resto de la pantalla. */
.manager-table :deep(.v-table__wrapper) {
  overflow-x: auto;
}
.manager-table :deep(th) {
  height: 56px !important;
  font-size: 0.86rem !important;
}
.manager-table :deep(td) {
  height: 58px !important;
  font-size: 0.95rem !important;
}
.value-positive {
  color: rgb(var(--manager-green));
  font-weight: 800;
}
.value-negative {
  color: rgb(var(--manager-amber));
  font-weight: 800;
}
.empty-table {
  padding: 48px 16px;
  color: rgba(var(--v-theme-on-surface), 0.65);
}
.list-dialog,
/* El cuerpo del detalle es quien desplaza, no la pagina.
   Con la tarjeta a `max-height` pero sin columna flexible, al reducir el alto
   util (zoom al 100% o mas, o una pantalla mas baja) el contenido se recortaba
   sin barra: se veia la cabecera de la tabla y las filas quedaban fuera. */
.detail-dialog {
  display: flex;
  flex-direction: column;
  max-height: 90vh;
}
/* Volver a la izquierda, titulo al centro y cerrar a la derecha; la accion
   principal (previsualizar, descargar) va en su propia fila centrada.
   Antes iban las tres en un contenedor que heredaba `display: grid` de la
   regla de abajo y quedaban una encima de otra. */
.dialog-header {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: start;
  gap: 10px 14px;
  padding: 24px 26px;
  white-space: normal;
}
.dialog-header > div {
  display: grid;
  gap: 3px;
  min-width: 0;
}
.dialog-header__nav {
  align-self: start;
  flex: 0 0 auto;
}
.dialog-header > .dialog-header__cta {
  grid-column: 1 / -1;
  display: flex;
  justify-content: center;
}
.dialog-header span {
  color: rgb(var(--v-theme-primary));
  font-size: 0.92rem;
  font-weight: 850;
}
.dialog-header strong {
  font-size: 1.35rem;
}
.dialog-header small {
  color: rgba(var(--v-theme-on-surface), 0.68);
  font-size: 0.92rem;
}
/* Un grid sin `grid-template-columns` se dimensiona al contenido mas ancho:
   una tabla larga estiraba la modal entera. La columna explicita y el
   `min-width: 0` de los hijos la mantienen dentro de su caja.

   `grid-auto-rows: max-content` + `align-content: start` son lo que hace que la
   modal se pueda leer en pantallas bajas: un grid con alto definido reparte ese
   alto entre sus filas `auto` y las COMPRIME por debajo de su contenido en vez
   de desbordar, asi que el `overflow-y` de abajo no llegaba a activarse nunca.
   Medido en el caso del detalle de cebado: la tabla quedaba en 54 px (solo el
   pie), con `.v-table__wrapper` a 0 px recortado por su `overflow: hidden`,
   mientras `tbody` media 163 px. Con las filas a contenido, el cuerpo desborda,
   aparece la barra y vuelven a verse cabecera y registros. */
.list-dialog__body,
.detail-dialog__body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-auto-rows: max-content;
  align-content: start;
  gap: 20px;
  padding: 24px 26px 30px;
}

.list-dialog__body > *,
.detail-dialog__body > * {
  min-width: 0;
}

.detail-dialog__body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
}
.orders-list,
.orders-loading {
  display: grid;
  gap: 12px;
}
.order-card {
  display: grid;
  grid-template-columns: minmax(240px, 1.3fr) minmax(410px, 2fr) auto;
  align-items: center;
  gap: 22px;
  width: 100%;
  min-height: 112px;
  padding: 20px 22px;
  border-radius: 18px;
  color: inherit;
  text-align: left;
  cursor: pointer;
}
.order-card:hover {
  border-color: rgba(var(--manager-blue), 0.5);
  box-shadow: 0 10px 28px rgba(15, 23, 42, 0.09);
}
.order-card__code {
  color: rgb(var(--v-theme-primary));
  font-size: 1rem;
  font-weight: 850;
}
.order-card__title {
  margin-top: 3px;
  font-size: 1.08rem;
  font-weight: 750;
}
.order-card__equipment {
  margin-top: 7px;
  color: rgba(var(--v-theme-on-surface), 0.72);
  font-size: 0.94rem;
}
.order-card__facts {
  display: grid;
  grid-template-columns: repeat(4, minmax(92px, 1fr));
  gap: 14px;
}
.order-card__facts span {
  font-weight: 750;
  font-variant-numeric: tabular-nums;
}
.order-card__facts small {
  display: block;
  margin-bottom: 4px;
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 0.75rem;
  font-weight: 650;
}
.order-card__action {
  display: flex;
  align-items: center;
  gap: 4px;
  color: rgb(var(--v-theme-primary));
  font-weight: 800;
  white-space: nowrap;
}
.empty-panel {
  display: grid;
  min-height: 180px;
  place-items: center;
  align-content: center;
  gap: 10px;
  border-radius: 20px;
  color: rgba(var(--v-theme-on-surface), 0.65);
}
.equipment-summary {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}
.equipment-summary article {
  display: grid;
  gap: 7px;
  padding: 17px;
  border-radius: 16px;
  background: rgba(var(--manager-blue), 0.06);
}
.equipment-summary span {
  color: rgba(var(--v-theme-on-surface), 0.66);
  font-size: 0.82rem;
}
.equipment-summary strong {
  font-size: 1.2rem;
}
.equipment-orders-title {
  font-size: 1.02rem;
  font-weight: 800;
}
.equipment-order-list {
  display: grid;
  gap: 9px;
}
.equipment-order-list button {
  display: grid;
  min-height: 68px;
  grid-template-columns: 1fr auto auto;
  align-items: center;
  gap: 16px;
  padding: 12px 14px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.11);
  border-radius: 14px;
  color: inherit;
  background: transparent;
  text-align: left;
  cursor: pointer;
}
.equipment-order-list button:hover {
  border-color: rgba(var(--manager-blue), 0.48);
  background: rgba(var(--manager-blue), 0.04);
}
.equipment-order-list span {
  display: grid;
  gap: 3px;
}
.equipment-order-list small {
  color: rgba(var(--v-theme-on-surface), 0.65);
}
.equipment-order-list__amount {
  justify-items: end;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}
.detail-loading {
  display: flex;
  min-height: 260px;
  align-items: center;
  justify-content: center;
  gap: 14px;
}
.detail-summary {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}
.detail-summary article,
.oil-detail article {
  display: grid;
  gap: 7px;
  min-height: 92px;
  padding: 16px;
  border-radius: 16px;
  background: rgba(var(--manager-blue), 0.06);
}
.detail-summary span,
.oil-detail span {
  color: rgba(var(--v-theme-on-surface), 0.66);
  font-size: 0.82rem;
  font-weight: 650;
}
.detail-summary strong,
.oil-detail strong {
  font-size: 1.03rem;
}
.detail-block {
  padding: 20px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.11);
  border-radius: 18px;
}
.detail-block h3 {
  margin: 0 0 14px;
  font-size: 1.08rem;
}
.responsible-list {
  display: grid;
  gap: 8px;
}
.responsible-list > div {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 14px;
  border-radius: 12px;
  background: rgba(var(--v-theme-on-surface), 0.045);
}
.material-list {
  display: grid;
  gap: 10px;
}
.material-row {
  display: grid;
  grid-template-columns: minmax(260px, 1.5fr) 1fr 1fr auto;
  align-items: center;
  gap: 14px;
  padding: 14px;
  border-radius: 14px;
  background: rgba(var(--v-theme-on-surface), 0.045);
}
.oil-detail {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}
.audit-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}
.audit-grid span {
  display: grid;
  gap: 5px;
  color: rgba(var(--v-theme-on-surface), 0.66);
  font-size: 0.82rem;
}
.audit-grid strong {
  color: rgb(var(--v-theme-on-surface));
  font-size: 0.96rem;
}
.muted-empty {
  margin: 0;
  color: rgba(var(--v-theme-on-surface), 0.65);
}
@media (max-width: 1180px) {
  .report-heading {
    align-items: stretch;
    flex-direction: column;
  }
  .report-heading__actions {
    width: 100%;
    min-width: 0;
  }
  .summary-deck {
    --kpi-rail-card: min(440px, calc(100% - 16px));
  }
  .order-card {
    grid-template-columns: 1fr;
    gap: 16px;
  }
  .order-card__action {
    justify-self: end;
  }
}
@media (max-width: 760px) {
  .report-heading__dates {
    grid-template-columns: 1fr;
  }
  .section-title-row {
    align-items: stretch;
    flex-direction: column;
  }
  .inventory-searches,
  .inventory-totals,
  .detail-summary,
  .oil-detail,
  .audit-grid,
  .equipment-summary {
    grid-template-columns: 1fr;
  }
  .order-search,
  .oil-select {
    max-width: none;
  }
  .order-card__facts {
    grid-template-columns: repeat(2, 1fr);
  }
  .material-row {
    grid-template-columns: 1fr;
  }
  .dialog-header,
  .list-dialog__body,
  .detail-dialog__body {
    padding-inline: 18px;
  }

  .summary-deck {
    --kpi-rail-card: min(86vw, 360px);
  }

  .section-workspace {
    height: 100dvh;
    max-height: 100dvh;
    border-radius: 0 !important;
  }

  .section-workspace__header {
    padding-inline: 12px;
  }

  .system-filters--cost {
    grid-template-columns: 1fr;
  }
}
</style>
