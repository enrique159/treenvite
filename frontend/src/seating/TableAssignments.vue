<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { type SeatedGroup, type PlanObject, type Workspace } from './model'
const p = defineProps<{ item: PlanObject; data: Workspace; rows: SeatedGroup[]; editable: boolean; busy: boolean }>()
defineEmits<{ assign: [id: string, table: string | null, seat: number | null] }>()
const rows = computed(() => p.rows)
const occupied = computed(() => rows.value.reduce((n, row) => n + row.places, 0))
const numbered = computed(() => rows.value.filter((r) => r.seat !== null).length)
const search = ref(''),
  guestId = ref(''),
  seat = ref<number | null>(null)
const unassignedOnly = ref(false)
const assignedIds = computed(() => new Set(p.data.assignments.map((a) => a.guestId)))
const guests = computed(() =>
  p.data.guests.filter(
    (g) =>
      g.rsvp !== 'declined' &&
      (!unassignedOnly.value || !assignedIds.value.has(g.id)) &&
      g.name.toLocaleLowerCase().includes(search.value.toLocaleLowerCase()),
  ),
)
const current = computed(() => p.data.assignments.find((a) => a.guestId === guestId.value))
const previousTable = computed(() => p.data.objects.find((t) => t.id === current.value?.tableId))
watch(
  [guestId, () => p.item.id, current],
  () => (seat.value = current.value?.tableId === p.item.id ? current.value.seat : null),
)
watch([search, unassignedOnly], () => {
  if (!guests.value.some((g) => g.id === guestId.value)) guestId.value = ''
})
</script>
<template>
  <section class="grid gap-3">
    <p class="rounded-box bg-base-200 p-3 text-sm">
      <strong>{{ Math.max(0, item.capacity - occupied) }} plazas disponibles</strong> de {{ item.capacity }}<br />{{
        numbered
      }}
      {{ numbered === 1 ? 'titular' : 'titulares' }} con silla · {{ occupied - numbered }} plazas sin silla específica
    </p>
    <p v-if="occupied > item.capacity" class="alert alert-warning text-sm" role="status">
      Sobrecupo de {{ occupied - item.capacity }} plazas
    </p>
    <ul v-if="rows.length" class="divide-y divide-base-300">
      <li v-for="row in rows" :key="row.id" class="flex items-center justify-between gap-2 py-2">
        <span class="min-w-0 break-words text-sm"
          ><strong>{{ row.name }}</strong
          ><br />{{ row.places }} plazas · {{ row.seat ? 'Silla ' + row.seat : 'Sin silla específica' }}</span
        >
        <button
          v-if="editable"
          class="btn btn-ghost btn-xs"
          :disabled="busy"
          :aria-label="'Liberar mesa de ' + row.name"
          @click="$emit('assign', row.id, null, null)"
        >
          Liberar
        </button>
      </li>
    </ul>
    <p v-else class="text-sm">Esta mesa aún no tiene invitados.</p>
    <form
      v-if="editable"
      class="grid gap-3 border-t border-base-300 pt-3"
      @submit.prevent="$emit('assign', guestId, item.id, seat)"
    >
      <label class="grid gap-1 text-sm"
        >Buscar titular<input v-model="search" type="search" class="input w-full" placeholder="Nombre del invitado"
      /></label>
      <label class="flex items-center gap-2 text-sm"
        ><input type="checkbox" v-model="unassignedOnly" class="checkbox checkbox-sm" />Sólo titulares sin mesa</label
      >
      <label class="grid gap-1 text-sm"
        >Titular<select aria-label="Titular" v-model="guestId" required class="select w-full">
          <option value="">Selecciona un invitado</option>
          <option v-for="g in guests" :value="g.id" :key="g.id">{{ g.name }} · {{ g.companions + 1 }} plazas</option>
        </select></label
      >
      <p v-if="previousTable && previousTable.id !== item.id" class="text-sm">
        Se trasladará el grupo desde {{ previousTable.name }} ({{
          data.spaces.find((s) => s.id === previousTable?.spaceId)?.name
        }}).
      </p>
      <label class="grid gap-1 text-sm"
        >Silla del titular<select v-model="seat" class="select w-full">
          <option :value="null">Sin silla específica</option>
          <option
            v-for="n in item.capacity"
            :key="n"
            :value="n"
            :disabled="rows.some((r) => r.seat === n && r.id !== guestId)"
          >
            Silla {{ n }}
          </option>
        </select></label
      >
      <button class="btn btn-primary" :disabled="busy || !guestId">Asignar a esta mesa</button>
    </form>
  </section>
</template>
