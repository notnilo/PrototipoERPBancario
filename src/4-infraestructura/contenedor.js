// Capa 4 · Infraestructura — Raíz de composición
// Único lugar donde se decide QUÉ adaptador implementa cada puerto.
// Para pasar a la nube se cambian estas líneas (Aurora, Kafka, APIs reales); nada más.

import { crearRepositorios } from '../2-adaptadores-de-salida/repositorios-memoria.js';
import { KycGatewaySimulado, CentralRiesgoSimulada, AntifraudeSimulado, PublicadorEventosMemoria } from '../2-adaptadores-de-salida/gateways-simulados.js';
import { crearCasosDeUso } from '../3-casos-de-uso/casos-de-uso.js';

export function crearAplicacion({ conDatosDemo = false } = {}) {
  const eventos = new PublicadorEventosMemoria();
  const casos = crearCasosDeUso({
    repos: crearRepositorios(),
    kyc: new KycGatewaySimulado(),
    centralRiesgo: new CentralRiesgoSimulada(),
    antifraude: new AntifraudeSimulado(),
    eventos,
  });
  if (conDatosDemo) cargarDatosDemo(casos);
  return { casos, eventos };
}

/** Datos de ejemplo, creados con los mismos casos de uso que usa la API. */
function cargarDatosDemo(casos) {
  const ana = casos.registrarCliente({ tipo: 'PERSONA', documento: '1045678901', nombre: 'Ana Lucía Pérez', ciudad: 'Barranquilla' });
  const luis = casos.registrarCliente({ tipo: 'PERSONA', documento: '72345678', nombre: 'Luis Fernando Gómez', ciudad: 'Bogotá' });
  const emp = casos.registrarCliente({ tipo: 'EMPRESA', documento: '900123456', nombre: 'Comercializadora del Caribe S.A.S.', ciudad: 'Cartagena' });

  const ahorroAna = casos.abrirCuenta({ clienteId: ana.id, tipo: 'AHORRO', montoInicial: 3500000 });
  casos.abrirCuenta({ clienteId: luis.id, tipo: 'AHORRO', montoInicial: 1200000 });
  casos.abrirCuenta({ clienteId: emp.id, tipo: 'CORRIENTE', montoInicial: 48000000 });
  casos.constituirCdt({ clienteId: emp.id, capital: 20000000, plazoDias: 360 });

  const solicitud = casos.solicitarCredito({ clienteId: ana.id, tipoCredito: 'LIBRE_INVERSION', montoSolicitado: 12000000, plazoMeses: 36, ingresosMensuales: 4200000 });
  casos.evaluarCredito(solicitud.id);
  if (solicitud.evaluacion.cumplePolitica) {
    casos.aprobarCredito(solicitud.id);
    casos.desembolsarCredito({ solicitudId: solicitud.id, numeroCuenta: ahorroAna.numero });
  }
  casos.solicitarCredito({ clienteId: luis.id, tipoCredito: 'EDUCATIVO', montoSolicitado: 8000000, plazoMeses: 24, ingresosMensuales: 2600000 });
}
