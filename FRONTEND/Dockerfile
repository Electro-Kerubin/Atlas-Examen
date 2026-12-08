# Etapa 1: Construcción
FROM node:20 AS builder

WORKDIR /app

# Argumento para la URL de la API
ARG VITE_API_URL=http://localhost:4000

# Docker Desktop a veces deja npm colgado resolviendo IPv6.
# Sin auditoría ni notifier, el install no se queda esperando llamadas extra al registro.
ENV NPM_CONFIG_AUDIT=false \
    NPM_CONFIG_FUND=false \
    NPM_CONFIG_UPDATE_NOTIFIER=false \
    NPM_CONFIG_FETCH_RETRIES=5 \
    NPM_CONFIG_FETCH_TIMEOUT=120000 \
    NODE_OPTIONS=--dns-result-order=ipv4first

COPY package.json package-lock.json ./

# El lockfile ya incluye @rollup/rollup-linux-x64-gnu y @esbuild/linux-x64.
# npm ci instala exactamente esas versiones y no re-resuelve el árbol
# (eso era lo que dejaba este paso minutos sin imprimir nada).
RUN npm ci --no-audit --no-fund --loglevel=info

COPY . .

ENV VITE_API_URL=${VITE_API_URL}

RUN npm run build

# Etapa 2: Producción
FROM nginx:alpine

COPY --from=builder /app/dist /usr/share/nginx/html

COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
