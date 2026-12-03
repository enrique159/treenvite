import { defineComponent, h } from 'vue'
import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useSeatingSocket, type RemoteMove } from './useSeatingSocket'

vi.mock('../services/api', () => ({
  apiOrigin: () => 'http://api.test',
  getCsrfToken: () => 'csrf-test',
}))

interface FakeSocket {
  on: (event: string, cb: (...args: never[]) => void) => FakeSocket
  emit: (...args: unknown[]) => void
  connected: boolean
  removeAllListeners: () => void
  disconnect: () => void
  handlers: Map<string, (...args: never[]) => void>
}

function makeFake(): FakeSocket {
  const fake: FakeSocket = {
    on: (event, cb) => {
      fake.handlers.set(event, cb)
      return fake
    },
    emit: vi.fn(),
    connected: true,
    removeAllListeners: vi.fn(),
    disconnect: vi.fn(),
    handlers: new Map(),
  }
  return fake
}

let fakes: FakeSocket[]
vi.mock('socket.io-client', () => ({
  io: (...args: unknown[]) => {
    void args
    const fake = makeFake()
    fakes.push(fake)
    return fake
  },
}))

const move = (overrides: Partial<RemoteMove> = {}): RemoteMove => ({
  eventId: 'evento-1',
  spaceId: 'espacio-1',
  id: 'mesa-1',
  x: 3,
  y: 4,
  rotation: 0,
  width: 1.8,
  height: 1.8,
  ...overrides,
})

function mountSocket(
  events: { version?: () => void; move?: () => void; presence?: () => void } = {},
) {
  const seen = { version: vi.fn(), move: vi.fn(), presence: vi.fn(), ...events }
  let api: ReturnType<typeof useSeatingSocket> | undefined
  const wrapper = mount(
    defineComponent({
      setup() {
        api = useSeatingSocket('evento-1', seen)
        return () => h('div')
      },
    }),
  )
  return { api: api!, seen, wrapper, fake: fakes.at(-1)! }
}

beforeEach(() => {
  fakes = []
})

describe('useSeatingSocket', () => {
  it('se une al evento al conectar', async () => {
    const { fake } = mountSocket()
    const join = vi.fn()
    fake.emit = join
    fake.handlers.get('connect')!()
    expect(join).toHaveBeenCalledWith('seating:join', { eventId: 'evento-1' }, expect.any(Function))
  })

  it('solo avisa de versiones del evento actual', () => {
    const { seen, fake } = mountSocket()
    fake.handlers.get('seating:version')!({ eventId: 'evento-1', version: 7 } as never)
    fake.handlers.get('seating:version')!({ eventId: 'otro', version: 8 } as never)
    fake.handlers.get('seating:version')!({ eventId: 'evento-1', version: 'x' } as never)
    expect(seen.version).toHaveBeenCalledTimes(1)
    expect(seen.version).toHaveBeenCalledWith(7)
  })

  it('descarta movimientos con forma invalida', () => {
    const { seen, fake } = mountSocket()
    fake.handlers.get('object:moving')!(move() as never)
    fake.handlers.get('object:moving')!({ ...move(), x: Number.NaN } as never)
    fake.handlers.get('object:moving')!(move({ eventId: 'otro' }) as never)
    expect(seen.move).toHaveBeenCalledTimes(1)
  })

  it('limita los envios de movimiento a uno cada 100 ms', () => {
    const { api, fake } = mountSocket()
    const payload = { spaceId: 'espacio-1', id: 'mesa-1', x: 3, y: 4, rotation: 0, width: 1.8, height: 1.8 }
    api.emitMoving(payload)
    api.emitMoving({ ...payload, x: 3.1 })
    const emit = fake.emit as ReturnType<typeof vi.fn>
    expect(emit).toHaveBeenCalledTimes(1)
    expect(emit).toHaveBeenCalledWith('object:moving', expect.objectContaining({ eventId: 'evento-1' }))
  })

  it('avisa presencia con usuarios y se despide al desmontar', () => {
    const { seen, fake, wrapper } = mountSocket()
    fake.handlers.get('seating:presence')!({
      eventId: 'evento-1',
      editors: 2,
      users: [{ id: 'usuaria-1', name: 'Ada', avatarUrl: null }],
    } as never)
    expect(seen.presence).toHaveBeenCalledWith({
      editors: 2,
      users: [{ id: 'usuaria-1', name: 'Ada', avatarUrl: null }],
    })
    fake.handlers.get('seating:presence')!({ eventId: 'otro', editors: 5 } as never)
    expect(seen.presence).toHaveBeenCalledTimes(1)
    // Simula el ack de union y desmonta: debe despedirse de la sala.
    const emit = fake.emit as ReturnType<typeof vi.fn>
    fake.handlers.get('connect')!()
    emit.mock.calls.at(-1)?.[2]?.({ ok: true })
    wrapper.unmount()
    expect(emit).toHaveBeenCalledWith('seating:leave', { eventId: 'evento-1' })
    expect(fake.disconnect).toHaveBeenCalled()
  })
})
