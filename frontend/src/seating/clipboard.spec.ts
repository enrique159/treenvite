import { describe, expect, it } from 'vitest'
import {
  buildPasteInput,
  clipboardRows,
  makeClipboardEntry,
  markPasted,
  pastedName,
  type ClipboardEntry,
} from './clipboard'
import type { Assignment, PlanObject, Space } from './model'

const table: PlanObject = {
  id: 'mesa-1',
  spaceId: 'salon',
  kind: 'table',
  shape: 'round',
  name: 'Mesa 1',
  x: 5,
  y: 5,
  width: 1.8,
  height: 1.8,
  rotation: 0,
  capacity: 8,
}

const space: Space = {
  id: 'patio',
  name: 'Patio',
  width: 10,
  height: 8,
  showSeats: true,
  background: { x: 0, y: 0, scale: 1, opacity: 50, locked: true },
  imageKey: null,
}

const assignments: Assignment[] = [
  { guestId: 'g1', tableId: 'mesa-1', seat: 1 },
  { guestId: 'g2', tableId: 'mesa-1', seat: null },
  { guestId: 'g3', tableId: 'otra', seat: 1 },
]

describe('clipboard', () => {
  it('copiar no arrastra asignaciones y renombra al pegar', () => {
    const entry = makeClipboardEntry(table, false, assignments)
    expect(entry.rows).toEqual([])
    const input = buildPasteInput(entry, space, { x: 3, y: 4 })
    expect(input.name).toBe('Mesa 1 (copia)')
    expect(input).toMatchObject({ x: 3, y: 4, capacity: 8, kind: 'table' })
  })

  it('cortar captura las filas de la mesa y conserva el nombre', () => {
    const entry = makeClipboardEntry(table, true, assignments)
    expect(entry.rows).toEqual([
      { guestId: 'g1', seat: 1 },
      { guestId: 'g2', seat: null },
    ])
    expect(buildPasteInput(entry, space, { x: 1, y: 1 }).name).toBe('Mesa 1')
  })

  it('limita el pegado a los bordes del espacio destino', () => {
    const entry = makeClipboardEntry(table, false, assignments)
    expect(buildPasteInput(entry, space, { x: 99, y: -4 })).toMatchObject({ x: 10, y: 0 })
  })

  it('tras pegar un recorte, los siguientes pegados son copias', () => {
    const entry: ClipboardEntry = { ...makeClipboardEntry(table, true, assignments), rows: [] }
    const next = markPasted(entry)
    expect(next.cut).toBe(false)
    expect(buildPasteInput(next, space, { x: 1, y: 1 }).name).toBe('Mesa 1 (copia)')
  })

  it('evita acumular sufijos de copia', () => {
    expect(pastedName('Mesa 1 (copia)')).toBe('Mesa 1 (copia)')
    expect(pastedName('Mesa 1')).toBe('Mesa 1 (copia)')
  })

  it('solo filtra filas de la mesa indicada', () => {
    expect(clipboardRows('otra', assignments)).toEqual([{ guestId: 'g3', seat: 1 }])
  })
})
