<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import {
  Armchair,
  ArrowLeft,
  Check,
  ChevronDown,
  ClipboardPaste,
  Copy,
  Download,
  Gift,
  Grid2X2,
  Heart,
  Layers,
  Maximize,
  Minus,
  Move,
  Music2,
  Plus,
  Scan,
  Scissors,
  Settings2,
  Trash2,
  Type,
  Wine,
  X,
} from '@lucide/vue'
import { apiRequest, apiBlob, ApiError } from '../services/api'
import type { EventItem } from '../types'
import { useAuthStore } from '../stores/auth'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import InitialsAvatar from '../components/InitialsAvatar.vue'
import PlanCanvas from './PlanCanvas.vue'
import ObjectForm from './ObjectForm.vue'
import SpaceForm from './SpaceForm.vue'
import TableAssignments from './TableAssignments.vue'
import {
  groupsByTable,
  catalog,
  newObject,
  objectInput,
  tableKind,
  type Kind,
  type ObjectInput,
  type PlanObject,
  type SpaceInput,
  type Space,
  type Workspace,
} from './model'
import { useSeatingSocket, type GhostMove, type RemoteMove } from './useSeatingSocket'
import { focusColorFor, type PresenceInfo } from './presence'
import ObjectContextMenu, { type ContextMenuItem } from './ObjectContextMenu.vue'
import {
  buildPasteInput,
  clipboardRows,
  makeClipboardEntry,
  markPasted,
  type ClipboardEntry,
  type ClipboardRow,
} from './clipboard'

const p = defineProps<{ event: EventItem }>()
const auth = useAuthStore()
const root = '/events/' + p.event.id + '/seating'
const groups = computed(() => (data.value ? groupsByTable(data.value) : undefined))
const overflow = computed(() =>
  Object.fromEntries(
    (data.value?.objects ?? [])
      .filter((o) => tableKind(o.kind))
      .map((o) => [o.id, Math.max(0, (groups.value?.get(o.id) ?? []).reduce((n, g) => n + g.places, 0) - o.capacity)]),
  ),
)
const accessRevoked = ref(false)
const editable = computed(() => !accessRevoked.value && (p.event.role === 'owner' || p.event.role === 'editor'))
const data = shallowRef<Workspace>(),
  spaceId = ref(''),
  itemId = ref('')
const space = computed(() => data.value?.spaces.find((s) => s.id === spaceId.value))
const previewBackground = ref<SpaceInput['background']>()
const visibleSpace = computed(() =>
  space.value && panel.value === 'space' && previewBackground.value
    ? { ...space.value, background: previewBackground.value }
    : space.value,
)
const objects = computed(() => data.value?.objects.filter((o) => o.spaceId === spaceId.value) ?? [])
const item = computed(() => objects.value.find((o) => o.id === itemId.value))
type Panel = 'none' | 'spaces' | 'space' | 'new' | 'catalog' | 'elements' | 'selected' | 'assign' | 'object' | 'pdf'
const panel = ref<Panel>('none')
const canvas = ref<InstanceType<typeof PlanCanvas>>()
const inspector = ref<HTMLElement>()
const panelHeading = ref<HTMLElement>()
const spaceButton = ref<HTMLButtonElement>()
let opener: HTMLElement | null = null
const grid = ref(true),
  scope = ref<'all' | 'current'>('current'),
  listing = ref(false)
const status = ref(''),
  error = ref(''),
  busy = ref(false),
  deletion = ref<'item' | 'space'>()
const image = ref(''),
  imageError = ref(''),
  imageAttempt = ref(0)
