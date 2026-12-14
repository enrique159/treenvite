import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue'
import { groupNameKey } from '../constants/guest-group-tags'
import type { GuestAvatar } from '../constants/guest-avatar'
import { apiRequest } from '../services/api'
import type { Guest, GuestGroupTag, GuestTreePosition, Paginated, RsvpStatus } from '../types'

export interface GuestPayload {
  name?: string
  email?: string | null
  phone?: string | null
  groupName?: string
  relationLabel?: string
  invitedByOrganizerId?: string | null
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
  const groupTags = shallowRef(new Map<string, GuestGroupTag[]>())
  const groupRequests = new Map<string, symbol>()
  const pendingTreePositions = shallowRef<Record<string, GuestTreePosition>>({})
  const positionSaves = new Map<string, { eventId: string; request: Promise<void> }>()
  let listRequest: symbol | undefined
  let displayedTablePath: string | undefined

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

  async function fetchGroupTags(eventId: string): Promise<void> {
    const request = Symbol()
    groupRequests.set(eventId, request)
    try {
      const tags = await apiRequest<GuestGroupTag[]>(`/events/${eventId}/guests/groups`)
      if (groupRequests.get(eventId) !== request) return
      groupTags.value = new Map(groupTags.value).set(eventId, tags)
    } finally {
      if (groupRequests.get(eventId) === request) groupRequests.delete(eventId)
    }
  }

  function refreshNewGroup(eventId: string, name: string): void {
    const key = groupNameKey(name)
    if (groupTags.value.get(eventId)?.some((tag) => groupNameKey(tag.name) === key)) return
    // The guest is already saved. A later view load can retry the catalog.
    void fetchGroupTags(eventId).catch(() => {})
  }

  async function fetchTable(eventId: string, params: URLSearchParams, { background = false } = {}): Promise<void> {
    const path = `/events/${eventId}/guests?${params.toString()}`
    const request = (listRequest = Symbol())
    if (!background) loading.value = true
    try {
      const data = await apiRequest<Paginated<Guest>>(path)
      if (listRequest !== request) return
      const current = items.value.filter((guest) => guest.eventId === eventId)
      const currentById = new Map(current.map((guest) => [guest.id, guest]))
      const received = new Map(
        data.items.map((guest) => {
          const local = currentById.get(guest.id)
          return [guest.id, local && local.version > guest.version ? local : guest] as const
        }),
      )
      if (background && displayedTablePath === path) {
        // Keep existing rows in place while reconciling the results of the current filter.
        const retained = current.flatMap(({ id }) => {
          const guest = received.get(id)
          received.delete(id)
          return guest ? [guest] : []
        })
        items.value = [...retained, ...received.values()]
      } else {
        items.value = [...received.values()]
      }
      total.value = data.total
      displayedTablePath = path
    } catch (cause) {
      if (listRequest === request) throw cause
    } finally {
      if (listRequest === request) loading.value = false
    }
  }

  async function fetchTree(eventId: string): Promise<void> {
    const request = (listRequest = Symbol())
    loading.value = true
    try {
      await Promise.allSettled(
        [...positionSaves.values()].filter((save) => save.eventId === eventId).map((save) => save.request),
      )
      const tree = await apiRequest<Guest[]>(`/events/${eventId}/guests/tree`)
      if (listRequest !== request) return
      items.value = tree
      displayedTablePath = undefined
      total.value = items.value.filter((guest) => guest.organizerOrder == null).length
    } finally {
      if (listRequest === request) loading.value = false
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
    if (payload.groupName !== undefined) refreshNewGroup(eventId, guest.groupName)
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
    const index = items.value.findIndex((item) => item.id === guestId && item.eventId === eventId)
    if (index >= 0 && items.value[index]!.version <= guest.version) items.value[index] = guest
    mergeRelationSuggestion(guest.relationLabel)
    if (payload.groupName !== undefined) refreshNewGroup(eventId, guest.groupName)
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
    groupTags,
    fetchGroupTags,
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
