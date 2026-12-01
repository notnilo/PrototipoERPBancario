// Interfaz web del prototipo: solo presenta datos y llama a la API.
const $ = (sel) => document.querySelector(sel);
const vista = $('#vista');
const pesos = (v) => '$ ' + Math.round(v).toLocaleString('es-CO');
const fecha = (iso) => new Date(iso).toLocaleDateString('es-CO');
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Dos modos con el MISMO código de negocio:
//  - Backend: si la página la sirve el servidor Node, se llama a la API REST por HTTP.
//  - GitHub Pages: no hay servidor, así que las mismas capas se ejecutan en el navegador.
let despacharLocal = null;
const enPages = location.hostname.endsWith('github.io');
const hayBackend = !enPages && await fetch('api/tablero')
  .then((r) => r.ok && (r.headers.get('content-type') ?? '').includes('json'))
  .catch(() => false);
if (!hayBackend) {
  const [{ crearAplicacion }, { crearDespachador }] = await Promise.all([
    import('../src/4-infraestructura/contenedor.js'),
    import('../src/4-infraestructura/rutas.js'),
  ]);
  despacharLocal = crearDespachador(crearAplicacion({ conDatosDemo: true }).casos);
}
$('#modo').textContent = hayBackend
  ? 'Modo backend: la interfaz llama a la API REST del servidor Node.'
  : 'Modo demostración (GitHub Pages): las mismas capas del backend se ejecutan en el navegador; los datos se reinician al recargar.';

async function api(ruta, cuerpo) {
  const metodo = cuerpo ? 'POST' : 'GET';
  const usuario = $('#usuario').value;
  let estado, datos;
  if (despacharLocal) {
    ({ estado, datos } = despacharLocal(metodo, '/api' + ruta, cuerpo, usuario));
  } else {
    const respuesta = await fetch('api' + ruta, {
      method: metodo,
      headers: { 'Content-Type': 'application/json', 'X-Usuario': usuario },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    });
    estado = respuesta.status;
    datos = await respuesta.json();
  }
  if (estado >= 400) throw new Error(datos.error ?? 'Error inesperado.');
  return datos;
}

function avisar(texto, esError = false) {
  const aviso = $('#aviso');
  aviso.textContent = texto;
  aviso.className = 'aviso' + (esError ? ' error' : '');
  aviso.hidden = false;
  clearTimeout(avisar.t);
  avisar.t = setTimeout(() => (aviso.hidden = true), 6000);
}

/** Ejecuta una acción de la API, avisa el resultado y vuelve a pintar la vista. */
async function ejecutar(promesa, mensaje) {
  try {
    await promesa;
    avisar(mensaje);
  } catch (error) {
    avisar(error.message, true);
  }
  pintar();
}

