# 📦 Web Almacén ATHISA · v2

Web interna para gestionar **vehículos de renting**, el **stock del almacén y de cada vehículo** (mercancía y herramientas),
los **pedidos de fin de mes** de los compañeros, el **pedido a oficinas** y la **recepción de mercancía**.

Funciona con **GitHub Pages** (la web) y **Google Sheets** (la base de datos), unidos por un programa de **Google Apps Script**.

```
Navegador  ──►  Web en GitHub Pages  ──►  Google Apps Script  ──►  Google Sheets  (+ fotos en tu Drive)
(móvil/PC)      index.html, js, css       Codigo.gs: login,          una pestaña
                                          permisos, cálculos         por tabla
```

---

## 📁 Qué hay en cada archivo

| Archivo | Para qué sirve |
|---|---|
| `index.html` | La página. Casi vacía: el contenido lo dibuja `app.js`. |
| `css/estilos.css` | Colores y aspecto. Los colores principales están arriba (`:root`). |
| `js/config.js` | **El único archivo que tienes que tocar**: la dirección de tu Apps Script. |
| `js/api.js` | Habla con el Apps Script. Guarda las consultas 60 s para que todo vaya rápido. |
| `js/app.js` | Todas las pantallas. |
| `apps-script/Codigo.gs` | El "servidor". **No funciona desde GitHub**: se pega en tu hoja de Google (paso 2). Aquí está como copia. |

---

## 🚀 Puesta en marcha desde cero (unos 25 minutos)

> Si vienes de la versión anterior: **empieza con una hoja de Google nueva**. La estructura de las pestañas ha cambiado.

### Paso 1 · Crear la hoja de Google
1. Entra en <https://sheets.new> con tu cuenta de Gmail.
2. Ponle un nombre, por ejemplo **BD Almacén ATHISA**.

### Paso 2 · Pegar el script e instalar
1. En la hoja: **Extensiones → Apps Script**.
2. Borra lo que aparece, copia **todo** el contenido de `apps-script/Codigo.gs` y pégalo.
   *Truco: abre el archivo con el Bloc de notas → `Ctrl + A` → `Ctrl + C`.*
3. Pulsa 💾 **Guardar**.
4. En el desplegable de funciones de arriba elige **`instalar`** → **▶ Ejecutar**.
5. Google pedirá permisos (es tu propio script): **Revisar permisos** → tu cuenta → *"Google no ha verificado esta aplicación"* → **Configuración avanzada** → **Ir a … (no seguro)** → **Permitir**.
   Pide permiso para hojas de cálculo, **Drive** (fotos de los vehículos) y **correo** (avisos).
6. En el **Registro de ejecución** (abajo) aparecerá:
   ```
   Usuario: admin
   Contraseña temporal: XXXXXXXXXX
   ```
   **📝 Apúntala.**
7. Recarga la hoja (F5): verás las pestañas y el menú **🔧 Gestión web**.

### Paso 3 · Publicar el script como aplicación web
1. En Apps Script: **Implementar → Nueva implementación**.
2. ⚙️ junto a *Seleccionar tipo* → **Aplicación web**.
3. **Ejecutar como:** **Yo** · **Quién tiene acceso:** **Cualquier usuario** (¡no "con cuenta de Google"!).
4. **Implementar** → copia la **URL** (termina en `/exec`).
5. Pégala en una pestaña nueva del navegador. Debe salir: `✅ API de Almacén ATHISA funcionando (v2).`

> **¿Es seguro "Cualquier usuario"?** Sí: cualquiera puede llamar a la dirección, pero sin usuario y contraseña no devuelve nada. La hoja sigue siendo privada.

### Paso 4 · Activar los avisos diarios
En la hoja: **🔧 Gestión web → 2. Activar aviso diario (7:00)**.

### Paso 5 · Poner la URL en la web
Abre `js/config.js` y cambia `PEGA_AQUI_LA_URL_DE_TU_APPS_SCRIPT` por tu URL (entre las comillas):
```js
API_URL: 'https://script.google.com/macros/s/AKfy.../exec',
```

### Paso 6 · Subirlo a GitHub
1. <https://github.com> → **New** → nombre (ej. `almacen-athisa`) → **Public** → **Create repository**.
2. Pulsa **uploading an existing file** y arrastra **el contenido** de la carpeta: `index.html`, `README.md` y las carpetas `css`, `js` y `apps-script`.
3. Escribe `Primera versión` → **Commit changes**.

> Si se queda en *"Processing your files…"*: espera 2 minutos y **recarga la página**; casi siempre ya está subido.
> Si no, sube los archivos **de uno en uno** o prueba en una ventana de incógnito.

