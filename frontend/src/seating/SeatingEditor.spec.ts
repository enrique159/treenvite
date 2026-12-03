import { defineComponent, nextTick } from 'vue'
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SeatingEditor from './SeatingEditor.vue'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import type { EventItem } from '../types'
import type { Workspace } from './model'
import type { PresenceInfo } from './presence'
import type { RemoteMove } from './useSeatingSocket'

vi.mock('../services/api', () => ({
  apiRequest: vi.fn(),
  apiBlob: vi.fn(),
  ApiError: class extends Error {
    status: number
    body: { code: string }
    constructor(status: number, body: { code: string }) {
      super(body.code)
      this.status = status
      this.body = body
    }
  },
}))
const socketEvents = vi.hoisted(() => ({
  current: undefined as
    | undefined
    | {
        version: (version: number) => void
        move: (move: RemoteMove) => void
        presence: (info: PresenceInfo) => void
        disconnected: () => void
        reconnected: () => void
        accessRevoked: () => void
      },
}))
vi.mock('./useSeatingSocket', () => ({
  useSeatingSocket: (_id: string, events: typeof socketEvents.current) => {
    socketEvents.current = events
    return { emitMoving: vi.fn(), disconnect: vi.fn(), reconnect: vi.fn() }
  },
}))

import { ApiError, apiRequest } from '../services/api'

const event: EventItem = {
  id: 'evento-1',
  ownerId: 'yo',
  name: 'Boda',
  type: 'boda',
  startsAt: '2026-06-01',
  location: 'Jardin',
  status: 'active',
  color: '#fff',
  role: 'owner',
  version: 1,
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
}

const workspace = (version = 3): Workspace => ({
  version,
  spaces: [
    {
      id: 'espacio-1',
      name: 'Salon',
      width: 20,
      height: 14,
      showSeats: true,
      background: { x: 0, y: 0, scale: 1, opacity: 50, locked: true },
      imageKey: null,
    },
  ],
  objects: [
    {
      id: 'mesa-1',
      spaceId: 'espacio-1',
      kind: 'table',
      shape: 'round',
      name: 'Mesa 1',
      x: 5,
      y: 5,
      width: 1.8,
      height: 1.8,
      rotation: 0,
      capacity: 8,
    },
  ],
  assignments: [],
  guests: [],
})

const PlanCanvasStub = defineComponent({
  props: { objects: { type: Array, default: () => [] }, ghosts: { type: Array, default: () => [] }, editable: Boolean },
  emits: ['change', 'pick', 'moving', 'gestureStart', 'gestureEnd', 'clear', 'objectMenu', 'canvasMenu'],
  template: `<div data-testid="objects">{{ JSON.stringify(objects.map((o) => [o.id, o.x, o.y])) }}</div>`,
  methods: {
    revealItem() {},
    fit() {},
    zoomIn() {},
    zoomOut() {},
  },
})

function rightClickObject(wrapper: ReturnType<typeof mountEditor>, id = 'mesa-1') {
  wrapper
    .findComponent(PlanCanvasStub)
    .vm.$emit(
      'objectMenu',
      new MouseEvent('contextmenu', { bubbles: true, clientX: 100, clientY: 120 }),
      id,
    )
}

function rightClickCanvas(wrapper: ReturnType<typeof mountEditor>, at = { x: 9, y: 7 }) {
  wrapper
    .findComponent(PlanCanvasStub)
    .vm.$emit(
      'canvasMenu',
      new MouseEvent('contextmenu', { bubbles: true, clientX: 100, clientY: 120 }),
      at,
    )
}

function menuItem(wrapper: ReturnType<typeof mountEditor>, label: string) {
  return wrapper.findAll('[role="menuitem"]').find((button) => button.text().includes(label))
}

function mountEditor() {
  return mount(SeatingEditor, {
    props: { event },
    global: {
      stubs: {
        PlanCanvas: PlanCanvasStub,
        RouterLink: RouterLinkStub,
        ConfirmDialog: true,
        ObjectForm: true,
        SpaceForm: true,
        TableAssignments: true,
      },
    },
  })
}

const moved = (x: number, y: number) => ({ ...workspace().objects[0]!, x, y })

