# Edición silenciosa y tiempo real en el plano de mesas

Implementación del rebote al arrastrar (edición optimista) y del canal WebSocket
para edición colaborativa del plano. Cubre `frontend/src/seating/` y
`backend/src/seating/`.

## 1. Problema original

Al soltar un objeto arrastrado, `PlanCanvas` limpiaba su vista previa local y
`SeatingEditor.change()` hacía `PUT` + `refresh()` completo con la UI bloqueada
(`savingDisabled`). Entre ambos momentos el objeto se pintaba desde los datos
viejos: volvía a su posición previa y luego saltaba a la nueva.

## 2. Qué se hizo

### Fase 0 — Edición optimista silenciosa

- `SeatingEditor.vue` mantiene una copia autoritativa del servidor y una cola
  secuencial de cambios optimistas. Cada `PUT` utiliza la última versión
  confirmada y los cambios posteriores permanecen visibles mientras se guarda.
- Un fallo pausa la cola sin perder los cambios posteriores. El usuario puede
  reintentar o descartar el cambio fallido. Ante un 409 se recupera el estado
  del servidor y se solicita una decisión explícita; ante fallos de red se
  reconcilia el estado porque el servidor pudo haber recibido la operación.
- Las acciones estructurales se bloquean durante un gesto o guardado pendiente.
  Las actualizaciones remotas se aplazan durante el arrastre, para que una
  versión nueva no convierta silenciosamente un objeto obsoleto en autoritativo.

### Fase 1 — WebSocket colaborativo

- El namespace `/seating` usa la cookie JWT, un token CSRF ligado a la sesión y
  el origen permitido. Comprueba la sesión y el acceso actual antes de enviar
  datos, y verifica el rol al recibir movimientos. Las sesiones revocadas se
  desconectan; al perder acceso al evento, el cliente abandona la sala.
- El servidor difunde versiones, movimientos efímeros y presencia; la escritura
  autoritativa sigue siendo REST con control de versión. El envío de versiones
  no convierte una escritura REST correcta en un error si falla el canal.
- El cliente muestra contornos temporales durante movimientos remotos, elimina
  los fantasmas a los 2,5 segundos y cuenta conexiones para la presencia.
  Al reconectar vuelve a unirse y solicita el estado actual. Las respuestas GET
  antiguas no reemplazan el resultado de un guardado más reciente.
- El CSRF se deriva de la sesión mediante HMAC, de modo que varias pestañas de
  la misma sesión no invalidan sus tokens entre sí. El cliente renueva una vez
  un token antiguo ante el rechazo explícito `INVALID_CSRF_TOKEN`. Durante el
  despliegue, las pestañas que todavía ejecuten el cliente anterior pueden
  necesitar una recarga.
- No se agregaron ni modificaron entidades; no se requiere migración. TypeORM
  conserva la configuración existente de `synchronize: true`.

## 3. Pruebas

- Las pruebas unitarias cubren la cola, conflictos, recuperación de cambios,
  carreras entre consultas y guardados, expiración de fantasmas, autorización
  del socket y presencia de varias conexiones.
- Las pruebas E2E con MySQL comprueban que dos tokens CSRF de una misma sesión
  pueden guardar cambios y que una sesión revocada deja de ser válida.
- En Edge, con dos pestañas y servicios auxiliares conectados a la base de
  pruebas, se verificaron sincronización entre pestañas, presencia, desconexión,
  recuperación de errores de red, conflicto 409 y reintento. También se revisó
  la interfaz con un ancho de 320 px. No se verificaron dos perfiles de usuario
  diferentes ni la aparición del fantasma fotograma por fotograma en Edge.

## 4. Guía E2E en navegador para un agente de IA

Objetivo: demostrar sin rebote y con colaboración real, sin tocar la BD de
desarrollo (`treenvite`).

### 4.1. Preparación (una vez por máquina)

1. MySQL local escuchando en `127.0.0.1:3306` (probar con
   `(</dev/tcp/127.0.0.1/3306 && echo UP)`).
2. Crear BD temporal (credenciales en `backend/.env.test`, nunca imprimirlas):
   `CREATE DATABASE treenvite_e2e_browser CHARACTER SET utf8mb4`.