### Paso 7 · Activar GitHub Pages
**Settings → Pages** → *Deploy from a branch* → `main` y `/ (root)` → **Save**.
En 1-2 minutos: `https://TU-USUARIO.github.io/almacen-athisa/`

### Paso 8 · Primer acceso y configuración (en este orden)
1. Entra con `admin` y la contraseña temporal → crea tu contraseña.
2. **👥 Usuarios → + Nuevo usuario**: da de alta a los compañeros (con correo).
   - **Conductor**: ve solo su vehículo, apunta km, lo que se lleva, lo que gasta y hace su pedido.
   - **Almacén**: gestiona stock, pedidos, oficinas y recepción.
3. **📦 Almacén → + Nuevo artículo**: da de alta el material con su **stock inicial**.
   - **Tipo**: 🧴 *Mercancía* (se gasta: raticida, insecticida…) o 🧰 *Herramienta* (se queda en el vehículo; pon la **marca**).
   - **Unidad**: caja, ud, pack, L o kg (admite decimales: 0,5 L).
   - **Formato de compra** (opcional): ej. *garrafa* con contenido *5* → al pedir o recibir "2 garrafas" cuenta 10 L.
   - **Stock mínimo**: se avisa al bajar de ahí y se incluye en el pedido a oficinas.
4. **📦 Almacén → Dotación**: rellena qué debe llevar un vehículo de **DDD** y uno de **Legionella**.
5. **🚐 Vehículos → + Nuevo vehículo**: matrícula, **servicio** (DDD / Legionella / ambos), **conductor habitual**, km y datos del renting. Dentro: **📷 Añadir foto** y **+ Añadir revisión**.
6. Cada conductor entra, pulsa **📥 Me llevo del almacén → ⚡ Rellenar con lo que me falta** y así queda registrado lo que lleva su vehículo.

---

## 🔄 Cómo funciona el día a día

### El stock está en el almacén y en cada vehículo
| Acción | Quién | Qué hace |
|---|---|---|
| **📥 Me llevo del almacén** | Conductor | Baja del almacén y sube en su vehículo. Si lo había pedido, su pedido queda *Entregado*. |
| **🧴 He gastado** | Conductor | Baja del stock de su vehículo (puede poner el cliente/servicio). |
| **↩️ Devuelvo** | Conductor | Vuelve del vehículo al almacén. |
| **📋 Recuento** | Conductor | Escribe lo que hay de verdad; si no cuadra se ajusta y queda registrado. |
| **Cambiar estado** de herramienta | Conductor | OK / Revisar / Dañada / Perdida. Si no está OK se avisa al almacén. |
| **🗑️ Baja de herramienta** | Almacén / admin | Herramienta rota o perdida que sale del vehículo. |
| **Entrada / Recuento** en el almacén | Almacén / admin | Material que entra sin pedido o ajuste del stock del almacén. |

Todo admite **varias líneas de una vez**, y si una línea no se puede hacer (por ejemplo, no hay tanto), **no se guarda nada**.

### Pedido de fin de mes
- El conductor pulsa **🛒 Hacer pedido**. Mientras lo hace ve si hay stock:
  ✅ *Hay stock* · ⚠️ *Hay parte (el resto se pedirá)* · ❌ *Sin stock* · ➕ *Material nuevo*.
  - "Disponible" ya descuenta lo que han pedido antes otros compañeros (el primero que pide, primero).
  - **⚡ Rellenar con lo que le falta a mi vehículo** usa la dotación.
- **Plazos**: hasta el **día 25** el pedido va al mes actual. Del **26 al 29** se admite como **fuera de plazo**. Después va al mes siguiente.
  El administrador puede **🔒 Cerrar ahora** (o reabrir) el pedido del mes en *Pedidos*.
- Avisos automáticos: el **día 22** se recuerda a todos que quedan 3 días; el **día 26** se avisa a almacén/admin de que se ha cerrado.
- Estados de cada línea: *Pendiente → Pedida a oficinas → Lista para recoger → Entregada* (o *Rechazada* / *Anulada*).
- Almacén puede **Entregar** (pasa directamente al stock del vehículo del compañero) o **Rechazar** con un motivo.

### 🏢 Pedido a oficinas
La web suma todo y calcula:

> **A pedir** = lo que piden los compañeros + mínimo del almacén − lo que hay en el almacén − lo que ya está pedido y no ha llegado

redondeado al formato (cajas enteras, garrafas…). Puedes **cambiar cualquier cantidad**, **📋 copiarlo** para un correo o **🖨️ imprimirlo / PDF**,
y al pulsar **✔ Marcar como pedido** los compañeros afectados reciben el aviso.

