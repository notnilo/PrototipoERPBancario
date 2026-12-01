// Capa 4 · Infraestructura — Rutas de la API (controladores)
// Traduce una petición (método, ruta, cuerpo) a un caso de uso y devuelve { estado, datos }.
// No depende de Node ni del navegador: lo usan el servidor HTTP y la demo de GitHub Pages.

import { ErrorDeNegocio } from '../1-entidades/clientes.js';
import { LINEAS_CREDITO } from '../1-entidades/colocacion.js';
import { CUENTAS_CONTABLES } from '../1-entidades/operaciones.js';
import { TASAS_CDT } from '../1-entidades/captacion.js';

/** Tabla de rutas: [método, patrón, manejador({ params, cuerpo, usuario, consulta })]. */
function tablaDeRutas(casos) {
  return [
    ['GET', '/api/tablero', () => casos.tablero()],
    ['GET', '/api/catalogos', () => ({ lineasCredito: LINEAS_CREDITO, cuentasContables: CUENTAS_CONTABLES, tasasCdt: TASAS_CDT })],

    ['GET', '/api/clientes', () => casos.listar('clientes')],
    ['POST', '/api/clientes', ({ cuerpo, usuario }) => casos.registrarCliente(cuerpo, usuario)],

    ['GET', '/api/productos', ({ consulta }) => casos.consultarProductos(consulta.get('clienteId'))],
    ['POST', '/api/cuentas', ({ cuerpo, usuario }) => casos.abrirCuenta(cuerpo, usuario)],
    ['POST', '/api/cuentas/:numero/depositos', ({ params, cuerpo, usuario }) => casos.depositar({ ...cuerpo, numero: params.numero }, usuario)],
    ['POST', '/api/cuentas/:numero/retiros', ({ params, cuerpo, usuario }) => casos.retirar({ ...cuerpo, numero: params.numero }, usuario)],
    ['POST', '/api/cdts', ({ cuerpo, usuario }) => casos.constituirCdt(cuerpo, usuario)],

    ['GET', '/api/solicitudes', () => casos.listar('solicitudes').map((s) => ({ ...s, cuotaEstimada: s.cuotaEstimada, nivelAprobacion: s.nivelAprobacion }))],
    ['POST', '/api/solicitudes', ({ cuerpo, usuario }) => casos.solicitarCredito(cuerpo, usuario)],
    ['POST', '/api/solicitudes/:id/evaluar', ({ params, usuario }) => casos.evaluarCredito(params.id, usuario)],
    ['POST', '/api/solicitudes/:id/aprobar', ({ params, usuario }) => casos.aprobarCredito(params.id, usuario)],
    ['POST', '/api/solicitudes/:id/rechazar', ({ params, usuario }) => casos.rechazarCredito(params.id, usuario)],
    ['POST', '/api/solicitudes/:id/desembolsar', ({ params, cuerpo, usuario }) => casos.desembolsarCredito({ solicitudId: params.id, numeroCuenta: cuerpo.numeroCuenta }, usuario)],
    ['POST', '/api/creditos/:numero/pagos', ({ params, cuerpo, usuario }) => casos.pagarCuota({ numeroCredito: params.numero, numeroCuenta: cuerpo.numeroCuenta }, usuario)],

    ['GET', '/api/transacciones', () => casos.listar('transacciones').reverse()],
    ['GET', '/api/asientos', () => casos.listar('asientos').reverse()],
    ['GET', '/api/auditoria', () => casos.listar('auditoria').reverse()],
  ].map(([metodo, patron, manejador]) => ({
    metodo,
    manejador,
    nombres: [...patron.matchAll(/:(\w+)/g)].map((m) => m[1]),
    regex: new RegExp('^' + patron.replace(/:\w+/g, '([^/]+)') + '$'),
  }));
}

export function crearDespachador(casos) {
  const tabla = tablaDeRutas(casos);
  return function despachar(metodo, rutaCompleta, cuerpo = {}, usuario = 'demo') {
    const url = new URL(rutaCompleta, 'http://local');
    try {
      for (const ruta of tabla) {
        const coincide = metodo === ruta.metodo && url.pathname.match(ruta.regex);
        if (!coincide) continue;
        const params = Object.fromEntries(ruta.nombres.map((n, i) => [n, decodeURIComponent(coincide[i + 1])]));
        const datos = ruta.manejador({ params, cuerpo: cuerpo ?? {}, usuario, consulta: url.searchParams });
        // Igual que por HTTP: lo que sale es JSON plano, no objetos del dominio.
        return { estado: metodo === 'POST' ? 201 : 200, datos: JSON.parse(JSON.stringify(datos)) };
      }
      return { estado: 404, datos: { error: 'Recurso no encontrado.' } };
    } catch (error) {
      if (error instanceof ErrorDeNegocio) return { estado: 422, datos: { error: error.message } };
      console.error(error);
      return { estado: 500, datos: { error: 'Error interno del servidor.' } };
    }
  };
}
