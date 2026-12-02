// ============================================================
//  APLICACIÓN WEB · ALMACÉN ATHISA v2
//  Organización del archivo:
//   1. Utilidades (formatos, avisos, ventanas, formularios)
//   2. Inicio de sesión y contraseñas
//   3. Marco de la página, navegación y precarga
//   4. Pantallas: Inicio, Vehículos, Almacén, Pedidos, Oficinas, Recepción, Usuarios
// ============================================================

// ---------- 1. UTILIDADES ----------
const $ = (selector, el = document) => el.querySelector(selector);
const num = v => Number(String(v ?? '').replace(',', '.')) || 0;
const red = n => Math.round(n * 1000) / 1000;
const fmt = v => num(v).toLocaleString('es-ES', { maximumFractionDigits: 3 });
const ROLES = { admin: 'Administrador', almacen: 'Almacén', usuario: 'Conductor' };
const UNIDADES = ['ud', 'caja', 'pack', 'L', 'kg'];
const estado = { vehiculos: null, articulos: null, nombres: {}, lineas: [] }; // últimos datos cargados

// ---------- Líneas de servicio (DDD, Legionella, Calidad alimentaria...) ----------
// Se crean en ⚙️ Admin → Líneas de servicio. Un vehículo o artículo puede tener varias: "DDD,LEGIONELLA".
const partirLineas = v => (!v ? [] : v === 'AMBOS' ? ['DDD', 'LEGIONELLA'] : String(v).split(',').map(x => x.trim()).filter(Boolean));
const nombreLinea = id => (estado.lineas.find(l => l.id === id) || {}).nombre || id;
const nombresLineas = v => partirLineas(v).map(nombreLinea).join(' + ');
const lineasActivas = () => estado.lineas.filter(l => l.activo !== 'NO');
// Opciones para las casillas: las activas + las que ya tenga marcadas el registro (aunque estén desactivadas)
const opcionesLineas = valor => estado.lineas.filter(l => l.activo !== 'NO' || partirLineas(valor).includes(l.id)).map(l => ({ v: l.id, t: l.nombre }));
async function cargarLineas(fresco) {
  try {
    estado.lineas = await api('listarLineas', {}, { silencioso: true, fresco });
    localStorage.setItem('lineas', JSON.stringify(estado.lineas));
  } catch (e) { /* nos quedamos con las guardadas */ }
  return estado.lineas;
}

// Evita que un texto escrito por alguien "rompa" la página (seguridad básica)
function esc(t) {
  return String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
const cant = (n, unidad) => `${fmt(n)} ${esc(unidad || '')}`;
function mesActual() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}
function nombreMes(m) {
  const [a, mm] = String(m).split('-');
  return new Date(a, mm - 1, 1).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
}
const esGestion = () => ['admin', 'almacen'].includes(Sesion.usuario()?.rol);
const esAdmin = () => Sesion.usuario()?.rol === 'admin';
const nombreDe = usuario => estado.nombres[usuario] || usuario || '';
const nombreArticulo = a => a.descripcion + (a.marca ? ` (${a.marca})` : '');

let temporizadorToast;
function toast(mensaje, tipo = 'ok') {
  const t = $('#toast');
  t.textContent = mensaje;
  t.className = 'toast ' + tipo;
  clearTimeout(temporizadorToast);
  temporizadorToast = setTimeout(() => t.classList.add('oculto'), tipo === 'error' ? 6000 : 3000);
}

let cargasActivas = 0;
function cargando(activo) {
  cargasActivas = Math.max(0, cargasActivas + (activo ? 1 : -1));
  document.body.classList.toggle('cargando', cargasActivas > 0);
}

function etiqueta(texto, clase) { return `<span class="etiqueta ${clase || String(texto).toLowerCase()}">${esc(texto)}</span>`; }
const ETIQUETA_REVISION = { ok: ['Al día', 'ok'], proxima: ['Próxima', 'aviso'], vencida: ['Vencida', 'mal'] };
function etiquetaRevision(e) { const [t, c] = ETIQUETA_REVISION[e] || ['—', '']; return etiqueta(t, c); }
const ESTADO_LINEA = {
  PENDIENTE: ['Pendiente', 'aviso'], PEDIDA: ['Pedida a oficinas', 'pedida'], RECIBIDA: ['Lista para recoger', 'ok'],
  ENTREGADA: ['Entregada', 'ok'], RECHAZADA: ['Rechazada', 'mal'], CANCELADA: ['Anulada', 'gris']
};
function etiquetaLinea(e) { const [t, c] = ESTADO_LINEA[e] || [e, '']; return etiqueta(t, c); }
const DISPONIBILIDAD = { hay: ['✅ Hay stock', 'ok'], parcial: ['⚠️ Hay parte', 'aviso'], no: ['❌ Sin stock', 'mal'], nuevo: ['➕ Nuevo', 'nuevo'] };
function etiquetaDisponible(d) { if (!d) return ''; const [t, c] = DISPONIBILIDAD[d]; return etiqueta(t, c); }
const tipoIcono = t => (t === 'HERRAMIENTA' ? '🧰' : '🧴');
const TIPOS_MOVIMIENTO = { ENTRADA: ['Entrada', 'ok'], CARGA: ['Carga vehículo', 'pedida'], CONSUMO: ['Gastado', 'aviso'], DEVOLUCION: ['Devolución', 'nuevo'],
  AJUSTE: ['Ajuste', 'gris'], BAJA: ['Baja', 'mal'], ANULACION: ['Anulación', 'gris'] };

// Dibuja una tabla. columnas: [['Título', fila => 'contenido html'], ...]
function tabla(filas, columnas, vacio = 'No hay datos.') {
  if (!filas.length) return `<p class="vacio">${esc(vacio)}</p>`;
  return `<div class="tabla-scroll"><table>
    <thead><tr>${columnas.map(c => `<th>${esc(c[0])}</th>`).join('')}</tr></thead>
    <tbody>${filas.map(f => `<tr>${columnas.map(c => `<td data-titulo="${esc(c[0])}"><div class="celda">${c[1](f)}</div></td>`).join('')}</tr>`).join('')}</tbody>
  </table></div>`;
}

// ---------- Ventana emergente (modal) y formularios ----------
function abrirModal(titulo, html) {
  $('#modal-titulo').textContent = titulo;
  $('#modal-cuerpo').innerHTML = html;
  $('#modal').classList.remove('oculto');
}
function cerrarModal() {
  $('#modal').classList.add('oculto');
  $('#modal-cuerpo').innerHTML = '';
}

/* Un campo de formulario se describe así:
   { nombre:'km', etiqueta:'Km actuales', tipo:'number', valor:123, requerido:true, ayuda:'texto', opciones:[{v,t}] } */
function campoHTML(c) {
  const v = c.valor ?? '';
  const req = c.requerido ? 'required' : '';
  if (c.tipo === 'checkbox') {
    return `<label class="check" data-campo="${c.nombre}"><input type="checkbox" name="${c.nombre}" ${v ? 'checked' : ''}> ${esc(c.etiqueta)}</label>`;
  }
  if (c.tipo === 'checks') { // varias casillas (por ejemplo, líneas de servicio)
    const marcados = partirLineas(v);
    return `<fieldset class="checks" data-campo="${c.nombre}"><legend>${esc(c.etiqueta)}</legend>
      ${(c.opciones || []).length ? c.opciones.map(o => `<label class="check"><input type="checkbox" data-grupo="${c.nombre}" value="${esc(o.v)}" ${marcados.includes(o.v) ? 'checked' : ''}> ${esc(o.t)}</label>`).join('')
        : '<small class="gris">No hay líneas creadas. Créalas en ⚙️ Admin → Líneas de servicio.</small>'}
      ${c.ayuda ? `<small>${esc(c.ayuda)}</small>` : ''}</fieldset>`;
  }
  let control;
  if (c.tipo === 'select') {
    control = `<select name="${c.nombre}" ${req}>${(c.opciones || []).map(o =>
      `<option value="${esc(o.v)}" ${String(o.v) === String(v) ? 'selected' : ''}>${esc(o.t)}</option>`).join('')}</select>`;
  } else if (c.tipo === 'textarea') {
    control = `<textarea name="${c.nombre}" rows="3" ${req}>${esc(v)}</textarea>`;
  } else {
    control = `<input type="${c.tipo || 'text'}" name="${c.nombre}" value="${esc(v)}" ${req} ${c.extra || ''}>`;
  }
  return `<label data-campo="${c.nombre}">${esc(c.etiqueta)}${c.requerido ? ' *' : ''}${control}${c.ayuda ? `<small>${esc(c.ayuda)}</small>` : ''}</label>`;
}

function leerCampos(f, campos) {
  const datos = {};
  campos.forEach(c => {
    if (c.tipo === 'checks') {
      datos[c.nombre] = [...f.querySelectorAll(`input[data-grupo="${c.nombre}"]:checked`)].map(i => i.value).join(',');
      return;
    }
    const el = f.elements[c.nombre];
    if (el) datos[c.nombre] = c.tipo === 'checkbox' ? el.checked : el.value.trim();
  });
  return datos;
}

// Abre un formulario en la ventana. alGuardar(datos) se ejecuta al pulsar el botón.
function formulario(titulo, campos, alGuardar, textoBoton = 'Guardar') {
  abrirModal(titulo, `<form id="form-modal" novalidate>
    ${campos.map(campoHTML).join('')}
    <div class="acciones">
      <button type="button" class="btn sec" onclick="cerrarModal()">Cancelar</button>
      <button type="submit" class="btn">${esc(textoBoton)}</button>
    </div></form>`);
  const f = $('#form-modal');
  f.onsubmit = async e => {
    e.preventDefault();
    for (const c of campos) { // obligatorios, solo de los campos visibles
      const el = f.elements[c.nombre];
      if (c.requerido && el && el.closest('label') && !el.closest('label').classList.contains('oculto') && !el.value.trim()) {
        el.focus(); return toast(`Rellena "${c.etiqueta}"`, 'error');
      }
    }
    const boton = f.querySelector('button[type=submit]');
    boton.disabled = true;
    try {
      await alGuardar(leerCampos(f, campos));
      cerrarModal();
    } catch (err) {
      toast(err.message, 'error');
      boton.disabled = false;
    }
  };
  const primero = f.querySelector('input:not([type=hidden]), select, textarea');
  if (primero && window.innerWidth > 700) primero.focus();
  return f;
}

function mostrarCampo(form, nombre, visible) {
  const l = form.querySelector(`[data-campo="${nombre}"]`);
  if (l) l.classList.toggle('oculto', !visible);
}

// Opciones de unidad de un artículo: su unidad y, si tiene, su formato de compra (garrafa de 5 L...)
function opcionesUnidad(a) {
  let h = `<option value="1">${esc(a.unidad || 'ud')}</option>`;
  if (a.formato && num(a.factor) > 0 && num(a.factor) !== 1) h += `<option value="${num(a.factor)}">${esc(a.formato)} (${fmt(a.factor)} ${esc(a.unidad)})</option>`;
  return h;
}

/**
 * Formulario de VARIAS líneas (artículo + cantidad), para "Me llevo", "He gastado", pedidos, dotación...
 *  op.titulo, op.articulos, op.boton, op.ayuda
 *  op.info(articulo, cantidad) -> html de ayuda bajo cada línea
 *  op.permitirNuevo -> opción "Material nuevo" con descripción libre
 *  op.inicial: [{articuloId, cantidad}]   op.rellenar: { texto, lineas }
 *  op.extra: campos adicionales (vehículo, motivo...)   op.alGuardar(lineas, extra)
 */
function formularioLineas(op) {
  const arts = op.articulos.slice().sort((a, b) => a.descripcion.localeCompare(b.descripcion));
  const grupo = (tipo, titulo) => {
    const lista = arts.filter(a => (a.tipo || 'MERCANCIA') === tipo);
    return lista.length ? `<optgroup label="${titulo}">${lista.map(a => `<option value="${a.id}">${esc(nombreArticulo(a))}</option>`).join('')}</optgroup>` : '';
  };
  const opcionesArt = `<option value="">— Elige el artículo —</option>` +
    (op.permitirNuevo ? '<option value="__nuevo">➕ Material nuevo (no está en el almacén)</option>' : '') +
    grupo('MERCANCIA', 'Mercancía') + grupo('HERRAMIENTA', 'Herramientas');
  abrirModal(op.titulo, `<form id="form-lineas" novalidate>
    ${op.ayuda ? `<p class="gris">${op.ayuda}</p>` : ''}
    ${(op.extra || []).map(campoHTML).join('')}
    ${op.rellenar && op.rellenar.lineas.length ? `<button type="button" class="btn sec ancho" id="rellenar">${esc(op.rellenar.texto)}</button>` : ''}
    <div id="lineas"></div>
    <button type="button" class="btn sec peq" id="mas-linea">+ Añadir otro artículo</button>
    <div class="acciones">
      <button type="button" class="btn sec" onclick="cerrarModal()">Cancelar</button>
      <button type="submit" class="btn">${esc(op.boton || 'Guardar')}</button>
    </div></form>`);
  const f = $('#form-lineas'), cont = $('#lineas', f);

  const añadir = (ini = {}) => {
    const div = document.createElement('div');
    div.className = 'linea';
    div.innerHTML = `<select class="l-art">${opcionesArt}</select>
      <input class="l-desc oculto" placeholder="Describe el material: nombre, marca, medida…">
      <div class="l-fila">
        <input class="l-num" type="number" min="0" step="any" inputmode="decimal" placeholder="Cantidad">
        <select class="l-uni"></select>
        <button type="button" class="quitar" title="Quitar línea">✕</button>
      </div>
      <small class="l-info"></small>`;
    cont.appendChild(div);
    const sel = $('.l-art', div), uni = $('.l-uni', div), numEl = $('.l-num', div), info = $('.l-info', div), desc = $('.l-desc', div);
    sel.value = ini.articuloId && arts.some(a => a.id === ini.articuloId) ? ini.articuloId : '';
    if (ini.cantidad !== undefined && ini.cantidad !== '') numEl.value = ini.cantidad;
    const pintarInfo = () => {
      const a = arts.find(x => x.id === sel.value);
      info.innerHTML = a && op.info ? op.info(a, red(num(numEl.value) * (num(uni.value) || 1))) : '';
    };
    const cambiarArticulo = () => {
      const a = arts.find(x => x.id === sel.value);
      desc.classList.toggle('oculto', sel.value !== '__nuevo');
      uni.innerHTML = a ? opcionesUnidad(a) : sel.value === '__nuevo' ? UNIDADES.map(u => `<option value="1" data-u="${u}">${u}</option>`).join('') : '';
      pintarInfo();
    };
    sel.onchange = cambiarArticulo;
    numEl.oninput = pintarInfo;
    uni.onchange = pintarInfo;
    $('.quitar', div).onclick = () => { div.remove(); if (!cont.children.length) añadir(); };
    cambiarArticulo();
  };
  (op.inicial && op.inicial.length ? op.inicial : [{}]).forEach(añadir);
  $('#mas-linea', f).onclick = () => añadir();
  if ($('#rellenar', f)) $('#rellenar', f).onclick = () => { cont.innerHTML = ''; op.rellenar.lineas.forEach(añadir); };

  f.onsubmit = async e => {
    e.preventDefault();
    const lineas = [];
    for (const div of cont.children) {
      const id = $('.l-art', div).value, texto = $('.l-num', div).value, n = num(texto);
      if (!id && !texto) continue; // línea vacía
      if (!id) return toast('Elige el artículo en todas las líneas.', 'error');
      if (op.permitirCero ? texto === '' : !(n > 0)) return toast('Pon la cantidad en todas las líneas.', 'error');
      if (id === '__nuevo') {
        const d = $('.l-desc', div).value.trim();
        if (!d) return toast('Describe el material nuevo.', 'error');
        lineas.push({ descripcion: d, cantidad: n, unidad: $('.l-uni', div).selectedOptions[0]?.dataset.u || 'ud' });
      } else {
        lineas.push({ articuloId: id, cantidad: red(n * (num($('.l-uni', div).value) || 1)) });
      }
    }
    if (!lineas.length) return toast('Añade al menos un artículo con su cantidad.', 'error');
    const boton = f.querySelector('button[type=submit]');
    boton.disabled = true;
    try {
      await op.alGuardar(lineas, leerCampos(f, op.extra || []));
      cerrarModal();
    } catch (err) {
      toast(err.message, 'error');
      boton.disabled = false;
    }
  };
  return f;
}

// ---------- Fotos de vehículos ----------
// La foto se pide al script (está en una carpeta privada de Drive) y se guarda
// en el navegador para no volver a descargarla cada vez.
const fotosEnMemoria = {}, fotosPendientes = {};

function fotoHTML(x, clase = '') {
  return `<div class="foto-coche ${clase}"><span>🚐</span>${x.fotoId
    ? `<img data-foto="${esc(x.fotoId)}" data-vehiculo="${esc(x.id)}" alt="Foto de ${esc(x.matricula)}">` : ''}</div>`;
}

