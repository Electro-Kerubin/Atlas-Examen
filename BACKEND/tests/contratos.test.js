const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { bd, pedir, token } = require("./ayudas");
const { createContractSchema, updateContractSchema } = require("../src/validations/contracts");

const MB = 1024 * 1024;
const datos = { cliente_id: "1", titulo: "Contrato anual", fecha_inicio: "2026-01-01", fecha_fin: "2026-12-31" };
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");
const EJECUTABLE = Buffer.from("MZ\x90\x00\x03programa");
const unaFila = () => ({ rows: [{ id: 5, titulo: "Contrato anual" }] });

function subir(contenido, nombre = "contrato.pdf", tipo = "application/pdf") {
  const formulario = new FormData();
  for (const [k, v] of Object.entries(datos)) formulario.append(k, v);
  formulario.append("files", new Blob([contenido], { type: tipo }), nombre);
  bd.responder = unaFila;
  return pedir("/contratos", { metodo: "POST", formulario, token: token() });
}

const guardado = () => bd.consultas.find((c) => c.sql.includes("INSERT INTO documentos_contrato"));
const rechazado = (res) => assert.ok(res.status >= 400 && res.status < 500, `respondió ${res.status}`);

describe("Contratos: validación de datos", () => {
  it("negativo: la fecha de término no puede ser anterior al inicio", async () => {
    assert.equal(await createContractSchema.isValid({ ...datos, fecha_fin: "2025-01-01" }), false);
  });

  it("negativo: la actualización también valida el orden de las fechas", async () => {
    const cambios = { fecha_inicio: "2026-06-01", fecha_fin: "2026-01-01" };
    assert.equal(await updateContractSchema.isValid(cambios), false);
  });
});

describe("Contratos: tipo de archivo (MIME y magic bytes)", () => {
  it("acepta un PDF válido", async () => {
    assert.equal((await subir(PDF)).status, 201);
    assert.ok(guardado());
  });

  it("[SEGURIDAD] rechaza un MIME que no es PDF", async () => {
    rechazado(await subir("hola", "nota.txt", "text/plain"));
  });

  it("[SEGURIDAD] rechaza un ejecutable renombrado como PDF (magic bytes)", async () => {
    rechazado(await subir(EJECUTABLE));
  });
});

describe("Contratos: tamaño máximo de 10 MB", () => {
  it("valor límite: acepta 10 MB - 1 byte", async () => {
    assert.equal((await subir(Buffer.alloc(10 * MB - 1, 1))).status, 201);
  });

  // La interfaz anuncia "máximo 10MB", pero multer rechaza al alcanzar el límite.
  it("[HALLAZGO] valor límite: acepta justo 10 MB", async () => {
    assert.equal((await subir(Buffer.alloc(10 * MB, 1))).status, 201);
  });

  it("valor límite: rechaza 10 MB + 1 byte", async () => {
    assert.ok((await subir(Buffer.alloc(10 * MB + 1, 1))).status >= 400);
    assert.equal(guardado(), undefined);
  });

  it("[HALLAZGO] el exceso de tamaño responde 413 y no un error 500", async () => {
    assert.equal((await subir(Buffer.alloc(10 * MB + 1, 1))).status, 413);
  });
});

describe("Contratos: cifrado y rutas no predecibles", () => {
  it("[SEGURIDAD] NFR-SEG-3: el documento se guarda cifrado", async () => {
    await subir(PDF);
    assert.ok(!guardado().params[1].equals(PDF), "se guardó sin cifrar");
  });

  const compartir = async (password) => {
    bd.responder = unaFila;
    const res = await pedir("/contratos/5/share", { metodo: "POST", cuerpo: { password }, token: token() });
    return { res, cuerpo: await res.json() };
  };

  it("el enlace compartido usa un token aleatorio de 256 bits", async () => {
    const a = (await compartir("clave-segura")).cuerpo.shareToken;
    const b = (await compartir("clave-segura")).cuerpo.shareToken;
    assert.match(a, /^[0-9a-f]{64}$/);
    assert.notEqual(a, b);
  });

  it("valor límite: rechaza una clave de enlace de 3 caracteres", async () => {
    assert.equal((await compartir("abc")).res.status, 400);
  });

  it("valor límite: acepta una clave de enlace de 4 caracteres", async () => {
    assert.equal((await compartir("abcd")).res.status, 200);
  });

  it("[SEGURIDAD] la clave del enlace se guarda con hash", async () => {
    await compartir("clave-segura");
    const update = bd.consultas.find((c) => c.sql.includes("UPDATE contratos"));
    assert.notEqual(update.params[1], "clave-segura");
  });
});

describe("Contratos: acceso sin permisos", () => {
  // La base simulada solo entrega la fila si la consulta NO filtra por empresa.
  const deOtraEmpresa = (sql) =>
    sql.includes("empresa_id") ? { rows: [] } : { rows: [{ id: 5, document: PDF, nombre_archivo: "a.pdf" }] };

  const bloqueado = async (ruta, opciones) => {
    bd.responder = deOtraEmpresa;
    const { status } = await pedir(ruta, opciones);
    assert.ok([401, 403, 404].includes(status), `respondió ${status}`);
  };

  it("[SEGURIDAD] ver un contrato exige token", () => bloqueado("/contratos/5"));
  it("[SEGURIDAD] descargar un documento exige token", () => bloqueado("/contratos/5/file/1"));
  it("[SEGURIDAD] RB-2: no se puede ver un contrato de otra empresa", () =>
    bloqueado("/contratos/5", { token: token({ empresaId: 99 }) }));
  it("[SEGURIDAD] RB-2: no se puede eliminar un contrato de otra empresa", () =>
    bloqueado("/contratos/5", { metodo: "DELETE", token: token({ empresaId: 99 }) }));

  it("negativo: un enlace compartido inexistente responde 404", async () => {
    assert.equal((await pedir("/public/contratos/inventado/files?password=1234")).status, 404);
  });
});
