<script setup lang="ts">
import { useRoute } from 'vue-router'
import AppSidebar from '../components/AppSidebar.vue'
import LegalLinks from '../components/LegalLinks.vue'
import { useUiStore } from '../stores/ui'

const route = useRoute()
const ui = useUiStore()
</script>

<template>
  <main v-if="route.name === 'event-seating'" class="h-dvh overflow-hidden"><RouterView /></main>
  <div
    v-else
    :class="route.name === 'event-tree' ? 'flex h-dvh flex-col overflow-hidden md:flex-row' : 'min-h-screen md:flex'"
  >
    <AppSidebar v-if="route.name !== 'event-tree' || !ui.isTreeExpanded" />
    <main class="flex min-h-0 min-w-0 flex-1 flex-col">
      <div class="min-h-0 min-w-0 flex-1"><RouterView /></div>
      <footer v-if="route.name !== 'event-tree'" class="border-t border-base-300 bg-base-100 px-4 py-4 sm:px-6">
        <LegalLinks />
      </footer>
    </main>
  </div>
</template>
