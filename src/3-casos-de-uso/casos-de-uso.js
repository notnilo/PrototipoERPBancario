// Capa 3 · Casos de uso o servicios (EBS -SISTEMA BANCARIO ERP-)
// Orquestan las entidades y solo conocen PUERTOS (interfaces), nunca tecnología:
//   repos.<x>      -> { guardar(entidad), buscar(id), todos() }
//   kyc            -> { verificar(cliente) }
//   centralRiesgo  -> { consultarScore(documento) }
//   antifraude     -> { tieneAlertaAml(documento), esSospechosa(operacion) }
//   eventos        -> { publicar(nombre, datos) }
// Los adaptadores de salida (capa 2) implementan estos puertos.

import { Cliente, ErrorDeNegocio } from '../1-entidades/clientes.js';
import { CuentaAhorro, CuentaCorriente, CDT, TASAS_CDT } from '../1-entidades/captacion.js';
import { SolicitudCredito, Credito, LINEAS_CREDITO } from '../1-entidades/colocacion.js';
import { Transaccion, AsientoContable, RegistroAuditoria } from '../1-entidades/operaciones.js';

export function crearCasosDeUso({ repos, kyc, centralRiesgo, antifraude, eventos }) {
  const contadores = {};
  const siguiente = (prefijo) => {
    contadores[prefijo] = (contadores[prefijo] ?? 0) + 1;
    return `${prefijo}-${String(contadores[prefijo]).padStart(5, '0')}`;
  };

  // ---------- servicios internos compartidos ----------
  const auditar = (usuario, accion, detalle) =>
    repos.auditoria.guardar(new RegistroAuditoria({ id: siguiente('AUD'), usuario, accion, detalle }));

  const exigir = (entidad, mensaje) => {
    if (!entidad) throw new ErrorDeNegocio(mensaje);
    return entidad;
  };
  const clienteVinculable = (clienteId) => {
    const cliente = exigir(repos.clientes.buscar(clienteId), 'El cliente no existe.');
    if (!cliente.esVinculable()) throw new ErrorDeNegocio('El cliente no tiene KYC aprobado.');
    return cliente;
  };
  const cuentaContable = (cuenta) => (cuenta.tipo === 'CORRIENTE' ? 2105 : 2108);

  /** Evaluación antifraude en línea: se hace ANTES de tocar saldos. */
  function bloquearSiEsSospechosa({ tipo, monto, productoId, usuario }) {
    if (!antifraude.esSospechosa({ tipo, monto })) return;
    auditar(usuario, 'OPERACION_BLOQUEADA', `${tipo} por $${monto} sobre ${productoId}: alerta antifraude`);
    eventos.publicar('OperacionBloqueada', { tipo, monto, productoId });
    throw new ErrorDeNegocio('Operación bloqueada por el sistema antifraude; se alertó a Riesgos.');
  }

  /** Toda operación queda registrada, contabilizada, publicada y auditada. */
  function registrarOperacion({ tipo, monto, productoId, clienteId, canal, usuario, descripcion, movimientos }) {
    const transaccion = repos.transacciones.guardar(new Transaccion({ id: siguiente('TRX'), tipo, monto, productoId, clienteId, canal }));
    const asiento = repos.asientos.guardar(new AsientoContable({ id: siguiente('ASI'), transaccionId: transaccion.id, descripcion, movimientos }));
    eventos.publicar('TransaccionRegistrada', { id: transaccion.id, tipo, monto, productoId });
    auditar(usuario, tipo, `${descripcion} · ${transaccion.id} · asiento ${asiento.id}`);
    return transaccion;
  }

  return {
    // ---------- UC-001 Registrar y administrar clientes ----------
    registrarCliente({ tipo, documento, nombre, ciudad }, usuario = 'asesor') {
      if (repos.clientes.todos().some((c) => c.documento === String(documento))) {
        throw new ErrorDeNegocio('Ya existe un cliente con ese documento.');
      }
      const cliente = new Cliente({ id: siguiente('CLI'), tipo, documento, nombre, ciudad });
      const resultado = kyc.verificar(cliente); // «include» Verificar identidad y KYC
      cliente.registrarKyc(resultado.aprobado, resultado.motivo);
      repos.clientes.guardar(cliente);
      auditar(usuario, 'CLIENTE_REGISTRADO', `${cliente.nombre} (${cliente.documento}) · KYC ${cliente.estadoKyc}`);
      eventos.publicar('ClienteRegistrado', { id: cliente.id, estadoKyc: cliente.estadoKyc });
      return cliente;
    },

    // ---------- UC-002 / UC-003 Abrir cuenta de ahorro o corriente ----------
    abrirCuenta({ clienteId, tipo, montoInicial = 0, canal = 'OFICINA' }, usuario = 'asesor') {
      const cliente = clienteVinculable(clienteId);
      if (montoInicial > 0) bloquearSiEsSospechosa({ tipo: 'DEPOSITO', monto: montoInicial, productoId: 'cuenta nueva', usuario });
      const Clase = tipo === 'CORRIENTE' ? CuentaCorriente : CuentaAhorro;
      const cuenta = new Clase({ numero: siguiente(tipo === 'CORRIENTE' ? 'CTE' : 'AHO'), clienteId: cliente.id,
        cupoSobregiro: tipo === 'CORRIENTE' ? 1000000 : undefined });
      repos.cuentas.guardar(cuenta);
      auditar(usuario, 'CUENTA_ABIERTA', `${cuenta.numero} para ${cliente.nombre}`);
      eventos.publicar('CuentaAbierta', { numero: cuenta.numero, clienteId: cliente.id });
      if (montoInicial > 0) this.depositar({ numero: cuenta.numero, monto: montoInicial, canal }, usuario);
      return cuenta;
    },

    // ---------- UC-010 Gestionar pagos y recaudos (depósitos y retiros) ----------
    depositar({ numero, monto, canal = 'OFICINA' }, usuario = 'cajero') {
      const cuenta = exigir(repos.cuentas.buscar(numero), 'La cuenta no existe.');
      bloquearSiEsSospechosa({ tipo: 'DEPOSITO', monto, productoId: numero, usuario });
      cuenta.depositar(monto);
      registrarOperacion({ tipo: 'DEPOSITO', monto, productoId: numero, clienteId: cuenta.clienteId, canal, usuario,
        descripcion: `Depósito en ${numero}`,
        movimientos: [{ cuenta: 1105, debito: monto }, { cuenta: cuentaContable(cuenta), credito: monto }] });
      return repos.cuentas.guardar(cuenta);
    },

    retirar({ numero, monto, canal = 'OFICINA' }, usuario = 'cajero') {
      const cuenta = exigir(repos.cuentas.buscar(numero), 'La cuenta no existe.');
      bloquearSiEsSospechosa({ tipo: 'RETIRO', monto, productoId: numero, usuario });
      cuenta.retirar(monto);
      registrarOperacion({ tipo: 'RETIRO', monto, productoId: numero, clienteId: cuenta.clienteId, canal, usuario,
        descripcion: `Retiro de ${numero}`,
        movimientos: [{ cuenta: cuentaContable(cuenta), debito: monto }, { cuenta: 1105, credito: monto }] });
      return repos.cuentas.guardar(cuenta);
    },

    // ---------- UC-004 Constituir y administrar CDT ----------
    constituirCdt({ clienteId, capital, plazoDias, canal = 'OFICINA' }, usuario = 'asesor') {
      const cliente = clienteVinculable(clienteId);
      const cdt = new CDT({ numero: siguiente('CDT'), clienteId: cliente.id, capital, plazoDias, tasaEA: TASAS_CDT[plazoDias] });
      registrarOperacion({ tipo: 'CONSTITUCION_CDT', monto: capital, productoId: cdt.numero, clienteId: cliente.id, canal, usuario,
        descripcion: `Constitución de ${cdt.numero} a ${plazoDias} días`,
        movimientos: [{ cuenta: 1105, debito: capital }, { cuenta: 2107, credito: capital }] });
      return repos.cdts.guardar(cdt);
    },

    // ---------- UC-005 Consultar saldos y movimientos ----------
    consultarProductos(clienteId) {
      const de = (repo) => repo.todos().filter((p) => !clienteId || p.clienteId === clienteId);
      return {
        cuentas: de(repos.cuentas).map((c) => ({ ...c, saldoDisponible: c.saldoDisponible })),
        cdts: de(repos.cdts).map((c) => ({ ...c, fechaVencimiento: c.fechaVencimiento, valorAlVencimiento: c.valorAlVencimiento() })),
        creditos: de(repos.creditos).map((c) => ({ ...c, siguienteCuota: c.siguienteCuota })),
      };
    },

    // ---------- UC-006 Solicitar crédito ----------
    solicitarCredito({ clienteId, tipoCredito, montoSolicitado, plazoMeses, ingresosMensuales, garantia }, usuario = 'cliente') {
      const cliente = clienteVinculable(clienteId);
      const solicitud = new SolicitudCredito({ id: siguiente('SOL'), clienteId: cliente.id, tipoCredito, montoSolicitado, plazoMeses, ingresosMensuales, garantia });
      repos.solicitudes.guardar(solicitud);
      auditar(usuario, 'CREDITO_SOLICITADO', `${solicitud.id} · ${LINEAS_CREDITO[tipoCredito].nombre} por $${montoSolicitado}`);
      return solicitud;
    },

    // ---------- UC-007 Evaluar y aprobar crédito ----------
    evaluarCredito(solicitudId, usuario = 'analista') {
      const solicitud = exigir(repos.solicitudes.buscar(solicitudId), 'La solicitud no existe.');
      const cliente = repos.clientes.buscar(solicitud.clienteId);
      const evaluacion = solicitud.registrarEvaluacion({ // «include» Calcular score de riesgo y AML
        score: centralRiesgo.consultarScore(cliente.documento),
        alertaAml: antifraude.tieneAlertaAml(cliente.documento),
      });
      repos.solicitudes.guardar(solicitud);
      auditar(usuario, 'CREDITO_EVALUADO', `${solicitud.id} · score ${evaluacion.score} · ${evaluacion.cumplePolitica ? 'cumple' : 'no cumple'} política`);
      return solicitud;
    },

    aprobarCredito(solicitudId, usuario = 'analista') {
      const solicitud = exigir(repos.solicitudes.buscar(solicitudId), 'La solicitud no existe.');
      solicitud.aprobar();
      repos.solicitudes.guardar(solicitud);
      auditar(usuario, 'CREDITO_APROBADO', `${solicitud.id} · atribución: ${solicitud.nivelAprobacion}`);
      return solicitud;
    },

    rechazarCredito(solicitudId, usuario = 'analista') {
      const solicitud = exigir(repos.solicitudes.buscar(solicitudId), 'La solicitud no existe.');
      solicitud.rechazar();
      repos.solicitudes.guardar(solicitud);
      auditar(usuario, 'CREDITO_RECHAZADO', solicitud.id);
      return solicitud;
    },

    // ---------- UC-008 Desembolsar crédito ----------
    desembolsarCredito({ solicitudId, numeroCuenta }, usuario = 'operador') {
      const solicitud = exigir(repos.solicitudes.buscar(solicitudId), 'La solicitud no existe.');
      const cuenta = exigir(repos.cuentas.buscar(numeroCuenta), 'La cuenta de desembolso no existe.');
      if (cuenta.clienteId !== solicitud.clienteId) throw new ErrorDeNegocio('La cuenta de desembolso debe ser del mismo cliente.');
      solicitud.marcarDesembolsada();
      const credito = new Credito({ numero: siguiente('CRE'), solicitudId: solicitud.id, clienteId: solicitud.clienteId,
        tipoCredito: solicitud.tipoCredito, montoAprobado: solicitud.montoSolicitado, plazoMeses: solicitud.plazoMeses, garantia: solicitud.garantia });
      cuenta.depositar(credito.montoAprobado);
      registrarOperacion({ tipo: 'DESEMBOLSO_CREDITO', monto: credito.montoAprobado, productoId: credito.numero, clienteId: credito.clienteId, canal: 'OFICINA', usuario,
        descripcion: `Desembolso de ${credito.numero} a ${cuenta.numero}`,
        movimientos: [{ cuenta: 1405, debito: credito.montoAprobado }, { cuenta: cuentaContable(cuenta), credito: credito.montoAprobado }] });
      repos.solicitudes.guardar(solicitud);
      repos.cuentas.guardar(cuenta);
      eventos.publicar('CreditoDesembolsado', { numero: credito.numero, monto: credito.montoAprobado });
      return repos.creditos.guardar(credito);
    },

    // ---------- UC-009 Administrar cuotas y amortizaciones ----------
    pagarCuota({ numeroCredito, numeroCuenta }, usuario = 'operador') {
      const credito = exigir(repos.creditos.buscar(numeroCredito), 'El crédito no existe.');
      const cuenta = exigir(repos.cuentas.buscar(numeroCuenta), 'La cuenta no existe.');
      const pendiente = exigir(credito.siguienteCuota, 'El crédito no tiene cuotas pendientes.');
      cuenta.retirar(pendiente.total);
      const cuota = credito.aplicarPago();
      registrarOperacion({ tipo: 'PAGO_CUOTA', monto: cuota.total, productoId: credito.numero, clienteId: credito.clienteId, canal: 'WEB', usuario,
        descripcion: `Pago cuota ${cuota.numero} de ${credito.numero} desde ${cuenta.numero}`,
        movimientos: [{ cuenta: cuentaContable(cuenta), debito: cuota.total }, { cuenta: 1405, credito: cuota.capital }, { cuenta: 4102, credito: cuota.interes }] });
      repos.cuentas.guardar(cuenta);
      return repos.creditos.guardar(credito);
    },

    // ---------- consultas: UC-012 contabilidad, UC-018 BI, UC-019 auditoría ----------
    listar: (nombre) => repos[nombre].todos(),

    tablero() {
      const suma = (lista, campo) => lista.reduce((t, x) => t + x[campo], 0);
      const cuentas = repos.cuentas.todos();
      return {
        clientes: repos.clientes.todos().length,
        captacion: {
          ahorro: suma(cuentas.filter((c) => c.tipo === 'AHORRO'), 'saldo'),
          corriente: suma(cuentas.filter((c) => c.tipo === 'CORRIENTE'), 'saldo'),
          cdt: suma(repos.cdts.todos(), 'capital'),
        },
        cartera: suma(repos.creditos.todos(), 'saldoCapital'),
        solicitudesPendientes: repos.solicitudes.todos().filter((s) => ['RADICADA', 'EN_ESTUDIO', 'APROBADA'].includes(s.estado)).length,
        transacciones: repos.transacciones.todos().length,
        eventosPublicados: eventos.eventos?.length ?? 0,
      };
    },
  };
}
