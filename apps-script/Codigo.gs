/**
 * ============================================================
 *  WEB ALMACÉN ATHISA – "Servidor" (Google Apps Script)  · v2
 * ============================================================
 *  Este archivo se pega en tu hoja de Google:  Extensiones > Apps Script.
 *  (En GitHub lo guardamos solo como copia y para aprender.)
 *
 *  Qué hace:
 *   - Recibe las peticiones de la web (doPost) y comprueba usuario y permisos.
 *   - Lee y escribe en las pestañas de la hoja (nuestra "base de datos").
 *   - Lleva el stock del ALMACÉN y de CADA VEHÍCULO.
 *   - Gestiona los pedidos de fin de mes y el pedido a oficinas.
 *   - Envía avisos por correo y dentro de la web (campanita).
 *
 *  Funciones para ejecutar a mano (menú "🔧 Gestión web" de la hoja,
 *  o desde el editor eligiéndolas arriba y pulsando ▶ Ejecutar):
 *   - instalar()            -> crea/repara pestañas, carpeta de fotos y usuario admin
 *   - activarAvisoDiario()  -> revisa avisos todos los días a las 7:00
 *   - restaurarClave()      -> pone una contraseña temporal a un usuario
 *   - revisionDiaria()      -> revisa avisos ahora mismo
 * ============================================================
 */

// ================== CONFIGURACIÓN (puedes cambiarla) ==================
const APP_NOMBRE = 'Almacén ATHISA';
const ZONA_HORARIA = 'Europe/Madrid';
const HORAS_SESION = 12;               // horas que dura la sesión iniciada
const MARGEN_KM_AVISO = 1000;          // avisar cuando falten menos de estos km para una revisión
const DIAS_RECORDAR_KM = 15;           // recordar al conductor si no apunta km en estos días
const PORCENTAJE_AVISO_CONTRATO = 90;  // avisar al llegar a este % de km contratados del renting
const DIAS_AVISO_FIN_CONTRATO = 30;    // avisar cuando falten estos días para el fin del renting
const DIA_CIERRE_PEDIDO = 25;          // los pedidos del mes se cierran este día...
const DIA_LIMITE_PEDIDO = 29;          // ...pero se admiten "fuera de plazo" hasta este día
const ITERACIONES_HASH = 300;          // veces que se "cifra" la contraseña
const CARPETA_FOTOS = 'Fotos vehículos - Almacén ATHISA'; // carpeta PRIVADA en tu Google Drive
const URL_WEB = '';                    // opcional: dirección de tu web en GitHub Pages (sale en los correos)

// Usuario a restaurar si ejecutas restaurarClave() DESDE EL EDITOR
// (desde el menú de la hoja te lo pregunta en pantalla).
const USUARIO_A_RESTAURAR = 'admin';

// ================== ESTRUCTURA DE LA "BASE DE DATOS" ==================
// Cada clave es una pestaña de la hoja y la lista son sus columnas.
const TABLAS = {
  Usuarios:            ['usuario', 'nombre', 'email', 'rol', 'hash', 'sal', 'activo', 'debeCambiarClave', 'creado'],
  Sesiones:            ['token', 'usuario', 'caduca'],
  Codigos:             ['usuario', 'codigoHash', 'caduca'],
  Config:              ['clave', 'valor'],
  Vehiculos:           ['id', 'matricula', 'marca', 'modelo', 'servicio', 'conductor', 'kmActuales', 'fechaKm', 'empresaRenting', 'numContrato', 'finContrato', 'kmContratados', 'estado', 'notas', 'fotoId'],
  Revisiones:          ['id', 'vehiculoId', 'tipo', 'intervaloKm', 'ultimaKm', 'ultimaFecha', 'notas'],
  HistorialKm:         ['fecha', 'vehiculoId', 'km', 'usuario'],
  HistorialRevisiones: ['fecha', 'vehiculoId', 'tipo', 'km', 'usuario', 'notas'],
  Articulos:           ['id', 'codigo', 'descripcion', 'tipo', 'servicio', 'marca', 'categoria', 'unidad', 'formato', 'factor', 'stock', 'stockMinimo', 'ubicacion', 'activo'],
  StockVehiculo:       ['id', 'vehiculoId', 'articuloId', 'cantidad', 'estado', 'notas'],
  Dotacion:            ['id', 'servicio', 'articuloId', 'cantidad'],
  Movimientos:         ['id', 'fecha', 'tipo', 'articuloId', 'cantidad', 'origen', 'destino', 'usuario', 'motivo'],
  Solicitudes:         ['id', 'pedidoId', 'mes', 'fecha', 'usuario', 'vehiculoId', 'articuloId', 'descripcion', 'unidad', 'cantidad', 'entregado', 'estado', 'fueraPlazo', 'pedidoOficinaId', 'motivo', 'fechaEstado', 'gestionadoPor', 'notas'],
  PedidosOficina:      ['id', 'mes', 'fecha', 'usuario', 'estado', 'notas'],
  LineasOficina:       ['id', 'pedidoOficinaId', 'articuloId', 'descripcion', 'unidad', 'cantidad', 'recibido'],
  Recepciones:         ['id', 'fecha', 'pedidoOficinaId', 'lineaOficinaId', 'articuloId', 'descripcion', 'cantidad', 'albaran', 'usuario', 'notas'],
  Avisos:              ['id', 'fecha', 'usuario', 'texto', 'clave', 'leido']
};
const PESTANAS_OCULTAS = ['Sesiones', 'Codigos', 'Config'];

// Roles: admin (todo) · almacen (gestiona almacén, pedidos y recepciones) · usuario (conductor)
const TODOS = ['admin', 'almacen', 'usuario'];
const GESTION = ['admin', 'almacen'];
const ADMIN = ['admin'];

const TIPOS_ARTICULO = ['MERCANCIA', 'HERRAMIENTA'];
const SERVICIOS = ['DDD', 'LEGIONELLA'];
const ESTADOS_HERRAMIENTA = ['OK', 'REVISAR', 'DAÑADA', 'PERDIDA'];
// Estados de cada línea de pedido de un compañero:
//  PENDIENTE (recién pedida) · PEDIDA (pedida a oficinas) · RECIBIDA (ha llegado, lista para recoger)
//  ENTREGADA · RECHAZADA · CANCELADA
const ESTADOS_ABIERTOS = ['PENDIENTE', 'PEDIDA', 'RECIBIDA'];

// ================== ACCIONES QUE PUEDE PEDIR LA WEB ==================
// roles: null = no hace falta haber iniciado sesión
const ACCIONES = {
  login:                   { roles: null, fn: login_ },
  olvideClave:             { roles: null, fn: olvideClave_ },
  restablecerConCodigo:    { roles: null, fn: restablecerConCodigo_ },

  yo:                      { roles: TODOS, fn: function (d, u) { return publico_(u); } },
  salir:                   { roles: TODOS, fn: salir_ },
  cambiarClave:            { roles: TODOS, fn: cambiarClave_ },
  inicio:                  { roles: TODOS, fn: inicio_ },
  listarAvisos:            { roles: TODOS, fn: listarAvisos_ },
  marcarAvisosLeidos:      { roles: TODOS, fn: marcarAvisosLeidos_ },
  listarNombresUsuarios:   { roles: TODOS, fn: listarNombresUsuarios_ },

  // Vehículos
  listarVehiculos:         { roles: TODOS, fn: listarVehiculos_ },
  historialVehiculo:       { roles: TODOS, fn: historialVehiculo_ },
  fotoVehiculo:            { roles: TODOS, fn: fotoVehiculo_ },
  actualizarKm:            { roles: TODOS, fn: actualizarKm_ },
  guardarVehiculo:         { roles: ADMIN, fn: guardarVehiculo_ },
  subirFotoVehiculo:       { roles: ADMIN, fn: subirFotoVehiculo_ },
  guardarRevision:         { roles: ADMIN, fn: guardarRevision_ },
  borrarRevision:          { roles: ADMIN, fn: borrarRevision_ },
  marcarRevisionHecha:     { roles: GESTION, fn: marcarRevisionHecha_ },
  cambiarEstadoHerramienta:{ roles: TODOS, fn: cambiarEstadoHerramienta_ },

  // Almacén y stock
  listarArticulos:         { roles: TODOS, fn: listarArticulos_ },
  guardarArticulo:         { roles: GESTION, fn: guardarArticulo_ },
  registrarOperacion:      { roles: TODOS, fn: registrarOperacion_ },
  movimientoAlmacen:       { roles: GESTION, fn: movimientoAlmacen_ },
  listarMovimientos:       { roles: TODOS, fn: listarMovimientos_ },
  listarDotacion:          { roles: TODOS, fn: listarDotacion_ },
  guardarDotacion:         { roles: ADMIN, fn: guardarDotacion_ },

  // Pedidos de los compañeros
  listarPedidos:           { roles: TODOS, fn: listarPedidos_ },
  crearPedido:             { roles: TODOS, fn: crearPedido_ },
  cancelarLinea:           { roles: TODOS, fn: cancelarLinea_ },
  entregarLinea:           { roles: GESTION, fn: entregarLinea_ },
  rechazarLinea:           { roles: GESTION, fn: rechazarLinea_ },
  cerrarMes:               { roles: ADMIN, fn: cerrarMes_ },

  // Pedido a oficinas y recepción
  resumenPedidoOficina:    { roles: GESTION, fn: resumenPedidoOficina_ },
  crearPedidoOficina:      { roles: GESTION, fn: crearPedidoOficina_ },
  registrarRecepcion:      { roles: GESTION, fn: registrarRecepcion_ },
  resumenRecepcion:        { roles: TODOS, fn: resumenRecepcion_ },

  // Usuarios
  listarUsuarios:          { roles: ADMIN, fn: listarUsuarios_ },
  guardarUsuario:          { roles: ADMIN, fn: guardarUsuario_ },
  restablecerClaveUsuario: { roles: ADMIN, fn: restablecerClaveUsuario_ }
};

// Acciones que solo LEEN: no esperan turno (candado) y así van más rápido
const SOLO_LECTURA = ['yo', 'inicio', 'listarAvisos', 'listarNombresUsuarios', 'listarVehiculos', 'historialVehiculo',
  'fotoVehiculo', 'listarArticulos', 'listarMovimientos', 'listarDotacion', 'listarPedidos', 'resumenPedidoOficina',
  'resumenRecepcion', 'listarUsuarios'];

// ================== PUNTO DE ENTRADA DE LA WEB ==================
function doPost(e) {
  let respuesta;
  const lock = LockService.getScriptLock();
  let bloqueado = false;
  MEMORIA = {};
  try {
    const peticion = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    // Se pueden pedir varias cosas de una vez: { lote: [{accion, datos}, ...] }
    const lista = peticion.lote || [{ accion: peticion.accion, datos: peticion.datos }];
    if (lista.some(function (p) { return SOLO_LECTURA.indexOf(p.accion) < 0; })) {
      lock.waitLock(20000); // evita que dos personas escriban a la vez y se pisen
      bloqueado = true;
    }
    if (peticion.lote) {
      respuesta = { ok: true, datos: lista.map(function (p) {
        try { return { ok: true, datos: ejecutar_(p.accion, p.datos || {}, peticion.token) }; }
        catch (err) { return { ok: false, error: err.message }; }
      }) };
    } else {
      respuesta = { ok: true, datos: ejecutar_(peticion.accion, peticion.datos || {}, peticion.token) };
    }
  } catch (err) {
    respuesta = { ok: false, error: err.message };
  } finally {
    if (bloqueado) { try { lock.releaseLock(); } catch (x) { /* nada */ } }
  }
  return ContentService.createTextOutput(JSON.stringify(respuesta)).setMimeType(ContentService.MimeType.JSON);
}

