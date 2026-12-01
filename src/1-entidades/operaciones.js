// Capa 1 · Entidades — Operaciones y contabilidad
import { ErrorDeNegocio } from './clientes.js';

/** Plan de cuentas simplificado del banco. */
export const CUENTAS_CONTABLES = Object.freeze({
  1105: 'Disponible (caja y bancos)',
  1405: 'Cartera de créditos',
  2105: 'Depósitos en cuenta corriente',
  2107: 'Certificados de depósito a término',
  2108: 'Depósitos de ahorro',
  4102: 'Ingresos por intereses de cartera',
});

export class Transaccion {
  constructor({ id, tipo, monto, productoId, clienteId, canal = 'WEB', fechaHora = new Date().toISOString() }) {
    if (!(monto > 0)) throw new ErrorDeNegocio('El monto de la transacción debe ser mayor que cero.');
    Object.assign(this, { id, tipo, monto, productoId, clienteId, canal, fechaHora, estado: 'REGISTRADA' });
  }
}

/** Asiento por partida doble: la suma de débitos debe igualar la de créditos. */
export class AsientoContable {
  constructor({ id, transaccionId, descripcion, movimientos, fecha = new Date().toISOString() }) {
    Object.assign(this, { id, transaccionId, descripcion, movimientos, fecha });
    if (!this.estaBalanceado()) throw new ErrorDeNegocio('El asiento contable no está balanceado.');
  }

  estaBalanceado() {
    const suma = (campo) => this.movimientos.reduce((t, m) => t + (m[campo] ?? 0), 0);
    return this.movimientos.length >= 2 && Math.abs(suma('debito') - suma('credito')) < 0.005;
  }
}

export class RegistroAuditoria {
  constructor({ id, usuario, accion, detalle, fechaHora = new Date().toISOString() }) {
    Object.assign(this, { id, usuario, accion, detalle, fechaHora });
  }
}
