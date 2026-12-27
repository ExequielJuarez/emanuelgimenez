# Emanuel Gimenez Automotores

Showroom digital de la concesionaria + **panel de administración**.

- **Inicio** (`/`): portada con el video del salón y buscador, condiciones, carruseles de unidades, financiación y
  permutas con formulario de asesor (llega a Mensajes), **Nuestra concesionaria**, entregas + Instagram y
  **Dónde encontrarnos** (dirección, horarios, teléfono y mapa).
- **Compartir una unidad**: botón "Compartir" en la ficha; el link `/vehiculos?ficha=ID` abre ese auto y muestra su foto
  y precio en la vista previa de WhatsApp o Instagram (con `APP_URL` completo en el servidor publicado).
- **Estilo**: colores, tipografía (Archivo; Exo 2 solo en el logo), bordes y sombras se cambian arriba de `public/css/base.css`.
- **Catálogo** (`/vehiculos`): todo el stock agrupado por categoría (autos, camionetas, utilitarios, camiones) con
  filtros de búsqueda, categoría, marca, año, transmisión y precio máximo, y orden. En PC los filtros van al costado;
  en el celular, arriba (se despliegan). `?categoria=camionetas` abre con esa categoría.
- Ficha de cada unidad (galería de fotos) y "Consultar con asesor" en todas las páginas.
  Dirección, teléfono, horarios y datos de "Nuestra concesionaria": `src/helpers/concesionaria.js`.
- **Panel** (`/admin`): resumen, vehículos (alta, edición, fotos, publicar/ocultar, destacar, borrar),
  consultas (dentro de Mensajes), fotos de clientes y cambio de clave.
- **Mensajería unificada** (`/admin/mensajes`): WhatsApp, Instagram, Facebook y Telegram en una sola
  bandeja en tiempo real, con **chatbots** de respuesta automática.

Misma estructura y tecnologías que TopLevel: **Node + Express 5 + EJS + MySQL/Sequelize + express-session +
bcryptjs + multer + express-validator + socket.io**, con CSS y JS separados por página (sin frameworks de CSS).

## Mensajería unificada y chatbots

```
Panel de mensajes (EJS + CSS + JS)          /admin/mensajes · /admin/canales · /admin/chatbots
        │  API REST + WebSockets (socket.io, tiempo real)
Backend central (Express)                   src/services/mensajeriaService.js
        │  webhooks                          /webhooks/meta · /webhooks/telegram/:id
WhatsApp · Instagram · Facebook · Telegram  src/conectores/*.js
        │
MySQL: canal · contacto · mensaje · chatbot · chatbot_regla   (database/mensajeria.sql)
```

- **Bandeja** (`/admin/mensajes`): todas las conversaciones juntas, filtro por canal y no leídos, respuesta
  desde el panel, aviso y contador al instante cuando entra un mensaje (aunque estés en otra sección).
- **Canales** (`/admin/canales`): se conecta cada plataforma con sus datos; los tokens se guardan **cifrados**.
  Sin datos, el canal queda en **modo demo**: todo funciona pero las respuestas no salen de verdad.
- **Chatbots** (`/admin/chatbots`): bienvenida, reglas por palabras clave, respuesta por defecto y pase a una
  persona ("asesor"). Variables: `{nombre}`, `{stock}` (autos publicados con precio), `{horarios}`.
  Cuando responde una persona, el bot se pausa en esa conversación. Se prueba desde el mismo editor.
- **Simular**: botón en la bandeja para hacer de cliente y probar todo sin conectar nada.

### Facebook, Instagram y WhatsApp con Zernio (sin la revisión de Meta)

