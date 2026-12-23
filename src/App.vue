<template>
  <v-app>
    <AppSnackbar />
    <AppUpdateNotice />
    <div v-show="ui.globalLoading" class="app-global-loader">
      <v-progress-linear indeterminate color="primary" height="4" />
    </div>
    <AppBootLoader v-if="booting" />
    <component v-else :is="layout">
      <router-view />
    </component>
  </v-app>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useTheme } from "vuetify";
import { invalidateRequestCache } from "@/app/utils/request-cache";
import { useBackgroundOrderDrafts } from "@/app/utils/purchase-order-sync";
import { LS_KEY, useAuthStore } from "@/app/stores/auth.store";
import { useBranchScopeStore } from "@/app/stores/branch-scope.store";
import { useMenuStore } from "@/app/stores/menu.store";
import { useUiStore } from "@/app/stores/ui.store";

import AppSnackbar from "@/components/ui/AppSnackbar.vue";
import AppUpdateNotice from "@/components/ui/AppUpdateNotice.vue";
import AppBootLoader from "@/components/loading/AppBootLoader.vue";
import AuthLayout from "@/layouts/AuthLayout.vue";
import AppLayout from "@/layouts/AppLayout.vue";

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const branchScope = useBranchScopeStore();
const menu = useMenuStore();
const ui = useUiStore();
const theme = useTheme();
const booting = ref(true);
useBackgroundOrderDrafts();

const layout = computed(() => (route.meta.layout === "app" ? AppLayout : AuthLayout));

watch(
  () => ui.currentTheme,
  (value) => {
    theme.change(value);
    ui.syncThemeWithDocument();
  },
  { immediate: true },
);

watch(
  () => auth.user?.id,
  (userId) => {
    if (userId && auth.user && auth.isAuthenticated) {
      branchScope.syncFromUser(auth.user);
      return;
    }
    // Al vencer la sesión, reabrir la misma sucursal si continúa autorizada.
    // El cierre manual borra explícitamente la preferencia en AppLayout.
    branchScope.clear(true);
    menu.clear();
  },
  { immediate: true },
);

let expiryTimer: ReturnType<typeof setTimeout> | undefined;
function scheduleExpiry() {
  clearTimeout(expiryTimer);
  if (!auth.accessToken) return;
  const remaining = (auth.expiresAt || 0) - Date.now();
  if (remaining <= 0) auth.logout();
  else expiryTimer = setTimeout(scheduleExpiry, Math.min(remaining, 2_147_483_647));
}
watch(() => auth.accessToken, (token, previous) => {
  invalidateRequestCache();
  if (previous && !token && !route.meta.public) {
    void router.replace({ name: "login", query: { aviso: "sesion", redirect: route.fullPath } });
  }
  scheduleExpiry();
});
function syncTabs(event: StorageEvent) {
  if (event.key !== null && event.key !== LS_KEY) return;
  const raw = localStorage.getItem(LS_KEY);
  if (!raw) auth.logout(false);
  else {
    // Volver a montar permisos, vistas y canales al cambiar de identidad.
    try { if (JSON.parse(raw).accessToken === auth.accessToken) return; }
    catch { auth.logout(false); return; }
    window.location.reload();
  }
}
onBeforeUnmount(() => {
  clearTimeout(expiryTimer);
  window.removeEventListener("storage", syncTabs);
  document.removeEventListener("visibilitychange", scheduleExpiry);
});
onMounted(async () => {
  if (!auth.bootstrapped) auth.bootstrapFromStorage();
  window.addEventListener("storage", syncTabs);
  document.addEventListener("visibilitychange", scheduleExpiry);
  scheduleExpiry();
  booting.value = false;
});
</script>

<style scoped>
.app-global-loader {
  position: fixed;
  inset: 0 0 auto;
  z-index: 2500;
  pointer-events: none;
}
</style>
