import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import GuestTree from './GuestTree.vue'
import type { Guest } from '../types'
import {
  guestNodeHeight,
  guestNodeWidth,
  guestTreeGridSize,
  layoutGuestTree,
  snapGuestPosition,
  mainRowMinGuestY,
} from './guestTreeLayout'

const guest = (id: string, parentId: string | null): Guest => ({
  id,
  eventId: 'event-1',
  parentId,
  name: id,
  email: null,
  phone: null,
  groupName: 'Familia',
  relationLabel: 'Familiar',
  invitedBySide: null,
  invitationSent: false,
  rsvp: 'pending',
  companions: 0,
  dietary: null,
  notes: null,
  version: 1,
})

describe('GuestTree', () => {
  it('aligns automatic and manual placement to the same 16 pixel grid', () => {
    const { nodes } = layoutGuestTree([guest('parent', null), guest('first', 'parent'), guest('second', 'parent')])
    for (const { position } of nodes) {
      expect(position).toEqual(snapGuestPosition(position))
    }
    expect(guestTreeGridSize).toBe(16)
    expect(snapGuestPosition({ x: -73, y: 86 })).toEqual({ x: -80, y: 80 })
    expect(snapGuestPosition({ x: -73, y: -64 }, true)).toEqual({ x: -80, y: mainRowMinGuestY })
  })

  it('restores saved coordinates and keeps organizer cards on the main row', () => {
    const { nodes, edges } = layoutGuestTree([
      { ...guest('organizer', null), organizerOrder: 0, treePosition: { x: 96, y: 256 } },
      { ...guest('linked', 'organizer'), treePosition: { x: -64, y: 240 } },
      guest('independent', null),
    ])

    expect(nodes.find(({ id }) => id === 'linked')?.position).toEqual({ x: -64, y: 240 })
    expect(nodes.find(({ id }) => id === 'organizer')?.position).toEqual({ x: 0, y: 0 })
    expect(nodes.find(({ id }) => id === 'independent')?.position.y).toBeGreaterThan(0)
    expect(edges.map(({ source, target }) => [source, target])).toEqual([['organizer', 'linked']])
  })

  it('places the first child directly below a moved parent and extends the row in creation order', () => {
    const parent = { ...guest('parent', null), treePosition: { x: 448, y: 320 } }
    const first = { ...guest('Zulu', parent.id), createdAt: '2026-10-01T10:00:00.000Z' }
    const second = { ...guest('Alpha', parent.id), createdAt: '2026-10-01T10:01:00.000Z' }
    const third = { ...guest('Beta', parent.id), createdAt: '2026-10-01T10:02:00.000Z' }

    const firstPosition = layoutGuestTree([parent, first]).nodes[1]!.position
    expect(firstPosition.x).toBe(parent.treePosition.x)
    expect(firstPosition.y).toBeGreaterThan(parent.treePosition.y + guestNodeHeight)

    // The API sorts by name when the canvas reloads.
    const { nodes } = layoutGuestTree([second, third, parent, first])
    const positions = new Map(nodes.map(({ id, position }) => [id, position]))
    expect(positions.get(first.id)).toEqual(firstPosition)
    expect(positions.get(second.id)?.y).toBe(firstPosition.y)
    expect(positions.get(second.id)?.x).toBeGreaterThan(firstPosition.x + guestNodeWidth)
    expect(positions.get(third.id)?.y).toBe(firstPosition.y)
    expect(positions.get(third.id)?.x).toBeGreaterThan(positions.get(second.id)!.x + guestNodeWidth)
  })

  it('uses the visible rightmost sibling to place new children while a move is being saved', () => {
    const { nodes } = layoutGuestTree(
      [
        guest('parent', null),
        { ...guest('first', 'parent'), treePosition: { x: 0, y: 192 } },
        { ...guest('second', 'parent'), treePosition: { x: 288, y: 192 } },
        guest('third', 'parent'),
      ],
      { first: { x: 640, y: 384 } },
    )

    expect(nodes[1]?.position).toEqual({ x: 640, y: 384 })
    expect(nodes[2]?.position).toEqual({ x: 288, y: 192 })
    expect(nodes[3]?.position.y).toBe(384)
    expect(nodes[3]?.position.x).toBeGreaterThan(640 + guestNodeWidth)
  })

  it('renders the empty state before any guests are added', () => {
    const wrapper = mount(GuestTree, {
      props: { guests: [], editable: true, busy: false },
      slots: { empty: 'Agrega a la primera persona' },
    })

    expect(wrapper.text()).toContain('Agrega a la primera persona')
    expect(wrapper.find('.vue-flow').exists()).toBe(false)
    wrapper.unmount()
  })

  it('preserves stable guest identifiers and places any number of children below their parent', () => {
    const { nodes, edges } = layoutGuestTree([
      guest('root', null),
      guest('first', 'root'),
      guest('second', 'root'),
      guest('third', 'root'),
      guest('grandchild', 'second'),
      guest('independent', null),
    ])

    const positions = new Map(nodes.map((node) => [node.id, node.position]))
    const [root, first, second, third, grandchild] = ['root', 'first', 'second', 'third', 'grandchild'].map((id) =>
      positions.get(id)!,
    )

    expect(edges.map(({ source, target }) => [source, target])).toEqual([
      ['root', 'first'],
      ['root', 'second'],
      ['root', 'third'],
      ['second', 'grandchild'],
    ])
    expect(first!.y).toBeGreaterThan(root!.y + guestNodeHeight)
    expect(second!.x).toBeGreaterThan(first!.x + guestNodeWidth)
    expect(third!.x).toBeGreaterThan(second!.x + guestNodeWidth)
    expect(grandchild!.y).toBeGreaterThan(second!.y + guestNodeHeight)
    expect(grandchild!.x).toBe(second!.x)
  })

  it('wraps independent guests and keeps a guest visible when its parent is missing', () => {
    const guests = Array.from({ length: 4 }, (_, index) => guest(`root-${index}`, null))
    const { nodes, edges } = layoutGuestTree([...guests, guest('orphan', 'missing')])

    expect(nodes.at(-1)).toMatchObject({ id: 'orphan', position: { x: 0 } })
    expect(nodes.at(-1)!.position.y).toBeGreaterThan(guestNodeHeight)
    expect(edges).toEqual([])
  })

  it('treats guests previously assigned to a couple as regular guests with their existing relationships', () => {
    const { nodes, edges } = layoutGuestTree([
      { ...guest('organizer', null), organizerOrder: 0 },
      { ...guest('partner', 'organizer'), weddingPartner: 1 },
      guest('related', 'partner'),
    ])

    expect(nodes.map(({ id }) => id)).toEqual(['organizer', 'partner', 'related'])
    expect(nodes[0]?.position.y).toBe(0)
    expect(nodes[1]?.position.y).toBeGreaterThanOrEqual(mainRowMinGuestY)
    expect(nodes[1]?.draggable).toBeUndefined()
    expect(edges.map(({ source, target }) => [source, target])).toEqual([
      ['organizer', 'partner'],
      ['partner', 'related'],
    ])
  })
  it('places organizers on the main row and attaches their guests below them', () => {
    const { nodes, edges } = layoutGuestTree([
      guest('independent', null),
      { ...guest('second', null), organizerOrder: 1 },
      { ...guest('first', null), organizerOrder: 0 },
      guest('related', 'first'),
    ])
    expect(nodes.slice(0, 2).map(({ id, position, draggable }) => [id, position.y, draggable])).toEqual([
      ['first', 0, false],
      ['second', 0, false],
    ])
    expect(nodes.slice(2).every(({ position }) => position.y >= mainRowMinGuestY)).toBe(true)
    expect(edges.map(({ source, target }) => [source, target])).toEqual([['first', 'related']])
  })
})
