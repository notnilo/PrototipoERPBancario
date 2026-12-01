// Capa 4 · Infraestructura — Servidor HTTP (backend)
// Framework y driver: recibe HTTP, delega en las rutas de la API y sirve la interfaz web.
// No contiene reglas de negocio.

import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crearDespachador } from './rutas.js';

const RAIZ = fileURLToPath(new URL('../..', import.meta.url));
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
/** Solo se sirven la página, la interfaz y el código que el navegador importa. */
const PERMITIDO = /^\/(index\.html|web\/[\w.-]+|src\/[\w-]+\/[\w.-]+\.js)$/;

async function leerCuerpo(peticion) {
  let texto = '';
  for await (const trozo of peticion) {
    texto += trozo;
    if (texto.length > 100000) return null;
  }
  if (!texto) return {};
  try {
    return JSON.parse(texto);
  } catch {
    return null;
  }
}

function responder(respuesta, estado, datos) {
  respuesta.writeHead(estado, { 'Content-Type': 'application/json; charset=utf-8' });
  respuesta.end(JSON.stringify(datos));
}

async function servirArchivo(ruta, respuesta) {
  const relativa = normalize(ruta === '/' ? '/index.html' : ruta);
  if (!PERMITIDO.test(relativa)) return responder(respuesta, 404, { error: 'No encontrado.' });
  try {
    const contenido = await readFile(join(RAIZ, relativa));
    respuesta.writeHead(200, { 'Content-Type': TIPOS[extname(relativa)] ?? 'application/octet-stream' });
    respuesta.end(contenido);
  } catch {
    responder(respuesta, 404, { error: 'No encontrado.' });
  }
}

export function crearServidor(casos) {
  const despachar = crearDespachador(casos);
  return http.createServer(async (peticion, respuesta) => {
    const url = new URL(peticion.url, 'http://localhost');
    if (!url.pathname.startsWith('/api/')) return servirArchivo(url.pathname, respuesta);
    const cuerpo = peticion.method === 'POST' ? await leerCuerpo(peticion) : {};
    if (cuerpo === null) return responder(respuesta, 400, { error: 'El cuerpo debe ser JSON válido.' });
    const usuario = String(peticion.headers['x-usuario'] ?? 'demo').slice(0, 40);
    const { estado, datos } = despachar(peticion.method, url.pathname + url.search, cuerpo, usuario);
    responder(respuesta, estado, datos);
  });
}