function cargarFotos(raiz) {
  raiz.querySelectorAll('img[data-foto]').forEach(async img => {
    const fotoId = img.dataset.foto, vehiculoId = img.dataset.vehiculo;
    let url = fotosEnMemoria[fotoId];
    if (!url) {
      try {
        const guardada = JSON.parse(localStorage.getItem('foto:' + vehiculoId) || 'null');
        if (guardada && guardada.id === fotoId) url = guardada.url;
      } catch (e) { /* nada */ }
    }
    if (!url) {
      try {
        fotosPendientes[fotoId] = fotosPendientes[fotoId] || api('fotoVehiculo', { vehiculoId }, { silencioso: true });
        url = await fotosPendientes[fotoId];
      } catch (e) { delete fotosPendientes[fotoId]; return; }
      if (!url) return;
      try { localStorage.setItem('foto:' + vehiculoId, JSON.stringify({ id: fotoId, url })); } catch (e) { /* sin espacio: da igual */ }
    }
    fotosEnMemoria[fotoId] = url;
    img.src = url;
    img.classList.add('cargada');
  });
}

// Reduce la foto antes de enviarla (más rápido y ocupa menos)
function reducirImagen(archivo, ladoMaximo = 1200, calidad = 0.8) {
  return new Promise((resolver, fallar) => {
    const img = new Image();
    const url = URL.createObjectURL(archivo);
    img.onload = () => {
      const k = Math.min(1, ladoMaximo / Math.max(img.width, img.height));
      const lienzo = document.createElement('canvas');
      lienzo.width = Math.round(img.width * k);
      lienzo.height = Math.round(img.height * k);
      lienzo.getContext('2d').drawImage(img, 0, 0, lienzo.width, lienzo.height);
      URL.revokeObjectURL(url);
      resolver(lienzo.toDataURL('image/jpeg', calidad));
    };
    img.onerror = () => fallar(new Error('No se pudo leer la imagen. Prueba con una foto JPG o PNG.'));
    img.src = url;
  });
}

function elegirFoto(vehiculoId) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*'; // en el móvil deja elegir entre cámara y galería
  input.onchange = async () => {
    const archivo = input.files[0];
    if (!archivo) return;
    try {
      toast('Subiendo foto…');
      const imagen = await reducirImagen(archivo);
      await api('subirFotoVehiculo', { vehiculoId, imagen });
      toast('Foto guardada ✔');
      refrescar();
    } catch (e) { toast(e.message, 'error'); }
  };
  input.click();
}

// ---------- 2. INICIO DE SESIÓN Y CONTRASEÑAS ----------
function mostrarLogin() {
  cerrarModal();
  $('#app').innerHTML = `
    <div class="pantalla-login">
      <form id="f-login" class="tarjeta login">
        <div class="logo">📦</div>
        <h1>${esc(CONFIG.NOMBRE)}</h1>
        <label>Usuario<input name="usuario" autocomplete="username" autocapitalize="none" required></label>
        <label>Contraseña<input name="clave" type="password" autocomplete="current-password" required></label>
        <button class="btn ancho">Entrar</button>
        <a href="#" class="enlace" onclick="olvideClave(); return false;">He olvidado mi contraseña</a>
      </form>
    </div>`;
  $('#f-login').onsubmit = async e => {
    e.preventDefault();
    const f = e.target;
    try {
      const r = await api('login', { usuario: f.elements.usuario.value, clave: f.elements.clave.value });
      Sesion.guardar(r.token, r.usuario);
      arrancar();
    } catch (err) { toast(err.message, 'error'); }
  };
}

function olvideClave() {
  formulario('He olvidado mi contraseña', [
    { nombre: 'usuario', etiqueta: 'Tu usuario', requerido: true, ayuda: 'Te enviaremos un código a tu correo.' }
  ], async d => {
    toast(await api('olvideClave', d));
    setTimeout(() => introducirCodigo(d.usuario), 50);
  }, 'Enviar código');
}

function introducirCodigo(usuario) {
  formulario('Nueva contraseña', [
    { nombre: 'codigo', etiqueta: 'Código recibido por correo', requerido: true, extra: 'inputmode="numeric" autocomplete="one-time-code"' },
    { nombre: 'nueva', etiqueta: 'Nueva contraseña', tipo: 'password', requerido: true, ayuda: 'Mínimo 8 caracteres.' },
    { nombre: 'repetir', etiqueta: 'Repite la contraseña', tipo: 'password', requerido: true }
  ], async d => {
    if (d.nueva !== d.repetir) throw new Error('Las contraseñas no coinciden.');
    toast(await api('restablecerConCodigo', { usuario, codigo: d.codigo, nueva: d.nueva }));
  }, 'Cambiar contraseña');
}

function pantallaCambioObligatorio() {
  $('#app').innerHTML = `
    <div class="pantalla-login">
      <form id="f-cambio" class="tarjeta login">
        <div class="logo">🔑</div>
        <h1>Crea tu contraseña</h1>
        <p>Es tu primer acceso o te han restablecido la contraseña. Elige una nueva para continuar.</p>
        <label>Contraseña temporal<input name="actual" type="password" autocomplete="current-password" required></label>
        <label>Nueva contraseña<input name="nueva" type="password" autocomplete="new-password" required><small>Mínimo 8 caracteres.</small></label>
        <label>Repite la nueva<input name="repetir" type="password" autocomplete="new-password" required></label>
        <button class="btn ancho">Guardar y entrar</button>
        <a href="#" class="enlace" onclick="salir(); return false;">Salir</a>
      </form>
    </div>`;
  $('#f-cambio').onsubmit = async e => {
    e.preventDefault();
    const f = e.target.elements;
    if (f.nueva.value !== f.repetir.value) return toast('Las contraseñas no coinciden.', 'error');
    try {
      const u = await api('cambiarClave', { actual: f.actual.value, nueva: f.nueva.value });
      Sesion.guardar(null, u);
      toast('Contraseña cambiada ✔');
      arrancar();
    } catch (err) { toast(err.message, 'error'); }
  };
}

function cambiarMiClave() {
  formulario('Cambiar mi contraseña', [
    { nombre: 'actual', etiqueta: 'Contraseña actual', tipo: 'password', requerido: true },
    { nombre: 'nueva', etiqueta: 'Nueva contraseña', tipo: 'password', requerido: true, ayuda: 'Mínimo 8 caracteres.' },
    { nombre: 'repetir', etiqueta: 'Repite la nueva', tipo: 'password', requerido: true }
  ], async d => {
    if (d.nueva !== d.repetir) throw new Error('Las contraseñas no coinciden.');
    Sesion.guardar(null, await api('cambiarClave', d));
    toast('Contraseña cambiada ✔');
  });
}

async function salir() {
  try { await api('salir'); } catch (e) { /* da igual */ }
  Sesion.borrar();
  location.hash = '';
  mostrarLogin();
}

function menuUsuario() {
  const u = Sesion.usuario();
  abrirModal(u.nombre || u.usuario, `
    <p>Usuario: <b>${esc(u.usuario)}</b><br>Rol: <b>${esc(ROLES[u.rol] || u.rol)}</b></p>
    <div class="lista-botones">
      <button class="btn sec ancho" onclick="cambiarMiClave()">🔑 Cambiar mi contraseña</button>
      <button class="btn peligro ancho" onclick="cerrarModal(); salir()">Salir</button>
    </div>`);
}

// ---------- 3. MARCO DE LA PÁGINA, NAVEGACIÓN Y PRECARGA ----------
async function arrancar() {
  if (!Sesion.token) return mostrarLogin();
  const guardado = Sesion.usuario();
  try { estado.nombres = JSON.parse(localStorage.getItem('nombres') || '{}'); } catch (e) { estado.nombres = {}; }
  try { estado.lineas = JSON.parse(localStorage.getItem('lineas') || '[]'); } catch (e) { estado.lineas = []; }

  // Arranque rápido: si ya conocemos al usuario, pintamos la web YA
  // y las comprobaciones (sesión, nombres, avisos) se hacen a la vez en segundo plano.
  const rapido = guardado && !guardado.debeCambiarClave;
  if (rapido) { pintarMarco(); enrutar(); }

  let r;
  try {
    r = await apiLote([{ accion: 'yo' }, { accion: 'listarNombresUsuarios' }, { accion: 'listarAvisos' }, { accion: 'listarLineas' }], { silencioso: rapido });
  } catch (err) {
    if (!rapido) { toast(err.message, 'error'); mostrarLogin(); }
    return;
  }
  const [yo, nombres, avisos, lineas] = r;
  if (lineas && lineas.ok) { estado.lineas = lineas.datos; localStorage.setItem('lineas', JSON.stringify(estado.lineas)); }
  if (!yo.ok) {
    Sesion.borrar(); mostrarLogin();
    if (yo.error === 'SESION_CADUCADA') toast('Tu sesión ha caducado. Vuelve a entrar.', 'error');
    return;
  }
  Sesion.guardar(null, yo.datos);
  if (yo.datos.debeCambiarClave) return pantallaCambioObligatorio();
  if (nombres.ok) {
    estado.nombres = {};
    nombres.datos.forEach(x => { estado.nombres[x.usuario] = x.nombre; });
    localStorage.setItem('nombres', JSON.stringify(estado.nombres));
  }
  if (!rapido || guardado.rol !== yo.datos.rol) { pintarMarco(); enrutar(); }
  if (avisos.ok) pintarCampana(avisos.datos.noLeidos);
  setTimeout(precargar, 1500);
}

// Descarga en UNA petición los datos de las pantallas principales, para que al moverse por la web
// todo salga al instante (los datos se guardan 60 s; cualquier cambio los vuelve a pedir).
function precargar() {
  if (!Sesion.token || !$('#vista')) return;
  const lista = [{ accion: 'inicio' }, { accion: 'listarVehiculos' }, { accion: 'listarArticulos' }, { accion: 'listarPedidos' }];
  if (esGestion()) lista.push({ accion: 'resumenPedidoOficina', datos: { reponer: true } }, { accion: 'resumenRecepcion', datos: { mes: mesActual() } });
  const faltan = lista.filter(p => {
    const c = cacheDatos.get(claveCache(p.accion, p.datos));
    return !c || Date.now() - c.t > VIGENCIA_CACHE - 10000;
  });
  if (faltan.length) apiLote(faltan, { silencioso: true }).catch(() => { /* no es grave */ });
}
setInterval(precargar, 55000);

function pintarMarco() {
  const u = Sesion.usuario();
  const menu = [['inicio', '🏠', 'Inicio'], ['vehiculos', '🚐', u.rol === 'usuario' ? 'Mi vehículo' : 'Vehículos'],
    ['almacen', '📦', 'Almacén'], ['pedidos', '🛒', 'Pedidos']];
  if (u.rol !== 'usuario') menu.push(['oficinas', '🏢', 'Oficinas'], ['recepcion', '📬', 'Recepción']);
  if (u.rol === 'admin') menu.push(['usuarios', '👥', 'Usuarios'], ['admin', '⚙️', 'Admin']);
  $('#app').innerHTML = `
    <header class="cabecera">
      <a class="marca" href="#inicio">📦 ${esc(CONFIG.NOMBRE)}</a>
      <div class="cabecera-der">
        <button class="campana" onclick="verAvisos()" aria-label="Avisos">🔔<span id="n-avisos" class="globo oculto"></span></button>
        <button class="btn sec peq" onclick="menuUsuario()">${esc(u.nombre || u.usuario)} ▾</button>
      </div>
    </header>
    <nav class="menu">${menu.map(m => `<a href="#${m[0]}" data-ruta="${m[0]}"><span>${m[1]}</span>${m[2]}</a>`).join('')}</nav>
    <main id="vista"></main>`;
}

const VISTAS = {
  inicio: vistaInicio, vehiculos: vistaVehiculos, vehiculo: vistaFichaVehiculo, almacen: vistaAlmacen,
  pedidos: vistaPedidos, oficinas: vistaOficinas, recepcion: vistaRecepcion, usuarios: vistaUsuarios, admin: vistaAdmin
};

let navegacionActual = 0; // cuenta las veces que se cambia de pantalla

async function enrutar() {
  const vista = $('#vista');
  if (!Sesion.token || !vista) return;
  const [ruta, parametro] = (location.hash.slice(1) || 'inicio').split('/');
  const seccion = ruta === 'vehiculo' ? 'vehiculos' : ruta;
  document.querySelectorAll('.menu a').forEach(a => a.classList.toggle('activo', a.dataset.ruta === seccion));
  const mia = ++navegacionActual;
  const clave = 'pantalla:' + (location.hash || '#inicio');
  // Mientras llegan los datos nuevos, enseñamos lo último que se vio en esta pantalla (si lo hay)
  let copiaPantalla = null;
  try { copiaPantalla = sessionStorage.getItem(clave); } catch (e) { /* nada */ }
  if (copiaPantalla) {
    vista.innerHTML = copiaPantalla;
    cargarFotos(vista);
    vista.classList.add('actualizando');
  } else {
    vista.innerHTML = '<p class="vacio">Cargando…</p>';
  }
  window.scrollTo(0, 0);
  // La pantalla nueva se dibuja aparte y se coloca cuando está lista.
  // Si el usuario cambia de pantalla antes, la vieja se descarta y no molesta.
  const contenedor = document.createElement('div');
  let error = null;
  try {
    await (VISTAS[ruta] || vistaInicio)(contenedor, parametro);
  } catch (err) { error = err; }
  if (mia !== navegacionActual) return; // ya se está mostrando otra pantalla
  vista.classList.remove('actualizando');
  if (error) {
    vista.innerHTML = `<div class="tarjeta error">⚠️ ${esc(error.message)}</div>`;
    return;
  }
  vista.replaceChildren(contenedor);
  const paraGuardar = contenedor.cloneNode(true);
  paraGuardar.querySelectorAll('img[data-foto]').forEach(i => { i.removeAttribute('src'); i.classList.remove('cargada'); });
  try { sessionStorage.setItem(clave, paraGuardar.innerHTML); } catch (e) { /* sin espacio: da igual */ }
}
window.addEventListener('hashchange', enrutar);
const refrescar = () => enrutar();

// ---------- Avisos (campanita) ----------
async function actualizarCampana() {
  try {
    const r = await api('listarAvisos', {}, { silencioso: true, fresco: true });
    pintarCampana(r.noLeidos);
  } catch (e) { /* silencioso */ }
}
function pintarCampana(noLeidos) {
  const g = $('#n-avisos');
  if (!g) return;
  g.textContent = noLeidos > 9 ? '9+' : noLeidos;
  g.classList.toggle('oculto', !noLeidos);
}
setInterval(() => { if (Sesion.token && $('#n-avisos')) actualizarCampana(); }, 120000);

async function verAvisos() {
  const r = await api('listarAvisos', {}, { fresco: true });
  abrirModal('Avisos', r.avisos.length
    ? `<ul class="avisos">${r.avisos.map(a => `<li class="${a.leido === 'SI' ? '' : 'nuevo'}"><small>${esc(a.fecha)}</small>${esc(a.texto)}</li>`).join('')}</ul>`
    : '<p class="vacio">No tienes avisos.</p>');
  if (r.noLeidos) { await api('marcarAvisosLeidos', {}, { silencioso: true }); pintarCampana(0); }
}

// ---------- Datos compartidos entre pantallas ----------
async function cargarVehiculos() { estado.vehiculos = await api('listarVehiculos'); return estado.vehiculos; }
async function cargarArticulos() { estado.articulos = await api('listarArticulos'); return estado.articulos; }
const opcionesUsuarios = () => [{ v: '', t: '— Sin asignar —' }]
  .concat(Object.keys(estado.nombres).map(u => ({ v: u, t: estado.nombres[u] })));

// Mensaje del plazo del pedido del mes
function textoPlazo(info) {
  if (info.mesPedido === info.mesHoy && !info.fueraPlazo) {
    const quedan = info.diaCierre - info.diaHoy;
    return `🗓️ Pedido de <b>${esc(nombreMes(info.mesPedido))}</b>: se cierra el día ${info.diaCierre} (${quedan === 0 ? '¡hoy es el último día!' : `quedan ${quedan} día${quedan > 1 ? 's' : ''}`}).`;
  }
  if (info.fueraPlazo) {
    return `⏰ El pedido de <b>${esc(nombreMes(info.mesPedido))}</b> se cerró el día ${info.diaCierre}. Aún puedes pedir hasta el día ${info.diaLimite}, pero saldrá como <b>fuera de plazo</b>.`;
  }
  return `📅 El pedido de ${esc(nombreMes(info.mesHoy))} está cerrado. Lo que pidas ahora irá al pedido de <b>${esc(nombreMes(info.mesPedido))}</b>.`;
}

// ============================================================
//  4. PANTALLAS
// ============================================================

