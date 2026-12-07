import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import GuestLinksSection from './GuestLinksSection.vue'
import { apiRequest } from '../services/api'

vi.mock('../services/api', () => ({
  apiRequest: vi.fn(),
  ApiError: class ApiError extends Error {},
}))

const links = [
  { guestId: 'guest-1', name: 'Ana Pérez', rsvp: 'confirmed', link: 'https://fiesta.example/i/guest-1' },
  { guestId: 'guest-2', name: 'Jorge Díaz', rsvp: 'pending', link: 'https://fiesta.example/i/guest-2' },
]

beforeEach(() => {
  setActivePinia(createPinia())
  window.localStorage.clear()
  vi.mocked(apiRequest).mockReset()
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
  })
})

function mountSection() {
  return mount(GuestLinksSection, { props: { eventId: 'event-1', eventName: 'Mi boda' } })
}

describe('GuestLinksSection', () => {
  it('asks for an url and generates one link per guest', async () => {
    vi.mocked(apiRequest).mockResolvedValue(links)
    const wrapper = mountSection()

    await wrapper.get('section button.btn-primary').trigger('click')
    await wrapper.get('#guest-links-base-url').setValue('https://fiesta.example/i')
    await wrapper.get('.modal-box form').trigger('submit')
    await flushPromises()

    expect(apiRequest).toHaveBeenCalledWith(
      '/events/event-1/guests/links?baseUrl=https%3A%2F%2Ffiesta.example%2Fi',
    )
    expect(wrapper.text()).toContain('2 enlaces')
    expect(wrapper.text()).toContain('Ana Pérez')
    expect(wrapper.text()).toContain('Confirmado')
    const anchors = wrapper.findAll('tbody a[href^="https://"]')
    expect(anchors[0]?.attributes('href')).toBe('https://fiesta.example/i/guest-1')
    expect(anchors[0]?.attributes('target')).toBe('_blank')

    await wrapper.get('button[aria-label="Copiar enlace de Ana Pérez"]').trigger('click')
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('https://fiesta.example/i/guest-1')
  })

  it('remembers the base url in this browser for the next time', async () => {
    vi.mocked(apiRequest).mockResolvedValue(links)
    const wrapper = mountSection()

    await wrapper.get('section button.btn-primary').trigger('click')
    await wrapper.get('#guest-links-base-url').setValue('https://fiesta.example/i')
    await wrapper.get('.modal-box form').trigger('submit')
    await flushPromises()

    expect(window.localStorage.getItem('treenvite:guest-links:base-url:event-1')).toBe(
      'https://fiesta.example/i',
    )

    const reopened = mountSection()
    await reopened.get('section button.btn-primary').trigger('click')
    expect((reopened.get('#guest-links-base-url').element as HTMLInputElement).value).toBe(
      'https://fiesta.example/i',
    )
  })

  it('rejects a base url without http(s) before calling the api', async () => {
    const wrapper = mountSection()

    await wrapper.get('section button.btn-primary').trigger('click')
    await wrapper.get('#guest-links-base-url').setValue('nota-una-url')
    await wrapper.get('.modal-box form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('empiece por http:// o https://')
    expect(apiRequest).not.toHaveBeenCalled()
  })
})
