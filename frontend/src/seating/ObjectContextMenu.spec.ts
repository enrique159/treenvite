import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ObjectContextMenu from './ObjectContextMenu.vue'

const items = [
  { id: 'copy', label: 'Copiar' },
  { id: 'delete', label: 'Eliminar', danger: true, disabled: true },
  { id: 'props', label: 'Propiedades', hint: 'Mesa 1' },
]

function mountMenu() {
  return mount(ObjectContextMenu, {
    props: { items, position: { x: 100, y: 120 }, label: 'Opciones' },
    attachTo: document.body,
  })
}

describe('ObjectContextMenu', () => {
  it('muestra las opciones con rol de menú y emite la selección', async () => {
    const wrapper = mountMenu()
    expect(wrapper.attributes('role')).toBe('menu')
    expect(wrapper.attributes('aria-label')).toBe('Opciones')
    const buttons = wrapper.findAll('[role="menuitem"]')
    expect(buttons.map((b) => b.text())).toEqual(['Copiar', 'Eliminar', 'PropiedadesMesa 1'])
    await buttons[0]!.trigger('click')
    expect(wrapper.emitted('select')).toEqual([['copy']])
    wrapper.unmount()
  })

  it('marca deshabilitadas las opciones no disponibles', () => {
    const wrapper = mountMenu()
    const buttons = wrapper.findAll('[role="menuitem"]')
    expect(buttons[1]!.attributes('disabled')).toBeDefined()
    expect(buttons[1]!.classes()).toContain('text-error')
    expect(buttons[0]!.attributes('disabled')).toBeUndefined()
    wrapper.unmount()
  })

  it('cierra con Escape y al pulsar fuera', async () => {
    const wrapper = mountMenu()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(wrapper.emitted('close')).toHaveLength(1)
    document.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    expect(wrapper.emitted('close')).toHaveLength(2)
    wrapper.unmount()
  })
})
