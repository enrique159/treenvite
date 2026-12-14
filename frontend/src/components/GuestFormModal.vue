<script setup lang="ts">
import useVuelidate from '@vuelidate/core'
import { between, email, helpers, integer, maxLength, minLength, required } from '@vuelidate/validators'
import { Check, Copy } from '@lucide/vue'
import { computed, nextTick, reactive, ref, useId, watch } from 'vue'
import { randomGuestAvatar, validGuestAvatarText, type GuestAvatar } from '../constants/guest-avatar'
import { groupColors, groupNameKey, groupOptions } from '../constants/guest-group-tags'
import type { EventOrganizerOption, Guest, GuestGroupTag, RsvpStatus } from '../types'
import type { GuestPayload } from '../stores/guests'
import EditableCombobox from './EditableCombobox.vue'
import FormFieldError from './FormFieldError.vue'
import GuestAvatarEditor from './GuestAvatarEditor.vue'
import GuestGroupBadge from './GuestGroupBadge.vue'

const props = withDefaults(
  defineProps<{
    open: boolean
    guest: Guest | null
    guests: Guest[]
    relationOptions?: string[]
    organizers?: EventOrganizerOption[]
    groupTags?: GuestGroupTag[]
    parentId?: string | null
    busy?: boolean
  }>(),
  { relationOptions: () => [], organizers: () => [], groupTags: () => [], parentId: null, busy: false },
)
const groupNames = computed(() => groupOptions(props.groupTags))
const colors = computed(() => groupColors(props.groupTags))
const emit = defineEmits<{ close: []; save: [payload: GuestPayload]; remove: [guest: Guest] }>()

interface GuestFormState {
  name: string
  email: string
  phone: string
  groupName: string
  relationLabel: string
  invitedByOrganizerId: string
  rsvp: RsvpStatus
  companions: number | ''
  companionNames: string[]
  companionRsvps: RsvpStatus[]
  dietary: string
  notes: string
  parentId: string | null
  avatar: GuestAvatar
}

const form = reactive<GuestFormState>({
  name: '',
  email: '',
  phone: '',
  groupName: '',
  relationLabel: '',
  invitedByOrganizerId: '',
  rsvp: 'pending',
  companions: 0,
  companionNames: [],
  companionRsvps: [],
  dietary: '',
  notes: '',
  parentId: null,
  avatar: randomGuestAvatar(),
})

const tabs = [
  { id: 'information', label: 'Información' },
  { id: 'customization', label: 'Personalización' },
  { id: 'extras', label: 'Extras' },
] as const
type TabId = (typeof tabs)[number]['id']
const activeTab = ref<TabId>('information')
const modalId = useId()
const scrollArea = ref<HTMLElement | null>(null)
const companionCount = computed(() => {
  const count = form.companions
  return Number.isInteger(count) && typeof count === 'number' && count >= 0 && count <= 20 ? count : 0
})

watch(activeTab, () => {
  if (scrollArea.value) scrollArea.value.scrollTop = 0
})

const rules = {
  name: {
    required: helpers.withMessage('El nombre es obligatorio.', required),
    minLength: helpers.withMessage('Escribe al menos 2 caracteres.', minLength(2)),
    maxLength: helpers.withMessage('El nombre no puede superar 160 caracteres.', maxLength(160)),
  },
  email: {
    email: helpers.withMessage('Escribe un correo electrónico válido.', email),
  },
  phone: {
    digits: helpers.withMessage('Usa únicamente entre 7 y 15 números.', helpers.regex(/^\d{7,15}$/)),
  },
  groupName: {
    maxLength: helpers.withMessage('El grupo no puede superar 100 caracteres.', maxLength(100)),
  },
  relationLabel: {
    maxLength: helpers.withMessage('La relación no puede superar 80 caracteres.', maxLength(80)),
    letters: helpers.withMessage(
      'Usa únicamente letras y espacios.',
      (value: string) => !value || value === props.guest?.relationLabel || /^\p{L}+(?:\s+\p{L}+)*$/u.test(value),
    ),
  },
  companions: {
    required: helpers.withMessage('Indica el número de acompañantes.', required),
    integer: helpers.withMessage('Usa un número entero.', integer),
    between: helpers.withMessage('Debe estar entre 0 y 20.', between(0, 20)),
  },
  avatar: {
    text: helpers.withMessage(
      'Escribe entre 1 y 4 caracteres para el avatar.',
      (avatar: GuestAvatar) => avatar.mode !== 'text' || validGuestAvatarText(avatar.text ?? ''),
    ),
  },
}

