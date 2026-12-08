// Levanta las rutas reales con pool.query reemplazado por un doble (sin base de datos).
const { before, after, beforeEach } = require("node:test");

process.env.JWT_SECRET = "secreto-solo-para-pruebas";

const express = require("express");
const jwt = require("jsonwebtoken");
const { pool } = require("../src/db");

const porDefecto = () => ({ rows: [] });
const bd = { consultas: [], responder: porDefecto };
pool.query = async (sql, params) => {
  bd.consultas.push({ sql, params });
  return bd.responder(sql, params);
};

const app = express();
app.use(express.json());
for (const [ruta, modulo] of [
  ["/autenticacion", "auth"],
  ["/usuarios", "users"],
  ["/clientes", "clients"],
  ["/contratos", "contracts"],
  ["/public/contratos", "public-contracts"],
  ["/auditoria", "audit"],
  ["/empresas", "empresas"],
  ["/roles", "roles"],
  ["/empresa-usuarios", "empresa_usuarios"],
  ["/metricas", "metricas"],
]) {
  app.use(ruta, require(`../src/routes/${modulo}`));
}

let servidor;
let base;
const originales = { log: console.log, error: console.error };

before(async () => {
  console.log = () => {};
  console.error = () => {};
  await new Promise((listo) => {
    servidor = app.listen(0, "127.0.0.1", listo);
  });
  base = `http://127.0.0.1:${servidor.address().port}`;
});

after(() => {
  Object.assign(console, originales);
  servidor.closeAllConnections();
  servidor.close();
});

beforeEach(() => {
  bd.consultas = [];
  bd.responder = porDefecto;
});

function pedir(ruta, { metodo = "GET", cuerpo, formulario, token } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let body = formulario;
  if (cuerpo !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(cuerpo);
  }
  return fetch(base + ruta, { method: metodo, headers, body });
}

const token = (extra = {}, opciones = {}) =>
  jwt.sign(
    { usuarioId: 1, nombreUsuario: "admin", empresaId: 1, rolId: 1, rolNombre: "administrador", ...extra },
    process.env.JWT_SECRET,
    opciones
  );

const tokenEditor = () => token({ usuarioId: 2, nombreUsuario: "editor", rolId: 2, rolNombre: "editor" });

// Registros de auditoría insertados durante la prueba: [usuario, acción, ...]
const auditorias = () =>
  bd.consultas.filter((c) => c.sql.includes("INSERT INTO auditoria")).map((c) => c.params);

const cliente = {
  nombre: "Cliente de Prueba",
  correo: "cliente@prueba.cl",
  telefono: "912345678",
  es_empresa: false,
  rut: "11.111.111-1",
  nombre_fantasia: "Prueba",
  giro_actividad_economica: "Servicios",
  nombre_representante: "Ana Soto",
  cargo_representante: "Gerente",
  correo_representante: "ana@prueba.cl",
  telefono_representante: "912345679",
  relacion_representante: "Representante legal",
  direccion_calle: "Av. Providencia",
  direccion_numero: "100",
  direccion_ciudad: "Santiago",
  direccion_region: "Region Metropolitana",
  sitio_web: "https://www.prueba.cl",
  telefono_corporativo: "223456789",
  nombre_banco: "Banco Estado",
  numero_cuenta: "123456789012",
  titular_cuenta: "Cliente de Prueba",
  metodo_pago: "transferencia",
  dia_pago: "5",
  moneda: "CLP",
};

module.exports = { bd, pedir, token, tokenEditor, auditorias, cliente, jwt };