// ---------- INICIO ----------
async function vistaInicio(v) {
  const u = Sesion.usuario();
  const d = await api('inicio');
  const gestion = esGestion();
  v.innerHTML = `
    <h2>Hola, ${esc(u.nombre || u.usuario)} 👋</h2>
    <div class="banner"><span>${textoPlazo(d.info)}</span></div>
    <div class="botones-rapidos">
      <button class="btn grande" onclick="dialogoOperacion('CARGA')">📥 Me llevo del almacén</button>
      <button class="btn grande" onclick="dialogoOperacion('CONSUMO')">🧴 He gastado</button>
      <button class="btn grande" onclick="dialogoPedido()">🛒 Hacer pedido</button>
      <button class="btn grande sec" onclick="dialogoKm()">🚐 Apuntar km</button>
    </div>
    ${d.misVehiculos.map(x => `
      <a class="tarjeta mi-vehiculo" href="#vehiculo/${x.id}">
        ${fotoHTML(x)}
        <div>
          <div class="fila-entre"><span class="matricula">${esc(x.matricula)}</span>${x.servicio ? etiqueta(nombresLineas(x.servicio), 'nuevo') : ''}</div>
          <div>${esc(x.marca)} ${esc(x.modelo)} · <b>${fmt(x.kmActuales)} km</b></div>
          ${x.faltan.length
            ? `<div class="aviso-falta">⚠️ Te falta: ${x.faltan.map(f => `${cant(f.falta, f.unidad)} ${esc(f.descripcion)}`).join(', ')}</div>`
            : '<div class="ok-texto">✔ Llevas toda la dotación</div>'}
          ${x.herramientasMal ? `<div class="aviso-falta">🧰 ${x.herramientasMal} herramienta(s) para revisar</div>` : ''}
        </div>
      </a>`).join('')}
    <div class="rejilla">
      <div class="tarjeta"><h3>🛒 Mis pedidos en curso</h3>
        ${tabla(d.misLineas, [
          ['Material', l => esc(l.descripcion)],
          ['Cant.', l => cant(l.restante, l.unidad)],
          ['Stock', l => etiquetaDisponible(l.disponibilidad)],
          ['Estado', l => etiquetaLinea(l.estado)]
        ], 'No tienes pedidos pendientes.')}
        <p><a href="#pedidos">Ver mis pedidos →</a></p></div>
      ${gestion ? `
      <div class="tarjeta"><h3>📋 Pedidos de los compañeros</h3>
        <div class="cifras pequenas">
          <div class="cifra aviso"><b>${d.lineasPendientes}</b><span>Pendientes</span></div>
          <div class="cifra ok"><b>${d.listasParaEntregar}</b><span>Con stock para entregar</span></div>
        </div>
        <p><a href="#pedidos">Gestionar pedidos →</a> · <a href="#oficinas">Pedido a oficinas →</a></p></div>
      <div class="tarjeta"><h3>🚐 Vehículos con material por reponer</h3>
        ${tabla(d.vehiculosConFaltas, [
          ['Vehículo', x => `<a href="#vehiculo/${x.id}">${esc(x.matricula)}</a>`],
          ['Faltan', x => `${x.faltan} artículo(s)`]
        ], 'Todos los vehículos llevan su dotación ✔')}</div>
      <div class="tarjeta"><h3>🧰 Herramientas para revisar</h3>
        ${tabla(d.herramientasMal, [
          ['Vehículo', x => `<a href="#vehiculo/${x.vehiculoId}">${esc(x.matricula)}</a>`],
          ['Herramienta', x => esc(nombreArticulo(x)) + (x.notas ? `<br><small class="gris">${esc(x.notas)}</small>` : '')],
          ['Estado', x => etiqueta(x.estado)]
        ], 'Todas las herramientas OK ✔')}</div>
      <div class="tarjeta"><h3>📉 Stock bajo en almacén</h3>
        ${tabla(d.stockBajo, [
          ['Material', a => esc(a.descripcion)],
          ['Quedan', a => `<b class="rojo">${cant(a.stock, a.unidad)}</b>`],
          ['Mínimo', a => fmt(a.stockMinimo)]
        ], 'Nada por debajo del mínimo ✔')}</div>` : ''}
      <div class="tarjeta"><h3>🔧 Revisiones próximas o vencidas</h3>
        ${tabla(d.revisiones, [
          ['Vehículo', r => `<a href="#vehiculo/${r.vehiculoId}">${esc(r.matricula)}</a>`],
          ['Revisión', r => esc(r.tipo)],
          ['Faltan', r => r.faltanKm > 0 ? fmt(r.faltanKm) + ' km' : `pasada ${fmt(-r.faltanKm)} km`],
          ['', r => etiquetaRevision(r.estado)]
        ], 'Todas las revisiones al día ✔')}</div>
    </div>`;
  cargarFotos(v);
}

// ---------- VEHÍCULOS ----------
async function vistaVehiculos(v) {
  const lista = await cargarVehiculos();
  const peor = x => x.revisiones.some(r => r.estado === 'vencida') ? 'vencida' : x.revisiones.some(r => r.estado === 'proxima') ? 'proxima' : 'ok';
  v.innerHTML = `
    <div class="titulo-seccion">
      <h2>${esGestion() ? 'Vehículos' : (lista.length > 1 ? 'Mis vehículos' : 'Mi vehículo')}</h2>
      <div>
        ${lista.length ? '<button class="btn sec" onclick="dialogoKm()">Apuntar km</button>' : ''}
        ${esAdmin() ? '<button class="btn" onclick="formVehiculo()">+ Nuevo vehículo</button>' : ''}
      </div>
    </div>
    ${lista.length ? '' : esGestion()
      ? '<p class="vacio">Todavía no hay vehículos.' + (esAdmin() ? ' Pulsa "+ Nuevo vehículo".' : '') + '</p>'
      : '<div class="tarjeta ayuda">No tienes ningún vehículo asignado. Pide al administrador que te ponga como conductor de tu vehículo.</div>'}
    <div class="rejilla">
      ${lista.map(x => `
        <a class="tarjeta vehiculo ${x.estado === 'BAJA' ? 'apagado' : ''}" href="#vehiculo/${x.id}">
          ${fotoHTML(x)}
          <div class="fila-entre"><span class="matricula">${esc(x.matricula)}</span>${etiquetaRevision(peor(x))}</div>
          <div>${esc(x.marca)} ${esc(x.modelo)} ${x.servicio ? '· ' + esc(nombresLineas(x.servicio)) : ''}</div>
          <div class="gris">${x.conductor ? '👤 ' + esc(nombreDe(x.conductor)) : 'Sin conductor asignado'}${x.estado !== 'ACTIVO' ? ' · ' + esc(x.estado) : ''}</div>
          <div class="km">${fmt(x.kmActuales)} km</div>
          ${x.faltan.length ? `<div class="aviso-falta">⚠️ Faltan ${x.faltan.length} artículo(s) de la dotación</div>` : ''}
          ${x.herramientasMal ? `<div class="aviso-falta">🧰 ${x.herramientasMal} herramienta(s) para revisar</div>` : ''}
          ${x.usoContrato !== null ? barra(x.usoContrato, `Renting: ${x.usoContrato}% de ${fmt(x.kmContratados)} km`) : ''}
        </a>`).join('')}
    </div>`;
  cargarFotos(v);
}

function barra(porcentaje, texto) {
  const clase = porcentaje >= 100 ? 'mal' : porcentaje >= 90 ? 'aviso' : 'ok';
  return `<div class="barra"><div class="relleno ${clase}" style="width:${Math.min(100, porcentaje)}%"></div></div><small>${esc(texto)}</small>`;
}

// Desplegables que recuerdan si los dejaste abiertos (mientras dure la sesión)
function desplegable(clave, titulo, resumen, contenido) {
  let abierto = false;
  try { abierto = sessionStorage.getItem('abierto:' + clave) === '1'; } catch (e) { /* nada */ }
  return `<details class="tarjeta desplegable" data-clave="${esc(clave)}" ${abierto ? 'open' : ''}
      ontoggle="try{sessionStorage.setItem('abierto:'+this.dataset.clave, this.open?'1':'0')}catch(e){}">
    <summary><span class="desp-titulo">${titulo}</span><span class="desp-resumen">${resumen}</span></summary>
    <div class="desp-cuerpo">${contenido}</div>
  </details>`;
}

// Lista compacta (una línea por elemento): más cómoda que una tabla en el móvil
function lista(filas, pintar, vacio = 'No hay nada.') {
  if (!filas.length) return `<p class="vacio">${esc(vacio)}</p>`;
  return `<ul class="lista-compacta">${filas.map(f => {
    const r = pintar(f);
    return `<li><div class="lc-izq">${r.titulo}${r.sub ? `<small>${r.sub}</small>` : ''}</div>
      <div class="lc-der">${r.derecha || ''}</div>${r.acciones ? `<div class="lc-acciones">${r.acciones}</div>` : ''}</li>`;
  }).join('')}</ul>`;
}

async function vistaFichaVehiculo(v, id) {
  const [lista_, hist] = await Promise.all([cargarVehiculos(), api('historialVehiculo', { vehiculoId: id, mes: mesActual() })]);
  const x = lista_.find(y => y.id === id);
  if (!x) throw new Error('Vehículo no encontrado o no asignado a ti.');
  const mercancia = x.carga.filter(c => c.tipo !== 'HERRAMIENTA');
  const herramientas = x.carga.filter(c => c.tipo === 'HERRAMIENTA');
  const faltanMerc = mercancia.filter(c => c.falta > 0).length;
  const faltanHerr = herramientas.filter(c => c.falta > 0).length;
  const TIPO_MOV = { CARGA: ['Carga', 'ok'], CONSUMO: ['Gastado', 'aviso'], DEVOLUCION: ['Devuelto', 'pedida'], AJUSTE: ['Ajuste', 'gris'], BAJA: ['Baja', 'mal'], ANULACION: ['Anulación', 'gris'] };
  const peor = x.revisiones.some(r => r.estado === 'vencida') ? 'vencida' : x.revisiones.some(r => r.estado === 'proxima') ? 'proxima' : 'ok';
  const resumenAviso = (n, txtOk) => n ? `<span class="etiqueta aviso">Faltan ${n}</span>` : `<span class="etiqueta ok">${txtOk}</span>`;

  v.innerHTML = `
    <p class="volver"><a href="#vehiculos">← ${esGestion() ? 'Vehículos' : 'Volver'}</a></p>

    <div class="tarjeta cabecera-vehiculo">
      ${fotoHTML(x, 'ficha')}
      ${esAdmin() ? `<button class="btn sec peq boton-foto" onclick="elegirFoto('${x.id}')">📷 ${x.fotoId ? 'Cambiar' : 'Añadir foto'}</button>` : ''}
      <div class="cv-datos">
        <div class="fila-entre"><span class="matricula">${esc(x.matricula)}</span>${x.servicio ? etiqueta(nombresLineas(x.servicio), 'nuevo') : ''}</div>
        <div class="cv-modelo">${esc(x.marca)} ${esc(x.modelo)}</div>
        <div class="cv-km"><b>${fmt(x.kmActuales)} km</b> <small class="gris">apuntados ${esc(x.fechaKm.slice(0, 10))}</small></div>
      </div>
    </div>

    <div class="acciones-rejilla">
      <button class="btn" onclick="dialogoKm('${x.id}')">🚐 Apuntar km</button>
      <button class="btn" onclick="dialogoOperacion('CARGA','${x.id}'${x.faltan.length ? ',true' : ''})">📥 Me llevo</button>
      <button class="btn" onclick="dialogoOperacion('CONSUMO','${x.id}')">🧴 He gastado</button>
      <button class="btn sec" onclick="dialogoOperacion('DEVOLUCION','${x.id}')">↩️ Devuelvo</button>
      <button class="btn sec" onclick="dialogoRecuento('${x.id}')">📋 Recuento</button>
      ${esAdmin() ? `<button class="btn sec" onclick="formVehiculo('${x.id}')">✏️ Editar</button>` : esGestion() ? `<button class="btn sec" onclick="dialogoOperacion('BAJA','${x.id}')">🗑️ Baja herram.</button>` : ''}
    </div>
    ${x.faltan.length ? `<div class="aviso-falta">⚠️ Falta para la dotación: ${x.faltan.map(f => `${cant(f.falta, f.unidad)} ${esc(f.descripcion)}`).join(', ')}</div>` : ''}

    <div class="tarjeta">
      <h3>📋 Datos</h3>
      <dl class="datos">
        <dt>Conductor</dt><dd>${esc(nombreDe(x.conductor)) || '—'}</dd>
        <dt>Líneas</dt><dd>${esc(nombresLineas(x.servicio) || '—')}</dd>
        <dt>Estado</dt><dd>${esc(x.estado)}</dd>
        <dt>Renting</dt><dd>${esc(x.empresaRenting) || '—'}${x.numContrato ? ` <small class="gris">nº ${esc(x.numContrato)}</small>` : ''}</dd>
        ${x.finContrato ? `<dt>Fin contrato</dt><dd>${esc(x.finContrato)}${x.diasFinContrato !== null ? ` <small class="gris">(${x.diasFinContrato} días)</small>` : ''}</dd>` : ''}
        ${x.notas ? `<dt>Notas</dt><dd>${esc(x.notas)}</dd>` : ''}
      </dl>
      ${x.usoContrato !== null ? barra(x.usoContrato, `Km del renting: ${x.usoContrato}% de ${fmt(x.kmContratados)} · quedan ${fmt(num(x.kmContratados) - num(x.kmActuales))} km`) : ''}
    </div>

    <div class="tarjeta">
      <div class="titulo-seccion"><h3>🔧 Revisiones</h3>
        ${esAdmin() ? `<button class="btn sec peq" onclick="formRevision('${x.id}')">+ Añadir</button>` : etiquetaRevision(peor)}</div>
      ${lista(x.revisiones, r => ({
        titulo: `<b>${esc(r.tipo)}</b>`,
        sub: `cada ${fmt(r.intervaloKm)} km · próxima a los ${fmt(r.proximaKm)} km`,
        derecha: (r.faltanKm > 0 ? `faltan ${fmt(r.faltanKm)} km` : `<b class="rojo">pasada ${fmt(-r.faltanKm)} km</b>`) + '<br>' + etiquetaRevision(r.estado),
        acciones: (esGestion() ? `<button class="btn peq" onclick="revisionHecha('${r.id}')">✔ Hecha</button>` : '') +
          (esAdmin() ? `<button class="btn sec peq" onclick="formRevision('${x.id}','${r.id}')">Editar</button>` : '')
      }), 'No hay revisiones configuradas.')}
    </div>

    ${desplegable('merc', `🧴 Mercancía <small class="gris">(${mercancia.filter(c => c.cantidad > 0).length})</small>`, resumenAviso(faltanMerc, 'Completa'),
      lista(mercancia, c => ({
        titulo: esc(nombreArticulo(c)),
        sub: c.debe ? `debe llevar ${cant(c.debe, c.unidad)}` : '',
        derecha: `<b>${cant(c.cantidad, c.unidad)}</b>` + (c.falta ? `<br><small class="rojo">falta ${fmt(c.falta)}</small>` : '')
      }), 'No lleva mercancía.'))}

    ${desplegable('herr', `🧰 Herramientas <small class="gris">(${herramientas.filter(c => c.cantidad > 0).length})</small>`,
      x.herramientasMal ? `<span class="etiqueta mal">${x.herramientasMal} para revisar</span>` : resumenAviso(faltanHerr, 'OK'),
      lista(herramientas, c => ({
        titulo: esc(c.descripcion) + (c.marca ? ` <span class="gris">${esc(c.marca)}</span>` : ''),
        sub: c.notas ? esc(c.notas) : (c.falta ? `<span class="rojo">falta ${fmt(c.falta)}</span>` : ''),
        derecha: `${cant(c.cantidad, c.unidad)}${c.cantidad > 0 ? '<br>' + etiqueta(c.estado || 'OK') : ''}`,
        acciones: c.id && c.cantidad > 0 ? `<button class="btn sec peq" onclick="dialogoHerramienta('${x.id}','${c.id}')">Cambiar estado</button>` : ''
      }), 'No lleva herramientas.'))}

    ${desplegable('movs', `🔄 Movimientos del mes <small class="gris">(${hist.movimientos.length})</small>`, '',
      lista(hist.movimientos, m => ({
        titulo: `${etiqueta(...(TIPO_MOV[m.tipo] || [m.tipo]))} ${esc(m.descripcion)}`,
        sub: `${esc(m.fecha)} · ${esc(nombreDe(m.usuario))}${m.motivo ? ' · ' + esc(m.motivo) : ''}`,
        derecha: `<b>${cant(m.cantidad, m.unidad)}</b>`
      }), 'Sin movimientos este mes.'))}

    ${desplegable('kms', `📈 Historial de km <small class="gris">(${hist.km.length})</small>`, '',
      lista(hist.km, h => ({ titulo: `<b>${fmt(h.km)} km</b>`, sub: esc(nombreDe(h.usuario)), derecha: `<small>${esc(h.fecha)}</small>` }), 'Sin registros.'))}

    ${desplegable('revh', `🗂️ Revisiones hechas <small class="gris">(${hist.revisiones.length})</small>`, '',
      lista(hist.revisiones, h => ({ titulo: esc(h.tipo), sub: h.notas ? esc(h.notas) : '', derecha: `${fmt(h.km)} km<br><small>${esc(h.fecha.slice(0, 10))}</small>` }), 'Sin registros.'))}`;
  cargarFotos(v);
}

// Elige vehículo: si solo tiene uno se usa ese directamente
async function elegirVehiculo(vehiculoId) {
  const lista = (await cargarVehiculos()).filter(x => x.estado !== 'BAJA');
  if (!lista.length) throw new Error(esGestion() ? 'No hay vehículos dados de alta.' : 'No tienes ningún vehículo asignado.');
  const yo = Sesion.usuario().usuario;
  lista.sort((a, b) => (b.conductor === yo) - (a.conductor === yo));
  return { lista, vehiculo: lista.find(x => x.id === vehiculoId) || (lista.length === 1 || !esGestion() ? lista[0] : null) };
}

