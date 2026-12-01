// Capa 4 · Infraestructura — Servidor HTTP (API REST + archivos de la interfaz web)
// Framework y driver: traduce HTTP <-> casos de uso. No contiene reglas de negocio.

import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ErrorDeNegocio } from '../1-entidades/clientes.js';
import { LINEAS_CREDITO } from '../1-entidades/colocacion.js';
import { CUENTAS_CONTABLES } from '../1-entidades/operaciones.js';
import { TASAS_CDT } from '../1-entidades/captacion.js';

const PUBLICO = fileURLToPath(new URL('../../public', import.meta.url));
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };

/** Tabla de rutas: [método, patrón, manejador(casos, { params, cuerpo, usuario })]. */
function rutas(casos) {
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

async function leerCuerpo(peticion) {
  let texto = '';
  for await (const trozo of peticion) {
    texto += trozo;
    if (texto.length > 100000) throw new ErrorDeNegocio('Cuerpo demasiado grande.');
  }
  if (!texto) return {};
  try {
    return JSON.parse(texto);
  } catch {
    throw new ErrorDeNegocio('El cuerpo debe ser JSON válido.');
  }
}

function responder(respuesta, estado, datos) {
  respuesta.writeHead(estado, { 'Content-Type': 'application/json; charset=utf-8' });
  respuesta.end(JSON.stringify(datos));
}

async function servirArchivo(ruta, respuesta) {
  const relativa = normalize(ruta === '/' ? '/index.html' : ruta).replace(/^(\.\.[/\\])+/, '');
  const archivo = join(PUBLICO, relativa);
  if (!archivo.startsWith(PUBLICO)) return responder(respuesta, 403, { error: 'Ruta no permitida.' });
  try {
    const contenido = await readFile(archivo);
    respuesta.writeHead(200, { 'Content-Type': TIPOS[extname(archivo)] ?? 'application/octet-stream' });
    respuesta.end(contenido);
  } catch {
    responder(respuesta, 404, { error: 'No encontrado.' });
  }
}

export function crearServidor(casos) {
  const tabla = rutas(casos);
  return http.createServer(async (peticion, respuesta) => {
    const url = new URL(peticion.url, 'http://localhost');
    if (!url.pathname.startsWith('/api/')) return servirArchivo(url.pathname, respuesta);
    try {
      for (const ruta of tabla) {
        const coincide = peticion.method === ruta.metodo && url.pathname.match(ruta.regex);
        if (!coincide) continue;
        const params = Object.fromEntries(ruta.nombres.map((n, i) => [n, decodeURIComponent(coincide[i + 1])]));
        const cuerpo = peticion.method === 'POST' ? await leerCuerpo(peticion) : {};
        const usuario = String(peticion.headers['x-usuario'] ?? 'demo').slice(0, 40);
        return responder(respuesta, peticion.method === 'POST' ? 201 : 200, ruta.manejador({ params, cuerpo, usuario, consulta: url.searchParams }));
      }
      responder(respuesta, 404, { error: 'Recurso no encontrado.' });
    } catch (error) {
      if (error instanceof ErrorDeNegocio) return responder(respuesta, 422, { error: error.message });
      console.error(error);
      responder(respuesta, 500, { error: 'Error interno del servidor.' });
    }
  });
}
