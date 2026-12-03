export interface PresenceUser {
  id: string
  name: string
  avatarUrl: string | null
}

export interface PresenceInfo {
  editors: number
  users: PresenceUser[]
}

/** Paleta de colores de foco: suficientemente distintos para fantasmas y anillos. */
export const FOCUS_COLORS = [
  '#b64e32',
  '#2f6f6a',
  '#7a5c2e',
  '#5b5bd6',
  '#0e7490',
  '#be185d',
  '#4d7c0f',
  '#6d28d9',
] as const

function hashId(id: string): number {
  let hash = 0
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0
  }
  return hash
}

/** Color de foco determinista por usuario: todos los clientes ven el mismo color. */
export function focusColorFor(id: string): string {
  if (!id) return FOCUS_COLORS[0]
  return FOCUS_COLORS[hashId(id) % FOCUS_COLORS.length]
}

/** Normaliza el payload de presencia para tolerar el formato antiguo (solo número). */
export function normalizePresence(payload: unknown): PresenceInfo {
  if (typeof payload === 'number' && Number.isFinite(payload)) return { editors: payload, users: [] }
  if (!payload || typeof payload !== 'object') return { editors: 0, users: [] }
  const record = payload as Record<string, unknown>
  const editors = typeof record.editors === 'number' && Number.isFinite(record.editors) ? record.editors : 0
  const users = Array.isArray(record.users)
    ? record.users
        .filter(
          (u): u is PresenceUser =>
            !!u && typeof u === 'object' && typeof (u as PresenceUser).id === 'string',
        )
        .map((u) => ({
          id: u.id,
          name: typeof u.name === 'string' && u.name ? u.name : 'Colaborador',
          avatarUrl: typeof u.avatarUrl === 'string' ? u.avatarUrl : null,
        }))
    : []
  return { editors, users }
}
