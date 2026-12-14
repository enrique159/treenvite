<script setup lang="ts">
import { BoxSelect, LocateFixed, Network, Search } from '@lucide/vue'
import {
  Background,
  Controls,
  MiniMap,
  VueFlow,
  setupVueFlow,
  type NodeDragEvent,
  type SnapGrid,
  type XYPosition,
} from '@xyflow/vue'
import { computed, ref, shallowRef, watch } from 'vue'
import '@xyflow/vue/style.css'
import { groupColors, groupNameKey } from '../constants/guest-group-tags'
import type { Guest, GuestGroupTag } from '../types'
import GuestTreeNode from './GuestTreeNode.vue'
import {
  guestNodeHeight,
  guestNodeWidth,
  guestTreeGridSize,
  mainRowMinGuestY,
  layoutGuestTree,
  snapGuestPosition,
  type GuestFlowNode,
} from './guestTreeLayout'

const props = defineProps<{
  guests: Guest[]
  groupTags?: GuestGroupTag[]
  editable: boolean
  busy: boolean
  pendingPositions?: Record<string, XYPosition>
}>()
const emit = defineEmits<{
  edit: [guest: Guest]
  add: [guest: Guest]
  detach: [guestId: string]
  positionChange: [guestId: string, position: XYPosition]
  positionsChange: [positions: { guestId: string; position: XYPosition }[]]
}>()
const colors = computed(() => groupColors(props.groupTags ?? []))
const flow = setupVueFlow<GuestFlowNode>()
const layout = computed(() => layoutGuestTree(props.guests, props.pendingPositions))
const guestCount = computed(() => props.guests.filter((guest) => guest.organizerOrder == null).length)
const hasMainRoots = computed(() => guestCount.value < props.guests.length)
const nodes = shallowRef<GuestFlowNode[]>([])
const organizerNames = computed(
  () => new Map(props.guests.filter((guest) => guest.organizerOrder != null).map(({ id, name }) => [id, name])),
)
const guestIds = computed(() => new Set(props.guests.map((guest) => guest.id)))
const canvas = ref<HTMLElement | null>(null)
const multiSelect = ref(false)

function toggleMultiSelect() {
  multiSelect.value = !multiSelect.value
  if (!multiSelect.value) {
    nodes.value = nodes.value.map((node) => (node.selected ? { ...node, selected: false } : node))
  }
}
const query = ref('')
const activeMatch = ref<string | null>(null)
let pointerDrag: {
  id: string
  ids: string[]
  pointerId: number
  start: XYPosition
  offset: XYPosition
  originals: Map<string, XYPosition>
  organizer: boolean
  moved: boolean
} | null = null
const snapGrid: SnapGrid = [guestTreeGridSize, guestTreeGridSize]
const arrowDirection: Record<string, XYPosition | undefined> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
}
const fitOptions = { padding: '30px' as const, maxZoom: 1 }
const ariaLabels = {
  'node.a11yDescription.keyboardDisabled': 'Presiona Intro o Espacio para seleccionar. Esc para salir de la selección.',
  'node.a11yDescription.default': 'Presiona Intro o Espacio para seleccionar. Esc para salir de la selección.',
  'controls.ariaLabel': 'Controles del árbol',
  'controls.zoomIn.ariaLabel': 'Acercar',
  'controls.zoomOut.ariaLabel': 'Alejar',
  'controls.fitView.ariaLabel': 'Ver árbol completo',
  'minimap.ariaLabel': 'Minimapa del árbol',
}

watch(
  layout,
  ({ nodes: positioned }) => {
    const previousNodes = new Map(nodes.value.map((node) => [node.id, node]))
    nodes.value = positioned.map((node) => {
      const previous = previousNodes.get(node.id)
      return {
        ...node,
        position: previous?.dragging ? previous.position : node.position,
        dragging: previous?.dragging,
        selected: previous?.selected,
        measured: previous?.measured,
      }
    })
  },
  { immediate: true },
)

