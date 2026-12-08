const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { bd, pedir, token } = require("./ayudas");

const contrato = (extra = {}) => () => ({
  rows: [{ id: 5, titulo: "Servicios", share_enabled: true, share_password_hash: "clave-1234", ...extra }],
});

const verificar = (password) =>
  pedir("/public/contratos/abc/verify", { metodo: "POST", cuerpo: { password } });

describe("Contratos compartidos", () => {
  it("entrega el contrato con la clave correcta, sin devolver la clave", async () => {
    bd.responder = contrato();
    const res = await verificar("clave-1234");
    assert.equal(res.status, 200);
    assert.doesNotMatch(await res.text(), /clave-1234|share_password/);
  });

  it("negativo: clave incorrecta responde 401", async () => {
    bd.responder = contrato();
    assert.equal((await verificar("otra")).status, 401);
  });

  it("negativo: sin clave responde 400", async () => {
    assert.equal((await verificar("")).status, 400);
  });

  it("negativo: un enlace desactivado responde 403", async () => {
    bd.responder = contrato({ share_enabled: false });
    assert.equal((await verificar("clave-1234")).status, 403);
  });

  it("[SEGURIDAD] la clave no viaja en la URL", async () => {
    bd.responder = contrato();
    const res = await pedir("/public/contratos/abc/files?password=clave-1234");
    assert.notEqual(res.status, 200);
  });

  it("[SEGURIDAD] se bloquea la fuerza bruta contra la clave del enlace", async () => {
    bd.responder = contrato();
    for (let i = 0; i < 10; i++) await verificar(`intento-${i}`);
    assert.ok([423, 429].includes((await verificar("intento-final")).status), "sin límite de intentos");
  });
});

describe("Panel de métricas", () => {
  const enDias = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  const datos = (sql) => {
    if (/COUNT/.test(sql)) return { rows: [{ total: "3" }] };
    const vencidos = /fecha_fin < /.test(sql);
    return { rows: [{ id: 1, cliente: "Biotec", fecha_fin: enDias(vencidos ? -10 : 10) }] };
  };

  it("entrega totales, contratos por vencer y vencidos", async () => {
    bd.responder = datos;
    const res = await pedir("/metricas", { token: token() });
    const cuerpo = await res.json();
    assert.equal(res.status, 200);
    assert.equal(cuerpo.metricas.totalClientes, 3);
    assert.equal(cuerpo.contratosProximosAVencer.length, 1);
    assert.equal(cuerpo.contratosVencidos.length, 1);
  });

  it("calcula los días restantes y vencidos", async () => {
    bd.responder = datos;
    const cuerpo = await (await pedir("/metricas", { token: token() })).json();
    assert.equal(cuerpo.contratosProximosAVencer[0].diasRestantes, 10);
    assert.equal(cuerpo.contratosVencidos[0].diasVencidos, 10);
  });

  it("solo consulta datos de la empresa del token", async () => {
    bd.responder = datos;
    await pedir("/metricas", { token: token({ empresaId: 42 }) });
    assert.ok(bd.consultas.every((c) => c.params[0] === 42));
  });

  for (const ruta of ["/metricas", "/contratos/dashboard", "/contratos/estados"]) {
    it(`negativo: ${ruta} exige token`, async () => {
      assert.equal((await pedir(ruta)).status, 401);
    });
  }
});