// Abriendo la URL del script en el navegador se ve este mensaje (sirve para comprobar que funciona)
function doGet() {
  return ContentService.createTextOutput('✅ API de ' + APP_NOMBRE + ' funcionando (v2).');
}

function ejecutar_(accion, datos, token) {
  const a = ACCIONES[accion];
  if (!a) throw new Error('Acción desconocida: ' + accion);
  if (!a.roles) return a.fn(datos);
  const u = usuarioDeToken_(token);
  if (!u) throw new Error('SESION_CADUCADA');
  if (u.debeCambiarClave === 'SI' && ['cambiarClave', 'yo', 'salir'].indexOf(accion) < 0) {
    throw new Error('Debes cambiar tu contraseña antes de continuar.');
  }
  if (a.roles.indexOf(u.rol) < 0) throw new Error('No tienes permiso para hacer esto.');
  return a.fn(datos, u, token);
}

// ================== AYUDANTES PARA LEER/ESCRIBIR LA HOJA ==================
// Memoria de la petición actual: cada pestaña se lee de la hoja UNA sola vez.
// Al escribir en una pestaña se borra su memoria para volver a leerla actualizada.
let MEMORIA = {};

function libro_() { return SpreadsheetApp.getActiveSpreadsheet(); }

function hoja_(nombre) {
  const h = libro_().getSheetByName(nombre);
  if (!h) throw new Error('Falta la pestaña "' + nombre + '". Ejecuta instalar() desde el menú 🔧 Gestión web.');
  return h;
}

function leer_(nombre) {
  if (!MEMORIA[nombre]) MEMORIA[nombre] = leerHoja_(nombre);
  return MEMORIA[nombre].slice();
}

// Devuelve las filas como lista de objetos: [{id:'..', matricula:'..', _fila: 2}, ...]
function leerHoja_(nombre) {
  const valores = hoja_(nombre).getDataRange().getValues();
  const cabecera = valores.shift() || [];
  const lista = [];
  valores.forEach(function (fila, i) {
    if (!fila.some(function (c) { return c !== '' && c !== null; })) return; // fila vacía
    const o = { _fila: i + 2 };
    cabecera.forEach(function (col, j) {
      const v = fila[j];
      o[col] = v instanceof Date ? fecha_(v) : String(v === null || v === undefined ? '' : v);
    });
    lista.push(o);
  });
  return lista;
}

function insertar_(nombre, obj) {
  const fila = TABLAS[nombre].map(function (c) { return obj[c] === undefined || obj[c] === null ? '' : String(obj[c]); });
  hoja_(nombre).appendRow(fila);
  delete MEMORIA[nombre];
  return obj;
}

function actualizar_(nombre, numFila, cambios) {
  const cab = TABLAS[nombre];
  const rango = hoja_(nombre).getRange(numFila, 1, 1, cab.length);
  const valores = rango.getValues()[0];
  cab.forEach(function (c, j) {
    if (Object.prototype.hasOwnProperty.call(cambios, c)) valores[j] = cambios[c] === null || cambios[c] === undefined ? '' : String(cambios[c]);
  });
  rango.setValues([valores]);
  delete MEMORIA[nombre];
}

function borrarFilas_(nombre, filas) {
  const h = hoja_(nombre);
  filas.sort(function (a, b) { return b - a; }).forEach(function (f) { h.deleteRow(f); }); // de abajo arriba
  delete MEMORIA[nombre];
}

function buscar_(nombre, campo, valor) {
  return leer_(nombre).filter(function (o) { return String(o[campo]) === String(valor); })[0] || null;
}

function porId_(nombre) {
  const m = {}; leer_(nombre).forEach(function (o) { m[o.id] = o; }); return m;
}

function obligatorio_(obj, msg) { if (!obj) throw new Error(msg); return obj; }

function limpio_(o) {
  const c = {};
  Object.keys(o).forEach(function (k) { if (k !== '_fila' && k !== 'hash' && k !== 'sal') c[k] = o[k]; });
  return c;
}

function num_(v) { const n = Number(String(v === undefined || v === null ? '' : v).replace(',', '.')); return isNaN(n) ? 0 : n; }
function red_(n) { return Math.round(n * 1000) / 1000; } // evita 0.30000000004
function txt_(v) { return String(v === undefined || v === null ? '' : v).trim(); }
function id_() { return Utilities.getUuid().replace(/-/g, '').slice(0, 10); }
function fecha_(d) { return Utilities.formatDate(d, ZONA_HORARIA, 'yyyy-MM-dd HH:mm'); }
function ahora_() { return fecha_(new Date()); }
function hoy_() { return Utilities.formatDate(new Date(), ZONA_HORARIA, 'yyyy-MM-dd'); }
function mesHoy_() { return Utilities.formatDate(new Date(), ZONA_HORARIA, 'yyyy-MM'); }
function diaHoy_() { return Number(Utilities.formatDate(new Date(), ZONA_HORARIA, 'd')); }
function mes_(m) { return /^\d{4}-\d{2}$/.test(m || '') ? m : mesHoy_(); }
function mesSiguiente_(m) {
  const p = m.split('-').map(Number);
  return p[1] === 12 ? (p[0] + 1) + '-01' : p[0] + '-' + ('0' + (p[1] + 1)).slice(-2);
}

function config_(clave) { const c = buscar_('Config', 'clave', clave); return c ? c.valor : ''; }
function fijarConfig_(clave, valor) {
  const c = buscar_('Config', 'clave', clave);
  if (c) actualizar_('Config', c._fila, { valor: valor }); else insertar_('Config', { clave: clave, valor: valor });
}

// ================== CONTRASEÑAS Y SESIONES ==================
// La contraseña nunca se guarda: se guarda su "huella" (hash) mezclada con una "sal" aleatoria.
function hash_(clave, sal) {
  let h = sal + '|' + clave;
  for (let i = 0; i < ITERACIONES_HASH; i++) {
    h = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + sal, Utilities.Charset.UTF_8)
      .map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
  }
  return h;
}

function bytesAleatorios_() {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Utilities.getUuid() + Date.now());
}

function claveTemporal_() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  return bytesAleatorios_().slice(0, 10).map(function (b) { return abc[(b & 255) % abc.length]; }).join('');
}

function codigoNumerico_() {
  return bytesAleatorios_().slice(0, 6).map(function (b) { return String((b & 255) % 10); }).join('');
}

function validarClaveNueva_(clave) {
  if (String(clave || '').length < 8) throw new Error('La contraseña debe tener al menos 8 caracteres.');
}

function fijarClave_(u, nueva, debeCambiar) {
  const sal = Utilities.getUuid();
  actualizar_('Usuarios', u._fila, { sal: sal, hash: hash_(nueva, sal), debeCambiarClave: debeCambiar ? 'SI' : 'NO' });
}

function publico_(u) {
  return { usuario: u.usuario, nombre: u.nombre, email: u.email, rol: u.rol, debeCambiarClave: u.debeCambiarClave === 'SI' };
}

function login_(d) {
  const usuario = txt_(d.usuario).toLowerCase();
  const cache = CacheService.getScriptCache();
  const k = 'fallos_' + usuario;
  const fallos = num_(cache.get(k));
  if (fallos >= 5) throw new Error('Demasiados intentos fallidos. Espera 15 minutos o pide al administrador que restaure tu contraseña.');
  const u = buscar_('Usuarios', 'usuario', usuario);
  if (!u || u.activo !== 'SI' || hash_(String(d.clave || ''), u.sal) !== u.hash) {
    cache.put(k, String(fallos + 1), 900);
    throw new Error('Usuario o contraseña incorrectos.');
  }
  cache.remove(k);
  limpiarSesiones_();
  const token = Utilities.getUuid() + Utilities.getUuid();
  insertar_('Sesiones', { token: token, usuario: usuario, caduca: new Date(Date.now() + HORAS_SESION * 3600000).toISOString() });
  return { token: token, usuario: publico_(u) };
}

function usuarioDeToken_(token) {
  if (!token) return null;
  const cache = CacheService.getScriptCache();
  let usuario = cache.get('ses_' + token);
  if (!usuario) {
    const s = buscar_('Sesiones', 'token', token);
    if (!s) return null;
    const segundos = Math.floor((new Date(s.caduca) - new Date()) / 1000);
    if (segundos <= 0) return null;
    usuario = s.usuario;
    cache.put('ses_' + token, usuario, Math.min(segundos, 21600)); // la caché dura como máximo 6 h
  }
  const u = buscar_('Usuarios', 'usuario', usuario);
  return u && u.activo === 'SI' ? u : null;
}

function limpiarSesiones_() {
  const ahora = new Date();
  borrarFilas_('Sesiones', leer_('Sesiones').filter(function (s) { return new Date(s.caduca) < ahora; }).map(function (s) { return s._fila; }));
}

function cerrarSesionesDe_(usuario) {
  const sesiones = leer_('Sesiones').filter(function (s) { return s.usuario === usuario; });
  const cache = CacheService.getScriptCache();
  sesiones.forEach(function (s) { cache.remove('ses_' + s.token); });
  borrarFilas_('Sesiones', sesiones.map(function (s) { return s._fila; }));
}

function salir_(d, u, token) {
  const s = buscar_('Sesiones', 'token', token);
  if (s) borrarFilas_('Sesiones', [s._fila]);
  CacheService.getScriptCache().remove('ses_' + token);
  return true;
}

function cambiarClave_(d, u) {
  if (hash_(String(d.actual || ''), u.sal) !== u.hash) throw new Error('La contraseña actual no es correcta.');
  validarClaveNueva_(d.nueva);
  if (d.nueva === d.actual) throw new Error('La nueva contraseña debe ser distinta de la actual.');
  fijarClave_(u, d.nueva, false);
  return publico_(buscar_('Usuarios', 'usuario', u.usuario));
}

// --- "He olvidado mi contraseña": se envía un código de 6 cifras al correo ---
function olvideClave_(d) {
  const usuario = txt_(d.usuario).toLowerCase();
  const mensaje = 'Si el usuario existe y tiene correo, le hemos enviado un código. Revisa tu correo (también la carpeta de spam).';
  const u = buscar_('Usuarios', 'usuario', usuario);
  if (!u || u.activo !== 'SI' || !u.email) return mensaje;
  borrarFilas_('Codigos', leer_('Codigos').filter(function (c) { return c.usuario === usuario; }).map(function (c) { return c._fila; }));
  const codigo = codigoNumerico_();
  insertar_('Codigos', { usuario: usuario, codigoHash: hash_(codigo, usuario), caduca: new Date(Date.now() + 15 * 60000).toISOString() });
  enviarCorreo_(u.email, 'Código para cambiar tu contraseña',
    'Hola ' + u.nombre + ',\n\nTu código para crear una nueva contraseña es: ' + codigo +
    '\n\nCaduca en 15 minutos. Si no lo has pedido tú, ignora este correo.');
  return mensaje;
}