function normalize(value: string) {
  return value.toLocaleLowerCase('es').normalize('NFD').replace(/\p{M}/gu, '').trim()
}

const matches = computed(() => {
  const term = normalize(query.value)
  return term ? props.guests.filter((guest) => normalize(guest.name).includes(term)) : []
})
const matchingIds = computed(() => new Set(matches.value.map((guest) => guest.id)))
const matchIndex = computed(() => matches.value.findIndex((guest) => guest.id === activeMatch.value))
watch(query, () => (activeMatch.value = null))

const focusedGuestId = computed(() => activeMatch.value ?? nodes.value.find((node) => node.selected)?.id)
const edges = computed(() =>
  layout.value.edges.map((edge) =>
    edge.source === focusedGuestId.value || edge.target === focusedGuestId.value
      ? { ...edge, class: 'guest-tree-edge-highlight' }
      : edge,
  ),
)

function centerGuest(node: GuestFlowNode, zoom: number, duration = 0) {
  const height = node.measured?.height ?? guestNodeHeight
  void flow.setCenter(node.position.x + guestNodeWidth / 2, node.position.y + height / 2, { zoom, duration })
}

function initializeViewport() {
  const [first] = nodes.value
  const width = canvas.value?.clientWidth ?? 0
  if (first && nodes.value.length > 1 && width < 640) {
    const zoom = 0.88
    void flow.setViewport({
      x: width / 2 - (first.position.x + guestNodeWidth / 2) * zoom,
      y: 68 - first.position.y * zoom,
      zoom,
    })
  } else {
    void flow.fitView(fitOptions)
  }
}

function focusNextMatch() {
  if (!matches.value.length) return
  const guest = matches.value[(matchIndex.value + 1) % matches.value.length]
  const node = guest && flow.getNode(guest.id)
  if (!node) return
  activeMatch.value = node.id
  const duration = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : 220
  centerGuest(node, Math.max(flow.viewport.value.zoom, 0.88), duration)
}

function savePosition(guestId: string, position: XYPosition) {
  const snapped = snapGuestPosition(position, hasMainRoots.value)
  flow.updateNode(guestId, { position: snapped, dragging: false })
  emit('positionChange', guestId, snapped)
}

function finishDrag({ nodes: dragged }: NodeDragEvent<GuestFlowNode>) {
  if (!props.editable || props.busy) return
  for (const draggedNode of dragged) {
    if (draggedNode.draggable === false) continue
    savePosition(draggedNode.id, draggedNode.position)
  }
}

function startPointerDrag(event: PointerEvent) {
  if (!event.isPrimary || !props.editable || props.busy) return
  const target = event.target as Element
  if (target.closest('.nodrag')) return
  const card = target.closest<HTMLElement>('[data-guest-id]')
  const id = card?.dataset.guestId
  const node = id ? flow.getNode(id) : undefined
  const organizer = node?.data.guest.organizerOrder != null
  if (!card || !node || (!organizer && event.pointerType !== 'touch') || (!organizer && node.draggable === false))
    return

  const ids = organizer ? guestSubtreeIds(node.id) : [node.id]
  const originals = new Map(
    ids.flatMap((guestId) => {
      const item = flow.getNode(guestId)
      return item ? [[guestId, { ...item.position }] as const] : []
    }),
  )
  if (!originals.has(node.id)) return

  // Keep the pointer captured while updating nodes; Vue Flow rebinds touch listeners after a move.
  event.preventDefault()
  event.stopPropagation()
  card.setPointerCapture(event.pointerId)
  const origin = flow.flowToScreenPosition(node.position)
  pointerDrag = {
    id: node.id,
    ids,
    pointerId: event.pointerId,
    start: { x: event.clientX, y: event.clientY },
    offset: { x: event.clientX - origin.x, y: event.clientY - origin.y },
    originals,
    organizer,
    moved: false,
  }
}

