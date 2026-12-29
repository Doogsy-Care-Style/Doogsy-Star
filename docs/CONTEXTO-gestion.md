# Doogsy Gestión — contexto para continuar

**Qué es:** programa de gestión propio de Doogsy Care Style (peluquería canina, tienda y veterinaria, Molina de Segura, Murcia). Dueño: David (compras@doogsy.com, admin).

**Dónde está**
- Repo GitHub `Doogsy-Care-Style/Doogsy-Star`, rama `main`, carpeta `/pro/` (GitHub Pages).
- Modo prueba (datos de ejemplo en el navegador): https://doogsy-care-style.github.io/Doogsy-Star/pro/?demo
- Real (aún sin lanzar): https://doogsy-care-style.github.io/Doogsy-Star/pro/
- Supabase proyecto `komscqlkohrrzddmjsay`. Stripe solo lo usa la app Star.

**Archivos**
- `pro/index.html`: toda la app. Menú: agenda, caja/TPV, clientes, veterinaria, productos/stock, ajustes (pestañas Empresa · Informes · Servicios · Equipo). Roles: admin, mostrador, peluqueria, veterinario.
- `pro/star-calc.js`: cálculo de lo que le toca a cada Star (pienso cada X días con retrasos, desparasitación, Seresto, vacuna, baños, cumpleaños) y mensajes de WhatsApp. Portado de la app Star (`/index.html`), mismas claves (`pienso_e0_3`…). Lo usan Gestión (Tareas) y la app de clientes.
- `pro/demo.js`: simulador de Supabase en el navegador (localStorage `doogsy-demo-v4`) con datos de ejemplo y réplica de `emitir_factura`. Lo usa también la app de clientes.
- `pro/qrcode.js`, `pro/catalogo-piensos.json` (135 piensos), `pro/logo-mask.png`.
- `supabase-gestion.sql`: fase 1 (YA aplicado: staff, clientes, mascotas, servicios, citas).
- `supabase-gestion-2.sql`: empresa, productos, stock_movs, facturas (inmutables), caja_cierres, vet_registros, función `emitir_factura` (**NO aplicado todavía**).
- `supabase-gestion-3.sql`: tabla `tareas` (marcas avisado/hecho/visto/eleccion casa-tienda) funciones `star_mover_pienso(sub,k,dias)` (retrasar +X con saldo / adelantar −X solo esa entrega; equipo o el propio cliente) `star_marcar(sub,clave,'sent'|'done',eleccion)` (guarda también quién) y `star_desmarcar` (Tareas guarda lo de Star en la propia suscripción, como la app Star), y política para que el cliente lea su `subs`. **APLICADO el 21/12/2026** (con endurecimiento de funciones al final).
- `supabase/functions/staff-admin`: alta de personal y contraseñas (desplegada).
- `supabase/functions/albaran-ia`: lee fotos de albaranes con Claude (usa `ANTHROPIC_API_KEY`, la de Doggy) y devuelve producto + cantidad; el stock se suma tras revisar en Productos › «Entrada por albarán». Productos nuevos se crean sin precio (filtro «Sin precio»). **NO desplegada todavía**: en modo prueba se simula.

**Star en Gestión:** barras de lo incluido (baños, cortes, Seresto, desparasitaciones, vacuna rabia, autolavados, sacos de pienso) en la ficha del cliente y en caja. En caja se marca solo como «Incluido en Star» (0 €) si le queda; cada línea guarda `star:[claves]` en la factura y lo gastado = suma de esas líneas en su año de plan. Se reconoce por el nombre (baño, corte, seresto, desparasit, rabia, autolavado, pienso de su marca). Cuotas: datos de la suscripción + config de Star (dewormYear, serestoMonths, autoN). La app de clientes enseña las mismas barras en su pestaña Star (mismo cálculo; además marca como «reservado» las citas Star aún sin cobrar).

**Facturación:** preparada para Verifactu (series T/F/R por año, huella SHA-256 encadenada, QR AEAT, facturas no modificables). Falta el envío real a la AEAT (certificado). Exporta libro de facturas CSV para la gestoría.

