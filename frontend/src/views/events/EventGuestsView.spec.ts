import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import GuestFormModal from '../../components/GuestFormModal.vue'
import { ApiError, apiRequest } from '../../services/api'
import type { Guest } from '../../types'
import EventGuestsView from './EventGuestsView.vue'

vi.mock('../../composables/useEventContext', () => ({
  useEventContext: () => ({ event: { value: { role: 'owner' } }, eventId: { value: 'event-1' } }),
}))

vi.mock('../../services/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/api')>()),
  apiRequest: vi.fn(),
}))

const guest: Guest = {
  id: 'guest-1',
  eventId: 'event-1',
  parentId: null,
  name: 'Ana Torres',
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
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: Error) => void
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve
    reject = onReject
  })
  return { promise, resolve, reject }
}

describe('Edición de invitados en la tabla', () => {
  it.each(['accepted', 'conflict'] as const)('mantiene las filas y el scroll al guardar (%s)', async (outcome) => {
    const request = vi.mocked(apiRequest)
    const initialPage = { items: [guest], total: 1, page: 1, limit: 200 }
    const patch = deferred<Guest>()
    const refresh = deferred<typeof initialPage>()
    request
      .mockResolvedValueOnce(initialPage)
      .mockResolvedValueOnce([])
      .mockReturnValueOnce(patch.promise)
      .mockReturnValueOnce(refresh.promise)
    const wrapper = mount(EventGuestsView, {
      global: { plugins: [createPinia()], stubs: { EventHeader: true, GuestFormModal: true } },
    })
    await flushPromises()
    const table = wrapper.get('table').element
    const scroll = table.parentElement!
    scroll.scrollTop = 320
    const row = wrapper.get('tbody tr')
    await row.trigger('click')
    wrapper.getComponent(GuestFormModal).vm.$emit('save', { name: 'ANA  TORRES', version: 1 })
    await nextTick()

    function expectStableTable(name: string) {
      expect(wrapper.find('.loading').exists()).toBe(false)
      expect(wrapper.get('table').element).toBe(table)
      expect(wrapper.get('tbody tr').element).toBe(row.element)
      expect(row.text()).toContain(name)
      expect(scroll.scrollTop).toBe(320)
    }

    expectStableTable('ANA  TORRES')
    expect(wrapper.getComponent(GuestFormModal).props('open')).toBe(false)
    if (outcome === 'accepted') {
      patch.resolve({ ...guest, name: 'ANA TORRES', version: 2 })
      await flushPromises()
      expect(request).toHaveBeenCalledTimes(3)
      expectStableTable('ANA TORRES')
    } else {
      patch.reject(new ApiError(409, { statusCode: 409, code: 'VERSION_CONFLICT', message: 'El invitado cambió' }))
      await flushPromises()
      expectStableTable('Ana Torres')
      expect(request).toHaveBeenCalledTimes(4)
      refresh.resolve({ ...initialPage, items: [{ ...guest, name: 'Ana García', version: 2 }] })
      await flushPromises()
      expectStableTable('Ana García')
    }
    request.mockReset()
    wrapper.unmount()
  })
})