function restablecerConCodigo_(d) {
  const usuario = txt_(d.usuario).toLowerCase();
  const cache = CacheService.getScriptCache();
  const k = 'codigo_' + usuario;
  if (num_(cache.get(k)) >= 5) throw new Error('Demasiados intentos. Pide un código nuevo dentro de 15 minutos.');
  const c = buscar_('Codigos', 'usuario', usuario);
  if (!c || new Date(c.caduca) < new Date() || hash_(txt_(d.codigo), usuario) !== c.codigoHash) {
    cache.put(k, String(num_(cache.get(k)) + 1), 900);
    throw new Error('Código incorrecto o caducado.');
  }
  validarClaveNueva_(d.nueva);
  const u = obligatorio_(buscar_('Usuarios', 'usuario', usuario), 'Usuario no encontrado.');
  fijarClave_(u, d.nueva, false);
  borrarFilas_('Codigos', [c._fila]);
  cerrarSesionesDe_(usuario);
  cache.remove(k);
  cache.remove('fallos_' + usuario);
  return 'Contraseña cambiada. Ya puedes entrar con la nueva.';
}

// ================== AVISOS (web + correo) ==================
function enviarCorreo_(email, asunto, texto) {
  if (!email) return;
  try {
    MailApp.sendEmail({ to: email, subject: '[' + APP_NOMBRE + '] ' + asunto, body: texto + (URL_WEB ? '\n\nEntra en la web: ' + URL_WEB : '') });
  } catch (e) {
    console.warn('No se pudo enviar el correo a ' + email + ': ' + e.message);
  }
}

function usuariosConRol_(roles) {
  return leer_('Usuarios').filter(function (u) { return u.activo === 'SI' && roles.indexOf(u.rol) >= 0; });
}

function usuario_(usuario) {
  const u = buscar_('Usuarios', 'usuario', usuario);
  return u && u.activo === 'SI' ? u : null;
}

/**
 * Crea un aviso en la web (campanita) para cada destinatario y le manda un correo.
 *  opciones.clave:   si ya se avisó con la misma clave en los últimos 7 días, no se repite.
 *  opciones.asunto:  asunto del correo (false = sin correo).
 *  opciones.excepto: usuario al que NO avisar (normalmente quien hace la acción).
 */
function notificar_(destinatarios, texto, opciones) {
  const op = opciones || {};
  const previos = op.clave ? leer_('Avisos') : [];
  const hace7dias = fecha_(new Date(Date.now() - 7 * 86400000));
  destinatarios.forEach(function (u) {
    if (!u || (op.excepto && u.usuario === op.excepto)) return;
    if (op.clave && previos.some(function (a) { return a.usuario === u.usuario && a.clave === op.clave && a.fecha >= hace7dias; })) return;
    insertar_('Avisos', { id: id_(), fecha: ahora_(), usuario: u.usuario, texto: texto, clave: op.clave || '', leido: 'NO' });
    if (op.asunto !== false) enviarCorreo_(u.email, op.asunto || 'Nuevo aviso', texto);
  });
}

function listarAvisos_(d, u) {
  const mios = leer_('Avisos').filter(function (a) { return a.usuario === u.usuario; });
  return {
    noLeidos: mios.filter(function (a) { return a.leido !== 'SI'; }).length,
    avisos: mios.slice(-30).reverse().map(limpio_)
  };
}

function marcarAvisosLeidos_(d, u) {
  leer_('Avisos').forEach(function (a) {
    if (a.usuario === u.usuario && a.leido !== 'SI') actualizar_('Avisos', a._fila, { leido: 'SI' });
  });
  return true;
}

function listarNombresUsuarios_() {
  return leer_('Usuarios').filter(function (u) { return u.activo === 'SI'; })
    .map(function (u) { return { usuario: u.usuario, nombre: u.nombre }; });
}

function nombresUsuarios_() {
  const n = {}; leer_('Usuarios').forEach(function (u) { n[u.usuario] = u.nombre || u.usuario; });
  return n;
}

// ================== VEHÍCULOS ==================
// Admin y almacén ven todos los vehículos; un conductor solo los que tiene asignados
function puedeVerVehiculo_(u, v) {
  return !u || GESTION.indexOf(u.rol) >= 0 || v.conductor === u.usuario;
}

function comprobarVehiculo_(u, vehiculoId) {
  const v = obligatorio_(buscar_('Vehiculos', 'id', vehiculoId), 'Vehículo no encontrado.');
  if (!puedeVerVehiculo_(u, v)) throw new Error('Este vehículo no está asignado a ti.');
  return v;
}

function estadoRevision_(faltan) {
  if (faltan <= 0) return 'vencida';
  if (faltan <= MARGEN_KM_AVISO) return 'proxima';
  return 'ok';
}

function serviciosDe_(v) {
  return v.servicio === 'AMBOS' ? ['DDD', 'LEGIONELLA'] : (SERVICIOS.indexOf(v.servicio) >= 0 ? [v.servicio] : []);
}

// Lo que debe llevar un vehículo según sus servicios (si un artículo está en las dos plantillas, cuenta la mayor)
function dotacionDe_(v, dotacion) {
  const servicios = serviciosDe_(v);
  const req = {};
  dotacion.forEach(function (x) {
    if (servicios.indexOf(x.servicio) < 0) return;
    req[x.articuloId] = Math.max(req[x.articuloId] || 0, num_(x.cantidad));
  });
  return req;
}

// Para movimientos: datos del artículo SIN pisar el "tipo" del movimiento
function datosArticuloMov_(a) {
  const d = datosArticulo_(a);
  return { descripcion: d.descripcion, marca: d.marca, unidad: d.unidad, tipoArticulo: d.tipo };
}

function datosArticulo_(a) {
  return a ? { descripcion: a.descripcion, tipo: a.tipo || 'MERCANCIA', marca: a.marca, unidad: a.unidad || 'ud' }
           : { descripcion: '(artículo borrado)', tipo: 'MERCANCIA', marca: '', unidad: '' };
}

function listarVehiculos_(d, u) {
  const revisiones = leer_('Revisiones');
  const stock = leer_('StockVehiculo');
  const dotacion = leer_('Dotacion');
  const articulos = porId_('Articulos');
  return leer_('Vehiculos').filter(function (v) { return puedeVerVehiculo_(u, v); }).map(function (v) {
    const km = num_(v.kmActuales);
    const o = limpio_(v);
    o.revisiones = revisiones.filter(function (r) { return r.vehiculoId === v.id; }).map(function (r) {
      const proxima = num_(r.ultimaKm) + num_(r.intervaloKm);
      const x = limpio_(r);
      x.proximaKm = proxima; x.faltanKm = proxima - km; x.estado = estadoRevision_(x.faltanKm);
      return x;
    });
    // Carga del vehículo: lo que lleva + lo que debería llevar (dotación)
    const req = dotacionDe_(v, dotacion);
    const carga = {};
    stock.filter(function (s) { return s.vehiculoId === v.id; }).forEach(function (s) {
      carga[s.articuloId] = Object.assign({ id: s.id, articuloId: s.articuloId, cantidad: num_(s.cantidad), estado: s.estado || 'OK', notas: s.notas }, datosArticulo_(articulos[s.articuloId]));
    });
    Object.keys(req).forEach(function (aid) {
      if (!carga[aid]) carga[aid] = Object.assign({ id: '', articuloId: aid, cantidad: 0, estado: '', notas: '' }, datosArticulo_(articulos[aid]));
    });
    o.carga = Object.keys(carga).map(function (aid) {
      const c = carga[aid];
      c.debe = req[aid] || 0;
      c.falta = red_(Math.max(0, c.debe - c.cantidad));
      return c;
    }).filter(function (c) { return c.cantidad > 0 || c.debe > 0; })
      .sort(function (a, b) { return a.descripcion.localeCompare(b.descripcion); });
    o.faltan = o.carga.filter(function (c) { return c.falta > 0; })
      .map(function (c) { return { articuloId: c.articuloId, descripcion: c.descripcion, unidad: c.unidad, falta: c.falta }; });
    o.herramientasMal = o.carga.filter(function (c) { return c.tipo === 'HERRAMIENTA' && c.cantidad > 0 && ['REVISAR', 'DAÑADA', 'PERDIDA'].indexOf(c.estado) >= 0; }).length;
    const kmContratados = num_(v.kmContratados);
    o.usoContrato = kmContratados ? Math.round(km / kmContratados * 100) : null;
    o.diasFinContrato = v.finContrato ? Math.ceil((new Date(v.finContrato + 'T00:00:00') - new Date()) / 86400000) : null;
    return o;
  });
}

function vehiculoCompleto_(id) {
  return obligatorio_(listarVehiculos_({}, null).filter(function (v) { return v.id === id; })[0], 'Vehículo no encontrado.');
}

function historialVehiculo_(d, u) {
  comprobarVehiculo_(u, d.vehiculoId);
  const articulos = porId_('Articulos');
  const mes = mes_(d.mes);
  return {
    km: leer_('HistorialKm').filter(function (h) { return h.vehiculoId === d.vehiculoId; }).slice(-30).reverse().map(limpio_),
    revisiones: leer_('HistorialRevisiones').filter(function (h) { return h.vehiculoId === d.vehiculoId; }).reverse().map(limpio_),
    movimientos: leer_('Movimientos').filter(function (m) {
      return (m.origen === d.vehiculoId || m.destino === d.vehiculoId) && m.fecha.indexOf(mes) === 0;
    }).reverse().map(function (m) { const o = limpio_(m); Object.assign(o, datosArticuloMov_(articulos[m.articuloId])); return o; })
  };
}

function guardarVehiculo_(d) {
  const campos = ['matricula', 'marca', 'modelo', 'servicio', 'conductor', 'empresaRenting', 'numContrato', 'finContrato', 'kmContratados', 'estado', 'notas'];
  const obj = {};
  campos.forEach(function (c) { if (c in d) obj[c] = txt_(d[c]); });
  if ('matricula' in obj) obj.matricula = obj.matricula.toUpperCase().replace(/[\s-]/g, '');
  if ('servicio' in obj && ['DDD', 'LEGIONELLA', 'AMBOS', ''].indexOf(obj.servicio) < 0) throw new Error('Servicio no válido.');
  const otro = obj.matricula ? buscar_('Vehiculos', 'matricula', obj.matricula) : null;
  if (d.id) {
    const v = obligatorio_(buscar_('Vehiculos', 'id', d.id), 'Vehículo no encontrado.');
    if (otro && otro.id !== d.id) throw new Error('Ya existe otro vehículo con esa matrícula.');
    actualizar_('Vehiculos', v._fila, obj);
    return d.id;
  }
  if (!obj.matricula) throw new Error('La matrícula es obligatoria.');
  if (otro) throw new Error('Ya existe un vehículo con esa matrícula.');
  const km = Math.round(num_(d.kmActuales));
  const nuevo = Object.assign({ id: id_(), kmActuales: km, fechaKm: ahora_() }, obj);
  if (!nuevo.estado) nuevo.estado = 'ACTIVO';
  insertar_('Vehiculos', nuevo);
  if (km) insertar_('HistorialKm', { fecha: ahora_(), vehiculoId: nuevo.id, km: km, usuario: 'alta' });
  return nuevo.id;
}

function actualizarKm_(d, u) {
  const v = comprobarVehiculo_(u, d.vehiculoId);
  const km = Math.round(num_(d.km));
  if (km <= 0) throw new Error('Escribe los km que marca el cuentakilómetros.');
  const corregir = d.corregir === true && u.rol === 'admin';
  if (km < num_(v.kmActuales) && !corregir) throw new Error('Los km no pueden ser menores que los últimos apuntados (' + v.kmActuales + ').');
  actualizar_('Vehiculos', v._fila, { kmActuales: km, fechaKm: ahora_() });
  insertar_('HistorialKm', { fecha: ahora_(), vehiculoId: v.id, km: km, usuario: u.usuario });
  avisosVehiculo_(vehiculoCompleto_(v.id));
  return km;
}

