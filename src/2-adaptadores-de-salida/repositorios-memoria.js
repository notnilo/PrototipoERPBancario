// Capa 2 · Adaptadores de salida — Repositorios
// Implementan el puerto Repositorio { guardar, buscar, todos } que usan los casos de uso.
// En producción cada uno se reemplaza por un repositorio sobre Aurora PostgreSQL
// (Core Banking y ERP) sin tocar las capas internas.

export class RepositorioMemoria {
  #datos = new Map();
  #clave;

  constructor(clave = 'id') {
    this.#clave = clave;
  }

  guardar(entidad) {
    this.#datos.set(String(entidad[this.#clave]), entidad);
    return entidad;
  }

  buscar(id) {
    return this.#datos.get(String(id)) ?? null;
  }

  todos() {
    return [...this.#datos.values()];
  }
}

export function crearRepositorios() {
  return {
    clientes: new RepositorioMemoria('id'),
    cuentas: new RepositorioMemoria('numero'),
    cdts: new RepositorioMemoria('numero'),
    solicitudes: new RepositorioMemoria('id'),
    creditos: new RepositorioMemoria('numero'),
    transacciones: new RepositorioMemoria('id'),
    asientos: new RepositorioMemoria('id'),
    auditoria: new RepositorioMemoria('id'),
  };
}