**Tareas (menú, admin y mostrador, con contador):** lo marcado hoy sigue saliendo en gris con hora, quién y «Deshacer». Cambios de los clientes (retrasos y adelantos de pienso hechos en la app, `post` con `by:'app'`) · Hacer hoy (envíos de pienso: agencia a casa o recoger; pedidos y citas de la app) · Avisar a clientes (5 días antes, `avisoDias`: pienso, vacuna, desparasitación, Seresto, baño, cumpleaños, cobro fallido, y «próximas» de veterinaria de todos los clientes).

**Enlace Star → Gestión (29/12/2026, `supabase-star-gestion.sql`, aplicado):** cada alta nueva en la app Star (insert en `subs`) crea o actualiza sola el cliente (por móvil o email) y su mascota en Gestión; `mascotas.star_sub` une cada perro a su suscripción (un cliente puede tener varios perros Star) y `clientes.star_sub` es la principal. Gestión usa `subsOf(cliente)` en ficha (una tarjeta por suscripción), caja y Tareas. La app Star tiene enlace «Gestión ↗» y en Avisos remite a Gestión › Tareas (las marcas sent/done se comparten). Los mensajes de WhatsApp ya no mencionan la app de clientes. **App de clientes aparcada** por decisión de David (29/12): no se reparte el enlace.

**Objetivo de David:** Gestión debe sustituir del todo a la app Star de administración (`/index.html`). Falta pasar: altas de suscripción (calculadora + PDF), resumen, ficha/edición de suscripción, revisión de cuota y Stripe, catálogo de piensos, ajustes de Star, avisos de pesaje (dieta).

**Pendiente**
- David está probando el modo prueba. Ideas ofrecidas: pantalla de categorías de productos e informe de ventas por categoría.
- 21/12/2026: aplicados en Supabase `supabase-gestion-2.sql`, `supabase-app-clientes.sql` (con disparador `clientes_proteger`: el cliente no puede cambiar auth_id/star_sub/origen/notas) y `supabase-gestion-3.sql`; cargados los 135 piensos del catálogo (45 sin precio, IVA 10 %). Las 6 suscripciones de prueba de David se borraron (21/12). Equipo: solo Rocío (peluquera canina). compras@doogsy.com es el email de la cuenta de David (admin), así que Rocío necesita otro email; su cuenta la crea David en Ajustes › Equipo (la contraseña la pone él). Ajustes › Empresa tiene el enlace a las altas Star.
- Servicios de peluquería reales (25/12/2026, cartel de la tienda): 7 tipos × 4 tamaños (pequeño hasta 10 kg, mediano 11-25, grande 26-40, gigante +40): baño pelo corto/largo/especial, baño + corte pelo corto/largo/rizado, baño + stripping; 15–75 €, IVA 21 %. Duraciones estimadas (45–210 min), a revisar. Los baños incluyen arreglo, oídos, uñas, glándulas y perfume. Suplemento por nudos: se ajusta en el ticket. Los inventados quedaron ocultos (inactivos). Veterinaria: precios aún inventados.
- Empresa (21/12/2026): Doogsy Care Style SL · B24887853 · Avenida Alto de Atalayas, esquina calle Poeta Vicen, 3 · 30110 Cabezo de Torres, Murcia · 694908980 (guardado en la tabla empresa).
- Para lanzar: revisar precios e IVA de servicios (inventados), crear cuentas del equipo, importar clientes Star y piensos.
- Más adelante: vinculación con Booksy, envío Verifactu a la AEAT, importar clientes de Booksy (CSV).

**Normas de David:** hablar en español; comentar los cambios grandes antes de hacerlos; nunca pedir ni guardar claves secretas (Stripe sk/rk, whsec, service_role): las pone él en Supabase; primero diseño y funcionalidad en modo prueba, luego lanzar; **después de cada cambio, darle el enlace del modo prueba**.
Commits como `Doogsy-Care-Style <Doogsy-Care-Style@users.noreply.github.com>`.
