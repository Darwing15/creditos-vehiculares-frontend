# Frontend del Sistema de Créditos Vehiculares

Aplicación React, TypeScript y Vite para administrar clientes, inventario, solicitudes, créditos, Cobranza, Caja y reportes. La sesión determina las autoridades disponibles y la sucursal operativa.

## Ejecución

```text
npm install
npm run dev
npm run build
npm run lint
```

VITE_API_BASE_URL configura el destino de la API propia; por defecto utiliza /api. El JWT de la sesión se incorpora mediante el transporte autenticado de src/api/http.ts.

## Configuración del sistema

La configuración global requiere `settings:read` para consultar y `settings:write` para guardar. Permite editar la identidad fiscal y el máximo de cuotas de solicitudes nuevas. Las reglas vigentes de interés son informativas. Factiliza muestra el estado local de la consulta de DNI y su credencial se administra en el backend.

## Dashboard

El panel comienza en la sede de la sesión. El permiso `dashboard:all-branches` habilita un selector de solo lectura para consultar otra sede o el consolidado. El selector exige además al menos una lectura de Créditos o Cobranza y se limita al panel, el historial y la descarga CSV. Las sedes inactivas mantienen su histórico. La selección no cambia la sede operativa. En bases nuevas, el backend incluye este permiso en V2. Para bases que ya ejecutaron una versión anterior de V2, revisar la guía de inicialización y despliegue del backend. Desplegar primero el backend y volver a iniciar sesión.

En Usuarios → Roles y permisos se puede crear un rol SUPERVISOR con `dashboard:all-branches`, `credit-applications:read` y `payments:read`. Habilita ambas secciones del panel y las consultas locales de esos módulos y Reportes. Omitir la lectura correspondiente para ocultar un bloque.

El panel consulta los indicadores y el historial de pagos de la selección. Las ventas y los créditos requieren `credit-applications:read`. Los ingresos, la mora y el historial requieren `payments:read`. El gráfico muestra seis meses en la moneda seleccionada y el CSV incluye los indicadores autorizados y los tres pagos recientes. La fecha comercial se calcula en hora de Lima.

## Campana de vencimientos

Con `payments:read`, la campana consulta el total de cuotas pendientes de la sede de la sesión para hoy y los próximos siete días en horario de Lima. Al abrirla muestra ocho por página, con cliente, crédito, cuota, fecha, moneda y saldo. La consulta se actualiza cada cinco minutos con la pestaña visible, al recuperar el foco, al abrir el panel y tras un pago o una formalización. También se puede actualizar manualmente. No hay avisos fuera de la aplicación ni cambios en las reglas de cobro.

## Caja chica

Caja muestra las 20 sesiones más recientes de la sucursal autenticada, con movimientos paginados y arqueos de cierre. Requiere `cash:read` para consultar y `cash:write` para abrir, registrar ingresos o egresos en efectivo y cerrar. El arqueo compara el monto contado con el efectivo esperado de la sesión. Los pagos en efectivo de Cobranza ingresan a la sesión abierta de la sucursal.

## Cobranza

Cobranza muestra cuotas vencidas y cuotas que vencen hoy, con búsqueda, tramos de atraso e indicadores por moneda. Requiere `payments:read` para consultar y `payments:write` para registrar pagos. Las transferencias se registran con el número de operación en la moneda del crédito. Yape está disponible para cuotas en soles y requiere el número de operación.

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

También se puede utilizar Chrome instalado con `CHROME_PATH=/usr/bin/google-chrome npm run test:browser`. Estas pruebas compilan apuntando a `/api`, interceptan solicitudes con datos simulados y bloquean conexiones externas. Cubren los catálogos, el registro CE/DNI, el flujo de solicitudes y cronogramas, Cobranza, Caja, Dashboard, Reportes y Configuración. El comando de navegador se ejecuta por separado de `check` y requiere Chromium o Chrome.

La documentación técnica de backend se encuentra en docs/customers/factiliza-dni.md de su repositorio; describe contrato completo, presupuesto local, persistencia y conservación. Mantener esa referencia como fuente de parámetros para evitar valores divergentes entre README.

## Listado de clientes

La pantalla de Clientes consulta `/customers/page` con búsqueda y paginación en el servidor. El catálogo `/customers` continúa utilizándose en otros flujos; la pantalla de solicitudes consulta una página propia. La búsqueda cubre nombre, documento, teléfono y dirección; las tildes deben coincidir. El backend documenta límites, permisos y detalles en `docs/customers/clientes-listado-paginado.md` de su repositorio.

## Inventario paginado

La tabla consulta `/vehicles/page` y el resumen `/vehicles/overview`. Los indicadores y marcas describen toda la sucursal, independientemente de los filtros. El listado de solicitudes obtiene solo los nombres permitidos para cada página. Consulta el contrato en `docs/vehicles/inventario-listado-paginado.md` del backend.

## Selectores de nueva solicitud

Los selectores de clientes y vehículos disponibles consultan páginas del servidor y conservan la selección al buscar. Consulta [el funcionamiento y sus límites](docs/selectores-solicitud.md). El listado de solicitudes consulta una página propia con los nombres permitidos.

## Solicitudes paginadas

La pantalla consulta `/credit-applications/page` y muestra nombres solo si el servidor los entrega según los permisos. La documentación del contrato está en `docs/credit/solicitudes-listado-paginado.md` del backend.

## Resolución y formalización

La pantalla consulta el nombre actual del responsable de la resolución. La propuesta de una solicitud aprobada muestra importes de capital e interés sin fechas. Para formalizar en el piloto, el operador declara la firma e ingresa la fecha y hora de firma y el primer vencimiento. La confirmación guarda el crédito y el cronograma e identifica el vehículo como vendido. El cronograma del crédito guardado se imprime desde el navegador. El calendario de feriados, las ventanas del primer vencimiento y la mora provisional siguen sujetos a validación. El backend documenta el contrato en `docs/credit/formalizacion-propuesta.md`.

## Reportes operativos

La pantalla presenta Colocación de Créditos, Mora y Carteras y Eficiencia de Asesores con fechas y permisos propios de cada reporte. La tabla se pagina en el servidor. Las descargas XLSX y PDF se generan al solicitarlas y usan la sucursal autenticada. El contrato está en `docs/reports/operativos.md` del backend.
