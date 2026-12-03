import { defineComponent, nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import PlanCanvas from './PlanCanvas.vue'
import type { PlanObject, Space } from './model'

vi.mock('@xyflow/vue', () => ({
  VueFlow: defineComponent({ template: '<div><slot name="zoom-pane" /></div>' }),
  setupVueFlow: () => ({ zoomIn: vi.fn(), zoomOut: vi.fn(), fitBounds: vi.fn() }),
}))

const space: Space = {
  id: 'espacio',
  name: 'Salón',
  width: 20,
  height: 14,
  showSeats: true,
  background: { x: 0, y: 0, scale: 1, opacity: 50, locked: true },
  imageKey: null,
}
const object: PlanObject = {
  id: 'mesa',
  spaceId: 'espacio',
  kind: 'table',
  shape: 'round',
  name: 'Mesa 1',
  x: 5,
  y: 5,
  width: 2,
  height: 2,
  rotation: 0,
  capacity: 8,
}

function pointer(type: string, x: number, y: number) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y })
  Object.defineProperty(event, 'pointerId', { value: 1 })
  return event
}

afterEach(() => vi.unstubAllGlobals())

describe('PlanCanvas', () => {
  it('evita la selección nativa y guarda arrastres consecutivos desde la última posición', async () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    )
    vi.stubGlobal(
      'DOMPoint',
      class {
        x: number
        y: number
        constructor(x: number, y: number) {
          this.x = x
          this.y = y
        }
        matrixTransform() {
          return this
        }
      },
    )
    const wrapper = mount(PlanCanvas, {
      props: { space, objects: [object], overflow: {}, assignments: [], selected: '', editable: true, grid: false },
    })
    const svg = wrapper.get('svg').element as SVGSVGElement
    svg.getScreenCTM = () => ({ inverse: () => ({}) }) as DOMMatrix
    svg.setPointerCapture = vi.fn()
    const group = () => wrapper.get('[data-object="mesa"]').element
    const down1 = pointer('pointerdown', 5, 5)
    group().dispatchEvent(down1)
    expect(down1.defaultPrevented).toBe(true)
    svg.dispatchEvent(pointer('pointermove', 7, 5))
    svg.dispatchEvent(pointer('pointerup', 7, 5))
    await nextTick()
    const first = wrapper.emitted('change')?.[0]?.[0] as PlanObject
    expect(first.x).toBe(7)
    await wrapper.setProps({ objects: [first] })
    const down2 = pointer('pointerdown', 7, 5)
    group().dispatchEvent(down2)
    svg.dispatchEvent(pointer('pointermove', 9, 5))
    svg.dispatchEvent(pointer('pointerup', 9, 5))
    expect(down2.defaultPrevented).toBe(true)
    expect((wrapper.emitted('change')?.[1]?.[0] as PlanObject).x).toBe(9)
    wrapper.unmount()
  })

  it('oculta las sillas cuando el espacio las desactiva', async () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    )
    const shown = mount(PlanCanvas, {
      props: { space, objects: [object], overflow: {}, assignments: [], selected: '', editable: true, grid: false },
    })
    expect(shown.findAll('[data-object="mesa"] circle')).toHaveLength(8)
    shown.unmount()
    const hidden = mount(PlanCanvas, {
      props: {
        space: { ...space, showSeats: false },
        objects: [object],
        overflow: {},
        assignments: [],
        selected: '',
        editable: true,
        grid: false,
      },
    })
    expect(hidden.findAll('[data-object="mesa"] circle')).toHaveLength(0)
    expect(hidden.find('[data-object="mesa"]').text()).toContain('Mesa')
    hidden.unmount()
  })
})
