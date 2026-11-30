import { randomInt } from 'node:crypto';

export const guestAvatarColors = [
  '#F5B6AE',
  '#FFD29D',
  '#F3DF98',
  '#C8E0A6',
  '#A7DFCC',
  '#ADE0F0',
  '#B8C9EF',
  '#D6BEF1',
  '#F3BFDC',
  '#D7CFBD',
] as const;

export const guestAvatarModes = ['initials', 'text', 'icon'] as const;
export const guestAvatarIcons = [
  'heart',
  'star',
  'flower',
  'gift',
  'music',
  'sun',
  'moon',
  'crown',
  'camera',
  'coffee',
  'airplane',
  'party',
] as const;

export interface GuestAvatar {
  color: string;
  mode: (typeof guestAvatarModes)[number];
  text?: string;
  icon?: (typeof guestAvatarIcons)[number];
}

export function createGuestAvatar(): GuestAvatar {
  return {
    color: guestAvatarColors[randomInt(guestAvatarColors.length)],
    mode: 'initials',
  };
}
