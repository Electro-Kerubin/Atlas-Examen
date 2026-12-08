const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { bd, pedir, token, auditorias, cliente } = require("./ayudas");

const fila = () => ({ rows: [{ id: 7, titulo: "T", nombre_archivo: "a.pdf", document: Buffer.from("%PDF") }] });
const accion = (ruta, metodo, cuerpo) => {
  bd.responder = fila;
  return pedir(ruta, { metodo, cuerpo, token: token() });
};

describe("Auditoría: construcción del registro", () => {
  it("registra usuario y acción", async () => {
    await accion("/clientes", "POST", cliente);
    const [[usuario, texto]] = auditorias();
    assert.equal(usuario, "admin");
    assert.match(texto, /^CLIENTES_CREAR: .*Cliente de Prueba/);
  });

  it("la fecha la asigna la base de datos", () => {
    const esquema = fs.readFileSync(`${__dirname}/../sql/dump-atlas.sql`, "utf8");
    assert.match(esquema, /fecha_hora timestamp with time zone DEFAULT now\(\)/);
  });

  it("[HALLAZGO] el registro incluye la dirección IP", async () => {
    await accion("/clientes", "POST", cliente);
    assert.ok(auditorias()[0].some((v) => /\d+\.\d+\.\d+\.\d+|::1/.test(String(v))), "sin IP");
  });
});

describe("Auditoría: se invoca en las acciones críticas (RF-6.1)", () => {
  const casos = [
    ["crear cliente", "/clientes", "POST", cliente, /CLIENTES_CREAR/],
    ["editar cliente", "/clientes/7", "PUT", cliente, /CLIENTES_ACTUALIZAR/],
    ["eliminar cliente", "/clientes/7", "DELETE", undefined, /CLIENTES_ELIMINAR/],
    ["eliminar contrato", "/contratos/7", "DELETE", undefined, /CONTRATOS_ELIMINAR/],
    ["compartir contrato", "/contratos/7/share", "POST", { password: "clave-1234" }, /CONTRATOS_COMPARTIR/],
    ["eliminar usuario", "/usuarios/7", "DELETE", undefined, /USUARIOS_ELIMINAR/],
  ];

  for (const [nombre, ruta, metodo, cuerpo, esperado] of casos) {
    it(`registra al ${nombre}`, async () => {
      await accion(ruta, metodo, cuerpo);
      assert.match(auditorias()[0]?.[1] ?? "", esperado);
    });
  }

  it("[HALLAZGO] registra la descarga de un documento", async () => {
    await accion("/contratos/7/file/1", "GET");
    assert.equal(auditorias().length, 1);
  });

  it("[HALLAZGO] registra la creación de un usuario", async () => {
    const cuerpo = { nombre_usuario: "nuevo", contrasena_hash: "Clave.Segura.2026", correo: "n@atlas.cl" };
    await accion("/usuarios", "POST", cuerpo);
    assert.equal(auditorias().length, 1);
  });
});

describe("Auditoría: alertas, filtros e integridad", () => {
  it("[SEGURIDAD] 5 intentos fallidos generan una alerta", async () => {
    bd.responder = (sql) =>
      sql.includes("FROM usuarios")
        ? { rows: [{ id: 1, nombre_usuario: "admin", contrasena_hash: "admin" }] }
        : { rows: [] };
    const cuerpo = { nombre_usuario: "admin", password: "x" };
    for (let i = 0; i < 5; i++) await pedir("/autenticacion/login", { metodo: "POST", cuerpo });
    assert.ok(auditorias().some(([, texto]) => /ALERTA|FALLID|BLOQUEO/i.test(texto)), "no hay alerta");
  });

  it("[HALLAZGO] permite filtrar por usuario", async () => {
    await accion("/auditoria?usuario=editor", "GET");
    assert.ok(bd.consultas[0].params.includes("editor"), "el filtro se ignora");
  });

  it("[HALLAZGO] permite filtrar por fecha", async () => {
    await accion("/auditoria?desde=2026-01-01", "GET");
    assert.ok(bd.consultas[0].params.includes("2026-01-01"), "el filtro se ignora");
  });

  it("negativo: leer la auditoría exige token", async () => {
    assert.equal((await pedir("/auditoria")).status, 401);
  });

  it("[SEGURIDAD] nadie sin token puede escribir registros falsos", async () => {
    bd.responder = fila;
    const res = await pedir("/auditoria", { metodo: "POST", cuerpo: { accion: "registro falso" } });
    assert.equal(res.status, 401);
  });
});