const v$ = useVuelidate(rules, form)

watch(
  () => [props.open, props.guest, props.parentId] as const,
  () => {
    if (!props.open) return
    activeTab.value = 'information'
    const guest = props.guest
    Object.assign(form, {
      name: guest?.name ?? '',
      email: guest?.email ?? '',
      phone: guest?.phone ?? '',
      groupName: guest?.groupName ?? '',
      relationLabel: guest?.relationLabel ?? '',
      invitedByOrganizerId: guest?.invitedByOrganizerId ?? '',
      rsvp: guest?.rsvp ?? ('pending' as RsvpStatus),
      companions: guest?.companions ?? 0,
      companionNames: [...(guest?.companionNames ?? [])],
      companionRsvps: [...(guest?.companionRsvps ?? [])],
      dietary: guest?.dietary ?? '',
      notes: guest?.notes ?? '',
      parentId: guest?.parentId ?? props.parentId ?? null,
      avatar: guest?.avatar ? { ...guest.avatar } : randomGuestAvatar(),
    })
    void nextTick(() => v$.value.$reset())
  },
  { immediate: true },
)

const idCopied = ref(false)

async function copyGuestId(): Promise<void> {
  if (!props.guest?.id) return
  try {
    await navigator.clipboard.writeText(props.guest.id)
    idCopied.value = true
    window.setTimeout(() => (idCopied.value = false), 2000)
  } catch {
    idCopied.value = false
  }
}

watch(
  () => props.guest?.id,
  () => {
    idCopied.value = false
  },
)

function maskPhone(event: Event): void {
  const input = event.currentTarget as HTMLInputElement
  const digits = input.value.replace(/\D/g, '').slice(0, 15)
  input.value = digits
  form.phone = digits
}

function moveTabFocus(event: KeyboardEvent, index: number): void {
  let nextIndex: number
  switch (event.key) {
    case 'ArrowLeft':
      nextIndex = (index + tabs.length - 1) % tabs.length
      break
    case 'ArrowRight':
      nextIndex = (index + 1) % tabs.length
      break
    case 'Home':
      nextIndex = 0
      break
    case 'End':
      nextIndex = tabs.length - 1
      break
    default:
      return
  }
  event.preventDefault()
  const tab = tabs[nextIndex]!
  activeTab.value = tab.id
  document.getElementById(`${modalId}-tab-${tab.id}`)?.focus()
}

async function submit(): Promise<void> {
  if (!(await v$.value.$validate())) {
    const validation = v$.value
    const fieldsByTab = {
      information: [
        validation.name,
        validation.email,
        validation.phone,
        validation.groupName,
        validation.relationLabel,
      ],
      customization: [validation.avatar],
      extras: [validation.companions],
    }
    const invalidTab = tabs.find(({ id }) => fieldsByTab[id].some((field) => field.$invalid))
    if (invalidTab) {
      activeTab.value = invalidTab.id
      await nextTick()
      document
        .getElementById(`${modalId}-panel-${invalidTab.id}`)
        ?.querySelector<HTMLElement>('[aria-invalid="true"]')
        ?.focus()
    }
    return
  }
  const relationLabel = form.relationLabel.trim() || 'Invitado'
  const { color, mode, text, icon } = form.avatar
  const payload: GuestPayload = {
    name: form.name.trim(),
    email: form.email.trim() || null,
    phone: form.phone || null,
    groupName: form.groupName.trim() || 'Sin grupo',
    rsvp: form.rsvp,
    companions: companionCount.value,
    companionNames: Array.from(
      { length: companionCount.value },
      (_, index) => form.companionNames[index]?.trim() ?? '',
    ),
    companionRsvps: Array.from({ length: companionCount.value }, (_, index) => form.companionRsvps[index] ?? 'pending'),
    dietary: form.dietary.trim() || null,
    notes: form.notes.trim() || null,
    parentId: form.parentId,
    avatar: { color, mode, ...(mode === 'text' && { text: text?.trim() }), ...(mode === 'icon' && { icon }) },
    version: props.guest?.version,
  }
  if (!props.guest || relationLabel !== props.guest.relationLabel) payload.relationLabel = relationLabel
  const organizerId = form.invitedByOrganizerId || null
  if (organizerId !== (props.guest?.invitedByOrganizerId ?? null)) payload.invitedByOrganizerId = organizerId
  emit('save', payload)
}
</script>

