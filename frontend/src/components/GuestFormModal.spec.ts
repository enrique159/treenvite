import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import type { Guest } from '../types'
import GuestFormModal from './GuestFormModal.vue'

function mountModal() {
  return mount(GuestFormModal, {
    props: {
      open: true,
      guest: null,
      guests: [],
      relationOptions: ['Familiar', 'Pareja'],
      organizers: [{ id: 'organizer-1', name: 'Andrea' }, { id: 'organizer-2', name: 'María' }],
    },
  })
}

describe('GuestFormModal', () => {
  it('creates a custom avatar with the selected color and icon', async () => {
    const wrapper = mountModal()
    await wrapper.get('input[autocomplete="name"]').setValue('Ana Pérez')
    await wrapper.get('[role="tab"]:nth-child(2)').trigger('click')
    await wrapper.get('input[type="color"]').setValue('#142845')
    await wrapper.get('input[name="guest-avatar-mode"][value="icon"]').setValue()
    await wrapper.get('button[aria-label="Estrella"]').trigger('click')

    expect(wrapper.get('button[aria-label="Estrella"]').attributes('aria-pressed')).toBe('true')
    expect(wrapper.find('.avatar svg').exists()).toBe(true)

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.emitted('save')?.[0]?.[0]).toMatchObject({
      avatar: { color: '#142845', mode: 'icon', icon: 'star' },
    })
  })

  it('shows field-level validation messages instead of submitting invalid data', async () => {
    const wrapper = mountModal()
    await flushPromises()

    const tabs = wrapper.findAll('[role="tab"]')
    await tabs[0]!.trigger('keydown', { key: 'End' })
    expect(tabs[2]!.attributes('aria-selected')).toBe('true')

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(tabs[0]!.attributes('aria-selected')).toBe('true')
    expect(wrapper.text()).toContain('El nombre es obligatorio.')
    expect(wrapper.emitted('save')).toBeUndefined()
  })

  it('retains companion names across tab changes and submits only the visible slots', async () => {
    const wrapper = mountModal()
    const [information, customization, extras] = wrapper.findAll('[role="tab"]')
    await wrapper.get('input[autocomplete="name"]').setValue('Ana Pérez')
    await extras!.trigger('click')
    const count = wrapper.get('#guest-companions')
    await count.setValue('3')
    const names = () => wrapper.findAll<HTMLInputElement>('fieldset input[maxlength="160"]')
    expect(names()).toHaveLength(3)
    await names()[1]!.setValue('  María López  ')
    await names()[2]!.setValue('Jorge Díaz')
    await wrapper.findAll('fieldset select')[1]!.setValue('declined')
    await wrapper.get('textarea').setValue('Llegan juntos')
    await customization!.trigger('click')
    await extras!.trigger('click')
    expect(names()[1]!.element.value).toBe('  María López  ')

    await count.setValue('2')
    expect(names()).toHaveLength(2)
    await information!.trigger('click')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.emitted('save')?.[0]?.[0]).toMatchObject({
      companions: 2,
      companionNames: ['', 'María López'],
      companionRsvps: ['pending', 'declined'],
      notes: 'Llegan juntos',
    })
  })

  it('stores the organizer ID, keeps email optional and masks phone input to digits', async () => {
    const wrapper = mountModal()
    await wrapper.get('input[autocomplete="name"]').setValue('Ana Pérez')
    await wrapper.get('#guest-group').setValue('Familia de Andrea')
    await wrapper.get('#guest-relation').setValue('Amistad de la universidad')
    const organizer = wrapper.get('select')
    expect(organizer.findAll('option').map((option) => option.text())).toEqual(['Sin especificar', 'Andrea', 'María'])
    await organizer.setValue('organizer-2')
    const phone = wrapper.get('input[inputmode="numeric"]')
    await phone.setValue('669-12a34 567')

    expect((phone.element as HTMLInputElement).value).toBe('6691234567')

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.emitted('save')?.[0]?.[0]).toEqual(
      expect.objectContaining({
        email: null,
        phone: '6691234567',
        name: 'Ana Pérez',
        groupName: 'Familia de Andrea',
        relationLabel: 'Amistad de la universidad',
        invitedByOrganizerId: 'organizer-2',
      }),
    )
  })

  it('loads persisted relation suggestions and rejects punctuation', async () => {
    const wrapper = mountModal()
    await wrapper.get('#guest-relation').trigger('focus')
    expect(wrapper.get('[role="listbox"]').text()).toContain('Familiar')

    await wrapper.get('input[autocomplete="name"]').setValue('Ana Pérez')
    await wrapper.get('#guest-relation').setValue('Amigo/a')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('Usa únicamente letras y espacios.')
    expect(wrapper.emitted('save')).toBeUndefined()
  })

  it('preserves an unchanged legacy relation while editing other fields', async () => {
    const legacyGuest: Guest = {
      id: 'guest-1',
      eventId: 'event-1',
      parentId: null,
      name: 'Ana Pérez',
      email: null,
      phone: null,
      groupName: 'Familia',
      relationLabel: 'Invitado/a',
      invitedBySide: null,
      invitationSent: false,
      rsvp: 'pending',
      companions: 2,
      dietary: null,
      notes: null,
      version: 1,
    }
    const wrapper = mount(GuestFormModal, {
      props: { open: true, guest: legacyGuest, guests: [legacyGuest] },
    })

    await wrapper.get('[role="tab"]:last-child').trigger('click')
    const names = wrapper.findAll<HTMLInputElement>('fieldset input[maxlength="160"]')
    expect(names.map(({ element }) => element.value)).toEqual(['', ''])

    await wrapper.get('input[autocomplete="name"]').setValue('Ana Pérez López')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.emitted('save')?.[0]?.[0]).toEqual(expect.not.objectContaining({ relationLabel: expect.anything() }))
  })
})
