<script setup lang="ts">
import { MoreHorizontal, Plus } from '@lucide/vue'
import { nextTick, reactive, ref, watch } from 'vue'
import { GUEST_GROUP_OPTIONS } from '../constants/guest-options'
import { ApiError } from '../services/api'
import type { GuestPayload } from '../stores/guests'
import type { Guest, GuestSide, RsvpStatus } from '../types'
import GuestAvatar from './GuestAvatar.vue'

const props = withDefaults(
  defineProps<{
    guests: Guest[]
    loading?: boolean
    relationOptions?: string[]
    onQuickAdd?: (payload: GuestPayload) => Promise<unknown>
  }>(),
  { loading: false, relationOptions: () => [], onQuickAdd: undefined },
)
const emit = defineEmits<{ edit: [guest: Guest] }>()
const status: Record<RsvpStatus, string> = { confirmed: 'Confirmado', pending: 'Pendiente', declined: 'No asiste' }
const side = { groom: 'Novio', bride: 'Novia' } as const

interface QuickAddDraft {
  name: string
  groupName: string
  relationLabel: string
  invitedBySide: GuestSide | ''
  rsvp: RsvpStatus
  companions: number
}

const quick = reactive<QuickAddDraft>({
  name: '',
  groupName: '',
  relationLabel: '',
  invitedBySide: '',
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
      invitedBySide: quick.invitedBySide || null,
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

const previousCount = ref(props.guests.length)
watch(
  () => props.guests.length,
  (count) => {
    if (count > previousCount.value && previousCount.value > 0 && !props.loading) scrollToBottom()
    previousCount.value = count
  },
)
</script>
<template>
  <div v-if="loading" class="grid min-h-48 place-items-center">
    <span class="loading loading-spinner loading-lg text-primary"></span>
  </div>
  <div v-else>
    <div class="grid gap-1.5 p-2 sm:hidden">
      <button
        v-for="guest in guests"
        :key="guest.id"
        class="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded-lg border border-base-300 bg-base-100 px-2.5 py-2 text-left transition hover:bg-base-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        @click="emit('edit', guest)"
      >
        <GuestAvatar :name="guest.name" :avatar="guest.avatar" size="sm" />
        <span class="min-w-0">
          <strong class="block truncate text-sm leading-tight">{{ guest.name }}</strong>
          <span class="block truncate text-xs opacity-55"
            >{{ guest.relationLabel }} · {{ guest.groupName }} · {{ guest.companions + 1 }}
            pers.</span
          >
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
            <th>Invitado</th>
            <th>Grupo</th>
            <th>Relación</th>
            <th>Por parte de</th>
            <th>Confirmación</th>
            <th class="text-right">Personas</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="guest in guests"
            :key="guest.id"
            class="cursor-pointer hover:bg-base-200"
            @click="emit('edit', guest)"
          >
            <td>
              <div class="flex items-center gap-3">
                <GuestAvatar :name="guest.name" :avatar="guest.avatar" />
                <div>
                  <div class="font-bold">{{ guest.name }}</div>
                  <div class="text-xs opacity-45">{{ guest.email || guest.phone || 'Sin contacto' }}</div>
                </div>
              </div>
            </td>
            <td>
              <span class="badge badge-ghost badge-sm">{{ guest.groupName }}</span>
            </td>
            <td>{{ guest.relationLabel }}</td>
            <td>{{ guest.invitedBySide ? side[guest.invitedBySide] : '—' }}</td>
            <td>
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
            <td class="text-right">
              <span class="font-semibold">{{ guest.companions + 1 }}</span>
              <span v-if="guest.companions > 0" class="ml-1 text-xs opacity-55">(+{{ guest.companions }})</span>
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
        </tbody>
        <tfoot v-if="onQuickAdd" class="sticky bottom-0 z-10 bg-base-100">
          <tr class="border-t border-base-300">
            <td class="min-w-52">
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
            <td>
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
                <option v-for="option in GUEST_GROUP_OPTIONS" :key="option" :value="option" />
              </datalist>
            </td>
            <td>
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
            <td>
              <select v-model="quick.invitedBySide" class="select select-sm w-full min-w-32" aria-label="Por parte de">
                <option value="">Sin especificar</option>
                <option value="groom">Novio</option>
                <option value="bride">Novia</option>
              </select>
            </td>
            <td>
              <select v-model="quick.rsvp" class="select select-sm w-full min-w-32" aria-label="Confirmación">
                <option value="pending">Pendiente</option>
                <option value="confirmed">Confirmado</option>
                <option value="declined">No asiste</option>
              </select>
            </td>
            <td>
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
