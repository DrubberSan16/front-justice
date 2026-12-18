<template>
  <v-card rounded="xl" class="pa-4 work-orders-shell enterprise-surface">
    <div class="d-flex align-center justify-space-between mb-3" style="gap: 8px; flex-wrap: wrap;">
      <div>
        <div class="text-h6 font-weight-bold">
          {{ isProjectMode ? "OT. Proyecto" : "Órdenes de trabajo" }}
        </div>
        <div class="text-body-2 text-medium-emphasis">
          {{ isProjectMode
            ? "Proyectos ejecutados en una sucursal y sus bodegas. Los materiales se cargan aquí, no en la plantilla, con un egreso de bodega por día."
            : "Cabeceras creadas y gestión de todo el detalle en una sola pantalla." }}
        </div>
      </div>
      <div class="d-flex flex-wrap" style="gap: 8px;">
        <!--
          El purgado borra TODAS las OT, no solo las del modo actual, asi que
          solo se ofrece desde Ordenes de Trabajo para no dar a entender que
          alcanza unicamente a los proyectos.
        -->
        <MassPurgeButton
          v-if="!isProjectMode"
          endpoint="/kpi_maintenance/work-orders/purge-all"
          module-title="Ordenes de trabajo"
          @purged="fetchWorkOrders"
        />
        <v-btn
          v-if="canAccessWorkOrderReports"
          variant="tonal"
          prepend-icon="mdi-file-excel"
          :loading="isExportingListed('excel')"
          @click="exportListedWorkOrders('excel')"
        >
          Excel listado
        </v-btn>
        <v-btn
          v-if="canAccessWorkOrderReports"
          variant="tonal"
          prepend-icon="mdi-file-pdf-box"
          :loading="isExportingListed('pdf')"
          @click="exportListedWorkOrders('pdf')"
        >
          PDF listado
        </v-btn>
        <v-btn v-if="canCreate" color="primary" prepend-icon="mdi-plus" @click="openCreate">
          {{ isProjectMode ? "Nueva OT de proyecto" : "Nueva OT" }}
        </v-btn>
      </div>
    </div>

    <v-row dense class="mb-2">
      <v-col cols="12" md="3">
        <v-text-field
          v-model="search"
          label="Buscar OT"
          variant="outlined"
          density="compact"
          prepend-inner-icon="mdi-magnify"
          clearable
        />
      </v-col>
      <v-col v-if="!isProjectMode" cols="12" md="3">
        <v-autocomplete
          v-model="equipmentFilter"
          :items="equipmentOptions"
          item-title="title"
          item-value="value"
          label="Buscar por equipo"
          variant="outlined"
          density="compact"
          prepend-inner-icon="mdi-engine-outline"
          :loading="loadingEquipmentCatalog"
          clearable
        />
      </v-col>
      <v-col v-if="!isProjectMode" cols="12" md="2">
        <v-select
          v-model="maintenanceKindFilter"
          :items="maintenanceKindFilterOptions"
          item-title="title"
          item-value="value"
          label="Tipo de mantenimiento"
          variant="outlined"
          density="compact"
          clearable
        />
      </v-col>
      <v-col cols="12" md="2">
        <v-text-field
          v-model="dateFromFilter"
          type="date"
          label="Fecha desde"
          variant="outlined"
          density="compact"
        />
      </v-col>
      <v-col cols="12" md="2">
        <v-text-field
          v-model="dateToFilter"
          type="date"
          label="Fecha hasta"
          variant="outlined"
          density="compact"
        />
      </v-col>
      <v-col cols="12" class="d-flex align-center justify-end">
        <div class="d-flex flex-wrap justify-end" style="gap: 8px;">
          <v-btn
            color="primary"
            variant="tonal"
            prepend-icon="mdi-filter"
            :loading="loading"
            @click="applyListFilters"
          >
            Filtrar
          </v-btn>
          <v-btn
            variant="text"
            prepend-icon="mdi-filter-off"
            :disabled="!hasActiveListFilters"
            @click="clearListFilters"
          >
            Limpiar
          </v-btn>
        </div>
      </v-col>
    </v-row>

    <v-alert v-if="error" type="error" variant="tonal" class="mb-2">{{ error }}</v-alert>

    <v-data-table
      v-model:page="tablePage"
      v-model:items-per-page="tableItemsPerPage"
      :headers="headers"
      :items="rows"
      :loading="loading"
      loading-text="Obteniendo órdenes de trabajo..."
      class="elevation-0 table-enterprise enterprise-table work-orders-list-table"
    >
      <template #item.status_workflow="{ item }">
        <div class="d-flex flex-column" style="gap: 3px; min-width: 185px;">
          <v-chip
            size="small"
            variant="tonal"
            :color="isAnnulledWorkOrder(item._raw ?? item) ? 'error' : getWorkflowChipColor((item._raw ?? item)?.status_workflow)"
          >
            {{ isAnnulledWorkOrder(item._raw ?? item) ? "Anulada" : workflowLabel((item._raw ?? item)?.status_workflow) }}
          </v-chip>
          <span v-if="isAnnulledWorkOrder(item._raw ?? item)" class="text-caption text-medium-emphasis">
            Anulada por {{ workOrderAnnulledBy(item._raw ?? item) }} ·
            {{ workOrderAnnulledAt(item._raw ?? item) }}
          </span>
        </div>
      </template>
      <template #item.emergency_label="{ item }">
        <v-chip
          size="small"
          variant="tonal"
          :color="getEmergencyChipColor((item._raw ?? item)?.is_emergency)"
        >
          {{ parseBooleanFlag((item._raw ?? item)?.is_emergency) ? "Emergente" : "Normal" }}
        </v-chip>
      </template>
      <template #item.project_order_label="{ item }">
        <v-chip size="small" variant="tonal" :color="parseBooleanFlag((item._raw ?? item)?.is_overhaul) ? 'warning' : 'primary'">
          {{ parseBooleanFlag((item._raw ?? item)?.is_overhaul) ? "OVERHAUL" : "Normal" }}
        </v-chip>
      </template>
      <template #item.equipment_component_label="{ item }">
        <v-btn
          size="small"
          variant="text"
          prepend-icon="mdi-eye-outline"
          @click="openComponentDetail(item._raw ?? item)"
        >
          Ver detalle
        </v-btn>
      </template>
      <template #item.horometro_actual="{ item }">
        {{
          formatHorometerForDisplay(
            (item._raw ?? item)?.horometro_actual ??
              (item._raw ?? item)?.valor_json?.horometro_actual,
            { empty: "-" },
          )
        }}
      </template>
      <template #item.actions="{ item }">
        <div class="work-order-actions">
          <v-btn
            v-if="workOrderActions(item._raw ?? item).length === 1"
            size="small"
            :variant="workOrderActions(item._raw ?? item)[0]?.variant || 'tonal'"
            :color="workOrderActions(item._raw ?? item)[0]?.color"
            :prepend-icon="workOrderActions(item._raw ?? item)[0]?.icon"
            :loading="isWorkOrderActionLoading(workOrderActions(item._raw ?? item)[0], item._raw ?? item)"
            @click.stop="executeWorkOrderAction(workOrderActions(item._raw ?? item)[0], item._raw ?? item)"
          >
            {{ workOrderActions(item._raw ?? item)[0]?.label }}
          </v-btn>
          <v-menu
            v-else-if="workOrderActions(item._raw ?? item).length > 1"
            location="bottom end"
          >
            <template #activator="{ props }">
              <v-btn
                v-bind="props"
                size="small"
                variant="tonal"
                prepend-icon="mdi-dots-vertical"
                :aria-label="`Acciones de la orden ${(item._raw ?? item)?.code || (item._raw ?? item)?.codigo || ''}`"
                @click.stop
              >
                Acciones
              </v-btn>
            </template>
            <v-list density="compact" min-width="190">
              <v-list-item
                v-for="action in workOrderActions(item._raw ?? item)"
                :key="action.key"
                :prepend-icon="action.icon"
                :title="action.label"
                :base-color="action.color"
                :disabled="isWorkOrderActionLoading(action, item._raw ?? item)"
                @click="executeWorkOrderAction(action, item._raw ?? item)"
              >
                <template v-if="isWorkOrderActionLoading(action, item._raw ?? item)" #append>
                  <v-progress-circular indeterminate size="18" width="2" />
                </template>
              </v-list-item>
            </v-list>
          </v-menu>
          <span v-else class="text-medium-emphasis">—</span>
        </div>
      </template>
    </v-data-table>
  </v-card>

  <v-dialog v-model="componentDetailDialog" max-width="520">
    <v-card rounded="xl">
      <v-toolbar color="primary" density="comfortable">
        <v-btn icon="mdi-close" @click="componentDetailDialog = false" />
        <v-toolbar-title>Compartimientos de la OT</v-toolbar-title>
      </v-toolbar>
      <v-card-text class="pa-4">
        <div v-if="componentDetailItems.length" class="d-flex flex-column" style="gap: 8px;">
          <v-card
            v-for="entry in componentDetailItems"
            :key="entry.id"
            variant="tonal"
            rounded="lg"
            class="pa-3"
          >
            <div class="font-weight-bold">{{ entry.label }}</div>
            <div v-if="entry.codigo" class="text-body-2 text-medium-emphasis">
              Código: {{ entry.codigo }}
            </div>
          </v-card>
        </div>
        <div v-else class="text-body-2 text-medium-emphasis">
          Sin compartimientos registrados.
        </div>
      </v-card-text>
    </v-card>
  </v-dialog>

  <v-dialog v-model="dialog" fullscreen>
    <v-card class="work-order-dialog-card">
      <v-toolbar color="primary" class="work-orders-toolbar">
        <v-btn icon="mdi-close" @click="dialog = false" />
        <v-toolbar-title>
          {{ editingId
            ? `${isProjectMode ? "Editar OT de proyecto" : "Editar OT"} ${headerForm.code || editingId}`
            : (isProjectMode ? "Nueva OT de proyecto" : "Nueva orden de trabajo") }}
        </v-toolbar-title>
        <v-spacer />
        <v-chip v-if="editingId" color="accent" class="mr-2 workflow-chip" variant="flat">
          {{ currentWorkflowLabel }}
        </v-chip>
        <v-btn
          v-if="editingId && canAccessWorkOrderReports"
          variant="tonal"
          class="mr-2"
          prepend-icon="mdi-eye-outline"
          @click="reportPreviewDialog = true"
        >
          Ver reporte
        </v-btn>
        <v-btn
          v-if="editingId && canAccessWorkOrderReports"
          variant="tonal"
          class="mr-2"
          prepend-icon="mdi-file-excel"
          :loading="isExporting('excel')"
          @click="exportWorkOrder('excel')"
        >
          Excel
        </v-btn>
        <v-btn
          v-if="editingId && canAccessWorkOrderReports"
          variant="tonal"
          class="mr-2"
          prepend-icon="mdi-file-pdf-box"
          :loading="isExporting('pdf')"
          @click="exportWorkOrder('pdf')"
        >
          PDF
        </v-btn>
        <v-btn
          v-if="editingId && (isCreated || isInProcess || isInReview) && canEdit && canCloseOrVoidCurrent"
          variant="tonal"
          class="mr-2"
          prepend-icon="mdi-lock-check-outline"
          :disabled="!canFinalizeCurrent"
          @click="prepareClose"
        >
          Finalizar OT
        </v-btn>
        <v-btn v-if="editingId && isInProcess && canEdit && canCloseOrVoidCurrent" variant="tonal" class="mr-2"
          prepend-icon="mdi-clipboard-search-outline" :loading="savingHeader" @click="moveToReview">
          Pasar a revisión
        </v-btn>
        <v-btn
          v-if="editingId && canCloseOrVoidCurrent && !isAnnulledWorkOrder(currentWorkOrderRecord)"
          variant="tonal"
          color="error"
          class="mr-2"
          prepend-icon="mdi-cancel"
          @click="openDelete(currentWorkOrderRecord ?? { id: editingId })"
        >
          Anular OT
        </v-btn>
        <v-btn
          v-if="canPersistHeader"
          variant="tonal"
          :loading="savingHeader"
          :disabled="savingHeader || reservingConsumos || loadingCatalogs || isReadOnlyWorkflow"
          @click="saveAll"
        >
          Guardar
        </v-btn>
      </v-toolbar>

      <v-card-text class="pt-4 ot-dialog-content">
        <v-progress-linear
          v-if="loadingCatalogs"
          indeterminate
          color="primary"
          rounded
          class="mb-4"
        />
        <v-alert
          v-if="detailNoticeText"
          type="warning"
          variant="tonal"
          class="mb-4"
          :text="detailNoticeText"
        />
        <v-alert
          v-if="isBlocked"
          type="info"
          variant="tonal"
          class="mb-4"
          :text="blockingAlertText"
        />
        <v-alert
          v-if="closeRestrictionText"
          type="warning"
          variant="tonal"
          class="mb-4"
          :text="closeRestrictionText"
        />

        <v-card variant="flat" rounded="lg" class="pa-4 mb-4 section-card">

          <div class="text-subtitle-2 font-weight-bold mb-3">
            {{ isProjectMode ? "Cabecera del proyecto" : "Cabecera de orden de trabajo" }}
          </div>
          <v-row dense>
          <v-col cols="12" md="4">
            <v-text-field v-model="headerForm.code" label="Code" variant="outlined" readonly />
          </v-col>
          <v-col v-if="!isProjectMode" cols="12" md="4">
            <v-select v-model="headerForm.equipment_id" :items="equipmentOptions" item-title="title" item-value="value" label="Equipo" variant="outlined" :disabled="isReadOnlyWorkflow || isEditingLockedFields" />
          </v-col>
          <v-col v-if="!isProjectMode" cols="12" md="4">
            <v-autocomplete
              v-model="headerForm.equipo_componente_ids"
              :items="equipmentComponentOptions"
              item-title="title"
              item-value="value"
              label="Compartimientos / partes"
              variant="outlined"
              multiple
              chips
              closable-chips
              clearable
              :loading="loadingEquipmentComponents"
              :disabled="isReadOnlyWorkflow || !headerForm.equipment_id"
              hint="Partes reales u oficiales del equipo vinculadas a la OT."
              persistent-hint
            />
          </v-col>
          <!--
            En Proyecto el tipo de mantenimiento no se muestra: se guarda
            siempre PROYECTO. En su lugar se piden el nombre del proyecto y los
            sitios donde se ejecuta.
          -->
          <v-col v-if="isProjectMode" cols="12" md="4">
            <v-text-field
              v-model="headerForm.title"
              label="Nombre del proyecto"
              variant="outlined"
              :disabled="isReadOnlyWorkflow"
              hint="Encabeza el documento del proyecto."
              persistent-hint
            />
          </v-col>
          <v-col v-if="isProjectMode" cols="12" md="4">
            <v-text-field
              v-model="headerForm.proyecto_empresa"
              label="Empresa"
              variant="outlined"
              :disabled="isReadOnlyWorkflow"
            />
          </v-col>
          <!--
            Una sola sucursal: de ella salen las bodegas y los proyectos que se
            pueden elegir. La ubicacion ya no se pide: viaja la del proyecto.
          -->
          <v-col v-if="isProjectMode" cols="12" md="6">
            <v-autocomplete
              v-model="headerForm.proyecto_sucursal_id"
              :items="sucursalOptions"
              item-title="title"
              item-value="value"
              label="Sucursal"
              variant="outlined"
              :disabled="isReadOnlyWorkflow || (isEditingLockedFields && !!headerForm.equipment_id)"
              :hint="editingId && headerForm.equipment_id ? 'Es la sucursal del proyecto, que queda fijo.' : 'Obligatoria. Lista sus bodegas y sus proyectos.'"
              persistent-hint
              no-data-text="No hay sucursales disponibles"
            />
          </v-col>
          <!--
            El proyecto al que pertenece la OT: un equipo de tipo Proyectos de
            la sucursal elegida. Se elige al crear y luego queda fijo, como el
            equipo de una OT normal.
          -->
          <v-col v-if="isProjectMode" cols="12" md="6">
            <v-autocomplete
              v-model="headerForm.equipment_id"
              :items="projectEquipmentOptions"
              item-title="title"
              item-value="value"
              label="Proyecto"
              variant="outlined"
              :loading="loadingProjectEquipment"
              :disabled="isReadOnlyWorkflow || isEditingLockedFields || !headerForm.proyecto_sucursal_id"
              :hint="projectEquipmentHint"
              persistent-hint
              no-data-text="No hay proyectos en la sucursal elegida"
            />
            <!--
              Sin proyectos en la sucursal elegida no se puede crear la OT:
              se registra en su modulo, en otra pestana para no perder lo que ya
              se escribio aqui, y se vuelve a pedir la lista.
            -->
            <div v-if="showProjectRegisterHelp" class="project-register-help">
              <v-btn
                v-if="canOpenProjectsModule"
                size="small"
                variant="text"
                prepend-icon="mdi-open-in-new"
                @click="openProjectsModule"
              >
                Registrar proyecto
              </v-btn>
              <v-btn
                size="small"
                variant="text"
                prepend-icon="mdi-refresh"
                :loading="loadingProjectEquipment"
                @click="loadProjectEquipment"
              >
                Actualizar lista
              </v-btn>
            </div>
          </v-col>
          <v-col v-if="isProjectMode" cols="12" md="6">
            <v-autocomplete
              v-model="headerForm.proyecto_bodega_ids"
              :items="projectWarehouseOptions"
              item-title="title"
              item-value="value"
              label="Bodegas donde se ejecuta"
              variant="outlined"
              multiple
              chips
              closable-chips
              clearable
              :disabled="isReadOnlyWorkflow || !headerForm.proyecto_sucursal_id"
              :hint="headerForm.proyecto_sucursal_id ? 'Bodegas de la sucursal elegida.' : 'Selecciona primero la sucursal.'"
              persistent-hint
              no-data-text="La sucursal no tiene bodegas"
            />
          </v-col>
          <v-col v-if="!isProjectMode" cols="12" md="4">
            <v-select
              v-model="headerForm.maintenance_kind"
              :items="maintenanceKindOptionsForCurrentUser"
              item-title="title"
              item-value="value"
              label="Tipo mantenimiento"
              variant="outlined"
              :disabled="loadingCatalogs || isReadOnlyWorkflow || (isOperatorRole && (!!editingId || maintenanceKindOptionsForCurrentUser.length < 2))"
            />
          </v-col>
          <v-col v-if="requiresProgramacionDate" cols="12" md="4">
            <v-text-field
              v-model="headerForm.fecha_programacion"
              type="date"
              label="Fecha programación"
              variant="outlined"
              :min="minimumProgramacionDate()"
              :disabled="isReadOnlyWorkflow"
              :rules="[requiredWorkOrderOutcomeRule('Fecha programación')]"
              :error-messages="programacionDateError"
              :hint="headerForm.is_emergency
                ? 'La fecha pasada solo se admite si esta OT se guarda como emergente.'
                : 'Debe ser hoy o una fecha futura. Genera y reprograma automáticamente esta OT de Cebado.'"
              persistent-hint
            />
          </v-col>
          <v-col cols="12" md="4">
            <v-switch
              v-if="isProjectMode && !editingId"
              v-model="headerForm.is_overhaul"
              color="warning"
              inset
              :label="headerForm.is_overhaul ? 'Orden OVERHAUL' : 'Orden normal'"
              :disabled="isReadOnlyWorkflow"
              hide-details="auto"
            />
            <v-switch
              v-else-if="!editingId"
              v-model="headerForm.is_emergency"
              color="warning"
              inset
              :label="headerForm.is_emergency ? 'Orden emergente' : 'Orden normal'"
              :disabled="isReadOnlyWorkflow"
              hide-details="auto"
            />
            <div v-else class="d-flex flex-column" style="gap: 6px;">
              <div class="text-caption text-medium-emphasis">Clase de orden</div>
              <div>
                <v-chip
                  size="small"
                  variant="tonal"
                  :color="getEmergencyChipColor(isProjectMode ? headerForm.is_overhaul : headerForm.is_emergency)"
                >
                  {{ resolvedEmergencyOrderLabel }}
                </v-chip>
              </div>
            </div>
            <div v-if="isProjectMode && !editingId" class="text-caption text-medium-emphasis mt-1">
              Clase de la OT Proyecto. Se elige al crear y luego queda fija.
            </div>
          </v-col>
          <v-col v-if="headerForm.is_emergency" cols="12" md="4">
            <v-text-field
              v-model="headerForm.hora_inicio"
              type="datetime-local"
              label="Hora inicio real"
              variant="outlined"
              :disabled="isReadOnlyWorkflow"
              hint="Captura manual disponible solo para órdenes emergentes."
              persistent-hint
            />
          </v-col>
          <v-col v-if="headerForm.is_emergency" cols="12" md="4">
            <v-text-field
              v-model="headerForm.hora_fin"
              type="datetime-local"
              label="Hora fin real"
              variant="outlined"
              :disabled="isReadOnlyWorkflow"
              :min="headerForm.hora_inicio || undefined"
              hint="No puede ser anterior a la hora de inicio."
              persistent-hint
            />
          </v-col>
          <v-col cols="12">
            <v-textarea
              v-model="headerForm.description"
              label="Descripción de la orden"
              variant="outlined"
              rows="2"
              auto-grow
              counter="500"
              maxlength="500"
              :disabled="isReadOnlyWorkflow"
              hint="Detalle del trabajo a realizar. Se incluye en los correos de la OT."
              persistent-hint
            />
          </v-col>
          <v-col v-if="headerForm.is_emergency" cols="12" md="8">
            <v-textarea
              v-model="headerForm.emergency_reason"
              :label="editingId ? 'Motivo de emergencia' : 'Por que es orden emergente'"
              variant="outlined"
              rows="2"
              auto-grow
              :disabled="isReadOnlyWorkflow || Boolean(editingId)"
              :readonly="Boolean(editingId)"
            />
          </v-col>
          <v-col cols="12" md="4">
            <v-autocomplete
              v-model="headerForm.blocked_by_work_order_id"
              :items="blockingWorkOrderOptions"
              item-title="title"
              item-value="value"
              label="OT anexada / bloqueante"
              variant="outlined"
              clearable
              :disabled="isReadOnlyWorkflow"
              hint="Si esta OT depende de otra, se bloquea hasta que la anexada culmine."
              persistent-hint
            />
          </v-col>
          <v-col cols="12" md="4">
            <v-text-field
              v-model="headerForm.blocked_reason"
              label="Motivo de bloqueo"
              variant="outlined"
              :disabled="isReadOnlyWorkflow"
            />
          </v-col>
          <v-col cols="12" md="4">
            <v-select
              :model-value="headerForm.status_workflow"
              @update:model-value="handleWorkflowSelection"
              :items="workflowOptionsForCurrent"
              item-title="title"
              item-value="value"
              label="Estado de la orden de trabajo"
              variant="outlined"
              :disabled="!editingId || !canCloseOrVoidCurrent || (isReadOnlyWorkflow && !isClosed)"
              :hint="showIssuePrintRequired ? issuePrintRequiredText : 'Planificación e inicio de ejecución automáticos. El creador puede finalizar o anular.'"
              persistent-hint
            />
          </v-col>
          <v-col cols="12" md="4">
            <v-select
              v-model="headerForm.procedimiento_id"
              :items="procedureOptions"
              item-title="title"
              item-value="value"
              label="Plantilla"
              clearable
              variant="outlined"
              :disabled="isReadOnlyWorkflow || isEditingLockedFields"
              hint="La plantilla define el checklist y requisitos de la OT."
              persistent-hint
            />
          </v-col>
          <v-col cols="12" md="4">
            <v-text-field
              :model-value="resolvedOperationalPlanLabel"
              label="Plan operativo"
              variant="outlined"
              readonly
            />
          </v-col>
          <v-col v-if="isProjectMode" cols="12" md="4">
            <v-text-field
              :model-value="editingId ? formatWorkOrderOpenDays(projectOpenDays) : 'Se contará al guardar'"
              label="Días de apertura"
              variant="outlined"
              readonly
              hint="Desde la creación hasta la finalización o anulación; incluye los días en revisión."
              persistent-hint
            />
          </v-col>
          <v-col v-if="!isProjectMode" cols="12" md="4">
            <v-text-field
              :model-value="resolvedHorometroActual == null ? 'Se capturará al iniciar' : formatHorometerForDisplay(resolvedHorometroActual)"
              label="Horómetro automático"
              readonly
              variant="outlined"
              :hint="isCebadoWorkOrder ? 'La lectura se guarda en la OT al pasar a En proceso. En Cebado el equipo sigue en funcionamiento y su contador continúa.' : 'La lectura se guarda en la OT al pasar a En proceso. En ese momento el equipo pasa a Parado y su contador se detiene hasta registrar el encendido.'"
              persistent-hint
            />
          </v-col>
          <v-col v-if="!isProjectMode" cols="12" md="4">
            <v-text-field
              :model-value="resolvedHorasARealizarLabel"
              label="Horas a realizar (horas-hombre)"
              variant="outlined"
              readonly
              :hint="headerForm.maintenance_kind === 'CEBADO' ? 'Estas horas se añaden al horómetro la próxima vez que se registre el encendido del equipo después de finalizar la OT. El Cebado no detiene el equipo.' : 'Horas de trabajo humano definidas por la plantilla.'"
              persistent-hint
            />
          </v-col>
          <v-col cols="12" md="4">
            <v-text-field
              :model-value="selectedAlertLabel"
              label="Alerta relacionada"
              variant="outlined"
              readonly
              hint="La alerta se genera y se vincula automáticamente al guardar la OT."
              persistent-hint
            />
          </v-col>
          <v-col v-if="!isProjectMode" cols="12" md="4">
            <v-textarea
              v-model="headerForm.causa"
              label="Causa"
              variant="outlined"
              rows="3"
              auto-grow
              hint="Obligatorio"
              persistent-hint
              :disabled="isReadOnlyWorkflow"
              :rules="[requiredWorkOrderOutcomeRule('Causa')]"
              :error-messages="workOrderOutcomeError('causa', 'Causa')"
            />
          </v-col>
          <v-col v-if="!isProjectMode" cols="12" md="4">
            <v-textarea
              v-model="headerForm.accion"
              label="Acción"
              variant="outlined"
              rows="3"
              auto-grow
              hint="Obligatorio"
              persistent-hint
              :disabled="isReadOnlyWorkflow"
              :rules="[requiredWorkOrderOutcomeRule('Acción')]"
              :error-messages="workOrderOutcomeError('accion', 'Acción')"
            />
          </v-col>
          <v-col v-if="!isProjectMode" cols="12" md="4">
            <v-textarea
              v-model="headerForm.prevencion"
              label="Prevención"
              variant="outlined"
              rows="3"
              auto-grow
              hint="Obligatorio"
              persistent-hint
              :disabled="isReadOnlyWorkflow"
              :rules="[requiredWorkOrderOutcomeRule('Prevención')]"
              :error-messages="workOrderOutcomeError('prevencion', 'Prevención')"
            />
          </v-col>
          <!-- Formato de proyecto: objetivos, metodología y alcance. -->
          <v-col v-if="isProjectMode" cols="12">
            <v-textarea
              v-model="headerForm.proyecto_objetivo_general"
              label="Objetivo general"
              variant="outlined"
              rows="2"
              auto-grow
              :disabled="isReadOnlyWorkflow"
              hint="Obligatorio"
              persistent-hint
            />
          </v-col>
          <v-col v-if="isProjectMode" cols="12">
            <v-combobox
              v-model="headerForm.proyecto_objetivos_especificos"
              label="Objetivos específicos"
              variant="outlined"
              multiple
              chips
              closable-chips
              clearable
              :disabled="isReadOnlyWorkflow"
              hint="Escribe cada objetivo y pulsa Enter."
              persistent-hint
            />
          </v-col>
          <v-col v-if="isProjectMode" cols="12">
            <v-textarea
              v-model="headerForm.proyecto_metodologia"
              label="Metodología aplicable"
              variant="outlined"
              rows="3"
              auto-grow
              :disabled="isReadOnlyWorkflow"
              hint="Obligatorio"
              persistent-hint
            />
          </v-col>
          <v-col v-if="isProjectMode" cols="12">
            <v-combobox
              v-model="headerForm.proyecto_alcance"
              label="Alcance del proyecto"
              variant="outlined"
              multiple
              chips
              closable-chips
              clearable
              :disabled="isReadOnlyWorkflow"
              hint="Actividades que cubre el proyecto. Escribe cada una y pulsa Enter."
              persistent-hint
            />
          </v-col>
          </v-row>
        </v-card>

        <!--
          Contratación de personal: una fila por persona eventual. El cargo y el
          valor del día los propone la plantilla; los días y el nombre se
          capturan aquí.
        -->
        <v-card v-if="isProjectMode" variant="flat" rounded="lg" class="pa-4 mb-4 section-card">
          <div class="d-flex align-center justify-space-between mb-3" style="gap: 8px; flex-wrap: wrap;">
            <div class="text-subtitle-2 font-weight-bold">Contratación de personal</div>
            <v-btn
              v-if="!isReadOnlyWorkflow"
              size="small"
              variant="tonal"
              prepend-icon="mdi-account-plus-outline"
              @click="addProjectPersonnelRow"
            >
              Agregar persona
            </v-btn>
          </div>

          <div v-if="!projectPersonnelRows.length" class="text-body-2 text-medium-emphasis">
            Sin personal contratado. La plantilla de proyecto puede proponer los cargos.
          </div>

          <v-row v-for="(persona, index) in projectPersonnelRows" :key="`persona-${index}`" dense class="align-center">
            <v-col cols="12" md="2">
              <v-text-field
                v-model="persona.rol"
                label="Cargo"
                variant="outlined"
                density="compact"
                :disabled="isReadOnlyWorkflow"
              />
            </v-col>
            <v-col cols="12" md="2">
              <v-text-field
                v-model="persona.nombre"
                label="Nombre y apellido"
                variant="outlined"
                density="compact"
                :disabled="isReadOnlyWorkflow"
              />
            </v-col>
            <v-col cols="6" md="1">
              <v-text-field
                v-model="persona.dias_laborados"
                type="number"
                min="0"
                step="0.5"
                label="Días"
                variant="outlined"
                density="compact"
                :disabled="isReadOnlyWorkflow"
              />
            </v-col>
            <v-col cols="12" md="2">
              <v-autocomplete
                v-model="persona.location_id"
                :items="locationOptions"
                item-title="title"
                item-value="value"
                label="Ubicación"
                variant="outlined"
                density="compact"
                clearable
                :disabled="isReadOnlyWorkflow"
              />
            </v-col>
            <v-col cols="6" md="1">
              <v-text-field
                v-model="persona.valor_dia"
                type="number"
                min="0"
                step="0.01"
                label="Valor día"
                variant="outlined"
                density="compact"
                :disabled="isReadOnlyWorkflow"
              />
            </v-col>
            <v-col cols="6" md="1">
              <v-text-field
                :model-value="formatNumberForDisplay(projectPersonnelRowTotal(persona), 2)"
                label="Total"
                variant="outlined"
                density="compact"
                readonly
              />
            </v-col>
            <v-col cols="6" md="1">
              <v-text-field
                v-model="persona.fecha"
                type="date"
                label="Fecha"
                variant="outlined"
                density="compact"
                :disabled="isReadOnlyWorkflow"
              />
            </v-col>
            <v-col cols="12" md="1">
              <v-text-field
                v-model="persona.observacion"
                label="Observación"
                variant="outlined"
                density="compact"
                :disabled="isReadOnlyWorkflow"
              />
            </v-col>
            <v-col cols="12" md="1" class="d-flex justify-end">
              <v-btn
                v-if="!isReadOnlyWorkflow"
                icon="mdi-delete-outline"
                variant="text"
                color="error"
                size="small"
                @click="removeProjectPersonnelRow(index)"
              />
            </v-col>
          </v-row>

          <div v-if="projectPersonnelRows.length" class="d-flex justify-end mt-2 text-body-2 font-weight-bold">
            Total mano de obra: {{ formatNumberForDisplay(projectPersonnelTotal, 2) }}
          </div>
        </v-card>

        <v-divider class="my-4" />

        <v-tabs v-model="tab" color="primary" show-arrows>
          <v-tab value="tareas">Tareas ejecutadas</v-tab>
          <v-tab value="adjuntos">Adjuntos</v-tab>
          <v-tab v-if="showConsumosTab" value="consumos">Consumos</v-tab>
          <v-tab v-if="showMaterialsTab" value="materiales">Salida de materiales</v-tab>
          <v-tab v-if="showScrapTab" value="scrap">Desechos / chatarra</v-tab>
          <v-tab v-if="editingId" value="history">Histórico</v-tab>
        </v-tabs>

        <v-window v-model="tab" class="mt-4">
          <v-window-item value="tareas">
            <v-row dense class="pt-2">
              <v-col cols="12" md="4">
                <v-text-field
                  :model-value="selectedProcedureLabel"
                  label="Plantilla"
                  variant="outlined"
                  readonly
                />
              </v-col>
              <v-col cols="12" md="4">
                <v-text-field
                  :model-value="resolvedOperationalPlanLabel"
                  label="Plan operativo"
                  variant="outlined"
                  readonly
                />
              </v-col>
              <v-col cols="12" md="4" class="d-flex align-center justify-end">
                <div class="d-flex flex-wrap justify-end" style="gap: 8px;">
                  <v-btn
                    color="primary"
                    variant="tonal"
                    prepend-icon="mdi-sync"
                    :disabled="!headerForm.plan_id || isReadOnlyWorkflow"
                    :loading="loadingTaskOptions"
                    @click="syncChecklistFromTemplate"
                  >
                    Sincronizar checklist
                  </v-btn>
                  <v-btn
                    variant="text"
                    prepend-icon="mdi-plus"
                    :disabled="!headerForm.plan_id || isReadOnlyWorkflow"
                    @click="addCustomTask"
                  >
                    Agregar tarea
                  </v-btn>
                </div>
              </v-col>
            </v-row>
            <v-data-table
              :headers="taskHeaders"
              :items="taskRows"
              :loading="loadingDetails"
              loading-text="Obteniendo tareas de la orden..."
              class="elevation-0 enterprise-table"
            >
              <template #item.plan_id="{ item }">
                {{ getPlanLabelForTask(item._raw ?? item) }}
              </template>
              <template #item.tarea_id="{ item }">
                <div v-if="isAdditionalTask(item._raw ?? item) && !isReadOnlyWorkflow">
                  <v-text-field
                    :model-value="(item._raw ?? item).actividad_adicional ?? ''"
                    label="Tarea adicional"
                    density="compact"
                    variant="outlined"
                    hide-details
                    @update:model-value="
                      (item._raw ?? item).actividad_adicional = String($event ?? '');
                      (item._raw ?? item).actividad = String($event ?? '');
                      markTaskDirty(item._raw ?? item);
                    "
                  />
                </div>
                <div v-else class="font-weight-medium">{{ getTaskLabelForTask(item._raw ?? item) }}</div>
                <div v-if="getTaskRequirementChips(item._raw ?? item).length" class="d-flex flex-wrap mt-1" style="gap: 4px;">
                  <v-chip
                    v-for="chip in getTaskRequirementChips(item._raw ?? item)"
                    :key="`${(item._raw ?? item).id}-${chip}`"
                    size="x-small"
                    variant="tonal"
                    color="secondary"
                  >
                    {{ chip }}
                  </v-chip>
                </div>
                <div v-if="getTaskDetailText(item._raw ?? item)" class="text-caption text-medium-emphasis mt-1">
                  {{ getTaskDetailText(item._raw ?? item) }}
                </div>
              </template>
              <template #item.captura="{ item }">
                <div class="capture-cell">
                  <v-switch
                    v-if="getTaskFieldType(item._raw ?? item) === 'BOOLEAN'"
                    :model-value="Boolean((item._raw ?? item).valor_boolean)"
                    color="primary"
                    hide-details
                    inset
                    :disabled="isReadOnlyWorkflow"
                    @update:model-value="setTaskBooleanValue(item._raw ?? item, $event)"
                  />
                  <v-text-field
                    v-else-if="getTaskFieldType(item._raw ?? item) === 'NUMBER'"
                    :model-value="(item._raw ?? item).valor_numeric ?? ''"
                    label="Valor"
                    type="number"
                    density="compact"
                    variant="outlined"
                    hide-details
                    :disabled="isReadOnlyWorkflow"
                    @update:model-value="setTaskNumericValue(item._raw ?? item, $event)"
                  />
                  <v-text-field
                    v-else-if="getTaskFieldType(item._raw ?? item) === 'TEXT'"
                    :model-value="(item._raw ?? item).valor_text ?? ''"
                    label="Valor"
                    density="compact"
                    variant="outlined"
                    hide-details
                    :disabled="isReadOnlyWorkflow"
                    @update:model-value="setTaskTextValue(item._raw ?? item, $event)"
                  />
                  <template v-else-if="isTaskEvidenceField(item._raw ?? item)">
                    <div class="task-evidence-stack">
                      <div
                        v-for="requirement in getTaskEvidenceRequirements(item._raw ?? item)"
                        :key="`${(item._raw ?? item).id}-${requirement}`"
                        class="task-evidence-group"
                      >
                        <div class="text-caption font-weight-medium mb-1">
                          {{ getTaskEvidenceRequirementLabel(requirement) }}
                        </div>
                        <v-file-input
                          v-if="canManageWorkOrderUploads"
                          :key="getTaskEvidenceInputKey(item._raw ?? item, requirement)"
                          :label="`Subir ${getTaskEvidenceRequirementLabel(requirement).toLowerCase()}`"
                          density="compact"
                          variant="outlined"
                          hide-details
                          multiple
                          prepend-icon="mdi-paperclip"
                          :accept="getTaskEvidenceAccept(requirement)"
                          :disabled="isReadOnlyWorkflow"
                          @update:model-value="handleTaskEvidenceFiles(item._raw ?? item, requirement, $event)"
                        />
                        <div
                          v-if="getTaskEvidenceEntries(item._raw ?? item, requirement).length"
                          class="d-flex flex-wrap mt-2"
                          style="gap: 6px;"
                        >
                          <v-chip
                            v-for="attachment in getTaskEvidenceEntries(item._raw ?? item, requirement)"
                            :key="getTaskEvidenceEntryKey(attachment)"
                            size="small"
                            color="secondary"
                            variant="tonal"
                            :closable="canManageWorkOrderUploads"
                            @click="openTaskEvidenceAttachment(attachment)"
                            @click:close="removeTaskEvidenceAttachment(item._raw ?? item, attachment)"
                          >
                            {{ attachment.nombre || attachment.name || attachment.attachment_id || "Adjunto" }}
                          </v-chip>
                        </div>
                      </div>
                    </div>
                  </template>
                  <v-textarea
                    v-else
                    :model-value="getTaskJsonText(item._raw ?? item)"
                    label="JSON / evidencia"
                    rows="2"
                    auto-grow
                    density="compact"
                    variant="outlined"
                    hide-details
                    :disabled="isReadOnlyWorkflow"
                    @update:model-value="setTaskJsonValue(item._raw ?? item, $event)"
                  />
                  <div
                    v-if="isTaskRequired(item._raw ?? item)"
                    class="text-caption text-medium-emphasis mt-1"
                  >
                    {{ requiresMandatoryTaskCaptureForCurrentSave ? "Campo obligatorio" : "Obligatorio al finalizar la OT" }}
                  </div>
                </div>
              </template>
              <template #item.responsables="{ item }">
                <div class="task-responsibles-cell">
                  <div class="text-body-2">{{ getTaskResponsiblesSummary(item._raw ?? item) }}</div>
                  <div
                    v-if="getTaskResponsibles(item._raw ?? item).length"
                    class="d-flex flex-wrap mt-1"
                    style="gap: 4px;"
                  >
                    <v-chip
                      v-for="responsable in getTaskResponsibles(item._raw ?? item).slice(0, 2)"
                      :key="`${(item._raw ?? item).id}-${responsable.user_id}`"
                      size="x-small"
                      variant="tonal"
                    >
                      {{ responsable.display_name }} · {{ formatTaskHours(responsable.horas) }} h
                    </v-chip>
                    <v-chip
                      v-if="getTaskResponsibles(item._raw ?? item).length > 2"
                      size="x-small"
                      variant="tonal"
                    >
                      +{{ getTaskResponsibles(item._raw ?? item).length - 2 }}
                    </v-chip>
                  </div>
                  <v-btn
                    size="small"
                    variant="text"
                    prepend-icon="mdi-account-clock"
                    class="mt-1"
                    @click="openTaskResponsibles(item._raw ?? item)"
                  >
                    {{ isReadOnlyWorkflow ? "Ver detalle" : "Gestionar" }}
                  </v-btn>
                </div>
              </template>
              <template #item.observacion="{ item }">
                <v-text-field
                  :model-value="(item._raw ?? item).observacion ?? ''"
                  label="Observacion"
                  density="compact"
                  variant="outlined"
                  hide-details
                  :disabled="isReadOnlyWorkflow"
                  @update:model-value="setTaskObservation(item._raw ?? item, $event)"
                />
              </template>
              <template #item.actions="{ item }">
                <v-btn icon="mdi-delete" variant="text" color="error" @click="deleteTask(item._raw ?? item)" />
              </template>
            </v-data-table>
          </v-window-item>

          <v-window-item value="adjuntos">
            <v-row v-if="canManageWorkOrderUploads" dense class="pt-2">
              <v-col cols="12" md="3"><v-text-field v-model="attachmentForm.tipo" label="Tipo" variant="outlined" /></v-col>
              <v-col cols="12" md="3"><v-text-field v-model="attachmentForm.nombre" label="Nombre" variant="outlined" /></v-col>
              <v-col cols="12" md="3"><v-text-field v-model="attachmentForm.mime_type" label="Mime type" variant="outlined" /></v-col>
              <v-col cols="12" md="3">
                <v-file-input
                  label="Archivo"
                  variant="outlined"
                  prepend-icon="mdi-paperclip"
                  show-size
                  @update:model-value="handleAttachmentFileChange"
                />
                <div v-if="attachmentForm.nombre" class="text-caption mt-1">
                  <template v-if="editingId && attachmentPreviewUrl">
                    <a :href="attachmentPreviewUrl" target="_blank" rel="noopener noreferrer">{{ attachmentForm.nombre }}</a>
                  </template>
                  <template v-else>
                    {{ attachmentForm.nombre }}
                  </template>
                </div>
              </v-col>
            </v-row>
            <div v-if="canManageWorkOrderUploads" class="d-flex justify-end mb-3"><v-btn color="primary" @click="createAttachment">Agregar</v-btn></div>
            <v-data-table
              :headers="attachmentHeaders"
              :items="attachmentRows"
              :loading="loadingDetails"
              loading-text="Obteniendo adjuntos de la orden..."
              class="elevation-0 enterprise-table"
            >
              <template #item.origen="{ item }">
                {{ getAttachmentOriginLabel(item._raw ?? item) }}
              </template>
              <template #item.nombre="{ item }">
                <a
                  v-if="attachmentOpenUrl(item._raw ?? item)"
                  :href="attachmentOpenUrl(item._raw ?? item)"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {{ (item._raw ?? item).nombre }}
                </a>
                <a
                  v-else
                  href="#"
                  @click.prevent="openAttachment(item._raw ?? item)"
                >
                  {{ (item._raw ?? item).nombre }}
                </a>
              </template>
              <template #item.evidencia="{ item }">
                <a
                  v-if="attachmentOpenUrl(item._raw ?? item)"
                  :href="attachmentOpenUrl(item._raw ?? item)"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="attachment-evidence-link"
                  :title="`Abrir ${(item._raw ?? item).nombre || 'la evidencia'} en otra pestaña`"
                >
                  <img
                    v-if="attachmentThumbUrl(item._raw ?? item)"
                    :src="attachmentThumbUrl(item._raw ?? item)"
                    :alt="`Evidencia ${(item._raw ?? item).nombre || ''}`"
                    class="attachment-evidence-thumb"
                    loading="lazy"
                  />
                  <span class="attachment-evidence-label">
                    <v-icon icon="mdi-open-in-new" size="15" />
                    {{ attachmentThumbUrl(item._raw ?? item) ? "Ver imagen" : "Ver evidencia" }}
                  </span>
                </a>
                <v-btn
                  v-else
                  size="small"
                  variant="text"
                  prepend-icon="mdi-open-in-new"
                  @click="openAttachment(item._raw ?? item)"
                >
                  Ver evidencia
                </v-btn>
              </template>
              <template #item.actions="{ item }">
                <v-btn v-if="canManageWorkOrderUploads" icon="mdi-delete" variant="text" color="error" @click="deleteAttachment(item._raw ?? item)" />
              </template>
            </v-data-table>
          </v-window-item>

          <v-window-item value="consumos">
            <v-alert
              v-if="!editingId"
              type="info"
              variant="tonal"
              density="comfortable"
              class="mb-3"
            >
              Esta es una OT nueva: la reserva de materiales se guardará junto con la orden de
              trabajo al presionar Guardar.
            </v-alert>
            <v-alert v-if="canCreateConsumo && hasMaterialIssue" type="info" variant="tonal" density="comfortable" class="mb-3">
              <template v-if="canAdjustByMaterial">
                Puedes añadir cantidades o editar lo pendiente. Si ya hubo una entrega, la cantidad solicitada debe cubrir lo entregado. Solo puedes quitar materiales sin salida.
              </template>
              <template v-else>La OT ya tiene un egreso. Puedes solicitar materiales o cantidades adicionales. El correo incluirá solo lo añadido.</template>
            </v-alert>
            <v-row v-if="canCreateConsumo" dense class="pt-2">
              <v-col cols="12" md="4">
                <v-text-field
                  v-if="selectedProcedureWarehouseId"
                  :model-value="selectedProcedureWarehouseLabel"
                  label="Bodega"
                  variant="outlined"
                  readonly
                  hint="Se toma directamente desde la plantilla seleccionada."
                  persistent-hint
                />
                <v-select
                  v-else
                  v-model="consumoForm.bodega_id"
                  :items="warehouseOptions"
                  item-title="title"
                  item-value="value"
                  label="Bodega"
                  clearable
                  variant="outlined"
                  :disabled="loadingCatalogs || reservingConsumos"
                />
              </v-col>
              <v-col cols="12" md="4">
                <v-autocomplete
                  v-model="consumoForm.producto_id"
                  v-model:search="consumoProductSearch"
                  :items="consumoProductOptions"
                  item-title="title"
                  item-value="value"
                  label="Material"
                  variant="outlined"
                  clearable
                  no-filter
                  :disabled="!effectiveConsumoWarehouseId || loadingCatalogs || reservingConsumos"
                  :loading="loadingConsumoProducts"
                  :hint="consumoProductHint"
                  persistent-hint
                />
                <div
                  v-if="effectiveConsumoWarehouseId"
                  class="d-flex align-center justify-space-between mt-1 px-1"
                  style="gap: 8px; flex-wrap: wrap;"
                >
                  <div class="text-caption text-medium-emphasis">
                    {{ consumoProductOptions.length }} de {{ consumoProductsTotal || 0 }} materiales cargados
                  </div>
                  <div class="d-flex align-center flex-wrap" style="gap: 6px;">
                    <v-btn
                      size="x-small"
                      variant="text"
                      prepend-icon="mdi-refresh"
                      :loading="loadingConsumoProducts"
                      @click="refreshConsumoProducts"
                    >
                      Actualizar
                    </v-btn>
                    <v-btn
                      v-if="consumoProductsPage < consumoProductsTotalPages"
                      size="x-small"
                      variant="text"
                      prepend-icon="mdi-chevron-down"
                      :loading="loadingConsumoProducts"
                      @click="loadMoreConsumoProducts"
                    >
                      Cargar más
                    </v-btn>
                  </div>
                </div>
              </v-col>
              <v-col cols="12" md="2"><v-text-field v-model="consumoForm.cantidad" label="Cantidad" type="number" variant="outlined" :disabled="reservingConsumos" /></v-col>
              <v-col v-if="canViewCosts" cols="12" md="2">
                <v-text-field v-model="consumoForm.costo_unitario" label="Costo de Inventario"
                  variant="outlined" readonly :loading="consumoCostReference.loading.value"
                  :hint="consumoCostReference.error.value || 'Automático al guardar'" persistent-hint />
              </v-col>
              <v-col cols="12" md="12"><v-text-field v-model="consumoForm.observacion" label="Observación" variant="outlined" :disabled="reservingConsumos" /></v-col>
            </v-row>
            <div v-if="canCreateConsumo" class="d-flex justify-end mb-3">
              <v-btn
                color="primary"
                variant="tonal"
                prepend-icon="mdi-playlist-plus"
                :disabled="!effectiveConsumoWarehouseId || reservingConsumos"
                @click="addConsumoDraftLine"
              >
                Agregar a la lista
              </v-btn>
            </div>
            <div v-if="canCreateConsumo && consumoDraftLines.length" class="mb-3">
              <div class="text-subtitle-2 mb-2">
                Materiales por reservar ({{ consumoDraftLines.length }})
              </div>
              <!-- Sin paginación a propósito: son las líneas que se están
                   armando y tienen que verse todas antes de reservar. -->
              <v-data-table
                :headers="consumoDraftHeaders"
                :items="consumoDraftLines"
                item-value="key"
                density="comfortable"
                class="table-enterprise enterprise-table"
                :items-per-page="-1"
              >
                <template #bottom />
                <template #item.cantidad="{ item }">{{ formatDecimalValue(asAny(item).cantidad) }}</template>
                <template #item.observacion="{ item }">{{ asAny(item).observacion || "-" }}</template>
                <template #item.actions="{ item }">
                  <v-btn
                    icon="mdi-delete-outline"
                    variant="text"
                    color="error"
                    size="small"
                    :aria-label="`Quitar ${asAny(item).producto_label} de la lista`"
                    @click="removeConsumoDraftLine(asAny(item).key)"
                  />
                </template>
              </v-data-table>
            </div>
            <div
              v-if="canCreateConsumo && procedureSuggestedMaterialRows.length"
              class="mb-3"
            >
              <div class="text-subtitle-2 mb-2">Materiales sugeridos por la plantilla</div>
              <v-data-table
                :headers="procedureMaterialSuggestionHeaders"
                :items="procedureSuggestedMaterialRows"
                density="comfortable"
                class="table-enterprise enterprise-table mb-2"
                :items-per-page="5"
              >
                <template #item.actions="{ item }">
                  <v-btn
                    color="primary"
                    size="small"
                    variant="tonal"
                    prepend-icon="mdi-plus-circle-outline"
                    :disabled="!effectiveConsumoWarehouseId"
                    @click="useProcedureSuggestedMaterial(asAny(item)?._raw ?? asAny(item))"
                  >
                    Usar en consumo
                  </v-btn>
                </template>
                <template #no-data>
                  <div class="pa-4 text-medium-emphasis">
                    La plantilla no tiene materiales sugeridos.
                  </div>
                </template>
              </v-data-table>
            </div>
            <div v-if="canCreateConsumo" class="d-flex justify-end mb-3">
              <v-btn class="wo-btn-wrap" color="primary" :loading="reservingConsumos || (!editingId && savingHeader)" :disabled="savingHeader" @click="reserveMaterials">
                {{ editingId ? (hasMaterialIssue ? "Solicitar materiales adicionales" : "Reservar materiales") : "Guardar OT y reservar materiales" }}{{
                  pendingConsumoCount ? ` (${pendingConsumoCount})` : ""
                }}
              </v-btn>
            </div>
            <WorkOrderConsumptionsTable
              :items="consumoRows"
              :show-costs="canViewCosts"
              :editable="canEditExistingConsumos"
              :loading="loadingDetails"
            >
              <template #actions="{ line: item }">
                <v-btn
                  v-if="actionsForConsumo(item).add"
                  size="small"
                  variant="text"
                  prepend-icon="mdi-plus"
                  @click="openConsumoEditor(consumoSource(item), true)"
                >
                  Añadir
                </v-btn>
                <v-btn
                  v-if="actionsForConsumo(item).edit"
                  size="small"
                  variant="text"
                  prepend-icon="mdi-pencil-outline"
                  @click="openConsumoEditor(consumoSource(item), false)"
                >
                  Editar
                </v-btn>
                <v-btn
                  v-if="actionsForConsumo(item).remove"
                  color="error"
                  size="small"
                  variant="tonal"
                  prepend-icon="mdi-delete-outline"
                  :loading="removingConsumoId === String(consumoSource(item)?.id || '')"
                  @click="removeConsumo(consumoSource(item))"
                >
                  Quitar
                </v-btn>
              </template>
            </WorkOrderConsumptionsTable>
          </v-window-item>

          <v-window-item value="materiales">
            <div class="text-body-2 text-medium-emphasis pt-2 mb-3">
              {{ materialIssueHelperText }}
            </div>
            <v-alert v-if="equipmentExecutionBlocker" type="warning" variant="tonal" class="mb-3">
              El equipo tiene la OT {{ equipmentExecutionBlocker.code }} en ejecución. Debe finalizarse o anularse antes de registrar salidas o imprimir el egreso de otra OT.
            </v-alert>


            <v-alert
              v-if="String(headerForm.close_shortfall_reason || '').trim()"
              type="info"
              variant="tonal"
              density="comfortable"
              class="mb-3"
            >
              <strong>Motivo de menor uso de material reservado:</strong>
              {{ headerForm.close_shortfall_reason }}
            </v-alert>
            <div v-if="canIssueMaterials && !isReadOnlyWorkflow" class="d-flex justify-end mb-2">
              <v-btn
                class="wo-btn-wrap"
                color="primary"
                variant="tonal"
                prepend-icon="mdi-package-variant-closed"
                :disabled="
                  !canRegisterRealIssue ||
                  !pendingMaterialReservationRows.length ||
                  issuingMaterials
                "
                @click="openMaterialIssueDialog()"
              >
                Registrar salida de varios materiales
              </v-btn>
            </div>
            <v-data-table
              :headers="materialReservationHeaders"
              :items="materialReservationRows"
              :loading="loadingDetails"
              loading-text="Obteniendo consumos reservados..."
              density="comfortable"
              class="table-enterprise enterprise-table mb-4"
              :items-per-page="5"
            >
              <template #item.actions="{ item }">
                <v-btn
                  color="primary"
                  size="small"
                  variant="tonal"
                  prepend-icon="mdi-package-variant-closed"
                  :disabled="
                    !canRegisterRealIssue ||
                    isReadOnlyWorkflow ||
                    toPositiveNumber((item.raw ?? item).cantidad_pendiente) <= 0 ||
                    issuingMaterials
                  "
                  @click="openMaterialIssueDialog(item.raw ?? item)"
                >
                  Registrar salida real
                </v-btn>
              </template>
              <template #no-data>
                <div class="pa-4 text-medium-emphasis">
                  No hay consumos reservados para esta orden de trabajo.
                </div>
              </template>
            </v-data-table>
            <div
              class="d-flex align-center justify-space-between mb-2"
              style="gap: 8px; flex-wrap: wrap;"
            >
              <div class="text-subtitle-2">Salidas reales registradas</div>
              <div class="d-flex align-center flex-wrap" style="gap: 8px;">
                <v-btn
                  size="small"
                  variant="tonal"
                  prepend-icon="mdi-printer-outline"
                  :disabled="!canIssueMaterials || !issueRows.length || ((isCreated || isInReview) && !!equipmentExecutionBlocker) || issuingMaterials"
                  :loading="isPrintingIssueDocuments(currentWorkOrderRecord)"
                  @click="printWorkOrderIssueDocuments(currentWorkOrderRecord)"
                >
                  Imprimir egreso
                </v-btn>
              </div>
            </div>
            <v-data-table
              :headers="issueHeaders"
              :items="issueRows"
              :loading="loadingDetails"
              loading-text="Obteniendo salidas de materiales..."
              density="comfortable"
              class="table-enterprise enterprise-table"
              :items-per-page="5"
            >
              <template #item.costo_unitario="{ item }">{{ formatDecimalValue((item.raw ?? item).costo_unitario || 0) }}</template>
              <template #item.subtotal="{ item }">{{ formatDecimalValue((item.raw ?? item).subtotal || 0) }}</template>
              <template #no-data>
                <div class="pa-4 text-medium-emphasis">No hay emisiones disponibles para esta orden de trabajo.</div>
              </template>
            </v-data-table>
          </v-window-item>

          <v-window-item value="scrap">
            <template v-if="!isReadOnlyWorkflow">
              <v-row dense class="pt-2">
                <v-col cols="12" md="6">
                  <v-select
                    v-model="scrapForm.bodega_origen_id"
                    :items="warehouseOptions"
                    item-title="title"
                    item-value="value"
                    label="Bodega origen"
                    variant="outlined"
                  />
                </v-col>
                <v-col cols="12" md="6">
                  <v-text-field
                    :model-value="selectedScrapWarehouseLabel"
                    label="Bodega chatarra destino"
                    variant="outlined"
                    readonly
                    hint="Se resuelve automáticamente desde la bodega operativa seleccionada."
                    persistent-hint
                  />
                </v-col>
                <v-col cols="12">
                  <div class="d-flex align-center justify-space-between mb-2" style="gap:8px; flex-wrap:wrap;">
                    <div>
                      <div class="text-subtitle-2">Material desechado</div>
                      <div class="text-caption text-medium-emphasis">
                        {{ scrapProductOptions.length }} de {{ scrapProductsTotal || 0 }} materiales cargados
                      </div>
                    </div>
                    <div class="d-flex align-center" style="gap:8px; flex-wrap:wrap;">
                      <v-btn
                        size="small"
                        variant="text"
                        prepend-icon="mdi-refresh"
                        :loading="loadingScrapProducts"
                        :disabled="!scrapForm.bodega_origen_id"
                        @click="refreshScrapProducts"
                      >
                        Actualizar materiales
                      </v-btn>
                      <v-btn
                        v-if="scrapProductsPage < scrapProductsTotalPages"
                        size="small"
                        variant="text"
                        prepend-icon="mdi-chevron-down"
                        :loading="loadingScrapProducts"
                        @click="loadMoreScrapProducts"
                      >
                        Cargar más
                      </v-btn>
                      <v-btn
                        color="primary"
                        variant="tonal"
                        prepend-icon="mdi-plus"
                        @click="addScrapItem"
                      >
                        Agregar material
                      </v-btn>
                    </div>
                  </div>

                  <v-row
                    v-for="(item, index) in scrapItems"
                    :key="`scrap-${index}`"
                    dense
                    class="mb-1"
                  >
                    <v-col cols="12" md="9">
                      <v-autocomplete
                        v-model="item.producto_id"
                        :items="scrapProductOptions"
                        item-title="title"
                        item-value="value"
                        label="Material desechado"
                        variant="outlined"
                        clearable
                        :disabled="!scrapForm.bodega_origen_id || loadingScrapProducts"
                        :hint="!scrapForm.bodega_origen_id ? 'Selecciona primero la bodega origen.' : ''"
                        persistent-hint
                      />
                    </v-col>
                    <v-col cols="10" md="2">
                      <v-text-field
                        v-model="item.cantidad"
                        label="Cant."
                        type="number"
                        min="0"
                        step="any"
                        variant="outlined"
                      />
                    </v-col>
                    <v-col cols="2" md="1" class="d-flex align-center justify-end">
                      <v-btn
                        icon="mdi-delete"
                        variant="text"
                        color="error"
                        :disabled="scrapItems.length === 1"
                        @click="removeScrapItem(index)"
                      />
                    </v-col>
                  </v-row>
                </v-col>
                <v-col cols="12">
                  <v-text-field
                    v-model="scrapForm.observacion"
                    label="Observación"
                    variant="outlined"
                  />
                </v-col>
              </v-row>
              <div class="d-flex justify-end mb-3">
                <v-btn
                  color="primary"
                  :loading="registeringScrap"
                  :disabled="registeringScrap"
                  @click="registerScrapMaterials"
                >
                  Enviar a chatarra
                </v-btn>
              </div>
            </template>
            <v-data-table
              :headers="scrapHeaders"
              :items="scrapRows"
              :loading="loadingDetails"
              loading-text="Obteniendo materiales enviados a chatarra..."
              density="comfortable"
              class="table-enterprise enterprise-table"
              :items-per-page="5"
            >
              <template #item.costo_unitario="{ item }">{{ formatDecimalValue((item.raw ?? item).costo_unitario || 0) }}</template>
              <template #item.subtotal="{ item }">{{ formatDecimalValue((item.raw ?? item).subtotal || 0) }}</template>
              <template #no-data>
                <div class="pa-4 text-medium-emphasis">No hay materiales desechados registrados para esta orden de trabajo.</div>
              </template>
            </v-data-table>
          </v-window-item>

          <v-window-item value="history">
            <v-card v-if="!isProjectMode" variant="outlined" rounded="lg" class="pa-3 mb-3">
              <div class="d-flex flex-wrap align-center justify-space-between" style="gap: 8px;">
                <div>
                  <div class="text-subtitle-2">Cronologia de horometro</div>
                  <div class="text-body-2 text-medium-emphasis">
                    Seguimiento del horometro actual y del valor anterior registrado en esta orden.
                  </div>
                </div>
                <v-chip size="small" color="primary" variant="tonal">
                  {{ normalizedHorometerTimelineEntries.length }} evento{{ normalizedHorometerTimelineEntries.length === 1 ? "" : "s" }}
                </v-chip>
              </div>
              <v-timeline
                v-if="normalizedHorometerTimelineEntries.length"
                density="compact"
                side="end"
                truncate-line="both"
                class="mt-3"
              >
                <v-timeline-item
                  v-for="(item, i) in normalizedHorometerTimelineEntries"
                  :key="`horometer-${i}`"
                  dot-color="primary"
                  size="small"
                >
                  <div class="text-body-2 font-weight-medium">
                    {{ item.note || "Movimiento de horometro" }}
                  </div>
                  <div class="text-caption text-medium-emphasis">
                    {{ workflowLabel(item.to_status) }}
                    <span v-if="item.changed_at"> · {{ formatDateTime(item.changed_at, "") }}</span>
                  </div>
                </v-timeline-item>
              </v-timeline>
              <div v-else class="text-body-2 text-medium-emphasis mt-3">
                Aun no hay cambios de horometro registrados para esta orden.
              </div>
            </v-card>
            <div class="d-flex flex-wrap align-center justify-space-between mb-3" style="gap: 8px;">
              <div>
                <div class="text-subtitle-1 font-weight-bold">Seguimiento de la orden</div>
                <div class="text-body-2 text-medium-emphasis">Cada transición conserva su usuario, fecha y detalle. Los eventos más recientes aparecen primero.</div>
              </div>
              <v-chip size="small" variant="tonal">{{ localHistory.length }} eventos</v-chip>
            </div>
            <v-timeline v-if="localHistory.length" density="compact" side="end" truncate-line="both" class="work-order-history">
              <v-timeline-item v-for="(item, i) in localHistory" :key="item.id || i"
                :dot-color="historyEventColor(item)" :icon="historyEventIcon(item)" size="small" fill-dot>
                <v-card variant="outlined" rounded="lg" class="pa-4">
                  <div class="d-flex flex-wrap align-center justify-space-between mb-2" style="gap: 8px;">
                    <div class="d-flex flex-wrap align-center" style="gap: 6px;">
                      <v-chip v-if="item.from_status && item.from_status !== item.to_status" size="small" variant="outlined">{{ workflowLabel(item.from_status) }}</v-chip>
                      <v-icon v-if="item.from_status && item.from_status !== item.to_status" size="16" icon="mdi-arrow-right" />
                      <v-chip size="small" :color="historyEventColor(item)" variant="tonal">{{ historyEventLabel(item) }}</v-chip>
                    </div>
                    <span class="text-caption text-medium-emphasis">{{ formatDateTime(item.changed_at, 'Fecha sin registro') }}</span>
                  </div>
                  <div class="text-body-2 font-weight-medium mb-2"><v-icon size="16" icon="mdi-account-outline" class="mr-1" />{{ getHistoryUser(item) || 'Usuario sin registro' }}</div>
                  <div class="text-body-2" style="white-space: normal; overflow-wrap: anywhere;">{{ formatWorkOrderHistoryNote(item.note, headerForm.maintenance_kind) || 'Sin detalle adicional' }}</div>
                </v-card>
              </v-timeline-item>
            </v-timeline>
            <v-alert v-else type="info" variant="tonal">No hay movimientos registrados para esta orden.</v-alert>
          </v-window-item>
        </v-window>
      </v-card-text>
    </v-card>
  </v-dialog>

  <v-dialog
    v-model="taskResponsiblesDialog"
    :fullscreen="isTaskResponsiblesFullscreen"
    :max-width="isTaskResponsiblesFullscreen ? undefined : 860"
    scrollable
  >
    <v-card rounded="xl">
      <v-toolbar color="primary" density="comfortable">
        <v-btn icon="mdi-close" @click="closeTaskResponsiblesDialog" />
        <v-toolbar-title>
          Responsables de tarea
          <span class="text-body-2 ml-2">{{ taskResponsiblesTarget ? getTaskLabelForTask(taskResponsiblesTarget) : "" }}</span>
        </v-toolbar-title>
      </v-toolbar>
      <v-card-text>
        <div v-if="taskResponsiblesTarget" class="mb-4">
          <div class="text-body-2 text-medium-emphasis">
            {{ getTaskResponsiblesSummary(taskResponsiblesTarget) }}
          </div>
        </div>

        <v-row v-if="!isReadOnlyWorkflow && taskResponsiblesTarget" dense class="mb-2">
          <v-col cols="12" md="6">
            <v-select
              v-model="taskResponsibleForm.responsible"
              :items="responsibleOptions"
              item-title="title"
              item-value="value"
              label="Responsable"
              hint="Se eligen de Configuración > Empleados."
              persistent-hint
              no-data-text="No hay empleados registrados."
              variant="outlined"
              density="comfortable"
            />
          </v-col>
          <v-col cols="12" md="3">
            <v-text-field
              v-model="taskResponsibleForm.horas"
              label="Horas"
              type="number"
              min="0"
              step="0.25"
              variant="outlined"
              density="comfortable"
            />
          </v-col>
          <v-col cols="12" md="3" class="d-flex align-center">
            <div class="d-flex flex-wrap" style="gap: 8px;">
              <v-btn color="primary" variant="tonal" @click="submitTaskResponsible('add')">
                Agregar horas
              </v-btn>
              <v-btn variant="text" @click="submitTaskResponsible('set')">
                {{ taskResponsibleEditKey ? "Actualizar total" : "Fijar total" }}
              </v-btn>
            </div>
          </v-col>
        </v-row>

        <v-alert
          v-if="!isReadOnlyWorkflow"
          type="info"
          variant="tonal"
          class="mb-3"
        >
          Si un empleado ya tiene horas registradas, al usar "Agregar horas" se acumulan automáticamente.
        </v-alert>

        <v-data-table
          :headers="[
            { title: 'Responsable', key: 'display_name' },
            { title: 'Horas', key: 'horas' },
            { title: 'Acciones', key: 'actions', sortable: false },
          ]"
          :items="activeTaskResponsibles"
          class="table-enterprise enterprise-table"
          density="comfortable"
          :items-per-page="5"
        >
          <template #item.horas="{ item }">
            {{ formatTaskHours((item.raw ?? item).horas) }} h
          </template>
          <template #item.actions="{ item }">
            <div class="d-flex" style="gap: 4px;">
              <v-btn
                v-if="!isReadOnlyWorkflow"
                icon="mdi-pencil"
                variant="text"
                @click="editTaskResponsible(item.raw ?? item)"
              />
              <v-btn
                v-if="!isReadOnlyWorkflow"
                icon="mdi-delete"
                variant="text"
                color="error"
                @click="removeTaskResponsible(item.raw ?? item)"
              />
            </div>
          </template>
          <template #no-data>
            <div class="pa-4 text-medium-emphasis">
              No hay responsables asignados en esta tarea.
            </div>
          </template>
        </v-data-table>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="closeTaskResponsiblesDialog">Cerrar</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>

  <v-dialog
    v-model="materialIssueDialog"
    :fullscreen="isMaterialIssueDialogFullscreen"
    :max-width="isMaterialIssueDialogFullscreen ? undefined : 760"
    scrollable
  >
    <v-card rounded="xl">
      <v-toolbar color="primary" density="comfortable">
        <v-btn icon="mdi-close" @click="closeMaterialIssueDialog" />
        <v-toolbar-title>{{ materialIssueLines.length > 1 ? "Registrar salida de materiales" : "Registrar salida real" }}</v-toolbar-title>
      </v-toolbar>
      <v-card-text>
        <div class="text-body-2 text-medium-emphasis mb-3">
          Indica la cantidad que sale de cada material. Los que dejes en blanco no se registran.
        </div>
        <div
          v-for="line in materialIssueLines"
          :key="line.key"
          class="material-issue-line mb-3"
        >
          <div class="d-flex align-start justify-space-between flex-wrap mb-2" style="gap: 8px;">
            <div>
              <div class="text-subtitle-2">{{ line.producto_label || "-" }}</div>
              <div class="text-caption text-medium-emphasis">{{ line.bodega_label || "-" }}</div>
            </div>
            <div class="text-caption text-medium-emphasis text-right">
              Reservado {{ formatDecimalValue(line.cantidad_reservada) }} ·
              Emitido {{ formatDecimalValue(line.cantidad_emitida) }} ·
              <strong>Pendiente {{ formatDecimalValue(line.cantidad_pendiente) }}</strong>
            </div>
          </div>
          <v-row dense>
            <v-col v-if="issueLineRequiresCondition(line)" cols="12" md="5">
              <v-select
                v-model="line.condicion_material"
                :items="materialIssueConditionOptions"
                item-title="title"
                item-value="value"
                label="Condición"
                variant="outlined"
                density="compact"
                hide-details
              />
            </v-col>
            <v-col cols="12" :md="issueLineRequiresCondition(line) ? 7 : 12">
              <v-text-field
                v-model="line.cantidad"
                label="Cantidad de salida"
                type="number"
                min="0"
                step="any"
                variant="outlined"
                density="compact"
                :hint="issueLineStockHint(line)"
                persistent-hint
              />
            </v-col>
          </v-row>
        </div>
        <v-text-field
          v-model="materialIssueForm.observacion"
          label="Observación"
          variant="outlined"
        />
        <v-alert type="info" variant="tonal" class="mt-2">
          Si un material ya tuvo una salida registrada, puedes volver a registrar otra cantidad siempre que aún exista reserva pendiente.
        </v-alert>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="closeMaterialIssueDialog">Cancelar</v-btn>
        <v-btn
          color="primary"
          :loading="issuingMaterials"
          :disabled="issuingMaterials || !canRegisterRealIssue"
          @click="submitMaterialIssue"
        >
          Registrar
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>

  <v-dialog v-model="consumoEditor.open" :persistent="consumoEditor.saving" max-width="520">
    <v-card>
      <v-card-title>{{ consumoEditor.add ? "Añadir cantidad" : "Editar consumo" }}</v-card-title>
      <v-card-text>
        <p class="mb-4">{{ consumoEditor.producto }}</p>
        <p v-if="consumoEditor.issued > 0" class="mb-3">
          Reservado {{ formatDecimalValue(consumoEditor.reserved) }} · Emitido {{ formatDecimalValue(consumoEditor.issued) }}
        </p>
        <v-text-field
          v-model="consumoEditor.cantidad"
          :label="consumoEditor.add ? 'Cantidad adicional' : 'Cantidad solicitada'"
          type="number" :min="minimumQuantity" step="0.000001" variant="outlined"
          :disabled="consumoEditor.saving"
          :error-messages="belowMinimum ? ['La cantidad mínima de esta fila es ' + minimumQuantity + '.'] : []"
        />
        <template v-if="!consumoEditor.add && consumoEditor.issued > 0">
          <v-btn
            v-if="consumoEditor.reserved - consumoEditor.issued < consumoEditor.previous"
            variant="tonal" size="small" :disabled="consumoEditor.saving"
            @click="consumoEditor.cantidad = String(minimumQuantity)"
          >Quitar pendiente</v-btn>
          <p v-if="requestedQuantity !== null && !belowMinimum" class="mt-3">
            Pendiente después de guardar {{ formatDecimalValue(Math.max(0, consumoEditor.reserved - consumoEditor.issued + requestedQuantity - consumoEditor.previous)) }}
          </p>
        </template>
        <p v-if="consumoEditor.add && requestedQuantity !== null">
          Nuevo total reservado {{ formatDecimalValue(consumoEditor.reserved + Number(consumoEditor.cantidad)) }}
        </p>
        <v-text-field v-if="!consumoEditor.add && !consumoEditor.issued" v-model="consumoEditor.observacion" label="Observación" variant="outlined" :disabled="consumoEditor.saving" />
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn :disabled="consumoEditor.saving" @click="consumoEditor.open = false">Cancelar</v-btn>
        <v-btn color="primary" :loading="consumoEditor.saving" :disabled="!canSaveConsumo" @click="saveConsumoEdit">Guardar consumo</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>

  <v-dialog v-model="deleteDialog" :fullscreen="isDeleteDialogFullscreen" :max-width="isDeleteDialogFullscreen ? undefined : 560">
    <v-card rounded="xl">
      <v-card-title class="text-subtitle-1 font-weight-bold">Anular orden de trabajo</v-card-title>
      <v-card-text>
        <p class="mb-3">
          ¿Deseas anular la orden de trabajo
          <strong>{{ deletingCode || "seleccionada" }}</strong>? El registro se conservará con el
          usuario y la fecha de anulación.
        </p>
        <v-alert type="warning" variant="tonal" density="comfortable" class="mb-3">
          Se revertirán todos los movimientos de inventario generados por la OT: los materiales
          entregados vuelven a su bodega, los materiales desechados regresan desde chatarra a la
          bodega de origen, se liberan las reservas y se anulan los consumos. El kardex de ingreso
          y egreso queda anulado con su movimiento de reverso.
        </v-alert>
        <v-alert
          v-if="isClosedWorkflowRecord(currentWorkOrderRecord)"
          type="info"
          variant="tonal"
          density="comfortable"
          class="mb-3"
        >
          Esta orden ya estaba finalizada o cerrada; la anulación igualmente revierte su
          inventario.
        </v-alert>
        <v-textarea
          v-model="annulmentReason"
          label="Motivo de la anulación (opcional)"
          variant="outlined"
          rows="2"
          auto-grow
          counter="500"
          maxlength="500"
        />
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="deleteDialog = false">Cancelar</v-btn>
        <v-btn color="error" :loading="savingHeader" @click="confirmDelete">Anular y revertir</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>

  <v-dialog v-model="closeShortfallDialog" max-width="640">
    <v-card rounded="xl">
      <v-card-title class="text-subtitle-1 font-weight-bold">
        Motivo de menor uso de material reservado
      </v-card-title>
      <v-card-text>
        <p class="mb-3">
          La salida real de algunos materiales fue menor a lo reservado. Escribe aquí el motivo
          para poder finalizar la OT; el remanente de la reserva quedará disponible para otros
          módulos.
        </p>
        <v-table v-if="shortfallDialogRows.length" density="compact" class="mb-3">
          <thead>
            <tr>
              <th>Bodega</th>
              <th>Material</th>
              <th class="text-right">Reservado</th>
              <th class="text-right">Emitido</th>
              <th class="text-right">Diferencia</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in shortfallDialogRows" :key="row.id">
              <td>{{ row.bodega_label }}</td>
              <td>{{ row.producto_label }}</td>
              <td class="text-right">{{ formatDecimalValue(row.cantidad_reservada) }}</td>
              <td class="text-right">{{ formatDecimalValue(row.cantidad_emitida) }}</td>
              <td class="text-right font-weight-bold">
                {{ formatDecimalValue(row.cantidad_reservada - row.cantidad_emitida) }}
              </td>
            </tr>
          </tbody>
        </v-table>
        <v-textarea
          v-model="headerForm.close_shortfall_reason"
          label="Motivo del menor uso de material reservado"
          placeholder="Ej.: el equipo necesitó menos aceite del previsto"
          variant="outlined"
          rows="3"
          auto-grow
          autofocus
          counter="500"
          maxlength="500"
          :error="shortfallReasonTouched && !trimmedShortfallReason"
          :error-messages="
            shortfallReasonTouched && !trimmedShortfallReason
              ? 'El motivo es obligatorio para finalizar la orden.'
              : []
          "
          @blur="shortfallReasonTouched = true"
        />
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="cancelCloseShortfallReason">Cancelar</v-btn>
        <v-btn
          color="primary"
          :disabled="!trimmedShortfallReason"
          :loading="savingHeader"
          @click="confirmCloseShortfallReason"
        >
          Confirmar y finalizar
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>

  <v-dialog
    v-model="reportPreviewDialog"
    :fullscreen="isReportPreviewFullscreen"
    :max-width="isReportPreviewFullscreen ? undefined : 1360"
    scrollable
  >
    <v-card rounded="xl" class="report-preview-dialog">
      <v-toolbar color="primary" density="comfortable">
        <v-btn icon="mdi-close" @click="reportPreviewDialog = false" />
        <v-toolbar-title>Reporte de orden de trabajo</v-toolbar-title>
        <v-spacer />
        <v-btn
          variant="tonal"
          class="mr-2"
          prepend-icon="mdi-file-excel"
          :loading="isExporting('excel')"
          @click="exportWorkOrder('excel')"
        >
          Excel
        </v-btn>
        <v-btn
          variant="tonal"
          prepend-icon="mdi-file-pdf-box"
          :loading="isExporting('pdf')"
          @click="exportWorkOrder('pdf')"
        >
          PDF
        </v-btn>
      </v-toolbar>

      <v-card-text class="report-preview-body">
        <div class="d-flex align-center justify-space-between flex-wrap mb-4" style="gap: 12px;">
          <div>
            <div class="text-h6 font-weight-bold">{{ headerForm.code || "Orden de trabajo" }}</div>
            <div class="text-body-2 text-medium-emphasis">
              {{ (isProjectMode
                ? [headerForm.title, headerForm.proyecto_empresa, projectPreviewSitesLabel]
                : [selectedEquipmentLabel, selectedEquipmentComponentLabel, headerForm.maintenance_kind, resolvedEmergencyOrderLabel]
              ).filter(Boolean).join(" · ") || "Sin contexto operativo" }}
            </div>
          </div>
          <div class="d-flex flex-wrap" style="gap: 8px;">
            <v-chip
              v-for="item in workOrderPreviewSummary"
              :key="item.label"
              size="small"
              color="primary"
              variant="tonal"
            >
              {{ item.label }}: {{ item.value }}
            </v-chip>
          </div>
        </div>

        <v-row dense class="mb-4">
          <v-col cols="12" md="7">
            <v-card rounded="lg" class="section-card h-100 pa-4">
              <div class="text-subtitle-1 font-weight-bold mb-3">Datos principales</div>
              <div class="report-preview-grid">
                <div v-for="item in workOrderPreviewMainInfo" :key="item.label" class="report-preview-field">
                  <span class="report-preview-field__label">{{ item.label }}</span>
                  <strong class="report-preview-field__value">{{ item.value || "Sin dato" }}</strong>
                </div>
              </div>
            </v-card>
          </v-col>
          <v-col cols="12" md="5">
            <v-card rounded="lg" class="section-card h-100 pa-4">
              <div class="text-subtitle-1 font-weight-bold mb-3">Trazabilidad</div>
              <div class="report-preview-grid report-preview-grid--trace">
                <div v-for="item in workOrderPreviewTraceability" :key="item.label" class="report-preview-field">
                  <span class="report-preview-field__label">{{ item.label }}</span>
                  <strong class="report-preview-field__value">{{ item.value || "Sin dato" }}</strong>
                </div>
              </div>
            </v-card>
          </v-col>
        </v-row>

        <v-expansion-panels multiple variant="accordion">
          <v-expansion-panel>
            <v-expansion-panel-title>Tareas ejecutadas ({{ taskRows.length }})</v-expansion-panel-title>
            <v-expansion-panel-text>
              <v-data-table
                :headers="reportPreviewTaskHeaders"
                :items="reportPreviewTasks"
                density="compact"
                class="table-enterprise enterprise-table"
                :items-per-page="10"
              />
            </v-expansion-panel-text>
          </v-expansion-panel>

          <v-expansion-panel>
            <v-expansion-panel-title>Adjuntos ({{ attachmentRows.length }})</v-expansion-panel-title>
            <v-expansion-panel-text>
              <v-data-table
                :headers="reportPreviewAttachmentHeaders"
                :items="reportPreviewAttachments"
                density="compact"
                class="table-enterprise enterprise-table"
                :items-per-page="10"
              >
                <template #item.visualizacion="{ item }">
                  <a
                    v-if="item.url_visualizacion"
                    :href="item.url_visualizacion"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="attachment-evidence-link"
                  >
                    <span class="attachment-evidence-label">
                      <v-icon icon="mdi-open-in-new" size="15" />
                      {{ item.visualizacion }}
                    </span>
                  </a>
                  <span v-else class="text-medium-emphasis">Sin enlace</span>
                </template>
              </v-data-table>
            </v-expansion-panel-text>
          </v-expansion-panel>

          <v-expansion-panel>
            <v-expansion-panel-title>Consumos ({{ consumoRows.length }})</v-expansion-panel-title>
            <v-expansion-panel-text>
              <WorkOrderConsumptionsTable :items="consumoRows" :show-costs="canViewCosts" preview />
            </v-expansion-panel-text>
          </v-expansion-panel>

          <v-expansion-panel>
            <v-expansion-panel-title>Salidas de material ({{ issueRows.length }})</v-expansion-panel-title>
            <v-expansion-panel-text>
              <v-data-table
                :headers="reportPreviewIssueHeaders"
                :items="issueRows"
                density="compact"
                class="table-enterprise enterprise-table"
                :items-per-page="10"
              />
            </v-expansion-panel-text>
          </v-expansion-panel>

          <v-expansion-panel>
            <v-expansion-panel-title>Desechos / chatarra ({{ scrapRows.length }})</v-expansion-panel-title>
            <v-expansion-panel-text>
              <v-data-table
                :headers="reportPreviewScrapHeaders"
                :items="scrapRows"
                density="compact"
                class="table-enterprise enterprise-table"
                :items-per-page="10"
              />
            </v-expansion-panel-text>
          </v-expansion-panel>

          <v-expansion-panel>
            <v-expansion-panel-title>Histórico ({{ localHistory.length }})</v-expansion-panel-title>
            <v-expansion-panel-text>
              <v-data-table
                :headers="reportPreviewHistoryHeaders"
                :items="reportPreviewHistory"
                density="compact"
                class="table-enterprise enterprise-table"
                :items-per-page="10"
              />
            </v-expansion-panel-text>
          </v-expansion-panel>
        </v-expansion-panels>
      </v-card-text>
    </v-card>
  </v-dialog>

  <PdfPreviewDialog
    :state="workOrderPdfPreview.state"
    :url="workOrderPdfPreview.url.value"
    @close="workOrderPdfPreview.close"
    @download="workOrderPdfPreview.download"
    @print="workOrderPdfPreview.openInNewTab"
    @update:visible="workOrderPdfPreview.handleVisibility"
  />

  <ExcelPreviewDialog
    :state="workOrderExcelPreview.state"
    @close="workOrderExcelPreview.close"
    @download="workOrderExcelPreview.download"
    @select-sheet="workOrderExcelPreview.selectSheet"
    @update:visible="workOrderExcelPreview.handleVisibility"
  />
</template>

<script setup lang="ts">
import WorkOrderConsumptionsTable from "@/components/maintenance/WorkOrderConsumptionsTable.vue";
import { groupWorkOrderConsumptions, consumptionActions, minimumConsumptionQuantity, requestedConsumptionQuantity } from "@/app/utils/work-order-consumption";
import { equipmentAtWorkOrder } from "@/app/utils/equipment-display";
import { operatorMaintenanceKindForEquipment } from "@/app/utils/operator-work-order-kind";
import { fetchCanonicalWorkOrderReport, consolidateCanonicalWorkOrderReports } from "@/app/utils/canonical-work-order-report";
import { reportDisplayLabel, formatWorkOrderHistoryNote, resolveWorkOrderLifecycle } from "@/app/utils/work-order-audit";
import { workOrderOpenDays, formatWorkOrderOpenDays } from "@/app/utils/project-work-order-metrics";
import { computed, onMounted, reactive, ref, watch } from "vue";
import {
  formatHorometerForDisplay,
  formatHorometerForInput,
  formatNumberForDisplay,
} from "@/app/utils/number-format";
import { useDisplay } from "vuetify";
import { useRouter } from "vue-router";
import { api } from "@/app/http/api";
import { confirmOrReadIssue, issueErrorMessage, uncertainWrite } from "@/app/utils/issue-confirmation";
import { useUiStore } from "@/app/stores/ui.store";
import { useAuthStore } from "@/app/stores/auth.store";
import { useMenuStore } from "@/app/stores/menu.store";
import { listAllPages } from "@/app/utils/list-all-pages";
import { fetchEmployeeResponsibles } from "@/app/services/employees.service";
import {
  buildResponsibleCatalog,
  buildResponsibleOptions,
  defaultTaskResponsibles,
  normalizeTaskResponsibles as normalizeResponsibles,
  removeTaskResponsible as removeResponsible,
  responsibleKey,
  toResponsiblesPayload,
  upsertTaskResponsible as upsertResponsible,
} from "@/app/utils/task-responsibles";
import { getPermissionsForAnyComponent } from "@/app/utils/menu-permissions";
import { hasReportAccess } from "@/app/config/report-access";
import { DEFAULT_CATALOG_CACHE_TTL_MS } from "@/app/utils/request-cache";
import {
  buildWorkOrderReport,
  type ReportDefinition,
  buildReportPdfBlob,
  buildReportExcelBlob,
} from "@/app/utils/maintenance-intelligence-reports";
import {
  currentDateInputValue,
  formatDateOnly,
  formatDateTimeForInput,
  formatDateTime,
  parseAppDate,
} from "@/app/utils/date-time";
import {
  canManageAdministrativeOperations,
  canRegisterMaterialIssue,
  canViewMaterialCosts,
  isSuperAdministrator,
} from "@/app/utils/role-access";
import {
  appendOilIndicator,
  buildProductDisplayTitle,
} from "@/app/utils/product-display";
import { buildEquipmentDisplayTitle } from "@/app/utils/equipment-display";
import { useInventoryCostReference } from "@/app/composables/use-inventory-cost-reference";
import {
  buildMaterialIssuePdfBlob,
  materialIssuePdfFileName,
  type MaterialIssueDocumentLike,
  type MaterialIssueWorkOrderLike,
} from "@/app/utils/material-issue-documents";
import {
  buildProjectWorkOrdersExcelBlob,
  buildProjectWorkOrdersPdfBlob,
  projectWorkOrderExcelFileName,
  projectWorkOrderReportFileName,
  type ProjectWorkOrderReportData,
} from "@/app/utils/project-work-order-documents";
import { usePdfPreview } from "@/app/utils/pdf-preview";
import MassPurgeButton from "@/components/common/MassPurgeButton.vue";
import PdfPreviewDialog from "@/components/ui/PdfPreviewDialog.vue";
import { useExcelPreview } from "@/app/utils/excel-preview";
import ExcelPreviewDialog from "@/components/ui/ExcelPreviewDialog.vue";

/**
 * La pantalla sirve dos menus con el mismo formulario:
 *
 *   - "Ordenes de Trabajo" (modo `standard`): OT de mantenimiento sobre un equipo.
 *   - "OT. Proyecto" (modo `proyecto`): el tipo de mantenimiento queda fijo en
 *     PROYECTO y no se muestra, no se pide equipo sino las ubicaciones y
 *     bodegas donde corre el proyecto, y solo se listan las plantillas de
 *     formato proyecto.
 */
const props = withDefaults(
  defineProps<{ mode?: "standard" | "proyecto" }>(),
  { mode: "standard" },
);
const isProjectMode = computed(() => props.mode === "proyecto");
/** Tipo de mantenimiento que se guarda por debajo en una OT de Proyecto. */
const PROJECT_MAINTENANCE_KIND = "PROYECTO";
/** Tipo de proceso que identifica a una plantilla de formato proyecto. */
const PROJECT_TEMPLATE_PROCESS_TYPE = "PROYECTO";

function normalizeMaintenanceKindKey(value: unknown) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toUpperCase();
}

function isProjectWorkOrderRecord(item: any) {
  return (
    normalizeMaintenanceKindKey(item?.maintenance_kind) ===
    PROJECT_MAINTENANCE_KIND
  );
}

function isProjectTemplateRecord(item: any) {
  return (
    String(item?.tipo_proceso ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toUpperCase()
      .replace(/[\s-]+/g, "_") === PROJECT_TEMPLATE_PROCESS_TYPE
  );
}

const ui = useUiStore();
const workOrderPdfPreview = usePdfPreview({
  title: "Previsualización del informe de la orden",
});
const workOrderExcelPreview = useExcelPreview({
  title: "Previsualización del Excel de la orden",
});
const { smAndDown } = useDisplay();
const router = useRouter();
const auth = useAuthStore();
const menuStore = useMenuStore();
const loading = ref(false);
const loadingDetails = ref(false);
const loadingCatalogs = ref(false);
const savingHeader = ref(false);
const issuingMaterials = ref(false);
const exportState = reactive<Record<string, boolean>>({});
const error = ref<string | null>(null);
const search = ref("");
const equipmentFilter = ref<string | null>("");
const records = ref<any[]>([]);
const maintenanceKindFilter = ref<string | null>("");
const dateFromFilter = ref("");
const dateToFilter = ref("");
const appliedMaintenanceKindFilter = ref("");
const appliedEquipmentFilter = ref("");
const appliedDateFromFilter = ref("");
const appliedDateToFilter = ref("");
const tablePage = ref(1);
const tableItemsPerPage = ref(20);

const dialog = ref(false);
const deleteDialog = ref(false);
const closeShortfallDialog = ref(false);
/**
 * Codigo que devuelve kpi-maintenance cuando la OT gasto menos material del
 * reservado y nadie dijo por que. El mismo literal esta en
 * `kpi-maintenance.service.ts`; se compara el CODIGO y no el mensaje, que
 * cambia en cuanto alguien corrige una tilde.
 */
const MATERIAL_SHORTFALL_REASON_REQUIRED = "MATERIAL_SHORTFALL_REASON_REQUIRED";
/** Detalle de lo que falto, tal como lo calculo el servidor. */
const serverShortfallRows = ref<any[]>([]);
/** Guardado que quedo a medias esperando el motivo. */
const pendingShortfallRetry = ref<(() => Promise<void> | void) | null>(null);
/** El aviso de campo obligatorio no aparece antes de tocarlo. */
const shortfallReasonTouched = ref(false);
const reportPreviewDialog = ref(false);
const taskResponsiblesDialog = ref(false);
const componentDetailDialog = ref(false);
const componentDetailTarget = ref<any>(null);
const materialIssueDialog = ref(false);
const isDeleteDialogFullscreen = computed(() => smAndDown.value);
const isReportPreviewFullscreen = computed(() => smAndDown.value);
const isTaskResponsiblesFullscreen = computed(() => smAndDown.value);
const isMaterialIssueDialogFullscreen = computed(() => smAndDown.value);
const editingId = ref<string | null>(null);
const deletingId = ref<string | null>(null);
const deletingCode = ref<string>("");
const annulmentReason = ref<string>("");
const tab = ref("tareas");
const closingFlow = ref(false);
const unsupportedDetailMessages = ref<string[]>([]);
const currentWorkOrderRecord = ref<any | null>(null);

const locationOptions = ref<any[]>([]);
const locationCatalogRows = ref<any[]>([]);
const equipmentOptions = ref<any[]>([]);
const equipmentCatalogRows = ref<any[]>([]);
const loadingEquipmentCatalog = ref(false);
/** Proyectos registrados (equipos de tipo Proyectos), para la OT de Proyecto. */
const projectEquipmentRows = ref<any[]>([]);
const loadingProjectEquipment = ref(false);
const equipmentComponentOptions = ref<any[]>([]);
const planOptions = ref<any[]>([]);
const procedureOptions = ref<any[]>([]);
const warehouseOptions = ref<any[]>([]);
/** Sucursales que el usuario puede ver, para la OT de Proyecto. */
const sucursalOptions = ref<any[]>([]);
const productCatalogRows = ref<any[]>([]);
const warehouseCatalogRows = ref<any[]>([]);
const workOrderCatalogRows = ref<any[]>([]);
const catalogsLoaded = ref(false);
const consumoProductOptions = ref<any[]>([]);
const consumoProductSearch = ref("");
const loadingConsumoProducts = ref(false);
const consumoProductsPage = ref(1);
const consumoProductsTotalPages = ref(1);
const consumoProductsTotal = ref(0);
const taskOptions = ref<any[]>([]);
const loadingTaskOptions = ref(false);
const loadingEquipmentComponents = ref(false);

const taskLabelCacheByPlan = ref<Record<string, Record<string, string>>>({});
const planTaskCatalogByPlan = ref<Record<string, any[]>>({});
const procedureCatalog = ref<any[]>([]);
const userCatalogRows = ref<any[]>([]);
// Los responsables de una tarea se eligen de Empleados; los usuarios quedan para
// ponerle nombre a lo que se guardo antes por usuario y a la auditoria.
const employeeCatalogRows = ref<any[]>([]);
const taskEvidenceInputKeys = ref<Record<string, number>>({});
let catalogsPromise: Promise<void> | null = null;
let equipmentCatalogPromise: Promise<void> | null = null;
let consumoSearchTimer: ReturnType<typeof setTimeout> | null = null;
let consumoProductsRequestId = 0;
const taskResponsiblesTargetId = ref("");
// `responsible` es la clave de la persona: E:<empleado> o, para lo guardado antes
// por usuario y sin empleado, U:<usuario>.
const taskResponsibleForm = reactive({
  responsible: "",
  horas: "",
});
const taskResponsibleEditKey = ref("");
// Una línea por material reservado. Desde la fila se abre con ese material; desde
// "Registrar salida de varios materiales", con todos los que tienen pendiente.
// Lo que queda en blanco no sale.
const materialIssueLines = ref<any[]>([]);
const materialIssueForm = reactive({
  observacion: "",
});
const materialIssueConditionOptions = [
  { title: "Nuevo", value: "NUEVO" },
  { title: "Usado", value: "USADO" },
];
const pendingMaterialReservationRows = computed(() =>
  materialReservationRows.value.filter(
    (row: any) => toPositiveNumber(row?.cantidad_pendiente) > 0,
  ),
);
const taskRows = ref<any[]>([]);
const attachmentRows = ref<any[]>([]);
const localConsumos = ref<any[]>([]);
const removingConsumoId = ref("");
const reservingConsumos = ref(false);
const consumoEditor = reactive({
  open: false, saving: false, id: "", producto: "", cantidad: "", observacion: "",
  add: false, previous: 0, reserved: 0, issued: 0,
});
const requestedQuantity = computed(() => requestedConsumptionQuantity(
  consumoEditor.cantidad, consumoEditor.previous, consumoEditor.add,
));
const minimumQuantity = computed(() => consumoEditor.add || !consumoEditor.issued
  ? 0.000001
  : minimumConsumptionQuantity(consumoEditor.previous, consumoEditor.reserved, consumoEditor.issued));
const belowMinimum = computed(() => !consumoEditor.add && consumoEditor.issued > 0 &&
  consumoEditor.cantidad !== "" && Number(consumoEditor.cantidad) < minimumQuantity.value);
const canSaveConsumo = computed(() => requestedQuantity.value !== null && !belowMinimum.value &&
  (!consumoEditor.issued || requestedQuantity.value !== consumoEditor.previous));
const localIssues = ref<any[]>([]);
const localScraps = ref<any[]>([]);
const localHistory = ref<any[]>([]);
const persistedHeaderSnapshot = ref("");
const workOrderOutcomeValidationTouched = ref(false);

const headerForm = reactive<any>({
  code: "",
  type: "MANTENIMIENTO",
  title: "",
  description: "",
  equipment_id: "",
  equipo_componente_ids: [] as string[],
  equipo_componentes: [] as WorkOrderComponentSnapshot[],
  maintenance_kind: "CORRECTIVO",
  fecha_programacion: "",
  is_emergency: false,
  is_overhaul: false,
  emergency_reason: "",
  hora_inicio: "",
  hora_fin: "",
  status_workflow: "PLANNED",
  procedimiento_id: "",
  plan_id: "",
  alerta_id: "",
  blocked_by_work_order_id: "",
  blocked_reason: "",
  causa: "",
  accion: "",
  prevencion: "",
  horometro_actual: "",
  horas_a_realizar: "",
  close_shortfall_reason: "",
  // Cabecera del formato de proyecto. La plantilla de tipo proyecto las carga
  // por defecto y se pueden ajustar en la OT.
  proyecto_empresa: "",
  proyecto_objetivo_general: "",
  proyecto_objetivos_especificos: [] as string[],
  proyecto_metodologia: "",
  proyecto_alcance: [] as string[],
  proyecto_ubicacion_ids: [] as string[],
  proyecto_bodega_ids: [] as string[],
  // Solo de pantalla: se deduce de las bodegas o del proyecto al abrir la OT.
  proyecto_sucursal_id: "",
});

type ProjectPersonnelRow = {
  rol: string;
  nombre: string;
  dias_laborados: string;
  location_id: string;
  valor_dia: string;
  fecha: string;
  observacion: string;
};

function newProjectPersonnelRow(rol = "", valorDia = ""): ProjectPersonnelRow {
  return {
    rol,
    nombre: "",
    dias_laborados: "",
    location_id: "",
    valor_dia: valorDia,
    fecha: "",
    observacion: "",
  };
}

/** Filas de "Contratacion de personal" del formato de proyecto. */
const projectPersonnelRows = ref<ProjectPersonnelRow[]>([]);

function addProjectPersonnelRow() {
  projectPersonnelRows.value.push(newProjectPersonnelRow());
}

function removeProjectPersonnelRow(index: number) {
  projectPersonnelRows.value.splice(index, 1);
}

function projectPersonnelRowTotal(row: ProjectPersonnelRow) {
  const dias = Number(row.dias_laborados);
  const valor = Number(row.valor_dia);
  if (!Number.isFinite(dias) || !Number.isFinite(valor)) return 0;
  return dias * valor;
}

const projectPersonnelTotal = computed(() =>
  projectPersonnelRows.value.reduce(
    (acc, row) => acc + projectPersonnelRowTotal(row),
    0,
  ),
);

const taskForm = reactive<any>({
  plan_id: "",
  tarea_id: "",
  observacion: "",
});

const attachmentForm = reactive<any>({
  tipo: "EVIDENCIA",
  nombre: "",
  contenido_base64: "",
  mime_type: "",
});
const attachmentPreviewUrl = ref<string | null>(null);

const consumoForm = reactive<any>({
  producto_id: "",
  bodega_id: "",
  cantidad: "",
  costo_unitario: "",
  observacion: "",
});
// Materiales armados en Consumos que todavía no se reservan. Se reservan todos
// juntos: al crear la OT viajan en el mismo guardado, y en una OT existente van
// en una sola llamada que reserva todos o ninguno.
const consumoDraftLines = ref<any[]>([]);
const consumoDraftHeaders = [
  { title: "Material", key: "producto_label" },
  { title: "Bodega", key: "bodega_label" },
  { title: "Cantidad", key: "cantidad", align: "end" as const },
  { title: "Observación", key: "observacion" },
  { title: "", key: "actions", sortable: false, align: "end" as const },
];
const pendingConsumoCount = computed(() => collectConsumoLines().length);
const scrapForm = reactive<any>({
  bodega_origen_id: "",
  observacion: "",
});

type ScrapItemForm = {
  producto_id: string;
  cantidad: string;
};

function newScrapItem(): ScrapItemForm {
  return {
    producto_id: "",
    cantidad: "",
  };
}

const scrapItems = ref<ScrapItemForm[]>([newScrapItem()]);
const scrapProductOptions = ref<any[]>([]);
const loadingScrapProducts = ref(false);
const scrapProductsPage = ref(1);
const scrapProductsTotalPages = ref(1);
const scrapProductsTotal = ref(0);
const registeringScrap = ref(false);
let scrapProductsRequestId = 0;
const workflowOptions = [
  { title: "Planificada", value: "PLANNED" },
  { title: "En proceso", value: "IN_PROGRESS" },
  { title: "En revisión", value: "REVIEW" },
  { title: "Bloqueada", value: "BLOCKED" },
  { title: "Finalizada", value: "CLOSED" },
  { title: "Anulada", value: "ANNULLED" },
];

const perms = computed(() =>
  getPermissionsForAnyComponent(
    menuStore.tree,
    isProjectMode.value
      ? ["work-orders-proyecto", "OT. Proyecto", "OT Proyecto"]
      : ["work-orders", "ordenes-de-trabajo", "ordenes-trabajo", "ot"],
  ),
);
const canCreate = computed(() => perms.value.isCreated);
const canEdit = computed(() => perms.value.isEdited);
const canAnnulDocuments = computed(
  () => canManageAdministrativeOperations(auth.user) || perms.value.permitDeleted,
);
const canPersistHeader = computed(() => (editingId.value ? canEdit.value : canCreate.value));
const canAccessWorkOrderReports = computed(() =>
  hasReportAccess(auth.user?.effectiveReportes ?? auth.user?.reportes, "ordenes_trabajo"),
);

type WorkOrderActionKey = "excel" | "pdf" | "issue-pdf" | "edit" | "annul";
type WorkOrderRowAction = {
  key: WorkOrderActionKey;
  label: string;
  icon: string;
  color?: string;
  variant?: "text" | "tonal";
};

function workOrderActions(item: any): WorkOrderRowAction[] {
  const actions: WorkOrderRowAction[] = [];
  // La constancia del egreso la firma bodega, no gerencia: no se esconde
  // detras del permiso de reportes de la OT.
  if (canIssueMaterials.value && !isAnnulledWorkOrder(item)) actions.push({
    key: "issue-pdf",
    label: "Imprimir egreso",
    icon: "mdi-printer-outline",
    variant: "text",
  });
  if (canAccessWorkOrderReports.value) {
    actions.push(
      { key: "excel", label: "Exportar Excel", icon: "mdi-file-excel", variant: "text" },
      { key: "pdf", label: "Exportar PDF", icon: "mdi-file-pdf-box", variant: "text" },
    );
  }
  if (canEdit.value && !isAnnulledWorkOrder(item)) {
    actions.push({ key: "edit", label: "Editar", icon: "mdi-pencil", variant: "text" });
  }
  if (canCloseOrVoidWorkOrder(item) && !isAnnulledWorkOrder(item)) {
    actions.push({ key: "annul", label: "Anular", icon: "mdi-cancel", color: "error", variant: "tonal" });
  }
  return actions;
}

function isWorkOrderActionLoading(action: WorkOrderRowAction | undefined, item: any) {
  if (action?.key === "excel" || action?.key === "pdf") {
    return isExportingWorkOrderRow(item, action.key);
  }
  if (action?.key === "issue-pdf") {
    return isPrintingIssueDocuments(item);
  }
  return false;
}

function executeWorkOrderAction(action: WorkOrderRowAction | undefined, item: any) {
  if (!action) return;
  if (action.key === "excel" || action.key === "pdf") {
    void exportWorkOrderRow(item, action.key);
    return;
  }
  if (action.key === "issue-pdf") {
    void printWorkOrderIssueDocuments(item);
    return;
  }
  if (action.key === "edit") {
    void openEdit(item);
    return;
  }
  openDelete(item);
}

const maintenanceKindOptions = [
  { title: "Correctivo", value: "CORRECTIVO" },
  { title: "Preventivo", value: "PREVENTIVO" },
  { title: "Predictivo", value: "PREDICTIVO" },
  { title: "Cebado", value: "CEBADO" },
  { title: "SSA", value: "SSA" },
  { title: "Inspección", value: "INSPECCION" },
];
const maintenanceKindFilterOptions = [
  { title: "Todos", value: "" },
  ...maintenanceKindOptions,
];
// "Proyecto" no aparece en el selector: lo fija el modo de la pantalla.
const PROJECT_MAINTENANCE_KIND_OPTION = {
  title: "Proyecto",
  value: PROJECT_MAINTENANCE_KIND,
};

function normalizeWorkflowStatus(value: unknown) {
  const raw = String(value || "").trim().toUpperCase();
  if (["PLANNED", "PLANIFICADA", "PLANIFICADO", "CREADA", "CREADO"].includes(raw)) return "PLANNED";
  if (["IN_PROGRESS", "IN PROGRESS", "EN PROCESO", "EN_PROCESO", "PROCESSING"].includes(raw)) return "IN_PROGRESS";
  if (["BLOCKED", "BLOQUEADA", "BLOQUEADO", "DETENIDA", "DETENIDO", "ON_HOLD"].includes(raw)) return "BLOCKED";
  if (["REVIEW", "IN_REVIEW", "IN REVIEW", "EN_REVISION", "EN REVISION", "REVISION", "REVISANDO"].includes(raw))
    return "REVIEW";
  if (["CANCELLED", "CANCELED", "ANULADA", "ANULADO", "VOID", "VOIDED"].includes(raw)) return "CLOSED";
  if (["CLOSED", "CERRADA", "CERRADO", "DONE", "COMPLETED"].includes(raw)) return "CLOSED";
  return raw || "PLANNED";
}

function workflowLabel(value: unknown) {
  const normalized = normalizeWorkflowStatus(value);
  return workflowOptions.find((item) => item.value === normalized)?.title || normalized || "Sin definir";
}

function getWorkflowChipColor(value: unknown) {
  const normalized = normalizeWorkflowStatus(value);
  if (normalized === "IN_PROGRESS") return "info";
  if (normalized === "BLOCKED") return "warning";
  if (normalized === "CLOSED") return "success";
  return "secondary";
}

function exportKey(format: "excel" | "pdf") {
  return `work-order:${format}`;
}

function isExporting(format: "excel" | "pdf") {
  return Boolean(exportState[exportKey(format)]);
}

function exportListKey(format: "excel" | "pdf") {
  return `work-order-list:${format}`;
}

function isExportingListed(format: "excel" | "pdf") {
  return Boolean(exportState[exportListKey(format)]);
}

function exportWorkOrderRowKey(item: any, format: "excel" | "pdf") {
  const id = String(item?.id || item?._raw?.id || item?.code || "unknown").trim();
  return `work-order-row:${id}:${format}`;
}

function isExportingWorkOrderRow(item: any, format: "excel" | "pdf") {
  return Boolean(exportState[exportWorkOrderRowKey(item, format)]);
}

function workOrderIssueDocumentsKey(item: any) {
  const id = String(item?.id || item?._raw?.id || item?.code || "unknown").trim();
  return `work-order-issue-pdf:${id}`;
}

function isPrintingIssueDocuments(item: any) {
  return Boolean(exportState[workOrderIssueDocumentsKey(item)]);
}

function normalizeMaintenanceKindValue(value: unknown) {
  return String(value || "").trim().toUpperCase();
}

function getMaintenanceKindLabel(value: unknown) {
  if (normalizeMaintenanceKindKey(value) === PROJECT_MAINTENANCE_KIND) {
    return PROJECT_MAINTENANCE_KIND_OPTION.title;
  }
  const normalized = normalizeMaintenanceKindValue(value);
  return maintenanceKindOptions.find((item) => item.value === normalized)?.title || normalized || "Sin definir";
}

function getEmergencyChipColor(value: unknown) {
  return parseBooleanFlag(value) ? "error" : "primary";
}

function getWorkOrderOperationalDate(item: any) {
  return String(
    item?.operational_date ||
      item?.approved_at ||
      item?.processed_at ||
      item?.closed_at ||
      item?.started_at ||
      item?.created_at ||
      "",
  ).trim();
}

function getWorkOrderOperationalDateLabel(item: any) {
  const raw = getWorkOrderOperationalDate(item);
  return raw ? formatDateTime(raw, "-") : "-";
}

function getWorkOrderScheduledProgramDate(item: any) {
  return String(item?.linked_programacion_fecha || "").trim();
}

function getWorkOrderScheduledProgramDateLabel(item: any) {
  const raw = getWorkOrderScheduledProgramDate(item);
  return raw ? formatDateOnly(raw, "-") : "-";
}

const normalizedWorkflow = computed(() => normalizeWorkflowStatus(headerForm.status_workflow));
const isCebadoWorkOrder = computed(
  () => normalizeMaintenanceKindValue(headerForm.maintenance_kind) === "CEBADO",
);
// Las OT de Cebado generan su programación desde la cabecera: la fecha es obligatoria.
const requiresProgramacionDate = computed(() => isCebadoWorkOrder.value);
function minimumProgramacionDate() {
  return headerForm.is_emergency ? undefined : currentDateInputValue();
}

function canKeepExistingPastProgramacionDate(value: string) {
  if (!editingId.value) return false;
  const currentPayload = parseValorJson(currentWorkOrderRecord.value?.valor_json);
  const currentDate = toEditableDateOnly(
    currentPayload?.fecha_programacion ??
      currentWorkOrderRecord.value?.linked_programacion_fecha,
  );
  return Boolean(currentDate && currentDate === value);
}

function hasInvalidPastProgramacionDate() {
  const value = toEditableDateOnly(headerForm.fecha_programacion);
  if (!value || headerForm.is_emergency || value >= currentDateInputValue()) {
    return false;
  }
  return !canKeepExistingPastProgramacionDate(value);
}

const programacionDateError = computed(() => {
  if (!requiresProgramacionDate.value) return [];
  if (!workOrderOutcomeValidationTouched.value) return [];
  if (!String(headerForm.fecha_programacion || "").trim()) {
    return ["Fecha programación es obligatoria."];
  }
  return hasInvalidPastProgramacionDate()
    ? ["La fecha debe ser hoy o posterior; solo una OT emergente admite una fecha pasada."]
    : [];
});
const requiresOilProductsForCurrentWorkOrder = computed(
  () => isCebadoWorkOrder.value,
);
const consumoProductHint = computed(() =>
  selectedProcedureWarehouseId.value
    ? requiresOilProductsForCurrentWorkOrder.value
      ? "La bodega se toma desde la plantilla y solo se listan materiales marcados como aceite, tengan o no stock."
      : "La bodega se toma desde la plantilla. Puedes reservar aunque la bodega no tenga stock: la falta se informa por correo."
    : requiresOilProductsForCurrentWorkOrder.value
      ? "Para OT de tipo Cebado solo se listan materiales marcados como aceite. Puedes reservar aunque no haya stock."
      : "Puedes reservar cualquier material aunque la bodega no tenga stock: la falta se informa por correo.",
);
const materialIssueHelperText = computed(() =>
  isProjectMode.value
    ? "Registra salidas durante la planificación, la ejecución o la revisión. Los materiales que salen el mismo día se agrupan en un egreso de bodega; al cambiar de día se genera otro EB. Imprimir el primer egreso inicia la OT."
    : isCebadoWorkOrder.value
      ? "Registra las salidas durante la planificación o la revisión. Imprimir egreso inicia o reanuda la ejecución y conserva la lectura capturada al iniciar; en Cebado el equipo sigue en funcionamiento. Los materiales adicionales actualizan el mismo documento."
      : "Registra las salidas durante la planificación o la revisión. Imprimir egreso inicia o reanuda la ejecución, conserva la lectura capturada al iniciar y deja el equipo Parado hasta registrar su encendido. Los materiales adicionales actualizan el mismo documento.",
);
const isCreated = computed(() => normalizedWorkflow.value === "PLANNED");
const isInProcess = computed(() => normalizedWorkflow.value === "IN_PROGRESS");
const isInReview = computed(() => normalizedWorkflow.value === "REVIEW");
const isBlocked = computed(() => normalizedWorkflow.value === "BLOCKED");
const isClosed = computed(() => normalizedWorkflow.value === "CLOSED");
const requiresMandatoryTaskCaptureForCurrentSave = computed(
  () => normalizedWorkflow.value === "CLOSED",
);
const persistedWorkflow = computed(() =>
  normalizeWorkflowStatus(currentWorkOrderRecord.value?.status_workflow || ""),
);
const isPersistedBlocked = computed(() => persistedWorkflow.value === "BLOCKED");
const isPersistedClosed = computed(() => persistedWorkflow.value === "CLOSED");
function historyEventLabel(item: any) {
  return /anulad/i.test(String(item.note || "")) ? "Anulada" : workflowLabel(item.to_status);
}
function historyEventColor(item: any) {
  if (historyEventLabel(item) === "Anulada") return "error";
  return ({ PLANNED: "info", IN_PROGRESS: "primary", REVIEW: "warning", CLOSED: "success", BLOCKED: "error" } as Record<string, string>)[item.to_status] || "secondary";
}
function historyEventIcon(item: any) {
  if (historyEventLabel(item) === "Anulada") return "mdi-cancel";
  return ({ PLANNED: "mdi-calendar-check", IN_PROGRESS: "mdi-play", REVIEW: "mdi-clipboard-search-outline", CLOSED: "mdi-check", BLOCKED: "mdi-lock-outline" } as Record<string, string>)[item.to_status] || "mdi-pencil-outline";
}

function currentUserId() {
  return String(auth.user?.id || auth.userId || "").trim();
}

function currentUserName() {
  return String(auth.user?.nameUser || (auth.user as any)?.username || "")
    .trim()
    .toLowerCase();
}

function buildWorkOrderAuditPayload(isEditing: boolean) {
  return {
    actor_user_id: auth.user?.id || null,
    actor_username: auth.user?.nameUser || (auth.user as any)?.username || null,
    actor_name: auth.user?.nameSurname || auth.user?.nameUser || null,
    actor_email: auth.user?.email || null,
    actor_role: auth.user?.role?.nombre || null,
    created_by_user_id: isEditing ? undefined : auth.user?.id || null,
    created_by_username: isEditing
      ? undefined
      : auth.user?.nameUser || (auth.user as any)?.username || null,
    created_by_name: isEditing
      ? undefined
      : auth.user?.nameSurname || auth.user?.nameUser || null,
    created_by_email: isEditing ? undefined : auth.user?.email || null,
    updated_by: auth.user?.nameUser || (auth.user as any)?.username || null,
    updated_by_email: auth.user?.email || null,
  };
}

function normalizeOwnerName(value: unknown) {
  return String(value || "").trim().toLowerCase();
}

function canCloseOrVoidWorkOrder(item: any) {
  const row = item?._raw ?? item;
  if (!row) return false;
  const userId = currentUserId();
  const userName = currentUserName();
  const payload = parseValorJson(row?.valor_json);
  const ownerIds = [
    String(row?.requested_by || "").trim(),
    String(row?.created_by_user_id || "").trim(),
    String(payload?.created_by_user_id || "").trim(),
  ].filter(Boolean);
  const ownerNames = [
    normalizeOwnerName(row?.created_by),
    normalizeOwnerName(row?.created_by_username),
    normalizeOwnerName(payload?.created_by_username),
    normalizeOwnerName(payload?.created_by),
  ].filter(Boolean);
  const isOwner =
    (!!userId && ownerIds.includes(userId)) ||
    (!!userName && ownerNames.includes(userName));
  if (typeof row?.can_close_or_void === "boolean") {
    return row.can_close_or_void;
  }
  if (isOperatorRole.value) {
    return ["CEBADO", "SSA"].includes(normalizeMaintenanceKindValue(row?.maintenance_kind)) && isOwner;
  }
  return isOwner;
}

const canCloseOrVoidCurrent = computed(() =>
  editingId.value ? canCloseOrVoidWorkOrder(currentWorkOrderRecord.value) : true,
);
const canFinalizeCurrent = computed(() => currentWorkOrderRecord.value?.can_finalize === true);
const issuePrintRequiredText = "Para finalizar la OT, Bodega debe confirmar la impresión del egreso y la OT debe haber pasado a En proceso.";
const showIssuePrintRequired = computed(() =>
  Boolean(editingId.value && canCloseOrVoidCurrent.value && !canFinalizeCurrent.value &&
    ["PLANNED", "IN_PROGRESS", "REVIEW"].includes(persistedWorkflow.value)),
);
const isReadOnlyWorkflow = computed(() => isPersistedBlocked.value || (isPersistedClosed.value && !closingFlow.value));
const canManageWorkOrderUploads = computed(
  () => canPersistHeader.value && !isReadOnlyWorkflow.value,
);
const workOrderDetailWorkflow = computed(
  () => persistedWorkflow.value || normalizedWorkflow.value,
);
// "En revisión" no bloquea nada: permite seguir corrigiendo, añadir tareas,
// consumos y salidas de material. El único estado que congela la OT es CLOSED.
const EDITABLE_WORKFLOWS = ["PLANNED", "IN_PROGRESS", "REVIEW"];
const showConsumosTab = computed(() =>
  editingId.value
    ? [...EDITABLE_WORKFLOWS, "CLOSED"].includes(workOrderDetailWorkflow.value)
    : EDITABLE_WORKFLOWS.includes(normalizedWorkflow.value),
);
const canCreateConsumo = computed(() => {
  if (!EDITABLE_WORKFLOWS.includes(normalizedWorkflow.value)) return false;
  if (!editingId.value) return true;
  return (
    perms.value.isReaded && canEdit.value &&
    EDITABLE_WORKFLOWS.includes(workOrderDetailWorkflow.value) &&
    !isReadOnlyWorkflow.value
  );
});
const hasMaterialIssue = computed(() =>
  currentWorkOrderRecord.value?.has_material_issue === true ||
  localIssues.value.length > 0 || consumoRows.value.some((row) => row.cantidad_emitida > 0),
);
const canAdjustByMaterial = computed(() => localConsumos.value.some(row => row.ajuste_por_material === true));
const canEditExistingConsumos = computed(() =>
  Boolean(editingId.value) && canCreateConsumo.value && !loadingDetails.value &&
  !isAnnulledWorkOrder(currentWorkOrderRecord.value) && (!hasMaterialIssue.value || canAdjustByMaterial.value),
);

function consumoSource(item: any) {
  const row = item?.raw ?? item;
  return row?._raw ?? row;
}

function actionsForConsumo(item: any) {
  return consumptionActions(consumoSource(item), canEditExistingConsumos.value, hasMaterialIssue.value, canAnnulDocuments.value);
}
/**
 * La salida de material es un acto de bodega: mueve stock y genera kardex.
 * Quien levanta la OT reserva el material, pero no lo saca.
 */
const canIssueMaterials = computed(() => canRegisterMaterialIssue(auth.user));
const showMaterialsTab = computed(
  () =>
    !!editingId.value && canIssueMaterials.value &&
    ["PLANNED", "IN_PROGRESS", "REVIEW", "CLOSED"].includes(workOrderDetailWorkflow.value),
);
const equipmentExecutionBlocker = computed(() => {
  const equipmentId = String(currentWorkOrderRecord.value?.equipment_id || headerForm.equipment_id || "");
  if (!equipmentId) return null;
  return workOrderCatalogRows.value.find((item: any) => String(item.id) !== String(editingId.value) &&
    String(item.equipment_id) === equipmentId && !isAnnulledWorkOrder(item) &&
    (["IN_PROGRESS", "REVIEW"].includes(normalizeWorkflowStatus(item.status_workflow)) || (normalizeWorkflowStatus(item.status_workflow) === "BLOCKED" && !!item.started_at)) && !item.closed_at) || null;
});
const showScrapTab = computed(
  () => !!editingId.value && (isInProcess.value || isInReview.value || isClosed.value),
);
const canRegisterRealIssue = computed(
  () =>
    canIssueMaterials.value &&
    !!editingId.value &&
    materialIssueAllowedWorkflows.value.includes(normalizedWorkflow.value) &&
    materialIssueAllowedWorkflows.value.includes(persistedWorkflow.value) && !equipmentExecutionBlocker.value &&
    !isReadOnlyWorkflow.value,
);
// Toda OT Proyecto, Normal u OVERHAUL, saca material mientras dura (un EB por día).
const materialIssueAllowedWorkflows = computed(() =>
  isProjectMode.value
    ? ["PLANNED", "IN_PROGRESS", "REVIEW"]
    : ["PLANNED", "REVIEW"],
);
const isEditingLockedFields = computed(() => !!editingId.value);
const workflowOptionsForCurrent = computed(() => {
  const current = workflowOptions.filter(item => item.value === persistedWorkflow.value || (!editingId.value && item.value === "PLANNED"));
  if (!editingId.value || !canCloseOrVoidCurrent.value) return current;
  const choices = ["ANNULLED"];
  if (persistedWorkflow.value === "IN_PROGRESS") choices.push("REVIEW");
  if (canFinalizeCurrent.value) choices.push("CLOSED");
  return [...current, ...workflowOptions.filter(item => choices.includes(item.value) && !current.some(row => row.value === item.value))];
});
const currentWorkflowLabel = computed(() => `Estado: ${workflowLabel(headerForm.status_workflow)}`);
const detailNoticeText = computed(() => unsupportedDetailMessages.value.join(" "));
const currentRoleName = computed(() => String(auth.user?.role?.nombre || "").trim().toUpperCase());
const isOperatorRole = computed(() => currentRoleName.value === "OPERADOR");
const isSsaUser = computed(() => !!auth.userId && employeeCatalogRows.value.some(
  (employee) => employee.user_id === auth.userId && /(^|[^A-Z])SSA([^A-Z]|$)/i.test(employee.cargo || ""),
));
const operatorMaintenanceKind = computed(() =>
  operatorMaintenanceKindForEquipment(selectedEquipmentRecord.value),
);
const defaultMaintenanceKind = computed(() => {
  if (isProjectMode.value) return PROJECT_MAINTENANCE_KIND;
  if (isSsaUser.value) return "SSA";
  return isOperatorRole.value ? operatorMaintenanceKind.value : "CORRECTIVO";
});
const canViewAnnulledWorkOrders = computed(() => isSuperAdministrator(auth.user));
const maintenanceKindOptionsForCurrentUser = computed(() =>
  isOperatorRole.value
    ? maintenanceKindOptions.filter((item) =>
        item.value === operatorMaintenanceKind.value ||
        (isSsaUser.value && item.value === "SSA") ||
        (!!editingId.value && item.value === headerForm.maintenance_kind),
      )
    : maintenanceKindOptions,
);
const blockingWorkOrderOptions = computed(() =>
  workOrderCatalogRows.value
    .filter((item: any) => {
      if (String(item?.id || "") === String(editingId.value || "")) return false;
      return EDITABLE_WORKFLOWS.includes(normalizeWorkflowStatus(item?.status_workflow));
    })
    .map((item: any) => ({
      value: item.id,
      title: [
        item?.code || item?.codigo || item?.id,
        item?.title || item?.titulo || item?.nombre || null,
        workflowLabel(item?.status_workflow),
      ]
        .filter(Boolean)
        .join(" · "),
    })),
);
const blockingAlertText = computed(() => {
  if (!isBlocked.value) return "";
  const selected = blockingWorkOrderOptions.value.find(
    (item: any) => String(item?.value || "") === String(headerForm.blocked_by_work_order_id || ""),
  );
  const blockerLabel = selected?.title || "la OT anexada seleccionada";
  return `${headerForm.code || "Esta OT"} esta bloqueada hasta culminar ${blockerLabel}${headerForm.blocked_reason ? ` · Motivo: ${headerForm.blocked_reason}` : ""}.`;
});
function readOnlyWorkflowMessage() {
  if (isBlocked.value) {
    return blockingAlertText.value || "La OT esta bloqueada y no permite edicion hasta finalizar la OT anexada.";
  }
  return "La OT esta cerrada y no permite edicion.";
}

const canViewCosts = computed(() => canViewMaterialCosts(auth.user));
const closeRestrictionText = computed(() => {
  if (!editingId.value || canCloseOrVoidCurrent.value) return "";
  if (isOperatorRole.value) {
    if (!["CEBADO", "SSA"].includes(normalizeMaintenanceKindValue(currentWorkOrderRecord.value?.maintenance_kind ?? headerForm.maintenance_kind))) {
      return "El perfil operador solo puede finalizar órdenes de trabajo de tipo Cebado o SSA creadas por él mismo.";
    }
    return "Solo el operador que creó esta orden de trabajo de tipo Cebado o SSA puede finalizarla.";
  }
  const owner =
    String(
      currentWorkOrderRecord.value?.linked_programacion_owner ||
        currentWorkOrderRecord.value?.created_by ||
        "",
    ).trim() || "el usuario que creó o planificó la orden";
  return `Solo ${owner} puede cerrar o anular esta orden de trabajo.`;
});

const standardHeaders = [
  { title: "Código", key: "code", fixed: true, width: 150 },
  { title: "Tipo mantenimiento", key: "maintenance_kind_label" },
  { title: "Título", key: "title" },
  { title: "Equipo", key: "equipment_label" },
  { title: "Bodega", key: "bodega_label" },
  { title: "Compartimiento", key: "equipment_component_label" },
  { title: "Estado", key: "status_workflow" },
  { title: "Clase", key: "emergency_label" },
  { title: "Horometro actual", key: "horometro_actual" },
  { title: "Fecha programada", key: "scheduled_program_date_label" },
  { title: "Fecha", key: "operational_date_label" },
  { title: "Acciones", key: "actions", sortable: false },
];

// En Proyecto no hay equipo ni horometro: mandan el sitio y la plantilla.
const projectHeaders = [
  { title: "Código", key: "code", fixed: true, width: 150 },
  { title: "Proyecto", key: "title" },
  { title: "Plantilla", key: "procedimiento_nombre" },
  { title: "Sucursal", key: "proyecto_sucursal_label" },
  { title: "Bodegas", key: "proyecto_bodegas_label" },
  { title: "Personal", key: "proyecto_personal_count" },
  { title: "Clase", key: "project_order_label" },
  { title: "Estado", key: "status_workflow" },
  { title: "Días de apertura", key: "project_open_days_label" },
  { title: "Fecha", key: "operational_date_label" },
  { title: "Acciones", key: "actions", sortable: false },
];

const headers = computed(() =>
  isProjectMode.value ? projectHeaders : standardHeaders,
);

const taskHeaders = [
  { title: "Plan", key: "plan_id" },
  { title: "Tarea", key: "tarea_id" },
  { title: "Captura", key: "captura", sortable: false },
  { title: "Responsables", key: "responsables", sortable: false },
  { title: "Obs.", key: "observacion" },
  { title: "Acciones", key: "actions", sortable: false },
];

function formatTaskHours(value: unknown) {
  const hours = Number(value ?? 0);
  if (!Number.isFinite(hours) || hours <= 0) return "0";
  if (Number.isInteger(hours)) return String(hours);
  return hours.toFixed(2).replace(/\.?0+$/, "");
}

function isAdditionalTask(task: any) {
  return Boolean(task?.es_adicional);
}

// Tipado `any[]` a proposito: la tabla del dialogo lee `item.raw ?? item`.
function normalizeTaskResponsibles(values: any): any[] {
  return normalizeResponsibles(values, responsibleCatalog.value);
}

function getTaskResponsibles(task: any) {
  return normalizeTaskResponsibles(task?.responsables);
}

function getTaskResponsiblesSummary(task: any) {
  const responsables = getTaskResponsibles(task);
  if (!responsables.length) return "Sin responsables";
  const totalHours = responsables.reduce(
    (acc: number, item: any) => acc + Number(item?.horas || 0),
    0,
  );
  const responsibleLabel =
    responsables.length === 1 ? "1 responsable" : `${responsables.length} responsables`;
  return `${responsibleLabel} · ${formatTaskHours(totalHours)} h`;
}

/**
 * Filas de tarea para el informe: una por responsable.
 *
 * El informe debe decir quien hizo cada trabajo y si dejo alguna novedad, y eso
 * no cabe en una sola fila por tarea. Solo se incluyen responsables con horas
 * positivas en esa tarea; si ninguno registró horas, se conserva una sola fila
 * sin responsable.
 */
function buildTaskReportRows(task: any) {
  const base = {
    plan: getPlanLabelForTask(task),
    tarea: getTaskLabelForTask(task),
    tipo_captura: getFriendlyTaskCaptureType(task),
    valor_registrado: getTaskReportValue(task),
    observacion: task?.observacion ?? "",
    requisitos: getTaskRequirementChips(task).join(" | "),
  };
  const responsables = getTaskResponsibles(task).filter(
    (responsable: any) => Number(responsable?.horas) > 0,
  );
  if (!responsables.length) {
    return [{ ...base, responsable: "Sin responsables", horas: 0 }];
  }
  return responsables.map((responsable: any) => ({
    ...base,
    responsable: String(responsable?.display_name || "Usuario asignado"),
    horas: Number(responsable?.horas || 0),
  }));
}

function getTaskDefaultResponsibles() {
  return defaultTaskResponsibles(selectedProcedure.value, responsibleCatalog.value);
}

const taskResponsiblesTarget = computed(
  () =>
    taskRows.value.find(
      (row: any) =>
        String(row?.id || row?.tarea_id || "") === taskResponsiblesTargetId.value,
    ) ?? null,
);

const activeTaskResponsibles = computed(() =>
  taskResponsiblesTarget.value ? getTaskResponsibles(taskResponsiblesTarget.value) : [],
);

const responsibleOptions = computed(() =>
  buildResponsibleOptions(employeeCatalogRows.value, activeTaskResponsibles.value),
);

function parseValorJson(valorJson: unknown) {
  if (!valorJson) return {};
  if (typeof valorJson === "object") return valorJson as Record<string, any>;
  if (typeof valorJson === "string") {
    try {
      const parsed = JSON.parse(valorJson);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

function workOrderAuditPayload(item: any) {
  const row = item?._raw ?? item;
  return parseValorJson(row?.valor_json);
}

const ANNULMENT_PERMISSION_MESSAGE =
  "Solo el usuario que creó esta orden de trabajo puede anularla.";

function isClosedWorkflowRecord(item: any) {
  const row = item?._raw ?? item;
  return normalizeWorkflowStatus(row?.status_workflow) === "CLOSED";
}

function isAnnulledWorkOrder(item: any) {
  const row = item?._raw ?? item;
  const payload = workOrderAuditPayload(row);
  return [row?.approval_action, payload?.approval_action, row?.status]
    .some((value) => String(value || "").trim().toUpperCase() === "ANULADA");
}

function workOrderAnnulledBy(item: any) {
  const row = item?._raw ?? item;
  const payload = workOrderAuditPayload(row);
  return resolveUserDisplayLabel(
    row?.approved_by_label, row?.approved_by_user_id, row?.approved_by,
    row?.approved_by_username, payload?.approved_by_name,
    payload?.approved_by_username, row?.updated_by_label, row?.updated_by,
  ) || "Sin registro";
}

function workOrderAnnulledAt(item: any) {
  const row = item?._raw ?? item;
  const payload = workOrderAuditPayload(row);
  const raw = row?.approved_at || payload?.approved_at || row?.closed_at || row?.updated_at;
  return raw ? formatDateTime(raw, "-") : "-";
}

function asAny<T = any>(value: unknown): T {
  return value as T;
}

function parseNullableNumber(value: unknown) {
  if (value === null || value === undefined || String(value).trim() === "") {
    return null;
  }
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function parseBooleanFlag(value: unknown) {
  if (typeof value === "boolean") return value;
  const normalized = String(value ?? "").trim().toLowerCase();
  if (!normalized) return false;
  return ["true", "1", "si", "sí", "yes", "y", "on"].includes(normalized);
}

function toEditableNumber(value: unknown) {
  const numeric = parseNullableNumber(value);
  if (numeric == null) return "";
  return String(Number(numeric.toFixed(2)));
}

// Normaliza a "YYYY-MM-DD", el formato que espera <input type="date">.
function toEditableDateOnly(value: unknown) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  const isoMatch = /^(\d{4}-\d{2}-\d{2})/.exec(raw);
  if (isoMatch) return isoMatch[1];
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toISOString().slice(0, 10);
}

function toApiDateTime(value: unknown) {
  const parsed = parseAppDate(value);
  return parsed ? parsed.toISOString() : null;
}

function validateEmergencyWorkOrderHours(): string | null {
  if (!headerForm.is_emergency) return null;
  const start = parseAppDate(headerForm.hora_inicio);
  const end = parseAppDate(headerForm.hora_fin);
  if (String(headerForm.hora_fin || "").trim() && !start) {
    return "Debes registrar la hora de inicio antes de la hora de fin.";
  }
  if (start && end && end.getTime() < start.getTime()) {
    return "La hora de fin no puede ser anterior a la hora de inicio.";
  }
  return null;
}

function formatDecimalValue(value: unknown) {
  const numeric = parseNullableNumber(value);
  if (numeric == null) return "";
  return formatNumberForDisplay(numeric);
}

function formatHoursDurationLabel(value: unknown) {
  const numeric = parseNullableNumber(value);
  if (numeric == null || numeric < 0) return "Sin horas configuradas";
  const totalMinutes = Math.round(numeric * 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (!minutes) return `${hours} h`;
  return `${hours} h ${minutes} min`;
}

const attachmentHeaders = [
  { title: "ID", key: "id" },
  { title: "Tipo", key: "tipo" },
  { title: "Origen", key: "origen", sortable: false },
  { title: "Nombre", key: "nombre" },
  { title: "Evidencia", key: "evidencia", sortable: false },
  { title: "Acciones", key: "actions", sortable: false },
];

const issueHeaders = computed(() => {
  const base = [
    { title: "Salida", key: "entrega_code" },
    { title: "Fecha", key: "fecha_label" },
    { title: "Bodega", key: "bodega_label" },
    { title: "Material", key: "producto_label" },
    { title: "Condicion", key: "condicion_material" },
    { title: "Cantidad", key: "cantidad" },
  ];
  if (canViewCosts.value) {
    base.push(
      { title: "Costo unitario", key: "costo_unitario" } as any,
      { title: "Subtotal", key: "subtotal" } as any,
    );
  }
  base.push({ title: "Observación", key: "observacion" } as any);
  return base;
});

const materialReservationHeaders = computed(() => {
  const base = [
    { title: "Bodega", key: "bodega_label" },
    { title: "Material", key: "producto_label" },
    { title: "Reservado", key: "cantidad_reservada" },
    { title: "Emitido", key: "cantidad_emitida" },
    { title: "Pendiente", key: "cantidad_pendiente" },
    { title: "Observación", key: "observacion" },
  ];
  if (showMaterialsTab.value && !isReadOnlyWorkflow.value) {
    base.push({ title: "Acciones", key: "actions", sortable: false } as any);
  }
  return base;
});

const procedureMaterialSuggestionHeaders = [
  { title: "Material", key: "material_label" },
  { title: "Disponible", key: "stock_disponible_label" },
  { title: "Ya reservado OT", key: "cantidad_reservada_ot" },
  { title: "Estado", key: "estado_label" },
  { title: "Acciones", key: "actions", sortable: false },
];

const scrapHeaders = computed(() => {
  const base = [
    { title: "Transferencia", key: "transferencia_codigo" },
    { title: "Fecha", key: "fecha_label" },
    { title: "Origen", key: "bodega_origen_label" },
    { title: "Destino chatarra", key: "bodega_chatarra_label" },
    { title: "Material", key: "producto_label" },
    { title: "Cantidad", key: "cantidad" },
  ];
  if (canViewCosts.value) {
    base.push(
      { title: "Costo unitario", key: "costo_unitario" } as any,
      { title: "Subtotal", key: "subtotal" } as any,
    );
  }
  base.push({ title: "Observación", key: "observacion" } as any);
  return base;
});

const currentWorkOrderAudit = computed(() => currentWorkOrderRecord.value?._raw ?? currentWorkOrderRecord.value ?? {});
const projectOpenDays = computed(() => workOrderOpenDays(currentWorkOrderAudit.value, localHistory.value));
const workOrderPreviewSummary = computed(() => [
  { label: "Estado", value: workflowLabel(headerForm.status_workflow) },
  ...(isProjectMode.value
    ? [{ label: "Días de apertura", value: formatWorkOrderOpenDays(projectOpenDays.value) }, { label: "Personal", value: projectPersonnelRows.value.length }]
    : []),
  { label: "Tareas", value: taskRows.value.length },
  { label: "Adjuntos", value: attachmentRows.value.length },
  { label: "Consumos", value: consumoRows.value.length },
  { label: "Salidas", value: issueRows.value.length },
  { label: "Desechos", value: scrapRows.value.length },
]);
/** Sitios y personal del proyecto, en texto, para la previsualización. */
const projectPreviewSitesLabel = computed(() =>
  [
    sucursalLabelById.value.get(String(headerForm.proyecto_sucursal_id || "")) || "",
    ...headerForm.proyecto_bodega_ids.map((id: string) =>
      getProjectOptionLabel(warehouseOptions.value, id),
    ),
  ]
    .filter(Boolean)
    .join(", "),
);

const workOrderPreviewMainInfo = computed(() => {
  // La previsualización muestra la misma cabecera que el formulario: en un
  // proyecto no hay equipo ni cierre de mantenimiento que enseñar, y dejar esas
  // filas vacías haría leer el informe como incompleto.
  if (isProjectMode.value) {
    return [
      { label: "Código", value: headerForm.code },
      { label: "Proyecto", value: headerForm.title },
      { label: "Días de apertura", value: formatWorkOrderOpenDays(projectOpenDays.value) },
      // Las OT guardadas antes de asociar un proyecto no lo tienen: no se
      // enseña una fila vacia.
      ...(selectedProjectEquipmentLabel.value
        ? [
            {
              label: "Proyecto registrado",
              value: selectedProjectEquipmentLabel.value,
            },
          ]
        : []),
      { label: "Empresa", value: headerForm.proyecto_empresa },
      { label: "Descripción", value: headerForm.description },
      { label: "Lugar de ejecución", value: projectPreviewSitesLabel.value },
      { label: "Plantilla", value: selectedProcedureLabel.value },
      { label: "Objetivo general", value: headerForm.proyecto_objetivo_general },
      {
        label: "Objetivos específicos",
        value: headerForm.proyecto_objetivos_especificos.join(" · "),
      },
      { label: "Metodología aplicable", value: headerForm.proyecto_metodologia },
      { label: "Alcance", value: headerForm.proyecto_alcance.join(" · ") },
      {
        label: "Personal contratado",
        value: projectPersonnelRows.value.length
          ? `${projectPersonnelRows.value.length} persona(s)`
          : "",
      },
    ];
  }
  return [
    { label: "Código", value: headerForm.code },
    { label: "Descripción", value: headerForm.description },
    { label: "Equipo", value: selectedEquipmentLabel.value },
    { label: "Compartimiento", value: selectedEquipmentComponentLabel.value },
    { label: "Tipo de mantenimiento", value: headerForm.maintenance_kind },
    {
      label: "Fecha programación",
      value: isCebadoWorkOrder.value ? headerForm.fecha_programacion : "",
    },
    { label: "Clase de orden", value: resolvedEmergencyOrderLabel.value },
    { label: "Motivo emergencia", value: headerForm.is_emergency ? headerForm.emergency_reason : "" },
    { label: "Procedimiento", value: selectedProcedureLabel.value },
    { label: "Plan operativo", value: resolvedOperationalPlanLabel.value },
    { label: "Alerta", value: selectedAlertLabel.value },
    { label: "Causa", value: headerForm.causa },
    { label: "Acción", value: headerForm.accion },
    { label: "Prevención", value: headerForm.prevencion },
  ];
});
const workOrderPreviewTraceability = computed(() => [
  { label: "Creado por", value: resolveUserDisplayLabel(currentWorkOrderAudit.value?.created_by_label, currentWorkOrderAudit.value?.created_by) },
  { label: "Fecha creación", value: currentWorkOrderAudit.value?.created_at || "" },
  { label: "Realizado por", value: resolveUserDisplayLabel(currentWorkOrderAudit.value?.processed_by_label, currentWorkOrderAudit.value?.updated_by) },
  { label: "Fecha realización", value: currentWorkOrderAudit.value?.processed_at || currentWorkOrderAudit.value?.updated_at || "" },
  { label: "Aprobado por", value: resolveUserDisplayLabel(currentWorkOrderAudit.value?.approved_by_label, currentWorkOrderAudit.value?.approved_by_user_id, currentWorkOrderAudit.value?.approved_by) },
  { label: "Fecha aprobación", value: currentWorkOrderAudit.value?.approved_at || "" },
  { label: "Acción final", value: currentWorkOrderAudit.value?.approval_action || "" },
  { label: "OT bloqueante", value: selectedBlockingOrderLabel.value },
  { label: "Motivo bloqueo", value: headerForm.blocked_reason || "" },
]);
const reportPreviewTaskHeaders = [
  { title: "Plan", key: "plan" },
  { title: "Tarea", key: "tarea" },
  { title: "Tipo captura", key: "tipo_captura" },
  { title: "Valor registrado", key: "valor_registrado" },
  { title: "Responsables", key: "responsables" },
  { title: "Observación", key: "observacion" },
  { title: "Requisitos", key: "requisitos" },
];
const reportPreviewAttachmentHeaders = [
  { title: "Tipo archivo", key: "tipo_archivo" },
  { title: "Origen", key: "origen" },
  { title: "Nombre", key: "nombre" },
  { title: "Visualizacion", key: "visualizacion" },
];
const reportPreviewIssueHeaders = computed(() => {
  const base = [
    { title: "Salida", key: "entrega_code" },
    { title: "Fecha", key: "fecha_label" },
    { title: "Bodega", key: "bodega_label" },
    { title: "Material", key: "producto_label" },
    { title: "Condicion", key: "condicion_material" },
    { title: "Cantidad", key: "cantidad" },
  ];
  if (canViewCosts.value) {
    base.push({ title: "Costo", key: "costo_unitario" } as any);
    base.push({ title: "Subtotal", key: "subtotal" } as any);
  }
  return base;
});
const reportPreviewScrapHeaders = computed(() => {
  const base = [
    { title: "Transferencia", key: "transferencia_codigo" },
    { title: "Fecha", key: "fecha_label" },
    { title: "Origen", key: "bodega_origen_label" },
    { title: "Destino chatarra", key: "bodega_chatarra_label" },
    { title: "Material", key: "producto_label" },
    { title: "Cantidad", key: "cantidad" },
  ];
  if (canViewCosts.value) {
    base.push({ title: "Costo", key: "costo_unitario" } as any);
    base.push({ title: "Subtotal", key: "subtotal" } as any);
  }
  return base;
});
const reportPreviewHistoryHeaders = [
  { title: "Desde", key: "from" },
  { title: "Hacia", key: "to" },
  { title: "Usuario", key: "user" },
  { title: "Fecha", key: "date" },
  { title: "Nota", key: "note" },
];
const reportPreviewTasks = computed(() =>
  taskRows.value.map((item: any) => ({
    plan: getPlanLabelForTask(item),
    tarea: getTaskLabelForTask(item),
    tipo_captura: getFriendlyTaskCaptureType(item),
    valor_registrado: getTaskReportValue(item),
    responsables: getTaskResponsiblesSummary(item),
    captura: [
      item?.valor_boolean != null ? (item.valor_boolean ? "Sí" : "No") : "",
      item?.valor_numeric ?? "",
      item?.valor_text ?? "",
    ].filter(Boolean).join(" · "),
    observacion: item?.observacion || "",
    requisitos: getTaskRequirementChips(item).join(" · "),
  })),
);
const reportPreviewAttachments = computed(() =>
  attachmentRows.value.map((item: any) => ({
    tipo: item?.tipo || "",
    tipo_archivo: getFriendlyAttachmentType(item),
    origen: getAttachmentOriginLabel(item),
    nombre: item?.nombre || "",
    // La columna imprimia la URL completa como texto plano. Ahora viaja aparte
    // y la celda muestra una etiqueta corta que abre la evidencia.
    visualizacion: isAttachmentImage(item) ? "Ver imagen" : "Ver evidencia",
    url_visualizacion: getAttachmentReportUrl(item),
  })),
);
const reportPreviewHistory = computed(() =>
  localHistory.value.map((item: any) => ({
    from: workflowLabel(item?.from_status),
    to: workflowLabel(item?.to_status),
    user: getHistoryUser(item),
    date: item?.changed_at ? formatDateTime(item.changed_at, "") : "",
    note: formatWorkOrderHistoryNote(item?.note, headerForm.maintenance_kind),
  })),
);

function normalizeHistoryStatus(value: unknown) {
  return normalizeWorkflowStatus(value);
}

function getHistoryUser(item: any) {
  // `changed_by` es el id del usuario. El backend ya manda resuelto
  // `changed_by_label`; el catalogo local cubre el historial en memoria.
  return resolveUserDisplayLabel(
    item?.changed_by_label,
    item?.changed_by_username,
    item?.changed_by,
    item?.usuario,
    item?.user,
  );
}

function getHistoryDate(item: any) {
  return item?.changed_at || item?.fecha || item?.date || "";
}

function isCancellationHistory(item: any) {
  const text = `${item?.note || ""} ${item?.to_status || ""}`.toUpperCase();
  return /CANCEL|ANUL|VOID/.test(text);
}

function resolveWorkOrderTraceability(header: any, historyRows: any[] = []) {
  const lifecycle = resolveWorkOrderLifecycle(header || {}, historyRows);
  const sortedHistory = [...(historyRows || [])].sort((a: any, b: any) => {
    const aTime = new Date(getHistoryDate(a) || 0).getTime();
    const bTime = new Date(getHistoryDate(b) || 0).getTime();
    return aTime - bTime;
  });
  const plannedHistory =
    sortedHistory.find((item: any) => normalizeHistoryStatus(item?.to_status) === "PLANNED") ||
    sortedHistory[0] ||
    null;
  const processedHistory =
    sortedHistory.find((item: any) => normalizeHistoryStatus(item?.to_status) === "IN_PROGRESS") ||
    sortedHistory.find((item: any) => isCancellationHistory(item)) ||
    null;
  const approvedHistory =
    [...sortedHistory]
      .reverse()
      .find((item: any) => normalizeHistoryStatus(item?.to_status) === "CLOSED" || isCancellationHistory(item)) ||
    null;

  return {
    planificada_por: lifecycle.planned.by, fecha_planificacion: lifecycle.planned.at,
    ejecucion_iniciada_por: lifecycle.started.by, fecha_inicio_ejecucion: lifecycle.started.at,
    finalizada_por: lifecycle.finished.by, fecha_finalizacion: lifecycle.finished.at,
    anulada_por: lifecycle.annulled.by, fecha_anulacion: lifecycle.annulled.at,
    creado_por:
      resolveUserDisplayLabel(
        header?.created_by_label,
        header?.created_by_user_id,
        header?.created_by_name,
        header?.created_by_username,
        header?.created_by,
      ) ||
      getHistoryUser(plannedHistory) ||
      "",
    fecha_creacion:
      header?.created_at ||
      getHistoryDate(plannedHistory) ||
      "",
    realizado_por:
      resolveUserDisplayLabel(
        header?.processed_by_label,
        header?.processed_by_user_id,
        header?.processed_by_name,
        header?.processed_by_username,
      ) ||
      getHistoryUser(processedHistory) ||
      resolveUserDisplayLabel(header?.updated_by_label, header?.updated_by) ||
      "",
    fecha_realizacion:
      header?.processed_at ||
      getHistoryDate(processedHistory) ||
      header?.started_at ||
      "",
    aprobado_por:
      resolveUserDisplayLabel(
        header?.approved_by_label,
        header?.approved_by_user_id,
        header?.approved_by,
        header?.approved_by_name,
        header?.approved_by_username,
      ) ||
      getHistoryUser(approvedHistory) ||
      "",
    fecha_aprobacion:
      header?.approved_at ||
      getHistoryDate(approvedHistory) ||
      header?.closed_at ||
      "",
    accion_aprobacion:
      header?.approval_action ||
      (approvedHistory
        ? isCancellationHistory(approvedHistory)
          ? "CANCELADA"
          : workflowLabel(approvedHistory?.to_status)
        : ""),
  };
}

const workOrderReportDefinition = computed(() =>
  {
    const traceability = resolveWorkOrderTraceability(
      currentWorkOrderAudit.value,
      localHistory.value,
    );
    return buildWorkOrderReport({
    header: {
      code: headerForm.code,
      title: headerForm.title,
      status_workflow: workflowLabel(headerForm.status_workflow),
      equipment_label: selectedEquipmentLabel.value,
      equipment_component_label: getHeaderComponentReportLabel(),
      maintenance_kind: headerForm.maintenance_kind,
      emergency_label: resolvedEmergencyOrderLabel.value,
      emergency_reason: headerForm.is_emergency ? headerForm.emergency_reason : "",
      procedimiento: selectedProcedureLabel.value,
      plan_operativo: resolvedOperationalPlanLabel.value,
      fecha_programacion: headerForm.fecha_programacion,
      fecha_operativa: getWorkOrderOperationalDate(currentWorkOrderAudit.value),
      horometro_anterior: resolvedHorometroAnterior.value,
      horometro_actual: resolvedHorometroActual.value,
      dias_apertura: isProjectMode.value ? projectOpenDays.value : null,
      horas_a_realizar: resolvedHorasARealizar.value,
      alerta: selectedAlertLabel.value,
      blocked_by: selectedBlockingOrderLabel.value,
      blocked_reason: headerForm.blocked_reason,
      causa: headerForm.causa,
      accion: headerForm.accion,
      prevencion: headerForm.prevencion,
      ...traceability,
    },
    tasks: taskRows.value.flatMap((item: any) => buildTaskReportRows(item)),
    attachments: attachmentRows.value.map((item: any) => buildWorkOrderAttachmentReportRow(item)),
    consumos: consumoRows.value.map((item: any) => ({
      bodega: item?.bodega_label || "",
      material: item?.producto_label || "",
      reservado: item?.cantidad_reservada || 0,
      emitido: item?.cantidad_emitida || 0,
      pendiente: item?.cantidad_pendiente || 0,
      costo_unitario: item?.costo_unitario || 0,
      subtotal: item?.subtotal || 0,
      observacion: item?.observacion || "",
    })),
    issues: issueRows.value.map((item: any) => ({
      salida: item?.entrega_code || "",
      fecha: item?.fecha_label || "",
      bodega: item?.bodega_label || "",
      material: item?.producto_label || "",
      cantidad: item?.cantidad || 0,
      costo_unitario: item?.costo_unitario || 0,
      subtotal: item?.subtotal || 0,
      observacion: item?.observacion || "",
    })),
    scraps: scrapRows.value.map((item: any) => ({
      transferencia: item?.transferencia_codigo || "",
      fecha: item?.fecha_label || "",
      bodega_origen: item?.bodega_origen_label || "",
      bodega_chatarra: item?.bodega_chatarra_label || "",
      material: item?.producto_label || "",
      cantidad: item?.cantidad || 0,
      costo_unitario: item?.costo_unitario || 0,
      subtotal: item?.subtotal || 0,
      observacion: item?.observacion || "",
    })),
    history: localHistory.value.map((item: any) => ({
      desde: workflowLabel(item?.from_status),
      hacia: workflowLabel(item?.to_status),
      usuario: getHistoryUser(item),
      nota: formatWorkOrderHistoryNote(item?.note, headerForm.maintenance_kind),
      fecha: item?.changed_at || "",
    })),
  });
  }
);

async function openWorkOrderExcelPreview(report: ReportDefinition) {
  await workOrderExcelPreview.open({
    title: report.title,
    subtitle: report.subtitle,
    fileName: report.fileName,
    build: () => buildReportExcelBlob(report),
  });
}

/**
 * Datos del informe de proyecto, con el formato del documento en papel.
 *
 * Los materiales salen de lo que realmente se entrego a la OT (salidas de
 * bodega): en un proyecto son variables, no vienen de la plantilla.
 */
const projectReportData = computed<ProjectWorkOrderReportData>(() => {
  const audit = currentWorkOrderAudit.value ?? {};
  return {
    code: headerForm.code || "",
    projectName: headerForm.title || selectedProcedureLabel.value || "",
    empresa: headerForm.proyecto_empresa || "",
    fecha:
      getWorkOrderOperationalDateLabel(currentWorkOrderRecord.value) ||
      formatDateOnly(audit?.created_at, "") ||
      "",
    statusLabel: isAnnulledWorkOrder(audit)
      ? "Anulada"
      : workflowLabel(headerForm.status_workflow),
    openDays: projectOpenDays.value,
    plantilla: selectedProcedureLabel.value || "",
    objetivoGeneral: headerForm.proyecto_objetivo_general || "",
    objetivosEspecificos: [...headerForm.proyecto_objetivos_especificos],
    metodologia: headerForm.proyecto_metodologia || "",
    alcance: [...headerForm.proyecto_alcance],
    sucursal: sucursalLabelById.value.get(String(headerForm.proyecto_sucursal_id || "")) || "",
    bodegas: headerForm.proyecto_bodega_ids
      .map((id: string) => getProjectOptionLabel(warehouseOptions.value, id, audit?.proyecto_bodegas))
      .filter(Boolean),
    personal: projectPersonnelRows.value
      .filter((row) => String(row.rol || "").trim())
      .map((row) => ({
        rol: row.rol,
        nombre: row.nombre,
        diasLaborados: Number(row.dias_laborados) || 0,
        ubicacion: getProjectOptionLabel(locationOptions.value, row.location_id, audit?.proyecto_ubicaciones),
        valorDia: Number(row.valor_dia) || 0,
        fecha: row.fecha ? formatDateOnly(row.fecha, "-") : "",
        observacion: row.observacion,
      })),
    materiales: projectMaterialsFromIssueRows(issueRows.value),
    mostrarCostos: canViewCosts.value,
    createdBy: resolveWorkOrderTraceability(audit, localHistory.value).creado_por,
    processedBy: resolveWorkOrderTraceability(audit, localHistory.value).realizado_por,
    updatedBy: resolveUserDisplayLabel(audit?.updated_by_label, audit?.updated_by),
  };
});

/** Etiqueta de un id dentro de una lista de opciones `{ value, title }`. */
function getProjectOptionLabel(options: any[], id: unknown, storedRows: any[] = []) {
  const key = String(id || "").trim();
  if (!key) return "";
  const match = options.find((item: any) => String(item?.value || "") === key);
  const stored = (storedRows || []).find((item: any) => String(item?.id || "") === key);
  return reportDisplayLabel(match?.title, stored?.label, stored?.nombre, "Sin registro");
}

/**
 * Materiales del informe de proyecto, a partir de las filas de salidas de
 * bodega. En este formato la columna "Marca" lleva la condicion del material
 * (nuevo, usado, critico).
 */
function projectMaterialsFromIssueRows(rows: any[]) {
  return rows.map((row: any) => ({
    descripcion: reportDisplayLabel(row?.producto_label, "Material sin registro"),
    cantidad: Number(row?.cantidad) || 0,
    unidad: "",
    marca: String(row?.condicion_material || ""),
  }));
}

/**
 * Datos del informe de proyecto de una OT que no esta abierta en el dialogo
 * (menu de la fila y reporte consolidado), armados con lo que devuelve la API.
 *
 * Dice lo mismo que `projectReportData`, que sale del formulario: cualquier
 * campo que se agregue a uno tiene que agregarse al otro. Las etiquetas de
 * ubicaciones, bodegas y personal ya vienen resueltas por el backend.
 */
/**
 * Una OT de Proyecto se exporta con el formato de proyecto, en PDF y en Excel,
 * sea una sola (dialogo, fila) o varias (consolidado: un bloque por OT).
 */
async function openProjectWorkOrdersPreview(
  orders: ProjectWorkOrderReportData[],
  format: "excel" | "pdf",
  options: { title?: string; subtitle?: string; fileName?: string } = {},
) {
  const single = orders.length === 1 ? orders[0] : null;
  const subtitle = options.subtitle ?? single?.projectName ?? "";
  if (format === "excel") {
    await workOrderExcelPreview.open({
      title: options.title ?? "Previsualización del Excel del proyecto",
      subtitle,
      fileName:
        options.fileName ??
        (single ? projectWorkOrderExcelFileName(single) : "ot_proyecto.xlsx"),
      build: () => buildProjectWorkOrdersExcelBlob(orders),
    });
    return;
  }
  await workOrderPdfPreview.open({
    title: options.title ?? "Previsualización del proyecto",
    subtitle,
    fileName:
      options.fileName ??
      (single ? projectWorkOrderReportFileName(single) : "ot_proyecto.pdf"),
    build: () => buildProjectWorkOrdersPdfBlob(orders),
  });
}

async function openWorkOrderPdfPreview(report: ReportDefinition) {
  await workOrderPdfPreview.open({
    title: report.title,
    subtitle: report.subtitle,
    fileName: report.fileName,
    build: () => buildReportPdfBlob(report),
  });
}

async function exportWorkOrder(format: "excel" | "pdf") {
  if (!canAccessWorkOrderReports.value) {
    ui.error("No tienes permisos para generar reportes de órdenes de trabajo.");
    return;
  }
  const key = exportKey(format);
  exportState[key] = true;
  error.value = null;
  try {
    if (isProjectMode.value && !editingId.value) {
      await openProjectWorkOrdersPreview([projectReportData.value], format);
    } else {
      const report = editingId.value
        ? await fetchCanonicalWorkOrderReport(String(editingId.value), canViewCosts.value)
        : workOrderReportDefinition.value;
      if (format === "excel") await openWorkOrderExcelPreview(report);
      else await openWorkOrderPdfPreview(report);
    }
  } catch (e: any) {
    error.value = e?.message || "No se pudo generar el reporte de la orden de trabajo.";
  } finally {
    exportState[key] = false;
  }
}

function asArray(data: any): any[] {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.items)) return data.items;
  if (Array.isArray(data?.data)) return data.data;
  if (Array.isArray(data?.results)) return data.results;
  if (Array.isArray(data?.records)) return data.records;
  return [];
}

async function listAll(endpoint: string) {
  const normalizedEndpoint = String(endpoint || "").trim();
  const cacheTtlMs =
    normalizedEndpoint.includes("/work-orders") || normalizedEndpoint.includes("/alertas")
      ? 0
      : DEFAULT_CATALOG_CACHE_TTL_MS;
  const params =
    normalizedEndpoint === "/kpi_security/users"
      ? { includeDeleted: false }
      : {};
  const rows = await listAllPages(normalizedEndpoint, params, { cacheTtlMs });
  if (normalizedEndpoint === "/kpi_security/users") {
    return rows.filter(
      (item: any) =>
        !item?.isDeleted &&
        String(item?.status || "ACTIVE").trim().toUpperCase() === "ACTIVE",
    );
  }
  return rows;
}

function normalize(item: any) {
  if (item && Object.prototype.hasOwnProperty.call(item, "es_aceite")) {
    return { value: item.id, title: buildProductDisplayTitle(item) };
  }
  const label =
    item?.nameSurname ??
    item?.nameUser ??
    item?.nombre ??
    item?.title ??
    item?.tipo_alerta ??
    item?.codigo ??
    item?.id;
  return { value: item.id, title: `${item?.codigo ? `${item.codigo} - ` : ""}${label}` };
}

function normalizeEquipmentComponent(item: any) {
  const officialName = String(item?.nombre_oficial || item?.nombre || "").trim();
  const shortName = String(item?.nombre || "").trim();
  const category = String(item?.categoria || "").trim();
  return {
    value: item.id,
    title: [item?.codigo || null, officialName || shortName || item?.id, category || null]
      .filter(Boolean)
      .join(" - "),
  };
}

/**
 * Nombre de un usuario del catalogo.
 *
 * Devuelve vacio cuando no hay usuario, a proposito: antes caia en el id o en
 * la palabra "Usuario", y eso convertia un catalogo sin cargar -exportar el PDF
 * desde el listado, sin abrir la OT- en una tabla de responsables donde todos se
 * llamaban igual. Vacio deja que el llamador siga con su propio respaldo.
 */
function buildUserDisplayName(user: any) {
  return String(user?.nameSurname || user?.nameUser || "").trim();
}

const userCatalogMap = computed(
  () =>
    new Map(
      userCatalogRows.value.map((item: any) => [String(item?.id || ""), item]),
    ),
);

const userCatalogByUsername = computed(() => {
  const out = new Map<string, any>();
  for (const item of userCatalogRows.value) {
    const key = String(item?.nameUser || "").trim().toLowerCase();
    if (!key || out.has(key)) continue;
    out.set(key, item);
  }
  return out;
});

/**
 * Nombre legible de un usuario a partir de lo que llegue: id, usuario o el
 * nombre ya resuelto, en ese orden de preferencia.
 *
 * Un id no se imprime nunca. Si el unico dato es un uuid que no esta en el
 * catalogo, se devuelve vacio: "sin dato" se entiende, un uuid no.
 */
function resolveUserDisplayLabel(...values: unknown[]) {
  for (const value of values) {
    const raw = String(value ?? "").trim();
    if (!raw) continue;
    const byId = userCatalogMap.value.get(raw);
    if (byId && buildUserDisplayName(byId)) return buildUserDisplayName(byId);
    const byUsername = userCatalogByUsername.value.get(raw.toLowerCase());
    if (byUsername && buildUserDisplayName(byUsername)) return buildUserDisplayName(byUsername);
    const label = reportDisplayLabel(raw);
    if (label) return label;
  }
  return "";
}

const responsibleCatalog = computed(() =>
  buildResponsibleCatalog(employeeCatalogRows.value, userCatalogRows.value),
);

const productNameMap = computed(() => {
  const out: Record<string, string> = {};
  for (const item of productCatalogRows.value) {
    const key = String(item?.id || "");
    if (!key) continue;
    out[key] = normalize(item).title;
  }
  for (const item of consumoProductOptions.value) {
    const key = String(item?.value || "");
    if (!key || out[key]) continue;
    out[key] = String(item?.label || item?.title || key);
  }
  for (const row of localConsumos.value) {
    const key = String(row?.producto_id || "");
    if (!key || out[key]) continue;
    out[key] = String(row?.producto_label || row?.producto_nombre || key);
  }
  for (const issue of localIssues.value) {
    const details = Array.isArray(issue?.items) ? issue.items : [];
    for (const row of details) {
      const key = String(row?.producto_id || "");
      if (!key || out[key]) continue;
      out[key] = String(row?.producto_label || row?.producto_nombre || key);
    }
  }
  for (const scrap of localScraps.value) {
    const details = Array.isArray(scrap?.items) ? scrap.items : [];
    for (const row of details) {
      const key = String(row?.producto_id || "");
      if (!key || out[key]) continue;
      out[key] = String(row?.producto_label || row?.producto_nombre || key);
    }
  }
  return out;
});

const productCatalogMap = computed(
  () =>
    new Map(
      productCatalogRows.value.map((item: any) => [String(item?.id || ""), item]),
    ),
);

function resolveProductLabel(productId: unknown, fallbackLabel?: unknown) {
  const key = String(productId || "").trim();
  const product = key ? productCatalogMap.value.get(key) : null;
  if (product) {
    const label = reportDisplayLabel(fallbackLabel);
    return label
      ? appendOilIndicator(label, product?.es_aceite)
      : buildProductDisplayTitle(product, { includeCode: false });
  }
  return reportDisplayLabel(fallbackLabel, "Material sin registro");
}

function resolveWarehouseLabel(id: unknown, ...labels: unknown[]) {
  return reportDisplayLabel(
    ...labels, warehouseNameMap.value[String(id || "")], "Bodega sin registro",
  );
}

const warehouseNameMap = computed(() => warehouseCatalogRows.value.reduce((acc: Record<string, string>, item: any) => {
  const key = String(item?.id || "");
  if (!key) return acc;
  acc[key] = normalize(item).title;
  return acc;
}, {}));

const selectedScrapWarehouseLabel = computed(() => {
  const sourceId = String(scrapForm.bodega_origen_id || "").trim();
  if (!sourceId) return "";
  const explicit = warehouseCatalogRows.value.find(
    (item: any) =>
      item?.es_chatarra && String(item?.bodega_padre_id || "") === sourceId,
  );
  if (explicit) {
    return normalize(explicit).title;
  }
  const source = warehouseCatalogRows.value.find(
    (item: any) => String(item?.id || "") === sourceId,
  );
  if (!source) return "";
  return `${normalize(source).title} - CHATARRA`;
});

function toPositiveNumber(value: unknown) {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizeIssueCondition(value: unknown): "NUEVO" | "USADO" | "CRITICO" {
  const normalized = String(value || "").trim().toUpperCase();
  if (normalized === "USADO") return "USADO";
  if (normalized === "CRITICO") return "CRITICO";
  return "NUEVO";
}

function targetManagesUsedStock(target: any) {
  return Boolean(target?.maneja_stock_usado ?? target?.es_usado);
}

function usesCriticalStockFallback(target: any) {
  return (
    toPositiveNumber(target?.stock_nuevo) <= 0 &&
    toPositiveNumber(target?.stock_usado) <= 0 &&
    toPositiveNumber(target?.stock_critico) > 0
  );
}

function issueConditionAvailable(
  target: any,
  condition: "NUEVO" | "USADO" | "CRITICO",
) {
  if (condition === "CRITICO") return toPositiveNumber(target?.stock_critico);
  if (condition === "USADO") return toPositiveNumber(target?.stock_usado);
  if (target?.stock_nuevo !== undefined && target?.stock_nuevo !== null) {
    return toPositiveNumber(target.stock_nuevo);
  }
  return toPositiveNumber(target?.stock_actual);
}

function normalizeStockProductOption(row: any) {
  const productId = String(row?.producto_id || row?.id || "");
  const baseLabel = String(
    row?.producto_label ||
      row?.producto_nombre ||
      productNameMap.value[productId] ||
      productId,
  ).trim();
  const productLabel = row && Object.prototype.hasOwnProperty.call(row, "es_aceite")
    ? appendOilIndicator(baseLabel, row?.es_aceite)
    : resolveProductLabel(productId, baseLabel);
  const stock = toPositiveNumber(row?.stock_disponible ?? row?.stock_actual);
  const activeReserved = toPositiveNumber(row?.cantidad_reservada_activa);
  const stockNuevo = toPositiveNumber(row?.stock_disponible_nuevo ?? row?.stock_nuevo ?? row?.stock_actual);
  const stockUsado = toPositiveNumber(row?.stock_disponible_usado ?? row?.stock_usado);
  return {
    value: productId,
    title:
      (stock > 0
        ? `${productLabel} - Disponible: ${stock}`
        : `${productLabel} - SIN STOCK en esta bodega`) +
      (activeReserved > 0 ? ` · Reservado OT: ${activeReserved}` : "") +
      (toPositiveNumber(row?.cantidad_pendiente_transferencia) > 0 ? ` · Pendiente recepción: ${toPositiveNumber(row?.cantidad_pendiente_transferencia)}` : ""),
    label: String(productLabel || productId),
    es_aceite: Boolean(row?.es_aceite),
    maneja_stock_usado: Boolean(row?.es_usado),
    stock_actual: toPositiveNumber(row?.stock_actual),
    stock_nuevo: stockNuevo,
    stock_usado: stockUsado,
    stock_critico: toPositiveNumber(row?.stock_disponible_critico ?? row?.stock_critico),
    stock_disponible: stock,
    cantidad_reservada_activa: activeReserved,
  };
}

function ensureConsumoProductOption(item: any) {
  const productId = String(item?.producto_id || item?.id || "").trim();
  if (!productId) return;
  const exists = consumoProductOptions.value.some(
    (option: any) => String(option?.value || "").trim() === productId,
  );
  if (exists) return;

  const productRecord = productCatalogMap.value.get(productId);
  const productLabel = resolveProductLabel(
    productId,
    String(
      item?.material_label ||
        item?.label ||
        buildProductDisplayTitle(productRecord ?? item, { includeCode: false }) ||
        item?.codigo ||
        item?.nombre ||
        productId,
    ).trim(),
  );
  const stockAvailable = toPositiveNumber(item?.stock_disponible ?? item?.stock_actual);
  const activeReserved = toPositiveNumber(item?.cantidad_reservada_activa);
  const stockNuevo = toPositiveNumber(item?.stock_disponible_nuevo ?? item?.stock_nuevo ?? item?.stock_actual);
  const stockUsado = toPositiveNumber(item?.stock_disponible_usado ?? item?.stock_usado);

  consumoProductOptions.value = [
    {
      value: productId,
      title:
        `${productLabel} - Disponible: ${stockAvailable}` +
        (activeReserved > 0 ? ` · Reservado OT: ${activeReserved}` : "") +
        (toPositiveNumber(item?.cantidad_pendiente_transferencia) > 0 ? ` · Pendiente recepción: ${toPositiveNumber(item?.cantidad_pendiente_transferencia)}` : ""),
      label: productLabel,
      es_aceite: Boolean(item?.es_aceite ?? productRecord?.es_aceite),
      maneja_stock_usado: Boolean(item?.es_usado ?? item?.maneja_stock_usado),
      stock_actual: toPositiveNumber(item?.stock_actual),
      stock_nuevo: stockNuevo,
      stock_usado: stockUsado,
      stock_critico: toPositiveNumber(item?.stock_disponible_critico ?? item?.stock_critico),
      stock_disponible: stockAvailable,
      cantidad_reservada_activa: activeReserved,
    },
    ...consumoProductOptions.value,
  ];
}

function resetConsumoDraft(options?: { preserveWarehouse?: boolean; clearOptions?: boolean }) {
  if (!options?.preserveWarehouse) {
    consumoForm.bodega_id = "";
  }
  consumoForm.producto_id = "";
  consumoForm.cantidad = "";
  consumoForm.costo_unitario = "";
  consumoForm.observacion = "";
  consumoProductSearch.value = "";

  if (options?.clearOptions) {
    consumoProductOptions.value = [];
    consumoProductsPage.value = 1;
    consumoProductsTotalPages.value = 1;
    consumoProductsTotal.value = 0;
  }
}

/** La fila del formulario como material listo para reservar, o null si está incompleta. */
function buildConsumoLineFromForm() {
  const warehouseId = String(effectiveConsumoWarehouseId.value || "").trim();
  const productId = String(consumoForm.producto_id || "").trim();
  const quantity = Number(consumoForm.cantidad);
  if (!warehouseId || !productId || !Number.isFinite(quantity) || quantity <= 0) {
    return null;
  }
  const unitCost = Number(consumoForm.costo_unitario);
  return {
    key: `${warehouseId}|${productId}`,
    producto_id: productId,
    bodega_id: warehouseId,
    // `label` y no `title`: el título lleva el stock del momento, que en la
    // lista quedaría viejo.
    producto_label:
      String(getSelectedConsumoProductOption()?.label || "").trim() ||
      resolveProductLabel(productId, productNameMap.value[productId] || productId),
    bodega_label:
      warehouseNameMap.value[warehouseId] || selectedProcedureWarehouseLabel.value || warehouseId,
    cantidad: quantity,
    costo_unitario: Number.isFinite(unitCost) && unitCost > 0 ? unitCost : null,
    observacion: String(consumoForm.observacion || "").trim(),
  };
}

/**
 * La bodega sola no cuenta: se conserva a propósito entre material y material,
 * y no es una fila a medio llenar.
 */
function hasIncompleteConsumoForm() {
  const touched = Boolean(
    String(consumoForm.producto_id || "").trim() ||
      String(consumoForm.cantidad ?? "").trim() ||
      String(consumoForm.observacion || "").trim(),
  );
  return touched && !buildConsumoLineFromForm();
}

/** Mismo material y bodega dos veces es una sola línea con la cantidad sumada. */
function mergeConsumoLine(lines: any[], line: any) {
  const existing = lines.find((row) => row.key === line.key);
  if (!existing) return [...lines, line];
  return lines.map((row) => {
    if (row !== existing) return row;
    const observations = [row.observacion, line.observacion].filter(Boolean);
    return {
      ...row,
      cantidad: Number((Number(row.cantidad) + Number(line.cantidad)).toFixed(6)),
      observacion: [...new Set(observations)].join(" | "),
    };
  });
}

function addConsumoDraftLine() {
  const line = buildConsumoLineFromForm();
  if (!line) {
    ui.error("Para agregar el material a la lista completa bodega, material y una cantidad mayor a 0.");
    return;
  }
  consumoDraftLines.value = mergeConsumoLine(consumoDraftLines.value, line);
  resetConsumoDraft({
    preserveWarehouse: !selectedProcedureWarehouseId.value && Boolean(consumoForm.bodega_id),
  });
}

function removeConsumoDraftLine(key: string) {
  consumoDraftLines.value = consumoDraftLines.value.filter((row) => row.key !== key);
}

/** Lo que se va a reservar: la lista y, si quedó completa, la fila del formulario. */
function collectConsumoLines() {
  const formLine = buildConsumoLineFromForm();
  return formLine
    ? mergeConsumoLine(consumoDraftLines.value, formLine)
    : [...consumoDraftLines.value];
}

function toConsumoPayload(line: any) {
  return {
    producto_id: line.producto_id,
    bodega_id: line.bodega_id,
    cantidad: Number(line.cantidad),
    observacion: line.observacion || null,
  };
}

function clearConsumoDrafts() {
  consumoDraftLines.value = [];
  resetConsumoDraft({
    preserveWarehouse: !selectedProcedureWarehouseId.value && Boolean(consumoForm.bodega_id),
  });
}

function useProcedureSuggestedMaterial(item: any) {
  if (isReadOnlyWorkflow.value) {
    ui.error(readOnlyWorkflowMessage());
    return;
  }

  const warehouseId = effectiveConsumoWarehouseId.value;
  if (!warehouseId) {
    ui.error("La plantilla seleccionada no tiene una bodega asignada para consumos.");
    return;
  }

  if (!selectedProcedureWarehouseId.value) {
    consumoForm.bodega_id = warehouseId;
  }
  ensureConsumoProductOption(item);
  consumoForm.producto_id = String(item?.producto_id || item?.id || "").trim();
}

function getSelectedConsumoProductOption() {
  const selectedProductId = String(consumoForm.producto_id || "").trim();
  if (!selectedProductId) return null;
  return consumoProductOptions.value.find(
    (item: any) => String(item?.value || "").trim() === selectedProductId,
  ) ?? null;
}

function isSelectedConsumoProductDisplaySearch(value: unknown) {
  const selectedOption = getSelectedConsumoProductOption();
  if (!selectedOption) return false;
  const normalizedSearch = String(value || "").trim();
  const selectedTitle = String(selectedOption?.title || "").trim();
  return !normalizedSearch || normalizedSearch === selectedTitle;
}

async function loadConsumoProducts(options?: { reset?: boolean; search?: string }) {
  const warehouseId = effectiveConsumoWarehouseId.value;
  if (!warehouseId) {
    consumoProductOptions.value = [];
    consumoProductsPage.value = 1;
    consumoProductsTotalPages.value = 1;
    consumoProductsTotal.value = 0;
    return;
  }

  const searchValue = String(options?.search ?? consumoProductSearch.value ?? "").trim();
  const reset = Boolean(options?.reset);
  const pageToLoad = reset ? 1 : consumoProductsPage.value;
  const requestId = ++consumoProductsRequestId;

  loadingConsumoProducts.value = true;
  try {
    // Catalogo completo de la bodega, no solo lo que tiene existencia: si el
    // material que hace falta no se puede ni nombrar, la falta no queda
    // registrada y nadie se entera de que hay que comprarlo. Lo que no hay sale
    // marcado como "Sin stock" y el correo de reserva lo informa.
    const { data } = await api.get("/kpi_inventory/stock-bodega/catalogo", {
      params: {
        bodega_id: warehouseId,
        search: searchValue || undefined,
        page: pageToLoad,
        limit: 50,
        es_aceite: requiresOilProductsForCurrentWorkOrder.value ? true : undefined,
      },
    });

    if (requestId !== consumoProductsRequestId) return;

    const rows = asArray(data).map(normalizeStockProductOption).filter((item: any) => item.value);
    const pagination = data?.pagination ?? {};
    // El autocomplete necesita conservar la opcion seleccionada aunque una
    // busqueda o una recarga paginada ya no la incluya. Si se elimina, Vuetify
    // conserva el UUID en el modelo pero pierde el titulo y termina mostrando
    // el identificador tecnico en pantalla.
    const selectedOption = getSelectedConsumoProductOption();
    const nextItems = reset
      ? (selectedOption ? [selectedOption] : [])
      : [...consumoProductOptions.value];
    const seen = new Set(nextItems.map((item: any) => String(item?.value || "")));
    for (const row of rows) {
      const key = String(row?.value || "");
      if (!key || seen.has(key)) continue;
      seen.add(key);
      nextItems.push(row);
    }

    consumoProductOptions.value = nextItems;
    consumoProductsPage.value = Number(pagination?.page || pageToLoad || 1);
    consumoProductsTotalPages.value = Number(pagination?.totalPages || 1);
    consumoProductsTotal.value = Number(pagination?.total || nextItems.length);
  } catch (e: any) {
    if (requestId === consumoProductsRequestId) {
      consumoProductOptions.value = [];
      consumoProductsPage.value = 1;
      consumoProductsTotalPages.value = 1;
      consumoProductsTotal.value = 0;
      ui.error(e?.response?.data?.message || "No se pudieron cargar los materiales de la bodega.");
    }
  } finally {
    if (requestId === consumoProductsRequestId) {
      loadingConsumoProducts.value = false;
    }
  }
}

async function loadMoreConsumoProducts() {
  if (loadingConsumoProducts.value) return;
  if (consumoProductsPage.value >= consumoProductsTotalPages.value) return;
  consumoProductsPage.value += 1;
  await loadConsumoProducts();
}

async function refreshConsumoProducts() {
  if (!effectiveConsumoWarehouseId.value || loadingConsumoProducts.value) return;
  const search = isSelectedConsumoProductDisplaySearch(consumoProductSearch.value)
    ? ""
    : consumoProductSearch.value;
  await loadConsumoProducts({ reset: true, search });
}

async function loadScrapProducts(options?: { reset?: boolean }) {
  const warehouseId = String(scrapForm.bodega_origen_id || "").trim();
  if (!warehouseId) {
    scrapProductOptions.value = [];
    scrapProductsPage.value = 1;
    scrapProductsTotalPages.value = 1;
    scrapProductsTotal.value = 0;
    return;
  }

  const reset = Boolean(options?.reset);
  const pageToLoad = reset ? 1 : scrapProductsPage.value;
  const requestId = ++scrapProductsRequestId;

  loadingScrapProducts.value = true;
  try {
    const { data } = await api.get("/kpi_inventory/stock-bodega", {
      params: {
        bodega_id: warehouseId,
        page: pageToLoad,
        limit: 50,
      },
    });

    if (requestId !== scrapProductsRequestId) return;

    const rows = asArray(data)
      .map(normalizeStockProductOption)
      .filter((item: any) => item.value);
    const pagination = data?.pagination ?? {};
    const nextItems = reset ? [] : [...scrapProductOptions.value];
    const seen = new Set(nextItems.map((item: any) => String(item?.value || "")));
    for (const row of rows) {
      const key = String(row?.value || "");
      if (!key || seen.has(key)) continue;
      seen.add(key);
      nextItems.push(row);
    }

    scrapProductOptions.value = nextItems;
    scrapProductsPage.value = Number(pagination?.page || pageToLoad || 1);
    scrapProductsTotalPages.value = Number(pagination?.totalPages || 1);
    scrapProductsTotal.value = Number(pagination?.total || nextItems.length);
  } catch (e: any) {
    if (requestId === scrapProductsRequestId) {
      scrapProductOptions.value = [];
      scrapProductsPage.value = 1;
      scrapProductsTotalPages.value = 1;
      scrapProductsTotal.value = 0;
      ui.error(e?.response?.data?.message || "No se pudieron cargar los materiales para chatarra.");
    }
  } finally {
    if (requestId === scrapProductsRequestId) {
      loadingScrapProducts.value = false;
    }
  }
}

async function loadMoreScrapProducts() {
  if (loadingScrapProducts.value) return;
  if (scrapProductsPage.value >= scrapProductsTotalPages.value) return;
  scrapProductsPage.value += 1;
  await loadScrapProducts();
}

async function refreshScrapProducts() {
  if (!scrapForm.bodega_origen_id || loadingScrapProducts.value) return;
  await loadScrapProducts({ reset: true });
}

const consumoLines = computed(() => localConsumos.value.map((item: any) => ({
  ...item,
  producto_label: resolveProductLabel(
    item?.producto_id,
    item?.producto_label || item?.producto_nombre || productNameMap.value[String(item?.producto_id || "")] || item?.producto_id || "-",
  ),
  bodega_label: resolveWarehouseLabel(item?.bodega_id, item?.bodega_label, item?.bodega_nombre),
  cantidad: toPositiveNumber(item?.cantidad),
  cantidad_reservada: toPositiveNumber(item?.cantidad_reservada ?? item?.cantidad),
  cantidad_emitida: toPositiveNumber(item?.cantidad_emitida),
  cantidad_pendiente: toPositiveNumber(item?.cantidad_pendiente ?? item?.cantidad),
  maneja_stock_usado: Boolean(item?.maneja_stock_usado ?? item?.es_usado),
  stock_actual: toPositiveNumber(item?.stock_actual),
  stock_nuevo: toPositiveNumber(item?.stock_disponible_nuevo ?? item?.stock_nuevo ?? item?.stock_actual),
  stock_usado: toPositiveNumber(item?.stock_disponible_usado ?? item?.stock_usado),
  stock_critico: toPositiveNumber(item?.stock_disponible_critico ?? item?.stock_critico),
  costo_unitario: toPositiveNumber(item?.costo_unitario),
  subtotal: toPositiveNumber(item?.subtotal ?? (toPositiveNumber(item?.cantidad) * toPositiveNumber(item?.costo_unitario))),
  observacion: item?.observacion || "-",
})));

const consumoRows = computed(() => groupWorkOrderConsumptions(consumoLines.value));

const materialReservationRows = computed(() => {
  const grouped = new Map<string, any>();
  for (const row of consumoLines.value) {
    const productoId = String(row?.producto_id || "").trim();
    const bodegaId = String(row?.bodega_id || "").trim();
    if (!productoId || !bodegaId) continue;
    const key = `${bodegaId}|${productoId}`;
    const current =
      grouped.get(key) ??
      {
        id: key,
        producto_id: productoId,
        bodega_id: bodegaId,
        producto_label: row?.producto_label || "-",
        bodega_label: row?.bodega_label || "-",
        es_aceite: Boolean(row?.es_aceite),
        maneja_stock_usado: Boolean(row?.maneja_stock_usado),
        stock_actual: toPositiveNumber(row?.stock_actual),
        stock_nuevo: toPositiveNumber(row?.stock_disponible_nuevo ?? row?.stock_nuevo ?? row?.stock_actual),
        stock_usado: toPositiveNumber(row?.stock_disponible_usado ?? row?.stock_usado),
        stock_critico: toPositiveNumber(row?.stock_disponible_critico ?? row?.stock_critico),
        cantidad_reservada: 0,
        cantidad_emitida: 0,
        cantidad_pendiente: 0,
        _observaciones: [] as string[],
      };
    current.cantidad_reservada = Math.max(
      current.cantidad_reservada,
      toPositiveNumber(row?.cantidad_reservada ?? row?.cantidad),
    );
    current.cantidad_emitida = Math.max(
      current.cantidad_emitida,
      toPositiveNumber(row?.cantidad_emitida),
    );
    current.cantidad_pendiente = Math.max(
      current.cantidad_pendiente,
      toPositiveNumber(row?.cantidad_pendiente ?? row?.cantidad),
    );
    current.maneja_stock_usado =
      current.maneja_stock_usado || Boolean(row?.maneja_stock_usado);
    current.stock_actual = Math.max(
      toPositiveNumber(current.stock_actual),
      toPositiveNumber(row?.stock_actual),
    );
    current.stock_nuevo = Math.max(
      toPositiveNumber(current.stock_nuevo),
      toPositiveNumber(row?.stock_disponible_nuevo ?? row?.stock_nuevo ?? row?.stock_actual),
    );
    current.stock_usado = Math.max(
      toPositiveNumber(current.stock_usado),
      toPositiveNumber(row?.stock_disponible_usado ?? row?.stock_usado),
    );
    current.stock_critico = Math.max(
      toPositiveNumber(current.stock_critico),
      toPositiveNumber(row?.stock_disponible_critico ?? row?.stock_critico),
    );
    const observation = String(row?.observacion || "").trim();
    if (
      observation &&
      observation !== "-" &&
      !current._observaciones.includes(observation)
    ) {
      current._observaciones.push(observation);
    }
    grouped.set(key, current);
  }

  return [...grouped.values()]
    .filter((item) =>
      requiresOilProductsForCurrentWorkOrder.value ? Boolean(item?.es_aceite) : true,
    )
    .map((item) => ({
      ...item,
      observacion: item._observaciones.join(" | ") || "-",
    }))
    .sort((a, b) =>
      `${a.bodega_label} ${a.producto_label}`.localeCompare(
        `${b.bodega_label} ${b.producto_label}`,
      ),
    );
});

const workOrderMaterialShortfallRows = computed(() =>
  materialReservationRows.value.filter(
    (row: any) =>
      toPositiveNumber(row?.cantidad_reservada) >
      toPositiveNumber(row?.cantidad_emitida) + 0.0001,
  ),
);

/**
 * Lo que se lista en el cuadro del motivo.
 *
 * Manda el detalle del servidor cuando existe: es el que decide si falta
 * material, y la pantalla no siempre tiene las reservas cargadas para llegar a
 * la misma conclusion por su cuenta -- que es justo como este aviso terminaba
 * saliendo sin ningun sitio donde escribir.
 */
const trimmedShortfallReason = computed(() =>
  String(headerForm.close_shortfall_reason || "").trim(),
);

const shortfallDialogRows = computed(() => {
  if (serverShortfallRows.value.length) {
    return serverShortfallRows.value.map((row: any, index: number) => ({
      id: `${row?.producto_id || index}-${row?.bodega_id || index}`,
      bodega_label: row?.bodega_label || "-",
      producto_label: row?.producto_label || "-",
      cantidad_reservada: toPositiveNumber(row?.cantidad_reservada),
      cantidad_emitida: toPositiveNumber(row?.cantidad_emitida),
    }));
  }
  return workOrderMaterialShortfallRows.value;
});

/** Una fila por material entregado, con las etiquetas ya resueltas. */
function buildIssueDisplayRows(issues: any[]) {
  return issues.flatMap((issue: any) => {
    const rawItems = Array.isArray(issue?.items) ? issue.items : [];
    return rawItems.map((detail: any, index: number) => ({
      id: `${issue?.id || issue?.entrega_id || 'issue'}-${detail?.id || index}`,
      entrega_code: issue?.code || issue?.codigo || "Sin código",
      fecha_label: issue?.fecha ? formatDateTime(issue.fecha, "-") : "-",
      producto_label: resolveProductLabel(
        detail?.producto_id,
        detail?.producto_label || detail?.producto_nombre || productNameMap.value[String(detail?.producto_id || "")] || detail?.producto_id || "-",
      ),
      bodega_label: resolveWarehouseLabel(detail?.bodega_id, detail?.bodega_label, detail?.bodega_nombre),
      condicion_material: normalizeIssueCondition(detail?.condicion_material),
      cantidad: toPositiveNumber(detail?.cantidad),
      costo_unitario: toPositiveNumber(detail?.costo_unitario),
      subtotal: toPositiveNumber(detail?.cantidad) * toPositiveNumber(detail?.costo_unitario),
      observacion: issue?.observacion || "-",
    }));
  });
}

const issueRows = computed(() => buildIssueDisplayRows(localIssues.value));

const scrapRows = computed(() => localScraps.value.flatMap((scrap: any) => {
  const rawItems = Array.isArray(scrap?.items) ? scrap.items : [];
  return rawItems.map((detail: any, index: number) => ({
    id: `${scrap?.id || scrap?.transferencia_bodega_id || "scrap"}-${detail?.id || index}`,
    transferencia_codigo:
      scrap?.transferencia_codigo || scrap?.code || scrap?.codigo || "Sin código",
    fecha_label: scrap?.fecha ? formatDateTime(scrap.fecha, "-") : "-",
    bodega_origen_label: resolveWarehouseLabel(scrap?.bodega_origen_id, scrap?.bodega_origen_label),
    bodega_chatarra_label: resolveWarehouseLabel(scrap?.bodega_chatarra_id, scrap?.bodega_chatarra_label),
    producto_label: resolveProductLabel(
      detail?.producto_id,
      detail?.producto_label ||
        detail?.producto_nombre ||
        productNameMap.value[String(detail?.producto_id || "")] ||
        detail?.producto_id ||
        "-",
    ),
    cantidad: toPositiveNumber(detail?.cantidad),
    costo_unitario: toPositiveNumber(detail?.costo_unitario),
    subtotal:
      toPositiveNumber(detail?.subtotal) ||
      toPositiveNumber(detail?.cantidad) * toPositiveNumber(detail?.costo_unitario),
    observacion: detail?.observacion || scrap?.observacion || "-",
  }));
}));

function resetConsumoProductIfInvalid() {
  if (!effectiveConsumoWarehouseId.value) {
    consumoForm.producto_id = "";
    return;
  }
  const exists = consumoProductOptions.value.some((option: any) => String(option.value) === String(consumoForm.producto_id || ""));
  if (!exists) consumoForm.producto_id = "";
}

function resetScrapProductIfInvalid(index: number) {
  const current = scrapItems.value[index];
  if (!current) return;
  if (!scrapForm.bodega_origen_id) {
    current.producto_id = "";
    return;
  }
  const exists = scrapProductOptions.value.some(
    (option: any) => String(option?.value || "") === String(current.producto_id || ""),
  );
  if (!exists) current.producto_id = "";
}

const equipmentLabelById = computed(
  () =>
    new Map(
      equipmentOptions.value.map((option: any) => [
        String(option?.value || ""),
        String(option?.title || ""),
      ]),
    ),
);

function getEquipmentLabel(item: any) {
  if (!item) return "";
  const equipmentId = String(item.equipment_id || item.equipo_id || "");
  const catalogLabel = item.equipment_location_snapshot
    ? buildEquipmentDisplayTitle(equipmentAtWorkOrder(equipmentCatalogRows.value.find((e:any)=>String(e.id)===equipmentId),item))
    : equipmentLabelById.value.get(equipmentId);
  return (
    catalogLabel
    || (item?.equipment_nombre || item?.equipo_nombre
      ? buildEquipmentDisplayTitle(item)
      : "")
    || "Equipo sin registro"
    || ""
  );
}

function setEquipmentCatalog(equipos: any[]) {
  equipmentCatalogRows.value = equipos;
  equipmentOptions.value = equipos.map((item: any) => ({
    value: item.id,
    title: buildEquipmentDisplayTitle(item),
  }));
}

async function loadEquipmentCatalog() {
  loadingEquipmentCatalog.value = true;
  try {
    setEquipmentCatalog(await listAll("/kpi_maintenance/equipos"));
  } catch (requestError: any) {
    ui.error(
      requestError?.response?.data?.message ||
        "No se pudo cargar el catálogo de equipos con sus marcas.",
    );
    throw requestError;
  } finally {
    loadingEquipmentCatalog.value = false;
  }
}

/**
 * Proyectos registrados en su modulo, para asociar uno a la OT de Proyecto.
 *
 * Se piden aparte del catalogo de equipos porque el grupo lo resuelve el
 * backend por el nombre del tipo, y sin cache: un proyecto recien registrado
 * tiene que aparecer al abrir la OT.
 */
async function loadProjectEquipment() {
  if (!isProjectMode.value) return;
  loadingProjectEquipment.value = true;
  try {
    projectEquipmentRows.value = await listAllPages("/kpi_maintenance/equipos", {
      grupo: "PROYECTOS",
    });
  } catch (requestError: any) {
    projectEquipmentRows.value = [];
    ui.error(
      requestError?.response?.data?.message ||
        "No se pudieron cargar los proyectos registrados.",
    );
  } finally {
    loadingProjectEquipment.value = false;
  }
}

/** Sucursal de cada ubicación y de cada bodega, para filtrar por sucursal. */
const locationSucursalById = computed(
  () => new Map(locationCatalogRows.value.map((row: any) => [String(row?.id || ""), String(row?.sucursal_id || "")])),
);
const warehouseSucursalById = computed(
  () => new Map(warehouseCatalogRows.value.map((row: any) => [String(row?.id || ""), String(row?.sucursal_id || "")])),
);
const sucursalLabelById = computed(
  () => new Map(sucursalOptions.value.map((option: any) => [String(option.value), String(option.title)])),
);

/** Los proyectos que se pueden elegir son los de la sucursal de la OT. */
const projectEquipmentByLocation = computed(() => {
  const sucursalId = String(headerForm.proyecto_sucursal_id || "");
  if (!sucursalId) return [];
  return projectEquipmentRows.value.filter(
    (row: any) => locationSucursalById.value.get(String(row?.location_id || "")) === sucursalId,
  );
});

/**
 * Bodegas de la sucursal elegida. Una bodega ya guardada que no sea de ella
 * (una OT anterior a la regla) se sigue mostrando para no perderla de vista.
 */
const projectWarehouseOptions = computed(() => {
  const sucursalId = String(headerForm.proyecto_sucursal_id || "");
  const options = warehouseCatalogRows.value
    .filter((row: any) => !row?.es_chatarra && String(row?.sucursal_id || "") === sucursalId)
    .map(normalize);
  for (const id of headerForm.proyecto_bodega_ids) {
    if (!options.some((option: any) => String(option.value) === String(id))) {
      options.push({ value: id, title: getProjectOptionLabel(warehouseOptions.value, id) });
    }
  }
  return options;
});

/** Sucursal de una OT de Proyecto: la de sus bodegas o, si no tiene, la de su proyecto. */
function resolveProjectSucursalId(bodegaIds: string[], ubicacionIds: string[], equipmentId: unknown) {
  const fromBodega = bodegaIds
    .map((id) => warehouseSucursalById.value.get(String(id)))
    .find(Boolean);
  if (fromBodega) return fromBodega;
  const project = projectEquipmentRows.value.find((row: any) => String(row?.id || "") === String(equipmentId || ""));
  const locationIds = [project?.location_id, ...ubicacionIds].map((id) => String(id || "")).filter(Boolean);
  return locationIds.map((id) => locationSucursalById.value.get(id)).find(Boolean) || "";
}

/**
 * La ubicación de la OT ya no se elige: es la del proyecto. Si el proyecto no
 * está en la lista cargada se conservan las ubicaciones guardadas.
 */
function resolveProjectLocationIds() {
  const current = String(headerForm.equipment_id || "").trim();
  if (!current) return [...headerForm.proyecto_ubicacion_ids];
  const project = projectEquipmentRows.value.find((row: any) => String(row?.id || "") === current);
  if (!project) return [...headerForm.proyecto_ubicacion_ids];
  return project.location_id ? [String(project.location_id)] : [];
}

function getProjectSucursalLabel(record: any) {
  const sucursalId = resolveProjectSucursalId(
    toStringList(record?.proyecto_bodega_ids),
    toStringList(record?.proyecto_ubicacion_ids),
    record?.equipment_id,
  );
  return sucursalId ? sucursalLabelById.value.get(sucursalId) || "Sin registro" : "—";
}

const projectEquipmentOptions = computed(() => {
  const options = projectEquipmentByLocation.value.map((row: any) => ({
    value: row.id,
    title: buildEquipmentDisplayTitle(row),
  }));
  // Una OT guardada conserva su proyecto aunque despues cambien sus ubicaciones.
  const current = String(headerForm.equipment_id || "").trim();
  if (current && !options.some((option) => String(option.value) === current)) {
    options.push({
      value: current,
      title: equipmentLabelById.value.get(current) || current,
    });
  }
  return options;
});

const projectEquipmentHint = computed(() => {
  if (editingId.value) {
    return headerForm.equipment_id
      ? "El proyecto se elige al crear la OT y queda fijo."
      : "Esta OT se creó sin proyecto asociado.";
  }
  if (!headerForm.proyecto_sucursal_id) {
    return "Obligatorio. Selecciona primero la sucursal.";
  }
  if (!projectEquipmentByLocation.value.length) {
    return "No hay proyectos registrados en la sucursal elegida. Regístralos en Configuración > Proyectos.";
  }
  return "Obligatorio. Proyectos registrados en la sucursal elegida.";
});

/**
 * Al crear una OT de Proyecto, con la sucursal elegida y ningun proyecto
 * registrado en ella, hay que poder ir a registrarlo sin salir del formulario.
 */
const showProjectRegisterHelp = computed(
  () =>
    isProjectMode.value &&
    !editingId.value &&
    !isReadOnlyWorkflow.value &&
    !!headerForm.proyecto_sucursal_id &&
    !projectEquipmentByLocation.value.length &&
    !loadingProjectEquipment.value,
);

const canOpenProjectsModule = computed(
  () => getPermissionsForAnyComponent(menuStore.tree, ["proyectos", "Proyectos"]).isReaded,
);

function openProjectsModule() {
  window.open(router.resolve({ name: "proyectos" }).href, "_blank", "noopener");
}

const selectedProjectEquipmentLabel = computed(() => {
  const current = String(headerForm.equipment_id || "").trim();
  if (!current) return "";
  return (
    projectEquipmentOptions.value.find(
      (option) => String(option.value) === current,
    )?.title || ""
  );
});

async function ensureEquipmentCatalogLoaded(force = false) {
  if (equipmentOptions.value.length && !force) return;
  if (equipmentCatalogPromise && !force) {
    await equipmentCatalogPromise;
    return;
  }
  equipmentCatalogPromise = loadEquipmentCatalog();
  try {
    await equipmentCatalogPromise;
  } finally {
    equipmentCatalogPromise = null;
  }
}

async function loadCatalogs() {
  loadingCatalogs.value = true;
  try {
    const [, planes, procedimientos, bodegas, usuarios, ubicaciones, empleados, sucursales] =
      await Promise.all([
        ensureEquipmentCatalogLoaded(),
        listAll("/kpi_maintenance/planes"),
        listAll("/kpi_maintenance/inteligencia/procedimientos"),
        listAll("/kpi_inventory/bodegas"),
        listAll("/kpi_security/users"),
        isProjectMode.value
          ? listAll("/kpi_maintenance/locaciones")
          : Promise.resolve([] as any[]),
        // Sin la lista de empleados solo falla la asignacion de responsables:
        // el resto de la pantalla no debe quedarse sin catalogos por eso.
        fetchEmployeeResponsibles().catch(() => {
          ui.error("No se pudo cargar la lista de empleados para elegir responsables.");
          return [] as any[];
        }),
        isProjectMode.value
          ? listAll("/kpi_inventory/sucursales")
          : Promise.resolve([] as any[]),
      ]);
    planOptions.value = planes.map(normalize);
    // En OT Proyecto solo se ofrecen las plantillas de formato proyecto; en el
    // resto de OT se ocultan, porque su cabecera es otra.
    const procedimientosDelModo = procedimientos.filter((item: any) =>
      isProjectMode.value
        ? isProjectTemplateRecord(item)
        : !isProjectTemplateRecord(item),
    );
    procedureCatalog.value = procedimientosDelModo;
    procedureOptions.value = procedimientosDelModo.map(normalize);
    locationCatalogRows.value = ubicaciones;
    locationOptions.value = ubicaciones.map(normalize);
    sucursalOptions.value = sucursales
      .filter((item: any) => !item?.is_deleted && String(item?.status || "ACTIVE").toUpperCase() === "ACTIVE")
      .map(normalize);
    workOrderCatalogRows.value = records.value;
    /* legacy manual alert catalog removed
    value: item.id,
    title: [
      item?.title || item?.tipo_alerta || item?.nombre || item?.codigo || item?.id,
      item?.equipo_label || item?.equipo_nombre || null,
      Number(item?.work_order_count || 0) > 0
        ? `${item.work_order_count} OT${Number(item?.work_order_count || 0) === 1 ? "" : "s"}`
        : "Sin OT",
    ]
      .filter(Boolean)
      .join(" · "),
    */
    productCatalogRows.value = [];
    userCatalogRows.value = usuarios;
    employeeCatalogRows.value = empleados;
    warehouseCatalogRows.value = bodegas;
    warehouseOptions.value = bodegas
      .filter((item: any) => !item?.es_chatarra)
      .map(normalize);
    catalogsLoaded.value = true;
  } finally {
    loadingCatalogs.value = false;
  }
}

async function ensureCatalogsLoaded(force = false) {
  if (catalogsLoaded.value && !force) return;
  if (catalogsPromise && !force) {
    await catalogsPromise;
    return;
  }
  catalogsPromise = loadCatalogs();
  try {
    await catalogsPromise;
  } finally {
    catalogsPromise = null;
  }
}

async function loadEquipmentComponents(equipmentId: string) {
  const normalized = String(equipmentId || "").trim();
  if (!normalized) {
    equipmentComponentOptions.value = [];
    return;
  }
  loadingEquipmentComponents.value = true;
  try {
    const { data } = await api.get("/kpi_maintenance/componentes", {
      params: { equipo_id: normalized },
    });
    equipmentComponentOptions.value = asArray(data).map(normalizeEquipmentComponent);
  } catch (e: any) {
    equipmentComponentOptions.value = [];
    ui.error(e?.response?.data?.message || "No se pudieron cargar los compartimientos del equipo.");
  } finally {
    loadingEquipmentComponents.value = false;
  }
}

function getSuggestedProcedureComponentId(procedure: any) {
  const referenceCode = String(procedure?.compartimiento_codigo_referencia || "")
    .trim()
    .toUpperCase();
  const officialName = String(procedure?.compartimiento_nombre_oficial || "")
    .trim()
    .toUpperCase();
  if (!referenceCode && !officialName) return "";
  const match = equipmentComponentOptions.value.find((option: any) => {
    const title = String(option?.title || "").toUpperCase();
    return (
      (referenceCode && title.includes(referenceCode)) ||
      (officialName && title.includes(officialName))
    );
  });
  return String(match?.value || "");
}

function getMotorEquipmentComponentId() {
  const match = equipmentComponentOptions.value.find((option: any) =>
    String(option?.title || "").trim().toUpperCase().includes("MOTOR"),
  );
  return String(match?.value || "");
}

type WorkOrderComponentSnapshot = {
  id: string;
  codigo: string | null;
  nombre: string | null;
  nombre_oficial: string | null;
  label: string;
};

function normalizeEquipmentComponentIds(value: unknown): string[] {
  const source: unknown[] = Array.isArray(value)
    ? value
    : value === undefined || value === null || value === ""
      ? []
      : [value];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of source) {
    const id = String(raw ?? "").trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    result.push(id);
  }
  return result;
}

function getEquipmentComponentOptionLabel(id: string): string {
  const match = equipmentComponentOptions.value.find(
    (option: any) => String(option?.value || "") === id,
  );
  return String(match?.title || "");
}

function getWorkOrderComponentSnapshots(item: any): WorkOrderComponentSnapshot[] {
  const storedSnapshots: any[] = Array.isArray(item?.equipo_componentes)
    ? item.equipo_componentes
    : [];
  if (storedSnapshots.length) {
    return storedSnapshots
      .map((entry: any): WorkOrderComponentSnapshot | null => {
        const id = String(entry?.id ?? "").trim();
        if (!id) return null;
        const nombre: string | null = entry?.nombre ?? null;
        const nombreOficial: string | null = entry?.nombre_oficial ?? null;
        const label: string =
          entry?.label
          || nombreOficial
          || nombre
          || getEquipmentComponentOptionLabel(id)
          || "";
        return { id, codigo: entry?.codigo ?? null, nombre, nombre_oficial: nombreOficial, label };
      })
      .filter((entry: WorkOrderComponentSnapshot | null): entry is WorkOrderComponentSnapshot => !!entry && !!entry.label);
  }
  const legacyIds = normalizeEquipmentComponentIds(
    Array.isArray(item?.equipo_componente_ids) && item.equipo_componente_ids.length
      ? item.equipo_componente_ids
      : item?.equipo_componente_id,
  );
  return legacyIds
    .map((id: string): WorkOrderComponentSnapshot => {
      const label: string =
        item?.equipment_component_label
        || item?.equipo_componente_nombre_oficial
        || item?.equipo_componente_nombre
        || getEquipmentComponentOptionLabel(id)
        || "";
      return {
        id,
        codigo: null,
        nombre: item?.equipo_componente_nombre ?? null,
        nombre_oficial: item?.equipo_componente_nombre_oficial ?? null,
        label,
      };
    })
    .filter((entry: WorkOrderComponentSnapshot) => !!entry.label);
}

function getWorkOrderComponentLabels(item: any): string[] {
  return getWorkOrderComponentSnapshots(item).map((snapshot) => snapshot.label);
}

function getEquipmentComponentLabel(item: any) {
  return getWorkOrderComponentLabels(item).join(" · ");
}

function getHeaderComponentIds(): string[] {
  return normalizeEquipmentComponentIds(headerForm.equipo_componente_ids);
}

function getHeaderComponentLabels(): string[] {
  const snapshotById = new Map<string, WorkOrderComponentSnapshot>(
    (Array.isArray(headerForm.equipo_componentes) ? headerForm.equipo_componentes : []).map(
      (snapshot: WorkOrderComponentSnapshot) => [snapshot.id, snapshot] as const,
    ),
  );
  return getHeaderComponentIds()
    .map((id) => {
      const snapshot = snapshotById.get(id);
      return (
        snapshot?.label
        || getEquipmentComponentOptionLabel(id)
        || snapshot?.nombre_oficial
        || snapshot?.nombre
        || ""
      );
    })
    .filter((label): label is string => !!label);
}

function getHeaderComponentReportLabel(): string {
  return getHeaderComponentLabels().join("\n");
}

function openComponentDetail(item: any) {
  componentDetailTarget.value = item ?? null;
  componentDetailDialog.value = true;
}

const componentDetailItems = computed(() =>
  getWorkOrderComponentSnapshots(componentDetailTarget.value ?? {}),
);

function getSelectedPlanLabel(planId: string) {
  if (!planId) return "Sin plan";
  const selectedPlan = planOptions.value.find((plan) => String(plan.value) === String(planId));
  if (selectedPlan?.title) return selectedPlan.title;
  const fromProcedure = procedureCatalog.value.find((item: any) => String(item?.plan_id || "") === String(planId));
  if (fromProcedure?.plan_codigo || fromProcedure?.plan_nombre) {
    return [fromProcedure.plan_codigo, fromProcedure.plan_nombre].filter(Boolean).join(" - ");
  }
  return "Plan sin registro";
}

function getSelectedTaskLabel(planId: string, taskId: string) {
  if (!taskId) return "Sin tarea";
  const planKey = String(planId || "");
  const taskKey = String(taskId);
  const planCache = taskLabelCacheByPlan.value[planKey] || {};
  return reportDisplayLabel(planCache[taskKey], "Tarea sin registro");
}

function getPlanLabelForTask(task: any) {
  return task?.plan_label || task?.plan_nombre || getSelectedPlanLabel(task?.plan_id);
}

function getTaskLabelForTask(task: any) {
  return (
    task?.actividad
    || task?.actividad_adicional
    || task?.tarea_label
    || task?.tarea_nombre
    || task?.tarea?.nombre
    || task?.task_name
    || getSelectedTaskLabel(task?.plan_id, task?.tarea_id)
  );
}

function getTaskDefinition(planId: string, taskId: string) {
  const planKey = String(planId || "");
  const taskKey = String(taskId || "");
  return (planTaskCatalogByPlan.value[planKey] ?? []).find(
    (item: any) => String(item?.id || "") === taskKey,
  );
}

function getTaskDetailText(task: any) {
  const definition = getTaskDefinition(task?.plan_id, task?.tarea_id);
  const meta = definition?.meta ?? task?.task_meta ?? {};
  const detail = String(meta?.detalle || "").trim();
  const fase = String(meta?.fase || "").trim();
  const parts = [fase, detail].filter(Boolean);
  if (!parts.length && isAdditionalTask(task)) {
    return "Tarea adicional registrada manualmente.";
  }
  return parts.join(" - ");
}

function getTaskRequirementChips(task: any) {
  const definition = getTaskDefinition(task?.plan_id, task?.tarea_id);
  const meta = definition?.meta ?? task?.task_meta ?? {};
  const chips: string[] = [];
  if (isAdditionalTask(task)) chips.push("Adicional");
  if (definition?.required || meta?.required) chips.push("Obligatoria");
  if (meta?.requiere_permiso) chips.push("Permiso");
  if (meta?.requiere_epp) chips.push("EPP");
  if (meta?.requiere_bloqueo) chips.push("Bloqueo");
  if (meta?.requiere_evidencia) chips.push("Evidencia");
  const evidencias = Array.isArray(meta?.evidencias_requeridas)
    ? meta.evidencias_requeridas
    : [];
  for (const evidencia of evidencias) {
    const label = String(evidencia || "").trim();
    if (label) chips.push(label);
  }
  return chips;
}

function normalizeTaskFieldType(value: unknown) {
  const raw = String(value || "").trim().toUpperCase();
  if (["BOOLEAN", "BOOL", "CHECKBOX"].includes(raw)) return "BOOLEAN";
  if (["NUMBER", "NUMERIC", "DECIMAL", "INTEGER"].includes(raw)) return "NUMBER";
  if (["JSON", "OBJECT", "OBJETO", "EVIDENCIA"].includes(raw)) return "JSON";
  if (["TEXT", "TEXTO", "STRING"].includes(raw)) return "TEXT";
  return "BOOLEAN";
}

function normalizeEvidenceKind(value: unknown) {
  const raw = String(value || "").trim().toUpperCase();
  if (["IMAGEN", "IMAGE", "FOTO", "PHOTO"].includes(raw)) return "IMAGEN";
  if (["DOCUMENTO", "DOCUMENT", "DOC", "PDF"].includes(raw)) return "DOCUMENTO";
  if (["VIDEO"].includes(raw)) return "VIDEO";
  return raw || "ARCHIVO";
}

function getTaskEvidenceRequirements(task: any): string[] {
  const definition = getTaskDefinition(task?.plan_id, task?.tarea_id);
  const meta = definition?.meta ?? task?.task_meta ?? {};
  const evidencias: string[] = Array.isArray(meta?.evidencias_requeridas)
    ? meta.evidencias_requeridas
      .map((value: unknown) => normalizeEvidenceKind(value))
      .filter((value: string) => Boolean(value))
    : [];
  if (evidencias.length) return [...new Set(evidencias)];
  if (meta?.requiere_evidencia) return ["ARCHIVO"];
  return [];
}

function getTaskEvidenceRequirementLabel(requirement: string) {
  const normalized = normalizeEvidenceKind(requirement);
  if (normalized === "IMAGEN") return "Imagen";
  if (normalized === "DOCUMENTO") return "Documento";
  if (normalized === "VIDEO") return "Video";
  return "Archivo";
}

function getTaskEvidenceAccept(requirement: string) {
  const normalized = normalizeEvidenceKind(requirement);
  if (normalized === "IMAGEN") return "image/*";
  if (normalized === "DOCUMENTO") {
    return [
      ".pdf",
      ".doc",
      ".docx",
      ".xls",
      ".xlsx",
      ".ppt",
      ".pptx",
      ".txt",
      ".csv",
      "application/pdf",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.ms-excel",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "text/plain",
      "text/csv",
    ].join(",");
  }
  if (normalized === "VIDEO") return "video/*";
  return undefined;
}

function getTaskJsonObject(task: any): Record<string, any> {
  if (task?.valor_json && typeof task.valor_json === "object" && !Array.isArray(task.valor_json)) {
    return { ...(task.valor_json as Record<string, any>) };
  }
  const raw = typeof task?._json_text === "string" ? task._json_text.trim() : "";
  if (!raw) {
    return {
      evidencias_requeridas: getTaskEvidenceRequirements(task),
      adjuntos: [],
    };
  }
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return {
        ...(parsed as Record<string, any>),
        evidencias_requeridas: getTaskEvidenceRequirements(task),
      };
    }
  } catch {
    // fallback handled by JSON validation elsewhere
  }
  return {
    evidencias_requeridas: getTaskEvidenceRequirements(task),
    adjuntos: [],
  };
}

function setTaskJsonObject(task: any, value: Record<string, unknown>) {
  task.valor_json = value;
  task._json_text = JSON.stringify(value, null, 2);
  markTaskDirty(task);
}

function isTaskEvidenceField(task: any) {
  return getTaskFieldType(task) === "JSON" && getTaskEvidenceRequirements(task).length > 0;
}

function getTaskEvidenceEntries(task: any, requirement?: string): any[] {
  const payload = getTaskJsonObject(task);
  const legacyEvidence = (payload as any)?.evidencia;
  const adjuntos: any[] = Array.isArray(payload?.adjuntos)
    ? payload.adjuntos
    : legacyEvidence
      ? [legacyEvidence]
      : [];
  const normalizedRequirement = requirement ? normalizeEvidenceKind(requirement) : "";
  return adjuntos.filter((entry: any) => {
    if (!normalizedRequirement) return true;
    return normalizeEvidenceKind(entry?.evidence_kind || entry?.tipo) === normalizedRequirement;
  });
}

function getTaskEvidenceEntryKey(entry: any) {
  return String(entry?.draft_attachment_id || entry?.attachment_id || entry?.nombre || Math.random());
}

function getTaskEvidenceInputKey(task: any, requirement: string) {
  const baseKey = `${String(task?.id || task?.tarea_id || "task")}:${normalizeEvidenceKind(requirement)}`;
  return `${baseKey}:${taskEvidenceInputKeys.value[baseKey] ?? 0}`;
}

function bumpTaskEvidenceInputKey(task: any, requirement: string) {
  const baseKey = `${String(task?.id || task?.tarea_id || "task")}:${normalizeEvidenceKind(requirement)}`;
  taskEvidenceInputKeys.value[baseKey] = (taskEvidenceInputKeys.value[baseKey] ?? 0) + 1;
}

function getTaskFieldType(task: any) {
  const definition = getTaskDefinition(task?.plan_id, task?.tarea_id);
  return normalizeTaskFieldType(
    definition?.field_type ?? definition?.meta?.field_type ?? task?.field_type ?? task?.task_meta?.field_type,
  );
}

function getFriendlyTaskCaptureType(task: any) {
  const fieldType = getTaskFieldType(task);
  if (fieldType === "BOOLEAN") return "CHECK";
  if (fieldType === "NUMBER") return "NUMERO";
  if (fieldType === "TEXT") return "TEXTO";
  if (fieldType === "JSON") {
    return isTaskEvidenceField(task) || getTaskEvidenceEntries(task).length > 0 ? "ARCHIVOS" : "FORMULARIO";
  }
  return "CAMPO";
}

function getTaskReportValue(task: any) {
  const fieldType = getTaskFieldType(task);
  if (fieldType === "BOOLEAN") {
    return task?.valor_boolean == null ? "" : task.valor_boolean ? "Si" : "No";
  }
  if (fieldType === "NUMBER") {
    return task?.valor_numeric ?? "";
  }
  if (fieldType === "TEXT") {
    return String(task?.valor_text ?? "").trim();
  }
  if (fieldType === "JSON") {
    if (isTaskEvidenceField(task) || getTaskEvidenceEntries(task).length > 0) {
      return getTaskEvidenceEntries(task)
        .map((entry: any) => {
          const fileName = String(entry?.nombre || "Adjunto").trim();
          const evidenceLabel = getTaskEvidenceRequirementLabel(entry?.evidence_kind || entry?.tipo);
          return evidenceLabel === "Archivo" ? fileName : `${evidenceLabel}: ${fileName}`;
        })
        .filter(Boolean)
        .join(" | ");
    }
    return String(getTaskJsonText(task) ?? "").trim() ? "Formulario registrado" : "";
  }
  return "";
}

function getAttachmentMimeType(attachment: any) {
  return String(attachment?.mime_type || attachment?.meta?.mime_type || "").trim().toLowerCase();
}

function isAttachmentImage(attachment: any) {
  const mimeType = getAttachmentMimeType(attachment);
  if (mimeType.startsWith("image/")) return true;
  return normalizeEvidenceKind(attachment?.meta?.evidence_kind || attachment?.tipo) === "IMAGEN";
}

function isAttachmentVideo(attachment: any) {
  const mimeType = getAttachmentMimeType(attachment);
  if (mimeType.startsWith("video/")) return true;
  return normalizeEvidenceKind(attachment?.meta?.evidence_kind || attachment?.tipo) === "VIDEO";
}

function getFriendlyAttachmentType(attachment: any) {
  if (isAttachmentImage(attachment)) return "IMAGEN";
  if (isAttachmentVideo(attachment)) return "VIDEO";
  return "DOCUMENTO";
}

function getAttachmentReportUrl(attachment: any) {
  const rawUrl = String(
    attachment?.public_page_url ||
      attachment?.download_url ||
      attachment?.view_url ||
      attachment?.preview_url ||
      "",
  ).trim();
  if (!rawUrl) return "";
  if (/^(https?:|blob:|data:)/i.test(rawUrl)) return rawUrl;
  const normalizedPath = rawUrl.startsWith("/") ? rawUrl : `/${rawUrl}`;
  return `https://justicecompany-ec.com${normalizedPath}`;
}

function getAttachmentMediaUrl(attachment: any) {
  const rawUrl = String(attachment?.view_url || attachment?.preview_url || "").trim();
  if (!rawUrl) return "";
  if (/^(https?:|blob:|data:)/i.test(rawUrl)) return rawUrl;
  const normalizedPath = rawUrl.startsWith("/") ? rawUrl : `/${rawUrl}`;
  return `https://justicecompany-ec.com${normalizedPath}`;
}

/**
 * Enlace directo a la evidencia, para abrirla en otra pestana.
 *
 * La lista solo ofrecia un `href="#"` con un handler: no se podia abrir en una
 * pestana nueva ni copiar la direccion. Con la URL real el navegador hace lo
 * que ya sabe hacer, y el handler queda de respaldo para los adjuntos que aun
 * no la traen resuelta (hay que pedirsela al backend).
 */
function attachmentOpenUrl(attachment: any) {
  return getAttachmentReportUrl(attachment);
}

/** Miniatura: solo para imagenes, que son las que se pueden previsualizar. */
function attachmentThumbUrl(attachment: any) {
  return isAttachmentImage(attachment) ? getAttachmentMediaUrl(attachment) : "";
}

function buildWorkOrderAttachmentReportRow(attachment: any, compact = false) {
  const isImage = isAttachmentImage(attachment);
  const url = getAttachmentReportUrl(attachment);
  const mediaUrl = getAttachmentMediaUrl(attachment);
  return {
    tipo_archivo: getFriendlyAttachmentType(attachment),
    origen: getAttachmentOriginLabel(attachment),
    nombre: attachment?.nombre || "",
    visualizacion: compact ? (isImage ? "Imagen adjunta" : url || "Sin enlace") : undefined,
    vista_previa: isImage ? "Imagen adjunta" : "",
    enlace: url ? "Abrir evidencia" : "Sin enlace",
    url_visualizacion: url,
    media_url: isImage ? mediaUrl : "",
  };
}

function isTaskRequired(task: any) {
  const definition = getTaskDefinition(task?.plan_id, task?.tarea_id);
  if (typeof definition?.required === "boolean") return definition.required;
  if (typeof task?.required === "boolean") return task.required;
  if (typeof definition?.meta?.required === "boolean") return definition.meta.required;
  if (typeof task?.task_meta?.required === "boolean") return task.task_meta.required;
  return false;
}

function markTaskDirty(task: any) {
  task._dirty = true;
}

function resetTaskResponsibleForm() {
  taskResponsibleForm.responsible = "";
  taskResponsibleForm.horas = "";
  taskResponsibleEditKey.value = "";
}

function openTaskResponsibles(task: any) {
  task.responsables = getTaskResponsibles(task);
  taskResponsiblesTargetId.value = String(task?.id || task?.tarea_id || "");
  resetTaskResponsibleForm();
  taskResponsiblesDialog.value = true;
}

function closeTaskResponsiblesDialog() {
  taskResponsiblesDialog.value = false;
  taskResponsiblesTargetId.value = "";
  resetTaskResponsibleForm();
}

function upsertTaskResponsible(task: any, key: string, hours: number, mode: "add" | "set") {
  if (!String(key || "").trim()) return;
  task.responsables = upsertResponsible(
    getTaskResponsibles(task),
    key,
    hours,
    mode,
    responsibleCatalog.value,
  );
  markTaskDirty(task);
}

function submitTaskResponsible(mode: "add" | "set") {
  const task = taskResponsiblesTarget.value;
  if (!task) return;
  if (isReadOnlyWorkflow.value) {
    ui.error(readOnlyWorkflowMessage());
    return;
  }
  const selectedKey = String(taskResponsibleForm.responsible || "").trim();
  const hours = Number(taskResponsibleForm.horas || 0);
  if (!selectedKey) {
    ui.error("Selecciona un responsable.");
    return;
  }
  if (!Number.isFinite(hours) || hours <= 0) {
    ui.error("Las horas deben ser mayores a 0.");
    return;
  }
  upsertTaskResponsible(task, selectedKey, hours, mode);
  resetTaskResponsibleForm();
  ui.success(mode === "set" ? "Horas actualizadas." : "Horas agregadas.");
}

function editTaskResponsible(item: any) {
  const key = responsibleKey(item);
  taskResponsibleEditKey.value = key;
  taskResponsibleForm.responsible = key;
  taskResponsibleForm.horas = formatTaskHours(item?.horas);
}

function removeTaskResponsible(item: any) {
  const task = taskResponsiblesTarget.value;
  if (!task) return;
  if (isReadOnlyWorkflow.value) {
    ui.error(readOnlyWorkflowMessage());
    return;
  }
  const key = responsibleKey(item);
  task.responsables = removeResponsible(getTaskResponsibles(task), key);
  markTaskDirty(task);
  if (taskResponsibleEditKey.value === key) {
    resetTaskResponsibleForm();
  }
}

function getTaskJsonText(task: any) {
  if (!isTaskEvidenceField(task) && typeof task?._json_text === "string" && task._json_text.trim()) {
    return task._json_text;
  }
  return JSON.stringify(getTaskJsonObject(task), null, 2);
}

function setTaskBooleanValue(task: any, value: unknown) {
  task.valor_boolean = Boolean(value);
  markTaskDirty(task);
}

function setTaskNumericValue(task: any, value: unknown) {
  const raw = String(value ?? "").trim();
  task.valor_numeric = raw === "" ? null : Number(raw);
  markTaskDirty(task);
}

function setTaskTextValue(task: any, value: unknown) {
  task.valor_text = String(value ?? "");
  markTaskDirty(task);
}

function setTaskObservation(task: any, value: unknown) {
  task.observacion = String(value ?? "");
  markTaskDirty(task);
}

function setTaskJsonValue(task: any, value: unknown) {
  task._json_text = String(value ?? "");
  try {
    const parsed = JSON.parse(task._json_text);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      task.valor_json = parsed;
    }
  } catch {
    // keep raw text so validation can surface the issue on save
  }
  markTaskDirty(task);
}

function getAttachmentOriginLabel(attachment: any) {
  const meta = attachment?.meta ?? {};
  const source = String(meta?.source || "").trim().toUpperCase();
  if (source === "TASK_EVIDENCE") {
    const taskLabel = String(meta?.task_label || meta?.tarea_label || "").trim();
    const evidenceKind = String(meta?.evidence_kind || "").trim();
    return [taskLabel || "Tarea", evidenceKind ? `· ${getTaskEvidenceRequirementLabel(evidenceKind)}` : ""]
      .join(" ")
      .trim();
  }
  return "OT general";
}

function buildTaskEvidenceAttachmentMeta(task: any, requirement: string) {
  return {
    source: "TASK_EVIDENCE",
    plan_id: task?.plan_id || null,
    tarea_id: task?.tarea_id || null,
    task_label: getTaskLabelForTask(task),
    plan_label: getPlanLabelForTask(task),
    evidence_kind: normalizeEvidenceKind(requirement),
  };
}

function buildTaskEvidenceAttachmentRef(draftAttachment: any, requirement: string) {
  return {
    draft_attachment_id: draftAttachment.id,
    attachment_id: null,
    evidence_kind: normalizeEvidenceKind(requirement),
    nombre: draftAttachment.nombre,
    mime_type: draftAttachment.mime_type || null,
    tipo: draftAttachment.tipo || "EVIDENCIA",
  };
}

async function handleTaskEvidenceFiles(task: any, requirement: string, value: File | File[] | null) {
  if (!canManageWorkOrderUploads.value) {
    ui.error("No tienes permisos para agregar evidencias a la orden.");
    return;
  }

  const files = Array.isArray(value) ? value.filter(Boolean) : value ? [value] : [];
  if (!files.length) return;

  const payload = getTaskJsonObject(task);
  const attachments: any[] = Array.isArray(payload.adjuntos) ? [...payload.adjuntos] : [];

  for (const file of files) {
    const base64 = await fileToBase64(file);
    const draftId = `draft-task-attachment-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const draftAttachment = {
      id: draftId,
      tipo: "EVIDENCIA",
      nombre: file.name,
      contenido_base64: base64,
      mime_type: file.type || "application/octet-stream",
      preview_url: URL.createObjectURL(file),
      meta: buildTaskEvidenceAttachmentMeta(task, requirement),
      _isDraft: true,
      _raw: null,
    };
    attachmentRows.value.unshift(draftAttachment);
    attachments.push(buildTaskEvidenceAttachmentRef(draftAttachment, requirement));
  }

  setTaskJsonObject(task, {
    ...payload,
    evidencias_requeridas: getTaskEvidenceRequirements(task),
    adjuntos: attachments,
  });
  bumpTaskEvidenceInputKey(task, requirement);
  ui.success("Evidencia agregada a la tarea.");
}

function openTaskEvidenceAttachment(attachment: any) {
  const draftAttachmentId = String(attachment?.draft_attachment_id || "").trim();
  if (draftAttachmentId) {
    const draft = attachmentRows.value.find((row) => String(row?.id || "") === draftAttachmentId);
    if (draft) {
      openAttachment(draft);
      return;
    }
  }

  const attachmentId = String(attachment?.attachment_id || "").trim();
  if (!attachmentId || !editingId.value) return;
  const persisted = attachmentRows.value.find((row) => String(row?.id || "") === attachmentId);
  if (persisted) {
    openAttachment(persisted);
  }
}

function removeDraftAttachmentIfUnreferenced(draftAttachmentId: string) {
  const isStillReferenced = taskRows.value.some((row) =>
    getTaskEvidenceEntries(row).some(
      (attachment: any) => String(attachment?.draft_attachment_id || "") === draftAttachmentId,
    ),
  );
  if (!isStillReferenced) {
    attachmentRows.value = attachmentRows.value.filter((row) => String(row?.id || "") !== draftAttachmentId);
  }
}

function unlinkAttachmentFromTaskEvidence(attachmentId?: string | null, draftAttachmentId?: string | null) {
  for (const task of taskRows.value) {
    const payload = getTaskJsonObject(task);
    const currentEntries = getTaskEvidenceEntries(task);
    const adjuntos = currentEntries.filter((entry: any) => {
      const matchesAttachment = attachmentId && String(entry?.attachment_id || "") === String(attachmentId);
      const matchesDraft = draftAttachmentId && String(entry?.draft_attachment_id || "") === String(draftAttachmentId);
      return !matchesAttachment && !matchesDraft;
    });
    if (adjuntos.length !== currentEntries.length) {
      setTaskJsonObject(task, {
        ...payload,
        evidencias_requeridas: getTaskEvidenceRequirements(task),
        adjuntos,
      });
    }
  }
}

function removeTaskEvidenceAttachment(task: any, attachment: any) {
  if (!canManageWorkOrderUploads.value) {
    ui.error("No tienes permisos para eliminar evidencias de la orden.");
    return;
  }
  const payload = getTaskJsonObject(task);
  const attachmentKey = getTaskEvidenceEntryKey(attachment);
  const adjuntos = getTaskEvidenceEntries(task).filter(
    (entry: any) => getTaskEvidenceEntryKey(entry) !== attachmentKey,
  );
  setTaskJsonObject(task, {
    ...payload,
    evidencias_requeridas: getTaskEvidenceRequirements(task),
    adjuntos,
  });

  const draftAttachmentId = String(attachment?.draft_attachment_id || "").trim();
  if (draftAttachmentId) {
    removeDraftAttachmentIfUnreferenced(draftAttachmentId);
  }
}

function validateTaskValue(task: any) {
  const fieldType = getTaskFieldType(task);
  if (fieldType === "NUMBER") {
    return task.valor_numeric !== null && task.valor_numeric !== undefined && Number.isFinite(Number(task.valor_numeric));
  }
  if (fieldType === "TEXT") {
    return String(task.valor_text ?? "").trim().length > 0;
  }
  if (fieldType === "JSON") {
    if (isTaskEvidenceField(task)) {
      const requiredKinds = getTaskEvidenceRequirements(task);
      const entries = getTaskEvidenceEntries(task);
      if (!entries.length) return false;
      return requiredKinds.every((kind) =>
        entries.some((entry: any) => normalizeEvidenceKind(entry?.evidence_kind) === normalizeEvidenceKind(kind)),
      );
    }
    const raw = String(getTaskJsonText(task) ?? "").trim();
    if (!raw) return false;
    try {
      JSON.parse(raw);
      return true;
    } catch {
      return false;
    }
  }
  return true;
}

function buildTaskPersistencePayload(
  task: any,
  options?: {
    preserveDraftAttachmentRefs?: boolean;
    enforceRequiredCapture?: boolean;
  },
) {
  const fieldType = getTaskFieldType(task);
  const isAdditional = isAdditionalTask(task);
  const taskLabel = getTaskLabelForTask(task);
  const activityName = String(task?.actividad_adicional ?? task?.actividad ?? "").trim();
  const required = Boolean(task?.required ?? task?.task_meta?.required ?? false);
  const responsibles = getTaskResponsibles(task);
  let valor_boolean: boolean | null = null;
  let valor_numeric: number | null = null;
  let valor_text: string | null = null;
  let valor_json: Record<string, unknown> | null = null;

  if (fieldType === "BOOLEAN") {
    valor_boolean = Boolean(task.valor_boolean);
  } else if (fieldType === "NUMBER") {
    valor_numeric =
      task.valor_numeric === null || task.valor_numeric === undefined || task.valor_numeric === ""
        ? null
        : Number(task.valor_numeric);
  } else if (fieldType === "TEXT") {
    valor_text = String(task.valor_text ?? "").trim() || null;
  } else {
    if (isTaskEvidenceField(task)) {
      const payload = getTaskJsonObject(task);
      valor_json = {
        ...payload,
        evidencias_requeridas: getTaskEvidenceRequirements(task),
        adjuntos: getTaskEvidenceEntries(task).map((attachment: any) => ({
          attachment_id: attachment?.attachment_id || null,
          ...(options?.preserveDraftAttachmentRefs
            ? {
                draft_attachment_id:
                  attachment?.draft_attachment_id || null,
              }
            : {}),
          evidence_kind: normalizeEvidenceKind(attachment?.evidence_kind),
          nombre: attachment?.nombre || null,
          mime_type: attachment?.mime_type || null,
          tipo: attachment?.tipo || "EVIDENCIA",
        })),
      };
    } else {
      const raw = String(getTaskJsonText(task) ?? "").trim();
      if (raw) {
        try {
          valor_json = JSON.parse(raw);
        } catch {
          throw new Error(`La tarea ${getTaskLabelForTask(task)} requiere un JSON válido.`);
        }
      }
    }
  }

  if (options?.enforceRequiredCapture && isTaskRequired(task) && !validateTaskValue(task)) {
    throw new Error(`Completa la captura obligatoria de la tarea ${taskLabel}.`);
  }

  if (isAdditional && !activityName) {
    throw new Error("Toda tarea adicional debe incluir un nombre.");
  }

  return {
    plan_id: task.plan_id,
    ...(isAdditional
      ? {
          es_adicional: true,
          actividad_adicional: activityName,
          field_type: fieldType,
          required,
          task_meta: {
            ...(task?.task_meta || {}),
            field_type: fieldType,
            required,
            es_adicional: true,
            actividad: activityName,
          },
        }
      : {
          tarea_id: task.tarea_id,
        }),
    valor_boolean,
    valor_numeric,
    valor_text,
    valor_json,
    responsables: toResponsiblesPayload(responsibles),
    observacion: String(task.observacion ?? "").trim() || null,
  };
}

function buildDraftAttachmentPersistencePayload(attachment: any) {
  return {
    temp_id: String(attachment?.id || "").trim() || null,
    tipo: attachment?.tipo || "EVIDENCIA",
    nombre: attachment?.nombre || "",
    contenido_base64: attachment?.contenido_base64 || "",
    mime_type: attachment?.mime_type || null,
    meta: attachment?.meta || null,
  };
}

/** Cabecera del proyecto que viaja dentro de `valor_json`. */
function buildProjectValorJsonPayload() {
  if (!isProjectMode.value) return {};
  return {
    proyecto: {
      empresa: String(headerForm.proyecto_empresa || "").trim(),
      objetivo_general: String(headerForm.proyecto_objetivo_general || "").trim(),
      objetivos_especificos: headerForm.proyecto_objetivos_especificos
        .map((item: string) => String(item || "").trim())
        .filter(Boolean),
      metodologia: String(headerForm.proyecto_metodologia || "").trim(),
      alcance: headerForm.proyecto_alcance
        .map((item: string) => String(item || "").trim())
        .filter(Boolean),
    },
  };
}

/** Sitios y personal del proyecto, que viven en tablas propias. */
function buildProjectHeaderPayload() {
  if (!isProjectMode.value) return {};
  return {
    proyecto_ubicacion_ids: resolveProjectLocationIds(),
    proyecto_bodega_ids: [...headerForm.proyecto_bodega_ids],
    proyecto_personal: projectPersonnelRows.value
      .filter((row) => String(row.rol || "").trim())
      .map((row, index) => ({
        orden: index + 1,
        rol: String(row.rol).trim(),
        nombre: String(row.nombre || "").trim() || null,
        dias_laborados: Number(row.dias_laborados) || 0,
        location_id: row.location_id || null,
        valor_dia: Number(row.valor_dia) || 0,
        fecha: String(row.fecha || "").trim() || null,
        observacion: String(row.observacion || "").trim() || null,
      })),
  };
}

/** Mensaje de rechazo del formulario de proyecto, o `null` si esta completo. */
function validateProjectHeader(): string | null {
  if (!isProjectMode.value) return null;
  if (!String(headerForm.proyecto_sucursal_id || "").trim()) {
    return "Debes seleccionar la sucursal donde se ejecuta el proyecto.";
  }
  // Una OT guardada antes de esta regla se sigue editando sin proyecto.
  if (!editingId.value && !String(headerForm.equipment_id || "").trim()) {
    return "Debes seleccionar el proyecto al que pertenece la OT. Elige primero la sucursal.";
  }
  if (!resolveProjectLocationIds().length && !headerForm.proyecto_bodega_ids.length) {
    return "Debes indicar al menos una bodega de la sucursal donde se ejecuta el proyecto.";
  }
  if (!String(headerForm.proyecto_objetivo_general || "").trim()) {
    return "Objetivo general es obligatorio.";
  }
  if (!String(headerForm.proyecto_metodologia || "").trim()) {
    return "Metodología aplicable es obligatoria.";
  }
  const personalIncompleto = projectPersonnelRows.value.some(
    (row) =>
      !String(row.rol || "").trim() &&
      (String(row.nombre || "").trim() ||
        String(row.dias_laborados || "").trim() ||
        String(row.valor_dia || "").trim()),
  );
  if (personalIncompleto) {
    return "Cada persona contratada debe tener un cargo.";
  }
  return null;
}

function buildWorkOrderSaveBundlePayload() {
  const { generatedTitle, generatedType } = buildAutoHeaderValues();
  const consumoLines = collectConsumoLines();

  const payload: Record<string, any> = {
    header: {
      code: headerForm.code || null,
      type: generatedType,
      title: generatedTitle,
      description: String(headerForm.description || "").trim() || null,
      equipment_id: headerForm.equipment_id || null,
      equipo_componente_id: getHeaderComponentIds()[0] || null,
      equipo_componente_ids: getHeaderComponentIds(),
      maintenance_kind: headerForm.maintenance_kind || null,
      is_emergency: Boolean(headerForm.is_emergency),
      is_overhaul: isProjectMode.value && Boolean(headerForm.is_overhaul),
      emergency_reason: headerForm.is_emergency ? (headerForm.emergency_reason || null) : null,
      ...(headerForm.is_emergency
        ? {
            hora_inicio: toApiDateTime(headerForm.hora_inicio),
            hora_fin: toApiDateTime(headerForm.hora_fin),
          }
        : {}),
      status_workflow: normalizedWorkflow.value,
      plan_id: headerForm.plan_id || null,
      procedimiento_id: headerForm.procedimiento_id || null,
      blocked_by_work_order_id: headerForm.blocked_by_work_order_id || null,
      blocked_reason: headerForm.blocked_reason || null,
      ...buildProjectHeaderPayload(),
      valor_json: {
        causa: headerForm.causa || "",
        accion: headerForm.accion || "",
        prevencion: headerForm.prevencion || "",
        horas_a_realizar: resolvedHorasARealizar.value,
        observacion_menor_uso_reserva: headerForm.close_shortfall_reason || "",
        ...buildProgramacionDatePayload(),
        ...buildProjectValorJsonPayload(),
      },
    },
  };

  const draftAttachments = attachmentRows.value
    .filter((row) => row?._isDraft)
    .map((row) => buildDraftAttachmentPersistencePayload(row));
  if (draftAttachments.length) {
    payload.adjuntos_nuevos = draftAttachments;
  }

  const editedTasks = taskRows.value
    .filter((row) => !row?._isDraft && row?._dirty)
    .map((row) => ({
      id: row.id,
      ...buildTaskPersistencePayload(row, {
        preserveDraftAttachmentRefs: true,
        enforceRequiredCapture: requiresMandatoryTaskCaptureForCurrentSave.value,
      }),
    }));
  if (editedTasks.length) {
    payload.tareas_editadas = editedTasks;
  }

  const newTasks = taskRows.value
    .filter((row) => row?._isDraft)
    .map((row) =>
      buildTaskPersistencePayload(row, {
        preserveDraftAttachmentRefs: true,
        enforceRequiredCapture: requiresMandatoryTaskCaptureForCurrentSave.value,
      }),
    );
  if (newTasks.length) {
    payload.tareas_nuevas = newTasks;
  }

  if (consumoLines.length) {
    payload.consumos_pendientes = consumoLines.map(toConsumoPayload);
  }

  return payload;
}

function applySavedWorkOrderState(savedHeader: any) {
  currentWorkOrderRecord.value = savedHeader;
  const savedValorJson = parseValorJson(savedHeader?.valor_json);
  const assignedId = savedHeader?.id ?? savedHeader?._raw?.id ?? null;
  const assignedCode = String(savedHeader?.code || "").trim();
  if (assignedId) {
    editingId.value = assignedId;
  }
  if (assignedCode) {
    headerForm.code = assignedCode;
  }
  headerForm.status_workflow = normalizeWorkflowStatus(
    savedHeader?.status_workflow ?? headerForm.status_workflow,
  );
  headerForm.plan_id = savedHeader?.plan_id ?? headerForm.plan_id;
  headerForm.procedimiento_id = savedHeader?.procedimiento_id ?? headerForm.procedimiento_id;
  headerForm.equipo_componente_ids = Array.isArray(savedHeader?.equipo_componente_ids)
    ? normalizeEquipmentComponentIds(savedHeader.equipo_componente_ids)
    : normalizeEquipmentComponentIds(savedHeader?.equipo_componente_id ?? headerForm.equipo_componente_ids);
  const savedHasComponentData =
    (Array.isArray(savedHeader?.equipo_componentes) && savedHeader.equipo_componentes.length > 0)
    || (Array.isArray(savedHeader?.equipo_componente_ids) && savedHeader.equipo_componente_ids.length > 0)
    || !!savedHeader?.equipo_componente_id;
  headerForm.equipo_componentes = savedHasComponentData
    ? getWorkOrderComponentSnapshots(savedHeader)
    : headerForm.equipo_componentes;
  headerForm.alerta_id = savedHeader?.alerta_id ?? headerForm.alerta_id;
  headerForm.is_emergency = parseBooleanFlag(savedHeader?.is_emergency ?? headerForm.is_emergency);
  headerForm.is_overhaul = parseBooleanFlag(savedHeader?.is_overhaul ?? headerForm.is_overhaul);
  headerForm.emergency_reason = headerForm.is_emergency ? String(savedHeader?.emergency_reason || "") : "";
  headerForm.hora_inicio = headerForm.is_emergency
    ? formatDateTimeForInput(savedHeader?.hora_inicio)
    : "";
  headerForm.hora_fin = headerForm.is_emergency
    ? formatDateTimeForInput(savedHeader?.hora_fin)
    : "";
  headerForm.blocked_by_work_order_id = savedHeader?.blocked_by_work_order_id ?? headerForm.blocked_by_work_order_id;
  headerForm.blocked_reason = savedHeader?.blocked_reason ?? headerForm.blocked_reason;
  headerForm.horometro_actual = formatHorometerForInput(
    savedHeader?.horometro_actual ?? savedValorJson?.horometro_actual,
  );
  headerForm.horas_a_realizar = toEditableNumber(
    savedHeader?.horas_a_realizar ??
      savedValorJson?.horas_a_realizar ??
      savedValorJson?.horas_plantilla,
  );
  headerForm.fecha_programacion = toEditableDateOnly(
    savedValorJson?.fecha_programacion ?? savedHeader?.linked_programacion_fecha,
  );
  taskForm.plan_id = headerForm.plan_id || "";
}

function resolveWorkOrderSaveErrorMessage(error: any) {
  if (uncertainWrite(error)) return "Se interrumpió la conexión. Conservamos el borrador. Verifica el estado antes de volver a guardar.";
  const status = Number(error?.response?.status || 0);
  const rawMessage = String(error?.response?.data?.message || error?.message || "").trim();

  if (
    status === 413 ||
    /request too large|payload too large|entity too large/i.test(rawMessage)
  ) {
    return "Hubo un error al guardar la orden de trabajo. El contenido enviado supera el tamaño permitido.";
  }

  if ((status === 400 || status === 404 || status === 409) && rawMessage) {
    return `Hubo un error al guardar la orden de trabajo: ${rawMessage}`;
  }

  if (rawMessage && !/internal server error/i.test(rawMessage)) {
    return `Hubo un error al guardar la orden de trabajo: ${rawMessage}`;
  }

  return "Hubo un error al guardar la orden de trabajo. No se aplicaron cambios.";
}

function validateTaskRowsForSave(options?: { enforceRequiredCapture?: boolean }) {
  if (options?.enforceRequiredCapture && !validateClosureResponsibles()) return false;
  for (const row of taskRows.value) {
    try {
      buildTaskPersistencePayload(row, options);
    } catch (error: any) {
      ui.error(error?.message || "Revisa la captura de tareas antes de guardar.");
      return false;
    }
  }
  return true;
}

function validateClosureResponsibles() {
  if (taskRows.value.some((task) => getTaskResponsibles(task).length > 0)) return true;
  ui.error("Asigna al menos un responsable en las tareas de la OT antes de finalizarla.");
  tab.value = "tareas";
  return false;
}

function resolveNextLocalTaskOrder() {
  return (
    taskRows.value.reduce((maxOrder: number, row: any) => {
      const current = Number(row?.orden ?? row?.orden_visual ?? 0);
      return Number.isFinite(current) && current > maxOrder ? current : maxOrder;
    }, 0) + 1
  );
}

function addCustomTask() {
  if (isReadOnlyWorkflow.value) {
    ui.error(readOnlyWorkflowMessage());
    return;
  }
  const planId = String(headerForm.plan_id || taskForm.plan_id || selectedProcedure.value?.plan_id || "").trim();
  if (!planId) {
    ui.error("Debes seleccionar primero una plantilla o plan operativo para agregar tareas.");
    return;
  }

  const nextOrder = resolveNextLocalTaskOrder();
  taskRows.value.push({
    id: `draft-task-custom-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    plan_id: planId,
    tarea_id: "",
    es_adicional: true,
    actividad: "",
    actividad_adicional: "",
    field_type: "BOOLEAN",
    required: false,
    task_meta: {
      field_type: "BOOLEAN",
      required: false,
      es_adicional: true,
    },
    orden: nextOrder,
    orden_visual: nextOrder,
    observacion: null,
    valor_boolean: false,
    valor_numeric: null,
    valor_text: "",
    valor_json: null,
    responsables: getTaskDefaultResponsibles(),
    _json_text: "",
    _dirty: true,
    _isDraft: true,
    _raw: null,
  });
  ui.success("Tarea adicional agregada.");
}

async function syncChecklistFromTemplate(showToast = true) {
  const selectedProcedurePlanId = String(selectedProcedure.value?.plan_id || "");
  const planId = String(headerForm.plan_id || taskForm.plan_id || selectedProcedurePlanId || "");
  if (!planId) return;

  headerForm.plan_id = planId;
  taskForm.plan_id = planId;
  await loadTaskOptionsByPlan(planId);
  const definitions = planTaskCatalogByPlan.value[planId] ?? [];
  if (!definitions.length) return;

  const existingTaskIds = new Set(
    taskRows.value.map((row: any) => String(row?.tarea_id || "")).filter(Boolean),
  );

  const drafts = definitions
    .filter((definition: any) => !existingTaskIds.has(String(definition?.id || "")))
    .map((definition: any) => ({
      id: `draft-task-${Date.now()}-${String(definition?.id || "").slice(0, 8)}`,
      plan_id: planId,
      tarea_id: definition.id,
      field_type: definition.field_type,
      required: definition.required,
      observacion: taskForm.observacion || null,
      plan_label: getSelectedPlanLabel(planId),
      tarea_label: normalizeTask(definition).title,
      task_meta: definition.meta ?? {},
      valor_boolean: normalizeTaskFieldType(definition.field_type) === "BOOLEAN" ? false : null,
      valor_numeric: null,
      valor_text: "",
      valor_json:
        normalizeTaskFieldType(definition.field_type) === "JSON"
          ? {
              evidencias_requeridas: Array.isArray(definition?.meta?.evidencias_requeridas)
                ? definition.meta.evidencias_requeridas.map((value: unknown) => normalizeEvidenceKind(value))
                : [],
              adjuntos: [],
            }
          : null,
      responsables: getTaskDefaultResponsibles(),
      _json_text:
        normalizeTaskFieldType(definition.field_type) === "JSON"
          ? JSON.stringify(
              {
                adjuntos: [],
                evidencias_requeridas: Array.isArray(definition?.meta?.evidencias_requeridas)
                  ? definition.meta.evidencias_requeridas.map((value: unknown) => normalizeEvidenceKind(value))
                  : [],
              },
              null,
              2,
            )
          : "",
      _isDraft: true,
      _raw: null,
    }));

  if (drafts.length) {
    taskRows.value = [...drafts, ...taskRows.value];
    taskForm.observacion = "";
    if (showToast) ui.success("Checklist sincronizado desde la plantilla.");
  } else if (showToast) {
    ui.open("El checklist de la plantilla ya estaba cargado.", "info", 3500);
  }
}

const selectedProcedure = computed(
  () =>
    procedureCatalog.value.find(
      (item: any) => String(item?.id || "") === String(headerForm.procedimiento_id || ""),
    ) ?? null,
);

const selectedProcedureWarehouseId = computed(() =>
  String(selectedProcedure.value?.bodega_id || "").trim(),
);

const selectedProcedureWarehouseLabel = computed(() => {
  const warehouseId = selectedProcedureWarehouseId.value;
  if (!warehouseId) return "";
  return (
    warehouseNameMap.value[warehouseId] ||
    String(selectedProcedure.value?.bodega_label || "").trim() ||
    warehouseId
  );
});

const effectiveConsumoWarehouseId = computed(() =>
  selectedProcedureWarehouseId.value || String(consumoForm.bodega_id || "").trim(),
);

const consumoCostReference = useInventoryCostReference({
  productId: () => consumoForm.producto_id,
  warehouseId: () => effectiveConsumoWarehouseId.value,
  enabled: () => canViewCosts.value,
});
watch(consumoCostReference.cost, value => { consumoForm.costo_unitario = value == null ? "" : String(value); });

const selectedEquipmentRecord = computed(
  () =>
    equipmentCatalogRows.value.find(
      (item: any) => String(item?.id || "") === String(headerForm.equipment_id || ""),
    ) ?? null,
);

const resolvedHorasARealizar = computed(() => {
  const explicit = parseNullableNumber(headerForm.horas_a_realizar);
  if (explicit != null) return Number(explicit.toFixed(2));
  const fromProcedure = parseNullableNumber(selectedProcedure.value?.frecuencia_horas);
  return fromProcedure != null ? Number(fromProcedure.toFixed(2)) : null;
});

/**
 * Lectura histórica de la OT anterior. La lectura actual se captura una sola
 * vez cuando esta OT inicia y permanece independiente del contador del equipo.
 */
const resolvedHorometroAnterior = computed(() => {
  if (isProjectMode.value) return null;
  const audit = currentWorkOrderAudit.value ?? {};
  const valorJson = parseValorJson(audit?.valor_json);
  const stored = parseNullableNumber(
    audit?.horometro_anterior ?? valorJson?.horometro_anterior,
  );
  return stored;
});

const resolvedHorometroActual = computed(() => {
  // La OT de Proyecto lleva un proyecto, no una maquina: no hay lectura que
  // registrar, ni siquiera la del proyecto asociado.
  if (isProjectMode.value) return null;
  const audit = currentWorkOrderAudit.value;
  const persistedSnapshot = editingId.value ? parseNullableNumber(audit?.horometro_actual ?? parseValorJson(audit?.valor_json)?.horometro_actual) : null;
  if (persistedSnapshot != null) return persistedSnapshot;
  const fromEquipment = parseNullableNumber(selectedEquipmentRecord.value?.horometro_actual);
  return fromEquipment;
});

const resolvedHorasARealizarLabel = computed(() =>
  resolvedHorasARealizar.value != null
    ? formatHoursDurationLabel(resolvedHorasARealizar.value)
    : "Sin horas configuradas",
);

function syncWorkOrderHorometerFields(options?: { preserveCurrent?: boolean }) {
  const persistedHours = options?.preserveCurrent && editingId.value
    ? parseNullableNumber(headerForm.horas_a_realizar)
    : null;
  const procedureHours = parseNullableNumber(selectedProcedure.value?.frecuencia_horas);
  const persistedHorometer = options?.preserveCurrent
    ? parseNullableNumber(headerForm.horometro_actual)
    : null;
  // El proyecto asociado a una OT de Proyecto no aporta horometro.
  const equipmentHorometer = isProjectMode.value
    ? null
    : parseNullableNumber(selectedEquipmentRecord.value?.horometro_actual);
  headerForm.horometro_actual = formatHorometerForInput(
    persistedHorometer ?? equipmentHorometer,
  );
  headerForm.horas_a_realizar = toEditableNumber(persistedHours ?? procedureHours);
}

const selectedProcedureLabel = computed(
  () =>
    selectedProcedure.value?.codigo
      ? `${selectedProcedure.value.codigo} - ${selectedProcedure.value.nombre || selectedProcedure.value.codigo}`
      : selectedProcedure.value?.nombre || "Sin plantilla",
);

const procedureSuggestedMaterialRows = computed(() => {
  const procedureMaterials = Array.isArray(selectedProcedure.value?.materiales_detalle)
    ? selectedProcedure.value.materiales_detalle
    : [];
  const warehouseId = effectiveConsumoWarehouseId.value;

  return procedureMaterials
    .map((material: any, index: number) => {
      const productId = String(material?.id || "").trim();
      if (!productId) return null;

      const matchingReservation = materialReservationRows.value.find(
        (row) =>
          String(row?.producto_id || "").trim() === productId &&
          (!warehouseId || String(row?.bodega_id || "").trim() === warehouseId),
      );
      const loadedStockOption = consumoProductOptions.value.find(
        (option: any) => String(option?.value || "").trim() === productId,
      );
      const productRecord = productCatalogMap.value.get(productId);
      const materialLabel = resolveProductLabel(
        productId,
        String(
          material?.label ||
            buildProductDisplayTitle(productRecord ?? material, { includeCode: false }) ||
            material?.codigo ||
            material?.nombre ||
            productId,
        ).trim(),
      );
      const stockAvailable = parseNullableNumber(
        loadedStockOption?.stock_disponible ?? loadedStockOption?.stock_actual,
      );

      return {
        id: `${warehouseId || "sin-bodega"}-${productId}-${index}`,
        producto_id: productId,
        material_label: materialLabel,
        cantidad_reservada_ot: toPositiveNumber(matchingReservation?.cantidad_reservada),
        stock_disponible_label:
          stockAvailable != null ? formatDecimalValue(stockAvailable) : "Pendiente de consulta",
        estado_label: matchingReservation
          ? "Ya tiene reserva en esta OT"
          : warehouseId
            ? "Listo para solicitar en consumos"
            : "La plantilla no tiene bodega asignada",
      };
    })
    .filter((row: any): row is any => Boolean(row));
});

const selectedEquipmentLabel = computed(() => {
  const historic=currentWorkOrderAudit.value;
  if(historic?.equipment_location_snapshot) return getEquipmentLabel(historic);
  const selected = equipmentOptions.value.find(
    (item: any) => String(item?.value || "") === String(headerForm.equipment_id || ""),
  );
  return selected?.title || String(headerForm.equipment_id || "Sin equipo");
});

const selectedEquipmentComponentLabel = computed(() => {
  const labels = getHeaderComponentLabels();
  return labels.length ? labels.join(" · ") : "Sin compartimiento";
});

const selectedAlertLabel = computed(() => {
  const linkedAlert = currentWorkOrderRecord.value ?? null;
  const linkedLabel = String(linkedAlert?.alerta_label || "").trim();
  if (linkedLabel) return linkedLabel;

  const fallbackLabel = [
    linkedAlert?.alerta_tipo,
    linkedAlert?.alerta_detalle,
    linkedAlert?.alerta_estado,
  ]
    .map((value) => String(value || "").trim())
    .filter(Boolean)
    .join(" · ");
  if (fallbackLabel) return fallbackLabel;

  const alertId = String(linkedAlert?.alerta_id || headerForm.alerta_id || "").trim();
  return alertId ? `Alerta ${alertId}` : "Se generará automáticamente al guardar la OT.";
});

const selectedBlockingOrderLabel = computed(() => {
  const selected = blockingWorkOrderOptions.value.find(
    (item: any) => String(item?.value || "") === String(headerForm.blocked_by_work_order_id || ""),
  );
  return selected?.title || String(headerForm.blocked_by_work_order_id || "");
});

const resolvedEmergencyOrderLabel = computed(() =>
  isProjectMode.value
    ? (headerForm.is_overhaul ? "Orden OVERHAUL" : "Orden normal")
    : (headerForm.is_emergency ? "Orden emergente" : "Orden normal"),
);

const horometerTimelineEntries = computed(() =>
  localHistory.value.filter((item: any) =>
    /hor[oó]metro/i.test(String(item?.note || "")),
  ),
);

const normalizedHorometerTimelineEntries = computed(() =>
  (() => {
    const normalizedMatches = localHistory.value.filter((item: any) =>
      String(item?.note || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .includes("horometro"),
    );
    return normalizedMatches.length ? normalizedMatches : horometerTimelineEntries.value;
  })(),
);

const resolvedOperationalPlanLabel = computed(() => {
  if (headerForm.plan_id) return getSelectedPlanLabel(headerForm.plan_id);
  if (!headerForm.procedimiento_id) return "Se generara al guardar";
  if (selectedProcedure.value?.plan_id) {
    return getSelectedPlanLabel(String(selectedProcedure.value.plan_id));
  }
  return `Se sincroniza desde ${selectedProcedureLabel.value}`;
});

function buildAutoHeaderValues() {
  const referenceLabel = headerForm.procedimiento_id
    ? selectedProcedureLabel.value
    : getSelectedPlanLabel(headerForm.plan_id);
  if (isProjectMode.value) {
    // El titulo de un proyecto es el nombre del proyecto, no el de la plantilla.
    const projectName =
      String(headerForm.title || "").trim() ||
      String(selectedProcedure.value?.nombre || "").trim() ||
      `Proyecto (${referenceLabel})`;
    return { generatedTitle: projectName, generatedType: "PROYECTO" };
  }
  const generatedTitle = `Orden (${referenceLabel})`;
  const generatedType = headerForm.type || "MANTENIMIENTO";
  return { generatedTitle, generatedType };
}

type WorkOrderOutcomeField = "causa" | "accion" | "prevencion";

function requiredWorkOrderOutcomeRule(label: string) {
  return (value: unknown) =>
    Boolean(String(value ?? "").trim()) || `${label} es obligatorio.`;
}

function workOrderOutcomeError(key: WorkOrderOutcomeField, label: string) {
  // Causa / Acción / Prevención son el cierre de una OT de mantenimiento; el
  // formato de proyecto no los tiene.
  if (isProjectMode.value) return [];
  if (!workOrderOutcomeValidationTouched.value) return [];
  return String(headerForm[key] || "").trim()
    ? []
    : [`${label} es obligatorio.`];
}

// Solo las OT de Cebado envían fecha de programación; el backend la exige y con
// ella crea o reprograma la programación vinculada.
function buildProgramacionDatePayload() {
  if (!isCebadoWorkOrder.value) return {};
  return { fecha_programacion: String(headerForm.fecha_programacion || "").trim() || null };
}

function validateRequiredWorkOrderOutcomeFields() {
  workOrderOutcomeValidationTouched.value = true;
  // En una OT de Proyecto los obligatorios son los del formato de proyecto
  // (objetivo general y metodología), que valida `validateProjectHeader`.
  const requiredFields = isProjectMode.value
    ? ([] as ReadonlyArray<{ key: "causa" | "accion" | "prevencion"; label: string }>)
    : ([
        { key: "causa", label: "Causa" },
        { key: "accion", label: "Acción" },
        { key: "prevencion", label: "Prevención" },
      ] as const);

  const missingFields = requiredFields.filter(
    (field) => !String(headerForm[field.key] || "").trim(),
  );

  if (missingFields.length) {
    ui.error("Completa los campos obligatorios resaltados en la cabecera de la OT.");
    return false;
  }

  if (
    requiresProgramacionDate.value &&
    !String(headerForm.fecha_programacion || "").trim()
  ) {
    ui.error(
      "La fecha de programación es obligatoria en las órdenes de trabajo de tipo Cebado.",
    );
    return false;
  }

  if (requiresProgramacionDate.value && hasInvalidPastProgramacionDate()) {
    ui.error(
      "La fecha de programación debe ser hoy o posterior. Una fecha pasada solo se permite si la OT se guarda como emergente.",
    );
    return false;
  }

  return true;
}

function unwrapData<T = any>(payload: T): any {
  if (payload && typeof payload === "object" && "data" in (payload as any)) {
    return (payload as any).data;
  }
  return payload;
}

function hasApiNotImplemented(error: any) {
  const status = Number(error?.response?.status || 0);
  return status === 404 || status === 405 || status === 501;
}

async function safeGetList(url: string, fallbackMessage: string) {
  try {
    const { data } = await api.get(url);
    return asArray(data);
  } catch (e: any) {
    if (hasApiNotImplemented(e)) {
      if (!unsupportedDetailMessages.value.includes(fallbackMessage)) {
        unsupportedDetailMessages.value.push(fallbackMessage);
      }
      return [];
    }
    throw e;
  }
}

const hasActiveListFilters = computed(() =>
  Boolean(
    search.value.trim() ||
      equipmentFilter.value ||
      maintenanceKindFilter.value ||
      dateFromFilter.value ||
      dateToFilter.value ||
      appliedMaintenanceKindFilter.value ||
      appliedEquipmentFilter.value ||
      appliedDateFromFilter.value ||
      appliedDateToFilter.value,
  ),
);

const currentPagedRows = computed(() => {
  const totalRows = rows.value;
  const perPage = Number(tableItemsPerPage.value || 20);
  if (!Number.isFinite(perPage) || perPage <= 0) return totalRows;
  const currentPage = Math.max(Number(tablePage.value || 1), 1);
  const start = (currentPage - 1) * perPage;
  return totalRows.slice(start, start + perPage);
});

function buildIssueDocumentsWorkOrderContext(item: any): MaterialIssueWorkOrderLike {
  const raw = item?._raw ?? item ?? {};
  return {
    code: raw?.code || raw?.codigo || "",
    title: raw?.title || "",
    status_label: isAnnulledWorkOrder(raw)
      ? "Anulada"
      : workflowLabel(raw?.status_workflow),
    equipment_label: getEquipmentLabel(raw),
    equipment_component_label: getEquipmentComponentLabel(raw),
    maintenance_kind_label: getMaintenanceKindLabel(raw?.maintenance_kind),
    created_by_label: resolveUserDisplayLabel(raw?.created_by_label, raw?.created_by_user_id, raw?.created_by),
    created_at: raw?.created_at || "",
    processed_by_label: resolveUserDisplayLabel(raw?.processed_by_label, raw?.processed_by_user_id),
    processed_at: raw?.processed_at || raw?.updated_at || "",
    approved_by_label: resolveUserDisplayLabel(raw?.approved_by_label, raw?.approved_by_user_id, raw?.approved_by),
    approved_at: raw?.approved_at || "",
  };
}

/**
 * Constancia del egreso de bodega (EB) generado por las salidas de material.
 *
 * El EB es un documento del inventario y no viaja dentro del informe de la OT,
 * asi que se pide aparte. Cuando la orden acumula varias salidas, todas van en
 * un solo documento. Confirmar la impresión inicia o reanuda la ejecución.
 */
async function printWorkOrderIssueDocuments(item: any) {
  if (!canIssueMaterials.value) return ui.error("Solo Bodega o Super Administrador pueden confirmar e imprimir el egreso de la OT.");
  const workOrderId = String(item?.id || item?._raw?.id || "").trim();
  if (!workOrderId) {
    ui.error("No se pudo identificar la orden de trabajo del egreso.");
    return;
  }
  const key = workOrderIssueDocumentsKey(item);
  if (exportState[key]) return;
  exportState[key] = true;
  try {
    await ensureCatalogsLoaded();
    const { data } = await confirmOrReadIssue(api, workOrderId);
    const documents = asArray(data) as MaterialIssueDocumentLike[];
    if (!documents.length) {
      // Tambien cae aqui la OT anulada: al anularla sus egresos dejan de estar
      // vigentes y no hay constancia que firmar.
      ui.error("No hay egresos de bodega vigentes para esta orden de trabajo.");
      return;
    }
    await fetchWorkOrders();
    if (String(editingId.value) === workOrderId) {
      // Actualizar solo el estado persistido. Recargar el detalle descartaría
      // las tareas, los adjuntos y los consumos que todavía se están editando.
      const { data: header } = await api.get(`/kpi_maintenance/work-orders/${workOrderId}`);
      if (String(editingId.value) === workOrderId) {
        const changed = hasWorkOrderHeaderChanges();
        currentWorkOrderRecord.value = unwrapData(header);
        headerForm.status_workflow = currentWorkOrderRecord.value.status_workflow;
        if (!changed) syncPersistedWorkOrderHeaderSnapshot();
      }
    }
    const refreshed = records.value.find((row: any) => String(row.id) === workOrderId) || item;
    const workOrder = buildIssueDocumentsWorkOrderContext(refreshed);
    const singleDocument = documents.length === 1 ? documents[0] : null;
    await workOrderPdfPreview.open({
      title: singleDocument
        ? `Egreso de bodega ${singleDocument.numero_documento || ""}`.trim()
        : `Egreso de bodega · Orden ${workOrder.code || "-"}`,
      subtitle: [`Orden ${workOrder.code || "-"}`, workOrder.equipment_label]
        .filter(Boolean)
        .join(" · "),
      fileName: materialIssuePdfFileName(workOrder, documents),
      build: () =>
        buildMaterialIssuePdfBlob(
          workOrder,
          documents,
          auth.user?.nameSurname || auth.user?.nameUser || "Sistema",
          canViewCosts.value,
        ),
    });
  } catch (e: any) {
    ui.error(issueErrorMessage(e));
  } finally {
    exportState[key] = false;
  }
}

async function exportWorkOrderRow(item: any, format: "excel" | "pdf") {
  if (!canAccessWorkOrderReports.value) {
    ui.error("No tienes permisos para generar reportes de órdenes de trabajo.");
    return;
  }
  const key = exportWorkOrderRowKey(item, format);
  exportState[key] = true;
  error.value = null;
  try {
    await ensureCatalogsLoaded();
    const report = await fetchCanonicalWorkOrderReport(String(item?.id || item?._raw?.id), canViewCosts.value);
    if (format === "excel") {
      await openWorkOrderExcelPreview(report);
    } else {
      await openWorkOrderPdfPreview(report);
    }
  } catch (e: any) {
    error.value =
      e?.response?.data?.message || e?.message || "No se pudo generar el informe de la orden.";
  } finally {
    exportState[key] = false;
  }
}

function getAppliedDateRangeLabel() {
  if (appliedDateFromFilter.value && appliedDateToFilter.value) {
    return `${appliedDateFromFilter.value} al ${appliedDateToFilter.value}`;
  }
  if (appliedDateFromFilter.value) {
    return `Desde ${appliedDateFromFilter.value}`;
  }
  if (appliedDateToFilter.value) {
    return `Hasta ${appliedDateToFilter.value}`;
  }
  return "";
}

async function exportListedWorkOrders(format: "excel" | "pdf") {
  if (!canAccessWorkOrderReports.value) {
    ui.error("No tienes permisos para generar reportes de ordenes de trabajo.");
    return;
  }

  // Las órdenes anuladas no forman parte del reporte consolidado.
  const visibleRows = currentPagedRows.value
    .map((item: any) => item?._raw ?? item)
    .filter((item: any) => !isAnnulledWorkOrder(item));
  if (!visibleRows.length) {
    ui.open(
      "No hay órdenes vigentes para exportar; las órdenes anuladas se excluyen del reporte.",
      "info",
      4000,
    );
    return;
  }

  const key = exportListKey(format);
  exportState[key] = true;
  error.value = null;

  try {
    await ensureCatalogsLoaded();
    // Cada orden se exporta como un bloque independiente: una sección en el PDF
    // y una pestaña propia en el Excel.
    const orders: ReportDefinition[] = [];
    for (const row of visibleRows) {
      const id = String(row?.id || row?._raw?.id || "");
      orders.push(await fetchCanonicalWorkOrderReport(id, canViewCosts.value));
    }

    const report = consolidateCanonicalWorkOrderReports(orders, {
      title: isProjectMode.value ? "Informe consolidado de OT Proyecto" : "Informe consolidado de órdenes de trabajo",
      subtitle: getAppliedDateRangeLabel() || "Órdenes vigentes según filtros aplicados (excluye anuladas).",
      fileName: `${isProjectMode.value ? "ot_proyecto" : "ordenes_trabajo"}_${currentDateInputValue()}`,
    });

    if (format === "excel") {
      await openWorkOrderExcelPreview(report);
    } else {
      await openWorkOrderPdfPreview(report);
    }
  } catch (e: any) {
    error.value = e?.response?.data?.message || e?.message || "No se pudo generar el reporte consolidado.";
  } finally {
    exportState[key] = false;
  }
}

async function applyListFilters() {
  const nextDateFrom = String(dateFromFilter.value || "").trim();
  const nextDateTo = String(dateToFilter.value || "").trim();
  if (nextDateFrom && nextDateTo && nextDateFrom > nextDateTo) {
    ui.error("La fecha desde no puede ser mayor que la fecha hasta.");
    return;
  }

  appliedMaintenanceKindFilter.value = String(maintenanceKindFilter.value || "").trim();
  appliedEquipmentFilter.value = String(equipmentFilter.value || "").trim();
  appliedDateFromFilter.value = nextDateFrom;
  appliedDateToFilter.value = nextDateTo;
  tablePage.value = 1;
  await fetchWorkOrders();
}

async function clearListFilters() {
  search.value = "";
  equipmentFilter.value = "";
  maintenanceKindFilter.value = "";
  dateFromFilter.value = "";
  dateToFilter.value = "";
  appliedMaintenanceKindFilter.value = "";
  appliedEquipmentFilter.value = "";
  appliedDateFromFilter.value = "";
  appliedDateToFilter.value = "";
  tablePage.value = 1;
  await fetchWorkOrders();
}

function normalizeTask(item: any) {
  const actividad = item?.actividad ?? item?.nombre ?? item?.id;
  const orden = item?.orden != null ? `${item.orden} - ` : "";
  return { value: item.id, title: `${orden}${actividad}` };
}

async function loadTaskOptionsByPlan(planId: string) {
  if (!planId) {
    taskOptions.value = [];
  equipmentComponentOptions.value = [];
    return;
  }

  loadingTaskOptions.value = true;
  try {
    const { data } = await api.get(`/kpi_maintenance/planes/${planId}/tareas`);
    const rows = asArray(data);
    planTaskCatalogByPlan.value[String(planId)] = rows;
    taskOptions.value = rows.map(normalizeTask);
    taskLabelCacheByPlan.value[String(planId)] = taskOptions.value.reduce((acc: Record<string, string>, task: any) => {
      acc[String(task.value)] = task.title;
      return acc;
    }, {});
  } catch (e: any) {
    taskOptions.value = [];
    ui.error(e?.response?.data?.message || "No se pudieron cargar las tareas del plan.");
  } finally {
    loadingTaskOptions.value = false;
  }
}

async function ensureTaskLabelCacheForRows(rows: any[]) {
  const planIds = [...new Set(rows.map((row) => String(row?.plan_id || "")).filter(Boolean))];
  const pendingPlanIds = planIds.filter((planId) => !taskLabelCacheByPlan.value[planId]);
  await Promise.all(pendingPlanIds.map((planId) => loadTaskOptionsByPlan(planId)));
}

async function fetchWorkOrders() {
  loading.value = true;
  error.value = null;
  try {
    const params: Record<string, string> = {};
    if (isProjectMode.value) {
      params.maintenance_kind = PROJECT_MAINTENANCE_KIND;
    } else if (appliedMaintenanceKindFilter.value) {
      params.maintenance_kind = appliedMaintenanceKindFilter.value;
    }
    if (appliedDateFromFilter.value) {
      params.fecha_desde = appliedDateFromFilter.value;
    }
    if (appliedDateToFilter.value) {
      params.fecha_hasta = appliedDateToFilter.value;
    }
    const { data } = await api.get("/kpi_maintenance/work-orders", { params });
    // Cada menu ve solo lo suyo: las OT de Proyecto no se mezclan con las de
    // mantenimiento ni al reves.
    const fetchedRows = asArray(data).filter((item: any) =>
      isProjectMode.value
        ? isProjectWorkOrderRecord(item)
        : !isProjectWorkOrderRecord(item),
    );
    records.value = canViewAnnulledWorkOrders.value
      ? fetchedRows
      : fetchedRows.filter((item: any) => !isAnnulledWorkOrder(item));
    workOrderCatalogRows.value = records.value;
    if (editingId.value) {
      const refreshed = records.value.find((item: any) => String(item?.id || "") === String(editingId.value || ""));
      if (refreshed) {
        currentWorkOrderRecord.value = refreshed;
      }
    }
  } catch (e: any) {
    error.value = e?.response?.data?.message || "No se pudieron cargar las órdenes de trabajo.";
  } finally {
    loading.value = false;
  }
}

async function loadDetailData() {
  if (!editingId.value) return;
  loadingDetails.value = true;
  unsupportedDetailMessages.value = [];
  try {
    const [headerRes, tasksRes, attachmentsRes, consumosRows, issuesRows, scrapRowsResponse, historyRes] = await Promise.all([
      api.get(`/kpi_maintenance/work-orders/${editingId.value}`),
      api.get(`/kpi_maintenance/work-orders/${editingId.value}/tareas`),
      api.get(`/kpi_maintenance/work-orders/${editingId.value}/adjuntos`),
      safeGetList(`/kpi_maintenance/work-orders/${editingId.value}/consumos`, "El backend actual no expone un listado de consumos por OT; los consumos nuevos sí se registran correctamente, pero al reabrir la OT no podrán consultarse desde esta pantalla."),
      safeGetList(`/kpi_maintenance/work-orders/${editingId.value}/issue-materials`, "El backend actual no expone un listado de salidas de materiales por OT; las emisiones nuevas dependen de la reserva de stock del backend."),
      safeGetList(`/kpi_maintenance/work-orders/${editingId.value}/scrap-materials`, "No se pudo cargar el detalle de materiales enviados a chatarra."),
      safeGetList(`/kpi_maintenance/work-orders/${editingId.value}/history`, "No se pudo cargar el historial de la orden de trabajo."),
    ]);
    currentWorkOrderRecord.value = unwrapData(headerRes.data);
    headerForm.status_workflow = normalizeWorkflowStatus(
      currentWorkOrderRecord.value?.status_workflow ?? headerForm.status_workflow,
    );
    headerForm.alerta_id = currentWorkOrderRecord.value?.alerta_id ?? "";
    headerForm.is_emergency = parseBooleanFlag(currentWorkOrderRecord.value?.is_emergency);
    headerForm.is_overhaul = parseBooleanFlag(currentWorkOrderRecord.value?.is_overhaul);
    headerForm.emergency_reason = headerForm.is_emergency ? String(currentWorkOrderRecord.value?.emergency_reason || "") : "";
    taskRows.value = asArray(tasksRes.data).map((x) => ({
      ...x,
      task_meta:
        x?.task_meta && typeof x.task_meta === "object" && !Array.isArray(x.task_meta)
          ? x.task_meta
          : {},
      responsables: Array.isArray(x?.responsables) ? x.responsables : [],
      _json_text:
        x?.valor_json && typeof x.valor_json === "object"
          ? JSON.stringify(x.valor_json, null, 2)
          : "",
      _dirty: false,
      _raw: null,
    }));
    await ensureTaskLabelCacheForRows(taskRows.value);
    attachmentRows.value = asArray(attachmentsRes.data).map((x) => ({ ...x, _raw: x }));
    localConsumos.value = consumosRows.map((x) => ({ ...x, _raw: x }));
    localIssues.value = issuesRows.map((x) => ({ ...x, total: x.total ?? x.items?.reduce?.((acc: number, it: any) => acc + Number(it.costo_unitario || 0) * Number(it.cantidad || 0), 0) ?? null, _raw: x }));
    localScraps.value = scrapRowsResponse.map((x) => ({ ...x, _raw: x }));
    localHistory.value = historyRes.map((x) => ({ ...x, _raw: x }));
    syncPersistedWorkOrderHeaderSnapshot();
  } catch (e: any) {
    ui.error(e?.response?.data?.message || "No se pudieron cargar los detalles principales de la OT.");
  } finally {
    loadingDetails.value = false;
  }
}

/** "UBI-1 - Patio, UBI-2 - Taller" a partir del detalle que devuelve la API. */
function getProjectSitesLabel(items: unknown) {
  if (!Array.isArray(items) || !items.length) return "—";
  return items
    .map((item: any) => String(item?.label || item?.nombre || item?.id || "").trim())
    .filter(Boolean)
    .join(", ");
}

const rows = computed(() => {
  const q = search.value.trim().toLowerCase();
  const selectedEquipmentId = String(appliedEquipmentFilter.value || "").trim();
  return records.value
    .map((r) => ({
      ...r,
      equipment_label: getEquipmentLabel(r),
      equipment_component_label: getEquipmentComponentLabel(r),
      maintenance_kind_label: getMaintenanceKindLabel(r?.maintenance_kind),
      emergency_label: parseBooleanFlag(r?.is_emergency) ? "Emergente" : "Normal",
      project_order_label: parseBooleanFlag(r?.is_overhaul) ? "OVERHAUL" : "Normal",
      scheduled_program_date: getWorkOrderScheduledProgramDate(r),
      scheduled_program_date_label: getWorkOrderScheduledProgramDateLabel(r),
      operational_date: getWorkOrderOperationalDate(r),
      operational_date_label: getWorkOrderOperationalDateLabel(r),
      proyecto_sucursal_label: getProjectSucursalLabel(r),
      project_open_days_label: formatWorkOrderOpenDays(workOrderOpenDays(r)),
      proyecto_bodegas_label: getProjectSitesLabel(r?.proyecto_bodegas),
      proyecto_personal_count: Array.isArray(r?.proyecto_personal)
        ? r.proyecto_personal.length
        : 0,
      _raw: r,
      _search: JSON.stringify({
        ...r,
        equipment_label: getEquipmentLabel(r),
        equipment_component_label: getEquipmentComponentLabel(r),
        maintenance_kind_label: getMaintenanceKindLabel(r?.maintenance_kind),
        emergency_label: parseBooleanFlag(r?.is_emergency) ? "Emergente" : "Normal",
        project_order_label: parseBooleanFlag(r?.is_overhaul) ? "OVERHAUL" : "Normal",
        scheduled_program_date_label: getWorkOrderScheduledProgramDateLabel(r),
        operational_date_label: getWorkOrderOperationalDateLabel(r),
      }).toLowerCase(),
    }))
    .filter((r) => {
      const rowEquipmentId = String(r.equipment_id || r.equipo_id || "");
      return (
        (!selectedEquipmentId || rowEquipmentId === selectedEquipmentId) &&
        (!q || r._search.includes(q))
      );
    });
});

function toStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => String(item ?? "").trim())
    .filter((item) => item.length > 0);
}

/**
 * Carga en el formulario los valores por defecto de una plantilla de proyecto.
 *
 * Solo la cabecera: empresa, objetivos, metodologia, alcance y los roles a
 * contratar. Los materiales de un proyecto son variables, no vienen de la
 * plantilla y se cargan en la pestana de materiales de la OT.
 */
function applyProjectTemplateDefaults(template: any, options?: { force?: boolean }) {
  if (!template) return;
  const force = options?.force ?? false;
  const setIfEmpty = (key: keyof typeof headerForm, value: string) => {
    if (!value) return;
    if (force || !String(headerForm[key] || "").trim()) {
      (headerForm as any)[key] = value;
    }
  };
  setIfEmpty("proyecto_empresa", String(template.empresa || "").trim());
  setIfEmpty("proyecto_objetivo_general", String(template.objetivo || "").trim());
  setIfEmpty("proyecto_metodologia", String(template.metodologia || "").trim());
  setIfEmpty("title", String(template.nombre || "").trim());

  const objetivos = toStringList(template.objetivos_especificos);
  if (objetivos.length && (force || !headerForm.proyecto_objetivos_especificos.length)) {
    headerForm.proyecto_objetivos_especificos = [...objetivos];
  }
  const alcance = toStringList(template.alcance);
  if (alcance.length && (force || !headerForm.proyecto_alcance.length)) {
    headerForm.proyecto_alcance = [...alcance];
  }

  const personalRequerido = Array.isArray(template.personal_requerido)
    ? template.personal_requerido
    : [];
  if (personalRequerido.length && (force || !projectPersonnelRows.value.length)) {
    const filas: ProjectPersonnelRow[] = [];
    for (const definicion of personalRequerido) {
      const rol = String(definicion?.rol || "").trim();
      if (!rol) continue;
      const cantidad = Math.max(1, Math.trunc(Number(definicion?.cantidad) || 1));
      const valorDia = Number(definicion?.valor_dia);
      const valorDiaTexto = Number.isFinite(valorDia) && valorDia > 0 ? String(valorDia) : "";
      for (let i = 0; i < cantidad; i += 1) {
        filas.push(newProjectPersonnelRow(rol, valorDiaTexto));
      }
    }
    if (filas.length) projectPersonnelRows.value = filas;
  }
}

function resetAllForms() {
  workOrderOutcomeValidationTouched.value = false;
  currentWorkOrderRecord.value = null;
  headerForm.code = "";
  headerForm.type = "MANTENIMIENTO";
  headerForm.title = "";
  headerForm.description = "";
  headerForm.equipment_id = "";
  headerForm.equipo_componente_ids = [];
  headerForm.equipo_componentes = [];
  headerForm.maintenance_kind = defaultMaintenanceKind.value;
  headerForm.fecha_programacion = "";
  headerForm.status_workflow = "PLANNED";
  headerForm.procedimiento_id = "";
  headerForm.plan_id = "";
  headerForm.alerta_id = "";
  headerForm.is_emergency = false;
  headerForm.is_overhaul = false;
  headerForm.emergency_reason = "";
  headerForm.hora_inicio = "";
  headerForm.hora_fin = "";
  headerForm.blocked_by_work_order_id = "";
  headerForm.blocked_reason = "";
  headerForm.causa = "";
  headerForm.accion = "";
  headerForm.prevencion = "";
  headerForm.horometro_actual = "";
  headerForm.horas_a_realizar = "";
  headerForm.proyecto_empresa = "";
  headerForm.proyecto_objetivo_general = "";
  headerForm.proyecto_objetivos_especificos = [];
  headerForm.proyecto_metodologia = "";
  headerForm.proyecto_alcance = [];
  headerForm.proyecto_ubicacion_ids = [];
  headerForm.proyecto_bodega_ids = [];
  headerForm.proyecto_sucursal_id = "";
  projectPersonnelRows.value = [];

  taskForm.plan_id = "";
  taskForm.tarea_id = "";
  taskForm.observacion = "";

  attachmentForm.tipo = "EVIDENCIA";
  attachmentForm.nombre = "";
  attachmentForm.contenido_base64 = "";
  attachmentForm.mime_type = "";
  attachmentPreviewUrl.value = null;

  resetConsumoDraft({ preserveWarehouse: false, clearOptions: true });
  consumoDraftLines.value = [];
  materialIssueLines.value = [];
  materialIssueForm.observacion = "";
  materialIssueDialog.value = false;

  scrapForm.bodega_origen_id = "";
  scrapForm.observacion = "";
  scrapItems.value = [newScrapItem()];
  scrapProductOptions.value = [];
  scrapProductsPage.value = 1;
  scrapProductsTotalPages.value = 1;
  scrapProductsTotal.value = 0;

  taskRows.value = [];
  attachmentRows.value = [];
  localConsumos.value = [];
  localIssues.value = [];
  localScraps.value = [];
  localHistory.value = [];
  persistedHeaderSnapshot.value = "";
  taskOptions.value = [];
  unsupportedDetailMessages.value = [];
  closeTaskResponsiblesDialog();
  tab.value = "tareas";
}

async function openCreate() {
  if (!canCreate.value) return;
  editingId.value = null;
  currentWorkOrderRecord.value = null;
  closingFlow.value = false;
  resetAllForms();
  dialog.value = true;
  await ensureCatalogsLoaded();
  if (isProjectMode.value) {
    await loadProjectEquipment();
  } else if (dialog.value && !editingId.value) {
    headerForm.maintenance_kind = defaultMaintenanceKind.value;
  }
  await assignNextWorkOrderCode();
}

async function openEdit(item: any) {
  if (!canEdit.value) return;
  editingId.value = item.id;
  currentWorkOrderRecord.value = item?._raw ?? item;
  closingFlow.value = false;
  resetAllForms();
  headerForm.code = item.code ?? item.codigo ?? "";
  headerForm.type = item.type ?? item.tipo ?? "";
  headerForm.title = item.title ?? item.titulo ?? "";
  headerForm.description = item.description ?? item.descripcion ?? "";
  headerForm.equipment_id = item.equipment_id ?? "";
  headerForm.equipo_componente_ids = Array.isArray(item.equipo_componente_ids)
    ? normalizeEquipmentComponentIds(item.equipo_componente_ids)
    : normalizeEquipmentComponentIds(item.equipo_componente_id);
  headerForm.equipo_componentes = getWorkOrderComponentSnapshots(item);
  headerForm.maintenance_kind = isProjectMode.value
    ? PROJECT_MAINTENANCE_KIND
    : (item.maintenance_kind ?? "CORRECTIVO");
  const initialWorkflow = normalizeWorkflowStatus(item.status_workflow);
  headerForm.status_workflow = initialWorkflow;
  headerForm.procedimiento_id = item.procedimiento_id ?? "";
  headerForm.plan_id = item.plan_id ?? "";
  taskForm.plan_id = headerForm.plan_id || "";
  headerForm.alerta_id = item.alerta_id ?? "";
  headerForm.is_emergency = parseBooleanFlag(item?.is_emergency);
  headerForm.is_overhaul = parseBooleanFlag(item?.is_overhaul);
  headerForm.emergency_reason = headerForm.is_emergency ? String(item?.emergency_reason || "") : "";
  headerForm.hora_inicio = headerForm.is_emergency
    ? formatDateTimeForInput(item?.hora_inicio)
    : "";
  headerForm.hora_fin = headerForm.is_emergency
    ? formatDateTimeForInput(item?.hora_fin)
    : "";
  headerForm.blocked_by_work_order_id = item.blocked_by_work_order_id ?? "";
  headerForm.blocked_reason = item.blocked_reason ?? "";
  const headerValorJson = parseValorJson(item?.valor_json);
  headerForm.fecha_programacion = toEditableDateOnly(
    headerValorJson?.fecha_programacion ?? item?.linked_programacion_fecha,
  );
  headerForm.causa = headerValorJson?.causa ?? "";
  headerForm.accion = headerValorJson?.accion ?? "";
  headerForm.prevencion = headerValorJson?.prevencion ?? "";
  headerForm.close_shortfall_reason =
    headerValorJson?.observacion_menor_uso_reserva ?? "";
  headerForm.horometro_actual = toEditableNumber(
    item?.horometro_actual ?? headerValorJson?.horometro_actual,
  );
  headerForm.horas_a_realizar = toEditableNumber(
    item?.horas_a_realizar ??
      headerValorJson?.horas_a_realizar ??
      headerValorJson?.horas_plantilla,
  );
  const proyectoGuardado =
    headerValorJson?.proyecto && typeof headerValorJson.proyecto === "object"
      ? (headerValorJson.proyecto as Record<string, any>)
      : {};
  headerForm.proyecto_empresa = String(proyectoGuardado.empresa ?? "");
  headerForm.proyecto_objetivo_general = String(
    proyectoGuardado.objetivo_general ?? "",
  );
  headerForm.proyecto_objetivos_especificos = toStringList(
    proyectoGuardado.objetivos_especificos,
  );
  headerForm.proyecto_metodologia = String(proyectoGuardado.metodologia ?? "");
  headerForm.proyecto_alcance = toStringList(proyectoGuardado.alcance);
  headerForm.proyecto_ubicacion_ids = toStringList(item?.proyecto_ubicacion_ids);
  headerForm.proyecto_bodega_ids = toStringList(item?.proyecto_bodega_ids);
  projectPersonnelRows.value = Array.isArray(item?.proyecto_personal)
    ? item.proyecto_personal.map((row: any) => ({
        rol: String(row?.rol ?? ""),
        nombre: String(row?.nombre ?? ""),
        dias_laborados: toEditableNumber(row?.dias_laborados),
        location_id: String(row?.location_id ?? ""),
        valor_dia: toEditableNumber(row?.valor_dia),
        fecha: toEditableDateOnly(row?.fecha),
        observacion: String(row?.observacion ?? ""),
      }))
    : [];
  dialog.value = true;
  await ensureCatalogsLoaded();
  if (isProjectMode.value) {
    await loadProjectEquipment();
    headerForm.proyecto_sucursal_id = resolveProjectSucursalId(
      headerForm.proyecto_bodega_ids,
      headerForm.proyecto_ubicacion_ids,
      headerForm.equipment_id,
    );
  } else {
    await loadEquipmentComponents(String(headerForm.equipment_id || ""));
    if (
      isOperatorRole.value &&
      !isReadOnlyWorkflow.value &&
      !["CEBADO", "SSA"].includes(normalizeMaintenanceKindValue(headerForm.maintenance_kind))
    ) {
      headerForm.maintenance_kind = operatorMaintenanceKind.value;
    }
  }
  syncWorkOrderHorometerFields({ preserveCurrent: true });
  await loadDetailData();
  if (!isReadOnlyWorkflow.value) {
    await syncChecklistFromTemplate(false);
  }
  ensureTabVisible();
}

function fileToBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const base64 = result.includes(",") ? (result.split(",")[1] ?? "") : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error("No se pudo leer el archivo."));
    reader.readAsDataURL(file);
  });
}

async function openAttachment(item: any) {
  if (item?._isDraft) {
    const draftUrl = item?.preview_url;
    if (draftUrl) {
      window.open(draftUrl, "_blank", "noopener,noreferrer");
    }
    return;
  }
  if (!editingId.value || !item?.id) return;
  try {
    const directUrl = item?.public_page_url || item?.view_url;
    if (directUrl) {
      window.open(directUrl, "_blank", "noopener,noreferrer");
      return;
    }
    const { data } = await api.get(`/kpi_maintenance/work-orders/${editingId.value}/adjuntos/${item.id}`);
    const resolved = unwrapData(data);
    const target = resolved?.public_page_url || resolved?.view_url || resolved?.download_url || resolved?.data_url;
    if (!target) {
      ui.error("No fue posible generar la vista del adjunto.");
      return;
    }
    window.open(target, "_blank", "noopener,noreferrer");
  } catch (e: any) {
    ui.error(e?.response?.data?.message || "No se pudo abrir el adjunto.");
  }
}

async function handleAttachmentFileChange(value: File | File[] | null) {
  const file = Array.isArray(value) ? value[0] : value;
  if (!file) {
    attachmentForm.nombre = "";
    attachmentForm.mime_type = "";
    attachmentForm.contenido_base64 = "";
    attachmentPreviewUrl.value = null;
    return;
  }

  attachmentForm.nombre = file.name;
  attachmentForm.mime_type = file.type || "application/octet-stream";
  try {
    attachmentForm.contenido_base64 = await fileToBase64(file);
    attachmentPreviewUrl.value = URL.createObjectURL(file);
  } catch (e: any) {
    ui.error(e?.message || "No se pudo procesar el archivo.");
  }
}

function openDelete(item: any) {
  if (!canCloseOrVoidWorkOrder(item) || isAnnulledWorkOrder(item)) {
    ui.error(ANNULMENT_PERMISSION_MESSAGE);
    return;
  }
  const row = item?._raw ?? item;
  deletingId.value = item.id;
  deletingCode.value = String(row?.code || "").trim();
  annulmentReason.value = "";
  currentWorkOrderRecord.value = row;
  deleteDialog.value = true;
}

function ensureTabVisible() {
  if (tab.value === "scrap" && !showScrapTab.value) {
    tab.value = showMaterialsTab.value
      ? "materiales"
      : showConsumosTab.value
        ? "consumos"
        : "tareas";
  }
  if (tab.value === "materiales" && !showMaterialsTab.value) {
    tab.value = showConsumosTab.value ? "consumos" : "tareas";
  }
  if (tab.value === "consumos" && !showConsumosTab.value) {
    tab.value = "tareas";
  }
}

function handleWorkflowSelection(value: string) {
  if (value === "ANNULLED") return openDelete(currentWorkOrderRecord.value);
  if (value === "CLOSED") { void prepareClose(); return; }
  if (value === "REVIEW") { void moveToReview(); return; }
}

async function moveToReview() {
  if (!canCloseOrVoidCurrent.value || persistedWorkflow.value !== "IN_PROGRESS" || savingHeader.value) return;
  headerForm.status_workflow = "REVIEW";
  await saveAll();
  if (String(persistedWorkflow.value) !== "REVIEW") headerForm.status_workflow = persistedWorkflow.value;
}

function validateWorkOrderClosure() {
  if (!canCloseOrVoidCurrent.value) {
    ui.error(closeRestrictionText.value || "No tienes permiso para cerrar esta orden de trabajo.");
    return false;
  }
  if (!canFinalizeCurrent.value) {
    ui.error(issuePrintRequiredText);
    return false;
  }
  return true;
}

async function prepareClose() {
  if (isReadOnlyWorkflow.value) {
    ui.error(readOnlyWorkflowMessage());
    return;
  }
  if (!validateWorkOrderClosure() || !validateClosureResponsibles()) return;
  if (workOrderMaterialShortfallRows.value.length && !trimmedShortfallReason.value) {
    shortfallReasonTouched.value = false;
    closeShortfallDialog.value = true;
    return;
  }
  closingFlow.value = true;
  headerForm.status_workflow = "CLOSED";
  tab.value = showMaterialsTab.value ? "materiales" : "consumos";
}

/**
 * Convierte el rechazo del servidor en el cuadro que pide el motivo.
 *
 * Antes solo se veia la alerta con el texto del error y sin ningun sitio donde
 * escribir, asi que habia que adivinar que el motivo se teclea en otra parte.
 * Devuelve `true` cuando se hace cargo del error, para que quien llama no
 * muestre ademas el mensaje suelto.
 */
function handleMaterialShortfallError(
  error: any,
  retry: () => Promise<void> | void,
) {
  const body = error?.response?.data;
  if (body?.code !== MATERIAL_SHORTFALL_REASON_REQUIRED) return false;
  // Con un motivo ya escrito el rechazo es por otra cosa -- pasarse de 500
  // caracteres, por ejemplo -- y ahi lo que hay que mostrar es el mensaje.
  if (String(headerForm.close_shortfall_reason || "").trim()) return false;

  serverShortfallRows.value = Array.isArray(body?.shortfalls)
    ? body.shortfalls
    : [];
  pendingShortfallRetry.value = retry;
  shortfallReasonTouched.value = false;
  closeShortfallDialog.value = true;
  return true;
}

function cancelCloseShortfallReason() {
  closeShortfallDialog.value = false;
  pendingShortfallRetry.value = null;
  serverShortfallRows.value = [];
  shortfallReasonTouched.value = false;
}

async function confirmCloseShortfallReason() {
  if (!validateWorkOrderClosure() || !validateClosureResponsibles()) return;
  const trimmedReason = String(headerForm.close_shortfall_reason || "").trim();
  if (!trimmedReason) {
    ui.error("Debes indicar el motivo del menor uso de material reservado.");
    return;
  }
  headerForm.close_shortfall_reason = trimmedReason;
  closeShortfallDialog.value = false;
  serverShortfallRows.value = [];

  const retry = pendingShortfallRetry.value;
  pendingShortfallRetry.value = null;
  if (retry) {
    // El guardado ya habia arrancado y lo paro el servidor: se reintenta con
    // el motivo puesto, para que el usuario no tenga que volver a pulsar nada.
    await retry();
    return;
  }
  closingFlow.value = true;
  headerForm.status_workflow = "CLOSED";
  tab.value = showMaterialsTab.value ? "materiales" : "consumos";
}

const pendingHeaderWrites = new Map<string, { id: string; snapshot: string }>();
async function saveExistingHeader(id: string, payload: { valor_json: Record<string, unknown> } & object) {
  const path = `/kpi_maintenance/work-orders/${id}`;
  const snapshot = buildWorkOrderHeaderComparableState();
  async function check() {
    const { data } = await api.get(path);
    const current = unwrapData(data);
    if (current?.id !== id) throw new Error("No se pudo verificar el guardado de la OT.");
    const pending = pendingHeaderWrites.get(id);
    if (pending && parseValorJson(current.valor_json)?.header_request_id === pending.id &&
        pending.snapshot === snapshot) return current;
    return null;
  }
  if (pendingHeaderWrites.has(id)) {
    const persisted = await check();
    if (persisted) {
      pendingHeaderWrites.delete(id);
      return persisted;
    }
  }
  const requestId = crypto.randomUUID();
  try {
    const { data } = await api.patch(path, {
      ...payload, valor_json: { ...payload.valor_json, header_request_id: requestId },
    });
    pendingHeaderWrites.delete(id);
    return unwrapData(data);
  } catch (error) {
    if (!uncertainWrite(error)) throw error;
    pendingHeaderWrites.set(id, { id: requestId, snapshot });
    const persisted = await check().catch(() => null);
    if (!persisted) throw error;
    pendingHeaderWrites.delete(id);
    return persisted;
  }
}

async function saveHeader(
  manageLoading = true,
  refreshAfterSave = true,
  showToast = true,
) {
  if (!canPersistHeader.value) return false;
  if (isReadOnlyWorkflow.value) {
    ui.error(readOnlyWorkflowMessage());
    return false;
  }
  if (
    editingId.value &&
    normalizedWorkflow.value === "CLOSED" &&
    persistedWorkflow.value !== "CLOSED" &&
    !validateWorkOrderClosure()
  ) {
    return false;
  }
  if (!isProjectMode.value && !headerForm.equipment_id) {
    ui.error("Equipo es obligatorio.");
    return false;
  }
  if (!headerForm.procedimiento_id && !headerForm.plan_id) {
    ui.error("Debes seleccionar una plantilla para la OT.");
    return false;
  }
  const projectHeaderError = validateProjectHeader();
  if (projectHeaderError) {
    ui.error(projectHeaderError);
    return false;
  }
  if (!headerForm.maintenance_kind) {
    ui.error("Tipo mantenimiento es obligatorio.");
    return false;
  }
  if (!validateRequiredWorkOrderOutcomeFields()) {
    return false;
  }
  if (normalizedWorkflow.value === "CLOSED" && !validateClosureResponsibles()) return false;
  if (!editingId.value && headerForm.is_emergency && !String(headerForm.emergency_reason || "").trim()) {
    ui.error("Debes indicar por que la orden es emergente.");
    return false;
  }
  const emergencyHoursError = validateEmergencyWorkOrderHours();
  if (emergencyHoursError) {
    ui.error(emergencyHoursError);
    return false;
  }
  if (!editingId.value && !headerForm.code) {
    await assignNextWorkOrderCode();
  }

  const { generatedTitle, generatedType } = buildAutoHeaderValues();

  const createPayload = {
    code: headerForm.code || null,
    type: generatedType,
    title: generatedTitle,
    equipment_id: headerForm.equipment_id || null,
    ...buildProjectHeaderPayload(),
    equipo_componente_id: getHeaderComponentIds()[0] || null,
    equipo_componente_ids: getHeaderComponentIds(),
    maintenance_kind: headerForm.maintenance_kind || null,
    is_emergency: Boolean(headerForm.is_emergency),
    is_overhaul: isProjectMode.value && Boolean(headerForm.is_overhaul),
    emergency_reason: headerForm.is_emergency ? (headerForm.emergency_reason || null) : null,
    ...(headerForm.is_emergency
      ? {
          hora_inicio: toApiDateTime(headerForm.hora_inicio),
          hora_fin: toApiDateTime(headerForm.hora_fin),
        }
      : {}),
    status_workflow: normalizedWorkflow.value,
    plan_id: headerForm.plan_id || null,
    procedimiento_id: headerForm.procedimiento_id || null,
    blocked_by_work_order_id: headerForm.blocked_by_work_order_id || null,
    blocked_reason: headerForm.blocked_reason || null,
    valor_json: {
      causa: headerForm.causa || "",
      accion: headerForm.accion || "",
      prevencion: headerForm.prevencion || "",
      horas_a_realizar: resolvedHorasARealizar.value,
      observacion_menor_uso_reserva: headerForm.close_shortfall_reason || "",
      ...buildProgramacionDatePayload(),
      ...buildProjectValorJsonPayload(),
      ...buildWorkOrderAuditPayload(false),
    },
  };

  const updatePayload = {
    maintenance_kind: headerForm.maintenance_kind || null,
    status_workflow: normalizedWorkflow.value,
    procedimiento_id: headerForm.procedimiento_id || null,
    ...buildProjectHeaderPayload(),
    equipo_componente_id: getHeaderComponentIds()[0] || null,
    equipo_componente_ids: getHeaderComponentIds(),
    blocked_by_work_order_id: headerForm.blocked_by_work_order_id || null,
    blocked_reason: headerForm.blocked_reason || null,
    ...(headerForm.is_emergency
      ? {
          hora_inicio: toApiDateTime(headerForm.hora_inicio),
          hora_fin: toApiDateTime(headerForm.hora_fin),
        }
      : {}),
    valor_json: createPayload.valor_json,
  };
  updatePayload.valor_json = {
    ...createPayload.valor_json,
    ...buildWorkOrderAuditPayload(true),
  };

  if (manageLoading) savingHeader.value = true;
  try {
    let savedHeader: any = null;
    if (editingId.value) {
      savedHeader = await saveExistingHeader(String(editingId.value), updatePayload);
      if (showToast) {
        ui.success("Cabecera OT actualizada.");
      }
    } else {
      const requestedCode = String(headerForm.code || "").trim();
      const { data } = await api.post("/kpi_maintenance/work-orders", createPayload);
      const created = unwrapData(data);
      savedHeader = created;
      const createdId = created?.id ?? data?.id ?? data?.data?.id;
      const assignedCode = String((created?.code ?? data?.code ?? data?.data?.code ?? requestedCode) || "").trim();
      const codeWasReassigned = Boolean(created?.code_was_reassigned) || (!!assignedCode && !!requestedCode && assignedCode !== requestedCode);
      if (assignedCode) {
        headerForm.code = assignedCode;
      }
      if (createdId) editingId.value = createdId;
      if (codeWasReassigned && assignedCode) {
        ui.open(`Su número de orden fue actualizado a ${assignedCode}.`, "warning", 5500);
      } else if (showToast) {
        ui.success("Cabecera OT creada.");
      }
    }

    if (savedHeader) {
      applySavedWorkOrderState(savedHeader);
      syncPersistedWorkOrderHeaderSnapshot();
      if (headerForm.plan_id) {
        await loadTaskOptionsByPlan(String(headerForm.plan_id));
      }
    }

    if (refreshAfterSave) {
      await fetchWorkOrders();
      await loadDetailData();
    }
    return true;
  } catch (e: any) {
    if (
      handleMaterialShortfallError(e, () =>
        saveHeader(manageLoading, refreshAfterSave, showToast).then(() => undefined),
      )
    ) {
      return false;
    }
    ui.error(uncertainWrite(e) ? issueErrorMessage(e) :
      e?.response?.data?.message || e?.message || "No se pudo guardar la cabecera de OT.");
    return false;
  } finally {
    if (manageLoading) savingHeader.value = false;
  }
}

function buildWorkOrderHeaderComparableState() {
  return JSON.stringify({
    // El titulo y la descripcion viajan en el guardado y el backend los aplica,
    // pero no estaban en la comparacion: editar solo uno de los dos dejaba la
    // pantalla diciendo "no hay cambios pendientes". En OT de Proyecto el
    // titulo es el nombre del proyecto y se edita a mano, asi que se nota.
    title: String(headerForm.title || "").trim(),
    description: String(headerForm.description || "").trim(),
    maintenance_kind: headerForm.maintenance_kind || null,
    status_workflow: normalizedWorkflow.value,
    procedimiento_id: headerForm.procedimiento_id || null,
    equipo_componente_ids: [...getHeaderComponentIds()].sort(),
    ...buildProjectHeaderPayload(),
    blocked_by_work_order_id: headerForm.blocked_by_work_order_id || null,
    blocked_reason: headerForm.blocked_reason || null,
    ...(headerForm.is_emergency
      ? {
          hora_inicio: toApiDateTime(headerForm.hora_inicio),
          hora_fin: toApiDateTime(headerForm.hora_fin),
        }
      : {}),
    valor_json: {
      causa: headerForm.causa || "",
      accion: headerForm.accion || "",
      prevencion: headerForm.prevencion || "",
      horas_a_realizar: resolvedHorasARealizar.value,
      observacion_menor_uso_reserva: headerForm.close_shortfall_reason || "",
      ...buildProgramacionDatePayload(),
      ...buildProjectValorJsonPayload(),
    },
  });
}

function syncPersistedWorkOrderHeaderSnapshot() {
  persistedHeaderSnapshot.value = editingId.value
    ? buildWorkOrderHeaderComparableState()
    : "";
}

function hasWorkOrderHeaderChanges() {
  if (!editingId.value) return true;
  return buildWorkOrderHeaderComparableState() !== persistedHeaderSnapshot.value;
}


async function saveAll() {
  if (savingHeader.value) return;
  savingHeader.value = true;
  try {
    if (!canPersistHeader.value) return;
    if (isReadOnlyWorkflow.value) {
      ui.error(readOnlyWorkflowMessage());
      return;
    }
    if (
      editingId.value &&
      normalizedWorkflow.value === "CLOSED" &&
      persistedWorkflow.value !== "CLOSED" &&
      !validateWorkOrderClosure()
    ) {
      return;
    }
    if (!isProjectMode.value && !headerForm.equipment_id) {
      ui.error("Equipo es obligatorio.");
      return;
    }
    if (!headerForm.procedimiento_id && !headerForm.plan_id) {
      ui.error("Debes seleccionar una plantilla para la OT.");
      return;
    }
    const projectHeaderError = validateProjectHeader();
    if (projectHeaderError) {
      ui.error(projectHeaderError);
      return;
    }
    if (!headerForm.maintenance_kind) {
      ui.error("Tipo mantenimiento es obligatorio.");
      return;
    }
    if (!editingId.value && headerForm.is_emergency && !String(headerForm.emergency_reason || "").trim()) {
      ui.error("Debes indicar por que la orden es emergente.");
      return;
    }
    const emergencyHoursError = validateEmergencyWorkOrderHours();
    if (emergencyHoursError) {
      ui.error(emergencyHoursError);
      return;
    }
    if (!validateRequiredWorkOrderOutcomeFields()) {
      return;
    }
    if (!editingId.value && !headerForm.code) {
      await assignNextWorkOrderCode();
    }

    await syncChecklistFromTemplate(false);
    if (!validateTaskRowsForSave({
      enforceRequiredCapture: requiresMandatoryTaskCaptureForCurrentSave.value,
    })) {
      return;
    }

    const hasCompleteAttachment = !!(attachmentForm.nombre && attachmentForm.contenido_base64);
    const hasAttachmentDraft = !!(attachmentForm.nombre || attachmentForm.contenido_base64 || attachmentForm.mime_type);
    if (hasAttachmentDraft && !hasCompleteAttachment) {
      ui.error("Para guardar un adjunto debes seleccionar un archivo válido.");
      return;
    }
    if (hasCompleteAttachment) {
      await createAttachment(false);
    }

    if (hasIncompleteConsumoForm()) {
      ui.error("Para registrar un consumo debes completar bodega, material y cantidad.");
      return;
    }
    const pendingConsumoLines = collectConsumoLines();
    if (!editingId.value && !pendingConsumoLines.length) {
      tab.value = "consumos";
      return ui.error("Añade al menos un material en Consumos antes de crear la OT.");
    }

    if (editingId.value) {
      const headerChanged = hasWorkOrderHeaderChanges();
      const hasDraftAttachments = attachmentRows.value.some((row) => row?._isDraft);
      const hasEditedTasks = taskRows.value.some((row) => !row?._isDraft && row?._dirty);
      const hasDraftTasks = taskRows.value.some((row) => row?._isDraft);
      const hasPendingConsumo = pendingConsumoLines.length > 0;
      const hasAnyChange =
        headerChanged ||
        hasDraftAttachments ||
        hasEditedTasks ||
        hasDraftTasks ||
        hasPendingConsumo;

      if (!hasAnyChange) {
        ui.open("No hay cambios pendientes por guardar en esta OT.", "info", 3000);
        return;
      }

      if (headerChanged) {
        const saved = await saveHeader(false, false, false);
        if (!saved) return;
      }
      if (hasDraftAttachments) {
        await persistDraftAttachments(false, true);
      }
      if (hasEditedTasks) {
        await persistEditedTasks(false, true);
      }
      if (hasDraftTasks) {
        await persistDraftTasks(false, true);
      }
      if (hasPendingConsumo) {
        await createConsumos(pendingConsumoLines, {
          refreshAfterSave: false,
          showToast: false,
          throwOnError: true,
        });
      }

      await fetchWorkOrders();
      await loadDetailData();
      if (normalizedWorkflow.value === "CLOSED") {
        closingFlow.value = false;
      }
      ensureTabVisible();
      ui.success(`Orden de trabajo ${headerForm.code || ""} actualizada con exito.`.trim());
      return;
    }

    const payload = buildWorkOrderSaveBundlePayload();
    const response = editingId.value
      ? await api.patch(
          `/kpi_maintenance/work-orders/${editingId.value}/save-bundle`,
          payload,
        )
      : await api.post("/kpi_maintenance/work-orders/save-bundle", payload);
    const { data } = response;
    const savedHeader = unwrapData(data);
    applySavedWorkOrderState(savedHeader);
    if (headerForm.plan_id) {
      await loadTaskOptionsByPlan(String(headerForm.plan_id));
    }

    if (payload.consumos_pendientes?.length) {
      clearConsumoDrafts();
    }
    await fetchWorkOrders();
    await loadDetailData();
    if (normalizedWorkflow.value === "CLOSED") {
      closingFlow.value = false;
    }
    ensureTabVisible();
    ui.success(`Orden de trabajo ${headerForm.code || ""} guardada con exito.`.trim());
  } catch (e: any) {
    if (handleMaterialShortfallError(e, () => saveAll())) {
      return;
    }
    ui.error(resolveWorkOrderSaveErrorMessage(e));
  } finally {
    savingHeader.value = false;
  }
}

async function persistDraftTasks(refreshAfterSave = true, throwOnError = false) {
  if (!editingId.value) return;
  const drafts = taskRows.value.filter((row) => row?._isDraft);
  for (const draft of drafts) {
    try {
      await api.post(
        `/kpi_maintenance/work-orders/${editingId.value}/tareas`,
        buildTaskPersistencePayload(draft, {
          enforceRequiredCapture: requiresMandatoryTaskCaptureForCurrentSave.value,
        }),
      );
    } catch (e: any) {
      const errorMessage =
        e instanceof Error
          ? e.message
          : e?.response?.data?.message || `No se pudo guardar la tarea ${getTaskLabelForTask(draft)}.`;
      if (throwOnError) {
        throw new Error(errorMessage);
      }
      ui.error(errorMessage);
    }
  }
  if (refreshAfterSave && drafts.length) {
    await loadDetailData();
  }
}

async function persistEditedTasks(refreshAfterSave = true, throwOnError = false) {
  const editedRows = taskRows.value.filter((row) => !row?._isDraft && row?._dirty);
  for (const row of editedRows) {
    try {
      await api.patch(
        `/kpi_maintenance/work-orders/tareas/${row.id}`,
        buildTaskPersistencePayload(row, {
          enforceRequiredCapture: requiresMandatoryTaskCaptureForCurrentSave.value,
        }),
      );
      row._dirty = false;
    } catch (e: any) {
      const errorMessage =
        e instanceof Error
          ? e.message
          : e?.response?.data?.message || `No se pudo actualizar la tarea ${row.id}.`;
      if (throwOnError) {
        throw new Error(errorMessage);
      }
      ui.error(errorMessage);
    }
  }
  if (refreshAfterSave && editedRows.length) {
    await loadDetailData();
  }
}

async function persistDraftAttachments(refreshAfterSave = false, throwOnError = false) {
  if (!editingId.value) return;
  const drafts = attachmentRows.value.filter((row) => row?._isDraft);
  for (const draft of drafts) {
    try {
      const { data } = await api.post(`/kpi_maintenance/work-orders/${editingId.value}/adjuntos`, {
        tipo: draft.tipo || "EVIDENCIA",
        nombre: draft.nombre,
        contenido_base64: draft.contenido_base64,
        mime_type: draft.mime_type || null,
        meta: draft.meta || null,
      });
      const savedAttachment = unwrapData(data);
      attachmentRows.value = attachmentRows.value.map((row) =>
        String(row?.id || "") === String(draft.id)
          ? {
              ...savedAttachment,
              meta: savedAttachment?.meta || draft.meta || {},
              _raw: savedAttachment,
            }
          : row,
      );
      replaceDraftAttachmentReferencesInTasks(String(draft.id), savedAttachment);
    } catch (e: any) {
      const errorMessage =
        e?.response?.data?.message || `No se pudo guardar el adjunto ${draft.nombre}.`;
      if (throwOnError) {
        throw new Error(errorMessage);
      }
      ui.error(errorMessage);
    }
  }
  if (refreshAfterSave && drafts.length) {
    await loadDetailData();
  }
}

function replaceDraftAttachmentReferencesInTasks(draftAttachmentId: string, savedAttachment: any) {
  for (const task of taskRows.value) {
    const payload = getTaskJsonObject(task);
    const adjuntos = getTaskEvidenceEntries(task).map((attachment: any) => {
      if (String(attachment?.draft_attachment_id || "") !== draftAttachmentId) return attachment;
      return {
        attachment_id: savedAttachment?.id || null,
        draft_attachment_id: null,
        evidence_kind: normalizeEvidenceKind(
          attachment?.evidence_kind || savedAttachment?.meta?.evidence_kind,
        ),
        nombre: savedAttachment?.nombre || attachment?.nombre || null,
        mime_type: savedAttachment?.meta?.mime_type || attachment?.mime_type || null,
        tipo: savedAttachment?.tipo || attachment?.tipo || "EVIDENCIA",
      };
    });
    const changed = adjuntos.some((attachment: any) => String(attachment?.attachment_id || "") === String(savedAttachment?.id || ""));
    if (changed) {
      setTaskJsonObject(task, {
        ...payload,
        evidencias_requeridas: getTaskEvidenceRequirements(task),
        adjuntos,
      });
    }
  }
}

void saveHeader;
void persistDraftTasks;
void persistEditedTasks;
void persistDraftAttachments;

async function deleteTask(item: any) {
  if (isReadOnlyWorkflow.value) return ui.error(readOnlyWorkflowMessage());
  if (item?._isDraft) {
    taskRows.value = taskRows.value.filter((row) => row.id !== item.id);
    return;
  }
  if (!item?.id) return;
  try {
    await api.delete(`/kpi_maintenance/work-orders/tareas/${item.id}`);
    ui.success("Tarea eliminada.");
    await loadDetailData();
  } catch (e: any) {
    ui.error(e?.response?.data?.message || "No se pudo eliminar la tarea.");
  }
}

async function createAttachment(showToast = true) {
  if (!canManageWorkOrderUploads.value) return ui.error("No tienes permisos para agregar adjuntos a la orden.");
  if (!attachmentForm.nombre || !attachmentForm.contenido_base64) return ui.error("Debes seleccionar un archivo.");

  const draftId = `draft-attachment-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  // Borrador local: el detalle solo se persiste cuando el usuario guarda la OT completa.
  attachmentRows.value.unshift({
    id: draftId,
    tipo: attachmentForm.tipo || "EVIDENCIA",
    nombre: attachmentForm.nombre,
    contenido_base64: attachmentForm.contenido_base64,
    mime_type: attachmentForm.mime_type || null,
    preview_url: attachmentPreviewUrl.value,
    meta: {
      source: "OT_GENERAL",
    },
    _isDraft: true,
    _raw: null,
  });
  attachmentForm.tipo = "EVIDENCIA";
  attachmentForm.nombre = "";
  attachmentForm.contenido_base64 = "";
  attachmentForm.mime_type = "";
  attachmentPreviewUrl.value = null;
  if (showToast) ui.success("Adjunto agregado.");
}

async function deleteAttachment(item: any) {
  if (!canManageWorkOrderUploads.value) return ui.error("No tienes permisos para eliminar adjuntos de la orden.");
  if (item?._isDraft) {
    unlinkAttachmentFromTaskEvidence(null, String(item?.id || ""));
    attachmentRows.value = attachmentRows.value.filter((row) => row.id !== item.id);
    return;
  }
  if (!editingId.value || !item?.id) return;
  try {
    await api.delete(`/kpi_maintenance/work-orders/${editingId.value}/adjuntos/${item.id}`);
    unlinkAttachmentFromTaskEvidence(String(item.id), null);
    ui.success("Adjunto eliminado.");
    await loadDetailData();
  } catch (e: any) {
    ui.error(e?.response?.data?.message || "No se pudo eliminar el adjunto.");
  }
}

async function reserveMaterials() {
  if (!canCreateConsumo.value) {
    return ui.error(
      "Las reservas de materiales solo se pueden registrar mientras la orden está en Planificación o En proceso.",
    );
  }
  if (hasIncompleteConsumoForm()) {
    return ui.error("Completa bodega, material y cantidad de la fila, o límpiala, antes de reservar.");
  }
  const lines = collectConsumoLines();
  if (!lines.length) {
    return ui.error("Agrega al menos un material con su cantidad para reservar.");
  }
  if (!editingId.value) {
    return saveAll();
  }
  return createConsumos(lines);
}

async function createConsumos(
  lines: any[],
  options?: {
    refreshAfterSave?: boolean;
    showToast?: boolean;
    throwOnError?: boolean;
  },
) {
  if (!canCreateConsumo.value) {
    return ui.error(
      "Las reservas de materiales solo se pueden registrar mientras la orden está en Planificación o En proceso.",
    );
  }
  if (!editingId.value) return ui.error("Guarda primero la cabecera de la OT para registrar consumos.");
  if (!lines.length || reservingConsumos.value) return;
  const refreshAfterSave = options?.refreshAfterSave ?? true;
  const showToast = options?.showToast ?? true;
  const throwOnError = options?.throwOnError ?? false;

  reservingConsumos.value = true;
  try {
    await api.post(`/kpi_maintenance/work-orders/${editingId.value}/consumos/batch`, {
      items: lines.map(toConsumoPayload),
    });
    clearConsumoDrafts();
    if (refreshAfterSave) {
      await loadDetailData();
    }
    if (showToast) {
      ui.success(
        lines.length === 1
          ? "Material reservado."
          : `${lines.length} materiales reservados.`,
      );
    }
  } catch (e: any) {
    const errorMessage =
      e?.response?.data?.message || "No se pudo registrar el consumo.";
    if (throwOnError) {
      throw new Error(errorMessage);
    }
    ui.error(errorMessage);
  } finally {
    reservingConsumos.value = false;
  }
}

function openConsumoEditor(item: any, add: boolean) {
  const actions = actionsForConsumo(item);
  if (!item?.id || !(add ? actions.add : actions.edit)) return;
  Object.assign(consumoEditor, {
    open: true,
    id: String(item.id),
    producto: item.producto_label || item.producto_nombre || item.producto_id,
    add,
    previous: Number(item.cantidad),
    reserved: Number(item.cantidad_reservada),
    issued: Number(item.cantidad_emitida),
    cantidad: add ? "" : String(Number(item.cantidad)),
    observacion: String(item.observacion ?? ""),
  });
}

async function saveConsumoEdit() {
  if (!canEditExistingConsumos.value || consumoEditor.saving) return;
  const cantidad = requestedQuantity.value;
  if (cantidad === null) {
    return ui.error("Ingresa una cantidad positiva con hasta seis decimales.");
  }
  if (!canSaveConsumo.value) return;
  consumoEditor.saving = true;
  try {
    await api.patch(`/kpi_maintenance/work-orders/${editingId.value}/consumos/${consumoEditor.id}`, {
      cantidad,
      cantidad_anterior: consumoEditor.previous,
      ...(consumoEditor.issued > 0 ? {} : { observacion: consumoEditor.observacion.trim() }),
    });
    consumoEditor.open = false;
    await loadDetailData();
    ui.success("Consumo actualizado.");
  } catch (error: any) {
    ui.error(error?.response?.data?.message || "No se pudo editar el consumo.");
  } finally {
    consumoEditor.saving = false;
  }
}

async function removeConsumo(item: any) {
  if (!actionsForConsumo(item).remove) return;
  if (!editingId.value || !item?.id || removingConsumoId.value) return;
  const rowQuantity = toPositiveNumber(item?.cantidad);
  const message = `¿Quitar la solicitud de ${formatDecimalValue(rowQuantity)} para ${item?.producto_label || "este material"} y liberar su reserva?`;
  if (!window.confirm(message)) return;

  removingConsumoId.value = String(item.id);
  try {
    await api.delete(`/kpi_maintenance/work-orders/${editingId.value}/consumos/${item.id}`);
    ui.success("Consumo eliminado y reserva liberada.");
    await loadDetailData();
  } catch (e: any) {
    ui.error(e?.response?.data?.message || "No se pudo modificar el consumo.");
  } finally {
    removingConsumoId.value = "";
  }
}

function issueLineRequiresCondition(line: any) {
  return targetManagesUsedStock(line) && !usesCriticalStockFallback(line);
}

function issueLineStockHint(line: any) {
  if (usesCriticalStockFallback(line)) {
    return `Stock crítico disponible: ${formatDecimalValue(toPositiveNumber(line?.stock_critico))}`;
  }
  if (targetManagesUsedStock(line)) {
    return `Disponible: nuevo ${formatDecimalValue(toPositiveNumber(line?.stock_nuevo))} · usado ${formatDecimalValue(toPositiveNumber(line?.stock_usado))}`;
  }
  return `Disponible: ${formatDecimalValue(issueConditionAvailable(line, "NUEVO"))}`;
}

function openMaterialIssueDialog(item?: any) {
  if (!canRegisterRealIssue.value) {
    ui.error(
      equipmentExecutionBlocker.value
        ? `El equipo tiene la OT ${equipmentExecutionBlocker.value.code} en ejecución.`
        : "Registra la salida de materiales durante la planificación, antes de imprimir el egreso.",
    );
    return;
  }
  const rows = item ? [item] : pendingMaterialReservationRows.value;
  if (!rows.length) {
    ui.error("No hay materiales con reserva pendiente para registrar la salida.");
    return;
  }
  materialIssueLines.value = rows.map((row: any) => ({
    ...row,
    key: String(row?.id || `${row?.bodega_id}|${row?.producto_id}`),
    cantidad: "",
    condicion_material: usesCriticalStockFallback(row)
      ? "CRITICO"
      : targetManagesUsedStock(row)
        ? ""
        : "NUEVO",
  }));
  materialIssueForm.observacion = "";
  materialIssueDialog.value = true;
}

function closeMaterialIssueDialog() {
  materialIssueDialog.value = false;
  materialIssueLines.value = [];
  materialIssueForm.observacion = "";
}

async function submitMaterialIssue() {
  if (issuingMaterials.value) return;
  if (isReadOnlyWorkflow.value) return ui.error(readOnlyWorkflowMessage());
  if (!canRegisterRealIssue.value) {
    return ui.error(
      equipmentExecutionBlocker.value
        ? `El equipo tiene la OT ${equipmentExecutionBlocker.value.code} en ejecución.`
        : "Las salidas de materiales se registran en Planificada o En revisión por Bodega o Super Administrador.",
    );
  }
  if (!editingId.value) {
    return ui.error("Guarda primero la cabecera de la OT para registrar salida de materiales.");
  }
  const filledLines = materialIssueLines.value.filter(
    (line: any) => String(line?.cantidad ?? "").trim() !== "",
  );
  if (!filledLines.length) {
    return ui.error("Indica la cantidad de salida de al menos un material.");
  }

  const items: Array<Record<string, unknown>> = [];
  for (const line of filledLines) {
    const label = line?.producto_label || "el material";
    if (!line?.producto_id || !line?.bodega_id) {
      return ui.error(`No se encontró la reserva de ${label}.`);
    }
    const quantity = Number(line.cantidad);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      return ui.error(`La cantidad de salida de ${label} debe ser mayor a 0.`);
    }
    const pending = toPositiveNumber(line?.cantidad_pendiente);
    if (quantity > pending) {
      return ui.error(
        `La salida de ${label} no puede superar lo reservado pendiente (${formatDecimalValue(pending)}).`,
      );
    }
    const criticalFallback = usesCriticalStockFallback(line);
    const conditionRequired = issueLineRequiresCondition(line);
    if (conditionRequired && !String(line?.condicion_material || "").trim()) {
      return ui.error(`Selecciona si la salida de ${label} es material nuevo o usado.`);
    }
    const condition = criticalFallback
      ? "CRITICO"
      : conditionRequired
        ? normalizeIssueCondition(line.condicion_material)
        : "NUEVO";
    const conditionAvailable = issueConditionAvailable(line, condition);
    if (quantity > conditionAvailable) {
      return ui.error(
        `Stock ${condition === "USADO" ? "usado" : condition === "CRITICO" ? "crítico" : "nuevo"} insuficiente para ${label}. Disponible ${formatDecimalValue(conditionAvailable)}.`,
      );
    }
    items.push({
      producto_id: line.producto_id,
      bodega_id: line.bodega_id,
      cantidad: quantity,
      condicion_material: condition,
    });
  }

  const payload = {
    items,
    observacion: materialIssueForm.observacion || null,
  };

  try {
    issuingMaterials.value = true;
    await api.post(`/kpi_maintenance/work-orders/${editingId.value}/issue-materials`, payload);
    closingFlow.value = false;
    closeMaterialIssueDialog();
    await loadDetailData();
    ui.success(
      items.length === 1
        ? "Salida de materiales registrada."
        : `Salida de ${items.length} materiales registrada.`,
    );
  } catch (e: any) {
    ui.error(e?.response?.data?.message || "No se pudo emitir materiales.");
  } finally {
    issuingMaterials.value = false;
  }
}

async function registerScrapMaterials() {
  if (registeringScrap.value) return;
  if (isReadOnlyWorkflow.value) return ui.error(readOnlyWorkflowMessage());
  if (!editingId.value) return ui.error("Guarda primero la cabecera de la OT para registrar desechos.");
  if (!scrapForm.bodega_origen_id) {
    return ui.error("Debes seleccionar la bodega origen del material desechado.");
  }

  const items = scrapItems.value
    .filter((item) => item.producto_id || item.cantidad)
    .map((item) => ({
      producto_id: item.producto_id,
      cantidad: Number(item.cantidad),
    }));

  if (!items.length) {
    return ui.error("Debes ingresar al menos un material desechado.");
  }

  const hasInvalidItem = items.some(
    (item) =>
      !item.producto_id || !Number.isFinite(item.cantidad) || item.cantidad <= 0,
  );
  if (hasInvalidItem) {
    return ui.error("Cada material desechado debe incluir producto y cantidad mayor a 0.");
  }

  const payload = {
    bodega_origen_id: scrapForm.bodega_origen_id,
    items,
    observacion: scrapForm.observacion || null,
  };

  try {
    registeringScrap.value = true;
    await api.post(
      `/kpi_maintenance/work-orders/${editingId.value}/scrap-materials`,
      payload,
    );
    scrapItems.value = [newScrapItem()];
    scrapForm.observacion = "";
    await loadDetailData();
    ui.success("Material desechado enviado a chatarra.");
  } catch (e: any) {
    ui.error(e?.response?.data?.message || "No se pudo registrar el material desechado.");
  } finally {
    registeringScrap.value = false;
  }
}

function addScrapItem() {
  scrapItems.value.push(newScrapItem());
}

function removeScrapItem(index: number) {
  if (scrapItems.value.length === 1) {
    scrapItems.value[0] = newScrapItem();
    return;
  }
  scrapItems.value.splice(index, 1);
}

function buildAnnulmentSummary(payload: any) {
  if (!payload) return "";
  const parts: string[] = [];
  const reentered = Number(payload.materiales_reingresados || 0);
  const returned = Number(payload.materiales_retornados_chatarra || 0);
  const released = Number(payload.reservas_liberadas || 0);
  const consumed = Number(payload.consumos_anulados || 0);
  if (reentered > 0) parts.push(`${reentered} material(es) reingresados a bodega`);
  if (returned > 0) parts.push(`${returned} material(es) retornados desde chatarra`);
  if (released > 0) parts.push(`${released} reserva(s) liberadas`);
  if (consumed > 0) parts.push(`${consumed} consumo(s) anulados`);
  return parts.join(", ");
}

async function confirmDelete() {
  if (!deletingId.value) return;
  if (!canCloseOrVoidWorkOrder(currentWorkOrderRecord.value) || isAnnulledWorkOrder(currentWorkOrderRecord.value)) {
    ui.error(ANNULMENT_PERMISSION_MESSAGE);
    return;
  }
  savingHeader.value = true;
  try {
    const motivo = annulmentReason.value.trim();
    const { data } = await api.patch(
      `/kpi_maintenance/work-orders/${deletingId.value}/anular`,
      motivo ? { motivo } : {},
    );
    const summary = buildAnnulmentSummary(unwrapData(data)?.anulacion);
    ui.success(
      summary
        ? `Orden de trabajo anulada y movimientos revertidos: ${summary}.`
        : "Orden de trabajo anulada. La auditoría registró el usuario y la fecha.",
    );
    deleteDialog.value = false;
    dialog.value = false;
    deletingId.value = null;
    deletingCode.value = "";
    annulmentReason.value = "";
    currentWorkOrderRecord.value = null;
    await fetchWorkOrders();
  } catch (e: any) {
    ui.error(e?.response?.data?.message || "No se pudo anular la orden de trabajo.");
  } finally {
    savingHeader.value = false;
  }
}

onMounted(async () => {
  try {
    await Promise.all([fetchWorkOrders(), ensureEquipmentCatalogLoaded()]);
  } catch {
    // errores específicos ya manejados en cada método
  }
});

function incrementAlphaPrefix(letter: string) {
  const nextCharCode = letter.toUpperCase().charCodeAt(0) + 1;
  if (nextCharCode > 90) return "A";
  return String.fromCharCode(nextCharCode);
}

function nextWorkOrderCode(lastCode: string | null) {
  if (!lastCode) return "OT-A00001";
  const match = /^OT-([A-Z])(\d{5})$/i.exec(lastCode.trim());
  if (!match) return "OT-A00001";
  const currentLetter = (match[1] ?? "A").toUpperCase();
  const currentNumber = Number(match[2] ?? "0");
  if (currentNumber >= 99999) {
    return `OT-${incrementAlphaPrefix(currentLetter)}00001`;
  }
  return `OT-${currentLetter}${String(currentNumber + 1).padStart(5, "0")}`;
}

function getWorkOrderCodeRank(code: string) {
  const match = /^OT-([A-Z])(\d{5})$/i.exec(String(code || "").trim());
  if (!match) return -1;
  const letter = (match[1] ?? "A").toUpperCase();
  const number = Number(match[2] ?? "0");
  return (letter.charCodeAt(0) - 64) * 100000 + number;
}

function getHighestWorkOrderCode(codes: string[]) {
  const normalized = codes
    .map((item) => String(item || "").trim())
    .filter(Boolean)
    .sort((a, b) => getWorkOrderCodeRank(b) - getWorkOrderCodeRank(a));
  return normalized[0] ?? null;
}

async function assignNextWorkOrderCode() {
  try {
    const { data } = await api.get("/kpi_maintenance/work-orders/next-code");
    const resolved = unwrapData(data);
    const nextCode = resolved?.code ?? data?.code ?? data?.data?.code;
    if (nextCode) {
      headerForm.code = String(nextCode);
      return;
    }
  } catch {
    // fallback local
  }

  try {
    const rows = records.value.length ? records.value : await listAll("/kpi_maintenance/work-orders");
    const lastCode = getHighestWorkOrderCode(rows.map((row: any) => row?.code ?? row?.codigo ?? ""));
    headerForm.code = nextWorkOrderCode(lastCode);
  } catch {
    headerForm.code = "OT-A00001";
  }
}

watch(
  () => editingId.value,
  async (id) => {
    if (!id && dialog.value && !headerForm.code) {
      await assignNextWorkOrderCode();
    }
  },
);


watch(
  () => headerForm.procedimiento_id,
  async (procedimientoId, previousProcedimientoId) => {
    if (String(procedimientoId || "") === String(previousProcedimientoId || "")) return;
    const selected = procedureCatalog.value.find(
      (item: any) => String(item?.id || "") === String(procedimientoId || ""),
    );
    if (isProjectMode.value) {
      // La plantilla de proyecto trae la cabecera del documento; al cambiarla
      // en una OT nueva se sobrescribe, y en una ya guardada solo se rellenan
      // los campos que el usuario aun no ha escrito.
      applyProjectTemplateDefaults(selected, { force: !editingId.value });
    }
    const suggestedComponentId = isOperatorRole.value && isCebadoWorkOrder.value
      ? getMotorEquipmentComponentId()
      : getSuggestedProcedureComponentId(selected);
    if (suggestedComponentId && !getHeaderComponentIds().length) {
      headerForm.equipo_componente_ids = [suggestedComponentId];
    }
    syncWorkOrderHorometerFields({ preserveCurrent: true });
    if (editingId.value) return;
    headerForm.plan_id = selected?.plan_id ? String(selected.plan_id) : "";
    taskForm.plan_id = headerForm.plan_id || "";
    taskForm.tarea_id = "";
    taskRows.value = [];
    if (headerForm.plan_id) {
      await loadTaskOptionsByPlan(headerForm.plan_id);
      await syncChecklistFromTemplate(false);
    }
  },
);

watch(
  () => headerForm.equipment_id,
  async (equipmentId, previousEquipmentId) => {
    const nextEquipmentId = String(equipmentId || "");
    const previous = String(previousEquipmentId || "");
    if (nextEquipmentId === previous) return;
    // La OT de Proyecto asocia un proyecto, no una maquina: no hay partes que
    // cargar ni horometro que copiar.
    if (isProjectMode.value) return;
    await loadEquipmentComponents(nextEquipmentId);
    if (editingId.value) return;
    const validComponentIds = new Set(
      equipmentComponentOptions.value.map((item: any) => String(item?.value || "")),
    );
    headerForm.equipo_componente_ids = getHeaderComponentIds().filter((id) =>
      validComponentIds.has(id),
    );
    if (!getHeaderComponentIds().length) {
      const selected = procedureCatalog.value.find(
        (item: any) => String(item?.id || "") === String(headerForm.procedimiento_id || ""),
      );
      const suggestedComponentId = isOperatorRole.value && isCebadoWorkOrder.value
        ? getMotorEquipmentComponentId()
        : getSuggestedProcedureComponentId(selected);
      if (suggestedComponentId) {
        headerForm.equipo_componente_ids = [suggestedComponentId];
      }
    }
    if (!editingId.value || !String(headerForm.horometro_actual || "").trim()) {
      headerForm.horometro_actual = toEditableNumber(selectedEquipmentRecord.value?.horometro_actual);
    }
    syncWorkOrderHorometerFields({ preserveCurrent: true });
  },
);

// Proyecto y bodegas se eligen dentro de la sucursal: al cambiarla se sueltan
// las bodegas de otra y, al crear, el proyecto que ya no es de ella. Una OT
// guardada conserva su proyecto, que queda fijo.
watch(
  () => headerForm.proyecto_sucursal_id,
  (sucursalId, previous) => {
    if (!isProjectMode.value || !previous || sucursalId === previous) return;
    headerForm.proyecto_bodega_ids = headerForm.proyecto_bodega_ids.filter(
      (id: string) => warehouseSucursalById.value.get(String(id)) === String(sucursalId || ""),
    );
    if (editingId.value) return;
    const current = String(headerForm.equipment_id || "").trim();
    if (!current) return;
    const stillAvailable = projectEquipmentByLocation.value.some(
      (row: any) => String(row?.id || "") === current,
    );
    if (!stillAvailable) headerForm.equipment_id = "";
  },
);

watch(
  () => headerForm.plan_id,
  async (planId, previousPlanId) => {
    const nextPlan = String(planId || "");
    const prevPlan = String(previousPlanId || "");
    taskForm.plan_id = nextPlan;
    if (nextPlan !== prevPlan) {
      taskForm.tarea_id = "";
    }
    await loadTaskOptionsByPlan(nextPlan);
  },
);

watch(
  () => headerForm.is_emergency,
  (value) => {
    if (!value) {
      headerForm.emergency_reason = "";
      headerForm.hora_inicio = "";
      headerForm.hora_fin = "";
    }
  },
);

watch(
  [isOperatorRole, operatorMaintenanceKind],
  () => {
    if (
      isOperatorRole.value &&
      !isProjectMode.value &&
      !editingId.value &&
      !maintenanceKindOptionsForCurrentUser.value.some((item) => item.value === headerForm.maintenance_kind)
    ) {
      headerForm.maintenance_kind = defaultMaintenanceKind.value;
    }
  },
);

watch(
  () => headerForm.maintenance_kind,
  async (value, previousValue) => {
    if (
      normalizeMaintenanceKindValue(value) ===
      normalizeMaintenanceKindValue(previousValue)
    ) {
      return;
    }
    if (effectiveConsumoWarehouseId.value) {
      consumoForm.producto_id = "";
      consumoProductSearch.value = "";
      await loadConsumoProducts({ reset: true, search: "" });
      resetConsumoProductIfInvalid();
    }
  },
);

watch(
  () => selectedProcedureWarehouseId.value,
  (warehouseId) => {
    if (!warehouseId) return;
    if (String(consumoForm.bodega_id || "").trim() !== warehouseId) {
      consumoForm.bodega_id = "";
    }
  },
);

watch(
  () => effectiveConsumoWarehouseId.value,
  async () => {
    consumoForm.producto_id = "";
    consumoProductSearch.value = "";
    await loadConsumoProducts({ reset: true, search: "" });
    resetConsumoProductIfInvalid();
  },
);

watch(
  () => consumoProductSearch.value,
  (value) => {
    if (!effectiveConsumoWarehouseId.value) return;

    // En seleccion simple Vuetify copia el titulo al search y, al perder el
    // foco, lo limpia. Ninguno de esos dos cambios fue escrito por el usuario;
    // consultarlos otra vez reemplazaba las opciones y dejaba visible el UUID.
    if (isSelectedConsumoProductDisplaySearch(value)) {
      if (consumoSearchTimer) {
        clearTimeout(consumoSearchTimer);
        consumoSearchTimer = null;
      }
      return;
    }

    if (consumoSearchTimer) clearTimeout(consumoSearchTimer);
    consumoSearchTimer = setTimeout(() => {
      consumoSearchTimer = null;
      void loadConsumoProducts({ reset: true, search: value });
    }, 300);
  },
);

watch(
  () => scrapForm.bodega_origen_id,
  async () => {
    scrapItems.value = [newScrapItem()];
    await loadScrapProducts({ reset: true });
  },
);

watch(
  () => scrapItems.value.map((item) => item.producto_id).join(";"),
  () => {
    scrapItems.value.forEach((_, index) => resetScrapProductIfInvalid(index));
  },
);
</script>

<style scoped>
.work-orders-shell {
  overflow: hidden;
}

/* La evidencia se abre en otra pestana: la miniatura y la etiqueta forman un
   solo enlace para que el area de clic sea toda la celda util. */
.attachment-evidence-link {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  text-decoration: none;
  color: rgb(var(--v-theme-primary, 21 101 192));
  min-width: 0;
}

.attachment-evidence-link:hover .attachment-evidence-label {
  text-decoration: underline;
}

.attachment-evidence-thumb {
  width: 44px;
  height: 44px;
  object-fit: cover;
  border-radius: 8px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.16);
  background: rgba(var(--v-theme-on-surface), 0.04);
  display: block;
}

.attachment-evidence-label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
}

.table-enterprise {
  border-radius: 12px;
  border: 1px solid var(--surface-border);
  overflow: hidden;
  background: var(--surface-base);
}

/* Una tarjeta por material en el diálogo de salida: con varios materiales, el
   borde separa qué cantidad corresponde a cuál. */
/* Botones con etiqueta larga o contador: en pantalla angosta parten la
   etiqueta en dos líneas en vez de empujar un scroll horizontal. */
.wo-btn-wrap.v-btn {
  height: auto;
  min-height: 36px;
  padding-block: 6px;
}

.wo-btn-wrap :deep(.v-btn__content) {
  white-space: normal;
  text-align: center;
}

.material-issue-line {
  padding: 12px;
  border-radius: 12px;
  border: 1px solid var(--surface-border);
  background: var(--surface-base);
}

/* Accesos bajo el selector de proyecto cuando no hay ninguno que elegir. */
.project-register-help {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 4px;
}

.work-orders-list-table :deep(.v-table__wrapper) {
  overflow-x: auto;
}

.work-orders-list-table :deep(table) {
  min-width: 1500px;
}

/* El código mantiene identificable la OT durante el desplazamiento horizontal. */
.work-orders-list-table :deep(th:first-child),
.work-orders-list-table :deep(td:first-child) {
  position: sticky;
  left: 0;
  background: rgb(var(--v-theme-surface));
  box-shadow: 1px 0 rgba(var(--v-theme-on-surface), 0.12);
}

.work-orders-list-table :deep(th:first-child) {
  z-index: 4;
}

.work-orders-list-table :deep(td:first-child) {
  z-index: 2;
  font-weight: 700;
  white-space: nowrap;
}

.work-order-actions {
  display: flex;
  align-items: center;
  min-width: 116px;
}

.work-order-dialog-card,
.ot-dialog-content {
  background: var(--app-main-background);
  color: var(--app-text);
}

.work-orders-toolbar {
  box-shadow: inset 0 -1px 0 rgba(255, 255, 255, 0.08);
}

.workflow-chip {
  border: 1px solid rgba(255, 255, 255, 0.18);
}

.section-card {
  background: var(--surface-base);
  color: var(--app-text);
  border: 1px solid var(--surface-border);
}

.section-card :deep(.v-label),
.section-card :deep(.v-field),
.section-card :deep(.v-field__input),
.section-card :deep(input),
.section-card :deep(textarea),
.section-card :deep(.v-select__selection-text) {
  color: var(--app-text) !important;
}

.section-card :deep(.v-field) {
  background: var(--field-background);
}

.report-preview-dialog {
  background: var(--app-main-background);
  color: var(--app-text);
}

.report-preview-body {
  background:
    radial-gradient(circle at top right, color-mix(in srgb, var(--v-theme-primary) 10%, transparent), transparent 32%),
    var(--app-main-background);
}

.report-preview-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 12px;
}

.report-preview-grid--trace {
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
}

.report-preview-field {
  border: 1px solid var(--surface-border);
  border-radius: 14px;
  background: color-mix(in srgb, var(--surface-base) 92%, transparent);
  padding: 12px 14px;
  min-height: 86px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.report-preview-field__label {
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--text-secondary);
}

.report-preview-field__value {
  font-size: 0.95rem;
  line-height: 1.35;
  color: var(--app-text);
  word-break: break-word;
}

.capture-cell {
  min-width: 220px;
}

.task-responsibles-cell {
  min-width: 220px;
}

.task-evidence-stack {
  display: grid;
  gap: 10px;
}

.task-evidence-group {
  padding: 10px;
  border: 1px dashed var(--surface-border);
  border-radius: 10px;
  background: color-mix(in srgb, var(--surface-base) 86%, transparent);
}

@media (max-width: 960px) {
  .ot-dialog-content {
    padding-inline: 12px;
  }

  .capture-cell {
    min-width: 180px;
  }

  .task-responsibles-cell {
    min-width: 180px;
  }
}

@media (max-width: 600px) {
  .work-orders-toolbar :deep(.v-toolbar__content) {
    height: auto;
    min-height: 64px;
    padding-block: 8px;
    align-items: flex-start;
    flex-wrap: wrap;
  }

  .workflow-chip {
    margin-inline-end: 0 !important;
  }

  .section-card {
    padding: 12px !important;
  }

  .capture-cell {
    min-width: 150px;
  }

  .task-responsibles-cell {
    min-width: 150px;
  }
}
.work-order-history :deep(.v-timeline-item__body) {
  width: 100%;
  min-width: 0;
}
.work-order-history {
  grid-template-columns: min-content min-content auto;
}
</style>
