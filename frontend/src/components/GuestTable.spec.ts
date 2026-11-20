import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import GuestTable from './GuestTable.vue'
import type { Guest } from '../types'

const guest: Guest = {
  id: 'guest-1',
  eventId: 'event-1',
  parentId: null,
  name: 'Ana Torres',
  email: 'ana@example.com',
  phone: null,
  groupName: 'Familia',
  relationLabel: 'Anfitriona',
  invitedBySide: 'bride',
  rsvp: 'confirmed',
  companions: 1,
  dietary: null,
  notes: null,
  version: 1,
}

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }) as MediaQueryList)
})

describe('GuestTable', () => {
  it('renders and selects a guest', async () => {
    const wrapper = mount(GuestTable, { props: { guests: [guest] } })
    expect(wrapper.text()).toContain('Ana Torres')
    expect(wrapper.text()).toContain('Novia')
    await wrapper.find('tbody tr').trigger('click')
    expect(wrapper.emitted('edit')?.[0]?.[0]).toEqual(guest)
  })

  it('adds a guest with Enter from the fixed quick row and keeps focus', async () => {
    const onQuickAdd = vi.fn().mockResolvedValue({ ...guest, id: 'guest-2', name: 'Luis Gómez' })
    const wrapper = mount(GuestTable, { props: { guests: [guest], onQuickAdd }, attachTo: document.body })
    const nameInput = wrapper.find('tfoot input[aria-label="Nombre del nuevo invitado"]')
    await nameInput.setValue('Luis Gómez')
    await nameInput.trigger('keydown.enter')
    await wrapper.vm.$nextTick()
    await wrapper.vm.$nextTick()
    expect(onQuickAdd).toHaveBeenCalledTimes(1)
    expect(onQuickAdd).toHaveBeenCalledWith({
      name: 'Luis Gómez',
      groupName: 'Sin grupo',
      relationLabel: 'Invitado',
      invitedBySide: null,
      rsvp: 'pending',
      companions: 0,
    })
    expect((nameInput.element as HTMLInputElement).value).toBe('')
    expect(document.activeElement).toBe(nameInput.element)
  })

  it('rejects a too-short quick name without calling onQuickAdd', async () => {
    const onQuickAdd = vi.fn()
    const wrapper = mount(GuestTable, { props: { guests: [guest], onQuickAdd } })
    const nameInput = wrapper.find('tfoot input[aria-label="Nombre del nuevo invitado"]')
    await nameInput.setValue('A')
    await nameInput.trigger('keydown.enter')
    await wrapper.vm.$nextTick()
    expect(onQuickAdd).not.toHaveBeenCalled()
    expect(wrapper.find('tfoot [role="alert"]').text()).toContain('al menos 2 caracteres')
  })

  it('keeps the typed name and shows the error when quick add fails', async () => {
    const onQuickAdd = vi.fn().mockRejectedValue(new Error('Falla de red'))
    const wrapper = mount(GuestTable, { props: { guests: [guest], onQuickAdd } })
    const nameInput = wrapper.find('tfoot input[aria-label="Nombre del nuevo invitado"]')
    await nameInput.setValue('Luis Gómez')
    await nameInput.trigger('keydown.enter')
    await wrapper.vm.$nextTick()
    await wrapper.vm.$nextTick()
    expect((nameInput.element as HTMLInputElement).value).toBe('Luis Gómez')
    expect(wrapper.find('tfoot [role="alert"]').text()).toContain('No pudimos agregar')
  })
})
