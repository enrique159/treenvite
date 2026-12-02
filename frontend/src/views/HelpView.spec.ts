import { createPinia, setActivePinia } from 'pinia'
import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import HelpView from './HelpView.vue'

const RouterLinkStub = {
  props: ['to'],
  template: '<a><slot /></a>',
}

function mountHelp() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', name: 'home', component: { template: '<div />' } }],
  })
  return mount(HelpView, {
    global: {
      plugins: [router],
      stubs: { RouterLink: RouterLinkStub },
    },
  })
}

beforeEach(() => {
  setActivePinia(createPinia())
})

describe('HelpView', () => {
  it('explains how to perform each task', () => {
    const wrapper = mountHelp()
    const text = wrapper.text()
    for (const heading of [
      'Crea tu primer evento',
      'Gestiona tus invitados',
      'Organiza las mesas',
      'Comparte y colabora',
      'Exporta tu lista',
      'Conecta la API',
      'Tu cuenta y soporte',
    ]) {
      expect(text).toContain(heading)
    }
  })

  it('links to the relevant places in the app', () => {
    const wrapper = mountHelp()
    const links = wrapper.findAllComponents(RouterLinkStub).map((link) => String(link.props('to')))
    for (const target of ['/events/new', '/events', '/join', '/documentacion/api', '/terminos', '/privacidad']) {
      expect(links).toContain(target)
    }
  })
})
