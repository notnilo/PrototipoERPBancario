// Capa 1 · Entidades — Clientes (CRM)
// Reglas de negocio puras: no conocen bases de datos, canales ni nube.

export class ErrorDeNegocio extends Error {
  constructor(mensaje) {
    super(mensaje);
    this.name = 'ErrorDeNegocio';
  }
}

export const EstadoKyc = Object.freeze({ PENDIENTE: 'PENDIENTE', APROBADO: 'APROBADO', RECHAZADO: 'RECHAZADO' });
export const TipoCliente = Object.freeze({ PERSONA: 'PERSONA', EMPRESA: 'EMPRESA' });

export class Cliente {
  constructor({ id, tipo, documento, nombre, ciudad, segmento = 'MASIVO', estadoKyc = EstadoKyc.PENDIENTE, expediente = [] }) {
    if (!Object.values(TipoCliente).includes(tipo)) throw new ErrorDeNegocio('Tipo de cliente inválido.');
    if (!/^\d{6,12}$/.test(String(documento ?? ''))) throw new ErrorDeNegocio('El documento debe tener entre 6 y 12 dígitos.');
    if (!nombre || nombre.trim().length < 3) throw new ErrorDeNegocio('El nombre o razón social es obligatorio.');
    if (!ciudad) throw new ErrorDeNegocio('La ciudad es obligatoria.');
    Object.assign(this, { id, tipo, documento: String(documento), nombre: nombre.trim(), ciudad, segmento, estadoKyc, expediente });
  }

  /** Un cliente solo puede abrir productos con KYC aprobado. */
  esVinculable() {
    return this.estadoKyc === EstadoKyc.APROBADO;
  }

  registrarKyc(aprobado, motivo) {
    this.estadoKyc = aprobado ? EstadoKyc.APROBADO : EstadoKyc.RECHAZADO;
    this.adjuntarAlExpediente(`Verificación KYC: ${this.estadoKyc}${motivo ? ' — ' + motivo : ''}`);
  }

  /** ExpedienteDigital: documentos y evidencias del cliente. */
  adjuntarAlExpediente(descripcion, fecha = new Date().toISOString()) {
    this.expediente.push({ fecha, descripcion });
  }

  static desde(obj) {
    return Object.assign(Object.create(Cliente.prototype), obj);
  }
}