[Zernio](https://zernio.com) es una API que ya tiene aprobados los permisos de Meta: conectás ahí tu página
de Facebook, tu Instagram y tu WhatsApp, y te puede escribir **cualquier persona**, sin porfolio ni revisión.
**Las 2 primeras cuentas conectadas son gratis** (Facebook + Instagram = 2; WhatsApp sería la 3.ª, paga) y los
mensajes recibidos no se cobran.

1. En zernio.com: **Accounts → Connect** → tu página de Facebook, tu Instagram y tu WhatsApp.
2. **Settings → API Keys** → creá una key (`sk_…`).
3. En el panel: **Canales → Zernio** → pegá la key → **Guardar y conectar**. El panel crea solo el webhook
   en Zernio (`APP_URL/webhooks/zernio/:id`, firmado con HMAC-SHA256). Necesita `APP_URL` con https.

Los mensajes llegan a **Mensajes** con su red (Messenger / Instagram / WhatsApp), se responden desde el panel y el
chatbot funciona igual. Fuera de las 24 h: en Facebook e Instagram, una respuesta escrita por una persona sale con la
etiqueta `HUMAN_AGENT` (hasta 7 días); en WhatsApp solo se puede escribir con una plantilla aprobada por Meta.

### Conectar las plataformas

| Plataforma | Qué necesitás | Cómo llegan los mensajes |
|---|---|---|
| **Telegram** | Token de @BotFather | Webhook si `APP_URL` es https; si no, *long polling* (anda en tu compu) |
| **WhatsApp** | App de Meta + WhatsApp Cloud API: Phone Number ID y token permanente | Webhook de Meta |
| **Facebook** | App de Meta + Messenger: ID y token de la página | Webhook de Meta |
| **Instagram** | Cuenta profesional vinculada a la página: ID de la cuenta y token de la página | Webhook de Meta |

Para Meta (WhatsApp, Instagram y Facebook) hay **un solo webhook**: `APP_URL/webhooks/meta`.
En el `.env` completá `APP_URL` (https pública), `META_VERIFY_TOKEN` (lo inventás vos y lo pegás en Meta) y
`META_APP_SECRET` (verifica que los mensajes vengan de Meta). En `/admin/canales` está la URL lista para copiar.
Para probar Meta en tu compu necesitás un túnel https (por ejemplo `ngrok http 3000`).

Las tablas de mensajería se crean solas al arrancar si la base ya estaba instalada (no se borra nada).
En ese caso el chatbot de ventas no viene cargado: se agrega con `npm run db:chatbot` (no toca nada más).

## Cómo correrla

1. Encendé MySQL / MariaDB (XAMPP sirve).
2. Copiá `.env.example` como `.env` y completá `DB_*` y `SESSION_SECRET`.
3. Instalá y creá la base:

```bash
npm install
npm run db:instalar   # ATENCIÓN: borra y vuelve a crear las tablas (stock inicial + admin)
npm run dev           # http://localhost:3000  ·  panel: http://localhost:3000/admin
npm run celular       # muestra la IP para abrirla desde el celular (mismo Wi-Fi)
```

**Seguimiento de clientes (CRM)**
- **Ficha del cliente** (botón *Ficha* en cada chat): etapa del embudo (*Nuevo → Contactado → Visita / prueba →
  Negociación → Vendido / Perdido*, con motivo de pérdida), vehículo que le interesa, su usado para permuta,
  financiación, etiquetas, notas internas, recordatorios y "también escribió por…" (mismo teléfono en otro canal).
  Todo se guarda solo. Al responderle por primera vez, pasa de *Nuevo* a *Contactado*.
- **Seguimiento** (`/admin/seguimiento`): tablero por etapa (arrastrar o elegir en la tarjeta), alertas de clientes
  **sin respuesta hace más de 2 h** y **sin seguimiento hace 3 días**, y la agenda de recordatorios (número en el menú).
- **Ventas** (`/admin/ventas`): registrar la venta (vehículo, precio, forma de pago, vendedor, comisión); el cliente
  pasa a *Vendido* y el auto puede salir de la web. Totales del mes y comisiones por vendedor.
- **Estadísticas** (`/admin/estadisticas`, 7/30/90 días o 12 meses): clientes por canal y por día, embudo y motivos
  de pérdida, tiempo de primera respuesta, rendimiento por persona (asignados, ventas, conversión, comisiones),
  vehículos más consultados con sus **visitas en la web** y días en stock, y qué resolvió el chatbot.
- Los empleados ven el seguimiento y las fichas solo de sus clientes; ventas y estadísticas son de los administradores.

**Equipo y asignación de chats** (`/admin/equipo`): el administrador crea **empleados** (nombre, usuario y clave) y en
Mensajes asigna cada conversación con el selector **"Asignado a"** (filtro *Sin asignar* para ver las pendientes).
El empleado entra con su usuario y solo ve **Mensajes** (las conversaciones que tiene asignadas, al instante) y
**Mi cuenta**; responde desde las mismas cuentas de la concesionaria y cada respuesta queda firmada con su nombre.
Si se borra un empleado, sus conversaciones quedan sin asignar.

**Roles**: el **superadmin** es el único que ve **Clientes, Canales y Chatbots** (y el botón Simular).
Se crea solo al arrancar con `SUPERADMIN_USUARIO` / `SUPERADMIN_CLAVE` del `.env` (la clave nunca va al código);
al crearlo, el resto de los usuarios pasan a ser administradores comunes.

**Consultas en Mensajes**: cada consulta del formulario "Consultar con asesor" entra también a la bandeja
(filtro *Consultas web*), agrupada por teléfono, como una tarjeta con el vehículo, el mensaje, los datos de
contacto y el estado. Se responde por WhatsApp o llamando (no se puede contestar en la web).

**Ingreso al panel** (lo crea `npm run db:instalar`): usuario **admin** · clave **admin1234**.
⚠️ Cambiala apenas entres (panel → Mi cuenta), sobre todo en el servidor publicado.

Cambiar la clave (o crear otro admin) desde la consola: `npm run admin:clave -- admin NuevaClave123`
(también se puede desde el panel → Mi cuenta).

## Stock desde Excel

El stock real se carga desde el Excel de la concesionaria (hojas **0 KM** y **Usados**, columnas **MARCA** y
**MODELO / VERSIÓN**; en los usados el año va dentro del modelo, ej. "Kicks 2019", y el color después de un guion).
Si el Excel trae AÑO, KM, PRECIO, COMBUSTIBLE, TRANSMISIÓN o COLOR, también se usan.

- Panel: **Vehículos → Importar Excel** (opción de ocultar los que ya no están en el Excel).
- Consola: `npm run db:stock -- "Stock excel 0KM - USADOS.xlsx"` (`--reemplazar` · `--sin-publicar`).

No duplica: importar el mismo Excel dos veces no agrega nada. Lo que el Excel no trae (precio, km, fotos) se completa
en el panel; mientras el precio esté en 0 la web muestra **"Consultar precio"**. Los que vienen sin año quedan ocultos
hasta completarlo. En la lista del panel cada vehículo dice qué le falta.

## Fotos de clientes

La sección "Familias que confían en nosotros" va al final del inicio y **solo se muestra si hay fotos**.
El stock inicial deja cargadas *Familia Orce* y *Familia Sanchez*: guardá las imágenes como

```
public/img/clientes/familia-orce.webp
public/img/clientes/familia-sanchez.webp
```

o borralas en el panel (Clientes) y subilas desde ahí. El panel avisa cuando falta un archivo.

## Estructura

```
database/                   schema.sql, datos-prueba.sql, instalar.js, clave-admin.js
src/
  app.js                    servidor Express (sesión, base de datos, rutas)
  routes/                   index.Routes.js (web) · admin.Routes.js (panel)
  controllers/              inicio, consultas, auth, admin, clientesAdmin
  services/                 vehiculo, consulta, cliente, usuario
  model/database/           config + modelos Sequelize (Vehiculo, VehiculoImagen, Consulta, ClienteFoto, Usuario)
  middlewares/              soloAdmin, soloInvitados, limiteLogin, subirImagenes
  validations/              consulta y vehículo
  helpers/                  datos de la concesionaria, formatos, íconos SVG, red, cifrado
  conectores/               WhatsApp, Instagram, Facebook (meta.js) y Telegram
  tiempoReal.js             WebSockets (socket.io) para el panel
  views/                    inicio, error, admin/* y partials/
public/
  css/  base · inicio · error · admin
  js/   base · inicio · admin · admin-vehiculo · admin-consultas · admin-clientes
  img/  portada/, vehiculos/ (+ subidas/), clientes/ (+ subidas/)
```

Teléfono de WhatsApp, horarios e Instagram: `src/helpers/concesionaria.js`.

## Seguridad del panel

- Claves con bcrypt, sesión nueva al ingresar, cookie `httpOnly` + `sameSite` (y `secure` en https).
- 5 intentos fallidos de login por IP cada 15 minutos.
- Todo `/admin` exige sesión; el panel no se indexa ni se guarda en caché.
- En producción: `NODE_ENV=production` y un `SESSION_SECRET` largo.

## Adaptación

- **Celular**: menú hamburguesa en la web y barra inferior tipo app en el panel; tarjetas a 1 columna,
  modales tipo hoja, campos de 16px (sin zoom en iPhone), carruseles táctiles, safe areas.
- **Tablet**: grilla de 2–3 columnas, filtros en 2 columnas, panel con menú lateral.
- **PC**: menú completo, grilla de 3 columnas, efectos hover solo con mouse.
