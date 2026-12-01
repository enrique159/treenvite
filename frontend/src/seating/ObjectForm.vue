<script setup lang="ts">
import { ref, watch } from 'vue'
import { objectInput, tableKind, shapes, symmetric, type PlanObject, type ObjectInput } from './model'
const p = defineProps<{ item: PlanObject; busy: boolean }>()
defineEmits<{ save: [item: ObjectInput]; remove: [] }>()
const form = ref(objectInput(p.item))
watch(
  () => p.item,
  (item) => {
    form.value = objectInput(item)
  },
)
function dimensions(width: number, height: number) {
  form.value.width = width
  form.value.height = symmetric(form.value.shape) ? width : height
}
</script>
<template>
  <form class="grid gap-3" @submit.prevent="$emit('save', form)">
    <label class="grid gap-1 text-sm"
      >Nombre del elemento<input v-model.trim="form.name" class="input w-full" required maxlength="100"
    /></label>
    <template v-if="tableKind(item.kind)">
      <label class="grid gap-1 text-sm"
        >Forma<select v-model="form.shape" class="select w-full" @change="dimensions(form.width, form.height)">
          <option v-for="(label, key) in shapes" :key="key" :value="key">{{ label }}</option>
        </select></label
      >
      <div class="grid grid-cols-3 gap-1">
        <button
          v-for="[label, width, height] in [
            ['Pequeña', 1.2, 0.8],
            ['Mediana', 1.8, 1],
            ['Grande', 2.4, 1.2],
          ] as const"
          :key="label"
          type="button"
          class="btn btn-xs btn-outline"
          @click="dimensions(width, height)"
        >
          {{ label }}
        </button>
      </div>
      <label class="grid gap-1 text-sm"
        >Capacidad (plazas)<input
          v-model.number="form.capacity"
          class="input w-full"
          type="number"
          required
          min="1"
          max="100"
      /></label>
    </template>
    <div class="grid grid-cols-2 gap-2">
      <label class="grid gap-1 text-sm"
        >Ancho (m)<input
          v-model.number="form.width"
          class="input w-full"
          type="number"
          required
          min=".25"
          max="500"
          step=".01"
          @input="symmetric(form.shape) && (form.height = form.width)"
      /></label>
      <label class="grid gap-1 text-sm"
        >Largo (m)<input
          v-model.number="form.height"
          class="input w-full"
          type="number"
          required
          min=".25"
          max="500"
          step=".01"
          :disabled="symmetric(form.shape)"
      /></label>
      <label v-for="key in ['x', 'y'] as const" :key="key" class="grid gap-1 text-sm"
        >{{ key.toUpperCase() }} (m)<input
          v-model.number="form[key]"
          class="input w-full"
          type="number"
          required
          min="0"
          max="500"
          step=".01"
      /></label>
    </div>
    <label class="grid gap-1 text-sm"
      >Rotación (°)<input
        v-model.number="form.rotation"
        class="input w-full"
        type="number"
        required
        min="-360"
        max="360"
        step="any"
    /></label>
    <button class="btn btn-primary" :disabled="busy">Guardar elemento</button>
    <button type="button" class="btn btn-ghost btn-sm text-error" :disabled="busy" @click="$emit('remove')">
      Eliminar elemento
    </button>
  </form>
</template>