const tabla = (columnas, filas) => filas.length
  ? `<div class="tabla"><table><thead><tr>${columnas.map((c) => `<th class="${c.num ? 'num' : ''}">${c.t}</th>`).join('')}</tr></thead>
     <tbody>${filas.map((f) => `<tr>${columnas.map((c) => `<td class="${c.num ? 'num' : ''}">${c.v(f)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
  : '<p class="vacio">Sin registros.</p>';

const opcionesClientes = (clientes) => clientes.filter((c) => c.estadoKyc === 'APROBADO')
  .map((c) => `<option value="${c.id}">${esc(c.nombre)}</option>`).join('');
const etiqueta = (texto) => `<span class="etiqueta ${/APROBAD|ACTIVA|VIGENTE|DESEMBOLSADA|PAGADA/.test(texto) ? 'ok' : /RECHAZAD/.test(texto) ? 'mal' : ''}">${esc(texto)}</span>`;
const leer = (form) => Object.fromEntries(new FormData(form));

// ------------------------------------------------------------------ vistas
const vistas = {
  async tablero() {
    const t = await api('/tablero');
    const partes = [['Ahorro', t.captacion.ahorro], ['Corriente', t.captacion.corriente], ['CDT', t.captacion.cdt], ['Cartera de créditos', t.cartera]];
    const mayor = Math.max(1, ...partes.map((p) => p[1]));
    return `
      <section class="indicadores">
        <div class="indicador"><span>Clientes</span><strong>${t.clientes}</strong></div>
        <div class="indicador"><span>Captación total</span><strong>${pesos(t.captacion.ahorro + t.captacion.corriente + t.captacion.cdt)}</strong></div>
        <div class="indicador"><span>Cartera</span><strong>${pesos(t.cartera)}</strong></div>
        <div class="indicador"><span>Solicitudes en trámite</span><strong>${t.solicitudesPendientes}</strong></div>
        <div class="indicador"><span>Transacciones</span><strong>${t.transacciones}</strong></div>
        <div class="indicador"><span>Eventos publicados</span><strong>${t.eventosPublicados}</strong></div>
      </section>
      <section class="panel"><h2>Captación y colocación <small>saldos por producto</small></h2>
        <div class="barras">${partes.map(([n, v]) => `<div><span>${n}</span><i style="width:${(v / mayor) * 100}%"></i><b>${pesos(v)}</b></div>`).join('')}</div>
      </section>`;
  },

  async clientes() {
    const clientes = await api('/clientes');
    return `
      <section class="panel"><h2>Registrar cliente <small>UC-001 · incluye verificación KYC</small></h2>
        <form data-accion="cliente">
          <label>Tipo<select name="tipo"><option value="PERSONA">Persona natural</option><option value="EMPRESA">Empresa</option></select></label>
          <label>Documento / NIT<input name="documento" required inputmode="numeric" placeholder="6 a 12 dígitos"></label>
          <label>Nombre o razón social<input name="nombre" required></label>
          <label>Ciudad<select name="ciudad"><option>Barranquilla</option><option>Bogotá</option><option>Medellín</option><option>Cali</option><option>Cartagena</option></select></label>
          <button class="accion">Registrar</button>
        </form>
      </section>
      <section class="panel"><h2>Clientes</h2>
        ${tabla([
          { t: 'ID', v: (c) => c.id }, { t: 'Nombre', v: (c) => esc(c.nombre) }, { t: 'Tipo', v: (c) => c.tipo },
          { t: 'Documento', v: (c) => esc(c.documento) }, { t: 'Ciudad', v: (c) => esc(c.ciudad) }, { t: 'KYC', v: (c) => etiqueta(c.estadoKyc) },
        ], clientes)}
      </section>`;
  },

  async captacion() {
    const [clientes, productos] = await Promise.all([api('/clientes'), api('/productos')]);
    const nombre = (id) => esc(clientes.find((c) => c.id === id)?.nombre);
    return `
      <div class="dos">
        <section class="panel"><h2>Abrir cuenta <small>UC-002 / UC-003</small></h2>
          <form data-accion="cuenta">
            <label>Cliente<select name="clienteId">${opcionesClientes(clientes)}</select></label>
            <label>Tipo<select name="tipo"><option value="AHORRO">Ahorro</option><option value="CORRIENTE">Corriente</option></select></label>
            <label>Monto inicial<input name="montoInicial" type="number" min="0" value="100000"></label>
            <button class="accion">Abrir cuenta</button>
          </form>
        </section>
        <section class="panel"><h2>Constituir CDT <small>UC-004</small></h2>
          <form data-accion="cdt">
            <label>Cliente<select name="clienteId">${opcionesClientes(clientes)}</select></label>
            <label>Capital<input name="capital" type="number" min="500000" value="5000000"></label>
            <label>Plazo<select name="plazoDias"><option value="90">90 días · 8,5 % EA</option><option value="180">180 días · 9,2 % EA</option><option value="360" selected>360 días · 10,1 % EA</option><option value="540">540 días · 10,6 % EA</option></select></label>
            <button class="accion">Constituir</button>
          </form>
        </section>
      </div>
      <section class="panel"><h2>Cuentas <small>UC-005 saldos · UC-010 depósitos y retiros</small></h2>
        ${tabla([
          { t: 'Número', v: (c) => c.numero }, { t: 'Cliente', v: (c) => nombre(c.clienteId) }, { t: 'Tipo', v: (c) => c.tipo },
          { t: 'Saldo', num: true, v: (c) => pesos(c.saldo) }, { t: 'Disponible', num: true, v: (c) => pesos(c.saldoDisponible) },
          { t: 'Operar', v: (c) => `<button class="mini" data-operar="depositos" data-numero="${c.numero}">Depositar</button><button class="mini" data-operar="retiros" data-numero="${c.numero}">Retirar</button>` },
        ], productos.cuentas)}
      </section>
      <section class="panel"><h2>CDT</h2>
        ${tabla([
          { t: 'Número', v: (c) => c.numero }, { t: 'Cliente', v: (c) => nombre(c.clienteId) }, { t: 'Capital', num: true, v: (c) => pesos(c.capital) },
          { t: 'Plazo', v: (c) => c.plazoDias + ' días' }, { t: 'Tasa EA', v: (c) => (c.tasaEA * 100).toFixed(1).replace('.', ',') + ' %' },
          { t: 'Vence', v: (c) => fecha(c.fechaVencimiento) }, { t: 'Valor al vencimiento', num: true, v: (c) => pesos(c.valorAlVencimiento) },
        ], productos.cdts)}
      </section>`;
  },

  async colocacion() {
    const [clientes, solicitudes, productos, catalogos] = await Promise.all([api('/clientes'), api('/solicitudes'), api('/productos'), api('/catalogos')]);
    const nombre = (id) => esc(clientes.find((c) => c.id === id)?.nombre);
    const cuentasDe = (clienteId) => productos.cuentas.filter((c) => c.clienteId === clienteId);
    const selectorCuenta = (clienteId) => `<select data-cuenta>${cuentasDe(clienteId).map((c) => `<option>${c.numero}</option>`).join('')}</select>`;
    const acciones = (s) => {
      if (s.estado === 'RADICADA') return `<button class="mini" data-solicitud="evaluar" data-id="${s.id}">Evaluar</button>`;
      if (s.estado === 'EN_ESTUDIO') return `<button class="mini" data-solicitud="aprobar" data-id="${s.id}">Aprobar</button><button class="mini peligro" data-solicitud="rechazar" data-id="${s.id}">Rechazar</button>`;
      if (s.estado === 'APROBADA') return cuentasDe(s.clienteId).length
        ? `${selectorCuenta(s.clienteId)} <button class="mini" data-solicitud="desembolsar" data-id="${s.id}">Desembolsar</button>`
        : 'El cliente necesita una cuenta';
      return '';
    };
    const evaluacion = (s) => !s.evaluacion ? '—'
      : `Score ${s.evaluacion.score} · riesgo ${s.evaluacion.nivelRiesgo}${s.evaluacion.motivos.length ? '<br><small>' + esc(s.evaluacion.motivos.join('; ')) + '</small>' : ''}`;
    return `
      <section class="panel"><h2>Solicitar crédito <small>UC-006</small></h2>
        <form data-accion="solicitud">
          <label>Cliente<select name="clienteId">${opcionesClientes(clientes)}</select></label>
          <label>Línea<select name="tipoCredito">${Object.entries(catalogos.lineasCredito).map(([k, l]) => `<option value="${k}">${l.nombre} · ${(l.tasaMensual * 100).toFixed(2).replace('.', ',')} % mensual</option>`).join('')}</select></label>
          <label>Monto<input name="montoSolicitado" type="number" min="1000000" value="10000000"></label>
          <label>Plazo (meses)<input name="plazoMeses" type="number" min="6" value="36"></label>
          <label>Ingresos mensuales<input name="ingresosMensuales" type="number" min="1" value="4000000"></label>
          <label>Garantía (hipotecario y vehicular)<input name="garantia" placeholder="Descripción del bien"></label>
          <button class="accion">Radicar solicitud</button>
        </form>
      </section>
      <section class="panel"><h2>Solicitudes <small>UC-007 evaluar y aprobar · UC-008 desembolsar</small></h2>
        ${tabla([
          { t: 'ID', v: (s) => s.id }, { t: 'Cliente', v: (s) => nombre(s.clienteId) }, { t: 'Línea', v: (s) => catalogos.lineasCredito[s.tipoCredito].nombre },
          { t: 'Monto', num: true, v: (s) => pesos(s.montoSolicitado) }, { t: 'Cuota', num: true, v: (s) => pesos(s.cuotaEstimada) },
          { t: 'Aprueba', v: (s) => s.nivelAprobacion }, { t: 'Evaluación', v: evaluacion }, { t: 'Estado', v: (s) => etiqueta(s.estado) }, { t: 'Acción', v: acciones },
        ], solicitudes)}
      </section>
      <section class="panel"><h2>Créditos vigentes <small>UC-009 cuotas y amortización</small></h2>
        ${tabla([
          { t: 'Número', v: (c) => c.numero }, { t: 'Cliente', v: (c) => nombre(c.clienteId) }, { t: 'Monto', num: true, v: (c) => pesos(c.montoAprobado) },
          { t: 'Saldo de capital', num: true, v: (c) => pesos(c.saldoCapital) },
          { t: 'Cuotas pagadas', v: (c) => `${c.cuotas.filter((q) => q.estado === 'PAGADA').length} de ${c.cuotas.length}` },
          { t: 'Siguiente cuota', v: (c) => c.siguienteCuota ? `N.º ${c.siguienteCuota.numero} · ${pesos(c.siguienteCuota.total)} · vence ${fecha(c.siguienteCuota.fechaVencimiento)}` : etiqueta('PAGADA') },
          { t: 'Pagar desde', v: (c) => c.siguienteCuota && cuentasDe(c.clienteId).length ? `${selectorCuenta(c.clienteId)} <button class="mini" data-pagar="${c.numero}">Pagar cuota</button>` : '' },
        ], productos.creditos)}
      </section>`;
  },

  async control() {
    const [asientos, auditoria, transacciones, catalogos] = await Promise.all([api('/asientos'), api('/auditoria'), api('/transacciones'), api('/catalogos')]);
    const saldos = {};
    asientos.forEach((a) => a.movimientos.forEach((m) => {
      saldos[m.cuenta] ??= { debito: 0, credito: 0 };
      saldos[m.cuenta].debito += m.debito ?? 0;
      saldos[m.cuenta].credito += m.credito ?? 0;
    }));
    const balance = Object.entries(saldos).sort().map(([cuenta, s]) => ({ cuenta, ...s }));
    const total = (campo) => balance.reduce((t, b) => t + b[campo], 0);
    return `
      <section class="panel"><h2>Balance de comprobación <small>UC-012 · débitos ${pesos(total('debito'))} = créditos ${pesos(total('credito'))}</small></h2>
        ${tabla([
          { t: 'Cuenta', v: (b) => b.cuenta }, { t: 'Nombre', v: (b) => catalogos.cuentasContables[b.cuenta] },
          { t: 'Débitos', num: true, v: (b) => pesos(b.debito) }, { t: 'Créditos', num: true, v: (b) => pesos(b.credito) },
        ], balance)}
      </section>
      <section class="panel"><h2>Transacciones y asientos <small>${transacciones.length} transacciones</small></h2>
        ${tabla([
          { t: 'Asiento', v: (a) => a.id }, { t: 'Transacción', v: (a) => a.transaccionId }, { t: 'Fecha', v: (a) => fecha(a.fecha) }, { t: 'Descripción', v: (a) => esc(a.descripcion) },
          { t: 'Movimientos', v: (a) => a.movimientos.map((m) => `${m.cuenta} ${m.debito ? 'Db ' + pesos(m.debito) : 'Cr ' + pesos(m.credito)}`).join('<br>') },
        ], asientos)}
      </section>
      <section class="panel"><h2>Traza de auditoría <small>UC-019</small></h2>
        ${tabla([
          { t: 'ID', v: (a) => a.id }, { t: 'Fecha', v: (a) => new Date(a.fechaHora).toLocaleString('es-CO') }, { t: 'Usuario', v: (a) => esc(a.usuario) },
          { t: 'Acción', v: (a) => a.accion }, { t: 'Detalle', v: (a) => esc(a.detalle) },
        ], auditoria)}
      </section>`;
  },
};

// ------------------------------------------------------------------ navegación y eventos
let actual = 'tablero';
async function pintar() {
  try {
    vista.innerHTML = await vistas[actual]();
  } catch (error) {
    vista.innerHTML = `<section class="panel"><p class="vacio">No se pudo cargar la vista: ${esc(error.message)}</p></section>`;
  }
}

$('#pestanas').addEventListener('click', (e) => {
  const boton = e.target.closest('button[data-vista]');
  if (!boton) return;
  actual = boton.dataset.vista;
  document.querySelectorAll('#pestanas button').forEach((b) => b.classList.toggle('activa', b === boton));
  pintar();
});

vista.addEventListener('submit', (e) => {
  e.preventDefault();
  const d = leer(e.target);
  const n = (campo) => Number(d[campo]);
  const acciones = {
    cliente: () => ejecutar(api('/clientes', d), 'Cliente registrado.'),
    cuenta: () => ejecutar(api('/cuentas', { ...d, montoInicial: n('montoInicial') }), 'Cuenta abierta.'),
    cdt: () => ejecutar(api('/cdts', { ...d, capital: n('capital'), plazoDias: n('plazoDias') }), 'CDT constituido.'),
    solicitud: () => ejecutar(api('/solicitudes', { ...d, montoSolicitado: n('montoSolicitado'), plazoMeses: n('plazoMeses'), ingresosMensuales: n('ingresosMensuales'), garantia: d.garantia || null }), 'Solicitud radicada.'),
  };
  acciones[e.target.dataset.accion]?.();
});

vista.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const cuentaElegida = () => b.closest('td').querySelector('[data-cuenta]')?.value;
  if (b.dataset.operar) {
    const monto = Number(prompt(`Monto a ${b.dataset.operar === 'depositos' ? 'depositar en' : 'retirar de'} ${b.dataset.numero}:`));
    if (monto > 0) ejecutar(api(`/cuentas/${b.dataset.numero}/${b.dataset.operar}`, { monto }), 'Operación registrada, contabilizada y auditada.');
  } else if (b.dataset.solicitud) {
    const cuerpo = b.dataset.solicitud === 'desembolsar' ? { numeroCuenta: cuentaElegida() } : {};
    ejecutar(api(`/solicitudes/${b.dataset.id}/${b.dataset.solicitud}`, cuerpo), `Solicitud ${b.dataset.id}: ${b.dataset.solicitud}.`);
  } else if (b.dataset.pagar) {
    ejecutar(api(`/creditos/${b.dataset.pagar}/pagos`, { numeroCuenta: cuentaElegida() }), 'Cuota pagada.');
  }
});

pintar();