// ---------- Fotos (carpeta PRIVADA de tu Drive; la web las pide a través de este script) ----------
function carpetaFotos_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('CARPETA_FOTOS_ID');
  if (id) {
    try { const c = DriveApp.getFolderById(id); if (!c.isTrashed()) return c; } catch (e) { /* se borró: se crea otra */ }
  }
  const carpeta = DriveApp.createFolder(CARPETA_FOTOS);
  props.setProperty('CARPETA_FOTOS_ID', carpeta.getId());
  return carpeta;
}

function subirFotoVehiculo_(d) {
  const v = obligatorio_(buscar_('Vehiculos', 'id', d.vehiculoId), 'Vehículo no encontrado.');
  const partes = /^data:(image\/(jpeg|png|webp));base64,(.+)$/.exec(String(d.imagen || ''));
  if (!partes) throw new Error('El archivo no es una imagen válida.');
  if (partes[3].length > 3000000) throw new Error('La foto es demasiado grande.');
  const blob = Utilities.newBlob(Utilities.base64Decode(partes[3]), partes[1], v.matricula + '_' + hoy_() + '.jpg');
  const archivo = carpetaFotos_().createFile(blob);
  if (v.fotoId) { try { DriveApp.getFileById(v.fotoId).setTrashed(true); } catch (e) { /* ya no existía */ } }
  actualizar_('Vehiculos', v._fila, { fotoId: archivo.getId() });
  return archivo.getId();
}

function fotoVehiculo_(d, u) {
  const v = comprobarVehiculo_(u, d.vehiculoId);
  if (!v.fotoId) return null;
  const blob = DriveApp.getFileById(v.fotoId).getBlob();
  return 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes());
}

// ---------- Revisiones ----------
function guardarRevision_(d) {
  const v = obligatorio_(buscar_('Vehiculos', 'id', d.vehiculoId), 'Vehículo no encontrado.');
  if (!txt_(d.tipo)) throw new Error('Indica el tipo de revisión.');
  if (num_(d.intervaloKm) <= 0) throw new Error('Indica cada cuántos km se hace.');
  const obj = {
    vehiculoId: v.id, tipo: txt_(d.tipo), intervaloKm: Math.round(num_(d.intervaloKm)),
    ultimaKm: txt_(d.ultimaKm) === '' ? num_(v.kmActuales) : Math.round(num_(d.ultimaKm)),
    ultimaFecha: txt_(d.ultimaFecha), notas: txt_(d.notas)
  };
  if (d.id) {
    const r = obligatorio_(buscar_('Revisiones', 'id', d.id), 'Revisión no encontrada.');
    actualizar_('Revisiones', r._fila, obj);
    return d.id;
  }
  obj.id = id_();
  insertar_('Revisiones', obj);
  return obj.id;
}

function borrarRevision_(d) {
  const r = obligatorio_(buscar_('Revisiones', 'id', d.id), 'Revisión no encontrada.');
  borrarFilas_('Revisiones', [r._fila]);
  return true;
}

function marcarRevisionHecha_(d, u) {
  const r = obligatorio_(buscar_('Revisiones', 'id', d.id), 'Revisión no encontrada.');
  const v = obligatorio_(buscar_('Vehiculos', 'id', r.vehiculoId), 'Vehículo no encontrado.');
  const km = txt_(d.km) === '' ? num_(v.kmActuales) : Math.round(num_(d.km));
  actualizar_('Revisiones', r._fila, { ultimaKm: km, ultimaFecha: hoy_() });
  insertar_('HistorialRevisiones', { fecha: ahora_(), vehiculoId: v.id, tipo: r.tipo, km: km, usuario: u.usuario, notas: txt_(d.notas) });
  if (km > num_(v.kmActuales)) {
    actualizar_('Vehiculos', v._fila, { kmActuales: km, fechaKm: ahora_() });
    insertar_('HistorialKm', { fecha: ahora_(), vehiculoId: v.id, km: km, usuario: u.usuario });
  }
  return true;
}

// Avisos de un vehículo: revisiones, km contratados y fin de contrato
function avisosVehiculo_(v) {
  if (v.estado === 'BAJA') return;
  const gestores = usuariosConRol_(GESTION);
  v.revisiones.forEach(function (r) {
    if (r.estado === 'ok') return;
    const texto = r.estado === 'vencida'
      ? '🔴 ' + v.matricula + ': revisión "' + r.tipo + '" VENCIDA (se ha pasado ' + (-r.faltanKm) + ' km).'
      : '🟡 ' + v.matricula + ': revisión "' + r.tipo + '" dentro de ' + r.faltanKm + ' km.';
    notificar_(gestores, texto, { clave: 'rev_' + r.id + '_' + r.estado + '_' + r.proximaKm, asunto: 'Revisión ' + v.matricula });
  });
  if (v.usoContrato !== null && v.usoContrato >= PORCENTAJE_AVISO_CONTRATO) {
    notificar_(gestores, '⚠️ ' + v.matricula + ' lleva el ' + v.usoContrato + '% de los km contratados con el renting (' + v.kmActuales + ' de ' + v.kmContratados + ').',
      { clave: 'contrato_' + v.id + '_' + Math.floor(v.usoContrato / 5), asunto: 'Km del renting ' + v.matricula });
  }
  if (v.diasFinContrato !== null && v.diasFinContrato <= DIAS_AVISO_FIN_CONTRATO) {
    notificar_(gestores, '📅 El renting de ' + v.matricula + ' termina el ' + v.finContrato + ' (' + v.diasFinContrato + ' días).',
      { clave: 'fin_' + v.id, asunto: 'Fin de renting ' + v.matricula });
  }
}

// ================== ARTÍCULOS Y STOCK ==================
function listarArticulos_() {
  const enVehiculos = {};
  leer_('StockVehiculo').forEach(function (s) { enVehiculos[s.articuloId] = red_((enVehiculos[s.articuloId] || 0) + num_(s.cantidad)); });
  const res = reservas_();
  return leer_('Articulos').map(function (a) {
    const o = limpio_(a);
    o.tipo = o.tipo || 'MERCANCIA';
    o.enVehiculos = enVehiculos[a.id] || 0;
    o.total = red_(num_(a.stock) + o.enVehiculos);
    o.pedidoPorCompaneros = res.pendiente[a.id] || 0;
    o.disponible = Math.max(0, red_(res.libre[a.id] !== undefined ? res.libre[a.id] : num_(a.stock)));
    return o;
  });
}

function guardarArticulo_(d, u) {
  const campos = ['codigo', 'descripcion', 'tipo', 'servicio', 'marca', 'categoria', 'unidad', 'formato', 'factor', 'stockMinimo', 'ubicacion', 'activo'];
  const obj = {};
  campos.forEach(function (c) { if (c in d) obj[c] = txt_(d[c]); });
  if ('tipo' in obj && TIPOS_ARTICULO.indexOf(obj.tipo) < 0) throw new Error('Tipo no válido.');
  if ('servicio' in obj && ['DDD', 'LEGIONELLA', 'AMBOS', ''].indexOf(obj.servicio) < 0) throw new Error('Servicio no válido.');
  if ('factor' in obj && obj.factor !== '' && num_(obj.factor) <= 0) throw new Error('El contenido del formato debe ser mayor que 0.');
  if (d.id) {
    const a = obligatorio_(buscar_('Articulos', 'id', d.id), 'Artículo no encontrado.');
    if ('descripcion' in obj && !obj.descripcion) throw new Error('La descripción es obligatoria.');
    actualizar_('Articulos', a._fila, obj); // el stock NO se toca aquí: solo con movimientos
    return d.id;
  }
  if (!obj.descripcion) throw new Error('La descripción es obligatoria.');
  const nuevo = Object.assign({ id: id_(), tipo: 'MERCANCIA', unidad: 'ud', stock: 0, stockMinimo: 0 }, obj);
  if (!nuevo.unidad) nuevo.unidad = 'ud';
  if (!nuevo.tipo) nuevo.tipo = 'MERCANCIA';
  nuevo.activo = 'SI';
  insertar_('Articulos', nuevo);
  if (num_(d.stockInicial) > 0) {
    cambiarStockAlmacen_(nuevo.id, num_(d.stockInicial));
    movimiento_('ENTRADA', nuevo.id, num_(d.stockInicial), 'PROVEEDOR', 'ALMACEN', u, 'Stock inicial');
  }
  return nuevo.id;
}

function articulo_(id) { return obligatorio_(buscar_('Articulos', 'id', id), 'Artículo no encontrado.'); }

function cambiarStockAlmacen_(articuloId, delta) {
  const a = articulo_(articuloId);
  const antes = num_(a.stock);
  const despues = red_(antes + delta);
  if (despues < 0) throw new Error('No hay suficiente "' + a.descripcion + '" en el almacén (constan ' + antes + ' ' + a.unidad + ').');
  actualizar_('Articulos', a._fila, { stock: despues });
  const minimo = num_(a.stockMinimo);
  if (minimo > 0 && despues <= minimo && antes > minimo) {
    notificar_(usuariosConRol_(GESTION), '📉 Stock bajo en almacén: "' + a.descripcion + '" quedan ' + despues + ' ' + (a.unidad || '') + ' (mínimo ' + minimo + ').',
      { asunto: 'Stock bajo: ' + a.descripcion });
  }
  return despues;
}

function filaStockVehiculo_(vehiculoId, articuloId) {
  return leer_('StockVehiculo').filter(function (s) { return s.vehiculoId === vehiculoId && s.articuloId === articuloId; })[0] || null;
}

function cambiarStockVehiculo_(vehiculoId, articuloId, delta) {
  const fila = filaStockVehiculo_(vehiculoId, articuloId);
  const antes = fila ? num_(fila.cantidad) : 0;
  const despues = red_(antes + delta);
  if (despues < 0) {
    const a = articulo_(articuloId);
    throw new Error('En el vehículo no hay suficiente "' + a.descripcion + '" (constan ' + antes + ' ' + a.unidad + ').');
  }
  if (fila) actualizar_('StockVehiculo', fila._fila, { cantidad: despues });
  else insertar_('StockVehiculo', { id: id_(), vehiculoId: vehiculoId, articuloId: articuloId, cantidad: despues, estado: 'OK', notas: '' });
  return despues;
}

function movimiento_(tipo, articuloId, cantidad, origen, destino, u, motivo) {
  insertar_('Movimientos', {
    id: id_(), fecha: ahora_(), tipo: tipo, articuloId: articuloId, cantidad: red_(cantidad),
    origen: origen, destino: destino, usuario: u ? u.usuario : '', motivo: motivo || ''
  });
}

/**
 * Operaciones con el stock de un vehículo (varias líneas de una vez):
 *  CARGA      almacén -> vehículo  ("Me llevo del almacén")
 *  CONSUMO    vehículo -> se gasta ("He gastado")   (sin vehículo: se gasta del almacén)
 *  DEVOLUCION vehículo -> almacén  ("Devuelvo")
 *  RECUENTO   se escribe lo que hay de verdad en el vehículo y se ajusta la diferencia
 *  BAJA       herramienta rota/perdida que sale del vehículo (solo almacén/admin)
 */
