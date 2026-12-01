// Punto de entrada: arma la aplicación y levanta el servidor.
//   npm start   ->  http://localhost:3000
import { crearAplicacion } from './src/4-infraestructura/contenedor.js';
import { crearServidor } from './src/4-infraestructura/servidor.js';

const PUERTO = Number(process.env.PORT ?? 3000);
const { casos } = crearAplicacion({ conDatosDemo: true });

crearServidor(casos).listen(PUERTO, () => {
  console.log(`ERP Bancario (prototipo) en http://localhost:${PUERTO}`);
});
