import { defineComponent, nextTick } from 'vue'
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SeatingEditor from './SeatingEditor.vue'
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
  emits: ['change', 'pick', 'moving', 'gestureStart', 'gestureEnd', 'clear'],
  template: `<div data-testid="objects">{{ JSON.stringify(objects.map((o) => [o.id, o.x, o.y])) }}</div>`,
})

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
