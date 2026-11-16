# Frontend del Sistema de Créditos Vehiculares

Aplicación React, TypeScript y Vite para operaciones de clientes, vehículos y créditos, con permisos del usuario autenticado.

## Ejecución

```text
npm install
npm run dev
npm run build
npm run lint
```

VITE_API_BASE_URL configura el destino de la API propia; por defecto utiliza /api. El JWT de la sesión se incorpora mediante el transporte autenticado de src/api/http.ts.

## Vistas de demostración

Dashboard, Cobranza, Caja, Reportes, Configuración y Sucursales muestran datos de ejemplo. Sus operaciones no están conectadas: los controles sin función y los botones que aparentaban guardar, imprimir o exportar permanecen deshabilitados. Algunos formularios pueden abrirse para revisar el diseño, pero no permiten confirmar operaciones.

La pantalla de Sucursales continúa requiriendo el permiso de lectura existente; el aviso de demostración no sustituye la autorización de la API. El componente de plan de pagos de ejemplo también identifica expresamente sus cuotas ficticias. Clientes, Inventario, Solicitudes de crédito y Usuarios usan sus integraciones existentes.

## Alta de clientes y consulta DNI

ModalNuevoCliente activa la búsqueda cuando el documento es DNI y tiene ocho dígitos ASCII. Después de 350 ms, customerApi.lookupDni solicita POST /customers/identity-lookups a la API propia. El backend decide si utiliza caché o Factiliza.

CatalogFormDialog recibe FormLookup como extensión opcional. useFormLookup controla documento, sesión, intento, cancelación y estados de búsqueda. Solo se completa un campo vacío; se conserva cualquier corrección escrita por el operador mientras se espera. Cambiar documento limpia el nombre y descarta respuestas anteriores.

Guardar permanece bloqueado durante la búsqueda. Un fallo permite Reintentar consulta o completar el nombre manualmente. CE admite de 1 a 15 letras o números ASCII y requiere nombre manual. Editar un cliente existente no consulta automáticamente; tipo/número permanecen inmutables.

La consulta no acredita titularidad ni aprobación crediticia. El nombre continúa editable. No existe token Factiliza en VITE_*, localStorage o contratos del navegador; la credencial externa pertenece exclusivamente al backend.

## Errores

src/api/errorMessages.ts conserva los códigos controlados de identidad para errores de consulta. Los 401/403 de la aplicación mantienen prioridad y no se reinterpretan como saldo externo. customerApi valida que documento y nombre de respuesta puedan utilizarse antes de aplicar el autocompletado.

## Pruebas

Con Node.js 24, instala las versiones fijadas en el lockfile y ejecuta lint, pruebas de utilidades y compilación:

```text
npm ci
npm run check
```

Para las pruebas de navegador en Linux, instala Chromium para Playwright una vez y ejecuta:

```text
npx playwright install chromium
npm run test:browser
```

También se puede utilizar un Chrome instalado: `CHROME_PATH=/usr/bin/google-chrome npm run test:browser`. Estas pruebas compilan apuntando a `/api`, interceptan las solicitudes con datos simulados, bloquean conexiones externas y no consumen la API ni la cuota de identidad reales. Comprueban el registro CE/DNI y la simulación de crédito, incluyendo respuestas antiguas. El comando de navegador es separado de `check` porque necesita un navegador instalado. Si falla la instalación de Chromium por dependencias del sistema, sigue el diagnóstico de Playwright para tu distribución.

La documentación técnica de backend se encuentra en docs/customers/factiliza-dni.md de su repositorio; describe contrato completo, presupuesto local, persistencia y conservación. Mantener esa referencia como fuente de parámetros para evitar valores divergentes entre README.

## Listado de clientes

La pantalla de Clientes consulta `/customers/page` con búsqueda y paginación en el servidor. El catálogo `/customers` continúa utilizándose en otros flujos; la pantalla de solicitudes consulta una página propia. La búsqueda cubre nombre, documento, teléfono y dirección; las tildes deben coincidir. El backend documenta límites, permisos y detalles en `docs/customers/clientes-listado-paginado.md` de su repositorio.

## Inventario paginado

La tabla consulta `/vehicles/page` y el resumen `/vehicles/overview`. Los indicadores y marcas describen toda la sucursal, independientemente de los filtros. El listado de solicitudes obtiene solo los nombres permitidos para cada página. Consulta el contrato en `docs/vehicles/inventario-listado-paginado.md` del backend.

## Selectores de nueva solicitud

Los selectores de clientes y vehículos disponibles consultan páginas del servidor y conservan la selección al buscar. Consulta [el funcionamiento y sus límites](docs/selectores-solicitud.md). El listado de solicitudes consulta una página propia con los nombres permitidos.

## Solicitudes paginadas

La pantalla consulta `/credit-applications/page` y muestra nombres solo si el servidor los entrega según los permisos. La documentación del contrato está en `docs/credit/solicitudes-listado-paginado.md` del backend.