function registrarOperacion_(d, u) {
  const tipo = txt_(d.tipo).toUpperCase();
  if (['CARGA', 'CONSUMO', 'DEVOLUCION', 'RECUENTO', 'BAJA'].indexOf(tipo) < 0) throw new Error('Operación no válida.');
  const vehiculoId = txt_(d.vehiculoId);
  if (!vehiculoId && tipo !== 'CONSUMO') throw new Error('Elige el vehículo.');
  if (!vehiculoId && GESTION.indexOf(u.rol) < 0) throw new Error('Elige tu vehículo.');
  const v = vehiculoId ? comprobarVehiculo_(u, vehiculoId) : null;
  if (tipo === 'BAJA' && GESTION.indexOf(u.rol) < 0) throw new Error('Solo almacén o administrador pueden dar de baja herramientas.');

  // Juntamos líneas repetidas y comprobamos TODO antes de tocar nada (o se hace todo o nada)
  const lineas = {};
  (d.lineas || []).forEach(function (l) {
    const c = num_(l.cantidad);
    if (!l.articuloId || (tipo !== 'RECUENTO' && c <= 0) || c < 0) return;
    lineas[l.articuloId] = tipo === 'RECUENTO' ? c : red_((lineas[l.articuloId] || 0) + c);
  });
  const ids = Object.keys(lineas);
  if (!ids.length) throw new Error('No has indicado ninguna cantidad.');
  ids.forEach(function (aid) {
    const a = articulo_(aid);
    const c = lineas[aid];
    if (tipo === 'CARGA' && c > num_(a.stock)) throw new Error('En el almacén solo constan ' + a.stock + ' ' + a.unidad + ' de "' + a.descripcion + '". Avisa a almacén para que revise el stock.');
    if (['CONSUMO', 'DEVOLUCION', 'BAJA'].indexOf(tipo) >= 0) {
      const hay = v ? (filaStockVehiculo_(v.id, aid) ? num_(filaStockVehiculo_(v.id, aid).cantidad) : 0) : num_(a.stock);
      if (c > hay) throw new Error('No puedes ' + (tipo === 'CONSUMO' ? 'gastar' : 'sacar') + ' ' + c + ' ' + a.unidad + ' de "' + a.descripcion + '": ' + (v ? 'en el vehículo' : 'en el almacén') + ' solo constan ' + hay + '.');
    }
  });

  const motivo = txt_(d.motivo);
  let cambios = 0;
  ids.forEach(function (aid) {
    const c = lineas[aid];
    if (tipo === 'CARGA') {
      cambiarStockAlmacen_(aid, -c);
      cambiarStockVehiculo_(v.id, aid, c);
      movimiento_('CARGA', aid, c, 'ALMACEN', v.id, u, motivo);
      aplicarAEntregas_(v.id, u.usuario, aid, c);
    } else if (tipo === 'CONSUMO') {
      if (v) cambiarStockVehiculo_(v.id, aid, -c); else cambiarStockAlmacen_(aid, -c);
      movimiento_('CONSUMO', aid, c, v ? v.id : 'ALMACEN', 'CONSUMO', u, motivo);
    } else if (tipo === 'DEVOLUCION') {
      cambiarStockVehiculo_(v.id, aid, -c);
      cambiarStockAlmacen_(aid, c);
      movimiento_('DEVOLUCION', aid, c, v.id, 'ALMACEN', u, motivo);
    } else if (tipo === 'BAJA') {
      cambiarStockVehiculo_(v.id, aid, -c);
      movimiento_('BAJA', aid, c, v.id, 'BAJA', u, motivo);
    } else if (tipo === 'RECUENTO') {
      const fila = filaStockVehiculo_(v.id, aid);
      const delta = red_(c - (fila ? num_(fila.cantidad) : 0));
      if (delta === 0) return;
      cambiarStockVehiculo_(v.id, aid, delta);
      movimiento_('AJUSTE', aid, delta, v.id, 'AJUSTE', u, motivo || 'Recuento del vehículo');
    }
    cambios++;
  });
  return { cambios: cambios };
}

// Si un conductor se lleva algo que había pedido, se da por entregado en su pedido
function aplicarAEntregas_(vehiculoId, usuario, articuloId, cantidad) {
  let queda = cantidad;
  leer_('Solicitudes').filter(function (l) {
    return l.articuloId === articuloId && abierta_(l) && (l.vehiculoId ? l.vehiculoId === vehiculoId : l.usuario === usuario);
  }).sort(porFecha_).forEach(function (l) {
    if (queda <= 0) return;
    const usar = Math.min(queda, restante_(l));
    queda = red_(queda - usar);
    const entregado = red_(num_(l.entregado) + usar);
    actualizar_('Solicitudes', l._fila, { entregado: entregado, estado: entregado >= num_(l.cantidad) ? 'ENTREGADA' : l.estado, fechaEstado: ahora_() });
  });
}

// Entradas y recuentos del ALMACÉN (solo almacén/admin)
function movimientoAlmacen_(d, u) {
  const tipo = txt_(d.tipo).toUpperCase();
  const a = articulo_(d.articuloId);
  const c = num_(d.cantidad);
  if (tipo === 'ENTRADA') {
    if (c <= 0) throw new Error('La cantidad debe ser mayor que 0.');
    cambiarStockAlmacen_(a.id, c);
    movimiento_('ENTRADA', a.id, c, 'PROVEEDOR', 'ALMACEN', u, txt_(d.motivo));
    marcarRecibidas_();
  } else if (tipo === 'AJUSTE') {
    if (c < 0) throw new Error('La cantidad no puede ser negativa.');
    const delta = red_(c - num_(a.stock));
    if (delta === 0) return num_(a.stock);
    cambiarStockAlmacen_(a.id, delta);
    movimiento_('AJUSTE', a.id, delta, 'ALMACEN', 'AJUSTE', u, txt_(d.motivo) || 'Recuento del almacén');
    if (delta > 0) marcarRecibidas_();
  } else throw new Error('Tipo de movimiento no válido.');
  return num_(articulo_(a.id).stock);
}

function cambiarEstadoHerramienta_(d, u) {
  const s = obligatorio_(buscar_('StockVehiculo', 'id', d.id), 'Herramienta no encontrada.');
  const v = comprobarVehiculo_(u, s.vehiculoId);
  const estado = txt_(d.estado).toUpperCase();
  if (ESTADOS_HERRAMIENTA.indexOf(estado) < 0) throw new Error('Estado no válido.');
  actualizar_('StockVehiculo', s._fila, { estado: estado, notas: txt_(d.notas) });
  if (estado === 'DAÑADA' || estado === 'PERDIDA' || estado === 'REVISAR') {
    const a = articulo_(s.articuloId);
    notificar_(usuariosConRol_(GESTION), '🧰 ' + v.matricula + ': "' + a.descripcion + '"' + (a.marca ? ' (' + a.marca + ')' : '') +
      ' marcada como ' + estado + ' por ' + (u.nombre || u.usuario) + (txt_(d.notas) ? '. ' + txt_(d.notas) : ''),
      { asunto: 'Herramienta ' + estado.toLowerCase() + ' en ' + v.matricula, excepto: u.usuario });
  }
  return true;
}

function listarMovimientos_(d, u) {
  const mes = mes_(d.mes);
  const articulos = porId_('Articulos');
  const vehiculos = porId_('Vehiculos');
  const nombres = nombresUsuarios_();
  const lugar = function (x) { return vehiculos[x] ? vehiculos[x].matricula : x; };
  let movs = leer_('Movimientos').filter(function (m) { return m.fecha.indexOf(mes) === 0; });
  if (GESTION.indexOf(u.rol) < 0) { // un conductor solo ve los movimientos de sus vehículos
    movs = movs.filter(function (m) { return (vehiculos[m.origen] && vehiculos[m.origen].conductor === u.usuario) || (vehiculos[m.destino] && vehiculos[m.destino].conductor === u.usuario); });
  }
  movs = movs.map(function (m) {
    const o = limpio_(m);
    Object.assign(o, datosArticuloMov_(articulos[m.articuloId]));
    o.origenTxt = lugar(m.origen); o.destinoTxt = lugar(m.destino); o.nombre = nombres[m.usuario] || m.usuario;
    return o;
  });
  const agrupar = function (clave) {
    const g = {};
    movs.filter(function (m) { return m.tipo === 'CONSUMO'; }).forEach(function (m) {
      const k = clave(m) + '|' + m.articuloId;
      if (!g[k]) g[k] = { grupo: clave(m), articuloId: m.articuloId, descripcion: m.descripcion, unidad: m.unidad, cantidad: 0 };
      g[k].cantidad = red_(g[k].cantidad + num_(m.cantidad));
    });
    return Object.keys(g).map(function (k) { return g[k]; }).sort(function (a, b) { return a.grupo.localeCompare(b.grupo) || b.cantidad - a.cantidad; });
  };
  return {
    mes: mes,
    movimientos: movs.reverse(),
    porProducto: agrupar(function () { return ''; }),
    porVehiculo: agrupar(function (m) { return m.origenTxt; }),
    porConductor: agrupar(function (m) { return m.nombre; })
  };
}

// ---------- Dotación (plantillas DDD y Legionella) ----------
function listarDotacion_() {
  const articulos = porId_('Articulos');
  const r = { DDD: [], LEGIONELLA: [] };
  leer_('Dotacion').forEach(function (x) {
    if (!r[x.servicio]) return;
    r[x.servicio].push(Object.assign({ articuloId: x.articuloId, cantidad: num_(x.cantidad) }, datosArticulo_(articulos[x.articuloId])));
  });
  Object.keys(r).forEach(function (k) { r[k].sort(function (a, b) { return a.descripcion.localeCompare(b.descripcion); }); });
  return r;
}

function guardarDotacion_(d) {
  const servicio = txt_(d.servicio).toUpperCase();
  if (SERVICIOS.indexOf(servicio) < 0) throw new Error('Servicio no válido.');
  borrarFilas_('Dotacion', leer_('Dotacion').filter(function (x) { return x.servicio === servicio; }).map(function (x) { return x._fila; }));
  const vistos = {};
  (d.lineas || []).forEach(function (l) {
    if (!l.articuloId || num_(l.cantidad) <= 0 || vistos[l.articuloId]) return;
    articulo_(l.articuloId);
    vistos[l.articuloId] = true;
    insertar_('Dotacion', { id: id_(), servicio: servicio, articuloId: l.articuloId, cantidad: red_(num_(l.cantidad)) });
  });
  return Object.keys(vistos).length;
}

// ================== PEDIDOS DE FIN DE MES (compañeros) ==================
function restante_(l) { return red_(num_(l.cantidad) - num_(l.entregado)); }
function abierta_(l) { return ESTADOS_ABIERTOS.indexOf(l.estado) >= 0 && restante_(l) > 0; }
function porFecha_(a, b) { return a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0; }

/**
 * Reparte el stock del almacén entre las líneas abiertas por orden de pedido (el primero que pide, primero).
 *  cubierto[lineaId]  = cuánto de esa línea se puede servir ya con el stock del almacén
 *  pendiente[artId]   = total que falta por entregar de ese artículo
 *  libre[artId]       = stock del almacén que no está comprometido con ningún pedido
 */
function reservas_() {
  const libre = {};
  leer_('Articulos').forEach(function (a) { libre[a.id] = num_(a.stock); });
  const cubierto = {}, pendiente = {};
  leer_('Solicitudes').filter(abierta_).sort(porFecha_).forEach(function (l) {
    if (!l.articuloId) { cubierto[l.id] = 0; return; }
    const r = restante_(l);
    pendiente[l.articuloId] = red_((pendiente[l.articuloId] || 0) + r);
    const c = Math.max(0, Math.min(r, libre[l.articuloId] || 0));
    libre[l.articuloId] = red_((libre[l.articuloId] || 0) - c);
    cubierto[l.id] = c;
  });
  return { cubierto: cubierto, pendiente: pendiente, libre: libre };
}