function guestSubtreeIds(rootId: string): string[] {
  const childrenByParent = new Map<string, string[]>()
  for (const guest of props.guests) {
    if (!guest.parentId) continue
    const children = childrenByParent.get(guest.parentId) ?? []
    children.push(guest.id)
    childrenByParent.set(guest.parentId, children)
  }
  const ids: string[] = []
  const pending = [rootId]
  while (pending.length) {
    const id = pending.shift()!
    ids.push(id)
    pending.push(...(childrenByParent.get(id) ?? []))
  }
  return ids
}

function constrainOrganizerDelta(ids: string[], originals: Map<string, XYPosition>, delta: XYPosition): XYPosition {
  if (!hasMainRoots.value) return delta
  const lowestAllowedDelta = Math.max(
    ...ids
      .filter((id) => props.guests.find((guest) => guest.id === id)?.organizerOrder == null)
      .map((id) => mainRowMinGuestY - originals.get(id)!.y),
    -Infinity,
  )
  return { ...delta, y: Math.max(delta.y, lowestAllowedDelta) }
}

function applyPointerDrag(event: PointerEvent): boolean {
  if (pointerDrag?.pointerId !== event.pointerId) return false
  const drag = pointerDrag
  if (!drag.moved && Math.hypot(event.clientX - drag.start.x, event.clientY - drag.start.y) < 5) return false
  drag.moved = true
  const position = flow.screenToFlowPosition({ x: event.clientX - drag.offset.x, y: event.clientY - drag.offset.y })
  const snapped = snapGuestPosition(position, !drag.organizer && hasMainRoots.value)
  const original = drag.originals.get(drag.id)!
  let delta = { x: snapped.x - original.x, y: snapped.y - original.y }

  if (drag.organizer) delta = constrainOrganizerDelta(drag.ids, drag.originals, delta)

  for (const id of drag.ids) {
    const origin = drag.originals.get(id)
    if (origin)
      flow.updateNode(id, {
        position: snapGuestPosition({ x: origin.x + delta.x, y: origin.y + delta.y }),
        dragging: true,
      })
  }
  return true
}

function trackPointerDrag(event: PointerEvent) {
  applyPointerDrag(event)
}

function finishPointerDrag(event: PointerEvent) {
  if (pointerDrag?.pointerId !== event.pointerId) return
  const drag = pointerDrag
  if (event.type === 'pointerup' && props.editable && !props.busy) applyPointerDrag(event)
  pointerDrag = null
  if (!drag.moved) return

  if (event.type === 'pointerup' && props.editable && !props.busy) {
    const positions = drag.ids.flatMap((id) => {
      const node = flow.getNode(id)
      if (!node) return []
      const position = snapGuestPosition(node.position, !drag.organizer && hasMainRoots.value)
      flow.updateNode(id, { position, dragging: false })
      return [{ guestId: id, position }]
    })
    if (drag.organizer) emit('positionsChange', positions)
    else if (positions[0]) emit('positionChange', positions[0].guestId, positions[0].position)
  } else {
    for (const [id, position] of drag.originals) flow.updateNode(id, { position, dragging: false })
  }
}

function moveWithArrowKey(event: KeyboardEvent) {
  const direction = arrowDirection[event.key]
  const target = event.target as HTMLElement
  if (!direction || !target.matches('.vue-flow__node') || !props.editable || props.busy) return
  const node = flow.getNode(target.dataset.id)
  if (!node) return
  event.preventDefault()
  event.stopPropagation()
  const delta = { x: direction.x * guestTreeGridSize, y: direction.y * guestTreeGridSize }
  if (node.data.guest.organizerOrder != null) {
    const ids = guestSubtreeIds(node.id)
    const originals = new Map(
      ids.flatMap((id) => {
        const item = flow.getNode(id)
        return item ? [[id, { ...item.position }] as const] : []
      }),
    )
    const constrained = constrainOrganizerDelta(ids, originals, delta)
    const positions = ids.flatMap((id) => {
      const original = originals.get(id)
      if (!original) return []
      const position = snapGuestPosition({ x: original.x + constrained.x, y: original.y + constrained.y })
      flow.updateNode(id, { position, dragging: false })
      return [{ guestId: id, position }]
    })
    emit('positionsChange', positions)
  } else if (node.draggable !== false) {
    savePosition(node.id, {
      x: node.position.x + delta.x,
      y: node.position.y + delta.y,
    })
  }
}
</script>

