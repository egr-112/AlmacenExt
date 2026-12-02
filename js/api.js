// ============================================================
//  CONEXIÓN CON GOOGLE APPS SCRIPT
//  Todas las peticiones pasan por la función api(accion, datos).
//  Ejemplo: const vehiculos = await api('listarVehiculos');
// ============================================================

// La sesión se guarda en el navegador para no tener que entrar cada vez
const Sesion = {
  get token() { return localStorage.getItem('token'); },
  usuario() { return JSON.parse(localStorage.getItem('usuario') || 'null'); },
  guardar(token, usuario) {
    if (token) localStorage.setItem('token', token);
    localStorage.setItem('usuario', JSON.stringify(usuario));
  },
  borrar() {
    ['token', 'usuario', 'nombres'].forEach(k => localStorage.removeItem(k));
    try { sessionStorage.clear(); } catch (e) { /* nada */ }
    cacheDatos.clear();
  }
};

// ---------- Caché de datos ----------
// Las consultas (no los cambios) se guardan 60 segundos: si se vuelven a pedir, la respuesta es instantánea.
// En cuanto se guarda cualquier cambio, la caché se vacía para no enseñar datos viejos.
const LECTURAS = ['yo', 'inicio', 'listarAvisos', 'listarNombresUsuarios', 'listarVehiculos', 'historialVehiculo',
  'listarArticulos', 'listarMovimientos', 'listarDotacion', 'listarPedidos', 'resumenPedidoOficina',
  'resumenRecepcion', 'listarUsuarios', 'listarLineas', 'adminListar', 'adminAjustes'];
const VIGENCIA_CACHE = 60 * 1000;
const cacheDatos = new Map();
const claveCache = (accion, datos) => accion + ':' + JSON.stringify(datos || {});
const copia = x => (x === undefined ? x : JSON.parse(JSON.stringify(x)));

async function api(accion, datos = {}, opciones = {}) {
  if (!CONFIG.API_URL || CONFIG.API_URL.startsWith('PEGA')) {
    throw new Error('Falta poner la dirección de Apps Script en js/config.js (API_URL).');
  }
  const esLectura = LECTURAS.includes(accion);
  if (esLectura && !opciones.fresco) {
    const c = cacheDatos.get(claveCache(accion, datos));
    if (c && Date.now() - c.t < VIGENCIA_CACHE) return copia(c.datos);
  }
  if (!opciones.silencioso) cargando(true);
  try {
    // "text/plain" evita un paso extra del navegador (CORS) que Apps Script no admite
    const respuesta = await fetch(CONFIG.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(accion === '__lote__' ? { lote: datos, token: Sesion.token } : { accion, datos, token: Sesion.token })
    });
    const json = await respuesta.json();
    if (!json.ok) {
      if (json.error === 'SESION_CADUCADA') {
        Sesion.borrar();
        mostrarLogin();
        throw new Error('Tu sesión ha caducado. Vuelve a entrar.');
      }
      throw new Error(json.error);
    }
    const ahora = Date.now();
    if (accion === '__lote__') {
      datos.forEach((p, i) => {
        if (LECTURAS.includes(p.accion) && json.datos[i] && json.datos[i].ok) cacheDatos.set(claveCache(p.accion, p.datos), { t: ahora, datos: json.datos[i].datos });
      });
      if (datos.some(p => !LECTURAS.includes(p.accion))) cacheDatos.clear();
    } else if (esLectura) {
      cacheDatos.set(claveCache(accion, datos), { t: ahora, datos: json.datos });
    } else if (accion !== 'fotoVehiculo' && accion !== 'marcarAvisosLeidos') {
      cacheDatos.clear(); // se ha cambiado algo: todo lo guardado puede estar viejo
      try { sessionStorage.clear(); } catch (e) { /* nada */ }
    }
    return copia(json.datos);
  } catch (err) {
    if (err instanceof TypeError) throw new Error('No se puede conectar con el servidor. Revisa tu conexión o la API_URL.');
    throw err;
  } finally {
    if (!opciones.silencioso) cargando(false);
  }
}

// Varias peticiones en UNA sola llamada (mucho más rápido que hacerlas una a una).
// Devuelve una lista con { ok, datos } o { ok:false, error } para cada una.
async function apiLote(lista, opciones = {}) {
  return api('__lote__', lista, opciones);
}