/**
 * "Me llevo del almacén" (CARGA), "He gastado" (CONSUMO), "Devuelvo" (DEVOLUCION) y "Baja" de herramienta
 */
async function dialogoOperacion(tipo, vehiculoId, cargarFaltas) {
  let lista, vehiculo, articulos;
  try {
    [{ lista, vehiculo }, articulos] = await Promise.all([elegirVehiculo(vehiculoId), cargarArticulos()]);
  } catch (e) { return toast(e.message, 'error'); }
  if (!vehiculo) vehiculo = lista[0];
  const TEXTOS = {
    CARGA: ['📥 Me llevo del almacén', 'Apunta lo que coges del almacén. Pasará al stock de tu vehículo.', 'Guardar'],
    CONSUMO: ['🧴 He gastado', 'Apunta lo que has gastado del material que lleva el vehículo.', 'Guardar'],
    DEVOLUCION: ['↩️ Devuelvo al almacén', 'Apunta lo que dejas en el almacén.', 'Guardar'],
    BAJA: ['🗑️ Baja de herramienta', 'Herramientas rotas o perdidas que salen del vehículo.', 'Dar de baja']
  };
  const [titulo, ayuda, boton] = TEXTOS[tipo];
  const enVehiculo = aid => (vehiculo.carga.find(c => c.articuloId === aid) || {}).cantidad || 0;
  // Qué artículos se pueden elegir
  let elegibles;
  if (tipo === 'CARGA') elegibles = articulos.filter(a => a.activo !== 'NO');
  else {
    const ids = vehiculo.carga.filter(c => c.cantidad > 0 && (tipo !== 'BAJA' || c.tipo === 'HERRAMIENTA')).map(c => c.articuloId);
    elegibles = articulos.filter(a => ids.includes(a.id));
    if (!elegibles.length) return toast(tipo === 'BAJA' ? 'Este vehículo no lleva herramientas.' : 'Este vehículo no lleva material registrado. Primero apunta lo que te llevas del almacén.', 'error');
  }
  const info = (a, c) => {
    if (tipo === 'CARGA') {
      const hay = num(a.stock);
      return `En almacén: <b>${cant(hay, a.unidad)}</b> · En el vehículo: ${cant(enVehiculo(a.id), a.unidad)}` +
        (c > hay ? ' <b class="rojo">· ¡No hay tanto en el almacén!</b>' : '');
    }
    const lleva = enVehiculo(a.id);
    return `Lleva: <b>${cant(lleva, a.unidad)}</b>` + (c > lleva ? ' <b class="rojo">· ¡Es más de lo que lleva!</b>' : '');
  };
  const faltas = vehiculo.faltan.map(f => ({ articuloId: f.articuloId, cantidad: f.falta }));
  const extra = [];
  if (lista.length > 1) extra.push({ nombre: 'vehiculoId', etiqueta: 'Vehículo', tipo: 'select', valor: vehiculo.id, opciones: lista.map(x => ({ v: x.id, t: x.matricula + (x.conductor ? ' · ' + nombreDe(x.conductor) : '') })) });
  extra.push({ nombre: 'motivo', etiqueta: tipo === 'CONSUMO' ? 'Servicio / cliente (opcional)' : 'Nota (opcional)' });
  const f = formularioLineas({
    titulo: titulo + ' · ' + vehiculo.matricula, ayuda, boton, articulos: elegibles, info, extra,
    inicial: cargarFaltas ? faltas : [],
    rellenar: tipo === 'CARGA' && faltas.length ? { texto: '⚡ Rellenar con lo que me falta (dotación)', lineas: faltas } : null,
    alGuardar: async (lineas, ex) => {
      await api('registrarOperacion', { tipo, vehiculoId: ex.vehiculoId || vehiculo.id, lineas, motivo: ex.motivo });
      toast('Guardado ✔');
      refrescar();
    }
  });
  if (f.elements.vehiculoId) {
    f.elements.vehiculoId.onchange = () => { cerrarModal(); dialogoOperacion(tipo, f.elements.vehiculoId.value); };
  }
}

async function dialogoRecuento(vehiculoId) {
  const [{ vehiculo }, articulos] = await Promise.all([elegirVehiculo(vehiculoId), cargarArticulos()]);
  const filas = vehiculo.carga;
  if (!filas.length) return toast('El vehículo no tiene nada registrado todavía.', 'error');
  formularioLineas({
    titulo: '📋 Recuento · ' + vehiculo.matricula,
    ayuda: 'Escribe lo que hay <b>de verdad</b> en el vehículo. Si algo no coincide, se ajusta y queda registrado.',
    boton: 'Guardar recuento', permitirCero: true,
    articulos: articulos.filter(a => a.activo !== 'NO' || filas.some(c => c.articuloId === a.id)),
    inicial: filas.map(c => ({ articuloId: c.articuloId, cantidad: String(c.cantidad) })),
    info: (a, c) => {
      const antes = (filas.find(x => x.articuloId === a.id) || {}).cantidad || 0;
      return `Constan: ${cant(antes, a.unidad)}` + (c !== antes ? ` → <b>${c > antes ? '+' : ''}${fmt(red(c - antes))}</b>` : '');
    },
    alGuardar: async lineas => {
      const r = await api('registrarOperacion', { tipo: 'RECUENTO', vehiculoId: vehiculo.id, lineas });
      toast(r.cambios ? `Recuento guardado: ${r.cambios} ajuste(s) ✔` : 'Todo cuadra ✔');
      refrescar();
    }
  });
}

function dialogoHerramienta(vehiculoId, filaId) {
  const x = estado.vehiculos.find(y => y.id === vehiculoId);
  const c = x.carga.find(y => y.id === filaId);
  formulario(`${c.descripcion}${c.marca ? ' (' + c.marca + ')' : ''}`, [
    { nombre: 'estado', etiqueta: 'Estado', tipo: 'select', valor: c.estado || 'OK',
      opciones: [{ v: 'OK', t: '✔ OK' }, { v: 'REVISAR', t: '🔎 Revisar' }, { v: 'DAÑADA', t: '⚠️ Dañada' }, { v: 'PERDIDA', t: '❌ Perdida' }] },
    { nombre: 'notas', etiqueta: 'Qué le pasa (opcional)', valor: c.notas }
  ], async d => {
    await api('cambiarEstadoHerramienta', { id: filaId, estado: d.estado, notas: d.notas });
    toast(d.estado === 'OK' ? 'Guardado ✔' : 'Guardado ✔ Se ha avisado al almacén.');
    refrescar();
  });
}

async function dialogoKm(vehiculoId) {
  let lista;
  try { ({ lista } = await elegirVehiculo(vehiculoId)); } catch (e) { return toast(e.message, 'error'); }
  const f = formulario('Apuntar km', [
    { nombre: 'vehiculoId', etiqueta: 'Vehículo', tipo: 'select', valor: vehiculoId || lista[0].id,
      opciones: lista.map(x => ({ v: x.id, t: `${x.matricula} · ${x.marca} ${x.modelo} (${fmt(x.kmActuales)} km)` })) },
    { nombre: 'km', etiqueta: 'Km que marca el cuentakilómetros', tipo: 'number', requerido: true, extra: 'inputmode="numeric" min="0"' },
    ...(esAdmin() ? [{ nombre: 'corregir', etiqueta: 'Corregir un error (permite poner menos km)', tipo: 'checkbox' }] : [])
  ], async d => {
    await api('actualizarKm', d);
    toast('Km guardados ✔');
    refrescar();
  });
  const ayuda = () => {
    const x = lista.find(y => y.id === f.elements.vehiculoId.value);
    f.elements.km.placeholder = 'Últimos: ' + fmt(x.kmActuales);
  };
  f.elements.vehiculoId.onchange = ayuda; ayuda();
}

function formVehiculo(id) {
  const x = id ? estado.vehiculos.find(y => y.id === id) : {};
  formulario(id ? 'Editar vehículo' : 'Nuevo vehículo', [
    { nombre: 'matricula', etiqueta: 'Matrícula', valor: x.matricula, requerido: true },
    { nombre: 'marca', etiqueta: 'Marca', valor: x.marca },
    { nombre: 'modelo', etiqueta: 'Modelo', valor: x.modelo },
    { nombre: 'servicio', etiqueta: 'Líneas de servicio que hace (para la dotación)', tipo: 'checks', valor: x.servicio || '', opciones: opcionesLineas(x.servicio) },
    { nombre: 'conductor', etiqueta: 'Conductor habitual', tipo: 'select', valor: x.conductor, opciones: opcionesUsuarios(),
      ayuda: 'Solo él verá este vehículo y recibirá sus avisos.' },
    ...(id ? [] : [{ nombre: 'kmActuales', etiqueta: 'Km actuales', tipo: 'number', extra: 'min="0"' }]),
    { nombre: 'empresaRenting', etiqueta: 'Empresa de renting', valor: x.empresaRenting },
    { nombre: 'numContrato', etiqueta: 'Nº de contrato', valor: x.numContrato },
    { nombre: 'finContrato', etiqueta: 'Fecha fin del contrato', tipo: 'date', valor: x.finContrato },
    { nombre: 'kmContratados', etiqueta: 'Km totales contratados', tipo: 'number', valor: x.kmContratados, extra: 'min="0"' },
    { nombre: 'estado', etiqueta: 'Estado', tipo: 'select', valor: x.estado || 'ACTIVO',
      opciones: [{ v: 'ACTIVO', t: 'Activo' }, { v: 'TALLER', t: 'En taller' }, { v: 'BAJA', t: 'De baja' }] },
    { nombre: 'notas', etiqueta: 'Notas', tipo: 'textarea', valor: x.notas }
  ], async d => {
    if (id) d.id = id;
    const nuevoId = await api('guardarVehiculo', d);
    toast('Vehículo guardado ✔');
    if (!id) location.hash = 'vehiculo/' + nuevoId; else refrescar();
  });
}

function formRevision(vehiculoId, id) {
  const x = estado.vehiculos.find(y => y.id === vehiculoId);
  const r = id ? x.revisiones.find(y => y.id === id) : {};
  formulario(id ? 'Editar revisión' : 'Nueva revisión', [
    { nombre: 'tipo', etiqueta: 'Revisión', valor: r.tipo, requerido: true, ayuda: 'Ej.: Mantenimiento renting, Aceite y filtros, Neumáticos…', extra: 'list="tipos-revision"' },
    { nombre: 'intervaloKm', etiqueta: 'Cada cuántos km', tipo: 'number', valor: r.intervaloKm, requerido: true, extra: 'min="1"' },
    { nombre: 'ultimaKm', etiqueta: 'Km de la última vez que se hizo', tipo: 'number', valor: r.ultimaKm,
      ayuda: id ? '' : 'Si lo dejas vacío se toman los km actuales.' },
    { nombre: 'ultimaFecha', etiqueta: 'Fecha de la última vez', tipo: 'date', valor: r.ultimaFecha },
    { nombre: 'notas', etiqueta: 'Notas', tipo: 'textarea', valor: r.notas }
  ], async d => {
    Object.assign(d, { vehiculoId, id });
    await api('guardarRevision', d);
    toast('Revisión guardada ✔');
    refrescar();
  });
  $('#form-modal').insertAdjacentHTML('beforeend', `<datalist id="tipos-revision">
    ${['Mantenimiento renting', 'Aceite y filtros', 'Neumáticos', 'Frenos', 'Correa de distribución', 'ITV'].map(t => `<option value="${t}">`).join('')}</datalist>`);
  if (id) {
    $('#form-modal .acciones').insertAdjacentHTML('afterbegin', '<button type="button" class="btn peligro" id="borrar-rev">Borrar</button>');
    $('#borrar-rev').onclick = async () => {
      if (!confirm('¿Borrar esta revisión?')) return;
      try { await api('borrarRevision', { id }); cerrarModal(); toast('Revisión borrada'); refrescar(); }
      catch (e) { toast(e.message, 'error'); }
    };
  }
}

function revisionHecha(id) {
  const x = estado.vehiculos.find(y => y.revisiones.some(r => r.id === id));
  const r = x.revisiones.find(y => y.id === id);
  formulario(`Revisión hecha: ${r.tipo}`, [
    { nombre: 'km', etiqueta: 'Km del vehículo al hacerla', tipo: 'number', valor: x.kmActuales, requerido: true },
    { nombre: 'notas', etiqueta: 'Notas (taller, observaciones…)', tipo: 'textarea' }
  ], async d => {
    d.id = id;
    await api('marcarRevisionHecha', d);
    toast('Revisión registrada ✔');
    refrescar();
  }, 'Registrar');
}

// ---------- ALMACÉN ----------
async function vistaAlmacen(v, pestana) {
  const p = ['stock', 'consumos', 'movimientos', 'dotacion'].includes(pestana) ? pestana : 'stock';
  v.innerHTML = `
    <div class="titulo-seccion">
      <h2>Almacén</h2>
      <div>
        <button class="btn sec" onclick="dialogoOperacion('CARGA')">📥 Me llevo</button>
        ${esGestion() ? '<button class="btn" onclick="formArticulo()">+ Nuevo artículo</button>' : ''}
      </div>
    </div>
    <div class="pestanas">
      <a href="#almacen" class="${p === 'stock' ? 'activo' : ''}">Stock</a>
      <a href="#almacen/consumos" class="${p === 'consumos' ? 'activo' : ''}">Consumos</a>
      <a href="#almacen/movimientos" class="${p === 'movimientos' ? 'activo' : ''}">Movimientos</a>
      <a href="#almacen/dotacion" class="${p === 'dotacion' ? 'activo' : ''}">Dotación</a>
    </div>
    <div id="contenido-almacen"></div>`;
  const c = $('#contenido-almacen', v);
  if (p === 'consumos') return pintarConsumos(c, mesActual());
  if (p === 'movimientos') return pintarMovimientos(c, mesActual());
  if (p === 'dotacion') return pintarDotacion(c);
  return pintarStock(c);
}

async function pintarStock(c) {
  const articulos = await cargarArticulos();
  const gestion = esGestion();
  c.innerHTML = `
    <div class="filtros">
      <input type="search" id="buscar-art" placeholder="🔍 Buscar por nombre, marca, código o ubicación">
      <select id="tipo-art"><option value="">Mercancía y herramientas</option><option value="MERCANCIA">🧴 Solo mercancía</option><option value="HERRAMIENTA">🧰 Solo herramientas</option></select>
      <select id="serv-art"><option value="">Todas las líneas</option>${lineasActivas().map(l => `<option value="${esc(l.id)}">${esc(l.nombre)}</option>`).join('')}</select>
      <label class="check"><input type="checkbox" id="bajo-art"> Solo stock bajo</label>
      ${gestion ? '<label class="check"><input type="checkbox" id="inact-art"> Ver inactivos</label>' : ''}
    </div>
    <div id="tabla-art"></div>`;
  const pintar = () => {
    const q = $('#buscar-art', c).value.toLowerCase();
    const tipo = $('#tipo-art', c).value, serv = $('#serv-art', c).value;
    const bajo = $('#bajo-art', c).checked, inactivos = $('#inact-art', c)?.checked;
    const lista = articulos.filter(a =>
      (inactivos || a.activo !== 'NO') && (!tipo || a.tipo === tipo) &&
      (!serv || partirLineas(a.servicio).includes(serv)) &&
      (!bajo || (num(a.stockMinimo) > 0 && num(a.stock) <= num(a.stockMinimo))) &&
      (!q || [a.descripcion, a.marca, a.codigo, a.ubicacion, a.categoria].join(' ').toLowerCase().includes(q))
    ).sort((a, b) => a.descripcion.localeCompare(b.descripcion));
    $('#tabla-art', c).innerHTML = tabla(lista, [
      ['', a => tipoIcono(a.tipo)],
      ['Artículo', a => `<b>${esc(a.descripcion)}</b>${a.marca ? ` <span class="gris">${esc(a.marca)}</span>` : ''}` +
        (a.formato && num(a.factor) > 1 ? `<br><small class="gris">${esc(a.formato)} de ${cant(a.factor, a.unidad)}</small>` : '') +
        (a.activo === 'NO' ? ' ' + etiqueta('Inactivo', 'gris') : '')],
      ['Línea', a => esc(nombresLineas(a.servicio))],
      ['Almacén', a => `<b class="${num(a.stockMinimo) > 0 && num(a.stock) <= num(a.stockMinimo) ? 'rojo' : ''}">${cant(a.stock, a.unidad)}</b>`],
      ['En vehículos', a => a.enVehiculos ? `<a href="#" onclick="dondeEsta('${a.id}'); return false;">${cant(a.enVehiculos, a.unidad)}</a>` : '<span class="gris">0</span>'],
      ['Total', a => cant(a.total, a.unidad)],
      ['Libre', a => a.pedidoPorCompaneros ? `${cant(a.disponible, a.unidad)}<br><small class="gris">${fmt(a.pedidoPorCompaneros)} pedido por compañeros</small>` : cant(a.disponible, a.unidad)],
      ['Mín.', a => fmt(a.stockMinimo)],
      ['Ubicación', a => esc(a.ubicacion)],
      ['', a => `<div class="botonera">
        <button class="btn peq" onclick="dialogoOperacionArticulo('${a.id}')">Me llevo</button>
        ${gestion ? `<button class="btn sec peq" onclick="dialogoMovimiento('${a.id}','ENTRADA')">Entrada</button>
        <button class="btn sec peq" onclick="dialogoMovimiento('${a.id}','AJUSTE')">Recuento</button>
        <button class="btn sec peq" onclick="formArticulo('${a.id}')">Editar</button>` : ''}</div>`]
    ], articulos.length ? 'Ningún artículo coincide con el filtro.' : 'El almacén está vacío.' + (gestion ? ' Da de alta artículos con "+ Nuevo artículo".' : ''));
  };
  ['buscar-art', 'tipo-art', 'serv-art', 'bajo-art', 'inact-art'].forEach(idEl => { const el = $('#' + idEl, c); if (el) el.oninput = el.onchange = pintar; });
  pintar();
}