const cache = new Map<string, string>()
interface Change {
  method: string
  path: string
  body?: object
  file?: File
  summary: string
  select?: 'space' | 'item'
  after?: () => void
}
const pending = shallowRef<Change>()
interface ObjectChange extends Change {
  id: string
  input: ObjectInput
  conflict?: boolean
}
const serverData = shallowRef<Workspace>()
const objectQueue = shallowRef<ObjectChange[]>([])
const objectRunning = ref(false)
const gestureActive = ref(false)
const syncing = computed(() => new Set(objectQueue.value.map((change) => change.id)))
const canvasEditable = computed(() => editable.value && !busy.value && !pending.value)
const savingDisabled = computed(() => busy.value || gestureActive.value || !!pending.value || syncing.value.size > 0)
let snapshotVersion = 0
let refreshNeeded = false
let refreshGeneration = 0
let remoteRefreshInFlight = false
const remoteVersions = new Set<number>()
const ownVersions = new Set<number>()
// Movimiento remoto de otras personas (fantasmas) y presencia. Si el socket
// falla, el REST optimista sigue funcionando sin cambios visibles.
const ghosts = ref(new Map<string, RemoteMove>())
const presence = ref<PresenceInfo>({ editors: 0, users: [] })
const ghostTimers = new Map<string, number>()
const visibleGhosts = computed<GhostMove[]>(() =>
  [...ghosts.value.values()]
    .filter((g) => g.spaceId === spaceId.value && !syncing.value.has(g.id))
    .map((g) => ({ ...g, color: focusColorFor(g.userId ?? g.id) })),
)
const editorsCount = computed(() => presence.value.editors)
/** Avatares del header: colaboradores conectados más la usuaria actual como respaldo. */
const presenceUsers = computed(() => {
  const seen = new Map<string, { id: string; name: string; avatarUrl: string | null }>()
  for (const u of presence.value.users) if (!seen.has(u.id)) seen.set(u.id, u)
  const me = auth.user
  if (me && !seen.has(me.id)) seen.set(me.id, { id: me.id, name: me.name, avatarUrl: me.avatarUrl })
  const meId = me?.id
  return [...seen.values()]
    .map((u) => ({ ...u, color: focusColorFor(u.id), isSelf: u.id === meId }))
    .sort((a, b) => Number(b.isSelf) - Number(a.isSelf) || a.name.localeCompare(b.name, 'es'))
})
const visiblePresence = computed(() => presenceUsers.value.slice(0, 5))
const hiddenPresence = computed(() => Math.max(0, presenceUsers.value.length - visiblePresence.value.length))
const presenceLabel = computed(() => {
  const others = presenceUsers.value.filter((u) => !u.isSelf)
  if (!others.length) return 'Solo estás tú en el plano'
  return 'En el plano: ' + presenceUsers.value.map((u) => (u.isSelf ? u.name + ' (tú)' : u.name)).join(', ')
})
const headerSummary = computed(() => {
  if (!data.value || !space.value) return ''
  const assigned = data.value.assignments.length
  return (
    space.value.width +
    ' × ' +
    space.value.height +
    ' m · ' +
    objects.value.length +
    ' elementos · ' +
    assigned +
    ' asignados'
  )
})
const { emitMoving } = useSeatingSocket(p.event.id, {
  version: (v) => {
    if (v > snapshotVersion && !ownVersions.has(v)) remoteVersions.add(v)
    requestRemoteRefresh()
  },
  move: (m) => {
    const key = (m.userId ?? 'anon') + ':' + m.id
    ghosts.value.set(key, m)
    window.clearTimeout(ghostTimers.get(key))
    ghostTimers.set(
      key,
      window.setTimeout(() => {
        ghosts.value.delete(key)
        ghostTimers.delete(key)
      }, 2500),
    )
  },
  presence: (info) => {
    presence.value = info
  },
  disconnected: () => {
    presence.value = { editors: 0, users: [] }
    ghosts.value.clear()
    for (const timer of ghostTimers.values()) window.clearTimeout(timer)
    ghostTimers.clear()
  },
  reconnected: () => {
    invalidateRefresh()
    requestRemoteRefresh()
  },
  accessRevoked: () => {
    accessRevoked.value = true
    presence.value = { editors: 0, users: [] }
    ghosts.value.clear()
    error.value = 'Ya no tienes acceso a este plano.'
  },
})
function onMoving(o: PlanObject) {
  if (!editable.value) return
  emitMoving({
    spaceId: spaceId.value,
    id: o.id,
    x: o.x,
    y: o.y,
    rotation: o.rotation,
    width: o.width,
    height: o.height,
  })
}
function onGestureEnd() {
  gestureActive.value = false
  requestRemoteRefresh()
}
// Menú contextual (click derecho) y portapapeles de objetos.
interface ObjectMenuState {
  kind: 'object'
  id: string
  x: number
  y: number
}
interface CanvasMenuState {
  kind: 'canvas'
  x: number
  y: number
  at: { x: number; y: number }
}
interface SpacesMenuState {
  kind: 'spaces'
  id: string
  x: number
  y: number
}
const menu = ref<ObjectMenuState | CanvasMenuState | SpacesMenuState | null>(null)
const clipboard = shallowRef<ClipboardEntry | null>(null)
const menuLabel = computed(() => {
  const state = menu.value
  if (state?.kind === 'object')
    return 'Opciones de ' + (objects.value.find((o) => o.id === state.id)?.name ?? 'elemento')
  if (state?.kind === 'spaces') return 'Mover a otro espacio'
  return 'Opciones del plano'
})
const menuItems = computed<ContextMenuItem[]>(() => {
  if (menu.value?.kind === 'object')
    return [
      { id: 'copy', label: 'Copiar', icon: Copy },
      { id: 'cut', label: 'Cortar', icon: Scissors, disabled: !editable.value },
      {
        id: 'move',
        label: 'Mover a otro espacio',
        icon: Move,
        disabled: !editable.value || (data.value?.spaces.length ?? 0) < 2,
      },
      { id: 'props', label: 'Propiedades', icon: Settings2 },
      { id: 'delete', label: 'Eliminar', icon: Trash2, danger: true, disabled: !editable.value },
    ]
  if (menu.value?.kind === 'canvas')
    return [
      {
        id: 'paste',
        label: clipboard.value ? 'Pegar ' + clipboard.value.input.name : 'Pegar',
        hint: clipboard.value ? undefined : 'Vacío',
        icon: ClipboardPaste,
        disabled: !clipboard.value || !editable.value,
      },
    ]
  const others = data.value?.spaces.filter((s) => s.id !== spaceId.value) ?? []
  return [
    { id: 'back', label: 'Volver', icon: ArrowLeft },
    ...others.map((s) => ({ id: 'space:' + s.id, label: s.name, hint: s.width + ' × ' + s.height + ' m' })),
  ]
})
function closeMenu() {
  menu.value = null
}
function openObjectMenu(event: MouseEvent, id: string) {
  if (!data.value) return
  itemId.value = id
  menu.value = { kind: 'object', id, x: event.clientX, y: event.clientY }
}
function openCanvasMenu(event: MouseEvent, at: { x: number; y: number }) {
  if (!data.value) return
  menu.value = { kind: 'canvas', x: event.clientX, y: event.clientY, at }
}
/** Crea en el espacio destino y, si hay origen, reubica asignaciones y lo elimina. */
async function transferObject(
  input: ObjectInput,
  targetSpaceId: string,
  source: { id: string; rows: ClipboardRow[] } | null,
): Promise<string | null> {
  if (!data.value || !editable.value || busy.value || gestureActive.value || pending.value) return null
  busy.value = true
  error.value = ''
  status.value = 'Guardando…'
  try {
    await refresh()
    let version = data.value!.version
    const created = await apiRequest<{ id: string; version: number }>(root + '/spaces/' + targetSpaceId + '/objects', {
      method: 'POST',
      body: JSON.stringify({ ...input, version }),
    })
    version = created.version
    if (source) {
      for (const row of source.rows) {
        const updated = await apiRequest<{ version: number }>(root + '/assignments/' + row.guestId, {
          method: 'PUT',
          body: JSON.stringify({ tableId: created.id, seat: row.seat, version }),
        })
        version = updated.version
      }
      await apiRequest(root + '/objects/' + source.id, {
        method: 'DELETE',
        body: JSON.stringify({ version }),
      })
    }
    await refresh()
    status.value = 'Guardado'
    return created.id
  } catch (e) {
    status.value = ''
    error.value = message(e)
    try {
      await refresh()
    } catch {
      // Muestra el estado real aunque falle la recarga.
    }
    return null
  } finally {
    busy.value = false
    requestRemoteRefresh()
  }
}
function copyObject(id: string) {
  const found = objects.value.find((o) => o.id === id)
  if (!found || !data.value) return
  clipboard.value = makeClipboardEntry(found, false, data.value.assignments)
  status.value = 'Elemento copiado'
}
function cutObject(id: string) {
  const found = objects.value.find((o) => o.id === id)
  if (!found || !data.value || !editable.value) return
  clipboard.value = makeClipboardEntry(found, true, data.value.assignments)
  status.value = 'Elemento cortado'
  closeMenu()
  void change({
    method: 'DELETE',
    path: '/objects/' + id,
    summary: 'Cortar ' + found.name,
    after: () => {
      itemId.value = ''
      panel.value = 'none'
    },
  })
}
function pasteClipboard(at: { x: number; y: number }) {
  const entry = clipboard.value
  const target = space.value
  if (!entry || !target || !data.value || !editable.value) return
  const input = buildPasteInput(entry, target, at)
  closeMenu()
  if (entry.cut && entry.sourceId) {
    const source = { id: entry.sourceId, rows: entry.rows }
    clipboard.value = markPasted(entry)
    void transferObject(input, target.id, source).then((id) => {
      if (id) pick(id)
    })
  } else {
    void change({
      method: 'POST',
      path: '/spaces/' + target.id + '/objects',
      body: input,
      summary: 'Pegar ' + input.name,
      select: 'item',
    })
  }
}
function moveToSpace(targetId: string) {
  const current = item.value
  const target = data.value?.spaces.find((s) => s.id === targetId)
  if (!current || !target || !data.value || !editable.value || targetId === spaceId.value) return
  const rows = tableKind(current.kind) ? clipboardRows(current.id, data.value.assignments) : []
  const input: ObjectInput = {
    ...objectInput(current),
    x: Math.min(target.width, Math.max(0, Math.round(current.x * 100) / 100)),
    y: Math.min(target.height, Math.max(0, Math.round(current.y * 100) / 100)),
  }
  closeMenu()
  void transferObject(input, targetId, { id: current.id, rows }).then((id) => {
    if (!id) return
    selectSpace(targetId)
    pick(id)
  })
}
function onMenuSelect(id: string) {
  const current = menu.value
  if (!current) return
  if (current.kind === 'spaces') {
    if (id === 'back') menu.value = { kind: 'object', id: current.id, x: current.x, y: current.y }
    else if (id.startsWith('space:')) moveToSpace(id.slice('space:'.length))
    return
  }
  if (current.kind === 'canvas') {
    if (id === 'paste') pasteClipboard(current.at)
    return
  }
  if (id === 'copy') {
    copyObject(current.id)
    closeMenu()
  } else if (id === 'cut') cutObject(current.id)
  else if (id === 'move') menu.value = { kind: 'spaces', id: current.id, x: current.x, y: current.y }
  else if (id === 'props') {
    closeMenu()
    openPanel('object')
  } else if (id === 'delete') {
    closeMenu()
    deletion.value = 'item'
  }
}
const affected = computed(() => {
  const tableIds = new Set(deletion.value === 'space' ? objects.value.map((o) => o.id) : [itemId.value])
  const ids = new Set(data.value?.assignments.filter((a) => tableIds.has(a.tableId)).map((a) => a.guestId))
  return data.value?.guests.filter((g) => ids.has(g.id)).map((g) => g.name) ?? []
})
function switchSpace(id: string) {
  selectSpace(id)
  spaceButton.value?.focus()
}
function selectSpace(id: string) {
  spaceId.value = id
  itemId.value = ''
  panel.value = 'none'
}
const catalogIcons = { table: Armchair, couple: Heart, zone: Scan, dance: Music2, bar: Wine, gifts: Gift, label: Type }
const panelTitle = computed(() => {
  if (panel.value === 'selected' || panel.value === 'assign' || panel.value === 'object') return item.value?.name
  const titles = {
    none: '',
    spaces: 'Espacios',
    space: 'Editar espacio',
    new: 'Nuevo espacio',
    catalog: 'Añadir al plano',
    elements: 'Elementos del espacio',
    pdf: 'Exportar PDF',
  }
  return titles[panel.value]
})
function closePanel(restoreFocus = false) {
  panel.value = 'none'
  itemId.value = ''
  if (restoreFocus) void nextTick(() => (opener?.isConnected ? opener : spaceButton.value)?.focus())
}
function openPanel(next: Panel, trigger?: Event) {
  if (trigger?.currentTarget instanceof HTMLElement && !trigger.currentTarget.closest('#seating-panel'))
    opener = trigger.currentTarget
  if (panel.value === next) {
    closePanel(true)
    return
  }
  if (next !== 'object' && next !== 'assign') itemId.value = ''
  panel.value = next
  void nextTick(() => panelHeading.value?.focus({ preventScroll: true }))
}
function pick(id: string, fromList = false) {
  if (itemId.value === id && ['selected', 'assign', 'object'].includes(panel.value)) return
  if (!fromList) opener = null
  itemId.value = id
  panel.value = 'selected'
  if (fromList) void nextTick(() => panelHeading.value?.focus({ preventScroll: true }))
}
watch(
  [panel, itemId],
  () => {
    if (itemId.value && inspector.value && ['assign', 'object'].includes(panel.value))
      canvas.value?.revealItem(itemId.value, inspector.value.getBoundingClientRect())
  },
  { flush: 'post' },
)
function handleEscape(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  if (deletion.value) {
    deletion.value = undefined
    return
  }
  if (panel.value !== 'none') {
    event.preventDefault()
    closePanel(true)
  }
}
onMounted(() => window.addEventListener('keydown', handleEscape))
onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleEscape)
  for (const timer of ghostTimers.values()) window.clearTimeout(timer)
  ghostTimers.clear()
})
async function refresh() {
  const generation = refreshGeneration
  const saved = await apiRequest<Workspace>(root)
  // A gesture retains the version and object it began with. Applying a remote
  // snapshot before it finishes could overwrite another editor's properties.
  if (gestureActive.value) {
    invalidateRefresh()
    return
  }
  // A GET that started before a PUT must never replace its newer result.
  if (serverData.value && saved.version < serverData.value.version) {
    invalidateRefresh()
    throw new Error('No pudimos actualizar el plano. Inténtalo de nuevo.')
  }
  serverData.value = saved
  snapshotVersion = saved.version
  refreshNeeded = generation !== refreshGeneration
  for (const version of remoteVersions) if (version <= saved.version) remoteVersions.delete(version)
  for (const version of ownVersions) if (version <= saved.version) ownVersions.delete(version)
  applyOptimistic()
  if (!saved.spaces.some((s) => s.id === spaceId.value)) selectSpace(saved.spaces[0]?.id ?? '')
  else if (itemId.value && !saved.objects.some((o) => o.id === itemId.value)) closePanel()
}
function invalidateRefresh() {
  refreshNeeded = true
  refreshGeneration++
}
function applyOptimistic() {
  if (!serverData.value) return
  let objects = serverData.value.objects
  for (const action of objectQueue.value) {
    // A conflict displays the server version until the user chooses to retry.
    if (action.conflict) continue
    objects = objects.map((o) => (o.id === action.id ? { ...o, ...action.input } : o))
  }
  data.value = { ...serverData.value, objects }
}
function requestRemoteRefresh() {
  if (
    !serverData.value ||
    busy.value ||
    gestureActive.value ||
    objectQueue.value.length ||
    pending.value ||
    remoteRefreshInFlight
  )
    return
  if (!refreshNeeded && remoteVersions.size === 0) return
  remoteRefreshInFlight = true
  void refresh()
    .catch((e: unknown) => {
      error.value = message(e)
    })
    .finally(() => {
      remoteRefreshInFlight = false
      if (!error.value && (refreshNeeded || remoteVersions.size)) requestRemoteRefresh()
    })
}
function message(e: unknown) {
  if (e instanceof TypeError) return 'No se pudo conectar. Comprueba tu conexión.'
  return e instanceof Error ? e.message : 'No pudimos completar la solicitud.'
}
async function load() {
  error.value = ''
  try {
    await refresh()
  } catch (e) {
    error.value = message(e)
  } finally {
    requestRemoteRefresh()
  }
}
onMounted(load)
async function background(s: Space) {
  if (!s.imageKey) return undefined
  const known = cache.get(s.imageKey)
  if (known) return known
  const blob = await apiBlob(root + '/spaces/' + s.id + '/background')
  const encoded = await new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onerror = () => reject(new Error('No se pudo cargar el fondo'))
    r.onload = () => resolve(String(r.result))
    r.readAsDataURL(blob)
  })
  cache.set(s.imageKey, encoded)
  return encoded
}
watch([() => space.value?.id, () => space.value?.imageKey, imageAttempt], async (_, __, cleanup) => {
  let active = true
  cleanup(() => (active = false))
  image.value = ''
  imageError.value = ''
  try {
    const value = space.value ? await background(space.value) : ''
    if (active) image.value = value ?? ''
  } catch (e) {
    if (active) imageError.value = message(e)
  }
})
async function change(action: Change) {
  if (busy.value || gestureActive.value || syncing.value.size > 0 || !data.value || !editable.value) return
  busy.value = true
  error.value = ''
  status.value = 'Guardando…'
  let committed = false
  try {
    const version = data.value.version
    let body: FormData | string
    if (action.file) {
      body = new FormData()
      body.append('version', String(version))
      body.append('image', action.file)
    } else body = JSON.stringify({ ...action.body, version })
    const result = await apiRequest<{ id?: string; version: number }>(root + action.path, {
      method: action.method,
      body,
    })
    committed = true
    pending.value = undefined
    await refresh()
    if (result.id && action.select === 'space') selectSpace(result.id)
    if (result.id && action.select === 'item') pick(result.id)
    action.after?.()
    status.value = 'Guardado'
  } catch (e) {
    status.value = ''
    error.value = message(e)
    if (committed) {
      error.value = 'Cambio guardado. Actualiza el plano para ver el resultado.'
    } else if (e instanceof ApiError && e.body.code === 'SEATING_VERSION_CONFLICT') {
      try {
        await refresh()
        if (panel.value === 'space') closePanel()
        if (action.method !== 'DELETE') pending.value = action
        else {
          pending.value = undefined
          error.value += ' Revisa los grupos y confirma la eliminación otra vez.'
        }
      } catch (fetchError) {
        error.value = message(fetchError)
        pending.value = action
      }
    } else if (!(e instanceof ApiError) || e.status >= 500) {
      pending.value = action
    }
  } finally {
    busy.value = false
    requestRemoteRefresh()
  }
}
function discardPending() {
  if (pending.value && objectQueue.value[0] === pending.value) {
    objectQueue.value = objectQueue.value.slice(1)
    applyOptimistic()
  }
  pending.value = undefined
  error.value = ''
  status.value = objectQueue.value.length ? 'Sincronizando…' : ''
  void runObjectQueue()
  requestRemoteRefresh()
}
function retryPending() {
  const action = pending.value
  if (!action) return
  if (objectQueue.value[0] === action) {
    const objectAction = objectQueue.value[0]!
    objectAction.conflict = false
    pending.value = undefined
    error.value = ''
    applyOptimistic()
    void runObjectQueue()
  } else void change(action)
}
function saveSpace(input: SpaceInput) {
  const creating = panel.value === 'new'
  void change({
    method: creating ? 'POST' : 'PUT',
    path: '/spaces' + (creating ? '' : '/' + spaceId.value),
    body: { ...input, background: { ...input.background } },
    summary: 'Guardar espacio ' + input.name,
    select: 'space',
  })
}
function objectSummary(input: ObjectInput) {
  return (
    'Guardar ' +
    input.name +
    ' en (' +
    input.x +
    ', ' +
    input.y +
    ') m, ' +
    input.width +
    ' × ' +
    input.height +
    ' m, ' +
    input.rotation +
    '°, ' +
    input.capacity +
    ' plazas'
  )
}
function saveObject(input: ObjectInput) {
  const current = item.value
  if (!current || !data.value || !canvasEditable.value) return
  const id = current.id
  const path = '/spaces/' + spaceId.value + '/objects/' + id
  const summary = objectSummary(input)
  const action: ObjectChange = { id, input: { ...input }, method: 'PUT', path, summary }
  objectQueue.value = [...objectQueue.value, action]
  applyOptimistic()
  status.value = 'Sincronizando…'
  error.value = ''
  void runObjectQueue()
}
async function runObjectQueue() {
  if (objectRunning.value || pending.value || busy.value) return
  const action = objectQueue.value[0]
  if (!action || !serverData.value) {
    requestRemoteRefresh()
    return
  }
  objectRunning.value = true
  status.value = 'Sincronizando…'
  try {
    const version = serverData.value.version
    const result = await apiRequest<{ version: number }>(root + action.path, {
      method: 'PUT',
      body: JSON.stringify({ ...action.input, version }),
    })
    ownVersions.add(result.version)
    if (ownVersions.size > 256) ownVersions.delete(ownVersions.values().next().value!)
    remoteVersions.delete(result.version)
    if (result.version > version + 1) invalidateRefresh()
    if (serverData.value && result.version >= serverData.value.version) {
      serverData.value = {
        ...serverData.value,
        version: result.version,
        objects: serverData.value.objects.map((o) => (o.id === action.id ? { ...o, ...action.input } : o)),
      }
    }
    objectQueue.value = objectQueue.value.slice(1)
    applyOptimistic()
  } catch (e) {
    // Keep the failed operation and all later edits until the user decides.
    pending.value = action
    status.value = 'Cambio pendiente'
    if (e instanceof ApiError && e.body.code === 'SEATING_VERSION_CONFLICT') {
      action.conflict = true
      applyOptimistic()
      try {
        await refresh()
      } catch {
        invalidateRefresh()
      }
    } else if (!(e instanceof ApiError) || e.status >= 500) invalidateRefresh()
    error.value = message(e)
  } finally {
    objectRunning.value = false
    if (!pending.value && objectQueue.value.length) void runObjectQueue()
    else if (!pending.value) {
      status.value = 'Guardado'
      requestRemoteRefresh()
    }
  }
}
function add(kind: Kind) {
  if (!space.value) return
  const input = newObject(kind, space.value, objects.value.filter((o) => o.kind === kind).length)
  void change({
    method: 'POST',
    path: '/spaces/' + spaceId.value + '/objects',
    body: input,
    summary: 'Añadir ' + input.name,
    select: 'item',
  })
}
function upload(file: File) {
  if (file.size > 3 * 1024 * 1024) {
    error.value = 'La imagen supera el máximo de 3 MB.'
    return
  }
  void change({
    method: 'POST',
    path: '/spaces/' + spaceId.value + '/background',
    file,
    summary: 'Cambiar el fondo a ' + file.name,
  })
}
function remove() {
  const isSpace = deletion.value === 'space'
  deletion.value = undefined
  void change({
    method: 'DELETE',
    path: isSpace ? '/spaces/' + spaceId.value : '/objects/' + itemId.value,
    summary: 'Eliminar ' + (isSpace ? space.value?.name : item.value?.name),
    after: () => {
      itemId.value = ''
      panel.value = 'none'
    },
  })
}
function assign(id: string, table: string | null, seat: number | null) {
  void change({
    method: 'PUT',
    path: '/assignments/' + id,
    body: { tableId: table, seat },
    summary:
      (table ? 'Asignar a ' + item.value?.name + (seat ? ', silla ' + seat : '') : 'Liberar mesa') +
      ' · ' +
      data.value?.guests.find((g) => g.id === id)?.name,
  })
}
async function download() {
  if (!data.value || busy.value) return
  busy.value = true
  status.value = 'Generando PDF…'
  error.value = ''
  try {
    await refresh()
    const spaces = scope.value === 'all' ? data.value.spaces : data.value.spaces.filter((s) => s.id === spaceId.value)
    if (!spaces.length) throw new Error('Crea un espacio para exportar el plano.')
    const { exportPlan } = await import('./pdf')
    await exportPlan(p.event.name, data.value, spaces, listing.value, background)
    closePanel(true)
    status.value = 'PDF descargado'
  } catch (e) {
    error.value = message(e)
    status.value = ''
  } finally {
    busy.value = false
  }
}

