<script setup lang="ts">
import { Check, List, Network } from '@lucide/vue'

const guests = [
  { name: 'Ana Torres', initials: 'AT', group: 'Familia', confirmed: true },
  { name: 'Mateo Ruiz', initials: 'MR', group: 'Amigos', confirmed: true },
  { name: 'Sofía Cruz', initials: 'SC', group: 'Familia', confirmed: false },
]
const confirmedCount = guests.filter((guest) => guest.confirmed).length
</script>

<template>
  <div
    class="guest-art relative isolate min-w-0 overflow-hidden rounded-[1.8rem] bg-[#204c3b] p-3.5 sm:rounded-[2.25rem] sm:p-7 lg:p-6 xl:p-8"
    aria-hidden="true"
  >
    <div
      class="guest-list relative z-10 rounded-[1.35rem] border border-[#dbe5d8] bg-[#fffefa] p-3 text-[#213c31] shadow-xl shadow-[#112f22]/20 sm:mx-5 sm:p-5"
    >
      <div class="mb-3 flex items-center gap-2.5 sm:mb-4">
        <span class="grid size-9 shrink-0 place-items-center rounded-lg bg-[#e7eee1] text-[#28513d] sm:size-11">
          <List class="size-5" />
        </span>
        <p class="text-base font-bold sm:text-lg">Lista de invitados</p>
      </div>

      <ul class="grid gap-1.5 sm:gap-2">
        <li
          v-for="(guest, index) in guests"
          :key="guest.name"
          :style="{ '--row-delay': 350 + index * 230 + 'ms' }"
          class="guest-row flex items-center gap-2 rounded-xl bg-[#f4f5ee] px-2.5 py-2.5 sm:gap-3 sm:px-3"
        >
          <span
            class="hidden size-8 shrink-0 place-items-center rounded-full bg-[#e3ebde] text-xs font-bold text-[#335b48] min-[375px]:grid sm:size-9"
          >
            {{ guest.initials }}
          </span>
          <div class="min-w-0 flex-1">
            <p class="text-sm leading-tight font-bold">{{ guest.name }}</p>
            <p class="mt-0.5 text-xs text-[#496357]">{{ guest.group }}</p>
          </div>
          <span
            class="shrink-0 rounded-full px-2 py-1 text-xs font-bold sm:px-3"
            :class="guest.confirmed ? 'bg-[#e1ecdf] text-[#28513d]' : 'bg-[#faebd2] text-[#674c24]'"
          >
            {{ guest.confirmed ? 'Confirmó' : 'Pendiente' }}
          </span>
        </li>
      </ul>
    </div>

    <div class="relative mx-auto mt-3 grid max-w-lg grid-cols-2 items-start gap-2.5 sm:mt-4 sm:gap-4">
      <div
        class="guest-note guest-relations rounded-2xl border border-[#d3e0cf] bg-[#e9f0e5] px-2.5 py-3 text-center text-[#244c3a] shadow-lg shadow-[#112f22]/20 sm:p-4"
      >
        <p class="flex items-center justify-center gap-1.5 text-xs font-bold sm:text-sm">
          <Network class="hidden size-4 shrink-0 min-[375px]:block" />
          Árbol de relaciones
        </p>
        <div class="mt-3 flex flex-col items-center">
          <span class="size-3 rounded-full bg-[#356851]"></span>
          <span class="guest-branch h-2 w-px origin-top bg-[#739987]"></span>
          <span class="guest-branch guest-branch-wide h-px w-1/2 bg-[#739987]"></span>
          <div class="grid w-full grid-cols-2 text-[0.6875rem] leading-tight font-bold sm:text-xs">
            <span class="flex flex-col items-center"
              ><span class="guest-branch h-2 w-px origin-top bg-[#739987]"></span>Familia</span
            >
            <span class="flex flex-col items-center"
              ><span class="guest-branch h-2 w-px origin-top bg-[#739987]"></span>Amigos</span
            >
          </div>
        </div>
      </div>

      <div
        class="guest-note guest-status rounded-2xl border border-[#eddfc8] bg-[#fff1da] px-2.5 py-3 text-[#60442c] shadow-lg shadow-[#112f22]/20 sm:mt-3 sm:p-4"
      >
        <p class="flex items-center gap-1.5 text-xs font-bold sm:text-sm">
          <Check class="hidden size-4 shrink-0 min-[375px]:block" />
          Confirmaciones
        </p>
        <p class="mt-2 text-lg leading-none font-bold sm:text-xl">{{ confirmedCount }} de {{ guests.length }}</p>
        <div class="mt-2.5 h-1.5 overflow-hidden rounded-full bg-[#e8d6b6]">
          <div
            class="guest-progress h-full origin-left rounded-full bg-[#31624c]"
            :style="{ width: (confirmedCount / guests.length) * 100 + '%' }"
          ></div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.guest-art::before {
  position: absolute;
  z-index: -1;
  inset: 0;
  background:
    radial-gradient(ellipse at 15% 0, #94b88365, transparent 70%), linear-gradient(#e7f0d923 1px, transparent 1px),
    linear-gradient(90deg, #e7f0d923 1px, transparent 1px);
  background-size:
    auto,
    2rem 2rem,
    2rem 2rem;
  content: '';
}

.guest-art::after {
  position: absolute;
  z-index: -1;
  inset: -35%;
  background: radial-gradient(ellipse at center, #c1d89b3b, transparent 55%);
  transform: translate(25%, 20%);
  content: '';
}

@media (prefers-reduced-motion: no-preference) {
  .guest-art::after {
    animation: guest-light 4s ease-in-out both;
  }

  .guest-list,
  .guest-row,
  .guest-note {
    animation: guest-appear var(--entry-duration, 1.35s) cubic-bezier(0.33, 0, 0.2, 1) var(--entry-delay, 0ms) both;
  }

  .guest-list {
    --entry-duration: 1.65s;
    --entry-delay: 180ms;
    --entry-offset: 2.25rem;
  }

  .guest-row {
    --entry-delay: var(--row-delay);
    --entry-direction: -1.5rem;
    --entry-offset: 0.3rem;
  }

  .guest-relations {
    --entry-delay: 780ms;
  }

  .guest-status {
    --entry-delay: 1080ms;
  }

  .guest-branch {
    animation: guest-branch-grow 1.5s ease-in-out 1.45s both;
  }

  .guest-branch-wide,
  .guest-progress {
    animation: guest-progress-grow 1.65s ease-in-out 1.55s both;
  }

  @keyframes guest-appear {
    from {
      opacity: 0;
      transform: translate(var(--entry-direction, 0px), var(--entry-offset, 1.75rem));
    }
  }

  @keyframes guest-progress-grow {
    from {
      transform: scaleX(0.05);
    }
  }

  @keyframes guest-branch-grow {
    from {
      transform: scaleY(0.08);
    }
  }

  @keyframes guest-light {
    from {
      transform: translate(-35%, -24%);
    }
  }
}
</style>