<template>
  <template v-if="nodes.length">
    <div
      class="flex shrink-0 flex-wrap items-center justify-between gap-x-5 gap-y-2 border-b border-base-300 px-3 py-2 sm:px-5"
    >
      <div class="flex items-center gap-2 text-sm font-semibold text-secondary">
        <Network class="size-4" aria-hidden="true" />
        {{ guestCount }} {{ guestCount === 1 ? 'invitado' : 'invitados' }}
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <form
          class="flex w-full flex-wrap items-center gap-x-2 gap-y-1 sm:w-auto"
          role="search"
          @submit.prevent="focusNextMatch"
        >
          <label class="input input-sm min-w-0 flex-1 sm:w-56">
            <Search class="size-4 shrink-0 text-secondary" aria-hidden="true" />
            <input v-model="query" type="search" aria-label="Buscar en el árbol" placeholder="Buscar invitado…" />
          </label>
          <button
            type="submit"
            class="btn btn-sm btn-square btn-outline border-base-300 text-secondary"
            aria-label="Centrar siguiente coincidencia"
            title="Centrar siguiente coincidencia"
            :disabled="!matches.length"
          >
            <LocateFixed class="size-4" aria-hidden="true" />
          </button>
          <span class="basis-full text-xs text-base-content/75 sm:basis-auto" role="status">
            <template v-if="query.trim()">
              {{
                matches.length
                  ? matchIndex >= 0
                    ? `${matchIndex + 1} de ${matches.length}`
                    : `${matches.length} ${matches.length === 1 ? 'coincidencia' : 'coincidencias'}`
                  : 'Sin coincidencias'
              }}
            </template>
          </span>
        </form>
        <button
          v-if="editable"
          type="button"
          class="btn btn-square btn-sm"
          :class="multiSelect ? 'btn-primary' : 'btn-ghost'"
          :aria-pressed="multiSelect"
          aria-label="Selección múltiple"
          title="Selección múltiple: arrastra un área para seleccionar varias tarjetas y moverlas juntas"
          :disabled="busy"
          @click="toggleMultiSelect"
        >
          <BoxSelect class="size-4" aria-hidden="true" />
        </button>
      </div>
    </div>
    <div
      ref="canvas"
      class="guest-tree-canvas relative min-h-0 flex-1 bg-base-200/65"
      @keydown.capture="moveWithArrowKey"
      @pointerdown.capture="startPointerDrag"
      @pointermove="trackPointerDrag"
      @pointerup="finishPointerDrag"
      @pointercancel="finishPointerDrag"
      @lostpointercapture="finishPointerDrag"
    >
      <VueFlow
        v-model:nodes="nodes"
        :edges="edges"
        force-color-mode="light"
        :nodes-draggable="editable && !busy"
        :selection-on-drag="multiSelect"
        :pan-on-drag="multiSelect ? [1, 2] : true"
        selection-key-code="Shift"
        snap-to-grid
        :snap-grid="snapGrid"
        :nodes-connectable="false"
        :edges-focusable="false"
        :edges-reconnectable="false"
        :delete-key-code="null"
        :multi-selection-key-code="null"
        zoom-on-scroll
        :zoom-on-double-click="false"
        prevent-scrolling
        :select-nodes-on-drag="false"
        :min-zoom="0.02"
        :max-zoom="1.6"
        :default-marker-color="null"
        :default-edge-options="{ selectable: false }"
        :aria-label-config="ariaLabels"
        :pro-options="{ hideAttribution: true }"
        @init="initializeViewport"
        @node-drag-stop="finishDrag"
      >
        <template #node-guest="{ data, selected }">
          <GuestTreeNode
            v-if="data"
            :guest="data.guest"
            :group-color="colors.get(groupNameKey(data.guest.groupName))"
            :inviting-organizer="organizerNames.get(data.guest.invitedByOrganizerId ?? '')"
            :has-parent="Boolean(data.guest.parentId && guestIds.has(data.guest.parentId))"
            :has-children="data.hasChildren"
            :selected="selected"
            :editable="editable"
            :busy="busy"
            :match="matchingIds.has(data.guest.id)"
            @edit="emit('edit', $event)"
            @add="emit('add', $event)"
            @detach="emit('detach', $event)"
          />
        </template>
        <Background
          :gap="snapGrid"
          :size="1.25"
          pattern-color="color-mix(in oklab, var(--color-secondary) 23%, transparent)"
        />
        <Controls
          class="max-sm:top-0! max-sm:bottom-auto!"
          :show-interactive="false"
          :fit-view-options="fitOptions"
          orientation="horizontal"
        />
        <MiniMap
          v-if="nodes.length > 1"
          class="max-sm:hidden"
          :width="146"
          :height="94"
          :node-border-radius="10"
          :node-color="(node) => (node.selected ? 'var(--color-primary)' : 'var(--color-accent)')"
          :node-stroke-color="'var(--color-secondary)'"
          mask-color="color-mix(in oklab, var(--color-base-300) 70%, transparent)"
          mask-stroke-color="var(--color-secondary)"
          pannable
          zoomable
        />
      </VueFlow>
    </div>
    <p class="hidden shrink-0 border-t border-base-300 px-3 py-2.5 text-xs text-base-content/75 sm:block sm:px-5">
      Arrastra el fondo para moverte y usa la rueda para hacer zoom.
      <template v-if="editable"
        >Arrastra una tarjeta o muévela con las flechas. Para cambiar su relación, usa el botón de edición. Mantén Shift
        y arrastra para seleccionar varias tarjetas, o activa Selección múltiple; luego arrastra una de ellas para
        moverlas todas. Al arrastrar un organizador, se mueve su árbol completo.</template
      >
    </p>
  </template>
  <slot v-else name="empty"></slot>
