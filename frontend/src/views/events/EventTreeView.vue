<script setup lang="ts">
import { Maximize, Minimize, Network, Plus } from '@lucide/vue'
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import ConfirmDialog from '../../components/ConfirmDialog.vue'
import EventHeader from '../../components/EventHeader.vue'
import GuestFormModal from '../../components/GuestFormModal.vue'
import GuestTree from '../../components/GuestTree.vue'
import { useEventContext } from '../../composables/useEventContext'
import { ApiError } from '../../services/api'
import { useGuestsStore, type GuestPayload } from '../../stores/guests'
import { useToastsStore } from '../../stores/toasts'
import { useUiStore } from '../../stores/ui'
import type { Guest, GuestTreePosition } from '../../types'

const { event, eventId } = useEventContext()
const guests = useGuestsStore()
const groupTags = computed(() => guests.groupTags.get(eventId.value))
const toasts = useToastsStore()
const ui = useUiStore()
const expandButton = ref<HTMLButtonElement | null>(null)
const modal = ref(false)
const selected = ref<Guest | null>(null)
const pendingRemoval = ref<Guest | null>(null)
const parentId = ref<string | null>(null)
const busy = ref(false)
const loading = ref(true)
const loadError = ref('')
const editable = computed(() => event.value?.role === 'owner' || event.value?.role === 'editor')
const treeGuests = computed(() => guests.items.filter((guest) => guest.eventId === eventId.value))

function handleEscape(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !ui.isTreeExpanded || modal.value || pendingRemoval.value) return
  event.preventDefault()
  ui.isTreeExpanded = false
  void nextTick(() => expandButton.value?.focus())
}

onMounted(() => guests.fetchGroupTags(eventId.value).catch(() => toasts.error('No pudimos cargar los grupos')))
onMounted(() => window.addEventListener('keydown', handleEscape))
onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleEscape)
  ui.isTreeExpanded = false
})

