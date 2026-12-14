<script setup lang="ts">
import { ArrowDown, ArrowUp, ChevronDown, ChevronsUpDown, MoreHorizontal, Plus, Send } from '@lucide/vue'
import { computed, nextTick, reactive, ref } from 'vue'
import { groupColors, groupNameKey, groupOptions } from '../constants/guest-group-tags'
import { GUEST_TABLE_COLUMNS } from '../constants/guest-table-columns'
import { ApiError } from '../services/api'
import type { GuestPayload } from '../stores/guests'
import type { EventOrganizerOption, Guest, GuestGroupTag, RsvpStatus } from '../types'
import GuestAvatar from './GuestAvatar.vue'
import GuestGroupBadge from './GuestGroupBadge.vue'

const props = withDefaults(
  defineProps<{
    guests: Guest[]
    loading?: boolean
    relationOptions?: string[]
    organizers?: EventOrganizerOption[]
    groupTags?: GuestGroupTag[]
    sort?: string
    direction?: 'ASC' | 'DESC'
    hiddenColumns?: string[]
    savingInvitations?: string[]
    canEditInvitations?: boolean
    onQuickAdd?: (payload: GuestPayload) => Promise<unknown>
  }>(),
  {
    loading: false,
    relationOptions: () => [],
    organizers: () => [],
    groupTags: () => [],
    sort: 'name',
    direction: 'ASC',
    hiddenColumns: () => [],
    savingInvitations: () => [],
    canEditInvitations: true,
    onQuickAdd: undefined,
  },
)
const groupNames = computed(() => groupOptions(props.groupTags))
const colors = computed(() => groupColors(props.groupTags))
const emit = defineEmits<{
  edit: [guest: Guest]
  sortChange: [field: string]
  invitationChange: [guest: Guest, invitationSent: boolean]
}>()
const status: Record<RsvpStatus, string> = { confirmed: 'Confirmado', pending: 'Pendiente', declined: 'No asiste' }
const organizerNames = computed(() => new Map(props.organizers.map(({ id, name }) => [id, name])))

function organizerName(guest: Guest): string | undefined {
  return guest.invitedByOrganizerId ? organizerNames.value.get(guest.invitedByOrganizerId) : undefined
}

const visibleColumns = computed(() => GUEST_TABLE_COLUMNS.filter((column) => !props.hiddenColumns.includes(column.key)))
const expandColspan = computed(() => visibleColumns.value.length + 1)
function isColumnVisible(key: string): boolean {
  return !props.hiddenColumns.includes(key)
}
function sortAria(key: string): 'ascending' | 'descending' | 'none' {
  if (props.sort !== key) return 'none'
  return props.direction === 'DESC' ? 'descending' : 'ascending'
}

const expandedIds = ref<string[]>([])
function isExpanded(id: string): boolean {
  return expandedIds.value.includes(id)
}
function toggleExpanded(id: string): void {
  expandedIds.value = isExpanded(id) ? expandedIds.value.filter((open) => open !== id) : [...expandedIds.value, id]
}

interface QuickAddDraft {
  name: string
  groupName: string
  relationLabel: string
  invitedByOrganizerId: string
  rsvp: RsvpStatus
  companions: number
}

const quick = reactive<QuickAddDraft>({
  name: '',
  groupName: '',
  relationLabel: '',
  invitedByOrganizerId: '',
  rsvp: 'pending',
  companions: 0,
})
const quickSaving = ref(false)
const quickError = ref('')
const scrollEl = ref<HTMLDivElement | null>(null)
const nameInput = ref<HTMLInputElement | null>(null)
const mobileNameInput = ref<HTMLInputElement | null>(null)

function isDesktopViewport(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true
  return window.matchMedia('(min-width: 640px)').matches
}

function focusName(): void {
  const target = isDesktopViewport() ? nameInput.value : mobileNameInput.value
  target?.focus()
}

function scrollToBottom(): void {
  if (isDesktopViewport()) {
    const el = scrollEl.value
    if (!el) return
    if (typeof el.scrollTo === 'function') {
      try {
        el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
        return
      } catch {
        /* jsdom u otros entornos sin scroll suave: usar asignación directa */
      }
    }
    el.scrollTop = el.scrollHeight
    return
  }
  try {
    window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' })
  } catch {
    /* sin scroll programático disponible: la fila nueva ya quedó al final */
  }
}