</template>

<style scoped>
/* Vue Flow uses these CSS variables to theme its SVG paths and built-in controls. */
.guest-tree-canvas {
  --xy-edge-stroke: color-mix(in oklab, var(--color-secondary) 62%, var(--color-base-100));
  --xy-edge-stroke-width: 2;
  --xy-controls-button-background-color: var(--color-base-100);
  --xy-controls-button-background-color-hover: var(--color-base-200);
  --xy-controls-button-color: var(--color-secondary);
  --xy-controls-button-color-hover: var(--color-base-content);
  --xy-controls-button-border-color: var(--color-base-300);
  --xy-minimap-background-color: var(--color-base-100);
}

.guest-tree-canvas :deep(.vue-flow__controls),
.guest-tree-canvas :deep(.vue-flow__minimap) {
  overflow: hidden;
  border: 1px solid var(--color-base-300);
  border-radius: 0.75rem;
  box-shadow: 0 2px 8px color-mix(in oklab, var(--color-secondary) 9%, transparent);
}

.guest-tree-canvas :deep(.vue-flow__controls-button) {
  width: 2.5rem;
  height: 2.5rem;
}

.guest-tree-canvas :deep(.vue-flow__controls-button:focus-visible) {
  outline: 2px solid var(--color-primary);
  outline-offset: -3px;
}

.guest-tree-canvas :deep(.vue-flow__node:focus-visible) {
  border-radius: 1rem;
  outline: 2px solid var(--color-primary);
  outline-offset: 3px;
}

.guest-tree-canvas :deep(.guest-tree-edge-highlight) {
  --xy-edge-stroke: var(--color-primary);
  --xy-edge-stroke-width: 2.75;
}

.guest-tree-canvas :deep(.vue-flow__selection) {
  background: color-mix(in oklab, var(--color-primary) 12%, transparent);
  border: 1px solid var(--color-primary);
  border-radius: 0.5rem;
}
</style>