function cerradoManual_(mes) { return config_('cierre_' + mes) === 'SI'; }

// ¿A qué mes va un pedido hecho hoy?  Hasta el día 25: este mes. Del 26 al 29: este mes "fuera de plazo".
// Después (o si el mes se cerró a mano): el mes siguiente.
function mesParaPedido_() {
  const mes = mesHoy_(), dia = diaHoy_();
  if (!cerradoManual_(mes)) {
    if (dia <= DIA_CIERRE_PEDIDO) return { mes: mes, fueraPlazo: false };
    if (dia <= DIA_LIMITE_PEDIDO) return { mes: mes, fueraPlazo: true };
  }
  return { mes: mesSiguiente_(mes), fueraPlazo: false };
}

function infoPedidos_() {
  const p = mesParaPedido_();
  return {
    mesPedido: p.mes, fueraPlazo: p.fueraPlazo, mesHoy: mesHoy_(), diaHoy: diaHoy_(),
    diaCierre: DIA_CIERRE_PEDIDO, diaLimite: DIA_LIMITE_PEDIDO, cerradoManual: cerradoManual_(mesHoy_())
  };
}

function lineaPublica_(l, res, articulos, vehiculos, nombres) {
  const o = limpio_(l);
  const a = articulos[l.articuloId];
  o.descripcion = a ? a.descripcion : l.descripcion;
  o.unidad = a ? a.unidad : l.unidad;
  o.restante = restante_(l);
  o.cubierto = res.cubierto[l.id] || 0;
  o.disponibilidad = !abierta_(l) ? '' : !l.articuloId ? 'nuevo' : o.cubierto >= o.restante ? 'hay' : o.cubierto > 0 ? 'parcial' : 'no';
  o.matricula = vehiculos[l.vehiculoId] ? vehiculos[l.vehiculoId].matricula : '';
  o.nombre = nombres[l.usuario] || l.usuario;
  return o;
}

function listarPedidos_(d, u) {
  const info = infoPedidos_();
  const mes = mes_(d.mes || info.mesPedido);
  const res = reservas_();
  const articulos = porId_('Articulos'), vehiculos = porId_('Vehiculos'), nombres = nombresUsuarios_();
  const gestion = GESTION.indexOf(u.rol) >= 0;
  const lineas = leer_('Solicitudes').filter(function (l) {
    if (!gestion && l.usuario !== u.usuario) return false;
    if (d.abiertas) return abierta_(l);
    return l.mes === mes || (abierta_(l) && l.mes < mes); // las abiertas de meses anteriores también se ven
  }).sort(porFecha_).reverse().map(function (l) { return lineaPublica_(l, res, articulos, vehiculos, nombres); });
  return { info: info, mes: mes, cerradoManual: cerradoManual_(mes), lineas: lineas };
}

function crearPedido_(d, u) {
  const lineas = (d.lineas || []).filter(function (l) { return num_(l.cantidad) > 0 && (l.articuloId || txt_(l.descripcion)); });
  if (!lineas.length) throw new Error('Añade al menos un artículo con su cantidad.');
  let vehiculoId = txt_(d.vehiculoId);
  if (vehiculoId) comprobarVehiculo_(u, vehiculoId);
  else {
    const mio = leer_('Vehiculos').filter(function (v) { return v.conductor === u.usuario && v.estado !== 'BAJA'; })[0];
    vehiculoId = mio ? mio.id : '';
  }
  const destino = mesParaPedido_();
  const pedidoId = id_();
  const ahora = ahora_();
  lineas.forEach(function (l) {
    let descripcion = txt_(l.descripcion), unidad = txt_(l.unidad) || 'ud';
    if (l.articuloId) { const a = articulo_(l.articuloId); descripcion = a.descripcion; unidad = a.unidad; }
    insertar_('Solicitudes', {
      id: id_(), pedidoId: pedidoId, mes: destino.mes, fecha: ahora, usuario: u.usuario, vehiculoId: vehiculoId,
      articuloId: l.articuloId || '', descripcion: descripcion, unidad: unidad, cantidad: red_(num_(l.cantidad)), entregado: 0,
      estado: 'PENDIENTE', fueraPlazo: destino.fueraPlazo ? 'SI' : 'NO', pedidoOficinaId: '', motivo: txt_(d.motivo),
      fechaEstado: ahora, gestionadoPor: '', notas: ''
    });
  });
  notificar_(usuariosConRol_(GESTION), '🛒 ' + (u.nombre || u.usuario) + ' ha hecho su pedido de ' + destino.mes +
    ' (' + lineas.length + ' artículo' + (lineas.length > 1 ? 's' : '') + ')' + (destino.fueraPlazo ? ' · FUERA DE PLAZO' : '') + '.',
    { asunto: 'Nuevo pedido de material', excepto: u.usuario });
  return { mes: destino.mes, fueraPlazo: destino.fueraPlazo, lineas: lineas.length };
}

function cancelarLinea_(d, u) {
  const l = obligatorio_(buscar_('Solicitudes', 'id', d.id), 'Línea no encontrada.');
  if (l.usuario !== u.usuario && GESTION.indexOf(u.rol) < 0) throw new Error('Solo puedes anular tus propios pedidos.');
  if (l.estado !== 'PENDIENTE' || num_(l.entregado) > 0) throw new Error('Ya no se puede anular: está ' + l.estado.toLowerCase() + '.');
  actualizar_('Solicitudes', l._fila, { estado: 'CANCELADA', fechaEstado: ahora_(), gestionadoPor: u.usuario });
  return true;
}

function entregarLinea_(d, u) {
  const l = obligatorio_(buscar_('Solicitudes', 'id', d.id), 'Línea no encontrada.');
  if (!abierta_(l)) throw new Error('Esta línea ya no está pendiente.');
  if (!l.articuloId) throw new Error('Este material no está dado de alta en el almacén. Recepciónalo primero.');
  const c = txt_(d.cantidad) === '' ? restante_(l) : num_(d.cantidad);
  if (c <= 0) throw new Error('La cantidad debe ser mayor que 0.');
  if (c > restante_(l)) throw new Error('Solo quedan ' + restante_(l) + ' por entregar.');
  if (l.vehiculoId) {
    cambiarStockAlmacen_(l.articuloId, -c);
    cambiarStockVehiculo_(l.vehiculoId, l.articuloId, c);
    movimiento_('CARGA', l.articuloId, c, 'ALMACEN', l.vehiculoId, u, 'Entrega de pedido a ' + l.usuario);
  } else {
    cambiarStockAlmacen_(l.articuloId, -c);
    movimiento_('CONSUMO', l.articuloId, c, 'ALMACEN', 'CONSUMO', u, 'Entrega de pedido a ' + l.usuario);
  }
  const entregado = red_(num_(l.entregado) + c);
  const completa = entregado >= num_(l.cantidad);
  actualizar_('Solicitudes', l._fila, { entregado: entregado, estado: completa ? 'ENTREGADA' : l.estado, fechaEstado: ahora_(), gestionadoPor: u.usuario });
  notificar_([usuario_(l.usuario)], '✅ Te han entregado ' + c + ' ' + l.unidad + ' de ' + l.descripcion + (l.vehiculoId ? ' (ya está en el stock de tu vehículo)' : '') + '.',
    { asunto: 'Material entregado', excepto: u.usuario });
  return true;
}

function rechazarLinea_(d, u) {
  const l = obligatorio_(buscar_('Solicitudes', 'id', d.id), 'Línea no encontrada.');
  if (!abierta_(l)) throw new Error('Esta línea ya no está pendiente.');
  actualizar_('Solicitudes', l._fila, { estado: 'RECHAZADA', fechaEstado: ahora_(), gestionadoPor: u.usuario, notas: txt_(d.notas) });
  notificar_([usuario_(l.usuario)], '❌ No se va a servir ' + l.cantidad + ' ' + l.unidad + ' de ' + l.descripcion + (txt_(d.notas) ? ': ' + txt_(d.notas) : '.'),
    { asunto: 'Pedido rechazado', excepto: u.usuario });
  return true;
}

function cerrarMes_(d) {
  const mes = mes_(d.mes);
  fijarConfig_('cierre_' + mes, d.cerrar ? 'SI' : 'NO');
  return infoPedidos_();
}

// ================== PEDIDO A OFICINAS ==================
/**
 * Calcula lo que hay que pedir a oficinas:
 *   necesidad = lo que falta por entregar a los compañeros (+ el mínimo del almacén si "reponer")
 *   a pedir   = necesidad - stock del almacén - lo que ya está pedido y aún no ha llegado
 * y lo redondea al formato de compra (garrafas, cajas...).
 */
function resumenPedidoOficina_(d) {
  const reponer = d.reponer !== false;
  const res = reservas_();
  const enCamino = {}, enCaminoNuevo = {};
  const pedidos = porId_('PedidosOficina');
  leer_('LineasOficina').forEach(function (lo) {
    const p = pedidos[lo.pedidoOficinaId];
    if (!p || p.estado === 'RECIBIDO' || p.estado === 'CERRADO') return;
    const falta = Math.max(0, red_(num_(lo.cantidad) - num_(lo.recibido)));
    if (lo.articuloId) enCamino[lo.articuloId] = red_((enCamino[lo.articuloId] || 0) + falta);
    else enCaminoNuevo[lo.descripcion.toLowerCase()] = red_((enCaminoNuevo[lo.descripcion.toLowerCase()] || 0) + falta);
  });
  const filas = [];
  leer_('Articulos').forEach(function (a) {
    if (a.activo === 'NO' && !res.pendiente[a.id]) return;
    const piden = res.pendiente[a.id] || 0;
    const stock = num_(a.stock), minimo = reponer ? num_(a.stockMinimo) : 0;
    const camino = enCamino[a.id] || 0;
    const falta = red_(Math.max(0, piden + minimo - stock - camino));
    if (!piden && !falta) return;
    const factor = num_(a.factor) > 0 ? num_(a.factor) : 1;
    const formatos = Math.ceil(falta / factor - 1e-9);
    filas.push({
      articuloId: a.id, descripcion: a.descripcion, marca: a.marca, unidad: a.unidad, formato: a.formato, factor: factor,
      piden: piden, stock: stock, minimo: num_(a.stockMinimo), enCamino: camino, falta: falta,
      aPedir: red_(formatos * factor), aPedirFormatos: a.formato && factor !== 1 ? formatos : null
    });
  });
  // Material nuevo (no existe en el almacén): se agrupa por descripción
  const nuevos = {};
  leer_('Solicitudes').filter(function (l) { return abierta_(l) && !l.articuloId; }).forEach(function (l) {
    const k = l.descripcion.toLowerCase();
    if (!nuevos[k]) nuevos[k] = { articuloId: '', descripcion: l.descripcion, marca: '', unidad: l.unidad || 'ud', formato: '', factor: 1, piden: 0, stock: 0, minimo: 0, enCamino: enCaminoNuevo[k] || 0, nuevo: true };
    nuevos[k].piden = red_(nuevos[k].piden + restante_(l));
  });
  Object.keys(nuevos).forEach(function (k) {
    const n = nuevos[k];
    n.falta = red_(Math.max(0, n.piden - n.enCamino)); n.aPedir = n.falta; n.aPedirFormatos = null;
    filas.push(n);
  });
  filas.sort(function (a, b) { return (b.aPedir > 0) - (a.aPedir > 0) || a.descripcion.localeCompare(b.descripcion); });
  const nombres = nombresUsuarios_();
  const lineasOficina = leer_('LineasOficina');
  const historial = leer_('PedidosOficina').reverse().slice(0, 12).map(function (p) {
    const o = limpio_(p);
    o.nombre = nombres[p.usuario] || p.usuario;
    o.lineas = lineasOficina.filter(function (lo) { return lo.pedidoOficinaId === p.id; }).length;
    return o;
  });
  return { info: infoPedidos_(), reponer: reponer, filas: filas, historial: historial };
}

