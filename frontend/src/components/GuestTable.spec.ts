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
  invitedByOrganizerId: 'organizer-1',
  invitationSent: false,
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
    const wrapper = mount(GuestTable, {
      props: { guests: [guest], organizers: [{ id: 'organizer-1', name: 'Andrea' }] },
    })
    expect(wrapper.text()).toContain('Ana Torres')
    expect(wrapper.text()).toContain('Andrea')
    expect(wrapper.text()).not.toContain('Novia')
    await wrapper.find('tbody tr').trigger('click')
    expect(wrapper.emitted('edit')?.[0]?.[0]).toEqual(guest)
  })

  it('adds a guest with Enter from the fixed quick row and keeps focus', async () => {
    const onQuickAdd = vi.fn().mockResolvedValue({ ...guest, id: 'guest-2', name: 'Luis Gómez' })
    const wrapper = mount(GuestTable, {
      props: { guests: [guest], onQuickAdd, organizers: [{ id: 'organizer-1', name: 'Andrea' }] },
      attachTo: document.body,
    })
    await wrapper.get('tfoot select[aria-label="Por parte de"]').setValue('organizer-1')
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
      invitedByOrganizerId: 'organizer-1',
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

  it('emits sort changes from the sortable headers', async () => {
    const wrapper = mount(GuestTable, { props: { guests: [guest] } })
    expect(wrapper.find('th[aria-sort="ascending"]').text()).toContain('Invitado')
    await wrapper.find('button[aria-label="Ordenar por Grupo"]').trigger('click')
    expect(wrapper.emitted('sortChange')?.[0]?.[0]).toBe('groupName')
  })

  it('shows descending state when sorting by the active column', () => {
    const wrapper = mount(GuestTable, { props: { guests: [guest], sort: 'rsvp', direction: 'DESC' } })
    expect(wrapper.find('th[aria-sort="descending"]').text()).toContain('Confirmación')
  })

  it('requests an invitation status change without opening the guest', async () => {
    const wrapper = mount(GuestTable, { props: { guests: [guest] } })
    const checkbox = wrapper.find('tbody input[aria-label="Invitación enviada a Ana Torres"]')
    expect((checkbox.element as HTMLInputElement).checked).toBe(false)
    await checkbox.trigger('click')
    expect(wrapper.emitted('invitationChange')?.[0]).toEqual([guest, true])
    expect(wrapper.emitted('edit')).toBeUndefined()
    await wrapper.setProps({ guests: [{ ...guest, invitationSent: true }] })
    expect((checkbox.element as HTMLInputElement).checked).toBe(true)
  })

  it('places the invitation icon and checkbox before the actions column', () => {
    const wrapper = mount(GuestTable, { props: { guests: [guest], onQuickAdd: vi.fn() } })
    const headers = wrapper.findAll('thead th')
    const header = headers[headers.length - 2]!
    expect(header.find('button').attributes('data-tip')).toBe('Invitación enviada')
    expect(header.find('button[aria-label="Ordenar por invitación enviada"] svg').exists()).toBe(true)
    const cells = wrapper.findAll('tbody tr:first-child td')
    expect(cells[cells.length - 2]!.find('input[type="checkbox"]').exists()).toBe(true)
    const footerCells = wrapper.findAll('tfoot td')
    expect(footerCells).toHaveLength(headers.length)
  })

  it('hides a column and its quick row cell when requested', async () => {
    const onQuickAdd = vi.fn()
    const wrapper = mount(GuestTable, { props: { guests: [guest], onQuickAdd } })
    expect(wrapper.find('thead').text()).toContain('Grupo')
    await wrapper.setProps({ hiddenColumns: ['groupName'] })
    expect(wrapper.find('thead').text()).not.toContain('Grupo')
    expect(wrapper.find('tbody').text()).not.toContain('Familia')
    expect(wrapper.find('tfoot input[aria-label="Grupo del nuevo invitado"]').exists()).toBe(false)
  })

  it('expands companions and lists registered names', async () => {
    const withNames: Guest = {
      ...guest,
      companions: 2,
      companionNames: ['María López', ''],
      companionRsvps: ['confirmed', 'declined'],
    }
    const wrapper = mount(GuestTable, { props: { guests: [withNames] } })
    await wrapper.find('button[aria-label="Mostrar acompañantes de Ana Torres"]').trigger('click')
    expect(wrapper.find('#companions-guest-1').text()).toContain('María López')
    expect(wrapper.find('#companions-guest-1').text()).toContain('Acompañante 2 (sin nombre)')
    expect(wrapper.find('#companions-guest-1').text()).toContain('Confirmado')
    expect(wrapper.find('#companions-guest-1').text()).toContain('No asiste')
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
