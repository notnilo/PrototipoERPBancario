// Capa 1 · Entidades — Colocación (solicitudes, créditos, cuotas, evaluación de riesgo)
import { ErrorDeNegocio } from './clientes.js';

const redondear = (v) => Math.round(v * 100) / 100;

/** Líneas de crédito del banco: tasa mensual y topes. */
export const LINEAS_CREDITO = Object.freeze({
  HIPOTECARIO: { nombre: 'Hipotecario', tasaMensual: 0.0105, plazoMaximo: 240, requiereGarantia: true },
  VEHICULAR: { nombre: 'Vehicular', tasaMensual: 0.013, plazoMaximo: 84, requiereGarantia: true },
  EDUCATIVO: { nombre: 'Educativo', tasaMensual: 0.009, plazoMaximo: 120, requiereGarantia: false },
  LIBRE_INVERSION: { nombre: 'Libre inversión', tasaMensual: 0.018, plazoMaximo: 72, requiereGarantia: false },
});

export const EstadoSolicitud = Object.freeze({
  RADICADA: 'RADICADA', EN_ESTUDIO: 'EN_ESTUDIO', APROBADA: 'APROBADA', RECHAZADA: 'RECHAZADA', DESEMBOLSADA: 'DESEMBOLSADA',
});

/** Cuota fija del sistema francés. */
export function cuotaFija(monto, tasaMensual, plazoMeses) {
  return redondear((monto * tasaMensual) / (1 - Math.pow(1 + tasaMensual, -plazoMeses)));
}

export class SolicitudCredito {
  constructor({ id, clienteId, tipoCredito, montoSolicitado, plazoMeses, ingresosMensuales, garantia = null,
    estado = EstadoSolicitud.RADICADA, evaluacion = null, fecha = new Date().toISOString() }) {
    const linea = LINEAS_CREDITO[tipoCredito];
    if (!linea) throw new ErrorDeNegocio('Línea de crédito inválida.');
    if (!(montoSolicitado >= 1000000)) throw new ErrorDeNegocio('El monto mínimo de un crédito es $1.000.000.');
    if (!(plazoMeses >= 6 && plazoMeses <= linea.plazoMaximo)) {
      throw new ErrorDeNegocio(`El plazo para ${linea.nombre} va de 6 a ${linea.plazoMaximo} meses.`);
    }
    if (!(ingresosMensuales > 0)) throw new ErrorDeNegocio('Los ingresos mensuales son obligatorios.');
    if (linea.requiereGarantia && !garantia) throw new ErrorDeNegocio(`El crédito ${linea.nombre} requiere una garantía.`);
    Object.assign(this, { id, clienteId, tipoCredito, montoSolicitado, plazoMeses, ingresosMensuales, garantia, estado, evaluacion, fecha });
  }

  get cuotaEstimada() {
    return cuotaFija(this.montoSolicitado, LINEAS_CREDITO[this.tipoCredito].tasaMensual, this.plazoMeses);
  }

  /** Nivel de atribución que debe aprobar según el monto. */
  get nivelAprobacion() {
    if (this.montoSolicitado <= 50000000) return 'Analista de crédito';
    if (this.montoSolicitado <= 200000000) return 'Gerente de oficina';
    return 'Comité de crédito';
  }

  /** EvaluacionRiesgo: score, AML y capacidad de pago. */
  registrarEvaluacion({ score, alertaAml }) {
    const capacidad = this.cuotaEstimada <= this.ingresosMensuales * 0.4;
    const cumple = score >= 600 && !alertaAml && capacidad;
    const motivos = [];
    if (score < 600) motivos.push('score inferior a 600');
    if (alertaAml) motivos.push('alerta en listas AML');
    if (!capacidad) motivos.push('la cuota supera el 40 % de los ingresos');
    this.evaluacion = { score, alertaAml, capacidadDePago: capacidad, cumplePolitica: cumple, motivos, nivelRiesgo: score >= 720 ? 'BAJO' : score >= 600 ? 'MEDIO' : 'ALTO' };
    this.estado = EstadoSolicitud.EN_ESTUDIO;
    return this.evaluacion;
  }

  aprobar() {
    if (this.estado !== EstadoSolicitud.EN_ESTUDIO) throw new ErrorDeNegocio('La solicitud debe evaluarse antes de aprobarla.');
    if (!this.evaluacion?.cumplePolitica) throw new ErrorDeNegocio('La solicitud no cumple la política de riesgo: ' + this.evaluacion.motivos.join(', ') + '.');
    this.estado = EstadoSolicitud.APROBADA;
  }

  rechazar() {
    if ([EstadoSolicitud.DESEMBOLSADA, EstadoSolicitud.RECHAZADA].includes(this.estado)) throw new ErrorDeNegocio('La solicitud ya está cerrada.');
    this.estado = EstadoSolicitud.RECHAZADA;
  }

  marcarDesembolsada() {
    if (this.estado !== EstadoSolicitud.APROBADA) throw new ErrorDeNegocio('Solo se desembolsan solicitudes aprobadas.');
    this.estado = EstadoSolicitud.DESEMBOLSADA;
  }

  static desde(obj) {
    return Object.assign(Object.create(SolicitudCredito.prototype), obj);
  }
}

export class Credito {
  constructor({ numero, solicitudId, clienteId, tipoCredito, montoAprobado, plazoMeses, garantia = null, fechaDesembolso = new Date().toISOString() }) {
    const tasaMensual = LINEAS_CREDITO[tipoCredito].tasaMensual;
    Object.assign(this, { numero, solicitudId, clienteId, tipoCredito, montoAprobado, plazoMeses, tasaMensual, garantia, fechaDesembolso,
      saldoCapital: montoAprobado, estado: 'VIGENTE', tipo: 'CREDITO' });
    this.cuotas = this.generarPlanPagos();
  }

  /** Plan de pagos con cuota fija; la última cuota ajusta el redondeo. */
  generarPlanPagos() {
    const valor = cuotaFija(this.montoAprobado, this.tasaMensual, this.plazoMeses);
    const cuotas = [];
    let saldo = this.montoAprobado;
    const base = new Date(this.fechaDesembolso);
    for (let n = 1; n <= this.plazoMeses; n++) {
      const interes = redondear(saldo * this.tasaMensual);
      const capital = n === this.plazoMeses ? redondear(saldo) : redondear(valor - interes);
      saldo = redondear(saldo - capital);
      const vence = new Date(base);
      vence.setMonth(vence.getMonth() + n);
      cuotas.push({ numero: n, fechaVencimiento: vence.toISOString(), capital, interes, total: redondear(capital + interes), estado: 'PENDIENTE' });
    }
    return cuotas;
  }

  get siguienteCuota() {
    return this.cuotas.find((c) => c.estado === 'PENDIENTE') ?? null;
  }

  /** Aplica el pago de la siguiente cuota pendiente y devuelve su desglose. */
  aplicarPago() {
    const cuota = this.siguienteCuota;
    if (!cuota) throw new ErrorDeNegocio('El crédito no tiene cuotas pendientes.');
    cuota.estado = 'PAGADA';
    this.saldoCapital = redondear(this.saldoCapital - cuota.capital);
    if (!this.siguienteCuota) this.estado = 'CANCELADO';
    return cuota;
  }

  static desde(obj) {
    return Object.assign(Object.create(Credito.prototype), obj);
  }
}
