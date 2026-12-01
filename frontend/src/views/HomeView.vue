<script setup lang="ts">
import {
  Armchair,
  Check,
  ChevronDown,
  Download,
  Gift,
  LayoutGrid,
  List,
  Network,
  Ruler,
  ShieldCheck,
  UsersRound,
} from '@lucide/vue'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import BrandMark from '../components/BrandMark.vue'
import GuestIllustration from '../components/home/GuestIllustration.vue'
import LegalLinks from '../components/LegalLinks.vue'
import { useAuthStore } from '../stores/auth'

const auth = useAuthStore()
const home = ref<HTMLElement>()
let revealObserver: IntersectionObserver | undefined

const seatingFeatures = [
  {
    icon: Ruler,
    title: 'Traza el plano a escala',
    text: 'Ubica mesas, zonas y mobiliario con las medidas de tu salón.',
  },
  {
    icon: Armchair,
    title: 'Asigna mesas y sillas',
    text: 'Elige un asiento para cada invitado y reserva plazas para sus acompañantes.',
  },
  {
    icon: Download,
    title: 'Comparte el plano en PDF',
    text: 'Descárgalo con el listado de invitados por mesa si lo necesitas.',
  },
]

const guestFeatures = [
  {
    icon: List,
    title: 'Invitados y confirmaciones',
    text: 'Consulta quién confirmó, quién falta por responder y cuántos acompañantes asistirán. Exporta tus datos en CSV.',
    color: 'bg-[#f6e4da] text-[#8d3c29]',
  },
  {
    icon: Network,
    title: 'Árbol de relaciones',
    text: 'Visualiza a las familias, parejas y amigos en un árbol que muestra cómo se conocen tus invitados.',
    color: 'bg-[#e8eee1] text-[#315947]',
  },
  {
    icon: UsersRound,
    title: 'Organización en equipo',
    text: 'Invita a tus colaboradores por correo o comparte un código para darles acceso temporal al evento.',
    color: 'bg-[#f4ebd5] text-[#6c501e]',
  },
]

onMounted(() => {
  if (!home.value || !('IntersectionObserver' in window)) return
  if (!window.matchMedia('(prefers-reduced-motion: no-preference)').matches) return

  revealObserver = new IntersectionObserver(
    (entries, observer) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        entry.target.classList.add('home-revealed')
        observer.unobserve(entry.target)
      }
    },
    { threshold: 0.15 },
  )

  home.value.querySelectorAll('[data-reveal]').forEach((element) => revealObserver?.observe(element))
})

onBeforeUnmount(() => revealObserver?.disconnect())
</script>

