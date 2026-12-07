<script setup lang="ts">
import { Check, Copy, Download, ExternalLink, Link2, X } from '@lucide/vue'
import { jsPDF } from 'jspdf'
import { nextTick, ref } from 'vue'
import { ApiError, apiRequest } from '../services/api'
import { useToastsStore } from '../stores/toasts'
import type { GuestLink } from '../types'

const props = defineProps<{
  eventId: string
  eventName: string
}>()

const toasts = useToastsStore()
const storageKey = (eventId: string): string => `treenvite:guest-links:base-url:${eventId}`

function loadSavedBaseUrl(eventId: string): string {
  try {
    return window.localStorage.getItem(storageKey(eventId)) ?? ''
  } catch {
    return ''
  }
}

function saveBaseUrl(eventId: string, value: string): void {
  try {
    window.localStorage.setItem(storageKey(eventId), value)
  } catch {
    // El modo privado puede bloquear el almacenamiento: no es crítico.
  }
}

const modalOpen = ref(false)
const baseUrl = ref('')
const baseUrlError = ref('')
const baseUrlInput = ref<HTMLInputElement | null>(null)
const generating = ref(false)
const links = ref<GuestLink[]>([])
const usedBaseUrl = ref('')
const copiedId = ref<string | null>(null)

const statusLabels: Record<GuestLink['rsvp'], string> = {
  confirmed: 'Confirmado',
  pending: 'Pendiente',
  declined: 'No asiste',
}

function isValidBaseUrl(value: string): boolean {
  const trimmed = value.trim()
  return trimmed.length >= 10 && /^https?:\/\/.+/u.test(trimmed)
}

function openModal(): void {
  baseUrlError.value = ''
  copiedId.value = null
  if (!baseUrl.value) baseUrl.value = loadSavedBaseUrl(props.eventId)
  modalOpen.value = true
  void nextTick(() => baseUrlInput.value?.focus())
}

function closeModal(): void {
  if (generating.value) return
  modalOpen.value = false
}

async function generate(): Promise<void> {
  const trimmed = baseUrl.value.trim()
  if (!isValidBaseUrl(trimmed)) {
    baseUrlError.value = 'Escribe una URL válida que empiece por http:// o https://'
    baseUrlInput.value?.focus()
    return
  }
  baseUrlError.value = ''
  generating.value = true
  try {
    links.value = await apiRequest<GuestLink[]>(
      `/events/${props.eventId}/guests/links?baseUrl=${encodeURIComponent(trimmed)}`,
    )
    usedBaseUrl.value = trimmed
    saveBaseUrl(props.eventId, trimmed)
    modalOpen.value = false
    if (!links.value.length) toasts.warning('Este evento aún no tiene invitados.')
    else toasts.success(`Enlaces generados para ${links.value.length} invitados.`)
  } catch (cause) {
    toasts.error(cause instanceof ApiError ? cause.message : 'No pudimos generar los enlaces.')
  } finally {
    generating.value = false
  }
}

async function copyLink(item: GuestLink): Promise<void> {
  try {
    await navigator.clipboard.writeText(item.link)
    copiedId.value = item.guestId
    window.setTimeout(() => {
      if (copiedId.value === item.guestId) copiedId.value = null
    }, 2000)
  } catch {
    toasts.error('No pudimos copiar el enlace.')
  }
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

function safeFilename(suffix: string): string {
  const clean = props.eventName.replace(/[^\p{L}\p{N} ._-]/gu, '').trim() || 'evento'
  return `${clean}-${suffix}`
}

function downloadCsvFile(): void {
  const escape = (value: string): string => `"${value.replace(/"/g, '""')}"`
  const rows = links.value.map((item) =>
    [item.name, statusLabels[item.rsvp], item.link].map(escape).join(','),
  )
  const csv = `﻿${['Nombre', 'Confirmación', 'Enlace'].map(escape).join(',')}\n${rows.join('\n')}`
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), safeFilename('enlaces.csv'))
  toasts.success('Archivo CSV generado.')
}

function downloadPdfFile(): void {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true })
  const pageWidth = 210
  const margin = 14
  const maxWidth = pageWidth - margin * 2
  let y = 18
  pdf.setTextColor('#332f2a')
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(17)
  for (const line of pdf.splitTextToSize(`Enlaces · ${props.eventName}`, maxWidth) as string[]) {
    pdf.text(line, margin, y)
    y += 7
  }
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(10)
  for (const line of pdf.splitTextToSize(usedBaseUrl.value, maxWidth) as string[]) {
    pdf.text(line, margin, y)
    y += 5
  }
  y += 4
  for (const item of links.value) {
    if (y > 275) {
      pdf.addPage()
      y = 18
    }
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(11)
    for (const line of pdf.splitTextToSize(
      `${item.name} · ${statusLabels[item.rsvp]}`,
      maxWidth,
    ) as string[]) {
      if (y > 285) {
        pdf.addPage()
        y = 18
      }
      pdf.text(line, margin, y)
      y += 5.5
    }
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(9)
    pdf.setTextColor('#1d4ed8')
    for (const line of pdf.splitTextToSize(item.link, maxWidth) as string[]) {
      if (y > 285) {
        pdf.addPage()
        y = 18
      }
      pdf.textWithLink(line, margin, y, { url: item.link })
      y += 5
    }
    pdf.setTextColor('#332f2a')
    y += 3
  }
  const pages = pdf.getNumberOfPages()
  for (let i = 1; i <= pages; i++) {
    pdf.setPage(i)
    pdf.setFontSize(8)
    pdf.setTextColor('#59564e')
    pdf.text('Treenvite', margin, 292)
    pdf.text(`${i} / ${pages}`, pageWidth - margin, 292, { align: 'right' })
  }
  pdf.save(safeFilename('enlaces.pdf'))
  toasts.success('Archivo PDF generado.')
}
</script>

