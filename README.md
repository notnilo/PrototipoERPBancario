# Prototipo ERP Bancario Integral Cloud

Taller final de Diseño de Software · Grupo 7

Prototipo funcional del ERP bancario diseñado con **Clean Architecture**: un backend con API REST y una interfaz web que la consume. Cubre el recorrido principal del Core Banking: clientes, captación, colocación, operaciones, contabilidad y auditoría.

**Demo en línea, sin instalar nada:** https://notnilo.github.io/PrototipoERPBancario/

## Dos formas de verlo

| Modo | Cómo | Qué se ejecuta |
| --- | --- | --- |
| Demo en GitHub Pages | Abrir el enlace de arriba | GitHub Pages no ejecuta servidores, así que las mismas capas del backend (entidades, casos de uso, adaptadores y rutas) corren en el navegador |
| Backend local | `npm start` y abrir http://localhost:3000 | El servidor Node expone la API REST y la interfaz la llama por HTTP |

En los dos modos el código de negocio es el mismo: `src/4-infraestructura/rutas.js` atiende las peticiones tanto del servidor HTTP como de la demo. Es la independencia de la infraestructura que busca Clean Architecture.

El backend requiere Node.js 20 o superior y no tiene dependencias, así que no hace falta `npm install`.

```bash
npm start        # http://localhost:3000
npm test         # pruebas de casos de uso y de la API
```

## Arquitectura

El código sigue las cuatro capas del modelo de Enterprise Architect (template ArqClean). Las dependencias apuntan siempre hacia las entidades.

| Carpeta | Capa | Contenido |
| --- | --- | --- |
| `src/1-entidades` | 1. Capa entidades | Cliente, CuentaAhorro, CuentaCorriente, CDT, SolicitudCredito, Credito, Transaccion, AsientoContable, RegistroAuditoria y sus reglas de negocio |
| `src/2-adaptadores-de-salida` | 2. Adaptadores de salida | Repositorios y gateways hacia sistemas externos (KYC, central de riesgo, antifraude, bus de eventos) |
| `src/3-casos-de-uso` | 3. Casos de uso o servicios | La lógica de UC-001 a UC-010, más las consultas de contabilidad, tablero y auditoría |
| `src/4-infraestructura` | 4. Infraestructura, frameworks y drivers | Servidor HTTP, rutas de la API y raíz de composición |
| `index.html` y `web` | Canal web | Interfaz que solo llama a la API |

Los casos de uso solo conocen puertos (interfaces). `src/4-infraestructura/contenedor.js` es el único archivo que decide qué adaptador implementa cada puerto.

## Qué es real y qué es simulado

| Elemento | En el prototipo | En la arquitectura objetivo (AWS) |
| --- | --- | --- |
| Reglas de negocio y casos de uso | Reales | Las mismas |
| Persistencia | En memoria; se reinicia con el servidor o al recargar la demo | Aurora PostgreSQL Multi-AZ |
| KYC, central de riesgo, antifraude y AML | Simulados con reglas fijas | Servicios externos por REST |
| Bus de eventos | En memoria | Amazon MSK (Kafka) |
| Despliegue | GitHub Pages (demo) o un proceso Node local | Contenedores en Amazon EKS detrás de API Gateway |
| Autenticación | No hay; el selector de usuario solo etiqueta la auditoría | IAM Identity Center y Cognito con MFA |

Reglas simuladas útiles para la demostración:

- Los documentos `999999999` y `123456789` están en la lista restrictiva: el KYC los rechaza.
- Un depósito o retiro mayor a $100.000.000 se bloquea por antifraude y queda auditado.
- Un crédito se aprueba con score de 600 o más, sin alerta AML y con cuota de hasta el 40 % de los ingresos.

## Casos de uso cubiertos

| Caso de uso | Dónde probarlo | Ruta de la API |
| --- | --- | --- |
| UC-001 Registrar y administrar clientes | Clientes | `POST /api/clientes` |
| UC-002 y UC-003 Abrir cuenta de ahorro o corriente | Captación | `POST /api/cuentas` |
| UC-004 Constituir CDT | Captación | `POST /api/cdts` |
| UC-005 Consultar saldos y movimientos | Captación | `GET /api/productos` |
| UC-006 Solicitar crédito | Colocación | `POST /api/solicitudes` |
| UC-007 Evaluar y aprobar crédito | Colocación | `POST /api/solicitudes/:id/evaluar`, `/aprobar`, `/rechazar` |
| UC-008 Desembolsar crédito | Colocación | `POST /api/solicitudes/:id/desembolsar` |
| UC-009 Administrar cuotas y amortizaciones | Colocación | `POST /api/creditos/:numero/pagos` |
| UC-010 Gestionar pagos y recaudos | Captación | `POST /api/cuentas/:numero/depositos`, `/retiros` |
| UC-012 Contabilidad bancaria | Contabilidad y auditoría | `GET /api/asientos` |
| UC-018 BI (tablero) | Tablero | `GET /api/tablero` |
| UC-019 Auditoría y trazabilidad | Contabilidad y auditoría | `GET /api/auditoria` |

Toda operación monetaria queda registrada como transacción, contabilizada en un asiento por partida doble, publicada como evento y auditada.
