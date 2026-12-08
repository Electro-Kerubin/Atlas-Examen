const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { bd, pedir, token, tokenEditor, cliente, jwt } = require("./ayudas");

const login = (nombre_usuario, password) =>
  pedir("/autenticacion/login", { metodo: "POST", cuerpo: { nombre_usuario, password } });

const usuarioEnBd = (sql) =>
  sql.includes("FROM usuarios")
    ? { rows: [{ id: 1, nombre_usuario: "admin", contrasena_hash: "admin" }] }
    : { rows: [] };

const nuevo = { nombre_usuario: "maria", contrasena_hash: "Clave.Segura.2026", correo: "maria@atlas.cl" };

describe("Autenticación: login", () => {
  it("entrega un JWT con vencimiento ante credenciales correctas", async () => {
    bd.responder = usuarioEnBd;
    const res = await login("admin", "admin");
    assert.equal(res.status, 200);
    const datos = jwt.verify((await res.json()).token, process.env.JWT_SECRET);
    assert.equal(datos.nombreUsuario, "admin");
    assert.ok(datos.exp > datos.iat);
  });

  it("negativo: responde 401 con contraseña incorrecta", async () => {
    bd.responder = usuarioEnBd;
    assert.equal((await login("admin", "otra")).status, 401);
  });

  it("negativo: responde 401 con usuario inexistente", async () => {
    assert.equal((await login("nadie", "x")).status, 401);
  });

  it("negativo: responde 400 con campos vacíos", async () => {
    assert.equal((await login("", "")).status, 400);
  });

  it("[SEGURIDAD] no expone detalles internos ante un error", async () => {
    bd.responder = () => {
      throw new Error('relation "usuarios" does not exist');
    };
    assert.doesNotMatch(await (await login("admin", "admin")).text(), /relation/);
  });
});

describe("Autenticación: contraseñas", () => {
  it("[SEGURIDAD] NFR-SEG-2: la contraseña se guarda con hash bcrypt", async () => {
    bd.responder = () => ({ rows: [{ id: 9 }] });
    await pedir("/usuarios", { metodo: "POST", cuerpo: nuevo, token: token() });
    assert.match(bd.consultas[0].params[1], /^\$2[aby]\$\d{2}\$/, "se guardó en texto plano");
  });

  it("[SEGURIDAD] ERS 2.4: rechaza contraseñas de menos de 12 caracteres", async () => {
    bd.responder = () => ({ rows: [{ id: 9 }] });
    const cuerpo = { ...nuevo, contrasena_hash: "Ab1.cd" };
    assert.equal((await pedir("/usuarios", { metodo: "POST", cuerpo })).status, 400);
  });

  it("[SEGURIDAD] ERS 2.4: exige mayúsculas, números y símbolos", async () => {
    bd.responder = () => ({ rows: [{ id: 9 }] });
    const cuerpo = { ...nuevo, contrasena_hash: "aaaaaaaaaaaa" };
    assert.equal((await pedir("/usuarios", { metodo: "POST", cuerpo })).status, 400);
  });
});

describe("Autenticación: tokens JWT", () => {
  const estado = async (t) => (await pedir("/clientes", { token: t })).status;

  it("acepta un token vigente", async () => {
    assert.equal(await estado(token()), 200);
  });

  it("negativo: rechaza un token expirado", async () => {
    assert.equal(await estado(token({}, { expiresIn: -10 })), 401);
  });

  it("negativo: rechaza una firma inválida", async () => {
    assert.equal(await estado(jwt.sign({ usuarioId: 1, empresaId: 1 }, "otra-clave")), 401);
  });

  it("negativo: rechaza un token sin firma (alg none)", async () => {
    assert.equal(await estado(jwt.sign({ usuarioId: 1, empresaId: 1 }, null, { algorithm: "none" })), 401);
  });

  it("negativo: rechaza un token malformado", async () => {
    assert.equal(await estado("esto.no.es-un-token"), 401);
  });
});

describe("Autenticación: intentos fallidos y bloqueo (RF-1.3)", () => {
  const fallar = async (veces) => {
    bd.responder = usuarioEnBd;
    for (let i = 0; i < veces; i++) await login("admin", "mala");
  };

  it("valor límite: con 4 fallos la cuenta sigue disponible", async () => {
    await fallar(4);
    assert.equal((await login("admin", "admin")).status, 200);
  });

  it("[SEGURIDAD] valor límite: el sexto intento queda bloqueado", async () => {
    await fallar(5);
    assert.ok([423, 429].includes((await login("admin", "mala")).status), "no hubo bloqueo");
  });

  it("[SEGURIDAD] tras 5 fallos ni la contraseña correcta permite entrar", async () => {
    await fallar(5);
    assert.notEqual((await login("admin", "admin")).status, 200);
  });

  it("[SEGURIDAD] CP-05: el bloqueo dura 15 minutos y luego se levanta", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
    await fallar(5);
    assert.notEqual((await login("admin", "admin")).status, 200, "no hubo bloqueo");
    t.mock.timers.tick(15 * 60 * 1000 + 1000);
    assert.equal((await login("admin", "admin")).status, 200);
  });
});

describe("Permisos por rol (RF-3.2, NFR-SEG-4)", () => {
  const sinPermiso = async (ruta, metodo, cuerpo) => {
    bd.responder = () => ({ rows: [{ id: 1, rol_id: 2, count: "1" }] });
    const res = await pedir(ruta, { metodo, cuerpo, token: tokenEditor() });
    assert.equal(res.status, 403, `${metodo} ${ruta} respondió ${res.status}`);
  };

  it("[SEGURIDAD] el editor no puede crear clientes", () => sinPermiso("/clientes", "POST", cliente));
  it("[SEGURIDAD] el editor no puede editar clientes", () => sinPermiso("/clientes/1", "PUT", cliente));
  it("[SEGURIDAD] el editor no puede eliminar clientes", () => sinPermiso("/clientes/1", "DELETE"));
  it("[SEGURIDAD] el editor no puede eliminar contratos", () => sinPermiso("/contratos/1", "DELETE"));
  it("[SEGURIDAD] el editor no puede eliminar usuarios", () => sinPermiso("/usuarios/1", "DELETE"));
});

describe("Rutas que requieren autorización", () => {
  const exigeToken = async (ruta, metodo = "GET", cuerpo) => {
    bd.responder = () => ({ rows: [{ id: 1 }] });
    assert.equal((await pedir(ruta, { metodo, cuerpo })).status, 401);
  };

  it("negativo: GET /clientes sin token", () => exigeToken("/clientes"));
  it("[SEGURIDAD] GET /empresas exige token", () => exigeToken("/empresas"));
  it("[SEGURIDAD] GET /roles exige token", () => exigeToken("/roles"));
  it("[SEGURIDAD] POST /roles exige token", () => exigeToken("/roles", "POST", { nombre: "intruso" }));
  it("[SEGURIDAD] POST /usuarios exige token", () => exigeToken("/usuarios", "POST", nuevo));
  it("[SEGURIDAD] DELETE /usuarios exige token", () => exigeToken("/usuarios/1", "DELETE"));
});