function crearPedidoOficina_(d, u) {
  const lineas = (d.lineas || []).filter(function (l) { return num_(l.cantidad) > 0 && (l.articuloId || txt_(l.descripcion)); });
  if (!lineas.length) throw new Error('El pedido no tiene ninguna línea con cantidad.');
  const p = { id: id_(), mes: mes_(d.mes), fecha: ahora_(), usuario: u.usuario, estado: 'PEDIDO', notas: txt_(d.notas) };
  insertar_('PedidosOficina', p);
  const articulosPedidos = {}, nuevosPedidos = {};
  lineas.forEach(function (l) {
    let descripcion = txt_(l.descripcion), unidad = txt_(l.unidad) || 'ud';
    if (l.articuloId) { const a = articulo_(l.articuloId); descripcion = a.descripcion; unidad = a.unidad; articulosPedidos[a.id] = true; }
    else nuevosPedidos[descripcion.toLowerCase()] = true;
    insertar_('LineasOficina', { id: id_(), pedidoOficinaId: p.id, articuloId: l.articuloId || '', descripcion: descripcion, unidad: unidad, cantidad: red_(num_(l.cantidad)), recibido: 0 });
  });
  // Las líneas de los compañeros que NO se pueden servir con el stock actual pasan a "PEDIDA"
  const res = reservas_();
  const avisar = {};
  leer_('Solicitudes').filter(function (l) { return l.estado === 'PENDIENTE' && abierta_(l); }).forEach(function (l) {
    const incluida = l.articuloId ? articulosPedidos[l.articuloId] : nuevosPedidos[l.descripcion.toLowerCase()];
    if (!incluida || (res.cubierto[l.id] || 0) >= restante_(l)) return;
    actualizar_('Solicitudes', l._fila, { estado: 'PEDIDA', pedidoOficinaId: p.id, fechaEstado: ahora_(), gestionadoPor: u.usuario });
    (avisar[l.usuario] = avisar[l.usuario] || []).push(l.descripcion);
  });
  Object.keys(avisar).forEach(function (usuario) {
    notificar_([usuario_(usuario)], '📦 Se ha pedido a oficinas: ' + avisar[usuario].join(', ') + '. Te avisaremos cuando llegue.',
      { asunto: 'Tu material se ha pedido a oficinas', excepto: u.usuario });
  });
  return p.id;
}

// ================== RECEPCIÓN DE MERCANCÍA ==================
function registrarRecepcion_(d, u) {
  const cantidad = num_(d.cantidad);
  if (cantidad <= 0) throw new Error('Indica la cantidad recibida.');
  const lo = d.lineaOficinaId ? obligatorio_(buscar_('LineasOficina', 'id', d.lineaOficinaId), 'Línea del pedido no encontrada.') : null;
  let articuloId = txt_(d.articuloId) || (lo ? lo.articuloId : '');
  let descripcion = txt_(d.descripcion) || (lo ? lo.descripcion : '');
  // Material nuevo: se da de alta en el almacén al recibirlo
  if (!articuloId) {
    if (!descripcion) throw new Error('Indica qué material ha llegado.');
    articuloId = id_();
    insertar_('Articulos', {
      id: articuloId, codigo: '', descripcion: descripcion, tipo: TIPOS_ARTICULO.indexOf(d.tipo) >= 0 ? d.tipo : 'MERCANCIA',
      servicio: txt_(d.servicio), marca: txt_(d.marca), categoria: '', unidad: txt_(d.unidad) || (lo ? lo.unidad : '') || 'ud',
      formato: '', factor: '', stock: 0, stockMinimo: 0, ubicacion: '', activo: 'SI'
    });
    const clave = descripcion.toLowerCase();
    if (lo) actualizar_('LineasOficina', lo._fila, { articuloId: articuloId });
    // Las peticiones de compañeros de este material nuevo quedan enlazadas al artículo creado
    leer_('Solicitudes').forEach(function (l) {
      if (!l.articuloId && abierta_(l) && l.descripcion.toLowerCase() === clave) actualizar_('Solicitudes', l._fila, { articuloId: articuloId });
    });
  }
  const a = articulo_(articuloId);
  cambiarStockAlmacen_(a.id, cantidad);
  movimiento_('ENTRADA', a.id, cantidad, 'PROVEEDOR', 'ALMACEN', u, 'Recepción' + (txt_(d.albaran) ? ' albarán ' + txt_(d.albaran) : ''));
  insertar_('Recepciones', {
    id: id_(), fecha: ahora_(), pedidoOficinaId: lo ? lo.pedidoOficinaId : '', lineaOficinaId: lo ? lo.id : '', articuloId: a.id,
    descripcion: a.descripcion, cantidad: red_(cantidad), albaran: txt_(d.albaran), usuario: u.usuario, notas: txt_(d.notas)
  });
  if (lo) {
    const fila = buscar_('LineasOficina', 'id', lo.id);
    actualizar_('LineasOficina', fila._fila, { recibido: red_(num_(fila.recibido) + cantidad) });
    const p = buscar_('PedidosOficina', 'id', lo.pedidoOficinaId);
    const lineas = leer_('LineasOficina').filter(function (x) { return x.pedidoOficinaId === p.id; });
    const completo = lineas.every(function (x) { return num_(x.recibido) >= num_(x.cantidad); });
    actualizar_('PedidosOficina', p._fila, { estado: completo ? 'RECIBIDO' : 'PARCIAL' });
  }
  marcarRecibidas_();
  return a.id;
}

// Las líneas pedidas a oficinas que ya se pueden servir con el stock pasan a "RECIBIDA" y se avisa al compañero
function marcarRecibidas_() {
  const res = reservas_();
  leer_('Solicitudes').filter(function (l) { return l.estado === 'PEDIDA' && abierta_(l) && l.articuloId; }).forEach(function (l) {
    if ((res.cubierto[l.id] || 0) < restante_(l)) return;
    actualizar_('Solicitudes', l._fila, { estado: 'RECIBIDA', fechaEstado: ahora_() });
    notificar_([usuario_(l.usuario)], '📬 Ya ha llegado tu ' + l.descripcion + ' (' + restante_(l) + ' ' + l.unidad + '). Pásate por el almacén a recogerlo y márcalo con "Me llevo".',
      { asunto: 'Ha llegado tu material' });
  });
}

function resumenRecepcion_(d) {
  const mes = mes_(d.mes);
  const nombres = nombresUsuarios_();
  const lineas = leer_('LineasOficina');
  const pedidos = leer_('PedidosOficina').filter(function (p) { return p.mes === mes || p.fecha.indexOf(mes) === 0; }).reverse().map(function (p) {
    const o = limpio_(p);
    o.nombre = nombres[p.usuario] || p.usuario;
    o.lineas = lineas.filter(function (x) { return x.pedidoOficinaId === p.id; }).map(function (x) {
      const l = limpio_(x);
      l.diferencia = red_(num_(x.recibido) - num_(x.cantidad));
      return l;
    });
    return o;
  });
  // Pedidos anteriores que aún no han llegado del todo también se muestran
  leer_('PedidosOficina').forEach(function (p) {
    if (p.mes < mes && p.estado !== 'RECIBIDO' && !pedidos.some(function (x) { return x.id === p.id; })) {
      const o = limpio_(p); o.nombre = nombres[p.usuario] || p.usuario; o.anterior = true;
      o.lineas = lineas.filter(function (x) { return x.pedidoOficinaId === p.id; }).map(function (x) { const l = limpio_(x); l.diferencia = red_(num_(x.recibido) - num_(x.cantidad)); return l; });
      pedidos.push(o);
    }
  });
  const todas = [];
  pedidos.forEach(function (p) { p.lineas.forEach(function (l) { todas.push(l); }); });
  const recepciones = leer_('Recepciones').filter(function (r) { return r.fecha.indexOf(mes) === 0; }).reverse().map(function (r) {
    const o = limpio_(r); o.nombre = nombres[r.usuario] || r.usuario; return o;
  });
  return {
    mes: mes, pedidos: pedidos, recepciones: recepciones,
    totales: {
      lineas: todas.length,
      completas: todas.filter(function (l) { return num_(l.recibido) >= num_(l.cantidad); }).length,
      parciales: todas.filter(function (l) { return num_(l.recibido) > 0 && num_(l.recibido) < num_(l.cantidad); }).length,
      sinLlegar: todas.filter(function (l) { return num_(l.recibido) === 0; }).length
    }
  };
}

// ================== PANTALLA DE INICIO ==================
function inicio_(d, u) {
  const gestion = GESTION.indexOf(u.rol) >= 0;
  const vehiculos = listarVehiculos_({}, u).filter(function (v) { return v.estado !== 'BAJA'; });
  const revisiones = [];
  vehiculos.forEach(function (v) {
    v.revisiones.forEach(function (r) {
      if (r.estado !== 'ok') revisiones.push({ vehiculoId: v.id, matricula: v.matricula, tipo: r.tipo, faltanKm: r.faltanKm, estado: r.estado });
    });
  });
  revisiones.sort(function (a, b) { return a.faltanKm - b.faltanKm; });
  const res = reservas_();
  const articulos = porId_('Articulos'), vehMap = porId_('Vehiculos'), nombres = nombresUsuarios_();
  const solicitudes = leer_('Solicitudes');
  const r = {
    info: infoPedidos_(),
    revisiones: revisiones,
    misVehiculos: vehiculos.filter(function (v) { return v.conductor === u.usuario; }).map(function (v) {
      return { id: v.id, matricula: v.matricula, marca: v.marca, modelo: v.modelo, servicio: v.servicio, fotoId: v.fotoId,
               kmActuales: v.kmActuales, fechaKm: v.fechaKm, faltan: v.faltan, herramientasMal: v.herramientasMal };
    }),
    misLineas: solicitudes.filter(function (l) { return l.usuario === u.usuario && abierta_(l); }).sort(porFecha_).reverse()
      .map(function (l) { return lineaPublica_(l, res, articulos, vehMap, nombres); })
  };
  if (gestion) {
    r.stockBajo = leer_('Articulos').filter(function (a) {
      return a.activo !== 'NO' && num_(a.stockMinimo) > 0 && num_(a.stock) <= num_(a.stockMinimo);
    }).map(function (a) { return { id: a.id, descripcion: a.descripcion, stock: num_(a.stock), stockMinimo: num_(a.stockMinimo), unidad: a.unidad }; });
    const abiertas = solicitudes.filter(abierta_);
    r.lineasPendientes = abiertas.filter(function (l) { return l.estado === 'PENDIENTE'; }).length;
    r.listasParaEntregar = abiertas.filter(function (l) { return (res.cubierto[l.id] || 0) >= restante_(l) && l.articuloId; }).length;
    r.vehiculosConFaltas = vehiculos.filter(function (v) { return v.faltan.length; }).map(function (v) { return { id: v.id, matricula: v.matricula, faltan: v.faltan.length }; });
    r.herramientasMal = [];
    vehiculos.forEach(function (v) {
      v.carga.forEach(function (c) {
        if (c.tipo === 'HERRAMIENTA' && c.cantidad > 0 && ['REVISAR', 'DAÑADA', 'PERDIDA'].indexOf(c.estado) >= 0) {
          r.herramientasMal.push({ vehiculoId: v.id, matricula: v.matricula, descripcion: c.descripcion, marca: c.marca, estado: c.estado, notas: c.notas });
        }
      });
    });
  }
  return r;
}

