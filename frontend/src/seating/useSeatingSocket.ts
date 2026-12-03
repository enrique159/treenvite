import { onBeforeUnmount } from 'vue'
import { io, type Socket } from 'socket.io-client'
import { ApiError, apiOrigin, apiRequest, fetchCsrf, getCsrfToken } from '../services/api'
import { normalizePresence, type PresenceInfo } from './presence'

export interface RemoteMove {
  eventId: string
  spaceId: string
  id: string
  x: number
  y: number
  rotation: number
  width: number
  height: number
  /** Quien mueve. El backend lo sella; puede faltar en mensajes antiguos. */
  userId?: string
}

export interface GhostMove extends RemoteMove {
  color: string
}

interface SeatingSocketEvents {
  version: (version: number) => void
  move: (move: RemoteMove) => void
  presence: (presence: PresenceInfo) => void
  disconnected?: () => void
  reconnected?: () => void
  accessRevoked?: () => void
}

function isRemoteMove(value: unknown): value is RemoteMove {
  if (!value || typeof value !== 'object') return false
  const move = value as Record<string, unknown>
  return (
    typeof move.eventId === 'string' &&
    typeof move.spaceId === 'string' &&
    typeof move.id === 'string' &&
    (move.userId === undefined || typeof move.userId === 'string') &&
    [move.x, move.y, move.rotation, move.width, move.height].every((n) => typeof n === 'number' && Number.isFinite(n))
  )
}

/**
 * Canal en tiempo real del plano. Solo transporta posiciones efimeras,
 * avisos de nueva version y presencia; el guardado autoritativo sigue
 * siendo el REST con `version` optimista, asi que si el socket falla
 * la edicion sigue funcionando sin cambios visibles.
 */
export function useSeatingSocket(eventId: string, events: SeatingSocketEvents) {
  let socket: Socket | null = null
  let joined = false
  let lastSent = 0
  let recoveryTimer: number | undefined
  let closed = false

  function recover() {
    if (closed || recoveryTimer !== undefined) return
    recoveryTimer = window.setTimeout(async () => {
      recoveryTimer = undefined
      try {
        // An expired access token is refreshed through the same path as REST.
        await apiRequest('/auth/me')
        await fetchCsrf()
        if (!closed) socket?.connect()
      } catch (e) {
        if (!closed && !(e instanceof ApiError && (e.status === 401 || e.status === 403))) recover()
      }
    }, 2000)
  }

  function connect() {
    disconnect()
    closed = false
    socket = io(apiOrigin() + '/seating', {
      withCredentials: true,
      auth: (send) => send({ csrfToken: getCsrfToken() }),
    })
    socket.on('connect', () => {
      socket?.emit('seating:join', { eventId }, (ack?: { ok?: boolean }) => {
        joined = ack?.ok === true
        if (joined) events.reconnected?.()
      })
    })
    socket.on('disconnect', (reason: string) => {
      joined = false
      events.disconnected?.()
      if (reason === 'io server disconnect') recover()
    })
    socket.on('seating:access-revoked', (payload: { eventId?: string }) => {
      if (payload?.eventId === eventId) events.accessRevoked?.()
    })
    socket.on('seating:version', (payload: { eventId?: string; version?: number }) => {
      if (payload?.eventId === eventId && typeof payload.version === 'number') events.version(payload.version)
    })
    socket.on('object:moving', (move: unknown) => {
      if (isRemoteMove(move) && move.eventId === eventId) events.move(move)
    })
    socket.on('seating:presence', (payload: { eventId?: string; editors?: number; users?: unknown }) => {
      if (payload?.eventId !== eventId) return
      events.presence(normalizePresence({ editors: payload.editors, users: payload.users }))
    })
  }

  function disconnect() {
    closed = true
    window.clearTimeout(recoveryTimer)
    recoveryTimer = undefined
    if (!socket) return
    if (joined) socket.emit('seating:leave', { eventId })
    socket.removeAllListeners()
    socket.disconnect()
    socket = null
    joined = false
  }

  function emitMoving(move: Omit<RemoteMove, 'eventId'>) {
    const now = Date.now()
    if (!socket?.connected || now - lastSent < 100) return
    lastSent = now
    socket.emit('object:moving', { ...move, eventId })
  }

  connect()
  onBeforeUnmount(disconnect)
  return { emitMoving, disconnect, reconnect: connect }
}