async function dialogoOperacionArticulo(articuloId) {
  // "Me llevo" desde la lista del almacén: abre el formulario con ese artículo ya elegido
  await dialogoOperacion('CARGA');
  const sel = document.querySelector('#form-lineas .l-art');
  if (sel) { sel.value = articuloId; sel.onchange(); document.querySelector('#form-lineas .l-num').focus(); }
}

async function dondeEsta(articuloId) {
  const a = estado.articulos.find(x => x.id === articuloId);
  const vehiculos = await cargarVehiculos();
  const filas = vehiculos.map(x => ({ x, c: x.carga.find(y => y.articuloId === articuloId) })).filter(o => o.c && o.c.cantidad > 0);
  abrirModal('¿Dónde está? · ' + a.descripcion, `
    <p>🏬 Almacén: <b>${cant(a.stock, a.unidad)}</b></p>
    ${tabla(filas, [
      ['Vehículo', o => `<a href="#vehiculo/${o.x.id}" onclick="cerrarModal()">${esc(o.x.matricula)}</a>`],
      ['Conductor', o => esc(nombreDe(o.x.conductor))],
      ['Lleva', o => cant(o.c.cantidad, a.unidad) + (a.tipo === 'HERRAMIENTA' ? ' ' + etiqueta(o.c.estado || 'OK') : '')]
    ], esGestion() ? 'No está en ningún vehículo.' : 'No lo llevas en tu vehículo.')}
    <p class="gris">Total: ${cant(a.total, a.unidad)}</p>`);
}

function dialogoMovimiento(articuloId, tipo) {
  const a = estado.articulos.find(x => x.id === articuloId);
  const entrada = tipo === 'ENTRADA';
  const campos = [
    { nombre: 'cantidad', etiqueta: entrada ? 'Cantidad que entra' : `Cantidad real contada en el almacén (ahora pone ${fmt(a.stock)} ${a.unidad})`,
      tipo: 'number', requerido: true, extra: 'min="0" step="any" inputmode="decimal"' },
    ...(entrada && a.formato && num(a.factor) > 1 ? [{ nombre: 'factor', etiqueta: 'En', tipo: 'select', valor: '1',
      opciones: [{ v: '1', t: a.unidad }, { v: String(num(a.factor)), t: `${a.formato} (${fmt(a.factor)} ${a.unidad})` }] }] : []),
    { nombre: 'motivo', etiqueta: entrada ? 'Motivo / nº albarán' : 'Motivo (opcional)' }
  ];
  formulario(`${entrada ? 'Entrada' : 'Recuento'}: ${a.descripcion}`, campos, async d => {
    const cantidad = red(num(d.cantidad) * (num(d.factor) || 1));
    await api('movimientoAlmacen', { articuloId, tipo, cantidad, motivo: d.motivo });
    toast('Guardado ✔');
    refrescar();
  });
}

function formArticulo(id) {
  const a = id ? estado.articulos.find(x => x.id === id) : {};
  formulario(id ? 'Editar artículo' : 'Nuevo artículo', [
    { nombre: 'descripcion', etiqueta: 'Descripción', valor: a.descripcion, requerido: true, ayuda: 'Ej.: Raticida bloque 20 g, Pulverizador 8 L…' },
    { nombre: 'tipo', etiqueta: 'Tipo', tipo: 'select', valor: a.tipo || 'MERCANCIA',
      opciones: [{ v: 'MERCANCIA', t: '🧴 Mercancía (se gasta)' }, { v: 'HERRAMIENTA', t: '🧰 Herramienta (se queda en el vehículo)' }] },
    { nombre: 'servicio', etiqueta: 'Líneas de servicio (opcional, para filtrar)', tipo: 'checks', valor: a.servicio || '', opciones: opcionesLineas(a.servicio) },
    { nombre: 'marca', etiqueta: 'Marca', valor: a.marca },
    { nombre: 'unidad', etiqueta: 'Unidad en la que se cuenta', tipo: 'select', valor: a.unidad || 'ud',
      opciones: UNIDADES.map(u => ({ v: u, t: u })), ayuda: 'Lo que se gasta: caja, ud, pack, L o kg.' },
    { nombre: 'formato', etiqueta: 'Formato de compra (opcional)', valor: a.formato, ayuda: 'Ej.: garrafa, caja de 12, saco…' },
    { nombre: 'factor', etiqueta: 'Contenido de cada formato', tipo: 'number', valor: a.factor, extra: 'min="0" step="any"',
      ayuda: 'Ej.: si una garrafa trae 5 L, pon 5. Así al pedir o recibir "2 garrafas" se cuentan 10 L.' },
    { nombre: 'codigo', etiqueta: 'Código / referencia', valor: a.codigo },
    ...(id ? [] : [{ nombre: 'stockInicial', etiqueta: 'Stock inicial en almacén', tipo: 'number', extra: 'min="0" step="any"' }]),
    { nombre: 'stockMinimo', etiqueta: 'Stock mínimo en almacén', tipo: 'number', valor: a.stockMinimo, extra: 'min="0" step="any"',
      ayuda: 'Cuando el almacén baje de aquí, se avisa y se incluye en el pedido a oficinas.' },
    { nombre: 'ubicacion', etiqueta: 'Ubicación', valor: a.ubicacion, ayuda: 'Ej.: Estantería 3, balda 2' },
    ...(id ? [{ nombre: 'activo', etiqueta: 'Activo', tipo: 'select', valor: a.activo || 'SI',
      opciones: [{ v: 'SI', t: 'Sí' }, { v: 'NO', t: 'No (ya no se usa)' }] }] : [])
  ], async d => {
    if (id) d.id = id;
    await api('guardarArticulo', d);
    toast('Artículo guardado ✔');
    refrescar();
  });
}

async function pintarConsumos(c, mes) {
  const d = await api('listarMovimientos', { mes });
  const grupo = (lista, titulo) => tabla(lista, [
    ...(titulo ? [[titulo, x => `<b>${esc(x.grupo)}</b>`]] : []),
    ['Producto', x => esc(x.descripcion)],
    ['Gastado', x => `<b>${cant(x.cantidad, x.unidad)}</b>`]
  ], 'Sin consumos este mes.');
  c.innerHTML = `
    <div class="filtros"><label>Mes <input type="month" id="mes-con" value="${d.mes}"></label></div>
    <div class="rejilla">
      <div class="tarjeta"><h3>Por producto · ${esc(nombreMes(d.mes))}</h3>${grupo(d.porProducto)}</div>
      <div class="tarjeta"><h3>Por vehículo</h3>${grupo(d.porVehiculo, 'Vehículo')}</div>
      <div class="tarjeta"><h3>Por conductor</h3>${grupo(d.porConductor, 'Conductor')}</div>
    </div>`;
  $('#mes-con', c).onchange = e => pintarConsumos(c, e.target.value || mesActual()).catch(err => toast(err.message, 'error'));
}

async function pintarMovimientos(c, mes) {
  const d = await api('listarMovimientos', { mes });
  const TIPO = TIPOS_MOVIMIENTO;
  const lugar = t => ({ ALMACEN: '🏬 Almacén', PROVEEDOR: '🚚 Proveedor', CONSUMO: '🧴 Gastado', AJUSTE: '📋 Ajuste', BAJA: '🗑️ Baja' }[t] || '🚐 ' + esc(t));
  c.innerHTML = `
    <div class="filtros"><label>Mes <input type="month" id="mes-mov" value="${d.mes}"></label></div>
    <div class="tarjeta">
      ${tabla(d.movimientos, [
        ['Fecha', m => esc(m.fecha)],
        ['Tipo', m => etiqueta(...(TIPO[m.tipo] || [m.tipo]))],
        ['Artículo', m => esc(m.descripcion)],
        ['Cantidad', m => cant(m.cantidad, m.unidad)],
        ['De → a', m => `${lugar(m.origenTxt)} → ${lugar(m.destinoTxt)}`],
        ['Quién', m => esc(m.nombre)],
        ['Motivo', m => esc(m.motivo)]
      ], 'Sin movimientos este mes.')}</div>`;
  $('#mes-mov', c).onchange = e => pintarMovimientos(c, e.target.value || mesActual()).catch(err => toast(err.message, 'error'));
}

async function pintarDotacion(c) {
  const [d] = await Promise.all([api('listarDotacion'), cargarLineas()]);
  const bloque = l => `
    <div class="tarjeta ${l.activo === 'NO' ? 'apagado' : ''}">
      <div class="titulo-seccion"><h3>${esc(l.nombre)}${l.activo === 'NO' ? ' <small class="gris">(desactivada)</small>' : ''}</h3>
        ${esAdmin() ? `<button class="btn peq" onclick="editarDotacion('${esc(l.id)}')">Editar lista</button>` : ''}</div>
      ${tabla(d[l.id] || [], [
        ['', x => tipoIcono(x.tipo)],
        ['Artículo', x => esc(nombreArticulo(x))],
        ['Debe llevar', x => `<b>${cant(x.cantidad, x.unidad)}</b>`]
      ], 'Aún no hay nada en esta lista.')}
    </div>`;
  const lineas = estado.lineas.filter(l => l.activo !== 'NO' || (d[l.id] || []).length);
  c.innerHTML = `
    <p class="gris">Lo que debe llevar siempre cada vehículo según sus líneas de servicio. Un vehículo con varias líneas lleva todas sus listas
      (si un artículo está en varias, cuenta la cantidad mayor).${esAdmin() ? ' Para añadir una línea nueva: <a href="#admin/lineas">⚙️ Admin → Líneas de servicio</a>.' : ''}</p>
    ${lineas.length ? `<div class="rejilla">${lineas.map(bloque).join('')}</div>` : '<p class="vacio">No hay líneas de servicio.</p>'}`;
}

async function editarDotacion(servicio) {
  const [d, articulos] = await Promise.all([api('listarDotacion'), cargarArticulos()]);
  formularioLineas({
    titulo: 'Dotación · ' + nombreLinea(servicio),
    ayuda: 'Indica lo que debe llevar como mínimo un vehículo de esta línea.',
    articulos: articulos.filter(a => a.activo !== 'NO'),
    inicial: (d[servicio] || []).map(x => ({ articuloId: x.articuloId, cantidad: x.cantidad })),
    boton: 'Guardar lista',
    alGuardar: async lineas => {
      await api('guardarDotacion', { servicio, lineas });
      toast('Dotación guardada ✔');
      refrescar();
    }
  });
}

// ---------- PEDIDOS DE LOS COMPAÑEROS ----------
async function vistaPedidos(v) {
  const gestion = esGestion();
  const inicial = await api('listarPedidos');
  v.innerHTML = `
    <div class="titulo-seccion">
      <h2>Pedidos de material</h2>
      <div><button class="btn" onclick="dialogoPedido()">📝 Hacer pedido</button></div>
    </div>
    <div class="banner"><span>${textoPlazo(inicial.info)}</span>
      ${esAdmin() ? `<button class="btn sec peq" id="btn-cierre">${inicial.info.cerradoManual ? '🔓 Reabrir' : '🔒 Cerrar ahora'} el pedido de ${esc(nombreMes(inicial.info.mesHoy))}</button>` : ''}</div>
    <div class="filtros">
      <label>Mes <input type="month" id="mes-ped" value="${inicial.mes}"></label>
      <label class="check"><input type="checkbox" id="abiertas-ped"> Solo pendientes (de cualquier mes)</label>
      ${gestion ? '<label class="check"><input type="checkbox" id="mias-ped"> Solo los míos</label>' : ''}
      ${gestion ? '<a class="btn sec peq" href="#oficinas">🏢 Pedido a oficinas →</a>' : ''}
    </div>
    <div id="tabla-ped"></div>`;
  const mesEl = $('#mes-ped', v), abiertasEl = $('#abiertas-ped', v), miasEl = $('#mias-ped', v), tablaEl = $('#tabla-ped', v);
  const yo = Sesion.usuario().usuario;
  const pintarLista = d => {
    let lineas = d.lineas;
    if (miasEl && miasEl.checked) lineas = lineas.filter(l => l.usuario === yo);
    tablaEl.innerHTML = tabla(lineas, [
      ['Fecha', l => esc(l.fecha.slice(0, 10)) + (l.fueraPlazo === 'SI' ? '<br>' + etiqueta('Fuera de plazo', 'mal') : '') +
        (l.mes !== d.mes ? `<br><small class="gris">pedido de ${esc(nombreMes(l.mes))}</small>` : '')],
      ...(gestion ? [['Quién', l => esc(l.nombre) + (l.matricula ? `<br><small class="gris">${esc(l.matricula)}</small>` : '')]] : []),
      ['Material', l => esc(l.descripcion) + (l.articuloId ? '' : ' ' + etiqueta('Nuevo', 'nuevo')) + (l.motivo ? `<br><small class="gris">${esc(l.motivo)}</small>` : '')],
      ['Pide', l => cant(l.cantidad, l.unidad)],
      ['Entregado', l => num(l.entregado) ? cant(l.entregado, l.unidad) : '<span class="gris">—</span>'],
      ['Stock', l => etiquetaDisponible(l.disponibilidad)],
      ['Estado', l => etiquetaLinea(l.estado) + (l.notas ? `<br><small class="gris">${esc(l.notas)}</small>` : '')],
      ['', l => {
        const b = [];
        if (gestion && l.disponibilidad && l.articuloId && l.cubierto > 0) b.push(`<button class="btn peq" onclick="dialogoEntregar('${l.id}')">Entregar</button>`);
        if (gestion && l.disponibilidad) b.push(`<button class="btn sec peq" onclick="dialogoRechazar('${l.id}')">Rechazar</button>`);
        if (l.usuario === yo && l.estado === 'PENDIENTE' && !num(l.entregado)) b.push(`<button class="btn sec peq" onclick="anularLinea('${l.id}')">Anular</button>`);
        return `<div class="botonera">${b.join('')}</div>`;
      }]
    ], 'No hay pedidos.');
    estado.lineas = d.lineas;
  };
  const cargar = async () => {
    mesEl.disabled = abiertasEl.checked;
    pintarLista(await api('listarPedidos', abiertasEl.checked ? { abiertas: true } : { mes: mesEl.value || inicial.mes }));
  };
  [mesEl, abiertasEl].forEach(el => { el.onchange = () => cargar().catch(e => toast(e.message, 'error')); });
  if (miasEl) miasEl.onchange = () => pintarLista({ mes: mesEl.value, lineas: estado.lineas });
  if ($('#btn-cierre', v)) $('#btn-cierre', v).onclick = async () => {
    const cerrar = !inicial.info.cerradoManual;
    if (!confirm(cerrar ? 'Lo que se pida a partir de ahora irá al pedido del mes que viene. ¿Cerrar?' : '¿Volver a abrir el pedido de este mes?')) return;
    try { await api('cerrarMes', { mes: inicial.info.mesHoy, cerrar }); toast(cerrar ? 'Pedido del mes cerrado 🔒' : 'Pedido reabierto 🔓'); refrescar(); }
    catch (e) { toast(e.message, 'error'); }
  };
  pintarLista(inicial);
}