### 📬 Recepción
Cada pedido a oficinas aparece con **pedido / llegado / diferencia**. Al **Recepcionar**:
- El stock entra en el almacén (puedes indicar garrafas, cajas…).
- Si era **material nuevo**, se da de alta en el almacén automáticamente.
- Las líneas de los compañeros que ya se pueden servir pasan a **Lista para recoger** y se les avisa.

---

## 🔑 Recuperar contraseñas
1. **El propio usuario**: *He olvidado mi contraseña* → código de 6 cifras por correo (15 min).
2. **El admin desde la web**: *👥 Usuarios → 🔑 Restablecer clave*.
3. **Script de emergencia**: en la hoja **🔧 Gestión web → 🔑 Restaurar contraseña**; o en el editor cambia `USUARIO_A_RESTAURAR`, elige `restaurarClave` y ▶ **Ejecutar**. Si `admin` no existe, lo recrea.

Tras 5 intentos fallidos el usuario queda bloqueado 15 minutos (restaurar la contraseña lo desbloquea).

---

## ✏️ Cómo hacer cambios

**Web** (`index.html`, `css`, `js`): en GitHub abre el archivo → ✏️ → edita o pega → **Commit changes**. En 1-2 min está publicado (`Ctrl + F5` para verlo).

**Script** (`Codigo.gs`):
1. Pega el código nuevo en Apps Script y guarda 💾.
2. Si añade pestañas o columnas: ejecuta **`instalar`** (no borra datos).
3. ⚠️ **Implementar → Gestionar implementaciones → ✏️ → Versión: Nueva versión → Implementar.** Sin esto la web sigue usando el script antiguo.

**Ajustes rápidos** (arriba del todo en `Codigo.gs`): `DIA_CIERRE_PEDIDO` (25), `DIA_LIMITE_PEDIDO` (29), `MARGEN_KM_AVISO`, `DIAS_RECORDAR_KM`, `URL_WEB`…

---

## ⚡ Velocidad
Google Apps Script gratuito tarda **1-2 s por petición** (3-5 s la primera vez tras un rato sin uso). Para compensarlo, la web:
- Se abre al instante y comprueba la sesión en segundo plano.
- **Precarga** en una sola petición los datos de las pantallas principales.
- Enseña al momento la última versión de cada pantalla mientras se actualiza.

Para ver cuánto tarda el script: Apps Script → menú izquierdo **☰▶ Ejecuciones**.

---

## 🛠️ Problemas frecuentes

| Problema | Solución |
|---|---|
| *Falta poner la dirección de Apps Script en js/config.js* | Paso 5. |
| *No se puede conectar con el servidor* | La URL debe acabar en `/exec` y el acceso ser **Cualquier usuario** (paso 3). |
| He cambiado el script y no se nota | Falta **Nueva versión** en *Gestionar implementaciones*. |
| *Falta la pestaña "…"* | **🔧 Gestión web → 1. Instalar / reparar pestañas**. |
| Error de permisos de Drive o correo | Ejecuta `instalar` desde el editor y acepta los permisos; luego **Nueva versión**. |
| Un conductor no ve su vehículo | Ponle como **conductor habitual** en *Vehículos → Editar*. |
| No llegan los correos | Mira en spam. Gmail permite unos 100 correos al día desde scripts. |
| La web sale en blanco | F12 → *Console* → mira el error en rojo (suele ser una comilla en `config.js`). |

---

## 🔒 Seguridad
- Las contraseñas **nunca se guardan**: solo una huella cifrada (SHA-256 con sal).
- Cada conductor solo ve y mueve el stock de **su** vehículo (lo comprueba el script, no solo la pantalla).
- Las fotos están en una carpeta **privada** de tu Drive y solo se ven a través de la web.
- El repositorio público muestra el **código**, nunca los **datos**. **No compartas la hoja** con nadie.
- No toques a mano las pestañas ocultas `Sesiones`, `Codigos` y `Config`.

---

## 🗂️ Pestañas de la hoja (para curiosos)
`Usuarios` · `Vehiculos` · `Revisiones` · `HistorialKm` · `HistorialRevisiones` · `Articulos` (stock del almacén) ·
`StockVehiculo` (lo que lleva cada vehículo) · `Dotacion` (plantillas DDD / Legionella) · `Movimientos` (todo lo que entra, sale o se mueve) ·
`Solicitudes` (líneas de los pedidos de los compañeros) · `PedidosOficina` + `LineasOficina` · `Recepciones` · `Avisos`.