async function flush() {
  await nextTick()
  await nextTick()
  await Promise.resolve()
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.stubGlobal('matchMedia', () => ({ matches: true }) as MediaQueryList)
  vi.mocked(apiRequest).mockReset()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('SeatingEditor edicion silenciosa', () => {
  it('mantiene la posicion soltada mientras el PUT sigue en vuelo', async () => {
    vi.mocked(apiRequest).mockImplementation((path: string) => {
      if (path === '/events/evento-1/seating') return Promise.resolve(workspace())
      return new Promise(() => {})
    })
    const wrapper = mountEditor()
    await flush()
    expect(wrapper.find('[data-testid="objects"]').text()).toContain('["mesa-1",5,5]')

    wrapper.findComponent(PlanCanvasStub).vm.$emit('change', moved(9, 7))
    await flush()

    // El objeto ya esta en su destino aunque el PUT no respondio.
    expect(wrapper.find('[data-testid="objects"]').text()).toContain('["mesa-1",9,7]')
    expect(wrapper.text()).toContain('Sincronizando')

    // Y se puede seguir editando durante el guardado: el segundo arrastre
    // tambien se aplica al instante en local.
    wrapper.findComponent(PlanCanvasStub).vm.$emit('change', moved(10, 8))
    await flush()
    expect(wrapper.find('[data-testid="objects"]').text()).toContain('["mesa-1",10,8]')
  })

  it('conserva la posicion tras resolverse el PUT sin recargar todo', async () => {
    let resolvePut!: (value: { version: number }) => void
    vi.mocked(apiRequest).mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/events/evento-1/seating') return Promise.resolve(workspace())
      if (init?.method === 'PUT')
        return new Promise((resolve) => {
          resolvePut = resolve as (value: { version: number }) => void
        })
      return Promise.reject(new Error('inesperado'))
    })
    const wrapper = mountEditor()
    await flush()

    wrapper.findComponent(PlanCanvasStub).vm.$emit('change', moved(9, 7))
    await flush()
    resolvePut({ version: 4 })
    await flush()

    expect(wrapper.find('[data-testid="objects"]').text()).toContain('["mesa-1",9,7]')
    expect(wrapper.text()).toContain('Guardado')
    // Solo el GET inicial y el PUT: sin GET extra de recarga.
    expect(vi.mocked(apiRequest).mock.calls.filter(([p]) => p === '/events/evento-1/seating')).toHaveLength(1)
  })

  it('pausa y conserva cambios en cola tras un fallo y los reintenta en orden', async () => {
    let failFirst!: (reason: Error) => void
    let putCount = 0
    vi.mocked(apiRequest).mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/events/evento-1/seating') {
        const result = workspace(putCount >= 3 ? 7 : 5)
        if (putCount >= 3) Object.assign(result.objects[0]!, { x: 10, y: 8 })
        return Promise.resolve(result)
      }
      if (init?.method === 'PUT') {
        putCount++
        if (putCount === 1) return new Promise((_, reject) => (failFirst = reject))
        return Promise.resolve({ version: putCount === 2 ? 6 : 7 })
      }
      return Promise.reject(new Error('inesperado'))
    })
    const wrapper = mountEditor()
    await flushPromises()
    wrapper.findComponent(PlanCanvasStub).vm.$emit('change', moved(9, 7))
    wrapper.findComponent(PlanCanvasStub).vm.$emit('change', moved(10, 8))
    await flushPromises()
    expect(putCount).toBe(1)
    failFirst(new Error('sin red'))
    await flushPromises()
    expect(wrapper.text()).toContain('Cambio pendiente')
    expect(wrapper.findComponent(PlanCanvasStub).props('editable')).toBe(false)
    expect(putCount).toBe(1)
    await wrapper
      .findAll('button')
      .find((button) => button.text() === 'Reintentar cambio')!
      .trigger('click')
    await flushPromises()
    expect(putCount).toBe(3)
    const puts = vi.mocked(apiRequest).mock.calls.filter(([, init]) => init?.method === 'PUT')
    expect(puts.map(([, init]) => JSON.parse(String(init?.body)).x)).toEqual([9, 9, 10])
    expect(wrapper.find('[data-testid="objects"]').text()).toContain('["mesa-1",10,8]')
  })

  it('al descartar restaura el estado del servidor y deja de mostrar sincronización', async () => {
    vi.mocked(apiRequest).mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/events/evento-1/seating') return Promise.resolve(workspace())
      if (init?.method === 'PUT') return Promise.reject(new Error('sin red'))
      return Promise.reject(new Error('inesperado'))
    })
    const wrapper = mountEditor()
    await flushPromises()
    wrapper.findComponent(PlanCanvasStub).vm.$emit('change', moved(9, 7))
    await flushPromises()
    await wrapper
      .findAll('button')
      .find((button) => button.text() === 'Descartar')!
      .trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="objects"]').text()).toContain('["mesa-1",5,5]')
    expect(wrapper.text()).not.toContain('Sincronizando')
    expect(wrapper.text()).not.toContain('Cambio pendiente')
  })

  it('conserva cambios posteriores ante un conflicto y los reenvía con la versión actualizada', async () => {
    let rejectFirst!: (reason: Error) => void
    let puts = 0
    let gets = 0
    vi.mocked(apiRequest).mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/events/evento-1/seating') {
        const result = workspace(++gets === 1 ? 3 : 4)
        if (gets > 1) result.objects[0]!.x = 6
        return Promise.resolve(result)
      }
      if (init?.method === 'PUT') {
        puts++
        if (puts === 1) return new Promise((_, reject) => (rejectFirst = reject))
        return Promise.resolve({ version: puts === 2 ? 5 : 6 })
      }
      return Promise.reject(new Error('inesperado'))
    })
    const wrapper = mountEditor()
    await flushPromises()
    wrapper.findComponent(PlanCanvasStub).vm.$emit('change', moved(9, 7))
    wrapper.findComponent(PlanCanvasStub).vm.$emit('change', moved(10, 8))
    await flushPromises()
    rejectFirst(new ApiError(409, { statusCode: 409, code: 'SEATING_VERSION_CONFLICT', message: 'Conflicto' }))
    await flushPromises()
    expect(wrapper.text()).toContain('Cambio pendiente')
    expect(wrapper.find('[data-testid="objects"]').text()).toContain('["mesa-1",10,8]')
    await wrapper
      .findAll('button')
      .find((button) => button.text() === 'Reintentar cambio')!
      .trigger('click')
    await flushPromises()
    const requests = vi.mocked(apiRequest).mock.calls.filter(([, init]) => init?.method === 'PUT')
    expect(requests.map(([, init]) => JSON.parse(String(init?.body)).version)).toEqual([3, 4, 5])
    expect(requests.map(([, init]) => JSON.parse(String(init?.body)).x)).toEqual([9, 9, 10])
  })

  it('reconcilia una versión remota recibida durante un guardado', async () => {
    let resolvePut!: (result: { version: number }) => void
    let gets = 0
    vi.mocked(apiRequest).mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/events/evento-1/seating') {
        gets++
        const result = workspace(gets === 1 ? 3 : 5)
        if (gets > 1) result.objects[0]!.x = 11
        return Promise.resolve(result)
      }
      if (init?.method === 'PUT') return new Promise((resolve) => (resolvePut = resolve as typeof resolvePut))
      return Promise.reject(new Error('inesperado'))
    })
    const wrapper = mountEditor()
    await flushPromises()
    wrapper.findComponent(PlanCanvasStub).vm.$emit('change', moved(9, 7))
    socketEvents.current!.version(5)
    await flushPromises()
    expect(gets).toBe(1)
    resolvePut({ version: 4 })
    await flushPromises()
    expect(gets).toBe(2)
    expect(wrapper.find('[data-testid="objects"]').text()).toContain('["mesa-1",11,5]')
  })

  it('un GET remoto iniciado antes de un movimiento no borra la edición optimista', async () => {
    let resolveGet!: (result: Workspace) => void
    let gets = 0
    vi.mocked(apiRequest).mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/events/evento-1/seating') {
        gets++
        if (gets === 1) return Promise.resolve(workspace())
        return new Promise((resolve) => (resolveGet = resolve as typeof resolveGet))
      }
      if (init?.method === 'PUT') return new Promise(() => {})
      return Promise.reject(new Error('inesperado'))
    })
    const wrapper = mountEditor()
    await flushPromises()
    socketEvents.current!.version(4)
    wrapper.findComponent(PlanCanvasStub).vm.$emit('change', moved(9, 7))
    resolveGet(workspace(4))
    await flushPromises()
    expect(wrapper.find('[data-testid="objects"]').text()).toContain('["mesa-1",9,7]')
  })

  it('mantiene la versión inicial si llega una actualización durante el arrastre', async () => {
    let resolveGet!: (result: Workspace) => void
    let gets = 0
    vi.mocked(apiRequest).mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/events/evento-1/seating') {
        gets++
        if (gets === 1) return Promise.resolve(workspace())
        return new Promise((resolve) => (resolveGet = resolve as typeof resolveGet))
      }
      if (init?.method === 'PUT') return new Promise(() => {})
      return Promise.reject(new Error('inesperado'))
    })
    const wrapper = mountEditor()
    await flushPromises()
    socketEvents.current!.version(4)
    const canvas = wrapper.findComponent(PlanCanvasStub)
    canvas.vm.$emit('gestureStart')
    resolveGet(workspace(4))
    await flushPromises()
    canvas.vm.$emit('change', moved(9, 7))
    canvas.vm.$emit('gestureEnd')
    await flushPromises()
    const put = vi.mocked(apiRequest).mock.calls.find(([, init]) => init?.method === 'PUT')
    expect(JSON.parse(String(put?.[1]?.body)).version).toBe(3)
    expect(gets).toBe(2)
  })

  it('elimina el fantasma remoto tras 2,5 segundos', async () => {
    vi.mocked(apiRequest).mockResolvedValue(workspace())
    const wrapper = mountEditor()
    await flushPromises()
    vi.useFakeTimers()
    socketEvents.current!.move({
      eventId: 'evento-1',
      spaceId: 'espacio-1',
      id: 'mesa-1',
      x: 7,
      y: 8,
      rotation: 0,
      width: 1.8,
      height: 1.8,
    })
    await nextTick()
    expect(wrapper.findComponent(PlanCanvasStub).props('ghosts')).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(2500)
    await nextTick()
    expect(wrapper.findComponent(PlanCanvasStub).props('ghosts')).toHaveLength(0)
    wrapper.unmount()
  })
})

