<script setup lang="ts">
import { HugeiconsIcon } from '@hugeicons/vue'
import { Check } from '@lucide/vue'
import { guestAvatarColors, guestAvatarIcons, type GuestAvatar } from '../constants/guest-avatar'
import GuestAvatarPreview from './GuestAvatar.vue'

const avatar = defineModel<GuestAvatar>({ required: true })
defineProps<{ name: string; invalid: boolean }>()

const modes = [
  ['initials', 'Iniciales'],
  ['text', 'Texto'],
  ['icon', 'Icono'],
] as const

function selectMode(mode: GuestAvatar['mode']) {
  avatar.value = { ...avatar.value, mode, icon: avatar.value.icon ?? 'heart' }
}
</script>

<template>
  <fieldset class="grid min-w-0 gap-3 rounded-box border border-base-300 px-3 pb-3 sm:px-4 sm:pb-4">
    <legend class="px-1 text-xs font-semibold">Avatar</legend>
    <div class="flex items-center gap-3 sm:gap-4">
      <GuestAvatarPreview :name="name.trim() || '?'" :avatar="avatar" size="lg" />
      <div class="grid min-w-0 flex-1 gap-1">
        <label for="guest-avatar-color" class="text-xs font-semibold">Color de fondo</label>
        <div class="flex flex-wrap items-center gap-1">
          <button
            v-for="[label, color] in guestAvatarColors"
            :key="color"
            type="button"
            class="btn btn-sm btn-circle size-8 min-h-0 border border-base-content/20 text-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            :style="{ backgroundColor: color }"
            :aria-label="label"
            :aria-pressed="avatar.color === color"
            :title="label"
            @click="avatar = { ...avatar, color }"
          >
            <Check v-if="avatar.color === color" class="size-4" aria-hidden="true" />
          </button>
          <input
            id="guest-avatar-color"
            type="color"
            class="size-8 cursor-pointer rounded-lg border border-base-300 bg-base-100 p-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            :value="avatar.color"
            @input="avatar = { ...avatar, color: ($event.target as HTMLInputElement).value.toUpperCase() }"
          />
        </div>
      </div>
    </div>

    <fieldset class="grid min-w-0 gap-1.5">
      <legend class="mb-1 text-xs font-semibold">Contenido</legend>
      <div class="grid grid-cols-3 gap-1.5">
        <label v-for="[mode, label] in modes" :key="mode" class="min-w-0">
          <input
            type="radio"
            name="guest-avatar-mode"
            class="peer sr-only"
            :value="mode"
            :checked="avatar.mode === mode"
            @change="selectMode(mode)"
          />
          <span
            class="btn btn-sm btn-outline w-full border-base-300 px-1 peer-checked:border-primary peer-checked:bg-primary/15 peer-checked:text-base-content peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary"
            >{{ label }}</span
          >
        </label>
      </div>
    </fieldset>

    <div v-if="avatar.mode === 'text'" class="grid gap-1">
      <label for="guest-avatar-text" class="text-xs font-semibold">Texto del avatar</label>
      <input
        id="guest-avatar-text"
        :value="avatar.text"
        class="input input-sm w-full"
        :class="{ 'input-error': invalid }"
        :aria-invalid="invalid"
        aria-describedby="guest-avatar-text-help guest-avatar-error"
        autocomplete="off"
        @input="avatar = { ...avatar, text: ($event.target as HTMLInputElement).value }"
      />
      <span id="guest-avatar-text-help" class="text-xs text-base-content/65">Hasta 4 caracteres.</span>
      <slot />
    </div>

    <div v-if="avatar.mode === 'icon'" class="flex flex-wrap gap-1" role="group" aria-label="Iconos para el avatar">
      <button
        v-for="({ label, icon }, id) in guestAvatarIcons"
        :key="id"
        type="button"
        class="btn btn-sm btn-square btn-outline size-9 border-base-300 aria-pressed:border-primary aria-pressed:bg-primary/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        :aria-label="label"
        :aria-pressed="avatar.icon === id"
        :title="label"
        @click="avatar = { ...avatar, icon: id }"
      >
        <HugeiconsIcon :icon="icon" :size="18" :stroke-width="1.75" aria-hidden="true" />
      </button>
    </div>
  </fieldset>
</template>
