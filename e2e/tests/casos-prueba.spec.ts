import { test, expect, type Page, type APIRequestContext } from "@playwright/test";
import { API, PDF, auth, crearCliente, crearContrato, ingresar, ingresarOk, nuevaEmpresa, unico } from "./ayudas";

// Completan lo que faltaba automatizar del documento "Casos de prueba Atlas" (CP-01 a CP-30).

const CLAVE = "Clave.Segura.2026";

type Empresa = Awaited<ReturnType<typeof nuevaEmpresa>>;

async function entrar(page: Page, request: APIRequestContext) {
  const empresa = await nuevaEmpresa(request);
  await ingresarOk(page, empresa.usuario, empresa.clave);
  return empresa;
}

async function crearEditor(request: APIRequestContext, { token }: Empresa) {
  const usuario = `cp${unico()}`;
  const res = await request.post(`${API}/empresa-usuarios`, {
    headers: auth(token),
    data: { nombre_usuario: usuario, contrasena_hash: CLAVE, correo: `${usuario}@qa.cl`, rol_id: 2 },
  });
  expect(res.status()).toBe(201);
  return { usuario, id: (await res.json()).usuario_id as string };
}

const iniciarSesionApi = (request: APIRequestContext, usuario: string, password = CLAVE) =>
  request.post(`${API}/autenticacion/login`, { data: { nombre_usuario: usuario, password } });

async function primerPasoRegistro(page: Page, password = CLAVE) {
  const id = unico();
  await page.goto("/registro");
  await page.getByTestId("input-registro-nombre-usuario").fill(`cp${id}`);
  await page.getByTestId("input-registro-correo").fill(`cp${id}@qa.cl`);
  await page.getByTestId("input-registro-password").fill(password);
  await page.getByTestId("button-registro-continuar").click();
}

async function completarEmpresa(page: Page, correo: string) {
  await page.getByTestId("input-registro-nombre-empresa").fill(`Empresa ${unico()}`);
  await page.getByTestId("input-registro-calle").fill("Av. Matta 100");
  await page.getByTestId("autocomplete-registro-comuna").fill("Maipú");
  await page.getByRole("option").first().click();
  await page.getByTestId("input-registro-telefono").fill("223456789");
  await page.getByTestId("input-registro-correo-empresa").fill(correo);
}

async function auditoria(request: APIRequestContext, token: string) {
  const registros = await (await request.get(`${API}/auditoria`, { headers: auth(token) })).json();
  return registros.map((r: { accion: string }) => r.accion).join("\n") as string;
}

const archivo = (name: string, mimeType: string, buffer: Buffer = PDF) => ({ name, mimeType, buffer });

test.describe("Autenticación (CP-03, CP-04)", () => {
  test("CP-03: una inyección SQL en el login no da acceso", async ({ page }) => {
    await ingresar(page, "' OR '1'='1' --", "cualquiera");
    await expect(page.getByText("Credenciales inválidas").first()).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });

  test("[SEGURIDAD] CP-04: el token deja de servir al cerrar sesión", async ({ page, request }) => {
    await entrar(page, request);
    const token = await page.evaluate(() => localStorage.getItem("token"));
    await page.getByTestId("button-layout-logout").click();
    await expect(page).toHaveURL(/\/login$/);

    const res = await request.get(`${API}/clientes`, { headers: auth(token!) });
    expect(res.status()).toBe(401);
  });
});