watch(status, (value, _, cleanup) => {
  if (['Guardado', 'PDF descargado', 'Elemento copiado', 'Elemento cortado'].includes(value)) {
    const timer = window.setTimeout(() => (status.value = ''), 2500)
    cleanup(() => window.clearTimeout(timer))
  }
})
</script>
<template>
  <section class="flex h-full w-full flex-col overflow-hidden bg-base-200" aria-label="Plano de mesas">
    <header class="z-20 flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-base-300 bg-base-100 px-3 py-2 sm:px-4">
      <RouterLink
        :to="'/events/' + event.id + '/guests'"
        class="btn btn-ghost btn-square btn-sm shrink-0"
        aria-label="Volver al evento"
        title="Volver al evento"
        ><ArrowLeft class="size-4"
      /></RouterLink>
      <div class="h-7 w-px shrink-0 bg-base-300"></div>
      <button
        ref="spaceButton"
        type="button"
        class="flex min-w-0 items-center gap-2 rounded-lg px-2 py-0.5 text-left hover:bg-base-200"
        :aria-expanded="panel === 'spaces'"
        aria-controls="seating-panel"
        :disabled="!data || !space || savingDisabled"
        title="Cambiar o editar espacio"
        @click="openPanel('spaces', $event)"
      >
        <span class="grid min-w-0"
          ><span class="max-w-44 truncate text-[11px] leading-4 text-base-content/70 sm:max-w-56">{{
            event.name
          }}</span
          ><strong class="max-w-44 truncate text-sm sm:max-w-64">{{
            space?.name ?? 'Plano de mesas'
          }}</strong></span
        >
        <ChevronDown v-if="space" class="size-4 shrink-0" />
      </button>
      <div v-if="headerSummary" class="hidden min-w-0 flex-1 md:block">
        <p class="truncate text-xs text-base-content/70">{{ headerSummary }}</p>
        <p class="flex items-center gap-2 text-[11px] text-base-content/60">
          <span v-if="!editable" class="badge badge-ghost badge-xs">Solo lectura</span>
          <template v-else>
            <span v-if="editorsCount > 1">{{ editorsCount }} en línea</span>
            <span v-if="status" role="status" aria-live="polite">{{ status }}</span>
            <span v-if="editorsCount <= 1 && !status">Listo</span>
          </template>
        </p>
      </div>
      <div class="ml-auto flex shrink-0 items-center gap-2">
        <div
          v-if="presenceUsers.length"
          class="flex items-center pl-2"
          role="group"
          :aria-label="presenceLabel"
          :title="presenceLabel"
        >
          <span
            v-for="u in visiblePresence"
            :key="u.id"
            class="-ml-2 inline-block rounded-full first:ml-0"
            :style="{ boxShadow: '0 0 0 2px ' + u.color }"
            :title="u.name + (u.isSelf ? ' (tú)' : '')"
          >
            <InitialsAvatar :name="u.name" :src="u.avatarUrl" :background="u.color" size="sm" />
          </span>
          <span
            v-if="hiddenPresence"
            class="badge badge-sm -ml-2 rounded-full"
            :title="hiddenPresence + ' más en el plano'"
            >+{{ hiddenPresence }}</span
          >
        </div>
        <button
          v-if="space"
          class="btn btn-outline btn-sm shrink-0"
          :disabled="savingDisabled"
          :aria-expanded="panel === 'pdf'"
          aria-controls="seating-panel"
          aria-label="Exportar PDF"
          title="Exportar PDF"
          @click="openPanel('pdf', $event)"
        >
          <Download class="size-4" /> <span class="hidden sm:inline">Exportar PDF</span>
        </button>
      </div>
      <p v-if="headerSummary" class="basis-full truncate text-[11px] text-base-content/60 md:hidden">
        {{ headerSummary }}<template v-if="status"> · {{ status }}</template>
      </p>
    </header>

    <div class="relative min-h-0 flex-1 overflow-hidden">
    <PlanCanvas
      v-if="visibleSpace && data"
      ref="canvas"
      :space="visibleSpace"
      :objects="objects"
      :assignments="data.assignments"
      :overflow="overflow"
      :image="image"
      :selected="itemId"
      :editable="canvasEditable"
      :grid="grid"
      :ghosts="visibleGhosts"
      @pick="pick"
      @moving="onMoving"
      @gesture-start="gestureActive = true"
      @gesture-end="onGestureEnd"
      @clear="closePanel()"
      @object-menu="openObjectMenu"
      @canvas-menu="openCanvasMenu"
      @change="
        (o) => {
          pick(o.id)
          saveObject(objectInput(o))
        }
      "
    />

    <div v-if="!data && !error" class="grid h-full place-items-center" role="status">Cargando plano…</div>
    <div v-if="data && !space && panel !== 'new'" class="grid h-full place-items-center p-4 text-center">
      <div>
        <Layers class="mx-auto mb-3 size-8 text-secondary" />
        <h2 class="font-display text-2xl">Este evento aún no tiene espacios</h2>
        <button v-if="editable" class="btn btn-primary mt-4" @click="openPanel('new', $event)">
          Crear primer espacio
        </button>
      </div>
    </div>

    <nav
      v-if="space"
      aria-label="Herramientas del plano"
      class="absolute bottom-[max(.75rem,env(safe-area-inset-bottom))] left-1/2 z-10 flex max-w-[calc(100%-1rem)] -translate-x-1/2 items-center gap-0.5 rounded-2xl border border-base-300 bg-base-100 p-1.5 shadow-lg sm:bottom-5 sm:gap-1"
    >
      <button
        v-if="editable"
        class="btn btn-primary btn-sm rounded-xl px-2.5 sm:px-4"
        title="Añadir al plano"
        aria-label="Añadir al plano"
        aria-controls="seating-panel"
        :aria-expanded="panel === 'catalog'"
        :disabled="savingDisabled"
        @click="openPanel('catalog', $event)"
      >
        <Plus class="size-4" />Añadir
      </button>
      <button
        class="btn btn-ghost btn-square btn-sm"
        title="Elementos del espacio"
        aria-label="Elementos del espacio"
        aria-controls="seating-panel"
        :aria-expanded="panel === 'elements'"
        @click="openPanel('elements', $event)"
      >
        <Layers class="size-4" />
      </button>
      <button
        class="btn btn-ghost btn-square btn-sm"
        :class="{ 'bg-secondary/10 text-secondary': grid }"
        :aria-pressed="grid"
        title="Cuadrícula y ajuste"
        aria-label="Cuadrícula y ajuste"
        @click="grid = !grid"
      >
        <Grid2X2 class="size-4" />
      </button>
      <span class="mx-0.5 h-5 w-px shrink-0 bg-base-300"></span>
      <button class="btn btn-ghost btn-square btn-sm" title="Alejar" aria-label="Alejar" @click="canvas?.zoomOut()">
        <Minus class="size-4" />
      </button>
      <button
        class="btn btn-ghost btn-square btn-sm"
        title="Ajustar plano al espacio"
        aria-label="Ajustar plano al espacio"
        @click="canvas?.fit()"
      >
        <Maximize class="size-4" />
      </button>
      <button class="btn btn-ghost btn-square btn-sm" title="Acercar" aria-label="Acercar" @click="canvas?.zoomIn()">
        <Plus class="size-4" />
      </button>
    </nav>

    <Transition name="seating-panel">
    <aside
      v-if="panel !== 'none' && data"
      ref="inspector"
      id="seating-panel"
      aria-labelledby="seating-panel-title"
      class="absolute z-20 flex max-h-[min(52dvh,32rem)] flex-col overflow-hidden rounded-2xl border border-base-300 bg-base-100 shadow-xl sm:w-80 sm:max-h-[calc(100%-2rem)]"
      :class="{
        'origin-top-left inset-x-2 bottom-[calc(max(.75rem,env(safe-area-inset-bottom))+3.5rem)] sm:inset-x-auto sm:bottom-auto sm:top-4 sm:left-4':
          panel === 'spaces' || panel === 'space' || panel === 'new',
        /* 3.75rem = altura de la barra inferior (2.75rem) + 1rem de separación */
        'origin-bottom bottom-[calc(max(.75rem,env(safe-area-inset-bottom))+3.75rem)] left-1/2 w-[min(20rem,calc(100%-1rem))] -translate-x-1/2 sm:bottom-20 sm:w-80':
          panel === 'catalog' || panel === 'elements',
        'origin-top-right inset-x-2 bottom-[calc(max(.75rem,env(safe-area-inset-bottom))+3.5rem)] sm:inset-x-auto sm:bottom-auto sm:top-4 sm:right-4': [
          'pdf',
          'selected',
          'assign',
          'object',
        ].includes(panel),
      }"
    >
      <header class="flex shrink-0 items-center justify-between gap-3 border-b border-base-300 px-4 py-2.5">
        <h2
          id="seating-panel-title"
          ref="panelHeading"
          tabindex="-1"
          class="min-w-0 truncate font-display text-xl text-secondary focus:outline-none"
        >
          {{ panelTitle }}
        </h2>
        <button
          type="button"
          class="btn btn-ghost btn-square btn-sm shrink-0"
          aria-label="Cerrar panel"
          @click="closePanel(true)"
        >
          <X class="size-4" />
        </button>
      </header>
      <div class="min-h-0 overflow-y-auto overscroll-contain p-4">
        <template v-if="panel === 'spaces'">
          <ul class="grid gap-1">
            <li v-for="s in data.spaces" :key="s.id">
              <button
                class="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left hover:bg-base-200"
                :class="{ 'bg-secondary/10': s.id === spaceId }"
                :aria-current="s.id === spaceId"
                @click="switchSpace(s.id)"
              >
                <span class="min-w-0"
                  ><strong class="block truncate text-sm">{{ s.name }}</strong
                  ><span class="text-xs text-base-content/70">{{ s.width }} × {{ s.height }} m</span></span
                ><Check v-if="s.id === spaceId" class="size-4 shrink-0" />
              </button>
            </li>
          </ul>
          <div v-if="editable" class="mt-3 grid gap-2 border-t border-base-300 pt-3">
            <button class="btn btn-sm btn-outline" :disabled="savingDisabled" @click="openPanel('space', $event)">
              <Settings2 class="size-4" />Editar espacio</button
            ><button class="btn btn-sm btn-ghost" :disabled="savingDisabled" @click="openPanel('new', $event)">
              <Plus class="size-4" />Nuevo espacio
            </button>
          </div>
        </template>
        <SpaceForm
          v-else-if="editable && (panel === 'new' || panel === 'space')"
          :key="panel + spaceId"
          :space="panel === 'space' ? space : undefined"
          :busy="savingDisabled"
          @preview="previewBackground = $event"
          @save="saveSpace"
          @upload="upload"
          @remove="deletion = 'space'"
          @cancel="closePanel(true)"
        />
        <ul v-else-if="panel === 'catalog' && editable" class="grid grid-cols-2 gap-2">
          <li v-for="(label, key) in catalog" :key="key">
            <button
              class="flex h-full w-full items-center gap-2 rounded-xl border border-base-300 px-2.5 py-3 text-left text-sm hover:border-secondary hover:bg-secondary/5"
              :disabled="savingDisabled"
              @click="add(key)"
            >
              <component :is="catalogIcons[key]" class="size-4 shrink-0 text-secondary" />{{ label }}
            </button>
          </li>
        </ul>
        <template v-else-if="panel === 'elements'"
          ><ul class="grid gap-1">
            <li v-for="o in objects" :key="o.id">
              <button
                class="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-base-200"
                @click="pick(o.id, true)"
              >
                <component :is="catalogIcons[o.kind]" class="size-4 shrink-0 text-secondary" /><span
                  class="break-words"
                  >{{ o.name }}</span
                >
              </button>
            </li>
          </ul>
          <p v-if="!objects.length" class="text-sm">Este espacio aún no tiene elementos.</p></template
        >
        <form v-else-if="panel === 'pdf'" class="grid gap-4" @submit.prevent="download">
          <label class="grid gap-1 text-sm"
            >Espacios<select v-model="scope" aria-label="Espacios para exportar" class="select w-full">
              <option value="current">{{ space?.name }}</option>
              <option value="all">Todos los espacios</option>
            </select></label
          ><label class="flex items-center gap-2 text-sm"
            ><input v-model="listing" type="checkbox" class="checkbox checkbox-sm" />Incluir listado de invitados por
            mesa</label
          ><button class="btn btn-primary" :disabled="busy"><Download class="size-4" />Descargar PDF</button>
        </form>
        <template v-else-if="item">
          <p v-if="panel === 'selected'" class="mb-3 text-sm text-base-content/75">
            {{ item.width }} × {{ item.height }} m<template v-if="tableKind(item.kind)">
              · {{ item.capacity }} plazas</template
            >
          </p>
          <div
            v-if="tableKind(item.kind) || editable"
            class="flex gap-2"
            role="group"
            aria-label="Opciones del elemento"
          >
            <button
              v-if="tableKind(item.kind)"
              class="btn btn-sm flex-1"
              :class="{ 'btn-active': panel === 'assign' }"
              @click="openPanel('assign', $event)"
            >
              <Armchair class="size-4" />Invitados
            </button>
            <button
              v-if="editable"
              class="btn btn-sm flex-1"
              :class="{ 'btn-active': panel === 'object' }"
              @click="openPanel('object', $event)"
            >
              <Settings2 class="size-4" />Propiedades
            </button>
          </div>
          <TableAssignments
            v-if="panel === 'assign' && tableKind(item.kind)"
            class="mt-4"
            :key="item.id"
            :item="item"
            :data="data"
            :rows="groups?.get(item.id) ?? []"
            :editable="editable"
            :busy="savingDisabled"
            @assign="assign"
          />
          <ObjectForm
            v-if="panel === 'object' && editable"
            class="mt-4"
            :key="item.id"
            :item="item"
            :busy="savingDisabled"
            @save="saveObject"
            @remove="deletion = 'item'"
          />
        </template>
      </div>
    </aside>
    </Transition>

    <ObjectContextMenu
      v-if="menu"
      :items="menuItems"
      :position="menu"
      :label="menuLabel"
      @select="onMenuSelect"
      @close="closeMenu"
    />

    <div class="pointer-events-none absolute inset-x-3 top-3 z-30 mx-auto grid max-w-md gap-2">
      <div v-if="error || imageError" role="alert" class="alert alert-error pointer-events-auto flex flex-wrap">
        <span>{{ error || imageError }}</span
        ><button v-if="!pending" class="btn btn-sm" @click="error ? load() : imageAttempt++">
          {{ error ? 'Actualizar plano' : 'Recargar fondo' }}
        </button>
      </div>
      <div v-if="pending" class="alert alert-warning pointer-events-auto flex flex-wrap">
        <span>Cambio pendiente: {{ pending.summary }}.</span
        ><button class="btn btn-sm" :disabled="busy || objectRunning" @click="retryPending">Reintentar cambio</button
        ><button class="btn btn-sm btn-ghost" @click="discardPending">Descartar</button>
      </div>
      <p v-if="editorsCount > 1" class="justify-self-center rounded-full bg-base-100 px-3 py-1 text-xs shadow-sm">
        Hay más personas editando este plano
      </p>
    </div>
    </div>
    <ConfirmDialog
      :open="!!deletion"
      :title="deletion === 'space' ? 'Eliminar espacio' : 'Eliminar elemento'"
      :message="
        '¿Eliminar ' +
        (deletion === 'space' ? space?.name : item?.name) +
        '? ' +
        (affected.length ? 'Quedarán sin mesa: ' + affected.join(', ') + '.' : 'Este cambio es permanente.')
      "
      :busy="busy"
      @cancel="deletion = undefined"
      @confirm="remove"
    />
  </section>
</template>

<style scoped>
.seating-panel-enter-active {
  transition:
    opacity 160ms ease-out,
    transform 160ms ease-out;
}
.seating-panel-leave-active {
  transition:
    opacity 120ms ease-in,
    transform 120ms ease-in;
}
.seating-panel-enter-from,
.seating-panel-leave-to {
  opacity: 0;
  transform: scale(0.97);
}
@media (prefers-reduced-motion: reduce) {
  .seating-panel-enter-active,
  .seating-panel-leave-active {
    transition: none;
  }
}
</style>
