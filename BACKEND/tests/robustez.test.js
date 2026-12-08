// Pruebas negativas, de valores límite, fuzzing y conjetura de errores.
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { bd, pedir, token } = require("./ayudas");
const { createUserSchema, updateUserSchema } = require("../src/validations/users");
const { createContractSchema } = require("../src/validations/contracts");
const { createEmpresaSchema } = require("../src/validations/empresas");
const { createEmpresaUsuarioSchema } = require("../src/validations/empresa_usuarios");

const usuario = { nombre_usuario: "maria", contrasena_hash: "Clave.Segura.2026", correo: "maria@atlas.cl" };
const contrato = { cliente_id: 1, titulo: "Contrato", fecha_inicio: "2026-01-01", fecha_fin: "2026-12-31" };

describe("Valores límite", () => {
  const limites = [
    ["nombre_usuario", createUserSchema, usuario, "nombre_usuario", 3, 50],
    ["título de contrato", createContractSchema, contrato, "titulo", 3, 255],
    ["nombre de empresa", createEmpresaSchema, { correo: "a@b.cl" }, "nombre", 2, 255],
  ];

  for (const [nombre, esquema, base, campo, min, max] of limites) {
    for (const [largo, esperado] of [[min - 1, false], [min, true], [max, true], [max + 1, false]]) {
      it(`${nombre} con ${largo} caracteres: ${esperado ? "válido" : "inválido"}`, async () => {
        assert.equal(await esquema.isValid({ ...base, [campo]: "a".repeat(largo) }), esperado);
      });
    }
  }

  it("contrato que inicia y termina el mismo día: válido", async () => {
    assert.equal(await createContractSchema.isValid({ ...contrato, fecha_fin: "2026-01-01" }), true);
  });

  for (const cliente_id of [0, -1, 1.5, "abc"]) {
    it(`negativo: cliente_id ${cliente_id} es inválido`, async () => {
      assert.equal(await createContractSchema.isValid({ ...contrato, cliente_id }), false);
    });
  }

  it("negativo: una actualización sin campos es inválida", async () => {
    assert.equal(await updateUserSchema.isValid({}), false);
  });

  it("negativo: asignar un rol exige usuario_id o los datos del usuario", async () => {
    assert.equal(await createEmpresaUsuarioSchema.isValid({ rol_id: 1 }), false);
  });
});

// Generador con semilla fija: un fallo se puede reproducir.
let semilla = 20261207;
const azar = (n) => {
  semilla = (semilla * 48271) % 2147483647;
  return semilla % n;
};
const FRAGMENTOS = ["'", '"', "<script>", "../", "%00", "\u0000", "ñ", "😀", " ", ";--", "{{7*7}}", "A".repeat(500)];
const RAROS = [null, true, -1, 1e308, [], {}, [{}], { $ne: null }];
const basura = () => {
  if (azar(3) === 0) return RAROS[azar(RAROS.length)];
  return Array.from({ length: azar(6) }, () => FRAGMENTOS[azar(FRAGMENTOS.length)]).join("");
};

describe("Fuzzing", () => {
  const sinError500 = async (ruta, generar) => {
    for (let i = 0; i < 150; i++) {
      const cuerpo = generar();
      const res = await pedir(ruta, { metodo: "POST", cuerpo, token: token() });
      assert.ok(res.status < 500, `${res.status} con ${JSON.stringify(cuerpo).slice(0, 200)}`);
    }
  };

  it("el login soporta datos malformados sin errores 500", () =>
    sinError500("/autenticacion/login", () => ({ nombre_usuario: basura(), password: basura() })));

  it("la creación de clientes soporta datos malformados sin errores 500", () =>
    sinError500("/clientes", () => ({ nombre: basura(), correo: basura(), rut: basura() })));

  it("la creación de contratos soporta datos malformados sin errores 500", () =>
    sinError500("/contratos", () => ({ cliente_id: basura(), titulo: basura(), fecha_inicio: basura() })));
});

describe("Conjetura de errores", () => {
  const responde400 = async (ruta) => {
    bd.responder = () => ({ rows: [{ id: 3 }] });
    assert.equal((await pedir(ruta, { metodo: "POST", cuerpo: {}, token: token() })).status, 400);
  };

  it("[HALLAZGO] crear un rol sin nombre responde 400", () => responde400("/roles"));
  it("[HALLAZGO] registrar auditoría sin acción responde 400", () => responde400("/auditoria"));
});