async function submitQuick(origin: EventTarget | null = null): Promise<void> {
  if (!props.onQuickAdd || quickSaving.value) return
  quickError.value = ''
  const name = quick.name.trim()
  if (name.length < 2) {
    quickError.value = 'Escribe al menos 2 caracteres para agregar al invitado.'
    ;(origin as HTMLInputElement | null)?.focus?.()
    return
  }
  if (!Number.isInteger(quick.companions) || quick.companions < 0 || quick.companions > 20) {
    quickError.value = 'Los acompañantes deben estar entre 0 y 20.'
    return
  }
  quickSaving.value = true
  try {
    await props.onQuickAdd({
      name,
      groupName: quick.groupName.trim() || 'Sin grupo',
      relationLabel: quick.relationLabel.trim() || 'Invitado',
      invitedByOrganizerId: quick.invitedByOrganizerId || null,
      rsvp: quick.rsvp,
      companions: quick.companions,
    })
    quick.name = ''
    quick.companions = 0
    await nextTick()
    scrollToBottom()
    focusName()
  } catch (cause) {
    quickError.value = cause instanceof ApiError ? cause.message : 'No pudimos agregar el invitado.'
    focusName()
  } finally {
    quickSaving.value = false
  }
}
</script>
<template>
  <div v-if="loading" class="grid min-h-48 place-items-center">
    <span class="loading loading-spinner loading-lg text-primary"></span>
  </div>
  <div v-else>
    <div class="grid gap-1.5 p-2 sm:hidden">
      <div v-for="guest in guests" :key="guest.id" class="rounded-lg border border-base-300 bg-base-100">
        <button
          class="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded-lg px-2.5 py-2 text-left transition hover:bg-base-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          @click="emit('edit', guest)"
        >
          <GuestAvatar :name="guest.name" :avatar="guest.avatar" size="sm" />
          <span class="min-w-0">
            <strong class="block truncate text-sm leading-tight">{{ guest.name }}</strong>
            <span class="block truncate text-xs opacity-55">
              {{ guest.relationLabel }} · {{ guest.companions + 1 }} pers.
            </span>
            <GuestGroupBadge :name="guest.groupName" :color="colors.get(groupNameKey(guest.groupName))" />
            <span v-if="organizerName(guest)" class="block truncate text-xs opacity-55">
              Por parte de {{ organizerName(guest) }}
            </span>
          </span>
          <span
            class="badge badge-sm"
            :class="
              guest.rsvp === 'confirmed'
                ? 'badge-success badge-soft'
                : guest.rsvp === 'pending'
                  ? 'badge-warning badge-soft'
                  : 'badge-error badge-soft'
            "
            >{{ status[guest.rsvp] }}</span
          >
        </button>
        <label class="flex items-center gap-2 border-t border-base-300 px-3 py-2 text-xs">
          <input
            type="checkbox"
            class="checkbox checkbox-sm"
            :checked="guest.invitationSent"
            :disabled="!canEditInvitations || savingInvitations.includes(guest.id)"
            :aria-label="`Invitación enviada a ${guest.name}`"
            @click.prevent="emit('invitationChange', guest, !guest.invitationSent)"
          />
          Invitado
        </label>
      </div>
      <form v-if="onQuickAdd" class="flex gap-2" @submit.prevent="submitQuick($event.target)">
        <input
          ref="mobileNameInput"
          v-model="quick.name"
          class="input flex-1"
          :class="{ 'input-error': Boolean(quickError) }"
          placeholder="Nombre del invitado…"
          aria-label="Nombre del nuevo invitado"
          :aria-invalid="Boolean(quickError)"
          autocomplete="off"
        />
        <button
          type="submit"
          class="btn btn-primary btn-square"
          :disabled="quickSaving"
          aria-label="Agregar invitado rápido"
        >
          <span v-if="quickSaving" class="loading loading-spinner loading-xs"></span>
          <Plus v-else class="size-4" />
        </button>
      </form>
      <p v-if="onQuickAdd && quickError" class="px-1 text-xs text-error" role="alert">{{ quickError }}</p>
    </div>
    <div ref="scrollEl" class="hidden max-h-[60vh] overflow-auto sm:block">
      <table class="table">
        <thead class="sticky top-0 z-10 bg-base-100">
          <tr>
            <th class="w-8"><span class="sr-only">Acompañantes</span></th>
            <th
              v-for="column in visibleColumns"
              :key="column.key"
              :aria-sort="sortAria(column.key)"
              :class="{ 'text-right': column.key === 'companions', 'text-center': column.key === 'invitationSent' }"
            >
              <button
                type="button"
                class="inline-flex items-center gap-1 font-bold hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                :class="{
                  'flex-row-reverse': column.key === 'companions',
                  'tooltip tooltip-bottom': column.key === 'invitationSent',
                }"
                :data-tip="column.key === 'invitationSent' ? 'Invitación enviada' : undefined"
                :aria-label="`Ordenar por ${column.key === 'invitationSent' ? 'invitación enviada' : column.label}`"
                @click="emit('sortChange', column.key)"
              >
                <Send v-if="column.key === 'invitationSent'" class="size-4" aria-hidden="true" />
                <template v-else>{{ column.label }}</template>
                <ArrowUp
                  v-if="props.sort === column.key && props.direction === 'ASC'"
                  class="size-3.5"
                  aria-hidden="true"
                />
                <ArrowDown v-else-if="props.sort === column.key" class="size-3.5" aria-hidden="true" />
                <ChevronsUpDown v-else class="size-3.5 opacity-40" aria-hidden="true" />
              </button>
            </th>
            <th><span class="sr-only">Acciones</span></th>
          </tr>
        </thead>
        <tbody>
          <template v-for="guest in guests" :key="guest.id">
            <tr class="cursor-pointer hover:bg-base-200" @click="emit('edit', guest)">
              <td class="w-8">
                <button
                  v-if="guest.companions > 0"
                  type="button"
                  class="btn btn-ghost btn-square btn-xs"
                  :aria-expanded="isExpanded(guest.id)"
                  :aria-controls="`companions-${guest.id}`"
                  :aria-label="`${isExpanded(guest.id) ? 'Ocultar' : 'Mostrar'} acompañantes de ${guest.name}`"
                  @click.stop="toggleExpanded(guest.id)"
                >
                  <ChevronDown
                    class="size-4 transition-transform"
                    :class="{ 'rotate-180': isExpanded(guest.id) }"
                    aria-hidden="true"
                  />
                </button>
              </td>
              <td v-if="isColumnVisible('name')">
                <div class="flex items-center gap-3">
                  <GuestAvatar :name="guest.name" :avatar="guest.avatar" />
                  <div>
                    <div class="font-bold">{{ guest.name }}</div>
                    <div class="text-xs opacity-45">{{ guest.email || guest.phone || 'Sin contacto' }}</div>
                  </div>
                </div>
              </td>
              <td v-if="isColumnVisible('groupName')">
                <GuestGroupBadge :name="guest.groupName" :color="colors.get(groupNameKey(guest.groupName))" />
              </td>
              <td v-if="isColumnVisible('relationLabel')">{{ guest.relationLabel }}</td>
              <td v-if="isColumnVisible('invitedByOrganizerId')">
                {{ organizerName(guest) ?? '—' }}
              </td>
              <td v-if="isColumnVisible('rsvp')">
                <span
                  class="badge badge-sm"
                  :class="
                    guest.rsvp === 'confirmed'
                      ? 'badge-success badge-soft'
                      : guest.rsvp === 'pending'
                        ? 'badge-warning badge-soft'
                        : 'badge-error badge-soft'
                  "
                  >{{ status[guest.rsvp] }}</span
                >
              </td>
              <td v-if="isColumnVisible('companions')" class="text-right">
                <span class="font-semibold">{{ guest.companions + 1 }}</span>
                <span v-if="guest.companions > 0" class="ml-1 text-xs opacity-55">(+{{ guest.companions }})</span>
              </td>
              <td v-if="isColumnVisible('invitationSent')" class="text-center">
                <input
                  type="checkbox"
                  class="checkbox checkbox-sm"
                  :checked="guest.invitationSent"
                  :disabled="!canEditInvitations || savingInvitations.includes(guest.id)"
                  :aria-label="`Invitación enviada a ${guest.name}`"
                  @click.stop.prevent="emit('invitationChange', guest, !guest.invitationSent)"
                />
              </td>
              <td>
                <button
                  class="btn btn-ghost btn-square btn-sm"
                  :aria-label="`Editar a ${guest.name}`"
                  @click.stop="emit('edit', guest)"
                >
                  <MoreHorizontal class="size-4" />
                </button>
              </td>
            </tr>
            <tr v-if="isExpanded(guest.id)" :id="`companions-${guest.id}`" class="bg-base-200/50 hover:bg-base-200/50">
              <td></td>
              <td :colspan="expandColspan">
                <ul class="space-y-0.5 py-1" :aria-label="`Acompañantes de ${guest.name}`">
                  <li
                    v-for="number in guest.companions"
                    :key="number"
                    class="flex min-w-0 items-center gap-2 text-sm text-base-content/75"
                  >
                    <span class="min-w-0 flex-1 truncate">{{
                      guest.companionNames?.[number - 1]?.trim() || `Acompañante ${number} (sin nombre)`
                    }}</span>
                    <span>{{ status[guest.companionRsvps?.[number - 1] ?? 'pending'] }}</span>
                  </li>
                </ul>
              </td>
            </tr>
          </template>
        </tbody>
        <tfoot v-if="onQuickAdd" class="sticky bottom-0 z-10 bg-base-100">
          <tr class="border-t border-base-300">
            <td></td>
            <td v-if="isColumnVisible('name')" class="min-w-52">
              <input
                ref="nameInput"
                v-model="quick.name"
                class="input input-sm w-full"
                :class="{ 'input-error': Boolean(quickError) }"
                placeholder="Nombre del invitado…"
                aria-label="Nombre del nuevo invitado"
                :aria-invalid="Boolean(quickError)"
                autocomplete="off"
                @keydown.enter="submitQuick($event.target)"
              />
              <p v-if="quickError" class="mt-1 text-xs text-error" role="alert">{{ quickError }}</p>
            </td>
            <td v-if="isColumnVisible('groupName')">
              <input
                v-model="quick.groupName"
                class="input input-sm w-full min-w-28"
                list="quick-group-options"
                placeholder="Grupo"
                aria-label="Grupo del nuevo invitado"
                autocomplete="off"
                @keydown.enter="submitQuick($event.target)"
              />
              <datalist id="quick-group-options">
                <option v-for="option in groupNames" :key="option" :value="option" />
              </datalist>
            </td>
            <td v-if="isColumnVisible('relationLabel')">
              <input
                v-model="quick.relationLabel"
                class="input input-sm w-full min-w-28"
                list="quick-relation-options"
                placeholder="Relación"
                aria-label="Relación del nuevo invitado"
                autocomplete="off"
                @keydown.enter="submitQuick($event.target)"
              />
              <datalist id="quick-relation-options">
                <option v-for="option in relationOptions" :key="option" :value="option" />
              </datalist>
            </td>
            <td v-if="isColumnVisible('invitedByOrganizerId')">
              <select
                v-if="organizers.length"
                v-model="quick.invitedByOrganizerId"
                class="select select-sm w-full min-w-32"
                aria-label="Por parte de"
              >
                <option value="">Sin especificar</option>
                <option v-for="organizer in organizers" :key="organizer.id" :value="organizer.id">
                  {{ organizer.name }}
                </option>
              </select>
            </td>
            <td v-if="isColumnVisible('rsvp')">
              <select v-model="quick.rsvp" class="select select-sm w-full min-w-32" aria-label="Confirmación">
                <option value="pending">Pendiente</option>
                <option value="confirmed">Confirmado</option>
                <option value="declined">No asiste</option>
              </select>
            </td>
            <td v-if="isColumnVisible('companions')">
              <input
                v-model.number="quick.companions"
                class="input input-sm w-20"
                type="number"
                min="0"
                max="20"
                aria-label="Acompañantes del nuevo invitado"
                @keydown.enter="submitQuick($event.target)"
              />
            </td>
            <td v-if="isColumnVisible('invitationSent')"></td>
            <td>
              <button
                class="btn btn-primary btn-sm btn-square"
                :disabled="quickSaving"
                aria-label="Agregar invitado rápido"
                @click="submitQuick()"
              >
                <span v-if="quickSaving" class="loading loading-spinner loading-xs"></span>
                <Plus v-else class="size-4" />
              </button>
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  </div>
</template>
