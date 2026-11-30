import {
  Airplane01Icon,
  Camera01Icon,
  Coffee01Icon,
  CrownIcon,
  FavouriteIcon,
  FlowerIcon,
  GiftIcon,
  Moon02Icon,
  MusicNote01Icon,
  PartyIcon,
  StarIcon,
  Sun01Icon,
} from '@hugeicons/core-free-icons'

export const guestAvatarColors = [
  ['Coral', '#F5B6AE'],
  ['Durazno', '#FFD29D'],
  ['Amarillo', '#F3DF98'],
  ['Verde', '#C8E0A6'],
  ['Menta', '#A7DFCC'],
  ['Cielo', '#ADE0F0'],
  ['Azul', '#B8C9EF'],
  ['Lavanda', '#D6BEF1'],
  ['Rosa', '#F3BFDC'],
  ['Arena', '#D7CFBD'],
] as const

export const guestAvatarIcons = {
  heart: { label: 'Corazón', icon: FavouriteIcon },
  star: { label: 'Estrella', icon: StarIcon },
  flower: { label: 'Flor', icon: FlowerIcon },
  gift: { label: 'Regalo', icon: GiftIcon },
  music: { label: 'Nota musical', icon: MusicNote01Icon },
  sun: { label: 'Sol', icon: Sun01Icon },
  moon: { label: 'Luna', icon: Moon02Icon },
  crown: { label: 'Corona', icon: CrownIcon },
  camera: { label: 'Cámara', icon: Camera01Icon },
  coffee: { label: 'Café', icon: Coffee01Icon },
  airplane: { label: 'Avión', icon: Airplane01Icon },
  party: { label: 'Fiesta', icon: PartyIcon },
} as const

export interface GuestAvatar {
  color: string
  mode: 'initials' | 'text' | 'icon'
  text?: string
  icon?: keyof typeof guestAvatarIcons
}

export function randomGuestAvatar(): GuestAvatar {
  const [, color] = guestAvatarColors[Math.floor(Math.random() * guestAvatarColors.length)]!
  return { mode: 'initials', color }
}

export function validGuestAvatarText(value: string) {
  return /^[^\p{Cc}\p{Zl}\p{Zp}]{1,4}$/u.test(value.trim())
}
