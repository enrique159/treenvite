<script setup lang="ts">
import { Plus, X } from '@lucide/vue'
import { nextTick, useId } from 'vue'
import type { EventOrganizerDraft } from '../types'

const rows = defineModel<EventOrganizerDraft[]>({ required: true })
defineProps<{ disabled?: boolean; invalid?: boolean; editing?: boolean }>()
const id = useId()

async function add() {
  const index = rows.value.length
  rows.value = [...rows.value, { name: '', origin: null }]
  await nextTick()
  document.getElementById(`${id}-organizer-${index}`)?.focus()
}

function remove(index: number) {
  rows.value = rows.value.filter((_, rowIndex) => rowIndex !== index)
  void nextTick(() => document.getElementById(`${id}-organizer-${Math.min(index, rows.value.length - 1)}`)?.focus())
}
</script>

<template>
  <fieldset class="grid gap-3 border-t border-base-300 pt-3" :disabled="disabled">
    <legend class="pr-2 text-sm font-semibold">Organizadores</legend>
    <p class="text-sm text-base-content/75">
      Sus tarjetas encabezarán el árbol y podrás vincular invitados a ellas.
      <template v-if="editing && rows.length"
        >Al quitar un organizador, sus invitados directos pasan a ramas independientes.</template
      >
    </p>
    <div
      v-for="(row, index) in rows"
      :key="row.origin ?? `new-${index}`"
      class="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2"
    >
      <div class="grid gap-1.5">
        <label :for="`${id}-organizer-${index}`" class="text-xs font-semibold"
          >Nombre del organizador {{ index + 1 }}</label
        >
        <input
          :id="`${id}-organizer-${index}`"
          v-model="row.name"
          class="input w-full"
          :class="{ 'input-error': invalid && !row.name.trim() }"
          maxlength="160"
          required
          :aria-invalid="Boolean(invalid && !row.name.trim())"
          :aria-describedby="invalid ? `${id}-organizers-error` : undefined"
        />
      </div>
      <button
        type="button"
        class="btn btn-square btn-ghost"
        :aria-label="`Quitar organizador ${index + 1}`"
        @click="remove(index)"
      >
        <X class="size-4" aria-hidden="true" />
      </button>
    </div>
    <p v-if="invalid" :id="`${id}-organizers-error`" class="text-sm text-error" role="alert">
      Escribe un nombre de 1 a 160 caracteres para cada organizador.
    </p>
    <button v-if="!disabled" type="button" class="btn btn-sm btn-outline justify-self-start" @click="add()">
      <Plus class="size-4" aria-hidden="true" /> Agregar organizador
    </button>
    <p v-else-if="!rows.length" class="text-sm text-base-content/75">Por definir.</p>
  </fieldset>
</template>
