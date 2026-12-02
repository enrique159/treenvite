import { createPinia, setActivePinia } from 'pinia'
import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import AppSidebar from './AppSidebar.vue'

function createTestRouter() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: { template: '<div />' } },
      { path: '/events', name: 'events', component: { template: '<div />' } },
      { path: '/join', name: 'join', component: { template: '<div />' } },
      { path: '/account', name: 'account', component: { template: '<div />' } },
      { path: '/documentacion/api', name: 'api-docs', component: { template: '<div />' } },
      { path: '/ayuda', name: 'help', component: { template: '<div />' } },
      { path: '/terminos', name: 'terms', component: { template: '<div />' } },
      { path: '/privacidad', name: 'privacy', component: { template: '<div />' } },
    ],
  })
  router.push('/events')
  return router
}

beforeEach(() => {
  setActivePinia(createPinia())
})

describe('AppSidebar help menu', () => {
  it('offers help options in desktop and mobile navigation', async () => {
    const router = createTestRouter()
    await router.isReady()
    const wrapper = mount(AppSidebar, { global: { plugins: [router] } })

    expect(wrapper.findAll('summary[aria-label="Ayuda"]')).toHaveLength(2)

    const hrefs = wrapper.findAll('a').map((link) => link.attributes('href'))
    expect(hrefs).toContain('/ayuda')
    expect(hrefs).toContain('/documentacion/api')
    expect(hrefs).toContain('/terminos')
    expect(hrefs).toContain('/privacidad')
    expect(hrefs.some((href) => href?.startsWith('mailto:'))).toBe(true)

    expect(wrapper.text()).toContain('Guía rápida')
    expect(wrapper.text()).toContain('Contactar soporte')
  })
})