async function dialogoPedido() {
  let articulos, lista = [], vehiculo = null, info;
  try {
    [articulos, { info }] = await Promise.all([cargarArticulos(), api('listarPedidos')]);
    try { ({ lista, vehiculo } = await elegirVehiculo()); } catch (e) { /* puede pedir sin vehículo */ }
  } catch (e) { return toast(e.message, 'error'); }
  const faltas = vehiculo ? vehiculo.faltan.map(f => ({ articuloId: f.articuloId, cantidad: f.falta })) : [];
  const extra = [];
  if (lista.length > 1 || (esGestion() && lista.length)) {
    extra.push({ nombre: 'vehiculoId', etiqueta: 'Para el vehículo', tipo: 'select', valor: vehiculo ? vehiculo.id : '',
      opciones: (esGestion() ? [{ v: '', t: '— Para el almacén / sin vehículo —' }] : []).concat(lista.map(x => ({ v: x.id, t: x.matricula + (x.conductor ? ' · ' + nombreDe(x.conductor) : '') }))) });
  }
  extra.push({ nombre: 'motivo', etiqueta: 'Comentario (opcional)', tipo: 'text' });
  formularioLineas({
    titulo: '📝 Pedido de ' + nombreMes(info.mesPedido) + (info.fueraPlazo ? ' (fuera de plazo)' : ''),
    ayuda: textoPlazo(info) + '<br>Mientras lo haces verás si hay stock en el almacén. Lo que no haya se pedirá a oficinas.',
    articulos: articulos.filter(a => a.activo !== 'NO'),
    permitirNuevo: true, extra, boton: 'Enviar pedido',
    rellenar: faltas.length ? { texto: '⚡ Rellenar con lo que le falta a mi vehículo', lineas: faltas } : null,
    info: (a, c) => {
      const libre = num(a.disponible);
      if (!c) return `Disponible en almacén: <b>${cant(libre, a.unidad)}</b>`;
      if (libre >= c) return `✅ Hay stock (disponible ${cant(libre, a.unidad)}). Puedes cogerlo y apuntarlo con "Me llevo".`;
      if (libre > 0) return `⚠️ Solo hay ${cant(libre, a.unidad)}: el resto (${cant(red(c - libre), a.unidad)}) se pedirá a oficinas.`;
      return '❌ Sin stock: se pedirá a oficinas.';
    },
    alGuardar: async (lineas, ex) => {
      const r = await api('crearPedido', { lineas, vehiculoId: ex.vehiculoId ?? (vehiculo ? vehiculo.id : ''), motivo: ex.motivo });
      toast(`Pedido enviado ✔ (${r.lineas} artículo${r.lineas > 1 ? 's' : ''} para ${nombreMes(r.mes)}${r.fueraPlazo ? ', fuera de plazo' : ''})`);
      if (['', '#inicio', '#pedidos'].includes(location.hash)) refrescar();
    }
  });
}

function dialogoEntregar(id) {
  const l = estado.lineas.find(x => x.id === id);
  const max = Math.min(l.restante, l.cubierto);
  formulario(`Entregar: ${l.descripcion}`, [
    { nombre: 'cantidad', etiqueta: `Cantidad que entregas (pide ${fmt(l.restante)} ${l.unidad}, hay ${fmt(l.cubierto)} para él)`,
      tipo: 'number', valor: max, requerido: true, extra: 'min="0" step="any" inputmode="decimal"' }
  ], async d => {
    await api('entregarLinea', { id, cantidad: d.cantidad });
    toast(l.matricula ? `Entregado ✔ Ya está en el stock de ${l.matricula}.` : 'Entregado ✔');
    refrescar();
  }, 'Entregar');
}

function dialogoRechazar(id) {
  const l = estado.lineas.find(x => x.id === id);
  formulario(`Rechazar: ${l.descripcion}`, [
    { nombre: 'notas', etiqueta: 'Motivo (se lo diremos al compañero)', requerido: true }
  ], async d => {
    await api('rechazarLinea', { id, notas: d.notas });
    toast('Línea rechazada');
    refrescar();
  }, 'Rechazar');
}

async function anularLinea(id) {
  if (!confirm('¿Anular esta línea de tu pedido?')) return;
  try { await api('cancelarLinea', { id }); toast('Anulada'); refrescar(); } catch (e) { toast(e.message, 'error'); }
}

// ---------- PEDIDO A OFICINAS ----------
async function vistaOficinas(v) {
  if (!esGestion()) throw new Error('Solo almacén y administración pueden ver esta sección.');
  let reponer = true;
  v.innerHTML = `
    <div class="titulo-seccion"><h2>🏢 Pedido a oficinas</h2></div>
    <div id="oficinas-cuerpo"></div>`;
  const cuerpo = $('#oficinas-cuerpo', v);
  const formatos = f => (f.factor > 1 && f.formato ? `≈ ${fmt(Math.ceil(num(f.aPedir) / f.factor - 1e-9))} ${f.formato}` : '');
  const pintar = async () => {
    const d = await api('resumenPedidoOficina', { reponer });
    const filas = d.filas;
    cuerpo.innerHTML = `
      <div class="banner"><span>${textoPlazo(d.info)}</span></div>
      <div class="filtros">
        <label class="check"><input type="checkbox" id="reponer" ${reponer ? 'checked' : ''}> Incluir lo necesario para reponer el mínimo del almacén</label>
      </div>
      <div class="tarjeta">
        <p class="gris"><b>A pedir</b> = lo que piden los compañeros${reponer ? ' + el mínimo del almacén' : ''} − lo que hay en el almacén − lo que ya está pedido y no ha llegado.
          Se redondea al formato de compra. <b>Puedes cambiar cualquier cantidad</b> antes de enviarlo.</p>
        ${tabla(filas, [
          ['Artículo', f => `<b>${esc(f.descripcion)}</b>${f.marca ? ` <span class="gris">${esc(f.marca)}</span>` : ''}${f.nuevo ? ' ' + etiqueta('Nuevo', 'nuevo') : ''}`],
          ['Piden', f => cant(f.piden, f.unidad)],
          ['En almacén', f => f.nuevo ? '—' : cant(f.stock, f.unidad)],
          ['Mínimo', f => f.nuevo ? '—' : fmt(f.minimo)],
          ['En camino', f => f.enCamino ? cant(f.enCamino, f.unidad) : '—'],
          ['A pedir', f => `<div class="a-pedir"><input type="number" min="0" step="any" class="cant-oficina" data-i="${filas.indexOf(f)}" value="${f.aPedir}"> ${esc(f.unidad)}</div>
            <small class="gris formato-${filas.indexOf(f)}">${esc(formatos(f))}</small>`]
        ], 'No hay nada pendiente de pedir. 🎉')}
        ${filas.length ? `<div class="acciones">
          <button class="btn sec" id="copiar">📋 Copiar para enviar</button>
          <button class="btn sec" id="imprimir">🖨️ Imprimir / PDF</button>
          <button class="btn" id="marcar">✔ Marcar como pedido</button></div>` : ''}
      </div>
      <div class="tarjeta"><h3>Pedidos enviados a oficinas</h3>
        ${tabla(d.historial, [
          ['Fecha', p => esc(p.fecha)],
          ['Mes', p => esc(nombreMes(p.mes))],
          ['Líneas', p => p.lineas],
          ['Hizo', p => esc(p.nombre)],
          ['Estado', p => etiqueta({ PEDIDO: 'Pedido', PARCIAL: 'Llegó en parte', RECIBIDO: 'Recibido' }[p.estado] || p.estado, { PEDIDO: 'pedida', PARCIAL: 'aviso', RECIBIDO: 'ok' }[p.estado])],
          ['', () => '<a href="#recepcion">Ver recepción →</a>']
        ], 'Aún no se ha hecho ningún pedido a oficinas.')}</div>`;
    $('#reponer', cuerpo).onchange = e => { reponer = e.target.checked; pintar().catch(err => toast(err.message, 'error')); };
    cuerpo.querySelectorAll('.cant-oficina').forEach(inp => {
      inp.oninput = () => {
        const f = filas[inp.dataset.i];
        f.aPedir = num(inp.value);
        const s = cuerpo.querySelector('.formato-' + inp.dataset.i);
        if (s) s.textContent = formatos(f);
      };
    });
    const lineas = () => filas.filter(f => num(f.aPedir) > 0);
    const texto = () => `Pedido ${CONFIG.NOMBRE} · ${nombreMes(d.info.mesHoy)}\n\n` + lineas().map(f => {
      const enFormato = f.factor > 1 && f.formato && Number.isInteger(red(f.aPedir / f.factor))
        ? `${fmt(f.aPedir / f.factor)} ${f.formato} (${fmt(f.aPedir)} ${f.unidad})` : `${fmt(f.aPedir)} ${f.unidad}`;
      return `- ${f.descripcion}${f.marca ? ' (' + f.marca + ')' : ''}: ${enFormato}`;
    }).join('\n');
    if ($('#copiar', cuerpo)) {
      $('#copiar', cuerpo).onclick = async () => {
        if (!lineas().length) return toast('No hay ninguna cantidad para pedir.', 'error');
        try { await navigator.clipboard.writeText(texto()); toast('Copiado ✔ Pégalo en un correo a oficinas.'); }
        catch (e) { abrirModal('Copia este texto', `<textarea rows="14" style="width:100%">${esc(texto())}</textarea>`); }
      };
      $('#imprimir', cuerpo).onclick = () => imprimirPedido(d.info.mesHoy, lineas());
      $('#marcar', cuerpo).onclick = async () => {
        const ls = lineas();
        if (!ls.length) return toast('No hay ninguna cantidad para pedir.', 'error');
        if (!confirm(`¿Has enviado el pedido a oficinas? Se registrarán ${ls.length} línea(s) y se avisará a los compañeros.`)) return;
        try {
          await api('crearPedidoOficina', { mes: d.info.mesHoy, lineas: ls.map(f => ({ articuloId: f.articuloId, descripcion: f.descripcion, unidad: f.unidad, cantidad: f.aPedir })) });
          toast('Pedido a oficinas registrado ✔');
          refrescar();
        } catch (e) { toast(e.message, 'error'); }
      };
    }
  };
  await pintar();
}

function imprimirPedido(mes, lineas) {
  const html = `<html><head><meta charset="utf-8"><title>Pedido ${esc(nombreMes(mes))}</title>
    <style>body{font-family:system-ui,sans-serif;padding:24px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:6px 8px;text-align:left}th{background:#eee}</style></head>
    <body><h2>Pedido ${esc(CONFIG.NOMBRE)} · ${esc(nombreMes(mes))}</h2><p>Fecha: ${new Date().toLocaleDateString('es-ES')}</p>
    <table><tr><th>Artículo</th><th>Marca</th><th>Cantidad</th><th>Formato</th></tr>
    ${lineas.map(f => `<tr><td>${esc(f.descripcion)}</td><td>${esc(f.marca || '')}</td><td>${fmt(f.aPedir)} ${esc(f.unidad)}</td>
      <td>${f.factor > 1 && f.formato ? fmt(Math.ceil(f.aPedir / f.factor - 1e-9)) + ' ' + esc(f.formato) : ''}</td></tr>`).join('')}
    </table></body></html>`;
  const marco = document.createElement('iframe');
  marco.style.cssText = 'position:fixed;width:0;height:0;border:0';
  document.body.appendChild(marco);
  marco.contentDocument.write(html);
  marco.contentDocument.close();
  setTimeout(() => { marco.contentWindow.print(); setTimeout(() => marco.remove(), 1000); }, 200);
}

// ---------- RECEPCIÓN DE MERCANCÍA ----------
async function vistaRecepcion(v, mesParam) {
  const mes = /^\d{4}-\d{2}$/.test(mesParam || '') ? mesParam : mesActual();
  const [d] = await Promise.all([api('resumenRecepcion', { mes }), cargarArticulos()]);
  const t = d.totales;
  const gestion = esGestion();
  estado.recepcion = d;
  v.innerHTML = `
    <div class="titulo-seccion">
      <h2>📬 Recepción de mercancía</h2>
      ${gestion ? '<button class="btn" onclick="dialogoRecepcion()">Entrada sin pedido</button>' : ''}
    </div>
    <div class="filtros"><label>Mes <input type="month" id="mes-rec" value="${d.mes}"></label></div>
    <div class="cifras">
      <div class="cifra"><b>${t.lineas}</b><span>Líneas pedidas</span></div>
      <div class="cifra ok"><b>${t.completas}</b><span>Han llegado</span></div>
      <div class="cifra aviso"><b>${t.parciales}</b><span>Llegaron a medias</span></div>
      <div class="cifra mal"><b>${t.sinLlegar}</b><span>Sin llegar</span></div>
    </div>
    ${d.pedidos.length ? '' : '<div class="tarjeta"><p class="vacio">No hay pedidos a oficinas en este mes.</p></div>'}
    ${d.pedidos.map(p => `
      <div class="tarjeta">
        <div class="titulo-seccion"><h3>Pedido del ${esc(p.fecha.slice(0, 10))}${p.anterior ? ` <small class="gris">(de ${esc(nombreMes(p.mes))}, aún sin completar)</small>` : ''}</h3>
          ${etiqueta({ PEDIDO: 'Esperando', PARCIAL: 'Llegó en parte', RECIBIDO: 'Completo' }[p.estado] || p.estado, { PEDIDO: 'pedida', PARCIAL: 'aviso', RECIBIDO: 'ok' }[p.estado])}</div>
        ${tabla(p.lineas, [
          ['Artículo', l => esc(l.descripcion) + (l.articuloId ? '' : ' ' + etiqueta('Nuevo', 'nuevo'))],
          ['Pedido', l => cant(l.cantidad, l.unidad)],
          ['Llegado', l => cant(l.recibido, l.unidad)],
          ['Diferencia', l => l.diferencia < 0 ? `<b class="rojo">${fmt(l.diferencia)}</b>` : l.diferencia > 0 ? `<b>+${fmt(l.diferencia)}</b>` : '✔'],
          ['', l => gestion && l.diferencia < 0 ? `<button class="btn peq" onclick="dialogoRecepcion('${l.id}')">Recepcionar</button>` : '']
        ])}
      </div>`).join('')}
    <div class="tarjeta"><h3>Todo lo que ha entrado en ${esc(nombreMes(d.mes))}</h3>
      ${tabla(d.recepciones, [
        ['Fecha', r => esc(r.fecha)],
        ['Material', r => esc(r.descripcion)],
        ['Cantidad', r => fmt(r.cantidad)],
        ['Albarán', r => esc(r.albaran)],
        ['Origen', r => r.lineaOficinaId ? 'Pedido a oficinas' : '<span class="gris">Sin pedido</span>'],
        ['Recibió', r => esc(r.nombre)],
        ['Notas', r => esc(r.notas)]
      ], 'No ha entrado nada este mes.')}
    </div>`;
  $('#mes-rec', v).onchange = e => { location.hash = 'recepcion/' + (e.target.value || mesActual()); };
}

function dialogoRecepcion(lineaOficinaId) {
  let linea = null;
  if (lineaOficinaId) estado.recepcion.pedidos.forEach(p => p.lineas.forEach(l => { if (l.id === lineaOficinaId) linea = l; }));
  const a = linea && linea.articuloId ? (estado.articulos || []).find(x => x.id === linea.articuloId) : null;
  const nuevo = !linea || !linea.articuloId;
  const arts = (estado.articulos || []).filter(x => x.activo !== 'NO').sort((x, y) => x.descripcion.localeCompare(y.descripcion));
  const campos = [
    ...(!linea ? [{ nombre: 'articuloId', etiqueta: 'Material', tipo: 'select', valor: '',
      opciones: [{ v: '', t: '➕ Material nuevo / no está en el almacén' }].concat(arts.map(x => ({ v: x.id, t: nombreArticulo(x) }))) },
      { nombre: 'descripcion', etiqueta: 'Descripción del material nuevo', requerido: true }] : []),
    { nombre: 'cantidad', etiqueta: linea ? `Cantidad que ha llegado (pedido ${fmt(linea.cantidad)}, ya llegado ${fmt(linea.recibido)} ${linea.unidad})` : 'Cantidad que ha llegado',
      tipo: 'number', valor: linea ? red(Math.max(0, num(linea.cantidad) - num(linea.recibido))) : '', requerido: true, extra: 'min="0" step="any" inputmode="decimal"' },
    ...(a && a.formato && num(a.factor) > 1 ? [{ nombre: 'factor', etiqueta: 'En', tipo: 'select', valor: '1',
      opciones: [{ v: '1', t: a.unidad }, { v: String(num(a.factor)), t: `${a.formato} (${fmt(a.factor)} ${a.unidad})` }] }] : []),
    { nombre: 'albaran', etiqueta: 'Nº de albarán' },
    ...(nuevo ? [
      { nombre: 'tipo', etiqueta: 'Tipo', tipo: 'select', valor: 'MERCANCIA', opciones: [{ v: 'MERCANCIA', t: '🧴 Mercancía' }, { v: 'HERRAMIENTA', t: '🧰 Herramienta' }] },
      { nombre: 'unidad', etiqueta: 'Unidad', tipo: 'select', valor: linea ? linea.unidad : 'ud', opciones: UNIDADES.map(u => ({ v: u, t: u })) },
      { nombre: 'marca', etiqueta: 'Marca' },
      { nombre: 'servicio', etiqueta: 'Líneas de servicio (opcional)', tipo: 'checks', valor: '', opciones: opcionesLineas('') }
    ] : []),
    { nombre: 'notas', etiqueta: 'Notas (roto, distinto a lo pedido…)', tipo: 'textarea' }
  ];
  const f = formulario(linea ? `Recepcionar: ${linea.descripcion}` : 'Entrada sin pedido', campos, async d => {
    d.cantidad = red(num(d.cantidad) * (num(d.factor) || 1));
    if (linea) d.lineaOficinaId = linea.id;
    if (d.articuloId) delete d.descripcion;
    await api('registrarRecepcion', d);
    toast('Recepción registrada ✔ El stock se ha actualizado y se ha avisado a quien lo esperaba.');
    refrescar();
  }, 'Registrar');
  if (!linea) {
    const cambiar = () => {
      const esNuevo = !f.elements.articuloId.value;
      ['descripcion', 'tipo', 'unidad', 'marca', 'servicio'].forEach(n => mostrarCampo(f, n, esNuevo));
    };
    f.elements.articuloId.onchange = cambiar;
    cambiar();
  }
}