<template>
  <div v-if="open" class="modal modal-open" role="dialog" aria-modal="true" :aria-labelledby="`${modalId}-title`">
    <div class="modal-box flex max-h-[calc(100svh-2rem)] max-w-3xl flex-col overflow-hidden p-0">
      <button class="btn btn-circle btn-ghost absolute right-3 top-3" aria-label="Cerrar" @click="emit('close')">
        ✕
      </button>
      <header class="shrink-0 px-4 pb-1 pt-5 sm:px-7 sm:pt-7">
        <p class="text-xs font-bold uppercase tracking-[0.18em] text-primary">
          {{ guest ? 'Editar persona' : parentId ? 'Nueva relación' : 'Nuevo invitado' }}
        </p>
        <h2 :id="`${modalId}-title`" class="mt-2 truncate pr-10 font-display text-3xl">
          {{ guest?.name || 'Agregar invitado' }}
        </h2>
        <p v-if="guest" class="mt-1 flex min-w-0 items-center gap-1 text-xs opacity-60">
          <span class="truncate font-mono" :title="guest.id">ID: {{ guest.id }}</span>
          <button
            type="button"
            class="btn btn-ghost btn-xs btn-square shrink-0"
            :aria-label="idCopied ? 'ID copiado' : 'Copiar ID del invitado'"
            :title="idCopied ? 'ID copiado' : 'Copiar ID'"
            @click="copyGuestId"
          >
            <Check v-if="idCopied" class="size-3.5 text-success" />
            <Copy v-else class="size-3.5" />
          </button>
        </p>
        <div
          role="tablist"
          aria-label="Formulario de invitado"
          class="tabs tabs-box mt-4 grid w-full grid-cols-[1fr_auto_1fr] sm:grid-cols-3"
        >
          <button
            v-for="(tab, index) in tabs"
            :id="`${modalId}-tab-${tab.id}`"
            :key="tab.id"
            type="button"
            role="tab"
            :aria-selected="activeTab === tab.id"
            :aria-controls="`${modalId}-panel-${tab.id}`"
            :tabindex="activeTab === tab.id ? 0 : -1"
            class="tab min-w-0 px-2 text-xs focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary sm:text-sm"
            :class="{ 'tab-active': activeTab === tab.id }"
            @click="activeTab = tab.id"
            @keydown="moveTabFocus($event, index)"
          >
            {{ tab.label }}
          </button>
        </div>
      </header>
      <form class="flex min-h-0 flex-col" novalidate @submit.prevent="submit">
        <div ref="scrollArea" class="min-h-0 overflow-y-auto px-4 py-4 sm:px-7">
          <section
            v-show="activeTab === 'information'"
            :id="`${modalId}-panel-information`"
            :aria-labelledby="`${modalId}-tab-information`"
            role="tabpanel"
            class="grid gap-4 sm:grid-cols-2"
          >
            <label class="grid gap-1.5 sm:col-span-2">
              <span class="text-xs font-semibold">Nombre completo</span>
              <input
                v-model="form.name"
                class="input w-full"
                :class="{ 'input-error': v$.name.$error }"
                autocomplete="name"
                aria-describedby="guest-name-error"
                :aria-invalid="v$.name.$error"
                @blur="v$.name.$touch()"
              />
              <FormFieldError id="guest-name-error" :errors="v$.name.$errors" />
            </label>
            <label class="grid content-start gap-1.5">
              <span class="text-xs font-semibold">Correo <span class="font-normal opacity-50">(opcional)</span></span>
              <input
                v-model.trim="form.email"
                class="input w-full"
                :class="{ 'input-error': v$.email.$error }"
                type="email"
                autocomplete="email"
                placeholder="persona@correo.com"
                aria-describedby="guest-email-error"
                :aria-invalid="v$.email.$error"
                @blur="v$.email.$touch()"
              />
              <FormFieldError id="guest-email-error" :errors="v$.email.$errors" />
            </label>
            <label class="grid content-start gap-1.5">
              <span class="text-xs font-semibold">Teléfono <span class="font-normal opacity-50">(opcional)</span></span>
              <input
                :value="form.phone"
                class="input w-full"
                :class="{ 'input-error': v$.phone.$error }"
                type="text"
                inputmode="numeric"
                autocomplete="tel"
                maxlength="15"
                pattern="[0-9]*"
                placeholder="6691234567"
                aria-describedby="guest-phone-help guest-phone-error"
                :aria-invalid="v$.phone.$error"
                @input="maskPhone"
                @blur="v$.phone.$touch()"
              />
              <span id="guest-phone-help" class="text-[11px] opacity-50">De 7 a 15 dígitos, sin espacios.</span>
              <FormFieldError id="guest-phone-error" :errors="v$.phone.$errors" />
            </label>
            <div class="grid content-start gap-1.5">
              <label for="guest-group" class="text-xs font-semibold">Grupo</label>
              <EditableCombobox
                id="guest-group"
                v-model="form.groupName"
                label="grupo"
                :options="groupNames"
                placeholder="Selecciona o escribe un grupo"
                :invalid="v$.groupName.$error"
                described-by="guest-group-help guest-group-error"
                @blur="v$.groupName.$touch()"
              >
                <template #option="{ option }">
                  <GuestGroupBadge :name="option" :color="colors.get(groupNameKey(option))" />
                </template>
              </EditableCombobox>
              <span id="guest-group-help" class="text-[11px] opacity-50">También puedes escribir un grupo nuevo.</span>
              <FormFieldError id="guest-group-error" :errors="v$.groupName.$errors" />
            </div>
            <div class="grid content-start gap-1.5">
              <label for="guest-relation" class="text-xs font-semibold">Relación</label>
              <EditableCombobox
                id="guest-relation"
                v-model="form.relationLabel"
                label="relación"
                :options="relationOptions"
                placeholder="Selecciona o escribe una relación"
                :invalid="v$.relationLabel.$error"
                described-by="guest-relation-help guest-relation-error"
                @blur="v$.relationLabel.$touch()"
              />
              <span id="guest-relation-help" class="text-[11px] opacity-50"
                >También puedes escribir una relación nueva usando sólo letras y espacios.</span
              >
              <FormFieldError id="guest-relation-error" :errors="v$.relationLabel.$errors" />
            </div>
            <label v-if="organizers.length" class="grid gap-1.5">
              <span class="text-xs font-semibold">Por parte de</span>
              <select v-model="form.invitedByOrganizerId" class="select w-full">
                <option value="">Sin especificar</option>
                <option v-for="organizer in organizers" :key="organizer.id" :value="organizer.id">
                  {{ organizer.name }}
                </option>
              </select>
            </label>
            <label class="grid gap-1.5"
              ><span class="text-xs font-semibold">Relacionado con</span
              ><select v-model="form.parentId" class="select w-full">
                <option :value="null">Sin relación superior</option>
                <option
                  v-if="guest?.parentId && !guests.some((option) => option.id === guest?.parentId)"
                  :value="guest.parentId"
                >
                  Relación actual
                </option>
                <option
                  v-for="option in guests.filter((item) => item.id !== guest?.id)"
                  :key="option.id"
                  :value="option.id"
                >
                  {{ option.organizerOrder != null ? `${option.name} (Organizador)` : option.name }}
                </option>
              </select></label
            >
            <label class="grid gap-1.5"
              ><span class="text-xs font-semibold">Confirmación</span
              ><select v-model="form.rsvp" class="select w-full">
                <option value="pending">Pendiente</option>
                <option value="confirmed">Confirmado</option>
                <option value="declined">No asiste</option>
              </select></label
            >
            <label class="grid gap-1.5"
              ><span class="text-xs font-semibold">Alimentación</span
              ><input v-model="form.dietary" class="input w-full"
            /></label>
          </section>
          <section
            v-show="activeTab === 'customization'"
            :id="`${modalId}-panel-customization`"
            :aria-labelledby="`${modalId}-tab-customization`"
            role="tabpanel"
          >
            <GuestAvatarEditor v-model="form.avatar" :name="form.name" :invalid="v$.avatar.$error">
              <FormFieldError id="guest-avatar-error" :errors="v$.avatar.$errors" />
            </GuestAvatarEditor>
          </section>
          <section
            v-show="activeTab === 'extras'"
            :id="`${modalId}-panel-extras`"
            :aria-labelledby="`${modalId}-tab-extras`"
            role="tabpanel"
            class="grid gap-4 sm:grid-cols-2"
          >
            <label class="grid content-start gap-1.5">
              <span class="text-xs font-semibold">Número de acompañantes</span>
              <input
                id="guest-companions"
                v-model.number="form.companions"
                class="input w-full"
                :class="{ 'input-error': v$.companions.$error }"
                type="number"
                min="0"
                max="20"
                aria-describedby="guest-companions-error"
                :aria-invalid="v$.companions.$error"
                @blur="v$.companions.$touch()"
              />
              <FormFieldError id="guest-companions-error" :errors="v$.companions.$errors" />
            </label>
            <fieldset v-if="companionCount > 0" class="grid min-w-0 gap-3 sm:col-span-2 sm:grid-cols-2">
              <legend class="mb-2 text-sm font-semibold">
                Acompañantes <span class="font-normal text-base-content/65">(nombres opcionales)</span>
              </legend>
              <div
                v-for="number in companionCount"
                :key="number"
                class="grid gap-2 rounded-box border border-base-300 p-3"
              >
                <label class="grid gap-1.5">
                  <span class="text-xs font-semibold">Nombre del acompañante {{ number }}</span>
                  <input v-model="form.companionNames[number - 1]" class="input w-full" maxlength="160" />
                </label>
                <label class="grid gap-1.5">
                  <span class="text-xs font-semibold">Asistencia del acompañante {{ number }}</span>
                  <select
                    :value="form.companionRsvps[number - 1] ?? 'pending'"
                    class="select w-full"
                    @change="form.companionRsvps[number - 1] = ($event.target as HTMLSelectElement).value as RsvpStatus"
                  >
                    <option value="pending">Pendiente</option>
                    <option value="confirmed">Confirmado</option>
                    <option value="declined">No asiste</option>
                  </select>
                </label>
              </div>
            </fieldset>
            <label class="grid gap-1.5 sm:col-span-2"
              ><span class="text-xs font-semibold">Notas</span
              ><textarea v-model="form.notes" class="textarea min-h-24 w-full"></textarea>
            </label>
          </section>
        </div>
        <div
          class="modal-action m-0 shrink-0 flex-col-reverse gap-2 border-t border-base-300 px-4 py-3 sm:flex-row sm:justify-between sm:px-7 sm:py-4"
        >
          <button
            v-if="guest"
            type="button"
            class="btn btn-error btn-soft w-full sm:w-auto"
            :disabled="busy"
            @click="emit('remove', guest)"
          >
            Eliminar</button
          ><span v-else class="hidden sm:block"></span>
          <div class="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
            <button type="button" class="btn btn-ghost" @click="emit('close')">Cancelar</button>
            <button class="btn btn-primary" :disabled="busy">
              <span v-if="busy" class="loading loading-spinner loading-xs"></span>Guardar
            </button>
          </div>
        </div>
      </form>
    </div>
    <div class="modal-backdrop" @click="emit('close')"></div>
  </div>
</template>
