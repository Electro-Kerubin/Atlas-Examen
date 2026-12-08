# Pruebas de Atlas: cobertura y resultados

Resultados de la ejecución local del 08-12-2026. El código de la aplicación no se modificó.

- ✅ cumple.
- ❌ no cumple: la prueba falla a propósito y es un hallazgo (`[SEGURIDAD]` o `[HALLAZGO]` en su nombre).

| Suite | Total | Pasan | Fallan |
|---|---:|---:|---:|
| Unitarias (`BACKEND/tests`) | 136 | 82 | 54 |
| E2E (`e2e/tests`, Chromium) | 81 | 46 | 35 |

## Cobertura por módulo

| Módulo | Unitarias | E2E |
|---|---|---|
| Autenticación | `autenticacion.test.js` | `autenticacion.spec.ts` |
| Gestión de clientes | `clientes.test.js` | `clientes.spec.ts` |
| Contratos y documentos | `contratos.test.js` | `contratos.spec.ts` |
| Auditoría | `auditoria.test.js` | `auditoria.spec.ts` |
| Registro y empresas | `usuarios-empresas.test.js` | `usuarios-empresas.spec.ts` |
| Usuarios y roles | `usuarios-empresas.test.js` | `usuarios-empresas.spec.ts` |
| Contratos compartidos | `compartir-metricas.test.js` | `compartir-panel.spec.ts` |
| Panel de métricas | `compartir-metricas.test.js` | `compartir-panel.spec.ts` |

## E2E con Playwright

### Autenticación (`autenticacion.spec.ts`)

| Caso | Requisito | Resultado |
|---|---|---|
| Login exitoso redirige al dashboard | RF-1.1 | ✅ |
| Credenciales inválidas muestran error | RF-1.1 | ✅ |
| Campos vacíos no permiten ingresar | NFR-USAB-4 | ✅ |
| Campos vacíos muestran un mensaje | NFR-USAB-4 | ❌ |
| Bloqueo tras 5 intentos fallidos | RF-1.3 | ❌ |
| Después de salir, "atrás" no recupera la sesión | RF-1.2 | ✅ |
| Ruta protegida sin sesión redirige al login | NFR-SEG-4 | ✅ |
| El editor no entra a editar la empresa ni ve "eliminar" | RF-3.2 | ✅ |
| El editor no ve el menú de usuarios ni "crear cliente" | RF-3.2 | ❌ |
| El login no publica credenciales por defecto | NFR-SEG | ❌ |

### Clientes (`clientes.spec.ts`)

| Caso | Requisito | Resultado |
|---|---|---|
| Crear, editar y eliminar con confirmación | RF-4.1, RF-4.2 | ✅ |
| Búsqueda de un cliente existente e inexistente (API) | RF-4.2 | ✅ |
| El listado permite filtrar | RF-4.2 | ❌ |
| Campos obligatorios y correo mal escrito | RF-4.3 | ✅ |
| Rechazo de RUT inválido | RF-4.3 | ❌ |
| Rechazo de RUT duplicado y respuesta 409 ante correo duplicado | RF-4.3 | ❌ |

### Contratos (`contratos.spec.ts`)

| Caso | Requisito | Resultado |
|---|---|---|
| Subir un PDF válido y verlo | RF-5.2 | ✅ |
| Rechazar un archivo que no es PDF (interfaz) | RF-5.2 | ✅ |
| Adjuntar PNG (el ERS lo permite) | RF-5.2 | ❌ |
| Rechazar un archivo sobre 10 MB | RF-5.2 | ✅ |
| Descargar un documento | RF-5.3 | ✅ |
| Clic en la lista abre el detalle | RF-5.1 | ❌ |
| La lista muestra la fecha registrada (hora de Chile) | RF-5.4 | ❌ |
| Descargar sin sesión y ver el contrato de otra empresa | RB-2, NFR-SEG-4 | ❌ |

### Auditoría (`auditoria.spec.ts`)

| Caso | Requisito | Resultado |
|---|---|---|
| Editar un cliente aparece en el log | RF-6.1 | ✅ |
| Logins fallidos generan una alerta | Módulo de auditoría | ❌ |
| Filtrar por usuario o fecha | Módulo de auditoría | ❌ |

### Registro, empresas, usuarios y roles (`usuarios-empresas.spec.ts`)

| Caso | Requisito | Resultado |
|---|---|---|
| Registrar usuario y empresa, y entrar como administrador | RF-2.1 a RF-2.3 | ✅ |
| Editar los datos de la empresa | RF-2.2 | ✅ |
| Un registro fallido no deja el usuario creado | RF-2 | ❌ |
| Crear un usuario y cambiar su rol | RF-3.1, RF-3.3 | ✅ |
| Eliminar un usuario | RF-3.3 | ❌ |
| El editor no ve "crear usuario" ni edita a otros | RF-3.2 | ✅ |
| El editor no puede crear un administrador por la API | RF-3.2 | ❌ |

### Contratos compartidos y panel (`compartir-panel.spec.ts`)

| Caso | Requisito | Resultado |
|---|---|---|
| Generar un enlace desde la interfaz (la pantalla queda en blanco) | ERS 2.2 | ❌ |
| Acceder con la clave, rechazar clave incorrecta, desactivar | ERS 2.2 | ✅ |
| Métricas de la empresa y contratos vencidos | RF-5.4 | ✅ |

