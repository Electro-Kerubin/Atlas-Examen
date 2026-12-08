const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { bd, pedir, token, tokenEditor, auditorias } = require("./ayudas");

const fila = () => ({ rows: [{ id: 7, rol_id: 2, count: "1" }] });
const persona = { nombre_usuario: "maria", contrasena_hash: "Clave.Segura.2026", correo: "maria@atlas.cl" };
const empresa = { nombre: "Altavia", correo: "contacto@altavia.cl" };

const enviar = (ruta, metodo, cuerpo, t) => {
  bd.responder = fila;
  return pedir(ruta, { metodo, cuerpo, token: t });
};
const estado = async (...args) => (await enviar(...args)).status;

describe("Empresas y registro (RF-2)", () => {
  it("registra usuario y empresa, y asigna el rol administrador", async () => {
    assert.equal(await estado("/empresas", "POST", { usuario: persona, empresa }), 201);
    const vinculo = bd.consultas.find((c) => c.sql.includes("INSERT INTO empresa_usuarios"));
    assert.equal(vinculo.params[2], 1);
  });

  it("negativo: rechaza un registro con datos incompletos", async () => {
    assert.equal(await estado("/empresas", "POST", { usuario: {}, empresa: {} }), 400);
  });

  it("edita la empresa y lo deja en auditoría", async () => {
    assert.equal(await estado("/empresas/7", "PUT", empresa, token()), 200);
    assert.match(auditorias()[0][1], /EMPRESAS_ACTUALIZAR/);
  });

  it("[HALLAZGO] el registro usa una transacción para no dejar usuarios huérfanos", async () => {
    await enviar("/empresas", "POST", { usuario: persona, empresa });
    assert.ok(bd.consultas.some((c) => /^BEGIN/i.test(c.sql)), "sin transacción");
  });

  it("[SEGURIDAD] editar una empresa exige token", async () => {
    assert.equal(await estado("/empresas/7", "PUT", empresa), 401);
  });

  it("[SEGURIDAD] eliminar una empresa exige token", async () => {
    assert.equal(await estado("/empresas/7", "DELETE"), 401);
  });

  it("[SEGURIDAD] RB-2: no se puede editar la empresa de otros", async () => {
    assert.equal(await estado("/empresas/7", "PUT", empresa, token({ empresaId: 99 })), 403);
  });
});

describe("Usuarios y roles (RF-3)", () => {
  it("lista solo los usuarios de la empresa del token", async () => {
    await enviar("/empresa-usuarios", "GET", undefined, token());
    assert.deepEqual(bd.consultas[0].params, [1]);
  });

  it("crea un usuario con rol y lo deja en auditoría", async () => {
    assert.equal(await estado("/empresa-usuarios", "POST", { ...persona, rol_id: 2 }, token()), 201);
    assert.match(auditorias()[0][1], /EMPRESA_USUARIOS_CREAR/);
  });

  it("negativo: crear un usuario sin rol responde 400", async () => {
    assert.equal(await estado("/empresa-usuarios", "POST", persona, token()), 400);
  });

  it("negativo: nadie puede cambiar su propio rol", async () => {
    assert.equal(await estado("/usuarios/1", "PUT", { correo: "a@b.cl", rol_id: 2 }, token()), 400);
  });

  it("[SEGURIDAD] el editor no puede crear usuarios administradores", async () => {
    assert.equal(await estado("/empresa-usuarios", "POST", { ...persona, rol_id: 1 }, tokenEditor()), 403);
  });

  it("[SEGURIDAD] el editor no puede cambiar el rol de otro usuario", async () => {
    assert.equal(await estado("/usuarios/7", "PUT", { correo: "a@b.cl", rol_id: 1 }, tokenEditor()), 403);
  });

  for (const [metodo, cuerpo] of [
    ["GET"],
    ["PUT", { empresa_id: 1, usuario_id: 2, rol_id: 1 }],
    ["DELETE"],
  ]) {
    it(`[SEGURIDAD] ${metodo} /empresa-usuarios/:id exige token`, async () => {
      assert.equal(await estado("/empresa-usuarios/7", metodo, cuerpo), 401);
    });
  }
});
