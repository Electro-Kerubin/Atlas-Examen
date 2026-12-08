# Pipeline DevSecOps de Atlas

Definido en `.github/workflows/devsecops.yml`. Se ejecuta con push o pull request a `main` y `qa`, o manualmente.

## Flujo

```mermaid
flowchart LR
  S[Gitleaks<br/>secretos] --> B[Build backend]
  S --> F[Lint y build frontend]
  S --> C[Snyk SCA]
  B --> U[Pruebas unitarias]
  U --> Q[SonarCloud SAST]
  F --> Q
  U --> E[Playwright E2E]
  F --> E
  U --> Z[Staging + OWASP ZAP]
  F --> Z
  C --> D[Deploy a GHCR<br/>solo push a main]
  Q --> D
  E --> D
  Z --> D
```

## Secretos y variables

En GitHub: `Settings` > `Secrets and variables` > `Actions`.

| Nombre | Tipo | Uso | Si falta |
|---|---|---|---|
| `SNYK_TOKEN` | Secreto | Análisis de dependencias | Se omite el análisis y queda un aviso |
| `SONAR_TOKEN` | Secreto | Análisis estático | Se omite el análisis y queda un aviso |
| `SONAR_ORGANIZATION` | Variable | Organización en SonarCloud | Falla el análisis (con token definido) |
| `SONAR_PROJECT_KEY` | Variable | Clave del proyecto en SonarCloud | Falla el análisis (con token definido) |
| `SECURITY_GATE` | Variable | `true` hace que los controles bloqueen | Solo informan |
| `PRODUCTION_API_URL` | Variable | URL de la API para la imagen del frontend | `http://localhost:4451` |

En SonarCloud hay que desactivar *Automatic Analysis* para que no choque con el análisis del pipeline.

## Criterios

- **Bloquean siempre:** instalación de dependencias, sintaxis del backend, build del frontend, arranque del staging y pruebas de humo.
- **Bloquean solo con `SECURITY_GATE = true`:** Gitleaks, lint, pruebas unitarias, Playwright, Snyk, SonarCloud y ZAP.

El sistema es intencionalmente vulnerable, así que las pruebas marcadas `[SEGURIDAD]` fallan mientras el defecto exista. Con el criterio activado, el deploy queda detenido.

## Reportes (artefactos de cada ejecución)

`reporte-gitleaks`, `reporte-unitarias`, `cobertura-backend`, `reporte-snyk-BACKEND`, `reporte-snyk-FRONTEND`, `reporte-playwright`, `reporte-zap-frontend`, `reporte-zap-api`.

## Ejecutar las pruebas en local

```bash
# Unitarias (Node 22 o superior)
cd BACKEND && npm ci && node --test "tests/**/*.test.js"

# E2E, con la aplicación levantada
docker compose up -d --build
cd e2e && npm ci && npx playwright install chromium && npm test
```
