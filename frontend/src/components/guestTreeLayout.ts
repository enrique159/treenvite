import { MarkerType, type Edge, type Node, type XYPosition } from '@xyflow/vue'
import type { Guest } from '../types'

export const guestNodeWidth = 248
export const guestNodeMinHeight = 112
/** Min-height used for layout math; cards grow past it when they list companions. */
export const guestNodeHeight = guestNodeMinHeight
export const guestTreeGridSize = 16
export const mainRowMinGuestY = guestNodeHeight + guestTreeGridSize
const columnGap = 40
const levelGap = 80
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
  position: XYPosition
}

export function layoutGuestTree(
  guests: Guest[],
  pendingPositions?: Readonly<Record<string, XYPosition>>,
): { nodes: GuestFlowNode[]; edges: Edge[] } {
  const branches = new Map<string, Branch>()
  for (const guest of guests) {
    branches.set(guest.id, {
      guest,
      parent: undefined,
      children: [],
      width: guestNodeWidth,
      height: guestNodeHeight,
      position: { x: 0, y: 0 },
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
    // The tree API returns guests by name, so use creation order within each branch.
    branch.children.sort((left, right) => {
      const createdAt = left.guest.createdAt ?? ''
      const order = createdAt.localeCompare(right.guest.createdAt ?? '')
      return order || (createdAt ? left.guest.id.localeCompare(right.guest.id) : 0)
    })
    for (const child of branch.children) ordered.push(child)
  }
  for (let index = ordered.length - 1; index >= 0; index -= 1) {
    const branch = ordered[index]!
    if (!branch.children.length) continue
    branch.width = branch.children.reduce((width, child) => width + child.width + columnGap, -columnGap)
    branch.height += levelGap + branch.children.reduce((height, child) => Math.max(height, child.height), 0)
  }

  function place(branch: Branch, automaticPosition: XYPosition) {
    const anchored = branch.guest.organizerOrder != null
    const saved = pendingPositions?.[branch.guest.id] ?? branch.guest.treePosition
    branch.position = snapGuestPosition(saved ?? automaticPosition, organizers.length > 0 && !anchored)
  }

  let left = 0
  let top = 0
  let rowHeight = 0
  let mainRowWidth = 0
  for (const root of organizers) {
    place(root, { x: mainRowWidth, y: 0 })
    mainRowWidth += root.width + columnGap
    top = Math.max(top, root.position.y + root.height + levelGap)
  }
  for (const root of roots) {
    if (left > 0 && left + root.width > rowWidth) {
      left = 0
      top += rowHeight + levelGap
      rowHeight = 0
    }
    place(root, { x: left, y: top })
    left += root.width + columnGap
    rowHeight = Math.max(rowHeight, root.height)
  }

  const edges: Edge[] = []
  const nodes = ordered.map<GuestFlowNode>((branch) => {
    let childPosition = { x: branch.position.x, y: branch.position.y + guestNodeHeight + levelGap }
    let rightmostChild: Branch | undefined
    let nextColumn = -Infinity
    for (const child of branch.children) {
      place(child, childPosition)
      if (!rightmostChild || child.position.x >= rightmostChild.position.x) rightmostChild = child
      nextColumn = Math.max(nextColumn, child.position.x + child.width + columnGap)
      childPosition = { x: nextColumn, y: rightmostChild.position.y }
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
    const anchored = branch.guest.organizerOrder != null
    const belowMainRow = organizers.length > 0 && !anchored
    return {
      id: branch.guest.id,
      type: 'guest',
      position: branch.position,
      width: guestNodeWidth,
      // No fixed height: the card uses guestNodeMinHeight and grows with companions.
      // Organizers use the tree's pointer handler to drag their whole branch.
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
