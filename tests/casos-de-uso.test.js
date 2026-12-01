// Pruebas de los casos de uso SIN servidor ni base de datos: es la ventaja de Clean Architecture.
import test from 'node:test';
import assert from 'node:assert/strict';
import { crearAplicacion } from '../src/4-infraestructura/contenedor.js';
import { crearServidor } from '../src/4-infraestructura/servidor.js';
import { cuotaFija } from '../src/1-entidades/colocacion.js';

const nuevo = () => crearAplicacion().casos;
const cliente = (casos, documento = '1045678901') =>
  casos.registrarCliente({ tipo: 'PERSONA', documento, nombre: 'Ana Pérez', ciudad: 'Barranquilla' });

test('UC-001: registra el cliente y verifica KYC', () => {
  const casos = nuevo();
  assert.equal(cliente(casos).estadoKyc, 'APROBADO');
  assert.equal(cliente(casos, '999999999').estadoKyc, 'RECHAZADO');
  assert.throws(() => cliente(casos), /Ya existe/);
});

test('UC-002: no abre cuenta a un cliente sin KYC aprobado', () => {
  const casos = nuevo();
  const rechazado = cliente(casos, '999999999');
  assert.throws(() => casos.abrirCuenta({ clienteId: rechazado.id, tipo: 'AHORRO' }), /KYC/);
});

test('UC-002/UC-010: apertura con depósito queda registrada, contabilizada y auditada', () => {
  const casos = nuevo();
  const cuenta = casos.abrirCuenta({ clienteId: cliente(casos).id, tipo: 'AHORRO', montoInicial: 500000 });
  assert.equal(cuenta.saldo, 500000);
  const [asiento] = casos.listar('asientos');
  assert.deepEqual(asiento.movimientos, [{ cuenta: 1105, debito: 500000 }, { cuenta: 2108, credito: 500000 }]);
  assert.equal(casos.listar('transacciones').length, 1);
  assert.ok(casos.listar('auditoria').some((a) => a.accion === 'DEPOSITO'));
});

test('UC-010: rechaza retiros sin saldo y respeta el sobregiro de la cuenta corriente', () => {
  const casos = nuevo();
  const id = cliente(casos).id;
  const ahorro = casos.abrirCuenta({ clienteId: id, tipo: 'AHORRO', montoInicial: 100000 });
  assert.throws(() => casos.retirar({ numero: ahorro.numero, monto: 100001 }), /Saldo insuficiente/);
  const corriente = casos.abrirCuenta({ clienteId: id, tipo: 'CORRIENTE', montoInicial: 100000 });
  assert.equal(casos.retirar({ numero: corriente.numero, monto: 600000 }).saldo, -500000);
});

test('Antifraude: bloquea la operación sin tocar el saldo y la deja auditada', () => {
  const casos = nuevo();
  const cuenta = casos.abrirCuenta({ clienteId: cliente(casos).id, tipo: 'AHORRO', montoInicial: 1000 });
  assert.throws(() => casos.depositar({ numero: cuenta.numero, monto: 150000000 }), /antifraude/);
  assert.equal(cuenta.saldo, 1000);
  assert.ok(casos.listar('auditoria').some((a) => a.accion === 'OPERACION_BLOQUEADA'));
});

test('UC-004: constituye CDT con la tasa del plazo', () => {
  const casos = nuevo();
  const cdt = casos.constituirCdt({ clienteId: cliente(casos).id, capital: 10000000, plazoDias: 360 });
  assert.equal(cdt.valorAlVencimiento(), 11010000);
  assert.throws(() => casos.constituirCdt({ clienteId: cdt.clienteId, capital: 10000000, plazoDias: 100 }), /Plazo/);
});

test('UC-006 a UC-009: ciclo completo del crédito', () => {
  const casos = nuevo();
  const id = cliente(casos).id;
  const cuenta = casos.abrirCuenta({ clienteId: id, tipo: 'AHORRO', montoInicial: 1000000 });
  const solicitud = casos.solicitarCredito({ clienteId: id, tipoCredito: 'LIBRE_INVERSION', montoSolicitado: 12000000, plazoMeses: 36, ingresosMensuales: 4200000 });
  assert.throws(() => casos.aprobarCredito(solicitud.id), /evaluarse/);
  casos.evaluarCredito(solicitud.id);
  assert.equal(solicitud.evaluacion.cumplePolitica, true);
  casos.aprobarCredito(solicitud.id);
  const credito = casos.desembolsarCredito({ solicitudId: solicitud.id, numeroCuenta: cuenta.numero });
  assert.equal(cuenta.saldo, 13000000);
  assert.equal(credito.cuotas.length, 36);
  const valorCuota = cuotaFija(12000000, 0.018, 36);
  assert.equal(credito.cuotas[0].total, valorCuota);
  const sumaCapital = credito.cuotas.reduce((t, c) => t + c.capital, 0);
  assert.ok(Math.abs(sumaCapital - 12000000) < 0.01);
  casos.pagarCuota({ numeroCredito: credito.numero, numeroCuenta: cuenta.numero });
  assert.equal(credito.cuotas[0].estado, 'PAGADA');
  assert.equal(cuenta.saldo, Math.round((13000000 - valorCuota) * 100) / 100);
  assert.ok(casos.listar('asientos').every((a) => a.estaBalanceado()));
});

test('UC-007: rechaza por capacidad de pago y exige garantía en hipotecario', () => {
  const casos = nuevo();
  const id = cliente(casos).id;
  const solicitud = casos.solicitarCredito({ clienteId: id, tipoCredito: 'LIBRE_INVERSION', montoSolicitado: 30000000, plazoMeses: 12, ingresosMensuales: 1500000 });
  casos.evaluarCredito(solicitud.id);
  assert.equal(solicitud.evaluacion.capacidadDePago, false);
  assert.throws(() => casos.aprobarCredito(solicitud.id), /política de riesgo/);
  assert.throws(() => casos.solicitarCredito({ clienteId: id, tipoCredito: 'HIPOTECARIO', montoSolicitado: 90000000, plazoMeses: 120, ingresosMensuales: 9000000 }), /garantía/);
});

test('API REST: responde por HTTP y traduce errores de negocio a 422', async () => {
  const servidor = crearServidor(crearAplicacion({ conDatosDemo: true }).casos);
  await new Promise((ok) => servidor.listen(0, ok));
  const base = `http://localhost:${servidor.address().port}`;
  try {
    const tablero = await (await fetch(`${base}/api/tablero`)).json();
    assert.equal(tablero.clientes, 3);
    const creado = await fetch(`${base}/api/clientes`, { method: 'POST', body: JSON.stringify({ tipo: 'PERSONA', documento: '55123456', nombre: 'María Ruiz', ciudad: 'Medellín' }) });
    assert.equal(creado.status, 201);
    const invalido = await fetch(`${base}/api/clientes`, { method: 'POST', body: JSON.stringify({ tipo: 'PERSONA', documento: '12', nombre: 'X', ciudad: '' }) });
    assert.equal(invalido.status, 422);
    assert.equal((await fetch(`${base}/`)).status, 200);
    assert.equal((await fetch(`${base}/src/3-casos-de-uso/casos-de-uso.js`)).status, 200);
    assert.equal((await fetch(`${base}/package.json`)).status, 404);
    assert.equal((await fetch(`${base}/api/nada`)).status, 404);
  } finally {
    servidor.close();
  }
});
