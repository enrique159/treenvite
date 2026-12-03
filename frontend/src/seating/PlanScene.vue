<script setup lang="ts">
import { computed } from 'vue'
import { tableLabel, seatLayout, tableKind, type Space, type PlanObject, type Assignment } from './model'
const p = defineProps<{
  space: Space
  objects: PlanObject[]
  overflow: Record<string, number>
  assignments: Assignment[]
  image?: string
  grid?: boolean
  selected?: string
  editable?: boolean
}>()
defineEmits<{
  drag: [event: PointerEvent, id: string, mode: 'move' | 'rotate' | 'resize']
  pick: [id: string]
  menu: [event: MouseEvent, id: string]
}>()
const ordered = computed(() => [...p.objects].sort((a, b) => Number(b.kind === 'zone') - Number(a.kind === 'zone')))
const labels = computed(() => new Map(p.objects.map((item) => [item.id, tableLabel(item, p.overflow[item.id])])))
const numbered = computed(() => new Set(p.assignments.map((a) => a.tableId + '/' + a.seat)))
const palette = {
  table: '#f6e6cf',
  couple: '#f9d9cd',
  zone: '#e1eddd',
  dance: '#dbe7ed',
  bar: '#d8e8e3',
  gifts: '#e9dfec',
  label: 'transparent',
}
</script>
<template>
  <rect x="0" y="0" :width="space.width" :height="space.height" fill="#fffdf9" stroke="#c5c5bb" stroke-width=".04" />
  <image
    v-if="image"
    :href="image"
    :x="space.background.x"
    :y="space.background.y"
    :width="space.width * space.background.scale"
    :height="space.height * space.background.scale"
    preserveAspectRatio="xMinYMin meet"
    :opacity="space.background.opacity / 100"
  />
  <template v-if="grid">
    <defs
      ><pattern id="seating-grid" width="1" height="1" patternUnits="userSpaceOnUse"
        ><path d="M 1 0 L 0 0 0 1" fill="none" stroke="#838e85" stroke-opacity=".35" stroke-width=".035" /></pattern
    ></defs>
    <rect :width="space.width" :height="space.height" fill="url(#seating-grid)" pointer-events="none" />
  </template>
  <g
    v-for="item in ordered"
    :key="item.id"
    :transform="'translate(' + item.x + ' ' + item.y + ') rotate(' + item.rotation + ')'"
    :data-object="item.id"
    pointer-events="all"
    :class="{ 'nopan touch-none': editable }"
    :style="{ cursor: editable ? 'move' : 'pointer' }"
    @pointerdown.stop="$emit('drag', $event, item.id, 'move')"
    @click.stop="$emit('pick', item.id)"
    @contextmenu.stop.prevent="$emit('menu', $event, item.id)"
  >
    <title>{{ item.name }}{{ tableKind(item.kind) ? ' · ' + item.capacity + ' plazas' : '' }}</title>
    <ellipse
      v-if="item.shape === 'round' || item.shape === 'oval'"
      :rx="item.width / 2"
      :ry="item.height / 2"
      :fill="palette[item.kind]"
      stroke="#665e50"
      stroke-width=".035"
    />
    <rect
      v-else
      :x="-item.width / 2"
      :y="-item.height / 2"
      :width="item.width"
      :height="item.height"
      rx=".06"
      :fill="palette[item.kind]"
      :fill-opacity="item.kind === 'zone' ? 0.55 : 1"
      :stroke="item.kind === 'label' ? 'none' : '#665e50'"
      :stroke-dasharray="item.kind === 'zone' ? '.16 .09' : undefined"
      stroke-width=".035"
    />
    <g
      v-if="space.showSeats !== false"
      v-for="seat in seatLayout(item)"
      :key="seat.number"
      :transform="'translate(' + seat.x + ' ' + seat.y + ')'"
    >
      <circle
        :r="seat.radius"
        :fill="numbered.has(item.id + '/' + seat.number) ? '#345a50' : '#fffaf1'"
        stroke="#686151"
        stroke-width=".025"
      />
      <text
        text-anchor="middle"
        dominant-baseline="central"
        font-family="Arial, sans-serif"
        :font-size="seat.radius * 1.25"
        :fill="numbered.has(item.id + '/' + seat.number) ? 'white' : '#342e25'"
        >{{ seat.number }}</text
      >
    </g>
    <text
      text-anchor="middle"
      dominant-baseline="central"
      font-family="Arial, sans-serif"
      font-weight="600"
      :font-size="labels.get(item.id)?.font"
      :fill="overflow[item.id] ? '#97391d' : '#332e27'"
      ><tspan
        v-for="(line, index) in labels.get(item.id)?.lines"
        :key="index"
        x="0"
        :y="(index - ((labels.get(item.id)?.lines.length ?? 1) - 1) / 2) * (labels.get(item.id)?.font ?? 0.3) * 1.12"
        >{{ line }}</tspan
      ></text
    >
    <g v-if="selected === item.id">
      <rect
        :x="-item.width / 2 - 0.08"
        :y="-item.height / 2 - 0.08"
        :width="item.width + 0.16"
        :height="item.height + 0.16"
        fill="none"
        stroke="#b64e32"
        stroke-width=".055"
        stroke-dasharray=".14 .08"
        pointer-events="none"
      />
      <template v-if="editable">
        <path :d="'M0 ' + -item.height / 2 + ' v-.8'" stroke="#b64e32" stroke-width=".045" />
        <circle
          :cy="-item.height / 2 - 0.8"
          r=".19"
          fill="#fff"
          stroke="#a64228"
          stroke-width=".07"
          style="cursor: grab"
          @pointerdown.stop="$emit('drag', $event, item.id, 'rotate')"
          ><title>Rotar</title></circle
        >
        <rect
          :x="item.width / 2 - 0.14"
          :y="item.height / 2 - 0.14"
          width=".32"
          height=".32"
          fill="#fff"
          stroke="#a64228"
          stroke-width=".07"
          style="cursor: nwse-resize"
          @pointerdown.stop="$emit('drag', $event, item.id, 'resize')"
          ><title>Cambiar tamaño</title></rect
        >
      </template>
    </g>
  </g>
</template>
