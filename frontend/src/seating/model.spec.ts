import { describe, expect, it } from 'vitest'
import { newObject, newSpace, groupsByTable, seatLayout, type Shape, type Workspace } from './model'

const room = { id: 'room', imageKey: null, ...newSpace() }
const table = { ...newObject('table', room, 0), id: 'table', spaceId: room.id }

describe('seating layout', () => {
  it.each<Shape>(['round', 'oval', 'rectangle', 'square'])(
    'preserves seat identity when a %s table is transformed',
    (shape) => {
      const layout = seatLayout({ ...table, shape })
      expect(layout.map((s) => s.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
      expect(new Set(layout.map((s) => s.x + ',' + s.y)).size).toBe(8)
      expect(seatLayout({ ...table, shape, rotation: 65, x: 9, y: 3 })).toEqual(layout)
    },
  )
  it('counts companions independently of a numbered chair', () => {
    const state: Workspace = {
      spaces: [room],
      objects: [table],
      version: 1,
      guests: [
        { id: 'ana', name: 'Ana', rsvp: 'pending', companions: 2 },
        { id: 'luz', name: 'Luz', rsvp: 'confirmed', companions: 0 },
      ],
      assignments: [
        { guestId: 'ana', tableId: 'table', seat: 4 },
        { guestId: 'luz', tableId: 'table', seat: null },
      ],
    }
    const groups = groupsByTable(state).get(table.id)!
    expect(groups.map((g) => [g.name, g.seat, g.places])).toEqual([
      ['Ana', 4, 3],
      ['Luz', null, 1],
    ])
    expect(groupsByTable(state).get('other') ?? []).toEqual([])
  })
})