3. Dos cuentas de prueba: registrar dos usuarios distintos desde la UI o por
   API y verificarles el correo en la BD temporal
   (`UPDATE users SET emailVerifiedAt = NOW() WHERE email = ?`). El segundo
   usuario debe ser colaborador del evento (pestaña "Ajustes" → "Invitar" por
   correo, y aceptar) o dueño del mismo evento si se prueba con dos sesiones
   del mismo usuario.

### 4.2. Arranque

```bash
cd backend
DB_NAME=treenvite_e2e_browser PORT=3333 yarn start
```

```bash
cd frontend
yarn dev
```

- Frontend en `http://localhost:5173`, API en `http://127.0.0.1:3333`.
- Si el puerto 3333 está ocupado por el dev habitual, usa otro `PORT=` libre.

### 4.3. Escenario A — Arrastrar sin rebote (un navegador)

1. Entra con el usuario 1, abre un evento y ve a
   `/events/<id>/seating` (ruta `event-seating`).
2. Si no hay espacio: "Crear primer espacio". Si no hay mesa: "Añadir" →
   "Mesa".
3. Arrastra una mesa a una posición claramente distinta y suelta.
4. Verifica, cuadro por cuadro si la herramienta lo permite:
   - La mesa **no vuelve** a su posición anterior en ningún momento.
   - Aparece "Sincronizando…" y luego "Guardado" (región `role="status"`).
   - Durante "Sincronizando…" puedes arrastrar otra mesa sin bloqueo.
5. Recarga la página: la mesa sigue en su destino (persistencia real).
6. Criterio: 0 fotogramas con la posición vieja tras soltar + 1 solo PUT por
   gesto en la pestaña de red.

### 4.4. Escenario B — Tiempo real (dos navegadores/perfiles)

1. Sesión 1 (usuario 1) y sesión 2 (usuario 2, colaborador con rol editor) en
   el mismo `/events/<id>/seating`. Recomendado: una normal y una de incógnito
   para aislar cookies.
2. En la sesión 2, arrastra una mesa **sin soltar**: la sesión 1 debe mostrar
   el fantasma discontinuo en la misma zona en < 1 s.
3. Suelta en la sesión 2: la sesión 1 actualiza la mesa a la posición final y
   **no** muestra "Hay más personas editando este plano" salvo que haya 2+
   conexiones (entonces sí debe aparecer el texto).
4. En la sesión 1, edita propiedades de OTRA mesa mientras la 2 arrastra: tu
   edición optimista no debe saltar ni perderse.
5. Criterio: fantasma visible durante el arrastre remoto, convergencia al
   soltar, sin errores en consola.

### 4.5. Escenario C — Degradado y conflictos

1. Con una sesión en el plano, bloquea websockets (p. ej. offline breve o
   bloquea `socket.io` en red): arrastrar y guardar debe seguir funcionando
   por REST, sin fantasmas ni avisos de presencia.
2. Provoca un 409: con dos sesiones, edita el mismo objeto casi a la vez (o
   edita propiedades mientras la otra mueve). La perdedora debe mostrar el
   aviso de conflicto con "Reintentar cambio"/"Descartar", sin pérdida
   silenciosa.
3. Criterio: sin socket la edición es idéntica a la fase 0; el conflicto se
   resuelve a explícita elección del usuario.

### 4.6. Limpieza

1. Detén frontend y backend (las sesiones iniciadas por el agente terminan con
   la sesión; no uses `setsid` ni fondos persistentes salvo indicación).
2. Borra la BD temporal: `DROP DATABASE treenvite_e2e_browser`.
3. No dejes usuarios/eventos de prueba en `treenvite` (la BD de desarrollo):
   si algún paso escribió allí por error, elimínalo y repórtalo.

## 5. Limitaciones conocidas

- Dos ediciones simultáneas sobre la misma versión pueden producir un 409; el
  usuario decide si reintenta o descarta el cambio pendiente.
- Un `refresh` por cambio remoto puede reiniciar un formulario de propiedades
  abierto en ese instante (converge a la verdad del servidor).
- Presencia cuenta conexiones, no personas nombradas; no se emiten nombres por
  el socket. El estado del gateway es local al proceso: una instalación con
  varias instancias necesita coordinación compartida y un adaptador Socket.IO.
- La autorización se comprueba para cada destinatario al difundir movimientos;
  conviene medir la carga de base de datos con la concurrencia esperada.
- El PDF (`pdf.ts`) lee del REST, nunca del socket.