test.describe("Registro (CP-07, CP-08, CP-09)", () => {
  for (const [motivo, clave] of [
    ["corta", "abc123"],
    ["sin mayúsculas, números ni símbolos", "abcdefghijkl"],
    ["sin símbolo", "Abcdefgh1234"],
  ]) {
    test(`[SEGURIDAD] CP-07: el registro rechaza una contraseña ${motivo}`, async ({ page }) => {
      await primerPasoRegistro(page, clave);
      await expect(page.getByText(/contraseña (debe|requiere|necesita)/i)).toBeVisible();
      await expect(page.getByTestId("input-registro-nombre-empresa")).not.toBeVisible();
    });
  }

  test("[HALLAZGO] CP-08: un correo de empresa repetido se informa con claridad", async ({ page }) => {
    await primerPasoRegistro(page);
    await completarEmpresa(page, "altavia@atlasfake.com");
    await page.getByTestId("button-registro-crear-cuenta").click();
    await expect(page.getByText(/correo.*(ya|registrado|existe|uso)/i).first()).toBeVisible();
  });

  test("CP-09: el paso de empresa valida el nombre y el correo", async ({ page }) => {
    await primerPasoRegistro(page);
    // Se recorre cada campo: con un correo mal escrito, el navegador frena el envío
    // antes de que el formulario muestre los demás errores.
    await page.getByTestId("input-registro-nombre-empresa").focus();
    await page.getByTestId("input-registro-correo-empresa").fill("contacto-empresa");
    await page.getByTestId("input-registro-correo-empresa").blur();
    await expect(page.getByText("El nombre de la empresa es requerido")).toBeVisible();
    await expect(page.getByText("El correo debe tener un formato válido")).toBeVisible();
    await page.getByTestId("button-registro-crear-cuenta").click();
    await expect(page).toHaveURL(/\/registro$/);
  });
});

test.describe("Usuarios y roles (CP-11, CP-12, CP-14, CP-15)", () => {
  test("CP-11: el usuario creado desde la interfaz puede iniciar sesión", async ({ page, request }) => {
    await entrar(page, request);
    const nuevo = `cp${unico()}`;
    await page.goto("/usuarios");
    await page.getByRole("tab", { name: "Crear Usuario" }).click();
    await page.getByLabel("Nombre de usuario").fill(nuevo);
    await page.getByLabel("Correo electrónico").fill(`${nuevo}@qa.cl`);
    await page.getByLabel("Contraseña").fill(CLAVE);
    await page.getByRole("combobox").click();
    await page.getByRole("option", { name: "Editor" }).click();
    await page.getByRole("button", { name: "Crear Usuario" }).click();
    await expect(page.getByRole("cell", { name: new RegExp(`${nuevo}@qa.cl`) })).toBeVisible();

    await page.getByTestId("button-layout-logout").click();
    await ingresarOk(page, nuevo, CLAVE);
  });

  test("[SEGURIDAD] CP-12: el editor no ve la opción de crear contratos", async ({ page }) => {
    await ingresarOk(page, "editor");
    await page.goto("/contratos");
    await expect(page.getByRole("tab").first()).toBeVisible();
    await expect(page.getByRole("tab", { name: "Crear Contrato" })).toHaveCount(0);
  });

  test("[SEGURIDAD] CP-12: el editor no accede a /clientes/nuevo por la dirección", async ({ page }) => {
    await ingresarOk(page, "editor");
    await page.goto("/clientes/nuevo");
    await expect(page.getByText(/no autorizado/i)).toBeVisible();
  });

  test("CP-14: el administrador cambia el rol desde la interfaz", async ({ page, request }) => {
    const empresa = await entrar(page, request);
    const editor = await crearEditor(request, empresa);

    await page.goto(`/usuarios/${editor.id}/editar`);
    await expect(page.getByTestId("input-usuario-correo")).toHaveValue(`${editor.usuario}@qa.cl`);
    await page.getByRole("combobox").click();
    await page.getByRole("option", { name: /administrador/i }).click();
    await page.getByTestId("button-usuario-actualizar").click();
    await expect(page.getByText("Información del usuario actualizada")).toBeVisible();

    await page.getByTestId("button-layout-logout").click();
    await ingresarOk(page, editor.usuario, CLAVE);
    await page.goto("/usuarios");
    await expect(page.getByRole("tab", { name: "Crear Usuario" })).toBeVisible();
  });

  test("[HALLAZGO] CP-15: el usuario eliminado ya no puede iniciar sesión", async ({ page, request }) => {
    const empresa = await entrar(page, request);
    const editor = await crearEditor(request, empresa);

    await page.goto("/usuarios");
    await page.getByTestId(`button-usuario-eliminar-${editor.id}`).click();
    await Promise.all([
      page.waitForResponse((r) => r.request().method() === "DELETE"),
      page.getByTestId("button-usuario-eliminar-confirmar").click(),
    ]);
    expect((await iniciarSesionApi(request, editor.usuario)).status()).toBe(401);
  });
});

