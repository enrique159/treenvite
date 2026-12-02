<script setup lang="ts">
import { BookOpen, CircleHelp } from '@lucide/vue'
import BrandMark from '../components/BrandMark.vue'
import LegalLinks from '../components/LegalLinks.vue'
import { useAuthStore } from '../stores/auth'

const auth = useAuthStore()
const supportEmail = 'enrique159624873@gmail.com'

const sections = [
  { href: '#primeros-pasos', label: 'Primeros pasos' },
  { href: '#invitados', label: 'Invitados' },
  { href: '#mesas', label: 'Mesas' },
  { href: '#compartir', label: 'Compartir y colaborar' },
  { href: '#exportar', label: 'Exportar' },
  { href: '#api', label: 'API' },
  { href: '#cuenta', label: 'Cuenta y soporte' },
]
</script>

<template>
  <div class="min-h-screen bg-base-100">
    <header class="border-b border-base-300 bg-base-100">
      <div class="mx-auto flex max-w-5xl items-center justify-between gap-4 px-5 py-4 sm:px-8">
        <RouterLink :to="auth.user ? '/events' : '/'" aria-label="Volver a Treenvite">
          <BrandMark />
        </RouterLink>
        <RouterLink :to="auth.user ? '/events' : '/'" class="btn btn-ghost btn-sm">
          {{ auth.user ? 'Volver a la plataforma' : 'Volver al inicio' }}
        </RouterLink>
      </div>
    </header>

    <main class="mx-auto w-full max-w-3xl px-5 py-10 sm:px-8 sm:py-14">
      <p class="text-xs font-bold uppercase tracking-[0.18em] text-primary">Ayuda</p>
      <h1 class="mt-2 flex items-center gap-3 font-display text-4xl text-secondary sm:text-5xl">
        <CircleHelp class="size-9 shrink-0 text-primary" aria-hidden="true" />Centro de ayuda
      </h1>
      <p class="mt-4 max-w-2xl text-sm leading-6 opacity-65 sm:text-base">
        Aprende a crear tu evento, organizar invitados y mesas, compartir el acceso y exportar tu lista, paso a paso.
      </p>

      <nav class="mt-8 rounded-xl border border-base-300 bg-base-200/60 p-4" aria-label="Contenido de la ayuda">
        <ul class="flex flex-wrap gap-2">
          <li v-for="section in sections" :key="section.href">
            <a :href="section.href" class="btn btn-ghost btn-sm">{{ section.label }}</a>
          </li>
        </ul>
      </nav>

      <div class="mt-10 grid gap-6">
        <section id="primeros-pasos" class="card scroll-mt-8 border border-base-300 bg-base-100 shadow-sm">
          <div class="card-body">
            <h2 class="card-title font-display text-2xl">Crea tu primer evento</h2>
            <ol class="mt-2 grid list-decimal gap-2 pl-5 text-sm leading-6 opacity-80">
              <li>Ve a <strong>Mis eventos</strong> desde el menú principal.</li>
              <li>Pulsa <strong>Crear evento</strong>.</li>
              <li>Completa el nombre, el tipo, la fecha, la ubicación y el color del evento.</li>
              <li>
                Guarda el evento: verás sus pestañas <strong>Lista</strong>, <strong>Árbol</strong> y
                <strong>Mesas</strong>.
              </li>
            </ol>
            <div class="mt-4 flex flex-wrap gap-2">
              <RouterLink to="/events/new" class="btn btn-primary btn-sm">Crear evento</RouterLink>
              <RouterLink to="/events" class="btn btn-outline btn-sm">Mis eventos</RouterLink>
            </div>
          </div>
        </section>

        <section id="invitados" class="card scroll-mt-8 border border-base-300 bg-base-100 shadow-sm">
          <div class="card-body">
            <h2 class="card-title font-display text-2xl">Gestiona tus invitados</h2>
            <ol class="mt-2 grid list-decimal gap-2 pl-5 text-sm leading-6 opacity-80">
              <li>Abre tu evento y entra a la pestaña <strong>Lista</strong>.</li>
              <li>Pulsa <strong>Agregar</strong> y completa el nombre y los datos de contacto de la persona.</li>
              <li>Indica su grupo, su relación, su estado de confirmación y sus acompañantes.</li>
              <li>
                Para modificar a alguien, elige <strong>Editar</strong> en su fila; para quitarlo, usa
                <strong>Eliminar</strong> y confirma la acción.
              </li>
              <li>
                Usa el buscador para encontrar por nombre, correo o teléfono, y el filtro para ver confirmados,
                pendientes o quienes no asisten.
              </li>
              <li>Cambia a la pestaña <strong>Árbol</strong> para ver las relaciones entre invitados.</li>
            </ol>
          </div>
        </section>

        <section id="mesas" class="card scroll-mt-8 border border-base-300 bg-base-100 shadow-sm">
          <div class="card-body">
            <h2 class="card-title font-display text-2xl">Organiza las mesas</h2>
            <ol class="mt-2 grid list-decimal gap-2 pl-5 text-sm leading-6 opacity-80">
              <li>Abre tu evento y entra a la pestaña <strong>Mesas</strong>.</li>
              <li>Crea tus mesas y asigna a cada invitado su lugar.</li>
              <li>Revisa que nadie quede sin asiento antes del evento.</li>
            </ol>
          </div>
        </section>

        <section id="compartir" class="card scroll-mt-8 border border-base-300 bg-base-100 shadow-sm">
          <div class="card-body">
            <h2 class="card-title font-display text-2xl">Comparte y colabora</h2>
            <h3 class="mt-2 font-semibold">Acceso temporal con código</h3>
            <ol class="mt-1 grid list-decimal gap-2 pl-5 text-sm leading-6 opacity-80">
              <li>En tu evento, entra a <strong>Ajustes</strong> y busca <strong>Códigos temporales</strong>.</li>
              <li>Genera un código y pulsa <strong>Copiar</strong> para compartirlo.</li>
              <li>Quien lo reciba debe entrar a <strong>Acceder con código</strong> y escribirlo.</li>
            </ol>
            <h3 class="mt-4 font-semibold">Colaboradores permanentes</h3>
            <ol class="mt-1 grid list-decimal gap-2 pl-5 text-sm leading-6 opacity-80">
              <li>En <strong>Ajustes</strong>, busca la sección <strong>Colaboradores</strong>.</li>
              <li>Invita por correo a quien te ayudará a organizar el evento.</li>
            </ol>
            <div class="mt-4">
              <RouterLink to="/join" class="btn btn-outline btn-sm">Acceder con código</RouterLink>
            </div>
          </div>
        </section>

        <section id="exportar" class="card scroll-mt-8 border border-base-300 bg-base-100 shadow-sm">
          <div class="card-body">
            <h2 class="card-title font-display text-2xl">Exporta tu lista</h2>
            <ol class="mt-2 grid list-decimal gap-2 pl-5 text-sm leading-6 opacity-80">
              <li>Abre tu evento en la pestaña <strong>Lista</strong>.</li>
              <li>Pulsa <strong>Exportar</strong> para descargar tu lista en formato CSV.</li>
              <li>Abre el archivo en tu hoja de cálculo favorita.</li>
            </ol>
          </div>
        </section>

        <section id="api" class="card scroll-mt-8 border border-base-300 bg-base-100 shadow-sm">
          <div class="card-body">
            <h2 class="card-title font-display text-2xl">Conecta la API</h2>
            <ol class="mt-2 grid list-decimal gap-2 pl-5 text-sm leading-6 opacity-80">
              <li>Si eres propietario del evento, entra a su pestaña <strong>API</strong>.</li>
              <li>Crea un token de lectura o de lectura y escritura.</li>
              <li>Guarda el secreto en un lugar seguro: se muestra una sola vez.</li>
              <li>Sigue la <strong>Documentación API</strong> para consultar y actualizar invitados.</li>
            </ol>
            <div class="mt-4">
              <RouterLink to="/documentacion/api" class="btn btn-outline btn-sm">
                <BookOpen class="size-4" aria-hidden="true" />Documentación API
              </RouterLink>
            </div>
          </div>
        </section>

        <section id="cuenta" class="card scroll-mt-8 border border-base-300 bg-base-100 shadow-sm">
          <div class="card-body">
            <h2 class="card-title font-display text-2xl">Tu cuenta y soporte</h2>
            <ol class="mt-2 grid list-decimal gap-2 pl-5 text-sm leading-6 opacity-80">
              <li>
                Pulsa tu avatar, abajo del menú principal, para abrir la <strong>Configuración de cuenta</strong>.
              </li>
              <li>Ahí puedes revisar tus datos, tus avisos legales y cerrar tu sesión.</li>
              <li>
                Si algo no funciona, escríbenos a
                <a class="link link-primary" :href="`mailto:${supportEmail}`">{{ supportEmail }}</a
                >.
              </li>
            </ol>
          </div>
        </section>
      </div>

      <div class="mt-10 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm">
        <RouterLink to="/terminos" class="link link-primary">Términos y condiciones</RouterLink>
        <RouterLink to="/privacidad" class="link link-primary">Aviso de privacidad</RouterLink>
      </div>
    </main>

    <footer class="border-t border-base-300 bg-base-200 px-5 py-8 sm:px-10">
      <div class="mx-auto flex max-w-3xl flex-col items-center justify-between gap-5 sm:flex-row">
        <LegalLinks /><a href="#primeros-pasos" class="link link-hover text-xs">Volver arriba</a>
      </div>
    </footer>
  </div>
</template>
