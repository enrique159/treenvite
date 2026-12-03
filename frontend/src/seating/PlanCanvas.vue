<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { VueFlow, setupVueFlow } from '@xyflow/vue'
import '@xyflow/vue/style.css'
import PlanScene from './PlanScene.vue'
import { symmetric, type Space, type PlanObject, type Assignment } from './model'
import type { GhostMove } from './useSeatingSocket'
const p = defineProps<{
  space: Space
  objects: PlanObject[]
  overflow: Record<string, number>
  assignments: Assignment[]
  image?: string
  selected: string
  editable: boolean
  grid: boolean
  ghosts?: GhostMove[]
}>()
const emit = defineEmits<{
  pick: [id: string]
  change: [item: PlanObject]
  moving: [item: PlanObject]
  gestureStart: []
  gestureEnd: []
  clear: []
  objectMenu: [event: MouseEvent, id: string]
  canvasMenu: [event: MouseEvent, at: { x: number; y: number }]
}>()
const svg = ref<SVGSVGElement>()
const pixelsPerMeter = 40
const flow = setupVueFlow()
const container = ref<HTMLElement>()
const roomBounds = computed(() => ({
  x: 0,
  y: 0,
  width: p.space.width * pixelsPerMeter,
  height: p.space.height * pixelsPerMeter,
}))
defineExpose({ fit, revealItem, zoomIn: flow.zoomIn, zoomOut: flow.zoomOut })
function fit() {
  void flow.fitBounds(roomBounds.value, { padding: '16px' })
}
function revealItem(id: string, panel: DOMRect) {
  const object = p.objects.find((item) => item.id === id)
  const frame = container.value?.getBoundingClientRect()
  if (!object || !frame) return
  const center = flow.flowToScreenPosition({ x: object.x * pixelsPerMeter, y: object.y * pixelsPerMeter })
  const padding = 28
  if (
    center.x < panel.left - padding ||
    center.x > panel.right + padding ||
    center.y < panel.top - padding ||
    center.y > panel.bottom + padding
  )
    return
  const viewport = flow.viewport.value
  // Preserve the user's zoom while keeping the selected furniture visible beside the inspector.
  if (window.matchMedia('(min-width: 640px)').matches) {
    void flow.setViewport({ ...viewport, x: viewport.x + (frame.left + panel.left) / 2 - center.x })
  } else {
    void flow.setViewport({ ...viewport, y: viewport.y + (frame.top + 64 + panel.top) / 2 - center.y })
  }
}
let observer: ResizeObserver | undefined
onMounted(() => {
  observer = new ResizeObserver(fit)
  if (container.value) observer.observe(container.value)
})
onBeforeUnmount(() => observer?.disconnect())
watch([() => p.space.id, () => p.space.width, () => p.space.height], fit, { flush: 'post' })
const preview = ref<PlanObject>()
const display = computed(() => p.objects.map((o) => (o.id === preview.value?.id ? preview.value : o)))
let gesture:
  | {
      id: number
      start: DOMPoint
      matrix: DOMMatrix
      item: PlanObject
      mode: 'move' | 'rotate' | 'resize'
    }
  | undefined
function begin(e: PointerEvent, id: string, mode: 'move' | 'rotate' | 'resize') {
  if (e.button !== 0 || gesture) return
  emit('pick', id)
  const item = p.objects.find((o) => o.id === id)
  if (!p.editable || !item) return
  const matrix = svg.value?.getScreenCTM()?.inverse()
  if (!matrix) return
  e.preventDefault()
  const start = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix)
  gesture = { id: e.pointerId, start, matrix, mode, item }
  svg.value?.setPointerCapture(e.pointerId)
  emit('gestureStart')
}
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))
function move(e: PointerEvent) {
  if (!gesture || gesture.id !== e.pointerId) return
  const { item, mode, start, matrix } = gesture,
    pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix)
  const dx = pt.x - start.x,
    dy = pt.y - start.y
  if (Math.abs(dx) + Math.abs(dy) < 0.01) return
  const snap = (v: number) => Math.round(v * (p.grid ? 4 : 100)) / (p.grid ? 4 : 100)
  const value = { ...item }
  if (mode === 'move') {
    value.x = clamp(snap(item.x + dx), 0, p.space.width)
    value.y = clamp(snap(item.y + dy), 0, p.space.height)
  }
  if (mode === 'rotate') value.rotation = Math.round((Math.atan2(pt.x - item.x, item.y - pt.y) * 180) / Math.PI)
  if (mode === 'resize') {
    const angle = (item.rotation * Math.PI) / 180
    value.width = clamp(snap(item.width + 2 * (dx * Math.cos(angle) + dy * Math.sin(angle))), 0.25, 500)
    value.height = symmetric(item.shape)
      ? value.width
      : clamp(snap(item.height + 2 * (-dx * Math.sin(angle) + dy * Math.cos(angle))), 0.25, 500)
  }
  preview.value = value
  emit('moving', value)
}
function onCanvasMenu(e: MouseEvent) {
  const pt = flow.screenToFlowPosition({ x: e.clientX, y: e.clientY })
  emit('canvasMenu', e, { x: pt.x / pixelsPerMeter, y: pt.y / pixelsPerMeter })
}
function finish(e: PointerEvent, save: boolean) {
  if (gesture?.id !== e.pointerId) return
  const value = preview.value
  gesture = undefined
  preview.value = undefined
  if (save && value) emit('change', value)
  emit('gestureEnd')
}
</script>
<template>
  <div ref="container" class="absolute inset-0 overflow-hidden bg-base-200" @contextmenu.prevent="onCanvasMenu">
    <VueFlow
      :nodes="[]"
      :edges="[]"
      force-color-mode="light"
      :min-zoom="0.005"
      :max-zoom="30"
      zoom-on-scroll
      zoom-on-pinch
      pan-on-drag
      :zoom-on-double-click="false"
      :selection-key-code="null"
      :delete-key-code="null"
      :pro-options="{ hideAttribution: true }"
      @init="fit"
      @pane-click="emit('clear')"
    >
      <template #zoom-pane>
        <svg
          ref="svg"
          :width="roomBounds.width"
          :height="roomBounds.height"
          :viewBox="[0, 0, space.width, space.height].join(' ')"
          class="pointer-events-none absolute left-0 top-0 block select-none overflow-hidden"
          role="img"
          :aria-label="'Plano de ' + space.name"
          @pointermove="move"
          @pointerup="finish($event, true)"
          @pointercancel="finish($event, false)"
          @lostpointercapture="finish($event, false)"
        >
          <PlanScene
            :space="space"
            :objects="display"
            :assignments="assignments"
            :overflow="overflow"
            :image="image"
            :grid="grid"
            :editable="editable"
            :selected="selected"
            @drag="begin"
            @pick="emit('pick', $event)"
            @menu="(e, id) => emit('objectMenu', e, id)"
          />
          <g
            v-for="ghost in ghosts ?? []"
            :key="ghost.id"
            :transform="'translate(' + ghost.x + ' ' + ghost.y + ') rotate(' + ghost.rotation + ')'"
            pointer-events="none"
            opacity="0.6"
            aria-hidden="true"
          >
            <rect
              :x="-ghost.width / 2"
              :y="-ghost.height / 2"
              :width="ghost.width"
              :height="ghost.height"
              rx="0.06"
              fill="none"
              :stroke="ghost.color"
              stroke-width="0.06"
              stroke-dasharray="0.16 0.1"
            />
          </g>
        </svg> </template
    ></VueFlow>
  </div>
</template>