<template>
  <div ref="home" class="min-h-screen bg-[#fffdf8] text-[#213c31]">
    <a
      href="#contenido"
      class="sr-only z-30 rounded-lg bg-white px-4 py-3 font-bold focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
    >
      Saltar al contenido
    </a>
    <header class="border-b border-[#e8e5d9]">
      <nav
        class="mx-auto flex min-h-18 max-w-7xl items-center justify-between gap-3 px-5 sm:px-8 lg:px-10"
        aria-label="Principal"
      >
        <RouterLink to="/" aria-label="Treenvite, inicio" class="rounded-lg focus-visible:outline-2">
          <BrandMark />
        </RouterLink>
        <div class="hidden items-center gap-8 text-sm font-bold text-[#405c50] md:flex">
          <a href="#funciones" class="link link-hover hover:text-[#a13f2b]">Invitados</a>
          <a href="#mesas-y-asientos" class="link link-hover hover:text-[#a13f2b]">Mesas y asientos</a>
          <RouterLink to="/documentacion/api" class="link link-hover hover:text-[#a13f2b]">API</RouterLink>
        </div>
        <RouterLink
          :to="auth.user ? '/events' : '/auth/login'"
          class="btn btn-sm min-h-10 rounded-full border-[#d4ded1] bg-transparent px-3.5 text-sm text-[#234b3c] shadow-none hover:border-[#839d8f] hover:bg-[#eaf0e6] sm:px-5"
        >
          {{ auth.user ? 'Ir a mis eventos' : 'Iniciar sesión' }}
        </RouterLink>
      </nav>
    </header>

    <main id="contenido" tabindex="-1">
      <section class="home-hero border-b border-[#e8e5d9]">
        <div
          class="mx-auto grid max-w-7xl items-center gap-10 px-5 pt-12 pb-10 sm:px-8 sm:py-16 lg:grid-cols-[.9fr_1.1fr] lg:gap-12 lg:px-10 lg:py-18 xl:gap-16"
        >
          <div class="home-intro max-w-2xl">
            <p
              class="inline-flex items-center gap-2 rounded-full bg-[#e7eee1] px-3.5 py-2 text-sm font-bold text-[#28513d]"
            >
              <Gift class="size-4 shrink-0" aria-hidden="true" />
              100% gratis
            </p>
            <h1
              class="mt-5 font-display text-[clamp(2.7rem,8.8vw,5.5rem)] leading-[0.98] tracking-[-0.035em] text-[#173d2e] lg:text-[clamp(3.55rem,5.55vw,4.8rem)]"
            >
              <span class="sr-only">Treenvite. </span>Organiza a tus<br />
              <span class="text-[#a4412c]">invitados.</span>
            </h1>
            <p class="mt-5 max-w-md text-base leading-relaxed text-[#415d50] sm:mt-6 sm:text-lg">
              Lleva el control de quién viene, quién falta por confirmar y quién trae acompañantes. Consulta la lista en
              una tabla o visualiza sus relaciones en un árbol.
            </p>
            <div class="mt-7 flex flex-wrap items-center gap-x-5 gap-y-3 sm:mt-8">
              <RouterLink
                :to="auth.user ? '/events' : '/auth/register'"
                class="btn home-primary min-h-12 rounded-full px-5 text-sm sm:text-base"
              >
                {{ auth.user ? 'Ver mis eventos' : 'Crear cuenta gratis' }}
              </RouterLink>
              <a
                href="#funciones"
                class="link link-hover rounded-sm text-sm font-bold text-[#245642] underline-offset-4 focus-visible:outline-2 sm:text-base"
              >
                Conocer las funciones
              </a>
            </div>
          </div>

          <GuestIllustration />
        </div>
      </section>

      <section id="funciones" class="mx-auto max-w-7xl scroll-mt-8 px-5 py-16 sm:px-8 sm:py-22 lg:px-10" tabindex="-1">
        <div data-reveal class="max-w-2xl">
          <h2
            class="font-display text-4xl leading-[1.05] tracking-[-0.025em] text-[#173d2e] sm:text-5xl lg:text-[3.5rem]"
          >
            Tu evento empieza con la lista.
          </h2>
          <p class="mt-4 text-base leading-relaxed text-[#415d50] sm:text-lg">
            Encuentra a cualquier invitado y ten a mano sus datos de contacto, restricciones alimentarias y notas.
          </p>
        </div>
        <div class="mt-8 grid gap-4 sm:mt-10 sm:grid-cols-2 lg:grid-cols-3">
          <article
            v-for="(feature, index) in guestFeatures"
            :key="feature.title"
            data-reveal
            :style="{ '--reveal-delay': index * 180 + 'ms' }"
            class="group card rounded-2xl border border-[#dbe3d6] bg-white transition-colors duration-700 hover:border-[#97b2a2] motion-safe:transition-[border-color,box-shadow,translate] motion-safe:hover:-translate-y-1.5 motion-safe:hover:shadow-lg motion-safe:hover:shadow-[#234b3c]/10"
          >
            <div class="card-body gap-3 p-5 sm:p-6">
              <span
                :class="feature.color"
                class="grid size-11 place-items-center rounded-xl motion-safe:transition-transform motion-safe:duration-700 motion-safe:group-hover:rotate-[-8deg] motion-safe:group-hover:scale-110"
              >
                <component :is="feature.icon" class="size-5" aria-hidden="true" />
              </span>
              <h3 class="mt-1 font-display text-2xl leading-tight text-[#173d2e]">{{ feature.title }}</h3>
              <p class="text-base leading-relaxed text-[#415d50]">{{ feature.text }}</p>
            </div>
          </article>
        </div>
      </section>

      <section id="mesas-y-asientos" class="mx-auto max-w-7xl scroll-mt-8 px-5 pb-16 sm:px-8 sm:pb-22 lg:px-10">
        <div
          class="grid gap-6 rounded-3xl border border-[#e4e7da] bg-[#f5f5ec] p-5 sm:p-8 lg:grid-cols-[1.2fr_.8fr] lg:items-center lg:gap-12"
        >
          <div data-reveal>
            <h2 class="font-display text-3xl leading-tight tracking-[-0.02em] text-[#173d2e] sm:text-4xl">
              Mesas y asientos
            </h2>
            <ul class="mt-5 grid gap-3">
              <li v-for="feature in seatingFeatures" :key="feature.title" class="flex items-start gap-3">
                <component :is="feature.icon" class="mt-1 size-4 shrink-0 text-[#2b5a46]" aria-hidden="true" />
                <div>
                  <h3 class="text-base font-bold">{{ feature.title }}</h3>
                  <p class="mt-0.5 leading-snug text-[#415d50]">{{ feature.text }}</p>
                </div>
              </li>
            </ul>
          </div>

          <div
            data-reveal
            class="seating-art mx-auto w-full max-w-md rounded-2xl border border-[#d8e2d5] bg-[#fffefa] p-3.5 sm:p-4"
            aria-hidden="true"
          >
            <p class="mb-3 flex items-center gap-2 text-sm font-bold text-[#28513d]">
              <LayoutGrid class="size-4" /> Plano del salón
            </p>
            <div
              class="seating-board grid grid-cols-2 gap-2 rounded-xl border border-[#dde5d9] px-3 py-4 sm:gap-4 sm:px-5"
            >
              <div
                v-for="table in 2"
                :key="table"
                class="seating-table mx-auto grid grid-cols-[.6rem_1fr_.6rem] grid-rows-[.55rem_1fr_.55rem] place-items-center gap-1.5 sm:gap-2"
              >
                <span class="col-start-2 row-start-1 h-full w-5 rounded-sm bg-[#a4bb9e]"></span>
                <span class="col-start-1 row-start-2 h-5 w-full rounded-sm bg-[#a4bb9e]"></span>
                <span
                  class="col-start-2 row-start-2 grid size-12 place-items-center border border-[#cbbb9f] bg-[#f6e8d4] text-xs font-bold text-[#614835] sm:size-16"
                  :class="table === 1 ? 'rounded-full' : 'rounded-xl'"
                >
                  {{ table }}
                </span>
                <span class="col-start-3 row-start-2 h-5 w-full rounded-sm bg-[#a4bb9e]"></span>
                <span class="col-start-2 row-start-3 h-full w-5 rounded-sm bg-[#a4bb9e]"></span>
              </div>
              <p
                class="seating-zone col-span-2 rounded-lg border border-dashed border-[#97afa2] bg-[#e2eee6] px-2 py-1.5 text-center text-xs font-semibold text-[#315947]"
              >
                Pista de baile
              </p>
            </div>
          </div>
        </div>
      </section>

      <section class="px-5 pb-14 sm:px-8 sm:pb-18 lg:px-10">
        <div
          class="home-grid relative isolate mx-auto max-w-[75rem] overflow-hidden rounded-3xl bg-[#204c3b] px-5 py-11 text-center text-white sm:px-10 sm:py-14"
        >
          <div data-reveal>
            <h2 class="font-display text-4xl leading-tight tracking-[-0.02em] sm:text-5xl">Crea tu primer evento.</h2>
            <p class="mx-auto mt-3 max-w-xl text-base leading-relaxed text-[#edf3e5] sm:text-lg">
              Todas las funciones de Treenvite son gratuitas.
            </p>
            <RouterLink
              :to="auth.user ? '/events' : '/auth/register'"
              class="btn mt-6 min-h-12 rounded-full border-[#f7ecdb] bg-[#f7ecdb] px-6 text-base text-[#204c3b] hover:border-white hover:bg-white"
            >
              {{ auth.user ? 'Ir a mis eventos' : 'Crear cuenta gratis' }}
            </RouterLink>
          </div>
        </div>
      </section>

      <section id="datos-de-google" class="scroll-mt-8 border-t border-[#e8e5d9] bg-[#f5f5ec]">
        <div class="mx-auto grid max-w-7xl gap-5 px-5 py-10 sm:px-8 lg:grid-cols-[.85fr_1.15fr] lg:gap-10 lg:px-10">
          <div>
            <h2 class="font-display text-3xl text-[#173d2e]">Acceso y privacidad</h2>
            <p class="mt-2 text-base leading-relaxed text-[#415d50]">
              Regístrate con tu correo y contraseña o inicia sesión con Google.
            </p>
          </div>

          <details open class="group rounded-2xl border border-[#dbe3d6] bg-[#fffdf8]">
            <summary
              class="flex min-h-14 cursor-pointer list-none items-center gap-3 rounded-2xl px-4 py-3 font-bold focus-visible:outline-2 sm:px-5 [&::-webkit-details-marker]:hidden"
            >
              <ShieldCheck class="size-5 shrink-0 text-[#2b5a46]" aria-hidden="true" />
              Uso de datos de Google
              <ChevronDown
                class="ml-auto size-5 shrink-0 motion-safe:transition-transform group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>
            <div class="px-4 pb-5 text-base leading-relaxed text-[#415d50] sm:px-5">
              <p>
                Si eliges continuar con Google, Treenvite recibe tu identificador de cuenta, nombre, correo electrónico
                verificado y foto de perfil para crear o identificar tu cuenta e iniciar tu sesión.
              </p>
              <ul class="my-4 space-y-2">
                <li class="flex gap-2">
                  <Check class="mt-1 size-4 shrink-0 text-[#2b5a46]" aria-hidden="true" />
                  No solicitamos acceso a Google Drive, Calendar, Contactos ni a tus correos.
                </li>
                <li class="flex gap-2">
                  <Check class="mt-1 size-4 shrink-0 text-[#2b5a46]" aria-hidden="true" />
                  No vendemos tus datos ni los usamos para publicidad personalizada.
                </li>
              </ul>
              <RouterLink to="/privacidad" class="link rounded-sm font-bold text-[#28513d]">
                Leer el aviso de privacidad
              </RouterLink>
            </div>
          </details>
        </div>
      </section>
    </main>

    <footer class="border-t border-[#e8e5d9]">
      <div
        class="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-5 py-7 text-center sm:px-8 lg:flex-row lg:px-10"
      >
        <RouterLink to="/" aria-label="Treenvite, inicio" class="rounded-lg focus-visible:outline-2"
          ><BrandMark
        /></RouterLink>
        <LegalLinks class="text-sm opacity-100 text-[#415d50]" />
        <p class="text-sm text-[#415d50]">© 2026 Treenvite</p>
      </div>
    </footer>
  </div>