<template>
  <section class="card border border-base-300 bg-base-100 lg:col-span-2" aria-labelledby="guest-links-title">
    <div class="card-body p-5 sm:p-7">
      <h2 id="guest-links-title" class="card-title font-display text-2xl">
        <Link2 class="size-5 text-primary" />Enlaces por invitado
      </h2>
      <p class="text-sm opacity-55">
        Genera un enlace único para cada invitado a partir de una URL final: el ID de cada persona se
        añade al final.
      </p>
      <div class="mt-4 flex flex-wrap items-center gap-2">
        <button type="button" class="btn btn-primary" @click="openModal">
          <Link2 class="size-4" />Generar enlaces
        </button>
        <p v-if="usedBaseUrl" class="min-w-0 flex-1 truncate text-xs opacity-60" :title="usedBaseUrl">
          URL base: {{ usedBaseUrl }}
        </p>
      </div>

      <div v-if="links.length" class="mt-4 grid gap-3">
        <div class="flex flex-wrap items-center gap-2">
          <p class="text-sm font-semibold">{{ links.length }} enlaces</p>
          <span class="flex-1"></span>
          <button type="button" class="btn btn-outline btn-sm" @click="downloadCsvFile">
            <Download class="size-4" />Descargar CSV
          </button>
          <button type="button" class="btn btn-outline btn-sm" @click="downloadPdfFile">
            <Download class="size-4" />Descargar PDF
          </button>
        </div>
        <div class="overflow-x-auto rounded-xl border border-base-300">
          <table class="table table-sm sm:table-md">
            <thead>
              <tr>
                <th scope="col">Invitado</th>
                <th scope="col">Confirmación</th>
                <th scope="col">Enlace</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in links" :key="item.guestId">
                <td class="font-semibold">{{ item.name }}</td>
                <td>{{ statusLabels[item.rsvp] }}</td>
                <td>
                  <span class="flex min-w-0 items-center gap-1">
                    <a
                      :href="item.link"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="link link-primary min-w-0 flex-1 truncate"
                      :title="item.link"
                      >{{ item.link }}</a
                    >
                    <a
                      :href="item.link"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="btn btn-ghost btn-xs btn-square shrink-0"
                      :aria-label="`Abrir enlace de ${item.name}`"
                      title="Abrir enlace"
                    >
                      <ExternalLink class="size-3.5" />
                    </a>
                    <button
                      type="button"
                      class="btn btn-ghost btn-xs btn-square shrink-0"
                      :aria-label="
                        copiedId === item.guestId ? 'Enlace copiado' : `Copiar enlace de ${item.name}`
                      "
                      :title="copiedId === item.guestId ? 'Enlace copiado' : 'Copiar enlace'"
                      @click="copyLink(item)"
                    >
                      <Check v-if="copiedId === item.guestId" class="size-3.5 text-success" />
                      <Copy v-else class="size-3.5" />
                    </button>
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </section>

  <div
    v-if="modalOpen"
    class="modal modal-open"
    role="dialog"
    aria-modal="true"
    aria-labelledby="guest-links-modal-title"
  >
    <div class="modal-box max-w-lg">
      <button
        type="button"
        class="btn btn-circle btn-ghost absolute right-3 top-3"
        aria-label="Cerrar"
        :disabled="generating"
        @click="closeModal"
      >
        <X class="size-4" />
      </button>
      <p class="text-xs font-bold uppercase tracking-[0.18em] text-primary">Enlaces por invitado</p>
      <h3 id="guest-links-modal-title" class="mt-2 font-display text-2xl">Generar enlaces</h3>
      <form class="mt-4 grid gap-3" novalidate @submit.prevent="generate">
        <label class="grid gap-1.5" for="guest-links-base-url">
          <span class="text-xs font-semibold">URL final de los enlaces</span>
          <input
            id="guest-links-base-url"
            ref="baseUrlInput"
            v-model.trim="baseUrl"
            class="input w-full font-mono text-sm"
            :class="{ 'input-error': baseUrlError }"
            type="url"
            inputmode="url"
            autocomplete="url"
            placeholder="https://mi-evento.com/invitacion"
            :aria-invalid="Boolean(baseUrlError)"
            :aria-describedby="baseUrlError ? 'guest-links-base-url-error' : 'guest-links-base-url-help'"
          />
          <span v-if="baseUrlError" id="guest-links-base-url-error" class="text-xs text-error">{{
            baseUrlError
          }}</span>
          <span v-else id="guest-links-base-url-help" class="text-[11px] opacity-50">
            El ID de cada invitado se añadirá al final de esta URL. Se recuerda en este navegador
            para la próxima vez.
          </span>
        </label>
        <div class="modal-action">
          <button type="button" class="btn btn-ghost" :disabled="generating" @click="closeModal">
            Cancelar
          </button>
          <button type="submit" class="btn btn-primary" :disabled="generating">
            <span v-if="generating" class="loading loading-spinner loading-xs"></span>Generar
          </button>
        </div>
      </form>
    </div>
    <div class="modal-backdrop" @click="closeModal"></div>
  </div>
</template>
