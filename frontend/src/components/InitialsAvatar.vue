<script setup lang="ts">
import { computed } from 'vue'

type AvatarSize = 'sm' | 'md' | 'lg' | 'xl'
type AvatarTone = 'accent' | 'primary' | 'warning' | 'info'

const props = withDefaults(
  defineProps<{
    name: string
    src?: string | null
    background?: string
    size?: AvatarSize
    tone?: AvatarTone
  }>(),
  {
    src: null,
    background: '',
    size: 'sm',
    tone: 'accent',
  },
)

const initials = computed(() =>
  props.name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => Array.from(part)[0])
    .join('')
    .toUpperCase(),
)

const colors = computed(() => {
  const background = props.background
  if (!/^#[\da-f]{6}$/i.test(background)) return undefined
  function channel(offset: number) {
    const color = Number.parseInt(background.slice(offset, offset + 2), 16) / 255
    return color <= 0.04045 ? color / 12.92 : ((color + 0.055) / 1.055) ** 2.4
  }
  const luminance = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
  return { backgroundColor: background, color: luminance > 0.179 ? '#000' : '#fff' }
})

const sizeClasses: Record<AvatarSize, string> = {
  sm: 'size-9 text-xs',
  md: 'size-10 text-xs',
  lg: 'size-12 text-sm',
  xl: 'size-14 text-sm',
}

const toneClasses: Record<AvatarTone, string> = {
  accent: 'bg-accent text-accent-content',
  primary: 'bg-primary text-primary-content',
  warning: 'bg-warning/40 text-base-content',
  info: 'bg-info/30 text-base-content',
}
</script>

<template>
  <span class="avatar shrink-0" :class="{ placeholder: !src }" aria-hidden="true">
    <span
      class="grid place-items-center overflow-hidden rounded-full text-center font-bold leading-none"
      :class="[sizeClasses[size], !colors && toneClasses[tone]]"
      :style="colors"
    >
      <img v-if="src" :src="src" alt="" class="size-full object-cover" />
      <slot v-else
        ><span>{{ initials }}</span></slot
      >
    </span>
  </span>
</template>