test.describe("Clientes (CP-20)", () => {
  test("CP-20: el listado pagina de 10 en 10", async ({ page, request }) => {
    const { token } = await entrar(page, request);
    for (let i = 0; i < 12; i++) await crearCliente(request, token);
    const filas = page.locator('[data-testid^="button-cliente-eliminar-"]');

    await page.goto("/clientes");
    await expect(filas).toHaveCount(10);
    await page.getByRole("button", { name: /next page|siguiente/i }).click();
    await expect(filas).toHaveCount(2);
  });
});

test.describe("Contratos (CP-22 a CP-25)", () => {
  async function formulario(page: Page, request: APIRequestContext) {
    const empresa = await nuevaEmpresa(request);
    const cliente = await crearCliente(request, empresa.token);
    await ingresarOk(page, empresa.usuario, empresa.clave);
    await page.goto("/contratos");
    await page.getByRole("tab", { name: "Crear Contrato" }).click();
    return { ...empresa, cliente, input: page.getByTestId("input-contrato-archivo-tab") };
  }

  async function completar(page: Page, cliente: string, titulo: string, inicio: string, fin: string) {
    await page.getByRole("combobox").first().click();
    await page.getByRole("option", { name: cliente }).click();
    await page.getByLabel("Título").fill(titulo);
    await page.getByLabel("Fecha inicio").fill(inicio);
    await page.getByLabel("Fecha fin").fill(fin);
  }

  async function enviarIncoherente(page: Page, request: APIRequestContext) {
    const { cliente, token, input } = await formulario(page, request);
    await completar(page, cliente.nombre, "Contrato incoherente", "2026-12-31", "2026-01-01");
    await input.setInputFiles(archivo("acuerdo.pdf", "application/pdf"));
    await page.getByRole("button", { name: "Crear Contrato" }).click();
    return token;
  }

  test("CP-22: no se crea un contrato con término anterior al inicio", async ({ page, request }) => {
    const token = await enviarIncoherente(page, request);
    await expect(page.getByText("Error de validación")).toBeVisible();
    const lista = await (await request.get(`${API}/contratos`, { headers: auth(token) })).json();
    expect(lista).toHaveLength(0);
  });

  test("[HALLAZGO] CP-22: el mensaje explica que las fechas son incoherentes", async ({ page, request }) => {
    await enviarIncoherente(page, request);
    await expect(page.getByText("La fecha de fin debe ser posterior a la fecha de inicio").first()).toBeVisible();
  });

  test("CP-23: se adjuntan varios documentos PDF a la vez", async ({ page, request }) => {
    const { cliente, token, input } = await formulario(page, request);
    const titulo = `Contrato ${unico()}`;
    await completar(page, cliente.nombre, titulo, "2026-01-01", "2027-12-31");
    await input.setInputFiles([archivo("uno.pdf", "application/pdf"), archivo("dos.pdf", "application/pdf")]);
    await page.getByRole("button", { name: "Crear Contrato" }).click();
    await expect(page.getByRole("cell", { name: titulo }).first()).toBeVisible();

    const [contrato] = await (await request.get(`${API}/contratos`, { headers: auth(token) })).json();
    await page.goto(`/contratos/${contrato.id}`);
    await expect(page.getByText("uno.pdf")).toBeVisible();
    await expect(page.getByText("dos.pdf")).toBeVisible();
  });

  for (const [nombre, tipo] of [
    ["anexo.doc", "application/msword"],
    ["resumen.ppt", "application/vnd.ms-powerpoint"],
    ["firma.jpg", "image/jpeg"],
  ]) {
    test(`[HALLAZGO] CP-23: permite adjuntar ${nombre}`, async ({ page, request }) => {
      const { input } = await formulario(page, request);
      await input.setInputFiles(archivo(nombre, tipo));
      await expect(page.getByText(/Archivos seleccionados \(1/)).toBeVisible();
    });
  }

  test("CP-24: subir y descargar un documento de 9 MB toma 10 segundos o menos", async ({ request }) => {
    const { token } = await nuevaEmpresa(request);
    const cliente = await crearCliente(request, token);
    const grande = Buffer.alloc(9 * 1024 * 1024);
    PDF.copy(grande);

    let inicio = Date.now();
    const alta = await request.post(`${API}/contratos`, {
      headers: auth(token),
      multipart: {
        cliente_id: String(cliente.id),
        titulo: "Contrato pesado",
        fecha_inicio: "2026-01-01",
        fecha_fin: "2027-12-31",
        files: archivo("pesado.pdf", "application/pdf", grande),
      },
    });
    expect(alta.status()).toBe(201);
    expect(Date.now() - inicio).toBeLessThanOrEqual(10_000);

    const { id } = await alta.json();
    const [documento] = await (await request.get(`${API}/contratos/${id}/files`)).json();
    inicio = Date.now();
    const descarga = await request.get(`${API}/contratos/${id}/file/${documento.id}`, { headers: auth(token) });
    expect((await descarga.body()).length).toBe(grande.length);
    expect(Date.now() - inicio).toBeLessThanOrEqual(10_000);
  });

  test("CP-25: la lista muestra Vigente, por vencer y Vencido", async ({ page, request }) => {
    const { token } = await entrar(page, request);
    const cliente = await crearCliente(request, token);
    const enDias = (dias: number) => new Date(Date.now() + dias * 86_400_000).toISOString().slice(0, 10);

    for (const [titulo, dias] of [["Contrato A", 365], ["Contrato B", 10], ["Contrato C", -30]] as const) {
      const res = await request.post(`${API}/contratos`, {
        headers: auth(token),
        multipart: {
          cliente_id: String(cliente.id),
          titulo,
          fecha_inicio: enDias(-400),
          fecha_fin: enDias(dias),
          files: archivo("contrato.pdf", "application/pdf"),
        },
      });
      expect(res.status()).toBe(201);
    }

    await page.goto("/contratos");
    await expect(page.getByRole("row", { name: /Contrato A/ })).toContainText("Vigente");
    await expect(page.getByRole("row", { name: /Contrato B/ })).toContainText(/Vence en \d+ días/);
    await expect(page.getByRole("row", { name: /Contrato C/ })).toContainText(/Vencido \(\d+ días\)/);
  });
});

test.describe("Auditoría (CP-27, CP-28, CP-29)", () => {
  async function conContrato(request: APIRequestContext) {
    const { token } = await nuevaEmpresa(request);
    const cliente = await crearCliente(request, token);
    const contrato = await crearContrato(request, token, cliente.id);
    return { token, contrato };
  }

  test("CP-27: crear y editar un contrato queda registrado", async ({ request }) => {
    const { token, contrato } = await conContrato(request);
    const res = await request.put(`${API}/contratos/${contrato.id}`, {
      headers: auth(token),
      multipart: { titulo: "Contrato editado" },
    });
    expect(res.ok()).toBeTruthy();

    const log = await auditoria(request, token);
    expect(log).toContain(`CONTRATOS_CREAR: creó contrato ${contrato.titulo}`);
    expect(log).toContain(`CONTRATOS_ACTUALIZAR: actualizó contrato ID ${contrato.id}`);
  });

  test("CP-28: editar un usuario queda registrado", async ({ request }) => {
    const empresa = await nuevaEmpresa(request);
    const editor = await crearEditor(request, empresa);
    const res = await request.put(`${API}/usuarios/${editor.id}`, {
      headers: auth(empresa.token),
      data: { correo: `${editor.usuario}@qa.cl`, rol_id: 1 },
    });
    expect(res.ok()).toBeTruthy();
    expect(await auditoria(request, empresa.token)).toContain(`USUARIOS_ACTUALIZAR: actualizó usuario ID ${editor.id}`);
  });

  test("[HALLAZGO] CP-29: subir un documento queda registrado como tal", async ({ request }) => {
    const { token, contrato } = await conContrato(request);
    const res = await request.put(`${API}/contratos/${contrato.id}`, {
      headers: auth(token),
      multipart: { files: archivo("auditoria.pdf", "application/pdf") },
    });
    expect(res.ok()).toBeTruthy();
    expect(await auditoria(request, token)).toMatch(/auditoria\.pdf|SUBIR|documento/i);
  });
});
