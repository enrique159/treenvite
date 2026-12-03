<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, type Component } from 'vue'

export interface ContextMenuItem {
  id: string
  label: string
  hint?: string
  disabled?: boolean
  danger?: boolean
  icon?: Component
}

const p = defineProps<{ items: ContextMenuItem[]; position: { x: number; y: number }; label: string }>()
const emit = defineEmits<{ select: [id: string]; close: [] }>()

const box = ref<HTMLElement>()
const style = computed(() => {
  const width = 248
  const height = Math.min(64 + p.items.length * 40, 420)
  return {
    left: Math.max(8, Math.min(p.position.x, window.innerWidth - width - 8)) + 'px',
    top: Math.max(8, Math.min(p.position.y, window.innerHeight - height - 8)) + 'px',
  }
})

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.stopPropagation()
    emit('close')
  }
}

function onPointer(event: PointerEvent) {
  if (box.value && !box.value.contains(event.target as Node)) emit('close')
}

onMounted(() => {
  document.addEventListener('keydown', onKey, true)
  document.addEventListener('pointerdown', onPointer)
  box.value?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
})
onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKey, true)
  document.removeEventListener('pointerdown', onPointer)
})
</script>
<template>
  <div
    ref="box"
    role="menu"
    :aria-label="label"
    class="fixed z-50 w-62 overflow-hidden rounded-xl border border-base-300 bg-base-100 py-1 shadow-xl"
    :style="style"
    @contextmenu.prevent
  >
    <button
      v-for="item in items"
      :key="item.id"
      type="button"
      role="menuitem"
      :disabled="item.disabled"
      class="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-base-200 focus-visible:bg-base-200 focus-visible:outline-none disabled:opacity-40"
      :class="{ 'text-error': item.danger }"
      @click="emit('select', item.id)"
    >
      <component :is="item.icon" v-if="item.icon" class="size-4 shrink-0 opacity-70" aria-hidden="true" />
      <span class="min-w-0 flex-1 truncate">{{ item.label }}</span>
      <span v-if="item.hint" class="max-w-28 shrink-0 truncate text-xs opacity-60">{{ item.hint }}</span>
    </button>
  </div>
</template>
