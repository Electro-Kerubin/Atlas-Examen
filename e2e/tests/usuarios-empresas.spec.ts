import { test, expect, type Page } from "@playwright/test";
import { API, auth, ingresar, ingresarOk, nuevaEmpresa, tokenDe, unico } from "./ayudas";

const empresaDe = (token: string) => JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).empresaId;

async function autocompletar(page: Page, testid: string, texto: string) {
  await page.getByTestId(testid).fill(texto);
  await page.getByRole("option").first().click();
}

async function crearUsuarioApi(request: Parameters<typeof nuevaEmpresa>[0], token: string, rol_id = 2) {
  const usuario = `u${unico()}`;
  const res = await request.post(`${API}/empresa-usuarios`, {
    headers: auth(token),
    data: { nombre_usuario: usuario, contrasena_hash: "Clave.Segura.2026", correo: `${usuario}@qa.cl`, rol_id },
  });
  expect(res.status()).toBe(201);
  return { usuario, id: (await res.json()).usuario_id as string };
}

test.describe("Registro y empresas (RF-2)", () => {
  test("registrar usuario y empresa, y entrar como administrador", async ({ page }) => {
    const id = unico();
    await page.goto("/registro");
    await page.getByTestId("input-registro-nombre-usuario").fill(`r${id}`);
    await page.getByTestId("input-registro-correo").fill(`r${id}@qa.cl`);
    await page.getByTestId("input-registro-password").fill("Clave.Segura.2026");
    await page.getByTestId("button-registro-continuar").click();

    await page.getByTestId("input-registro-nombre-empresa").fill(`Empresa ${id}`);
    await page.getByTestId("input-registro-calle").fill("Av. Matta 100");
    await autocompletar(page, "autocomplete-registro-comuna", "Maipú");
    await page.getByTestId("input-registro-telefono").fill("223456789");
    await page.getByTestId("input-registro-correo-empresa").fill(`e${id}@qa.cl`);
    await page.getByTestId("button-registro-crear-cuenta").click();
    await expect(page).toHaveURL(/\/login$/);

    await ingresarOk(page, `r${id}`, "Clave.Segura.2026");
    await expect(page.getByRole("heading", { name: "Editar Empresa" })).toBeVisible();
  });

  test("el administrador edita los datos de su empresa", async ({ page, request }) => {
    const { usuario, clave, token } = await nuevaEmpresa(request);
    await ingresarOk(page, usuario, clave);
    const nombre = `Renombrada ${unico()}`;

    await page.goto(`/empresas/${empresaDe(token)}/editar`);
    await expect(page.getByTestId("input-empresa-nombre")).toHaveValue(/Empresa/);
    await page.getByTestId("input-empresa-nombre").fill(nombre);
    await page.getByTestId("input-empresa-direccion").fill("Av. Matta 100");
    await page.getByTestId("input-empresa-telefono").fill("223456789");
    await page.getByTestId("button-empresa-guardar").click();
    await expect(page.getByText("Información de la empresa actualizada")).toBeVisible();

    const res = await request.get(`${API}/empresas/${empresaDe(token)}`);
    expect((await res.json()).nombre).toBe(nombre);
  });

  test("[HALLAZGO] un registro fallido no deja el usuario creado", async ({ request }) => {
    const id = unico();
    const data = {
      usuario: { nombre_usuario: `h${id}`, contrasena_hash: "Clave.Segura.2026", correo: `h${id}@qa.cl` },
      empresa: { nombre: "Duplicada", correo: "altavia@atlasfake.com" }, // correo de la empresa semilla
    };
    const res = await request.post(`${API}/empresas`, { data });
    expect(res.ok()).toBeFalsy();
    const login = await request.post(`${API}/autenticacion/login`, {
      data: { nombre_usuario: `h${id}`, password: "Clave.Segura.2026" },
    });
    expect(login.status()).toBe(401);
  });
});

test.describe("Usuarios y roles (RF-3)", () => {
  test("el administrador crea un usuario y lo ve en la lista", async ({ page, request }) => {
    const { usuario, clave } = await nuevaEmpresa(request);
    await ingresarOk(page, usuario, clave);
    const nuevo = `n${unico()}`;

    await page.goto("/usuarios");
    await page.getByRole("tab", { name: "Crear Usuario" }).click();
    await page.getByLabel("Nombre de usuario").fill(nuevo);
    await page.getByLabel("Correo electrónico").fill(`${nuevo}@qa.cl`);
    await page.getByLabel("Contraseña").fill("Clave.Segura.2026");
    await page.getByRole("combobox").click();
    await page.getByRole("option", { name: "Editor" }).click();
    await page.getByRole("button", { name: "Crear Usuario" }).click();

    await expect(page.getByRole("cell", { name: new RegExp(`${nuevo}@qa.cl`) })).toBeVisible();
  });

  test("el administrador cambia el rol de un usuario", async ({ request }) => {
    const { token } = await nuevaEmpresa(request);
    const { id, usuario } = await crearUsuarioApi(request, token);
    const res = await request.put(`${API}/usuarios/${id}`, {
      headers: auth(token),
      data: { correo: `${usuario}@qa.cl`, rol_id: 1 },
    });
    expect((await res.json()).rol_nombre).toBe("administrador");
  });

  test("[HALLAZGO] RF-3.3: el administrador puede eliminar un usuario", async ({ page, request }) => {
    const { usuario, clave, token } = await nuevaEmpresa(request);
    const otro = await crearUsuarioApi(request, token);
    await ingresarOk(page, usuario, clave);
    await page.goto("/usuarios");
    await page.getByTestId(`button-usuario-eliminar-${otro.id}`).click();
    await page.getByTestId("button-usuario-eliminar-confirmar").click();
    await expect(page.getByText("Usuario eliminado")).toBeVisible();
  });

  test("el editor no ve la opción de crear usuarios", async ({ page }) => {
    await ingresarOk(page, "editor");
    await page.goto("/usuarios");
    await expect(page.getByRole("tab", { name: "Listar Usuarios" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Crear Usuario" })).toHaveCount(0);
  });

  test("negativo: el editor no puede editar a otro usuario desde la interfaz", async ({ page }) => {
    await ingresar(page, "editor");
    await expect(page).toHaveURL(/\/home$/);
    await page.goto("/usuarios/1/editar");
    await expect(page.getByText("No autorizado. Solo puedes editar tu propio usuario.")).toBeVisible();
  });

  test("[SEGURIDAD] el editor no puede crear un administrador por la API", async ({ request }) => {
    const res = await request.post(`${API}/empresa-usuarios`, {
      headers: auth(await tokenDe(request, "editor")),
      data: {
        nombre_usuario: `x${unico()}`,
        contrasena_hash: "Clave.Segura.2026",
        correo: `x${unico()}@qa.cl`,
        rol_id: 1,
      },
    });
    expect(res.status()).toBe(403);
  });
});
