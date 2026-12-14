<script setup lang="ts">
defineProps<{ name: string; color?: string | null }>()
</script>

<template>
  <span
    class="badge badge-ghost badge-sm min-w-0 max-w-full gap-1.5"
    :style="color ? { backgroundColor: `color-mix(in srgb, ${color} 15%, var(--color-base-100))` } : undefined"
    :title="name"
  >
    <span v-if="color" class="size-2 shrink-0 rounded-full" :style="{ backgroundColor: color }" aria-hidden="true" />
    <span class="truncate">{{ name }}</span>
  </span>
</template>