// ---------- USUARIOS (solo administrador) ----------
async function vistaUsuarios(v) {
  if (!esAdmin()) throw new Error('Solo el administrador puede ver esta sección.');
  const lista = await api('listarUsuarios');
  v.innerHTML = `
    <div class="titulo-seccion"><h2>Usuarios</h2><button class="btn" onclick="formUsuario()">+ Nuevo usuario</button></div>
    <div class="tarjeta">
      ${tabla(lista, [
        ['Usuario', u => `<b>${esc(u.usuario)}</b>`],
        ['Nombre', u => esc(u.nombre)],
        ['Correo', u => esc(u.email)],
        ['Rol', u => esc(ROLES[u.rol] || u.rol)],
        ['Estado', u => u.activo === 'SI' ? etiqueta('Activo', 'ok') : etiqueta('Inactivo', 'gris')],
        ['', u => `<div class="botonera">
          <button class="btn sec peq" onclick="formUsuario(${esc(JSON.stringify(u))})">Editar</button>
          <button class="btn sec peq" onclick="restablecerClave('${esc(u.usuario)}')">🔑 Restablecer clave</button></div>`]
      ])}
    </div>
    <div class="tarjeta ayuda">
      <b>Roles:</b> <b>Administrador</b> puede hacer todo. <b>Almacén</b> gestiona stock, pedidos, pedido a oficinas, recepciones y ve todos los vehículos.
      <b>Conductor</b> ve solo su vehículo, apunta km, lo que se lleva, lo que gasta y hace su pedido mensual.
      Para que un conductor vea su vehículo, asígnalo como <i>conductor habitual</i> en el vehículo.
    </div>`;
}

function formUsuario(u) {
  const nuevo = !u;
  u = u || {};
  formulario(nuevo ? 'Nuevo usuario' : 'Editar usuario', [
    { nombre: 'usuario', etiqueta: 'Usuario (para entrar)', valor: u.usuario, requerido: true,
      extra: nuevo ? 'autocapitalize="none"' : 'readonly', ayuda: nuevo ? 'Sin espacios ni tildes. Ej.: jgarcia' : '' },
    { nombre: 'nombre', etiqueta: 'Nombre y apellidos', valor: u.nombre, requerido: true },
    { nombre: 'email', etiqueta: 'Correo', tipo: 'email', valor: u.email, ayuda: 'Para avisos y para recuperar la contraseña.' },
    { nombre: 'rol', etiqueta: 'Rol', tipo: 'select', valor: u.rol || 'usuario',
      opciones: Object.keys(ROLES).map(r => ({ v: r, t: ROLES[r] })) },
    { nombre: 'activo', etiqueta: 'Estado', tipo: 'select', valor: u.activo || 'SI', opciones: [{ v: 'SI', t: 'Activo' }, { v: 'NO', t: 'Inactivo (no puede entrar)' }] }
  ], async d => {
    const r = await api('guardarUsuario', d);
    estado.nombres[r.usuario] = d.nombre;
    localStorage.setItem('nombres', JSON.stringify(estado.nombres));
    refrescar();
    if (r.claveTemporal) setTimeout(() => mostrarClaveTemporal(r.usuario, r.claveTemporal, d.email), 50);
    else toast('Usuario guardado ✔');
  });
}

async function restablecerClave(usuario) {
  if (!confirm(`¿Poner una contraseña temporal nueva a "${usuario}"? Su contraseña actual dejará de funcionar.`)) return;
  try {
    const r = await api('restablecerClaveUsuario', { usuario });
    mostrarClaveTemporal(r.usuario, r.claveTemporal, true);
  } catch (e) { toast(e.message, 'error'); }
}

function mostrarClaveTemporal(usuario, clave, conCorreo) {
  abrirModal('Contraseña temporal', `
    <p>Pásale estos datos a la persona. Al entrar, la web le pedirá que cree su propia contraseña.</p>
    <div class="clave-temporal">Usuario: <b>${esc(usuario)}</b><br>Contraseña: <b>${esc(clave)}</b></div>
    ${conCorreo ? '<p class="gris">Si tiene correo configurado, también se la hemos enviado.</p>' : ''}
    <div class="acciones"><button class="btn" onclick="cerrarModal()">Entendido</button></div>`);
}

// ---------- ⚙️ ADMINISTRACIÓN (solo administrador) ----------
// Desde aquí se puede corregir cualquier dato. Todo queda guardado en el "Registro".
const OPC = {
  siNo: [{ v: 'SI', t: 'Sí' }, { v: 'NO', t: 'No' }],
  tipo: [{ v: 'MERCANCIA', t: '🧴 Mercancía' }, { v: 'HERRAMIENTA', t: '🧰 Herramienta' }],
  unidad: UNIDADES.map(u => ({ v: u, t: u })),
  rol: Object.keys(ROLES).map(r => ({ v: r, t: ROLES[r] })),
  estadoVehiculo: [{ v: 'ACTIVO', t: 'Activo' }, { v: 'TALLER', t: 'En taller' }, { v: 'BAJA', t: 'De baja' }],
  estadoHerramienta: [{ v: 'OK', t: 'OK' }, { v: 'REVISAR', t: 'Revisar' }, { v: 'DAÑADA', t: 'Dañada' }, { v: 'PERDIDA', t: 'Perdida' }],
  estadoLinea: Object.keys(ESTADO_LINEA).map(k => ({ v: k, t: ESTADO_LINEA[k][0] })),
  estadoOficina: [{ v: 'PEDIDO', t: 'Pedido (esperando)' }, { v: 'PARCIAL', t: 'Llegó en parte' }, { v: 'RECIBIDO', t: 'Recibido' }, { v: 'CERRADO', t: 'Cerrado (no llegará más)' }]
};
const conValor = (opciones, valor) => (valor && !opciones.some(o => o.v === valor) ? opciones.concat([{ v: valor, t: valor }]) : opciones);

const ADMIN = {
  articulos: {
    titulo: '📦 Artículos', tabla: 'Articulos', borrar: '🗑️', nuevo: ['+ Nuevo artículo', () => formArticulo()],
    columnas: [
      ['', a => tipoIcono(a.tipo)],
      ['Artículo', a => `<b>${esc(a.descripcion)}</b> ${esc(a.marca)}` + (a.codigo ? `<br><small class="gris">${esc(a.codigo)}</small>` : '')],
      ['Unidad / formato', a => esc(a.unidad) + (a.formato ? `<br><small class="gris">${esc(a.formato)} de ${fmt(a.factor)} ${esc(a.unidad)}</small>` : '')],
      ['Líneas', a => esc(nombresLineas(a.servicio))],
      ['Almacén', a => cant(a.stock, a.unidad)],
      ['Mín.', a => fmt(a.stockMinimo)],
      ['Activo', a => a.activo === 'NO' ? etiqueta('No', 'gris') : 'Sí']
    ],
    campos: a => [
      { nombre: 'descripcion', etiqueta: 'Descripción', valor: a.descripcion, requerido: true },
      { nombre: 'codigo', etiqueta: 'Código / referencia', valor: a.codigo },
      { nombre: 'tipo', etiqueta: 'Tipo', tipo: 'select', valor: a.tipo || 'MERCANCIA', opciones: OPC.tipo },
      { nombre: 'servicio', etiqueta: 'Líneas de servicio', tipo: 'checks', valor: a.servicio, opciones: opcionesLineas(a.servicio) },
      { nombre: 'marca', etiqueta: 'Marca', valor: a.marca },
      { nombre: 'categoria', etiqueta: 'Categoría', valor: a.categoria },
      { nombre: 'unidad', etiqueta: 'Unidad', tipo: 'select', valor: a.unidad || 'ud', opciones: conValor(OPC.unidad, a.unidad) },
      { nombre: 'formato', etiqueta: 'Formato de compra (pack, caja, garrafa…)', valor: a.formato },
      { nombre: 'factor', etiqueta: 'Contenido de cada formato', tipo: 'number', valor: a.factor, extra: 'min="0" step="any"' },
      { nombre: 'stock', etiqueta: 'Stock en almacén', tipo: 'number', valor: a.stock, extra: 'min="0" step="any"', ayuda: 'Si lo cambias, queda registrado como "Ajuste del administrador".' },
      { nombre: 'stockMinimo', etiqueta: 'Stock mínimo', tipo: 'number', valor: a.stockMinimo, extra: 'min="0" step="any"' },
      { nombre: 'ubicacion', etiqueta: 'Ubicación', valor: a.ubicacion },
      { nombre: 'activo', etiqueta: 'Activo', tipo: 'select', valor: a.activo || 'SI', opciones: OPC.siNo }
    ],
    confirmar: 'Solo se puede borrar si no tiene stock en ningún sitio. ¿Borrar el artículo?'
  },
  vehiculos: {
    titulo: '🚙 Vehículos', tabla: 'Vehiculos', borrar: '🗑️', nuevo: ['+ Nuevo vehículo', () => formVehiculo()],
    columnas: [
      ['Matrícula', x => `<span class="matricula">${esc(x.matricula)}</span>`],
      ['Vehículo', x => `${esc(x.marca)} ${esc(x.modelo)}`],
      ['Líneas', x => esc(nombresLineas(x.servicio) || '—')],
      ['Conductor', x => esc(x.nombreConductor || '—')],
      ['Km', x => fmt(x.kmActuales)],
      ['Estado', x => esc(x.estado)]
    ],
    campos: x => [
      { nombre: 'matricula', etiqueta: 'Matrícula', valor: x.matricula, requerido: true },
      { nombre: 'marca', etiqueta: 'Marca', valor: x.marca },
      { nombre: 'modelo', etiqueta: 'Modelo', valor: x.modelo },
      { nombre: 'servicio', etiqueta: 'Líneas de servicio', tipo: 'checks', valor: x.servicio, opciones: opcionesLineas(x.servicio) },
      { nombre: 'conductor', etiqueta: 'Conductor habitual', tipo: 'select', valor: x.conductor, opciones: opcionesUsuarios() },
      { nombre: 'kmActuales', etiqueta: 'Km actuales', tipo: 'number', valor: x.kmActuales, ayuda: 'Puedes poner menos km para corregir un error.' },
      { nombre: 'empresaRenting', etiqueta: 'Empresa de renting', valor: x.empresaRenting },
      { nombre: 'numContrato', etiqueta: 'Nº de contrato', valor: x.numContrato },
      { nombre: 'finContrato', etiqueta: 'Fin del contrato', tipo: 'date', valor: x.finContrato },
      { nombre: 'kmContratados', etiqueta: 'Km contratados', tipo: 'number', valor: x.kmContratados },
      { nombre: 'estado', etiqueta: 'Estado', tipo: 'select', valor: x.estado || 'ACTIVO', opciones: OPC.estadoVehiculo },
      { nombre: 'notas', etiqueta: 'Notas', tipo: 'textarea', valor: x.notas }
    ],
    confirmar: 'Se borrará el vehículo con sus revisiones (el historial de movimientos se conserva). Solo se puede si no lleva material. ¿Borrar?'
  },
  usuarios: {
    titulo: '👥 Usuarios y contraseñas', tabla: 'Usuarios', clave: 'usuario', borrar: 'Desactivar', nuevo: ['+ Nuevo usuario', () => formUsuario()],
    columnas: [
      ['Usuario', x => `<b>${esc(x.usuario)}</b>`],
      ['Nombre', x => esc(x.nombre)],
      ['Correo', x => esc(x.email)],
      ['Rol', x => esc(ROLES[x.rol] || x.rol)],
      ['Activo', x => x.activo === 'SI' ? etiqueta('Sí', 'ok') : etiqueta('No', 'gris')]
    ],
    campos: x => [
      { nombre: 'nombre', etiqueta: 'Nombre y apellidos', valor: x.nombre, requerido: true },
      { nombre: 'email', etiqueta: 'Correo', tipo: 'email', valor: x.email },
      { nombre: 'rol', etiqueta: 'Rol', tipo: 'select', valor: x.rol, opciones: OPC.rol },
      { nombre: 'activo', etiqueta: 'Activo (puede entrar)', tipo: 'select', valor: x.activo, opciones: OPC.siNo },
      { nombre: 'nuevaClave', etiqueta: 'Nueva contraseña', tipo: 'password', extra: 'autocomplete="new-password"', ayuda: 'Déjalo vacío para no cambiarla. Mínimo 8 caracteres.' },
      { nombre: 'obligarCambio', etiqueta: 'Que la cambie la próxima vez que entre', tipo: 'checkbox' }
    ],
    especiales: ['nuevaClave', 'obligarCambio'],
    confirmar: 'El usuario no podrá entrar (se conserva su historial). ¿Desactivar?'
  },
  pedidos: {
    titulo: '🛒 Pedidos de compañeros', tabla: 'Solicitudes', borrar: '🗑️', nuevo: ['+ Pedido en nombre del almacén', () => dialogoPedido()],
    columnas: [
      ['Fecha', l => esc(l.fecha.slice(0, 10)) + `<br><small class="gris">mes ${esc(l.mes)}${l.fueraPlazo === 'SI' ? ' · fuera de plazo' : ''}</small>`],
      ['Quién', l => esc(l.nombre) + (l.matricula ? `<br><small class="gris">${esc(l.matricula)}</small>` : '')],
      ['Material', l => esc(l.descripcion) + (l.articuloId ? '' : ' ' + etiqueta('Nuevo', 'nuevo'))],
      ['Pide', l => cant(l.cantidad, l.unidad)],
      ['Entregado', l => cant(l.entregado || 0, l.unidad)],
      ['Estado', l => etiquetaLinea(l.estado)]
    ],
    campos: l => [
      ...(l.articuloId ? [] : [{ nombre: 'descripcion', etiqueta: 'Descripción', valor: l.descripcion }, { nombre: 'unidad', etiqueta: 'Unidad', tipo: 'select', valor: l.unidad, opciones: conValor(OPC.unidad, l.unidad) }]),
      { nombre: 'cantidad', etiqueta: 'Cantidad pedida', tipo: 'number', valor: l.cantidad, extra: 'min="0" step="any"' },
      { nombre: 'entregado', etiqueta: 'Cantidad entregada', tipo: 'number', valor: l.entregado || 0, extra: 'min="0" step="any"', ayuda: 'Solo corrige el dato del pedido; no mueve stock.' },
      { nombre: 'estado', etiqueta: 'Estado', tipo: 'select', valor: l.estado, opciones: OPC.estadoLinea },
      { nombre: 'mes', etiqueta: 'Mes del pedido (AAAA-MM)', valor: l.mes },
      { nombre: 'fueraPlazo', etiqueta: 'Fuera de plazo', tipo: 'select', valor: l.fueraPlazo || 'NO', opciones: OPC.siNo },
      { nombre: 'vehiculoId', etiqueta: 'Vehículo', tipo: 'select', valor: l.vehiculoId, opciones: [{ v: '', t: '— Sin vehículo —' }].concat((estado.vehiculos || []).map(x => ({ v: x.id, t: x.matricula }))) },
      { nombre: 'notas', etiqueta: 'Notas', valor: l.notas }
    ],
    confirmar: '¿Borrar esta línea de pedido?'
  },
  oficinas: {
    titulo: '🏢 Pedidos a oficinas', tabla: 'PedidosOficina', borrar: '🗑️',
    columnas: [
      ['Fecha', p => esc(p.fecha)], ['Mes', p => esc(p.mes)], ['Hizo', p => esc(p.nombre)],
      ['Estado', p => esc(p.estado)], ['Notas', p => esc(p.notas)]
    ],
    campos: p => [
      { nombre: 'mes', etiqueta: 'Mes (AAAA-MM)', valor: p.mes },
      { nombre: 'estado', etiqueta: 'Estado', tipo: 'select', valor: p.estado, opciones: OPC.estadoOficina },
      { nombre: 'notas', etiqueta: 'Notas', valor: p.notas }
    ],
    confirmar: 'Se borrará el pedido y sus líneas; las peticiones de los compañeros volverán a "Pendiente". ¿Borrar?'
  },
  lineasOficina: {
    titulo: '📋 Líneas a oficinas', tabla: 'LineasOficina', borrar: '🗑️',
    columnas: [
      ['Pedido', l => esc(l.fechaPedido) + `<br><small class="gris">${esc(l.mesPedido)}</small>`],
      ['Artículo', l => esc(l.descripcion)],
      ['Pedido', l => cant(l.cantidad, l.unidad)],
      ['Recibido', l => cant(l.recibido, l.unidad)]
    ],
    campos: l => [
      { nombre: 'descripcion', etiqueta: 'Descripción', valor: l.descripcion },
      { nombre: 'unidad', etiqueta: 'Unidad', tipo: 'select', valor: l.unidad, opciones: conValor(OPC.unidad, l.unidad) },
      { nombre: 'cantidad', etiqueta: 'Cantidad pedida', tipo: 'number', valor: l.cantidad, extra: 'min="0" step="any"' },
      { nombre: 'recibido', etiqueta: 'Cantidad recibida', tipo: 'number', valor: l.recibido, extra: 'min="0" step="any"', ayuda: 'Solo corrige el dato; para el stock usa Recepción o Artículos.' }
    ],
    confirmar: '¿Borrar esta línea del pedido a oficinas?'
  },
  recepciones: {
    titulo: '📬 Recepciones', tabla: 'Recepciones', nuevo: ['+ Entrada sin pedido', async () => { await cargarArticulos(); dialogoRecepcion(); }],
    columnas: [
      ['Fecha', r => esc(r.fecha)], ['Material', r => esc(r.descripcion)], ['Cantidad', r => fmt(r.cantidad)],
      ['Albarán', r => esc(r.albaran)], ['Recibió', r => esc(r.nombre)], ['Notas', r => esc(r.notas)]
    ],
    campos: r => [
      { nombre: 'albaran', etiqueta: 'Nº de albarán', valor: r.albaran },
      { nombre: 'notas', etiqueta: 'Notas', tipo: 'textarea', valor: r.notas }
    ]
  },
  movimientos: {
    titulo: '🔄 Movimientos', tabla: 'Movimientos', borrar: 'Anular',
    puedeBorrar: m => m.tipo !== 'ANULACION' && !String(m.motivo).startsWith('[ANULADO]'),
    columnas: [
      ['Fecha', m => esc(m.fecha)],
      ['Tipo', m => etiqueta(...(TIPOS_MOVIMIENTO[m.tipo] || [m.tipo]))],
      ['Artículo', m => esc(m.descripcionArticulo)],
      ['Cantidad', m => cant(m.cantidad, m.unidadArticulo)],
      ['De → a', m => `${esc(m.origenTxt)} → ${esc(m.destinoTxt)}`],
      ['Quién', m => esc(m.nombre)],
      ['Motivo', m => esc(m.motivo)]
    ],
    confirmar: 'Se deshará el efecto de este movimiento en el stock (queda registrado como anulación). ¿Anular?'
  },
  revisiones: {
    titulo: '🔧 Revisiones', tabla: 'Revisiones', borrar: '🗑️',
    columnas: [
      ['Vehículo', r => esc(r.matricula)], ['Revisión', r => esc(r.tipo)], ['Cada', r => fmt(r.intervaloKm) + ' km'],
      ['Última', r => fmt(r.ultimaKm) + ' km' + (r.ultimaFecha ? `<br><small class="gris">${esc(r.ultimaFecha)}</small>` : '')]
    ],
    campos: r => [
      { nombre: 'tipo', etiqueta: 'Revisión', valor: r.tipo, requerido: true },
      { nombre: 'intervaloKm', etiqueta: 'Cada cuántos km', tipo: 'number', valor: r.intervaloKm },
      { nombre: 'ultimaKm', etiqueta: 'Km de la última vez', tipo: 'number', valor: r.ultimaKm },
      { nombre: 'ultimaFecha', etiqueta: 'Fecha de la última vez', tipo: 'date', valor: r.ultimaFecha },
      { nombre: 'notas', etiqueta: 'Notas', valor: r.notas }
    ],
    confirmar: '¿Borrar esta revisión?'
  },
  registro: {
    titulo: '📜 Registro de cambios', tabla: 'Registro', clave: 'fecha',
    columnas: [
      ['Fecha', r => esc(r.fecha)], ['Quién', r => esc(r.nombre)], ['Dónde', r => esc(r.tabla)], ['Registro', r => esc(r.registro)],
      ['Acción', r => etiqueta(r.accion, 'gris')],
      ['Antes', r => `<small class="registro-json">${esc(r.antes)}</small>`],
      ['Después', r => `<small class="registro-json">${esc(r.despues)}</small>`]
    ]
  }
};
const PESTANAS_ADMIN = [['stock', '🚐 Stock de vehículos'], ['lineas', '🏷️ Líneas de servicio'], ['articulos', '📦 Artículos'], ['dotacion', '🧾 Dotación'], ['vehiculos', '🚙 Vehículos'], ['usuarios', '👥 Usuarios'],
  ['pedidos', '🛒 Pedidos'], ['oficinas', '🏢 Oficinas'], ['lineasOficina', '📋 Líneas oficinas'], ['recepciones', '📬 Recepciones'],
  ['movimientos', '🔄 Movimientos'], ['revisiones', '🔧 Revisiones'], ['ajustes', '🛠️ Ajustes'], ['registro', '📜 Registro']];

