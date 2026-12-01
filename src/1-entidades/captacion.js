// Capa 1 · Entidades — Captación (cuentas de ahorro, cuentas corrientes y CDT)
import { ErrorDeNegocio } from './clientes.js';

const redondear = (v) => Math.round(v * 100) / 100;

function validarMonto(monto) {
  if (!Number.isFinite(monto) || monto <= 0) throw new ErrorDeNegocio('El monto debe ser mayor que cero.');
}

/** CuentaDeposito: comportamiento común de ahorro y corriente. */
class CuentaDeposito {
  constructor({ numero, clienteId, saldo = 0, estado = 'ACTIVA', fechaApertura = new Date().toISOString() }) {
    Object.assign(this, { numero, clienteId, saldo, estado, fechaApertura });
  }

  get saldoDisponible() {
    return this.saldo;
  }

  depositar(monto) {
    validarMonto(monto);
    this.saldo = redondear(this.saldo + monto);
  }

  retirar(monto) {
    validarMonto(monto);
    if (monto > this.saldoDisponible) throw new ErrorDeNegocio('Saldo insuficiente para la operación.');
    this.saldo = redondear(this.saldo - monto);
  }
}

export class CuentaAhorro extends CuentaDeposito {
  constructor(datos) {
    super(datos);
    this.tipo = 'AHORRO';
    this.tasaInteresEA = datos.tasaInteresEA ?? 0.045;
  }

  /** Interés de un mes a la tasa efectiva anual de la cuenta. */
  calcularInteresMensual() {
    return redondear(this.saldo * (Math.pow(1 + this.tasaInteresEA, 1 / 12) - 1));
  }

  static desde(obj) {
    return Object.assign(Object.create(CuentaAhorro.prototype), obj);
  }
}

export class CuentaCorriente extends CuentaDeposito {
  constructor(datos) {
    super(datos);
    this.tipo = 'CORRIENTE';
    this.cupoSobregiro = datos.cupoSobregiro ?? 0;
  }

  /** La cuenta corriente puede girar hasta su cupo de sobregiro. */
  get saldoDisponible() {
    return redondear(this.saldo + this.cupoSobregiro);
  }

  static desde(obj) {
    return Object.assign(Object.create(CuentaCorriente.prototype), obj);
  }
}

export class CDT {
  constructor({ numero, clienteId, capital, plazoDias, tasaEA, fechaApertura = new Date().toISOString(), estado = 'VIGENTE' }) {
    validarMonto(capital);
    if (capital < 500000) throw new ErrorDeNegocio('El capital mínimo de un CDT es $500.000.');
    if (![90, 180, 360, 540].includes(plazoDias)) throw new ErrorDeNegocio('Plazo de CDT inválido (90, 180, 360 o 540 días).');
    Object.assign(this, { numero, clienteId, capital, plazoDias, tasaEA, fechaApertura, estado, tipo: 'CDT' });
  }

  get fechaVencimiento() {
    const f = new Date(this.fechaApertura);
    f.setDate(f.getDate() + this.plazoDias);
    return f.toISOString();
  }

  /** Capital más rendimientos al vencimiento. */
  valorAlVencimiento() {
    return redondear(this.capital * Math.pow(1 + this.tasaEA, this.plazoDias / 360));
  }

  static desde(obj) {
    return Object.assign(Object.create(CDT.prototype), obj);
  }
}

/** Tasas efectivas anuales de CDT por plazo. */
export const TASAS_CDT = Object.freeze({ 90: 0.085, 180: 0.092, 360: 0.101, 540: 0.106 });
