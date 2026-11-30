<script setup lang="ts">
import { HugeiconsIcon } from '@hugeicons/vue'
import { computed } from 'vue'
import { guestAvatarIcons, type GuestAvatar } from '../constants/guest-avatar'
import InitialsAvatar from './InitialsAvatar.vue'

const props = defineProps<{
  name: string
  avatar?: GuestAvatar | null
  size?: 'sm' | 'md' | 'lg'
}>()

const icon = computed(() =>
  props.avatar?.mode === 'icon' && props.avatar.icon ? guestAvatarIcons[props.avatar.icon]?.icon : undefined,
)
const text = computed(() => (props.avatar?.mode === 'text' ? props.avatar.text?.trim() : undefined))
</script>

<template>
  <InitialsAvatar :name="name" :size="size" :background="avatar?.color">
    <template v-if="icon || text" #default>
      <HugeiconsIcon v-if="icon" :icon="icon" :size="size === 'lg' ? 24 : 19" color="currentColor" :stroke-width="2" />
      <span v-else class="max-w-full truncate px-px text-[0.83em]" dir="auto">{{ text }}</span>
    </template>
  </InitialsAvatar>
</template>
