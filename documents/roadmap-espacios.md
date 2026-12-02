# Roadmap: diseño de espacios y seating en Treenvite

Fuente: análisis comparativo con SocialTables (planes públicos, editor 2D/3D, seating, check-in y colaboración) frente al estado actual de Treenvite.

## Hallazgo clave

Treenvite ya tiene el núcleo de espacios. La propuesta es evolutiva, no empezar de cero.

Backend verificado:

- `backend/src/seating/seating.entities.ts`: `SeatingRevision`, `SeatingSpace`, `SeatingObject`, `SeatingAssignment`.
- `backend/src/seating/seating.service.ts`: `mutate()` con lock más versión optimista y 409 `SEATING_VERSION_CONFLICT`; `assign()` valida mismo evento, mesa real, `rsvp != declined` y cupo con acompañantes.
- `backend/src/guests/entities/guest.entity.ts`: `parentId` como lista de adyacencia con `RESTRICT`, sin borrado implícito de descendientes.
- `backend/src/guests/guests.service.ts`: `remove()` exige reasignar hijos con 409 `GUEST_HAS_CHILDREN`; `exportCsv()` tiene 10 columnas sin mesa ni silla.
- `backend/src/access-codes/access-codes.service.ts`: código legible `TV-XXXXXXXX` distinto del uuid interno, con hash y sufijo visible.
- `backend/src/app.module.ts:64`: `synchronize: true`.

Frontend verificado:

- `frontend/src/seating/model.ts`: `Workspace`, `groupsByTable`, `seatLayout`, `tableLabel`.
- `frontend/src/seating/SeatingEditor.vue`: cambios con versión optimista y reintento tras conflicto.
- `frontend/src/seating/PlanCanvas.vue`: viewport con VueFlow más SVG propio con mover, rotar, redimensionar, rejilla y límites de sala.
- `frontend/src/seating/PlanScene.vue`: asientos numerados y sobrecupo en rojo.
- `frontend/src/seating/TableAssignments.vue`: asignación por formulario, sin arrastrar y soltar.
- `frontend/src/seating/pdf.ts`: exportación PDF con plano y listado por mesa.
- `frontend/src/views/events/EventGuestsView.vue`: métricas básicas y exportación CSV.
- `frontend/src/seating/model.spec.ts`: solo cubre `model.ts`; `TableAssignments.vue` no tiene spec propio y no hay CI configurada.

## Referencia SocialTables

Capacidades confirmadas en su sitio público:

- Diagramas 2D a escala con más de 700 objetos: mesas, sillas, escenarios y equipo AV, con arrastrar y soltar.
- Vistas 3D fotorrealistas para validar el montaje sin visita física.
- Seating con asignación por mesa y silla, auto-seat, etiquetas de mesa, grupos VIP o familia, y reportes de menú y alergias por asiento.
- Colaboración en tiempo real con comentarios, permisos, enlace público y PDF.
- Check-in móvil con búsqueda, escaneo, asiento asignado, lista maestra en tiempo real y modo sin conexión.
- Plantillas reutilizables, favoritos, layouts por sala, numeración de mesas y estados del diagrama.
- Precios públicos de referencia para planificadores desde plan gratuito limitado hasta planes Pro, Premium y Enterprise con registros, campos personalizados y check-in.

No verificado y fuera de compromiso: número exacto de planos de venues, límites por superficie, API pública e integraciones amplias, detalle de reportes post-evento, BEO con IA y sincronización bidireccional con registros externos.

## Brecha priorizada

### P0: terminar el flujo vendible

- CSV sin columnas de mesa, silla, plazas ni espacio.
- Métricas sin ocupación por espacio o mesa: porcentaje ocupado, sobrecupo, sin asignar y confirmados sin mesa.
- Editor funcional, pero pendiente de verificación real de accesibilidad, foco visible, etiquetas y móvil.

### P1: diferenciación

- Sin arrastrar invitados a mesa o silla ni mover grupos entre mesas.
- Sin deshacer local, multiselección ni guías de alineación.
- Versionado colaborativo solo en seating; no extendido a invitados o eventos.

### P2 y modelo futuro

- `SeatingSpace` es plano por evento, sin jerarquía `Venue`, `Floor` o `Room`.
- Sin entidad explícita de mesa ni de silla: la silla es un número libre con unicidad por mesa.
- Sin vista 3D.
- Sin presencia o cursores en tiempo real; los conflictos se resuelven con reintento.

## Roadmap propuesto

### P0

1. Añadir Mesa, Silla, Plazas y Espacio a la exportación CSV, con aviso cuando el invitado no tenga mesa.
2. Añadir tarjetas de ocupación por espacio y mesa reutilizando `groupsByTable` y el cálculo de sobrecupo existente.
3. Pulir accesibilidad y responsive del editor sin cambiar su arquitectura.

Criterio terminado: compila frontend y backend, conserva datos sin borrar asignaciones al editar espacios, cubre estados vacío, error y carga, y el CSV abre en Excel y Sheets con tildes.

### P1

1. Arrastrar invitados desde la lista hasta mesa o silla y moverlos entre mesas, manteniendo el formulario actual como alternativa de teclado.
2. Deshacer local para cambios del plano.
3. Mantener coherencia entre PDF y CSV con asiento.

Criterio terminado: mismo que P0, más prueba con dos editores concurrentes sin pérdida ante conflicto de versión y sin regresión en móvil.

### P2, solo si lo piden usuarios

1. Vista previa 2.5D isométrica de solo lectura del mismo modelo, cargada bajo demanda.
2. Presencia colaborativa sin edición simultánea byte a byte.

Criterio terminado: mismo que P1, más bundle medido, importación diferida y degradado sin WebGL.

## Propuesta de modelo futuro

Solo cuando P0 y P1 lo necesiten:

- Añadir `Venue`, `Floor` y `Room` opcionales por encima de `SeatingSpace`, con borrado en cascada hacia abajo y sin borrar nunca invitados.
- Valorar entidad lógica de mesa 1 a 1 con `SeatingObject` para reglas propias sin afectar mobiliario.
- Valorar entidad explícita de silla con número estable por mesa, para evitar sillas fantasma al reducir capacidad.
- Añadir `eventId` desnormalizado donde ayude a impedir asignaciones entre eventos.
- Mantener IDs uuid generados por el servidor y códigos compartibles distintos del ID interno.
- Extender el versionado optimista por evento a las nuevas entidades.

## Riesgos y límites

- `synchronize: true` puede alterar el esquema automáticamente; documenta cada cambio de entidad.
- No registres datos personales de invitados en logs: nombre, correo, teléfono, dieta, notas o acompañantes.
- Sanea el mensaje 409 de capacidad porque actualmente puede exponer el nombre del invitado.
- Borrar espacio o mesa solo elimina objetos y asignaciones hijas, nunca invitados.
- Borrar invitado con hijos sigue exigiendo reasignar `parentId`.
- Costes por iteración del roadmap son estimaciones, no compromisos medidos.
- Responsive se basa hoy en Tailwind, DaisyUI y `matchMedia`; falta prueba manual en móvil real.