async function vistaAdmin(v, pestana) {
  if (!esAdmin()) throw new Error('Solo el administrador puede ver esta sección.');
  const p = PESTANAS_ADMIN.some(x => x[0] === pestana) ? pestana : 'stock';
  v.innerHTML = `
    <div class="titulo-seccion"><h2>⚙️ Administración</h2></div>
    <p class="gris">Aquí puedes corregir cualquier dato. Todos los cambios quedan guardados en el <a href="#admin/registro">📜 Registro</a>.</p>
    <div class="pestanas pestanas-scroll">${PESTANAS_ADMIN.map(x => `<a href="#admin/${x[0]}" class="${x[0] === p ? 'activo' : ''}">${x[1]}</a>`).join('')}</div>
    <div id="admin-cuerpo"></div>`;
  const c = $('#admin-cuerpo', v);
  if (p === 'stock') return adminStock(c);
  if (p === 'ajustes') return adminAjustesVista(c);
  if (p === 'dotacion') return pintarDotacion(c);
  if (p === 'lineas') return adminLineas(c);
  const conf = ADMIN[p];
  const [filas] = await Promise.all([api('adminListar', { tabla: conf.tabla }), p === 'pedidos' ? cargarVehiculos() : null]);
  estado.admin = { conf, filas };
  const clave = conf.clave || 'id';
  c.innerHTML = `
    <div class="filtros"><input type="search" id="buscar-admin" placeholder="🔍 Buscar en ${esc(conf.titulo.replace(/^\S+\s/, '').toLowerCase())}…">
      <span class="gris">${filas.length} registro(s)${filas.length >= 500 ? ' (se muestran los 500 más recientes)' : ''}</span>
      ${conf.nuevo ? `<button class="btn" id="admin-nuevo">${esc(conf.nuevo[0])}</button>` : ''}</div>
    <div class="tarjeta" id="tabla-admin"></div>`;
  const pintar = () => {
    const q = $('#buscar-admin', c).value.toLowerCase();
    const lista = q ? filas.filter(f => JSON.stringify(f).toLowerCase().includes(q)) : filas;
    const acciones = [];
    if (conf.campos) acciones.push(f => `<button class="btn sec peq" onclick="adminEditar('${esc(f[clave])}')">✏️ Editar</button>`);
    if (conf.borrar) acciones.push(f => (!conf.puedeBorrar || conf.puedeBorrar(f)) ? `<button class="btn sec peq peligro-texto" onclick="adminBorrarFila('${esc(f[clave])}')">${esc(conf.borrar)}</button>` : '');
    $('#tabla-admin', c).innerHTML = tabla(lista, conf.columnas.concat(acciones.length ? [['', f => `<div class="botonera">${acciones.map(a => a(f)).join('')}</div>`]] : []), 'No hay nada.');
  };
  $('#buscar-admin', c).oninput = pintar;
  if (conf.nuevo) $('#admin-nuevo', c).onclick = () => conf.nuevo[1]();
  pintar();
}

function adminEditar(id) {
  const { conf, filas } = estado.admin;
  const fila = filas.find(f => String(f[conf.clave || 'id']) === String(id));
  const campos = conf.campos(fila);
  formulario('Editar · ' + conf.titulo.replace(/^\S+\s/, ''), campos, async d => {
    const especiales = conf.especiales || [];
    const cambios = {};
    Object.keys(d).forEach(k => { if (!especiales.includes(k)) cambios[k] = d[k]; });
    await api('adminGuardar', { tabla: conf.tabla, id, cambios, nuevaClave: d.nuevaClave, obligarCambio: d.obligarCambio === true });
    if (conf.tabla === 'Usuarios') { estado.nombres[id] = d.nombre; localStorage.setItem('nombres', JSON.stringify(estado.nombres)); }
    toast('Guardado ✔');
    refrescar();
  });
}

async function adminBorrarFila(id) {
  const { conf } = estado.admin;
  if (!confirm(conf.confirmar || '¿Seguro?')) return;
  try {
    toast(await api('adminBorrar', { tabla: conf.tabla, id }) || 'Hecho ✔');
    refrescar();
  } catch (e) { toast(e.message, 'error'); }
}

// --- Stock de vehículos: cargar o corregir lo que lleva cada coche ---
async function adminStock(c) {
  const [vehiculos, articulos] = await Promise.all([cargarVehiculos(), cargarArticulos()]);
  if (!vehiculos.length) { c.innerHTML = '<p class="vacio">No hay vehículos. Créalos en 🚐 Vehículos.</p>'; return; }
  if (!vehiculos.some(x => x.id === estado.adminVehiculo)) estado.adminVehiculo = vehiculos[0].id;
  const x = vehiculos.find(y => y.id === estado.adminVehiculo);
  c.innerHTML = `
    <div class="filtros">
      <label>Vehículo <select id="adm-veh">${vehiculos.map(y => `<option value="${y.id}" ${y.id === x.id ? 'selected' : ''}>${esc(y.matricula)} · ${esc(nombreDe(y.conductor) || 'sin conductor')}</option>`).join('')}</select></label>
      <button class="btn" id="adm-fijar">✏️ Cargar / corregir lo que lleva</button>
    </div>
    <div class="tarjeta">
      <p class="gris">Lo que escribas aquí <b>no toca el stock del almacén</b>: sirve para cargar lo que ya llevan los coches o corregir errores.
        Queda registrado como "Ajuste del administrador".</p>
      ${tabla(x.carga, [
        ['', r => tipoIcono(r.tipo)],
        ['Artículo', r => esc(nombreArticulo(r))],
        ['Lleva', r => `<b>${cant(r.cantidad, r.unidad)}</b>`],
        ['Dotación', r => r.debe ? cant(r.debe, r.unidad) + (r.falta ? ` <b class="rojo">(falta ${fmt(r.falta)})</b>` : ' ✔') : '—'],
        ['Estado', r => r.tipo === 'HERRAMIENTA' && r.cantidad > 0 ? etiqueta(r.estado || 'OK') + (r.notas ? `<br><small class="gris">${esc(r.notas)}</small>` : '') : esc(r.notas || '')],
        ['', r => r.id ? `<div class="botonera"><button class="btn sec peq" onclick="adminEditarStock('${r.id}')">✏️ Editar</button>
          <button class="btn sec peq peligro-texto" onclick="adminQuitarStock('${r.id}')">Quitar</button></div>` : '']
      ], 'Este vehículo no lleva nada registrado. Pulsa "Cargar / corregir lo que lleva".')}
    </div>`;
  $('#adm-veh', c).onchange = e => { estado.adminVehiculo = e.target.value; adminStock(c).catch(err => toast(err.message, 'error')); };
  $('#adm-fijar', c).onclick = () => formularioLineas({
    titulo: '✏️ Lo que lleva ' + x.matricula,
    ayuda: 'Escribe lo que lleva el vehículo <b>ahora mismo</b>. Puedes añadir todas las líneas que quieras. No se descuenta del almacén.',
    articulos: articulos.filter(a => a.activo !== 'NO'),
    inicial: x.carga.filter(r => r.cantidad > 0).map(r => ({ articuloId: r.articuloId, cantidad: String(r.cantidad) })),
    rellenar: x.faltan.length ? { texto: '⚡ Rellenar con su dotación completa', lineas: x.carga.filter(r => r.debe || r.cantidad).map(r => ({ articuloId: r.articuloId, cantidad: String(Math.max(r.debe, r.cantidad)) })) } : null,
    permitirCero: true, boton: 'Guardar',
    extra: [{ nombre: 'quitarResto', etiqueta: 'Quitar del vehículo todo lo que NO esté en esta lista', tipo: 'checkbox' }],
    info: (a, n) => {
      const r = x.carga.find(y => y.articuloId === a.id);
      const antes = r ? r.cantidad : 0;
      return `Ahora lleva: ${cant(antes, a.unidad)}` + (n !== antes ? ` → <b>${n > antes ? '+' : ''}${fmt(red(n - antes))}</b>` : '');
    },
    alGuardar: async (lineas, ex) => {
      const r = await api('adminFijarStockVehiculo', { vehiculoId: x.id, lineas, quitarResto: ex.quitarResto });
      toast(r.cambios ? `Guardado ✔ (${r.cambios} cambio(s))` : 'No había nada que cambiar');
      refrescar();
    }
  });
}

function adminEditarStock(id) {
  const x = estado.vehiculos.find(y => y.id === estado.adminVehiculo);
  const r = x.carga.find(y => y.id === id);
  formulario(`${x.matricula} · ${nombreArticulo(r)}`, [
    { nombre: 'cantidad', etiqueta: `Cantidad que lleva (${r.unidad})`, tipo: 'number', valor: r.cantidad, extra: 'min="0" step="any" inputmode="decimal"' },
    ...(r.tipo === 'HERRAMIENTA' ? [{ nombre: 'estado', etiqueta: 'Estado', tipo: 'select', valor: r.estado || 'OK', opciones: OPC.estadoHerramienta }] : []),
    { nombre: 'notas', etiqueta: 'Notas', valor: r.notas }
  ], async d => {
    await api('adminGuardar', { tabla: 'StockVehiculo', id, cambios: d });
    toast('Guardado ✔');
    refrescar();
  });
}

async function adminQuitarStock(id) {
  if (!confirm('¿Quitar este artículo del vehículo? (no vuelve al almacén; si lo devuelve, usa "Devuelvo")')) return;
  try { await api('adminBorrar', { tabla: 'StockVehiculo', id }); toast('Quitado'); refrescar(); }
  catch (e) { toast(e.message, 'error'); }
}

// --- Líneas de servicio (DDD, Legionella, Calidad alimentaria, Endoterapia...) ---
async function adminLineas(c) {
  const lineas = await cargarLineas(true);
  c.innerHTML = `
    <div class="filtros"><button class="btn" id="nueva-linea">+ Nueva línea de servicio</button></div>
    <div class="tarjeta">
      <p class="gris">Las líneas sirven para la <b>dotación</b> de los vehículos (lo que deben llevar) y para filtrar artículos.
        Un vehículo puede tener varias. Si dejas de usar una, <b>desactívala</b>: no se pierde nada.</p>
      ${tabla(lineas, [
        ['Línea', l => `<b>${esc(l.nombre)}</b>`],
        ['Vehículos', l => l.vehiculos],
        ['Artículos', l => l.articulos],
        ['En dotación', l => l.dotacion + ' artículo(s)'],
        ['Activa', l => l.activo === 'NO' ? etiqueta('No', 'gris') : etiqueta('Sí', 'ok')],
        ['', l => `<div class="botonera">
          <button class="btn sec peq" onclick="formLinea('${esc(l.id)}')">✏️ Editar</button>
          <a class="btn sec peq" href="#admin/dotacion">🧾 Dotación</a>
          ${!l.vehiculos && !l.articulos && !l.dotacion ? `<button class="btn sec peq peligro-texto" onclick="borrarLinea('${esc(l.id)}')">🗑️</button>` : ''}</div>`]
      ], 'No hay líneas. Crea la primera.')}
    </div>`;
  $('#nueva-linea', c).onclick = () => formLinea();
}

function formLinea(id) {
  const l = id ? estado.lineas.find(x => x.id === id) : {};
  formulario(id ? 'Editar línea de servicio' : 'Nueva línea de servicio', [
    { nombre: 'nombre', etiqueta: 'Nombre', valor: l.nombre, requerido: true, ayuda: 'Ej.: Calidad alimentaria, Endoterapia…' },
    ...(id ? [{ nombre: 'activo', etiqueta: 'Activa', tipo: 'select', valor: l.activo || 'SI', opciones: OPC.siNo }] : [])
  ], async d => {
    await api('adminGuardarLinea', { id, nombre: d.nombre, activo: d.activo });
    await cargarLineas(true);
    toast(id ? 'Línea guardada ✔' : 'Línea creada ✔ Ahora puedes rellenar su dotación y asignarla a vehículos.');
    refrescar();
  });
}

async function borrarLinea(id) {
  if (!confirm('¿Borrar esta línea de servicio?')) return;
  try { await api('adminBorrarLinea', { id }); await cargarLineas(true); toast('Línea borrada'); refrescar(); }
  catch (e) { toast(e.message, 'error'); }
}

// --- Ajustes (días de cierre, avisos...) ---
async function adminAjustesVista(c) {
  const ajustes = await api('adminAjustes');
  c.innerHTML = `
    <form class="tarjeta" id="form-ajustes" novalidate>
      <p class="gris">Estos valores se aplican al momento, sin tocar el código.</p>
      ${ajustes.map(a => campoHTML({ nombre: a.clave, etiqueta: a.etiqueta, tipo: 'number', valor: a.valor,
        extra: `min="${a.min}" max="${a.max}"`, ayuda: `Por defecto: ${a.defecto}` })).join('')}
      <div class="acciones"><button class="btn">Guardar ajustes</button></div>
    </form>`;
  $('#form-ajustes', c).onsubmit = async e => {
    e.preventDefault();
    const valores = {};
    ajustes.forEach(a => { valores[a.clave] = e.target.elements[a.clave].value; });
    try { await api('adminGuardarAjustes', { valores }); toast('Ajustes guardados ✔'); refrescar(); }
    catch (err) { toast(err.message, 'error'); }
  };
}

// ---------- ARRANQUE ----------
arrancar();