## Casos de prueba CP-01 a CP-30

Pruebas que completan el documento "Casos de prueba Atlas": `e2e/tests/casos-prueba.spec.ts` y, para CP-05, `BACKEND/tests/autenticacion.test.js`. El resto de cada caso está en las suites por módulo.

| Caso | Qué agrega la prueba | Resultado |
|---|---|---|
| CP-03 | Inyección SQL en el login | ✅ |
| CP-04 | El token deja de servir tras el logout | ❌ |
| CP-05 | El bloqueo dura 15 minutos | ❌ |
| CP-07 | Política de contraseñas en la pantalla de registro | ❌ |
| CP-08 | Mensaje ante correo de empresa repetido (muestra el error de la base de datos) | ❌ |
| CP-09 | Validación de nombre y correo de la empresa | ✅ |
| CP-11 | El usuario creado puede iniciar sesión | ✅ |
| CP-12 | El editor no crea contratos ni entra a `/clientes/nuevo` | ❌ |
| CP-14 | Cambio de rol desde la pantalla | ✅ |
| CP-15 | El usuario eliminado no puede ingresar | ❌ |
| CP-20 | Paginación de clientes | ✅ |
| CP-22 | El contrato con fechas incoherentes no se crea | ✅ |
| CP-22 | El mensaje explica el problema de las fechas | ❌ |
| CP-23 | Varios PDF a la vez | ✅ |
| CP-23 | Adjuntar DOC, PPT y JPG | ❌ |
| CP-24 | Subida y descarga de 9 MB en 10 segundos o menos (API, equipo local) | ✅ |
| CP-25 | Etiquetas Vigente, por vencer y Vencido | ✅ |
| CP-27 | Auditoría al crear y editar contratos | ✅ |
| CP-28 | Auditoría al editar usuarios | ✅ |
| CP-29 | La subida de un documento queda registrada como tal | ❌ |

## Pruebas unitarias

| Punto | Resultado | Observación |
|---|---|---|
| Hash y comparación de contraseñas | ❌ | Se guardan y comparan en texto plano |
| JWT expirado, firma inválida, `alg none` | ✅ | |
| Contador de intentos y bloqueo | ❌ | No existe |
| Permisos por rol | ❌ | El backend no revisa el rol al crear, editar o eliminar |
| Validador de RUT y teléfono | ❌ | Solo se exige que no estén vacíos |
| Validador de correo | ✅ | |
| Crear, editar y eliminar con repositorio simulado | ✅ | La eliminación es física, no lógica |
| Rechazo de duplicados | ❌ | Responde error 500 |
| Búsqueda y filtrado | ✅ | Consultas parametrizadas |
| Tipo de archivo (MIME y magic bytes) | ❌ | El servidor acepta cualquier archivo |
| Tamaño máximo | ❌ | Rechaza justo 10 MB y responde 500 al exceder |
| Cifrado y descifrado | ❌ | No hay funciones de cifrado |
| Nombres o rutas no predecibles | ✅ | Token de 256 bits en enlaces compartidos |
| Registro de auditoría (usuario, acción, fecha) | ✅ | |
| IP en el registro | ❌ | No se guarda |
| Regla de alerta | ❌ | No existe |
| La auditoría se llama en las acciones | ❌ | Falta en descarga de documentos y creación de usuarios |

Además, en los módulos restantes: editar o eliminar empresas y los vínculos usuario-empresa no exige token, el registro no usa transacción, la clave de un enlace compartido viaja en la URL y no tiene límite de intentos. Las métricas y su cálculo de días funcionan.

No hay funciones propias de hash, bloqueo, cifrado ni alerta que probar en aislamiento, así que esos puntos se verifican por el comportamiento de las rutas.

## Pruebas que buscan provocar fallos

| Tipo | Dónde |
|---|---|
| Negativas | Casos `negativo:` en todas las suites |
| Destructivas | `e2e/tests/robustez.spec.ts` |
| Robustez | `robustez.test.js` y `robustez.spec.ts` |
| Conjetura de errores | `robustez.test.js` |
| Valores límite | `robustez.test.js`, `contratos.test.js` |
| Fuzzing | `robustez.test.js` (semilla fija, reproducible) |
| Estrés | `carga/estres.js` (manual) |

## Estrés (k6, hasta 600 usuarios)

| Umbral | Requisito | Resultado |
|---|---|---|
| Menos de 1 % de errores | NFR-PERF-3 | ✅ 0 % en 44.975 peticiones |
| p95 menor a 300 ms | NFR-PERF-1 | ❌ 1,11 s |

La medición se hizo en un equipo local con otros contenedores activos y sobre toda la ejecución, incluida la fase de 600 usuarios. No equivale a "carga normal" ni a un entorno de producción.

## Cómo ejecutar

```bash
cd BACKEND && npm ci && node --test "tests/**/*.test.js"

docker compose up -d --build
cd e2e && npm ci && npx playwright install chromium && npm test

# Estrés (desde la raíz)
docker run --rm -i -e API_URL=http://host.docker.internal:4451 grafana/k6 run - < carga/estres.js
```
