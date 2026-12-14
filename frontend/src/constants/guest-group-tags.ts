import type { GuestGroupTag } from '../types'
import { GUEST_GROUP_OPTIONS } from './guest-options'

export function groupNameKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').normalize('NFC').toLocaleLowerCase('es')
}

export function groupColors(tags: readonly GuestGroupTag[]): Map<string, string | null> {
  return new Map(tags.map(({ name, color }) => [groupNameKey(name), color]))
}

export function groupOptions(tags: readonly GuestGroupTag[]): readonly string[] {
  return tags.length ? tags.map(({ name }) => name) : GUEST_GROUP_OPTIONS
}
