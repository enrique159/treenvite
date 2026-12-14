<script setup lang="ts">
import { CheckCircle2, Columns3, Download, Plus, Search, UserPlus, Users, UsersRound } from '@lucide/vue'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import ConfirmDialog from '../../components/ConfirmDialog.vue'
import EventHeader from '../../components/EventHeader.vue'
import GuestFormModal from '../../components/GuestFormModal.vue'
import GuestTable from '../../components/GuestTable.vue'
import { useEventContext } from '../../composables/useEventContext'
import { GUEST_TABLE_COLUMNS } from '../../constants/guest-table-columns'
import { ApiError, downloadCsv } from '../../services/api'
import { useGuestsStore, type GuestPayload } from '../../stores/guests'
import { useToastsStore } from '../../stores/toasts'
import type { Guest, RsvpStatus } from '../../types'

const { event, eventId } = useEventContext()
const guests = useGuestsStore()
const groupTags = computed(() => guests.groupTags.get(eventId.value))
const toasts = useToastsStore()
const search = ref('')
const rsvp = ref<'all' | RsvpStatus>('all')
const sort = ref('name')
const direction = ref<'ASC' | 'DESC'>('ASC')
const hiddenColumns = ref<string[]>([])
const savingGuests = ref<string[]>([])
const pendingEdits = ref(new Map<string, Guest>())
const visibleGuests = computed(() => guests.items.map((guest) => pendingEdits.value.get(guest.id) ?? guest))
const toggleableColumns = GUEST_TABLE_COLUMNS.filter((column) => column.key !== 'name')
function toggleColumn(key: string): void {
  hiddenColumns.value = hiddenColumns.value.includes(key)
    ? hiddenColumns.value.filter((hidden) => hidden !== key)
    : [...hiddenColumns.value, key]
}
const page = ref(1)
const modal = ref(false)
const selected = ref<Guest | null>(null)
const pendingRemoval = ref<Guest | null>(null)
const busy = ref(false)
const totalCompanions = computed(() => visibleGuests.value.reduce((sum, g) => sum + g.companions, 0))
const confirmedGuests = computed(() => visibleGuests.value.filter((g) => g.rsvp === 'confirmed').length)
const confirmedPersons = computed(() =>
  visibleGuests.value.reduce(
    (sum, g) =>
      sum +
      (g.rsvp === 'confirmed' ? 1 : 0) +
      (g.companionRsvps ?? []).slice(0, g.companions).filter((status) => status === 'confirmed').length,
    0,
  ),
)
const totalPersons = computed(() => guests.total + totalCompanions.value)
const params = computed(() => {
  const value = new URLSearchParams({ page: String(page.value), limit: '200' })
  if (search.value) value.set('search', search.value)
  if (rsvp.value !== 'all') value.set('rsvp', rsvp.value)
  value.set('sort', sort.value)
  value.set('direction', direction.value)
  return value
})
function changeSort(field: string): void {
  if (sort.value === field) direction.value = direction.value === 'ASC' ? 'DESC' : 'ASC'
  else {
    sort.value = field
    direction.value = 'ASC'
  }
}
let timer: ReturnType<typeof setTimeout> | undefined
let active = true
async function load(background = false) {
  try {
    await guests.fetchTable(eventId.value, params.value, { background })
  } catch (cause) {
    toasts.error(cause instanceof ApiError ? cause.message : 'No pudimos cargar los invitados')
  }
}
watch([search, rsvp, sort, direction], () => {
  clearTimeout(timer)
  timer = setTimeout(() => {
    page.value = 1
    void load()
  }, 250)
})
onMounted(() => load())
onMounted(() => guests.fetchGroupTags(eventId.value).catch(() => toasts.error('No pudimos cargar los grupos')))
onBeforeUnmount(() => {
  active = false
  clearTimeout(timer)
})
onMounted(async () => {
  try {
    await guests.fetchRelationSuggestions(eventId.value)
  } catch (cause) {
    toasts.error(cause instanceof ApiError ? cause.message : 'No pudimos cargar las relaciones sugeridas')
  }
})
function open(guest: Guest | null = null) {
  if (guest && savingGuests.value.includes(guest.id)) return
  selected.value = guest
  modal.value = true
}
async function quickAdd(payload: GuestPayload): Promise<void> {
  // Alta rápida: se agrega al final de la lista sin recargar, para que el
  // invitado nuevo quede hasta abajo y el foco no se pierda en la fila fija.
  await guests.create(eventId.value, payload)
}
async function changeInvitation(guest: Guest, invitationSent: boolean): Promise<void> {
  if (savingGuests.value.includes(guest.id) || event.value?.role === 'viewer') return
  savingGuests.value = [...savingGuests.value, guest.id]
  try {
    await guests.update(eventId.value, guest.id, { invitationSent, version: guest.version })
  } catch (cause) {
    toasts.error(cause instanceof ApiError ? cause.message : 'No pudimos actualizar la invitación')
  } finally {
    savingGuests.value = savingGuests.value.filter((id) => id !== guest.id)
  }
}
async function saveEdit(guest: Guest, payload: GuestPayload) {
  if (savingGuests.value.includes(guest.id)) return
  const currentEventId = eventId.value
  savingGuests.value = [...savingGuests.value, guest.id]
  pendingEdits.value.set(guest.id, { ...guest, ...payload, version: guest.version })
  modal.value = false
  let refresh = false
  try {
    const saved = await guests.update(currentEventId, guest.id, payload)
    refresh =
      (rsvp.value !== 'all' && saved.rsvp !== guest.rsvp) ||
      (Boolean(search.value.trim()) &&
        (saved.name !== guest.name || saved.email !== guest.email || saved.phone !== guest.phone))
    toasts.success('Invitado actualizado.')
  } catch (cause) {
    refresh = !(cause instanceof ApiError) || cause.status === 404 || cause.status === 409 || cause.status >= 500
    toasts.error(cause instanceof ApiError ? cause.message : 'No pudimos guardar el invitado')
  } finally {
    pendingEdits.value.delete(guest.id)
  }
  if (refresh && active && eventId.value === currentEventId) await load(true)
  savingGuests.value = savingGuests.value.filter((id) => id !== guest.id)
}
async function save(payload: GuestPayload) {
  if (busy.value) return
  if (selected.value) return saveEdit(selected.value, payload)
  busy.value = true
  try {
    await guests.create(eventId.value, payload)
    modal.value = false
    toasts.success('Invitado agregado.')
    if (active) await load(true)
  } catch (cause) {
    toasts.error(cause instanceof ApiError ? cause.message : 'No pudimos guardar el invitado')
  } finally {
    busy.value = false
  }
}
function requestRemove(guest: Guest) {
  pendingRemoval.value = guest
}
async function confirmRemove() {
  if (!pendingRemoval.value) return
  busy.value = true
  try {
    await guests.remove(eventId.value, pendingRemoval.value.id)
    modal.value = false
    pendingRemoval.value = null
    toasts.success('Invitado eliminado.')
  } catch (cause) {
    toasts.error(cause instanceof ApiError ? cause.message : 'No pudimos eliminar el invitado')
  } finally {
    busy.value = false
  }
}
async function exportGuests() {
  if (!event.value) return
  try {
    await downloadCsv(`/events/${eventId.value}/guests/export.csv`, `${event.value.name}-invitados.csv`)
    toasts.success('Archivo CSV generado.')
  } catch (cause) {
    toasts.error(cause instanceof ApiError ? cause.message : 'No pudimos exportar la lista')
  }
}
</script>
<template>
  <div v-if="event">
    <EventHeader :event="event" />
    <div class="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <section class="mb-3 grid grid-cols-2 gap-2 lg:grid-cols-4" aria-label="Resumen de invitados">
        <div
          class="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-base-300 bg-base-100 px-3 py-2"
        >
          <div class="min-w-0">
            <p class="truncate text-[11px] leading-tight opacity-60">Invitados</p>
            <p class="font-display text-xl leading-tight">{{ guests.total }}</p>
          </div>
          <UsersRound class="size-4 shrink-0 text-primary" />
        </div>
        <div
          class="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-base-300 bg-base-100 px-3 py-2"
        >
          <div class="min-w-0">
            <p class="truncate text-[11px] leading-tight opacity-60">Confirmados</p>
            <p class="font-display text-xl leading-tight text-success">
              {{ confirmedGuests }}
              <span class="font-sans text-[11px] font-normal opacity-60">{{ confirmedPersons }} pers.</span>
            </p>
          </div>
          <CheckCircle2 class="size-4 shrink-0 text-success" />
        </div>
        <div
          class="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-base-300 bg-base-100 px-3 py-2"
        >
          <div class="min-w-0">
            <p class="truncate text-[11px] leading-tight opacity-60">Acompañantes</p>
            <p class="font-display text-xl leading-tight">{{ totalCompanions }}</p>
          </div>
          <UserPlus class="size-4 shrink-0 text-secondary" />
        </div>
        <div
          class="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2"
        >
          <div class="min-w-0">
            <p class="truncate text-[11px] leading-tight opacity-60">Total personas</p>
            <p class="font-display text-xl leading-tight text-primary">
              {{ totalPersons }}
              <span class="font-sans text-[11px] font-normal opacity-60">inv. + pax</span>
            </p>
          </div>
          <Users class="size-4 shrink-0 text-primary" />
        </div>
      </section>
      <section class="overflow-hidden rounded-xl border border-base-300 bg-base-100">
        <div
          class="grid grid-cols-2 items-center gap-3 border-b border-base-300 p-4 sm:flex sm:flex-wrap lg:flex-nowrap"
        >
          <label class="input col-span-2 flex w-full items-center gap-2 sm:min-w-56 sm:flex-1"
            ><Search class="size-4 opacity-40" /><input
              v-model="search"
              class="grow"
              placeholder="Buscar invitado…" /></label
          ><select v-model="rsvp" class="select col-span-2 w-full sm:w-auto">
            <option value="all">Todos</option>
            <option value="confirmed">Confirmados</option>
            <option value="pending">Pendientes</option>
            <option value="declined">No asisten</option>
          </select>
          <details class="dropdown dropdown-end hidden sm:block">
            <summary class="btn btn-outline" aria-label="Mostrar u ocultar columnas">
              <Columns3 class="size-4" aria-hidden="true" />Columnas
            </summary>
            <ul class="dropdown-content menu z-20 w-56 rounded-box border border-base-300 bg-base-100 p-2 shadow-lg">
              <li v-for="column in toggleableColumns" :key="column.key">
                <label class="label cursor-pointer gap-2">
                  <input
                    type="checkbox"
                    class="checkbox checkbox-sm"
                    :checked="!hiddenColumns.includes(column.key)"
                    :aria-label="`Mostrar columna ${column.label}`"
                    @change="toggleColumn(column.key)"
                  />
                  <span>{{ column.label }}</span>
                </label>
              </li>
            </ul>
          </details>
          <button class="btn btn-outline w-full sm:w-auto" @click="exportGuests">
            <Download class="size-4" /><span>Exportar</span></button
          ><button class="btn btn-primary w-full sm:w-auto" @click="open()"><Plus class="size-4" />Agregar</button>
        </div>
        <GuestTable
          v-if="guests.loading || guests.items.length"
          :guests="visibleGuests"
          :loading="guests.loading"
          :relation-options="guests.relationSuggestions"
          :organizers="event.organizerOptions"
          :group-tags="groupTags"
          :sort="sort"
          :direction="direction"
          :hidden-columns="hiddenColumns"
          :saving-invitations="savingGuests"
          :can-edit-invitations="event.role !== 'viewer'"
          :on-quick-add="quickAdd"
          @edit="open"
          @sort-change="changeSort"
          @invitation-change="changeInvitation"
        />
        <div v-if="!guests.loading && !guests.items.length" class="grid min-h-64 place-items-center text-center">
          <div class="px-6 py-12">
            <p class="font-display text-2xl">Tu lista empieza aquí</p>
            <p class="mt-2 text-sm opacity-50">Agrega a la primera persona del evento.</p>
            <button class="btn btn-primary mt-5" @click="open()">Agregar invitado</button>
          </div>
        </div>
      </section>
    </div>
    <GuestFormModal
      :open="modal"
      :guest="selected"
      :guests="guests.items"
      :organizers="event.organizerOptions"
      :group-tags="groupTags"
      :relation-options="guests.relationSuggestions"
      :busy="busy"
      @close="modal = false"
      @save="save"
      @remove="requestRemove"
    />
    <ConfirmDialog
      :open="Boolean(pendingRemoval)"
      title="Eliminar invitado"
      :message="`¿Seguro que quieres eliminar a ${pendingRemoval?.name ?? 'este invitado'}? Esta acción no se puede deshacer.`"
      :busy="busy"
      @cancel="pendingRemoval = null"
      @confirm="confirmRemove"
    />
  </div>
  <div v-else class="grid min-h-[calc(100svh-4rem)] place-items-center">
    <span class="loading loading-spinner loading-lg text-primary"></span>
  </div>
</template>
