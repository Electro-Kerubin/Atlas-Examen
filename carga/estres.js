// Prueba de carga y estrés (NFR-PERF-1 y NFR-PERF-3). Solo contra el entorno local propio.
//   docker compose up -d --build
//   docker run --rm -i -e API_URL=http://host.docker.internal:4451 grafana/k6 run - < carga/estres.js
import http from "k6/http";
import { check, sleep } from "k6";

const API = __ENV.API_URL || "http://localhost:4451";

export const options = {
  stages: [
    { duration: "30s", target: 200 }, // sube a la carga esperada
    { duration: "1m", target: 200 }, // NFR-PERF-3: 200 usuarios concurrentes
    { duration: "30s", target: 600 }, // estrés: 3 veces la carga esperada
    { duration: "30s", target: 0 }, // recuperación
  ],
  thresholds: {
    http_req_duration: ["p(95)<300"], // NFR-PERF-1
    http_req_failed: ["rate<0.01"],
  },
};

export function setup() {
  const res = http.post(`${API}/autenticacion/login`, JSON.stringify({ nombre_usuario: "admin", password: "admin" }), {
    headers: { "Content-Type": "application/json" },
  });
  return { token: res.json("token") };
}

export default function ({ token }) {
  const params = { headers: { Authorization: `Bearer ${token}` } };
  check(http.get(`${API}/clientes`, params), { "clientes 200": (r) => r.status === 200 });
  check(http.get(`${API}/contratos`, params), { "contratos 200": (r) => r.status === 200 });
  sleep(1);
}
