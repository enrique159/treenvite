import { defineStore } from 'pinia'
import { toast } from 'vue3-toastify'

export const useToastsStore = defineStore('toasts', () => {
  const error = (message: string) => toast.error(message, { autoClose: 6500, role: 'alert' })
  const success = (message: string) => toast.success(message, { role: 'status' })
  const warning = (message: string) => toast.warning(message, { role: 'status' })
  const info = (message: string) => toast.info(message, { role: 'status' })

  return { error, success, warning, info }
})
