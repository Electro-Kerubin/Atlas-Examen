const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { bd, pedir, token, auditorias, cliente } = require("./ayudas");
const { clienteSchema } = require("../src/validations/clients");

const valido = (campo, valor) => clienteSchema.isValid({ ...cliente, [campo]: valor });
const unaFila = () => ({ rows: [{ id: 7 }] });
const crear = () => pedir("/clientes", { metodo: "POST", cuerpo: cliente, token: token() });
const eliminar = (id) => pedir(`/clientes/${id}`, { metodo: "DELETE", token: token() });

describe("Clientes: validadores", () => {
  it("acepta un cliente completo", async () => {
    assert.equal(await clienteSchema.isValid(cliente), true);
  });

  for (const campo of ["nombre", "rut", "correo", "telefono", "numero_cuenta"]) {
    it(`negativo: ${campo} es obligatorio`, async () => {
      assert.equal(await valido(campo, ""), false);
    });
  }

  it("negativo: rechaza un correo mal escrito", async () => {
    assert.equal(await valido("correo", "ana@@prueba"), false);
  });

  it("[HALLAZGO] RF-4.3: rechaza un RUT con dígito verificador incorrecto", async () => {
    assert.equal(await valido("rut", "11.111.111-9"), false);
  });

  it("[HALLAZGO] RF-4.3: rechaza un RUT con texto", async () => {
    assert.equal(await valido("rut", "no-es-un-rut"), false);
  });

  it("[HALLAZGO] RF-4.3: rechaza un teléfono con letras", async () => {
    assert.equal(await valido("telefono", "abcdefgh"), false);
  });

  it("[HALLAZGO] valor límite: el servidor rechaza el día de pago 32", async () => {
    assert.equal(await valido("dia_pago", "32"), false);
  });
});

describe("Clientes: crear, editar y eliminar (repositorio simulado)", () => {
  it("crea el cliente en la empresa del token", async () => {
    bd.responder = unaFila;
    assert.equal((await crear()).status, 201);
    assert.equal(bd.consultas[0].params.at(-1), 1);
  });

  it("edita solo dentro de la empresa del token", async () => {
    bd.responder = unaFila;
    const res = await pedir("/clientes/7", { metodo: "PUT", cuerpo: cliente, token: token() });
    assert.equal(res.status, 200);
    assert.match(bd.consultas[0].sql, /empresa_id/);
  });

  it("elimina y deja registro en auditoría", async () => {
    bd.responder = unaFila;
    assert.equal((await eliminar(7)).status, 200);
    assert.match(auditorias()[0][1], /CLIENTES_ELIMINAR/);
  });

  it("negativo: responde 404 al eliminar un cliente inexistente", async () => {
    assert.equal((await eliminar(999)).status, 404);
  });

  it("[HALLAZGO] RF-4: la eliminación es lógica, no física", async () => {
    bd.responder = unaFila;
    await eliminar(7);
    assert.doesNotMatch(bd.consultas[0].sql, /^\s*DELETE/i);
  });

  it("[HALLAZGO] un cliente duplicado responde 409", async () => {
    bd.responder = () => {
      throw Object.assign(new Error("duplicate key value"), { code: "23505" });
    };
    assert.equal((await crear()).status, 409);
  });
});

describe("Clientes: búsqueda y filtros", () => {
  const buscar = (nombre) => pedir(`/clientes/search?name=${encodeURIComponent(nombre)}`, { token: token() });

  it("filtra por nombre dentro de la empresa", async () => {
    await buscar("Biotec");
    assert.deepEqual(bd.consultas[0].params, ["%Biotec%", 1]);
  });

  it("negativo: una búsqueda sin coincidencias devuelve una lista vacía", async () => {
    assert.deepEqual(await (await buscar("zzz-no-existe")).json(), []);
  });

  it("[SEGURIDAD] la búsqueda usa consultas parametrizadas (inyección SQL)", async () => {
    const ataque = "' OR '1'='1";
    await buscar(ataque);
    assert.ok(!bd.consultas[0].sql.includes(ataque));
  });
});

describe("Clientes: cifrado en reposo", () => {
  it("[SEGURIDAD] NFR-SEG-3: el número de cuenta se guarda cifrado", async () => {
    bd.responder = unaFila;
    await crear();
    assert.ok(!bd.consultas[0].params.includes(cliente.numero_cuenta), "se guardó en texto plano");
  });
});
