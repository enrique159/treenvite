export type Shape = 'round' | 'oval' | 'square' | 'rectangle'
export type Kind = 'table' | 'couple' | 'zone' | 'dance' | 'bar' | 'gifts' | 'label'
export interface Background {
  x: number
  y: number
  scale: number
  opacity: number
  locked: boolean
}
export interface Space {
  id: string
  name: string
  width: number
  height: number
  showSeats: boolean
  background: Background
  imageKey: string | null
}
export interface PlanObject {
  id: string
  spaceId: string
  kind: Kind
  shape: Shape
  name: string
  x: number
  y: number
  width: number
  height: number
  rotation: number
  capacity: number
}
export type SpaceInput = Pick<Space, 'name' | 'width' | 'height' | 'showSeats' | 'background'>
export type ObjectInput = Omit<PlanObject, 'spaceId' | 'id'>
export interface Assignment {
  guestId: string
  tableId: string
  seat: number | null
}
export interface Attendee {
  id: string
  name: string
  companions: number
  rsvp: 'confirmed' | 'pending' | 'declined'
}
export interface Workspace {
  version: number
  spaces: Space[]
  objects: PlanObject[]
  assignments: Assignment[]
  guests: Attendee[]
}
export const catalog: Record<Kind, string> = {
  table: 'Mesa',
  couple: 'Mesa de novios',
  zone: 'Zona',
  dance: 'Pista de baile',
  bar: 'Barra de bebidas',
  gifts: 'Mesa de regalos',
  label: 'Etiqueta',
}
export const shapes: Record<Shape, string> = {
  round: 'Redonda',
  oval: 'Ovalada',
  square: 'Cuadrada',
  rectangle: 'Rectangular',
}
export const tableKind = (kind: Kind) => kind === 'table' || kind === 'couple'
export const symmetric = (shape: Shape) => shape === 'round' || shape === 'square'
export const newSpace = (): SpaceInput => ({
  name: 'Salón principal',
  width: 20,
  height: 14,
  showSeats: true,
  background: { x: 0, y: 0, scale: 1, opacity: 50, locked: true },
})
export function objectInput(item: PlanObject): ObjectInput {
  const { kind, shape, name, x, y, width, height, rotation, capacity } = item
  return { kind, shape, name, x, y, width, height, rotation, capacity }
}
export function newObject(kind: Kind, space: Space, count: number): ObjectInput {
  const sizes: Record<Kind, [number, number]> = {
    table: [1.8, 1.8],
    couple: [2.4, 1],
    zone: [6, 4],
    dance: [4, 4],
    bar: [3, 0.8],
    gifts: [2, 1],
    label: [3, 0.7],
  }
  const [width, height] = sizes[kind]
  return {
    name: kind === 'table' ? 'Mesa ' + (count + 1) : catalog[kind],
    kind,
    shape: kind === 'table' ? 'round' : 'rectangle',
    width,
    height,
    x: space.width / 2,
    y: space.height / 2,
    rotation: 0,
    capacity: kind === 'table' ? 8 : kind === 'couple' ? 2 : 0,
  }
}
export type SeatedGroup = Attendee & Assignment & { places: number }
export function groupsByTable(data: Workspace) {
  const guests = new Map(data.guests.map((guest) => [guest.id, guest]))
  const tables = new Map<string, SeatedGroup[]>()
  for (const assignment of data.assignments) {
    const guest = guests.get(assignment.guestId)
    if (!guest) continue
    const group = { ...assignment, ...guest, places: 1 + guest.companions }
    const groups = tables.get(assignment.tableId)
    if (groups) groups.push(group)
    else tables.set(assignment.tableId, [group])
  }
  for (const groups of tables.values()) {
    groups.sort((a, b) => (a.seat ?? Infinity) - (b.seat ?? Infinity) || a.name.localeCompare(b.name, 'es'))
  }
  return tables
}
export function tableLabel(item: PlanObject, overflow = 0) {
  const lines: string[] = []
  const targetWidth = Math.max(7, Math.ceil(Math.sqrt(((item.name.length * item.width) / item.height) * 2)))
  for (const word of item.name.split(/\s+/)) {
    const last = lines.length - 1
    if (last >= 0 && lines[last]!.length + word.length + 1 <= targetWidth) lines[last] += ' ' + word
    else lines.push(word)
  }
  if (overflow) lines.push('Sobrecupo +' + overflow)
  const longest = Math.max(1, ...lines.map((line) => line.length))
  const font = Math.min(0.34, (item.height * 0.78) / (lines.length * 1.12), (item.width * 1.52) / longest)
  return { lines, font }
}
export function seatLayout(item: PlanObject) {
  const { width, height, capacity, shape } = item
  const radius = Math.min(0.19, ((width + height) / Math.max(1, capacity)) * 0.63)
  const rx = width / 2 + radius,
    ry = height / 2 + radius
  return Array.from({ length: capacity }, (_, i) => {
    const angle = (i * 2 * Math.PI) / capacity
    if (shape === 'round' || shape === 'oval')
      return { number: i + 1, x: Math.sin(angle) * rx, y: -Math.cos(angle) * ry, radius }
    // Clockwise from the midpoint of the top edge, at equal distances along the perimeter.
    const distance = (rx + (i * (4 * rx + 4 * ry)) / capacity) % (4 * rx + 4 * ry)
    let x: number, y: number
    if (distance < 2 * rx) {
      x = -rx + distance
      y = -ry
    } else if (distance < 2 * rx + 2 * ry) {
      x = rx
      y = -ry + distance - 2 * rx
    } else if (distance < 4 * rx + 2 * ry) {
      x = rx - (distance - 2 * rx - 2 * ry)
      y = ry
    } else {
      x = -rx
      y = ry - (distance - 4 * rx - 2 * ry)
    }
    return { number: i + 1, x, y, radius }
  })
}
