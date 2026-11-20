import { MarkerType, type Edge, type Node, type XYPosition } from '@xyflow/vue'
import type { Guest } from '../types'

export const guestNodeWidth = 248
export const guestNodeHeight = 112
export const guestTreeGridSize = 16
export const mainRowMinGuestY = guestNodeHeight + guestTreeGridSize
const columnGap = 36
const levelGap = 74
const rowWidth = 4 * guestNodeWidth + 3 * columnGap

export type GuestFlowNode = Node<{ guest: Guest; hasChildren: boolean }, 'guest'>

export function snapGuestPosition({ x, y }: XYPosition, reserveMainRow = false): XYPosition {
  const snap = (value: number) => Math.round(value / guestTreeGridSize) * guestTreeGridSize
  return { x: snap(x), y: reserveMainRow ? Math.max(mainRowMinGuestY, snap(y)) : snap(y) }
}

interface Branch {
  guest: Guest
  parent: Branch | undefined
  children: Branch[]
  width: number
  height: number
  left: number
  top: number
}

export function layoutGuestTree(guests: Guest[]): { nodes: GuestFlowNode[]; edges: Edge[] } {
  const branches = new Map<string, Branch>()
  for (const guest of guests) {
    branches.set(guest.id, {
      guest,
      parent: undefined,
      children: [],
      width: guestNodeWidth,
      height: guestNodeHeight,
      left: 0,
      top: 0,
    })
  }

  const organizers = guests
    .filter((guest) => guest.organizerOrder != null)
    .sort((left, right) => left.organizerOrder! - right.organizerOrder!)
    .map(({ id }) => branches.get(id)!)

  const roots: Branch[] = []
  for (const branch of branches.values()) {
    if (branch.guest.organizerOrder != null) continue
    const parentId = branch.guest.parentId
    const parent = parentId ? branches.get(parentId) : undefined
    if (parent && parent !== branch) {
      branch.parent = parent
      parent.children.push(branch)
    } else {
      roots.push(branch)
    }
  }

  // Compute subtree dimensions from the leaves up, then position from the roots down.
  const ordered = [...organizers, ...roots]
  for (const branch of ordered) {
    for (const child of branch.children) ordered.push(child)
  }
  for (let index = ordered.length - 1; index >= 0; index -= 1) {
    const branch = ordered[index]!
    if (!branch.children.length) continue
    branch.width = branch.children.reduce((width, child) => width + child.width + columnGap, -columnGap)
    branch.height += levelGap + branch.children.reduce((height, child) => Math.max(height, child.height), 0)
  }

  let left = 0
  let top = 0
  let rowHeight = 0
  let mainRowWidth = 0
  for (const root of organizers) {
    root.left = mainRowWidth
    mainRowWidth += root.width + columnGap
    top = Math.max(top, root.height + levelGap)
  }
  for (const root of roots) {
    if (left > 0 && left + root.width > rowWidth) {
      left = 0
      top += rowHeight + levelGap
      rowHeight = 0
    }
    root.left = left
    root.top = top
    left += root.width + columnGap
    rowHeight = Math.max(rowHeight, root.height)
  }

  const edges: Edge[] = []
  const nodes = ordered.map<GuestFlowNode>((branch) => {
    let childLeft = branch.left
    for (const child of branch.children) {
      child.left = childLeft
      child.top = branch.top + guestNodeHeight + levelGap
      childLeft += child.width + columnGap
    }
    if (branch.parent) {
      edges.push({
        id: `${branch.parent.guest.id}:${branch.guest.id}`,
        source: branch.parent.guest.id,
        target: branch.guest.id,
        type: 'smoothstep',
        pathOptions: { borderRadius: 14 },
        markerEnd: { type: MarkerType.ArrowClosed, width: 13, height: 13 },
      })
    }
    const position = { x: branch.left + (branch.width - guestNodeWidth) / 2, y: branch.top }
    const anchored = branch.guest.organizerOrder != null
    const belowMainRow = organizers.length > 0 && !anchored
    const saved = anchored ? null : branch.guest.treePosition
    return {
      id: branch.guest.id,
      type: 'guest',
      position: snapGuestPosition(saved ?? position, belowMainRow),
      width: guestNodeWidth,
      height: guestNodeHeight,
      ...(anchored && { draggable: false }),
      ...(belowMainRow && {
        extent: [
          [-Infinity, mainRowMinGuestY],
          [Infinity, Infinity],
        ],
      }),
      ariaLabel: `${branch.guest.name}, ${anchored ? 'Organizador del evento' : branch.guest.relationLabel}`,
      data: { guest: branch.guest, hasChildren: branch.children.length > 0 },
    }
  })
  return { nodes, edges }
}