</template>

<style scoped>
.home-hero {
  background: radial-gradient(ellipse at 0 15%, #f6eee0 0, transparent 57%), #fffdf8;
}

.home-primary {
  border-color: #a4412c;
  background: #a4412c;
  color: white;
}

.home-primary:hover {
  border-color: #873322;
  background: #873322;
}

.home-grid::before {
  position: absolute;
  z-index: -1;
  inset: 0;
  border-radius: inherit;
  background-image:
    radial-gradient(ellipse at 90% 0, #81a6784d, transparent 75%), linear-gradient(#e9f3da24 1px, transparent 1px),
    linear-gradient(90deg, #e9f3da24 1px, transparent 1px);
  background-size:
    auto,
    2rem 2rem,
    2rem 2rem;
  background-position: center;
  content: '';
  pointer-events: none;
}

.seating-board {
  background-color: #f6f7ef;
  background-image: linear-gradient(#dbe5d8 1px, transparent 1px), linear-gradient(90deg, #dbe5d8 1px, transparent 1px);
  background-position: center;
  background-size: 1rem 1rem;
}

@media (prefers-reduced-motion: no-preference) {
  .home-intro > *,
  .home-revealed {
    animation: home-rise 1.45s cubic-bezier(0.33, 0, 0.2, 1) var(--reveal-delay, 0ms) both;
  }

  .home-intro > :nth-child(2) {
    --reveal-delay: 190ms;
  }

  .home-intro > :nth-child(3) {
    --reveal-delay: 380ms;
  }

  .home-intro > :nth-child(4) {
    --reveal-delay: 570ms;
  }

  .seating-art.home-revealed .seating-table,
  .seating-art.home-revealed .seating-zone {
    animation: seating-place 1.6s cubic-bezier(0.33, 0, 0.2, 1) var(--seat-delay, 250ms) both;
  }

  .seating-table:nth-child(2) {
    --seat-delay: 500ms;
  }

  .seating-zone {
    --seat-delay: 740ms;
  }

  @keyframes home-rise {
    from {
      opacity: 0.35;
      transform: translateY(1.75rem);
    }
  }

  @keyframes seating-place {
    from {
      opacity: 0;
      transform: translateY(1rem) scale(0.87);
    }
  }
}
</style>
