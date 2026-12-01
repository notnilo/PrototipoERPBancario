// Capa 2 · Adaptadores de salida — Gateways hacia sistemas externos (simulados)
// En producción son clientes REST hacia el proveedor KYC, las centrales de riesgo,
// el sistema antifraude/AML y un publicador de eventos sobre Kafka (Amazon MSK).

const LISTA_RESTRICTIVA = new Set(['999999999', '123456789']);

/** Proveedor de verificación de identidad (KYC). */
export class KycGatewaySimulado {
  verificar(cliente) {
    if (LISTA_RESTRICTIVA.has(cliente.documento)) return { aprobado: false, motivo: 'documento en lista restrictiva' };
    return { aprobado: true, motivo: 'identidad verificada' };
  }
}

/** Central de riesgo: score entre 300 y 850, determinístico por documento. */
export class CentralRiesgoSimulada {
  consultarScore(documento) {
    const suma = [...String(documento)].reduce((t, d, i) => t + Number(d) * (i + 3), 0);
    return 300 + ((suma * 37) % 551);
  }
}

/** Sistema antifraude y AML. */
export class AntifraudeSimulado {
  static TOPE_EFECTIVO = 100000000;

  tieneAlertaAml(documento) {
    return LISTA_RESTRICTIVA.has(String(documento));
  }

  esSospechosa({ tipo, monto }) {
    return ['DEPOSITO', 'RETIRO'].includes(tipo) && monto > AntifraudeSimulado.TOPE_EFECTIVO;
  }
}

/** Bus de eventos: conserva lo publicado y avisa a los suscriptores. */
export class PublicadorEventosMemoria {
  eventos = [];
  #suscriptores = [];

  publicar(nombre, datos) {
    const evento = { nombre, datos, fecha: new Date().toISOString() };
    this.eventos.push(evento);
    this.#suscriptores.forEach((s) => s(evento));
  }

  suscribir(manejador) {
    this.#suscriptores.push(manejador);
  }
}