async function loadTree(refresh = false) {
  if (!refresh) loading.value = true
  loadError.value = ''
  try {
    await guests.fetchTree(eventId.value)
  } catch (cause) {
    const message = cause instanceof ApiError ? cause.message : 'No pudimos cargar el árbol'
    if (refresh) toasts.error(message)
    else loadError.value = message
  } finally {
    loading.value = false
  }
}
onMounted(() => loadTree())
onMounted(async () => {
  try {
    await guests.fetchRelationSuggestions(eventId.value)
  } catch (cause) {
    toasts.error(cause instanceof ApiError ? cause.message : 'No pudimos cargar las relaciones sugeridas')
  }
})
function open(guest: Guest | null = null, parent: Guest | null = null) {
  if (!editable.value || busy.value) return
  selected.value = guest
  parentId.value = parent?.id ?? null
  modal.value = true
}
async function save(payload: GuestPayload) {
  if (!editable.value || busy.value) return
  busy.value = true
  try {
    if (selected.value) await guests.update(eventId.value, selected.value.id, payload)
    else await guests.create(eventId.value, payload)
    modal.value = false
    toasts.success(selected.value ? 'Invitado actualizado.' : 'Invitado agregado.')
  } catch (cause) {
    toasts.error(cause instanceof ApiError ? cause.message : 'No pudimos guardar el invitado')
    if (cause instanceof ApiError && (cause.status === 409 || cause.status === 404)) await loadTree(true)
  } finally {
    busy.value = false
  }
}
async function detach(guestId: string) {
  if (!editable.value || busy.value) return
  const guest = treeGuests.value.find((item) => item.id === guestId)
  if (!guest?.parentId) return
  busy.value = true
  try {
    await guests.update(eventId.value, guest.id, { parentId: null, version: guest.version })
    toasts.success('Invitado separado de su relación superior.')
  } catch (cause) {
    toasts.error(cause instanceof ApiError ? cause.message : 'No pudimos separar al invitado')
    if (cause instanceof ApiError && (cause.status === 409 || cause.status === 404)) await loadTree(true)
  } finally {
    busy.value = false
  }
}
async function saveTreePosition(guestId: string, position: GuestTreePosition) {
  try {
    await guests.persistTreePosition(eventId.value, guestId, position)
  } catch (cause) {
    toasts.error(cause instanceof ApiError ? cause.message : 'No pudimos guardar la posición de la tarjeta')
  }
}
async function saveTreePositions(positions: { guestId: string; position: GuestTreePosition }[]) {
  const results = await Promise.allSettled(
    positions.map(({ guestId, position }) => guests.persistTreePosition(eventId.value, guestId, position)),
  )
  if (results.some(({ status }) => status === 'rejected')) {
    toasts.error('No pudimos guardar la posición de todo el árbol del organizador.')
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
</script>
<template>
  <div v-if="event?.id === eventId" class="flex h-full min-h-0 flex-col">
    <EventHeader v-if="!ui.isTreeExpanded" :event="event" class="shrink-0" />
    <section class="flex min-h-0 flex-1 flex-col overflow-hidden bg-base-100" aria-label="Árbol de invitados">
      <div
        class="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-base-300 px-3 py-2 sm:px-5"
      >
        <h2 class="font-display text-xl sm:text-2xl">Árbol de relaciones</h2>
        <div class="ml-auto flex flex-wrap items-center gap-2">
          <button
            v-if="editable"
            type="button"
            class="btn btn-sm btn-primary"
            aria-label="Agregar invitado"
            :disabled="loading || Boolean(loadError) || busy"
            @click="open()"
          >
            <Plus class="size-4" aria-hidden="true" />Agregar<span class="hidden sm:inline"> invitado</span>
          </button>
          <button
            ref="expandButton"
            type="button"
            class="btn btn-sm btn-square btn-ghost"
            :aria-label="ui.isTreeExpanded ? 'Salir de vista completa' : 'Vista completa'"
            :title="ui.isTreeExpanded ? 'Salir de vista completa (Esc)' : 'Vista completa'"
            @click="ui.isTreeExpanded = !ui.isTreeExpanded"
          >
            <Minimize v-if="ui.isTreeExpanded" class="size-4" aria-hidden="true" />
            <Maximize v-else class="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>
      <div v-if="loading" class="grid min-h-0 flex-1 place-items-center" role="status">
        <span class="loading loading-spinner loading-lg text-primary" aria-hidden="true"></span>
        <span class="sr-only">Cargando árbol de invitados</span>
      </div>
      <div v-else-if="loadError" class="grid min-h-0 flex-1 place-items-center p-6 text-center">
        <div>
          <p role="alert">{{ loadError }}</p>
          <button class="btn btn-outline mt-4" @click="loadTree()">Reintentar</button>
        </div>
      </div>
      <GuestTree
        v-else
        :guests="treeGuests"
        :group-tags="groupTags"
        :editable="editable"
        :busy="busy"
        :pending-positions="guests.pendingTreePositions"
        @edit="(guest) => open(guest)"
        @add="(parent) => open(null, parent)"
        @detach="detach"
        @position-change="saveTreePosition"
        @positions-change="saveTreePositions"
      >
        <template #empty>
          <div class="grid min-h-0 flex-1 place-items-center text-center">
            <div class="px-5 py-10">
              <span class="mx-auto mb-4 grid size-12 place-items-center rounded-xl bg-accent/25 text-secondary">
                <Network class="size-6" aria-hidden="true" />
              </span>
              <p class="font-display text-3xl">Tu árbol empieza aquí</p>
              <button v-if="editable" class="btn btn-primary mt-5" @click="open()">Agregar primer invitado</button>
              <p v-else class="mt-2 text-sm text-base-content/75">Este evento aún no tiene invitados.</p>
            </div>
          </div>
        </template>
      </GuestTree>
    </section>
    <GuestFormModal
      :open="modal"
      :guest="selected"
      :guests="treeGuests"
      :organizers="event.organizerOptions"
      :group-tags="groupTags"
      :relation-options="guests.relationSuggestions"
      :parent-id="parentId"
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
