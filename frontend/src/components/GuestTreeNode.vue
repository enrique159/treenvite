<script setup lang="ts">
import { Pencil, Plus, Unlink, UserRoundPlus, UsersRound } from '@lucide/vue'
import { Handle, NodeToolbar, Position } from '@xyflow/vue'
import { computed } from 'vue'
import type { Guest } from '../types'
import GuestAvatar from './GuestAvatar.vue'
import GuestGroupBadge from './GuestGroupBadge.vue'
import InitialsAvatar from './InitialsAvatar.vue'
import { guestNodeMinHeight } from './guestTreeLayout'

const props = defineProps<{
  guest: Guest
  invitingOrganizer?: string
  groupColor?: string | null
  hasParent: boolean
  hasChildren: boolean
  selected: boolean
  editable: boolean
  busy: boolean
  match: boolean
}>()
const emit = defineEmits<{ edit: [guest: Guest]; add: [guest: Guest]; detach: [guestId: string] }>()

const statuses = {
  confirmed: { label: 'Confirmado', badge: 'bg-success/15', dot: 'bg-success' },
  pending: { label: 'Pendiente', badge: 'bg-warning/20', dot: 'bg-warning' },
  declined: { label: 'No asiste', badge: 'bg-error/12', dot: 'bg-error' },
}
const status = computed(() => statuses[props.guest.rsvp])
const organizer = computed(() => props.guest.organizerOrder != null)
const canDrag = computed(() => props.editable && !props.busy)
const subtitle = computed(() =>
  [
    props.guest.relationLabel,
    props.invitingOrganizer && `Por parte de ${props.invitingOrganizer}`,
  ]
    .filter(Boolean)
    .join(' · '),
)
const namedCompanions = computed(() =>
  (props.guest.companionNames ?? []).map((name) => (name ?? '').trim()).filter(Boolean),
)
const visibleCompanions = computed(() => namedCompanions.value.slice(0, 2))
const hiddenCompanionsCount = computed(() => namedCompanions.value.length - visibleCompanions.value.length)
</script>

<template>
  <article
    :data-guest-id="guest.id"
    :style="{ minHeight: `${guestNodeMinHeight}px` }"
    class="relative flex w-full flex-col justify-between rounded-2xl border bg-base-100 px-3.5 pb-2.5 pt-3 text-base-content shadow-[0_3px_8px_-4px_var(--color-secondary)] transition-shadow"
    :class="[
      match || selected
        ? 'border-primary ring-2 ring-primary/35'
        : organizer
          ? 'border-secondary/55'
          : 'border-base-300',
      canDrag && 'touch-none cursor-grab select-none active:cursor-grabbing',
      organizer && !editable && 'justify-center',
    ]"
    @touchstart="canDrag && $event.stopPropagation()"
  >
    <Handle
      type="target"
      :position="Position.Top"
      :connectable="false"
      class="guest-tree-port"
      :class="{ 'opacity-0': !hasParent }"
    />
    <div class="flex min-w-0 items-center gap-2.5">
      <InitialsAvatar v-if="organizer" :name="guest.name" size="md" />
      <GuestAvatar v-else :name="guest.name" :avatar="guest.avatar" size="md" />
      <div class="min-w-0 flex-1">
        <p class="truncate text-sm font-bold" :title="guest.name">{{ guest.name }}</p>
        <p v-if="organizer" class="mt-1 flex items-center gap-1 text-xs font-semibold text-secondary">
          <UsersRound class="size-3.5 shrink-0" aria-hidden="true" /> Organizador del evento
        </p>
        <div v-else class="mt-0.5 flex min-w-0 items-center gap-1.5">
          <span v-if="guest.groupName && guest.groupName !== 'Sin grupo'" class="min-w-0 max-w-[55%] shrink-0">
            <GuestGroupBadge :name="guest.groupName" :color="groupColor" />
          </span>
          <p class="min-w-0 truncate text-xs text-base-content/75" :title="subtitle">{{ subtitle }}</p>
        </div>
      </div>
      <button
        v-if="editable && !organizer"
        type="button"
        class="btn btn-square btn-ghost nodrag nopan -mr-1 size-8 shrink-0 text-secondary"
        :aria-label="`Editar a ${guest.name}`"
        title="Editar invitado"
        :disabled="busy"
        @click.stop="emit('edit', guest)"
      >
        <Pencil class="size-4" aria-hidden="true" />
      </button>
    </div>
    <div v-if="!organizer || editable" class="flex min-w-0 flex-col gap-1.5 border-t border-base-300/80 pt-2">
      <ul
        v-if="!organizer && visibleCompanions.length"
        class="min-w-0 space-y-0.5 pb-1"
        :aria-label="`Acompañantes de ${guest.name}`"
      >
        <li
          v-for="(name, index) in visibleCompanions"
          :key="`${name}-${index}`"
          class="flex min-w-0 items-center gap-1.5 text-xs text-base-content/75"
        >
          <span class="size-1.5 shrink-0 rounded-full bg-secondary/60" aria-hidden="true"></span>
          <span class="min-w-0 flex-1 truncate" :title="name">{{ name }}</span>
        </li>
        <li v-if="hiddenCompanionsCount > 0" class="text-xs font-semibold text-secondary">
          + {{ hiddenCompanionsCount }} más
        </li>
      </ul>
      <div class="flex min-w-0 items-center gap-2">
        <span
          v-if="!organizer"
          class="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-xs font-semibold"
          :class="status.badge"
        >
          <span class="size-1.5 rounded-full" :class="status.dot" aria-hidden="true"></span>
          {{ status.label }}
        </span>
        <span
          v-if="!organizer && guest.companions"
          class="inline-flex items-center gap-1 text-xs font-semibold text-base-content/75"
          :title="`${guest.companions} acompañantes`"
        >
          <UserRoundPlus class="size-3.5" aria-hidden="true" />
          <span aria-hidden="true">{{ guest.companions }}</span>
          <span class="sr-only">{{ guest.companions }} acompañantes</span>
        </span>
        <button
          v-if="editable"
          type="button"
          class="btn btn-ghost nodrag nopan -my-1 -mr-0.5 ml-auto h-8 min-h-0 text-secondary"
          :class="organizer ? 'btn-xs' : 'btn-square size-8'"
          :aria-label="`Agregar invitado relacionado con ${guest.name}`"
          title="Agregar invitado relacionado"
          :disabled="busy"
          @click.stop="emit('add', guest)"
        >
          <Plus class="size-4" aria-hidden="true" />
          <span v-if="organizer">Agregar invitado</span>
        </button>
      </div>
    </div>
    <Handle
      type="source"
      :position="Position.Bottom"
      :connectable="false"
      class="guest-tree-port"
      :class="{ 'opacity-0': !hasChildren }"
    />
    <NodeToolbar v-if="editable && hasParent && selected" :offset="12">
      <button
        type="button"
        class="btn btn-sm nodrag nopan border-base-300 bg-base-100 shadow-sm"
        :aria-label="`Separar a ${guest.name} de su relación superior`"
        :disabled="busy"
        @click.stop="emit('detach', guest.id)"
      >
        <Unlink class="size-3.5" aria-hidden="true" />Separar
      </button>
    </NodeToolbar>
  </article>
</template>

<style scoped>
/* Vue Flow positions the handles at the exact endpoints of each edge. */
.guest-tree-port {
  width: 9px;
  height: 9px;
  min-width: 0;
  min-height: 0;
  border: 2px solid var(--color-base-100);
  background: color-mix(in oklab, var(--color-secondary) 70%, var(--color-base-100));
  pointer-events: none;
}
</style>
