**EN REAL (25/12/2026):** `app/` sin `?demo` usa la base de datos real; con `?demo` sigue con datos de ejemplo. Entrada con código por email (Supabase Auth `signInWithOtp`/`verifyOtp`, también vale el enlace del email). `vincular_cliente()` une la cuenta a la ficha con ese email o crea una nueva; la primera vez pide nombre, apellidos y móvil. Equipo y pienso se leen con `staff_agenda()` y `catalogo_pienso()` (sin emails ni costes), huecos con `huecos_ocupados`. SQL en `supabase-app-clientes-2.sql` (aplicado). Doggy usa respuestas sin IA hasta que se despliegue la función `doggy`. **Configurar en Supabase (David):** plantillas de email con `{{ .Token }}`, URL de la app en Auth › URL Configuration, y SMTP propio (el de Supabase solo envía a miembros del equipo).

# App de clientes Doogsy — contexto para continuar

**Qué es:** app móvil (web instalable) para los clientes de Doogsy Care Style (peluquería, tienda y veterinaria en Molina de Segura, Murcia). Dueño: David.

**Dónde está**
- Repo GitHub `Doogsy-Care-Style/Doogsy-Star`, rama `main`, carpeta `/app/`.
- En prueba: https://doogsy-care-style.github.io/Doogsy-Star/app/ (siempre modo prueba de momento: `const DEMO=true`). Entrar tocando un cliente de ejemplo y cualquier código de 4 cifras.
- Comparte datos de prueba con el programa de gestión (`../pro/demo.js`, localStorage `doogsy-demo-v4`): reservas y pedidos hechos en la app salen en `/pro/?demo` (agenda con etiqueta «App», Caja → «Pedidos app»).

**Archivos**
- `app/index.html`: toda la app. Pestañas Inicio (avisos), Citas (+ reservar con huecos libres reales), Pienso (no Star o Star sin pienso: catálogo y pedidos para recoger en tienda; Star con pienso: solo su pienso y la próxima entrega, que pueden adelantar o retrasar — mismo calendario que la app Star: `start`, `days`, `post`, `sent`; retrasar = «Posponer» de la app Star, con saldo a favor; adelantar = solo esa entrega, la siguiente no se mueve, así nunca hay más sacos que en el plan; límites en `TIENDA.piensoStar`), Salud (vacunas, desparasitación, historial), Star (barras de lo incluido y lo gastado, iguales que en Gestión: cuenta lo cobrado en caja con `star:[claves]` en su año de plan + citas Star reservadas sin cobrar; y calendario del año), Perfil. Ajustes de la tienda en el objeto `TIENDA` arriba del script.
- `app/marcas-datos.json` (recetas, tablas de ración, extraído de la app Star) y `app/marcas-texto.json` (historia y textos de Gosbi, Amity, Bravery, Primal Spirit). Logos recortados en `app/logos/`.
- Doggy, asistente: avatar `app/doggy.svg` (cachorro golden). En prueba contesta con respuestas preparadas (`respuestaDemo`). Versión real: `supabase/functions/doggy/index.ts` (Claude `claude-haiku-5-5`, necesita el secreto `ANTHROPIC_API_KEY` que pone David; límite 40 mensajes/día por cliente). No desplegada.
- `supabase-app-clientes.sql`: tablas `pedidos`, `doggy_uso`, `clientes.auth_id`, políticas RLS de clientes (**APLICADO el 21/12/2026**).
- `app/manifest.json`, iconos `icon-192/512.png`.

**Tienda:** Avenida Alto de Atalayas, esquina calle Poeta Vicen, 3 (bajo) · 30110 Cabezo de Torres, Murcia · teléfono y WhatsApp 694908980.

**Horario:** lunes a viernes de 10 a 20 h (sábados cerrado).

**Pendiente de David:** entrada por SMS o por email, si las reservas se confirman solas o las confirma el equipo.

**Cambios de entrega del pienso Star:** los guarda la función del servidor `star_mover_pienso` (en `supabase-gestion-3.sql`, con límites y saldo) y salen en Gestión › Tareas › «Cambios de los clientes». La próxima entrega deja de serlo cuando la tienda la marca como enviada/entregada (`data.done`). La política para que el cliente lea su propia fila de `subs` también está en `supabase-gestion-3.sql`.

**Para lanzar:** login real de clientes (Supabase Auth), aplicar SQL, desplegar la función doggy, quitar el modo prueba.

**Normas de David:** español; comentar cambios grandes antes; nunca pedir ni guardar claves secretas; primero diseño en prueba y después lanzar.
Commits como `Doogsy-Care-Style <Doogsy-Care-Style@users.noreply.github.com>`.
