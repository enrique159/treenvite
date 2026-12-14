import type { GuestAvatar } from '../constants/guest-avatar'

export type EventRole = 'viewer' | 'editor' | 'owner'
export type EventStatus = 'draft' | 'active' | 'finished'
export type RsvpStatus = 'pending' | 'confirmed' | 'declined'
export type GuestSide = 'groom' | 'bride'
export type ApiTokenPermission = 'read' | 'read_write'
export type ApiTokenStatus = 'active' | 'expired' | 'revoked'

export interface User {
  id: string
  email: string
  name: string
  avatarUrl: string | null
  emailVerifiedAt: string | null
}

export interface EventItem {
  id: string
  ownerId: string
  name: string
  type: string
  startsAt: string
  location: string
  organizadores?: string[] | null
  organizerOptions?: EventOrganizerOption[]
  status: EventStatus
  color: string
  role?: EventRole
  version: number
  createdAt: string
  updatedAt: string
}

export interface EventOrganizerOption {
  id: string
  name: string
}

export interface EventOrganizerDraft {
  name: string
  origin: number | null
}

export interface GuestGroupTag {
  name: string
  color: string | null
}

export interface Guest {
  id: string
  eventId: string
  parentId: string | null
  weddingPartner?: 1 | 2 | null
  organizerOrder?: number | null
  treePosition?: GuestTreePosition | null
  avatar?: GuestAvatar | null
  createdAt?: string
  name: string
  email: string | null
  phone: string | null
  groupName: string
  relationLabel: string
  invitedBySide: GuestSide | null
  invitedByOrganizerId?: string | null
  invitationSent: boolean
  rsvp: RsvpStatus
  companions: number
  companionNames?: string[] | null
  companionRsvps?: RsvpStatus[] | null
  dietary: string | null
  notes: string | null
  version: number
}

export interface GuestTreePosition {
  x: number
  y: number
}

export interface GuestLink {
  guestId: string
  name: string
  rsvp: RsvpStatus
  link: string
}

export interface Paginated<T> {
  items: T[]
  page: number
  limit: number
  total: number
}

export interface ApiTokenItem {
  id: string
  name: string
  tokenSuffix: string
  permission: ApiTokenPermission
  status: ApiTokenStatus
  expiresAt: string | null
  revokedAt: string | null
  lastUsedAt: string | null
  createdAt: string
}

export interface CreatedApiToken extends ApiTokenItem {
  token: string
}

export interface ApiErrorBody {
  statusCode: number
  code: string
  message: string | string[]
  details?: unknown
}

export interface EventMember {
  id: string
  role: EventRole
  user: User
}

export interface EventInvitation {
  id: string
  email: string
  role: EventRole
  status: 'pending' | 'accepted' | 'revoked'
  expiresAt: string
}

export interface EventAccessCode {
  id: string
  role: EventRole
  maskedCode?: string
  code?: string
  expiresAt: string
  revokedAt: string | null
}
