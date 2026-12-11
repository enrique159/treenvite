import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue'
import type { GuestAvatar } from '../constants/guest-avatar'
import { apiRequest } from '../services/api'
import type { Guest, GuestSide, GuestTreePosition, Paginated, RsvpStatus } from '../types'

export interface GuestPayload {
  name?: string
  email?: string | null
  phone?: string | null
  groupName?: string
  relationLabel?: string
  invitedBySide?: GuestSide | null
  invitationSent?: boolean
  rsvp?: RsvpStatus
  companions?: number
  companionNames?: string[]
  companionRsvps?: RsvpStatus[]
  dietary?: string | null
  notes?: string | null
  parentId?: string | null
  avatar?: GuestAvatar
  version?: number
}

export const useGuestsStore = defineStore('guests', () => {
  const items = ref<Guest[]>([])
  const total = ref(0)
  const loading = ref(false)
  const relationSuggestions = ref<string[]>([])
  const pendingTreePositions = shallowRef<Record<string, GuestTreePosition>>({})
  const positionSaves = new Map<string, { eventId: string; request: Promise<void> }>()

  function mergeRelationSuggestion(label: string): void {
    if (!relationSuggestions.value.some((option) => option.localeCompare(label, 'es', { sensitivity: 'base' }) === 0)) {
      relationSuggestions.value = [...relationSuggestions.value, label].sort((left, right) =>
        left.localeCompare(right, 'es'),
      )
    }
  }

  async function fetchRelationSuggestions(eventId: string): Promise<void> {
    relationSuggestions.value = []
    relationSuggestions.value = await apiRequest<string[]>(`/events/${eventId}/guests/relation-suggestions`)
  }

  async function fetchTable(eventId: string, params: URLSearchParams): Promise<void> {
    loading.value = true
    try {
      const data = await apiRequest<Paginated<Guest>>(`/events/${eventId}/guests?${params.toString()}`)
      items.value = data.items
      total.value = data.total
    } finally {
      loading.value = false
    }
  }

  async function fetchTree(eventId: string): Promise<void> {
    loading.value = true
    try {
      await Promise.allSettled(
        [...positionSaves.values()].filter((save) => save.eventId === eventId).map((save) => save.request),
      )
      items.value = await apiRequest<Guest[]>(`/events/${eventId}/guests/tree`)
      total.value = items.value.filter((guest) => guest.organizerOrder == null).length
    } finally {
      loading.value = false
    }
  }

  async function persistTreePosition(eventId: string, guestId: string, position: GuestTreePosition): Promise<void> {
    pendingTreePositions.value = { ...pendingTreePositions.value, [guestId]: position }
    if (positionSaves.has(guestId)) return

    async function save() {
      try {
        // Finish each request before sending the newest placement for the same guest.
        for (;;) {
          const next = pendingTreePositions.value[guestId]!
          try {
            const saved = await apiRequest<GuestTreePosition>(`/events/${eventId}/guests/${guestId}/tree-position`, {
              method: 'PATCH',
              body: JSON.stringify(next),
              keepalive: true,
            })
            const guest = items.value.find((item) => item.id === guestId && item.eventId === eventId)
            if (guest) guest.treePosition = saved
          } catch (cause) {
            if (pendingTreePositions.value[guestId] === next) throw cause
          }
          if (pendingTreePositions.value[guestId] === next) return
        }
      } finally {
        positionSaves.delete(guestId)
        const remaining = { ...pendingTreePositions.value }
        delete remaining[guestId]
        pendingTreePositions.value = remaining
      }
    }

    const request = save()
    positionSaves.set(guestId, { eventId, request })
    await request
  }

  async function create(eventId: string, payload: GuestPayload): Promise<Guest> {
    const guest = await apiRequest<Guest>(`/events/${eventId}/guests`, {
      method: 'POST',
      body: JSON.stringify(payload),
    })
    items.value.push(guest)
    mergeRelationSuggestion(guest.relationLabel)
    total.value += 1
    return guest
  }

  async function update(eventId: string, guestId: string, payload: GuestPayload): Promise<Guest> {
    const positionSave = positionSaves.get(guestId)
    if (positionSave) await Promise.allSettled([positionSave.request])
    const guest = await apiRequest<Guest>(`/events/${eventId}/guests/${guestId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    })
    const index = items.value.findIndex((item) => item.id === guestId)
    if (index >= 0) items.value[index] = guest
    mergeRelationSuggestion(guest.relationLabel)
    return guest
  }

  async function remove(eventId: string, guestId: string): Promise<void> {
    await apiRequest(`/events/${eventId}/guests/${guestId}`, { method: 'DELETE' })
    items.value = items.value.filter((guest) => guest.id !== guestId)
    total.value -= 1
  }

  return {
    items,
    total,
    loading,
    relationSuggestions,
    pendingTreePositions,
    fetchTable,
    fetchTree,
    persistTreePosition,
    fetchRelationSuggestions,
    create,
    update,
    remove,
  }
})