// ================== USUARIOS (solo admin) ==================
function listarUsuarios_() {
  return leer_('Usuarios').map(function (u) {
    const p = publico_(u); p.activo = u.activo; p.creado = u.creado; return p;
  });
}

function guardarUsuario_(d, admin) {
  const usuario = txt_(d.usuario).toLowerCase();
  if (!/^[a-z0-9._-]{3,30}$/.test(usuario)) throw new Error('El usuario debe tener 3-30 caracteres: letras sin tilde, números, punto, guion.');
  const rol = txt_(d.rol) || 'usuario';
  if (TODOS.indexOf(rol) < 0) throw new Error('Rol no válido.');
  const activo = d.activo === 'NO' ? 'NO' : 'SI';
  const existente = buscar_('Usuarios', 'usuario', usuario);
  if (existente) {
    if (usuario === admin.usuario && (rol !== 'admin' || activo !== 'SI')) throw new Error('No puedes quitarte a ti mismo el rol de administrador ni desactivarte.');
    actualizar_('Usuarios', existente._fila, { nombre: txt_(d.nombre), email: txt_(d.email), rol: rol, activo: activo });
    if (activo === 'NO') cerrarSesionesDe_(usuario);
    return { usuario: usuario };
  }
  const clave = claveTemporal_();
  const sal = Utilities.getUuid();
  insertar_('Usuarios', {
    usuario: usuario, nombre: txt_(d.nombre) || usuario, email: txt_(d.email), rol: rol,
    hash: hash_(clave, sal), sal: sal, activo: activo, debeCambiarClave: 'SI', creado: ahora_()
  });
  if (d.email) {
    enviarCorreo_(txt_(d.email), 'Tu acceso a la web',
      'Hola ' + (txt_(d.nombre) || usuario) + ',\n\nYa tienes acceso.\nUsuario: ' + usuario + '\nContraseña temporal: ' + clave +
      '\n\nAl entrar te pedirá que la cambies.');
  }
  return { usuario: usuario, claveTemporal: clave };
}

function restablecerClaveUsuario_(d) {
  return { usuario: txt_(d.usuario).toLowerCase(), claveTemporal: restaurar_(d.usuario) };
}

// Pone una contraseña temporal (lo usan el admin desde la web y el script de restauración)
function restaurar_(usuarioTexto) {
  const usuario = txt_(usuarioTexto).toLowerCase();
  const u = buscar_('Usuarios', 'usuario', usuario);
  const clave = claveTemporal_();
  if (!u) {
    if (usuario !== 'admin') throw new Error('No existe el usuario "' + usuario + '".');
    // Emergencia: si el usuario admin no existe, se crea
    const sal = Utilities.getUuid();
    insertar_('Usuarios', { usuario: 'admin', nombre: 'Administrador', email: Session.getEffectiveUser().getEmail(), rol: 'admin', hash: hash_(clave, sal), sal: sal, activo: 'SI', debeCambiarClave: 'SI', creado: ahora_() });
    return clave;
  }
  fijarClave_(u, clave, true);
  actualizar_('Usuarios', u._fila, { activo: 'SI' });
  cerrarSesionesDe_(usuario);
  CacheService.getScriptCache().remove('fallos_' + usuario);
  if (u.email) {
    enviarCorreo_(u.email, 'Contraseña restablecida',
      'Hola ' + u.nombre + ',\n\nTu nueva contraseña temporal es: ' + clave + '\n\nAl entrar te pedirá que la cambies.');
  }
  return clave;
}

// ============================================================
//  FUNCIONES PARA EJECUTAR A MANO (menú de la hoja o editor)
// ============================================================
function onOpen() {
  SpreadsheetApp.getUi().createMenu('🔧 Gestión web')
    .addItem('1. Instalar / reparar pestañas', 'instalar')
    .addItem('2. Activar aviso diario (7:00)', 'activarAvisoDiario')
    .addSeparator()
    .addItem('🔑 Restaurar contraseña de un usuario', 'restaurarClave')
    .addItem('🔔 Revisar avisos ahora', 'revisionDiaria')
    .addToUi();
}

function mostrar_(mensaje) {
  Logger.log(mensaje);
  try { SpreadsheetApp.getUi().alert(mensaje); } catch (e) { /* desde el editor: mira el "Registro de ejecución" */ }
}

/** Crea (o repara) todas las pestañas, la carpeta de fotos y, si no hay usuarios, el usuario "admin". */
function instalar() {
  MEMORIA = {};
  const ss = libro_();
  ss.setSpreadsheetTimeZone(ZONA_HORARIA);
  Object.keys(TABLAS).forEach(function (nombre) {
    let h = ss.getSheetByName(nombre);
    if (!h) h = ss.insertSheet(nombre);
    const cab = TABLAS[nombre];
    if (h.getMaxColumns() < cab.length) h.insertColumnsAfter(h.getMaxColumns(), cab.length - h.getMaxColumns());
    h.getRange(1, 1, h.getMaxRows(), cab.length).setNumberFormat('@'); // todo como texto (evita que "0012" pase a 12)
    h.getRange(1, 1, 1, cab.length).setValues([cab]).setFontWeight('bold').setBackground('#1f3b57').setFontColor('#ffffff');
    h.setFrozenRows(1);
    if (PESTANAS_OCULTAS.indexOf(nombre) >= 0) h.hideSheet();
  });
  ['Hoja 1', 'Hoja1', 'Sheet1'].forEach(function (n) {
    const h = ss.getSheetByName(n);
    if (h && h.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(h);
  });
  carpetaFotos_();
  let mensaje = '✅ Pestañas creadas/revisadas correctamente.\n📁 Carpeta de fotos en tu Drive: "' + CARPETA_FOTOS + '"';
  if (leer_('Usuarios').length === 0) {
    const clave = restaurar_('admin');
    mensaje += '\n\nSe ha creado el usuario administrador:\n  Usuario: admin\n  Contraseña temporal: ' + clave +
      '\n\n¡Apúntala! Al entrar en la web te pedirá cambiarla.';
  }
  mostrar_(mensaje);
}

/**
 * SCRIPT DE RESTAURACIÓN DE CONTRASEÑA
 *  - Desde la hoja: menú 🔧 Gestión web > Restaurar contraseña (te pregunta el usuario).
 *  - Desde el editor: cambia USUARIO_A_RESTAURAR (arriba), elige restaurarClave y pulsa ▶ Ejecutar.
 *    La contraseña temporal sale en el "Registro de ejecución".
 *  Si el usuario "admin" no existe, lo vuelve a crear.
 */
function restaurarClave() {
  MEMORIA = {};
  let usuario = USUARIO_A_RESTAURAR;
  try {
    const ui = SpreadsheetApp.getUi();
    const r = ui.prompt('Restaurar contraseña', '¿De qué usuario? (por ejemplo: admin)', ui.ButtonSet.OK_CANCEL);
    if (r.getSelectedButton() !== ui.Button.OK) return;
    usuario = r.getResponseText();
  } catch (e) { /* ejecutado desde el editor: usamos USUARIO_A_RESTAURAR */ }
  const clave = restaurar_(usuario);
  mostrar_('🔑 Contraseña restaurada.\n\nUsuario: ' + txt_(usuario).toLowerCase() + '\nContraseña temporal: ' + clave +
    '\n\nAl entrar le pedirá cambiarla. (Si tiene correo, también se le ha enviado.)');
}

/** Programa revisionDiaria() todos los días entre las 7 y las 8 de la mañana. */
function activarAvisoDiario() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'revisionDiaria') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('revisionDiaria').timeBased().everyDays(1).atHour(7).inTimezone(ZONA_HORARIA).create();
  mostrar_('✅ Aviso diario activado: cada mañana se revisarán revisiones, km, renting, stock, dotación de vehículos y plazos de pedidos.');
}

/** Revisa todo y crea avisos (web + correo). No repite el mismo aviso en 7 días. */
function revisionDiaria() {
  MEMORIA = {};
  const usuarios = leer_('Usuarios').filter(function (u) { return u.activo === 'SI'; });
  const gestores = usuariosConRol_(GESTION);
  const limite = fecha_(new Date(Date.now() - DIAS_RECORDAR_KM * 86400000));
  listarVehiculos_({}, null).forEach(function (v) {
    if (v.estado === 'BAJA') return;
    avisosVehiculo_(v);
    const conductor = usuarios.filter(function (u) { return u.usuario === v.conductor; })[0];
    if (!conductor) return;
    if (!v.fechaKm || v.fechaKm < limite) {
      notificar_([conductor], '🚐 Recuerda apuntar los km de ' + v.matricula + ' (última vez: ' + (v.fechaKm || 'nunca') + ').',
        { clave: 'km_' + v.id, asunto: 'Apunta los km de ' + v.matricula });
    }
    if (v.faltan.length) {
      notificar_([conductor], '🧴 A tu vehículo ' + v.matricula + ' le falta material de la dotación: ' +
        v.faltan.map(function (f) { return f.falta + ' ' + f.unidad + ' ' + f.descripcion; }).join(', ') + '.',
        { clave: 'dot_' + v.id, asunto: 'Falta material en ' + v.matricula });
    }
  });
  leer_('Articulos').forEach(function (a) {
    if (a.activo !== 'NO' && num_(a.stockMinimo) > 0 && num_(a.stock) <= num_(a.stockMinimo)) {
      notificar_(gestores, '📉 Stock bajo en almacén: "' + a.descripcion + '" quedan ' + a.stock + ' ' + (a.unidad || '') + ' (mínimo ' + a.stockMinimo + ').',
        { clave: 'stock_' + a.id, asunto: 'Stock bajo: ' + a.descripcion });
    }
  });
  // Plazos del pedido de fin de mes
  const dia = diaHoy_(), mes = mesHoy_();
  if (dia === DIA_CIERRE_PEDIDO - 3 && !cerradoManual_(mes)) {
    notificar_(usuarios, '🗓️ Quedan 3 días para hacer el pedido de material de este mes (se cierra el día ' + DIA_CIERRE_PEDIDO + ').',
      { clave: 'recordatorio_pedido_' + mes, asunto: 'Pedido de material: quedan 3 días' });
  }
  if (dia === DIA_CIERRE_PEDIDO + 1) {
    const n = leer_('Solicitudes').filter(function (l) { return l.mes === mes && l.estado === 'PENDIENTE'; }).length;
    notificar_(gestores, '📋 Se ha cerrado el pedido de ' + mes + ' (' + n + ' líneas pendientes). Se admiten pedidos fuera de plazo hasta el día ' +
      DIA_LIMITE_PEDIDO + '. Revisa "Pedido a oficinas".', { clave: 'cierre_pedido_' + mes, asunto: 'Pedido del mes cerrado' });
  }
  limpiarSesiones_();
  // Borra avisos de más de 90 días para que la hoja no crezca sin parar
  const viejo = fecha_(new Date(Date.now() - 90 * 86400000));
  borrarFilas_('Avisos', leer_('Avisos').filter(function (a) { return a.fecha < viejo; }).map(function (a) { return a._fila; }));
  Logger.log('Revisión diaria terminada.');
}
