<script setup lang="ts">
import { ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { apiRequest } from '../../services/api'
import type { EventItem } from '../../types'
import SeatingEditor from '../../seating/SeatingEditor.vue'
const route = useRoute(),
  event = ref<EventItem>(),
  error = ref(''),
  attempt = ref(0)
watch(
  [() => String(route.params.eventId), attempt],
  async ([id], _, cleanup) => {
    let active = true
    cleanup(() => (active = false))
    event.value = undefined
    error.value = ''
    try {
      const data = await apiRequest<EventItem>('/events/' + id)
      if (active) event.value = data
    } catch (e) {
      if (active) error.value = e instanceof Error ? e.message : 'No pudimos cargar el evento'
    }
  },
  { immediate: true },
)
</script>
<template>
  <SeatingEditor v-if="event" :key="event.id" :event="event" />
  <div v-else class="grid h-full place-content-center gap-2">
    <RouterLink v-if="error" to="/events" class="link">Volver a mis eventos</RouterLink>
    <p v-if="error" role="alert">{{ error }}</p>
    <button v-if="error" class="btn" @click="attempt++">Reintentar</button>
    <p v-else role="status">Cargando evento…</p>
  </div>
</template>
