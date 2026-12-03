import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import SpaceForm from './SpaceForm.vue'
import type { Space } from './model'

const space: Space = {
  id: 'espacio-1',
  name: 'Salón',
  width: 20,
  height: 14,
  showSeats: true,
  background: { x: 0, y: 0, scale: 1, opacity: 50, locked: true },
  imageKey: null,
}

describe('SpaceForm', () => {
  it('guarda el estado de las sillas al editar el espacio', async () => {
    const wrapper = mount(SpaceForm, { props: { space, busy: false } })
    const checkbox = wrapper.find('input[type="checkbox"]')
    expect((checkbox.element as HTMLInputElement).checked).toBe(true)
    await checkbox.setValue(false)
    await wrapper.find('form').trigger('submit.prevent')
    expect(wrapper.emitted('save')?.[0]?.[0]).toMatchObject({ showSeats: false, name: 'Salón' })
    wrapper.unmount()
  })

  it('muestra sillas por defecto al crear un espacio', async () => {
    const wrapper = mount(SpaceForm, { props: { busy: false } })
    await wrapper.find('form').trigger('submit.prevent')
    expect(wrapper.emitted('save')?.[0]?.[0]).toMatchObject({ showSeats: true })
    wrapper.unmount()
  })
})
