import {
  objectInput,
  tableKind,
  type Assignment,
  type ObjectInput,
  type PlanObject,
  type Space,
} from './model'

export interface ClipboardRow {
  guestId: string
  seat: number | null
}

export interface ClipboardEntry {
  input: ObjectInput
  /** Vino de Cortar: al pegar se elimina el original y se arrastran sus asignaciones. */
  cut: boolean
  sourceSpaceId: string
  sourceId: string
  /** Asignaciones capturadas al cortar (o mover) para reubicarlas en la copia. */
  rows: ClipboardRow[]
}

/** Filas de asignación de una mesa para arrastrarlas al pegar/cortar. */
export function clipboardRows(tableId: string, assignments: Assignment[]): ClipboardRow[] {
  return assignments
    .filter((a) => a.tableId === tableId)
    .map((a) => ({ guestId: a.guestId, seat: a.seat }))
}

export function makeClipboardEntry(
  item: PlanObject,
  cut: boolean,
  assignments: Assignment[],
): ClipboardEntry {
  return {
    input: objectInput(item),
    cut,
    sourceSpaceId: item.spaceId,
    sourceId: item.id,
    rows: cut && tableKind(item.kind) ? clipboardRows(item.id, assignments) : [],
  }
}

export function pastedName(name: string): string {
  return name.replace(/ \(copia( \d+)?\)$/, '') + ' (copia)'
}

/** Entrada lista para crear en el espacio destino, en el punto indicado (en metros). */
export function buildPasteInput(
  entry: ClipboardEntry,
  target: Space,
  at: { x: number; y: number },
): ObjectInput {
  const round2 = (v: number) => Math.round(v * 100) / 100
  return {
    ...entry.input,
    name: entry.cut ? entry.input.name : pastedName(entry.input.name),
    x: Math.min(target.width, Math.max(0, round2(at.x))),
    y: Math.min(target.height, Math.max(0, round2(at.y))),
  }
}

/** Tras pegar un recorte, el resto de pegados actúan como copias. */
export function markPasted(entry: ClipboardEntry): ClipboardEntry {
  return { ...entry, cut: false, sourceId: '', rows: [] }
}
