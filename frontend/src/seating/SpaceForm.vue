<script setup lang="ts">
import { ref, watch } from 'vue'
import { newSpace, type Space, type SpaceInput } from './model'
const p = defineProps<{ space?: Space; busy: boolean }>()
const emit = defineEmits<{
  preview: [background: SpaceInput['background']]
  save: [space: SpaceInput]
  upload: [file: File]
  remove: []
  cancel: []
}>()
const form = ref(newSpace())
watch(
  () => p.space?.id,
  () => {
    const s = p.space
    form.value = s
      ? {
          name: s.name,
          width: s.width,
          height: s.height,
          showSeats: s.showSeats ?? true,
          background: { ...s.background },
        }
      : newSpace()
  },
  { immediate: true },
)
watch(
  () => form.value.background,
  (b) => emit('preview', { ...b }),
  { deep: true, immediate: true },
)
</script>
<template>
  <form class="grid gap-3" @submit.prevent="$emit('save', form)">
    <label class="grid gap-1 text-sm"
      >Nombre del espacio<input v-model.trim="form.name" class="input w-full" required maxlength="100"
    /></label>
    <div class="grid grid-cols-2 gap-2">
      <label class="grid gap-1 text-sm"
        >Ancho (m)<input
          v-model.number="form.width"
          type="number"
          class="input w-full"
          required
          min="2"
          max="500"
          step=".01"
      /></label>
      <label class="grid gap-1 text-sm"
        >Largo (m)<input
          v-model.number="form.height"
          type="number"
          class="input w-full"
          required
          min="2"
          max="500"
          step=".01"
      /></label>
    </div>
    <label class="flex items-center gap-2 text-sm"
      ><input type="checkbox" v-model="form.showSeats" class="checkbox checkbox-sm" />Mostrar sillas de las
      mesas</label
    >
    <template v-if="space">
      <label class="grid gap-1 text-sm"
        >Imagen de fondo <span class="text-xs">PNG, JPEG o WebP · máximo 3 MB</span
        ><input
          class="file-input w-full"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          :disabled="busy"
          @change="
            (e) => {
              const input = e.target as HTMLInputElement
              if (input.files?.[0]) $emit('upload', input.files[0])
              input.value = ''
            }
          "
      /></label>
      <template v-if="space.imageKey">
        <label class="grid gap-2 text-sm"
          >Opacidad del fondo · {{ form.background.opacity }} %<input
            v-model.number="form.background.opacity"
            type="range"
            min="0"
            max="100"
            class="range range-xs range-primary"
        /></label>
        <label class="flex items-center gap-2 text-sm"
          ><input type="checkbox" v-model="form.background.locked" class="checkbox checkbox-sm" />Bloquear posición y
          escala</label
        >
        <fieldset :disabled="form.background.locked" class="grid grid-cols-3 gap-2 disabled:opacity-55">
          <label v-for="key in ['x', 'y', 'scale'] as const" :key="key" class="grid gap-1 text-sm"
            >{{ key === 'scale' ? 'Escala' : key.toUpperCase() + ' (m)'
            }}<input
              v-model.number="form.background[key]"
              class="input w-full"
              type="number"
              required
              :min="key === 'scale' ? 0.05 : -500"
              :max="key === 'scale' ? 20 : 500"
              step=".01"
          /></label>
        </fieldset>
      </template>
    </template>
    <button class="btn btn-primary" :disabled="busy">{{ space ? 'Guardar espacio' : 'Crear espacio' }}</button>
    <div class="flex justify-between">
      <button type="button" class="btn btn-ghost btn-sm" @click="$emit('cancel')">Volver</button
      ><button
        v-if="space"
        type="button"
        class="btn btn-ghost btn-sm text-error"
        :disabled="busy"
        @click="$emit('remove')"
      >
        Eliminar espacio
      </button>
    </div>
  </form>
</template>