describe('SeatingEditor menú contextual', () => {
  it('abre el menú del objeto y muestra sus propiedades', async () => {
    vi.mocked(apiRequest).mockImplementation((path: string) =>
      path === '/events/evento-1/seating' ? Promise.resolve(workspace()) : Promise.reject(new Error('inesperado')),
    )
    const wrapper = mountEditor()
    await flushPromises()
    rightClickObject(wrapper)
    await nextTick()
    expect(wrapper.find('[role="menu"]').attributes('aria-label')).toContain('Mesa 1')
    await menuItem(wrapper, 'Propiedades')!.trigger('click')
    await nextTick()
    expect(wrapper.find('#seating-panel-title').text()).toBe('Mesa 1')
    wrapper.unmount()
  })

  it('pide confirmación al eliminar desde el menú', async () => {
    vi.mocked(apiRequest).mockImplementation((path: string) =>
      path === '/events/evento-1/seating' ? Promise.resolve(workspace()) : Promise.reject(new Error('inesperado')),
    )
    const wrapper = mountEditor()
    await flushPromises()
    rightClickObject(wrapper)
    await nextTick()
    await menuItem(wrapper, 'Eliminar')!.trigger('click')
    await nextTick()
    expect(wrapper.findComponent(ConfirmDialog).props('open')).toBe(true)
    wrapper.unmount()
  })

  it('copia con click derecho y pega en el punto del lienzo', async () => {
    vi.mocked(apiRequest).mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/events/evento-1/seating') return Promise.resolve(workspace())
      if (init?.method === 'POST') return Promise.resolve({ id: 'mesa-2', version: 4 })
      return Promise.reject(new Error('inesperado'))
    })
    const wrapper = mountEditor()
    await flushPromises()
    rightClickObject(wrapper)
    await nextTick()
    await menuItem(wrapper, 'Copiar')!.trigger('click')
    await nextTick()
    expect(wrapper.text()).toContain('Elemento copiado')
    rightClickCanvas(wrapper, { x: 9, y: 7 })
    await nextTick()
    await menuItem(wrapper, 'Pegar Mesa 1')!.trigger('click')
    await flushPromises()
    const post = vi
      .mocked(apiRequest)
      .mock.calls.find(([path, init]) => path.endsWith('/spaces/espacio-1/objects') && init?.method === 'POST')
    expect(post).toBeDefined()
    expect(JSON.parse(String(post?.[1]?.body))).toMatchObject({ name: 'Mesa 1 (copia)', x: 9, y: 7 })
    wrapper.unmount()
  })

  it('mueve el objeto a otro espacio arrastrando sus asignaciones', async () => {
    const twoSpaces = (): Workspace => ({
      version: 3,
      spaces: [
        { id: 'espacio-1', name: 'Salón', width: 20, height: 14, showSeats: true, background: { x: 0, y: 0, scale: 1, opacity: 50, locked: true }, imageKey: null },
        { id: 'espacio-2', name: 'Patio', width: 10, height: 8, showSeats: true, background: { x: 0, y: 0, scale: 1, opacity: 50, locked: true }, imageKey: null },
      ],
      objects: [{ ...workspace().objects[0]! }],
      assignments: [{ guestId: 'g1', tableId: 'mesa-1', seat: 2 }],
      guests: [{ id: 'g1', name: 'Ada', companions: 0, rsvp: 'confirmed' }],
    })
    vi.mocked(apiRequest).mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/events/evento-1/seating') return Promise.resolve(twoSpaces())
      if (init?.method === 'POST') return Promise.resolve({ id: 'mesa-9', version: 4 })
      if (init?.method === 'PUT') return Promise.resolve({ version: 5 })
      if (init?.method === 'DELETE') return Promise.resolve({})
      return Promise.reject(new Error('inesperado'))
    })
    const wrapper = mountEditor()
    await flushPromises()
    rightClickObject(wrapper)
    await nextTick()
    await menuItem(wrapper, 'Mover a otro espacio')!.trigger('click')
    await nextTick()
    expect(wrapper.find('[role="menu"]').attributes('aria-label')).toBe('Mover a otro espacio')
    await menuItem(wrapper, 'Patio')!.trigger('click')
    await flushPromises()
    const calls = vi.mocked(apiRequest).mock.calls
    const post = calls.find(([path, init]) => path.endsWith('/spaces/espacio-2/objects') && init?.method === 'POST')
    expect(JSON.parse(String(post?.[1]?.body))).toMatchObject({ name: 'Mesa 1', version: 3 })
    const put = calls.find(([path, init]) => path.endsWith('/assignments/g1') && init?.method === 'PUT')
    expect(JSON.parse(String(put?.[1]?.body))).toMatchObject({ tableId: 'mesa-9', seat: 2, version: 4 })
    const del = calls.find(([path, init]) => path.endsWith('/objects/mesa-1') && init?.method === 'DELETE')
    expect(del).toBeDefined()
    expect(wrapper.text()).toContain('Patio')
    wrapper.unmount()
  })

  it('corta y pega reubicando la mesa con sus invitados', async () => {
    vi.mocked(apiRequest).mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/events/evento-1/seating') {
        const data = workspace()
        data.assignments = [{ guestId: 'g1', tableId: 'mesa-1', seat: 2 }]
        data.guests = [{ id: 'g1', name: 'Ada', companions: 0, rsvp: 'confirmed' }]
        return Promise.resolve(data)
      }
      if (init?.method === 'POST') return Promise.resolve({ id: 'mesa-9', version: 4 })
      if (init?.method === 'PUT') return Promise.resolve({ version: 5 })
      if (init?.method === 'DELETE') return Promise.resolve({})
      return Promise.reject(new Error('inesperado'))
    })
    const wrapper = mountEditor()
    await flushPromises()
    rightClickObject(wrapper)
    await nextTick()
    await menuItem(wrapper, 'Cortar')!.trigger('click')
    await flushPromises()
    const del = vi
      .mocked(apiRequest)
      .mock.calls.find(([path, init]) => path.endsWith('/objects/mesa-1') && init?.method === 'DELETE')
    expect(del).toBeDefined()
    rightClickCanvas(wrapper, { x: 2, y: 3 })
    await nextTick()
    await menuItem(wrapper, 'Pegar Mesa 1')!.trigger('click')
    await flushPromises()
    const put = vi
      .mocked(apiRequest)
      .mock.calls.find(([path, init]) => path.endsWith('/assignments/g1') && init?.method === 'PUT')
    expect(JSON.parse(String(put?.[1]?.body))).toMatchObject({ tableId: 'mesa-9', seat: 2 })
    wrapper.unmount()
  })
})
