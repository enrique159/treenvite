import { describe, expect, it } from 'vitest'
import { FOCUS_COLORS, focusColorFor, normalizePresence } from './presence'

describe('presence', () => {
  it('asigna un color estable dentro de la paleta', () => {
    const color = focusColorFor('usuaria-1')
    expect(FOCUS_COLORS).toContain(color)
    expect(focusColorFor('usuaria-1')).toBe(color)
  })

  it('reparte usuarios distintos en colores distintos', () => {
    const colors = new Set(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'].map((id) => focusColorFor(id)))
    expect(colors.size).toBeGreaterThan(1)
  })

  it('normaliza el formato con lista de usuarios', () => {
    expect(
      normalizePresence({ editors: 2, users: [{ id: '1', name: 'Ada', avatarUrl: null }] }),
    ).toEqual({ editors: 2, users: [{ id: '1', name: 'Ada', avatarUrl: null }] })
  })

  it('tolera el formato antiguo de solo numero', () => {
    expect(normalizePresence({ editors: 2 })).toEqual({ editors: 2, users: [] })
  })
})
