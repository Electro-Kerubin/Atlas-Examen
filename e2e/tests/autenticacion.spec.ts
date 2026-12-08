import { test, expect } from "@playwright/test";
import { API, ingresar, ingresarOk, nuevaEmpresa } from "./ayudas";

test.describe("Autenticación", () => {
  test("login exitoso redirige al dashboard", async ({ page }) => {
    await ingresarOk(page);
  });

  test("negativo: credenciales inválidas muestran un error", async ({ page }) => {
    await ingresar(page, "admin", "incorrecta");
    await expect(page.getByText("Credenciales inválidas").first()).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });

  test("negativo: con campos vacíos no se ingresa", async ({ page }) => {
    await page.goto("/login");
    await page.getByTestId("button-login").click();
    await expect(page).toHaveURL(/\/login$/);
  });

  test("[HALLAZGO] NFR-USAB-4: los campos vacíos muestran un mensaje", async ({ page }) => {
    await page.goto("/login");
    await page.getByTestId("button-login").click();
    await expect(page.getByText(/requerid|obligatori/i).first()).toBeVisible();
  });

  test("[SEGURIDAD] RF-1.3: tras 5 intentos fallidos la cuenta se bloquea", async ({ page, request }) => {
    const { usuario, clave } = await nuevaEmpresa(request);
    for (let i = 0; i < 5; i++) {
      await request.post(`${API}/autenticacion/login`, { data: { nombre_usuario: usuario, password: "mala" } });
    }
    await ingresar(page, usuario, clave);
    await expect(page.getByText(/bloquead/i).first()).toBeVisible();
  });

  test("después de salir, el botón atrás no recupera la sesión", async ({ page }) => {
    await ingresarOk(page);
    await page.getByTestId("link-nav-clientes").click();
    await expect(page).toHaveURL(/\/clientes$/);
    await page.getByTestId("button-layout-logout").click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/login$/);
  });

  test("negativo: una ruta protegida sin sesión redirige al login", async ({ page }) => {
    await page.goto("/clientes");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("negativo: el formulario de registro valida los campos obligatorios", async ({ page }) => {
    await page.goto("/registro");
    await page.getByTestId("button-registro-continuar").click();
    await expect(page.getByText("El nombre de usuario es requerido")).toBeVisible();
    await expect(page.getByText("El correo es requerido")).toBeVisible();
  });

  test("[SEGURIDAD] el login no publica credenciales por defecto", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Guía inicial" }).click();
    await expect(page.getByText("Usuarios predeterminados")).toHaveCount(0);
  });

  test("NFR-COMPAT-2: el login no desborda en un teléfono", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/login");
    await expect(page.getByTestId("button-login")).toBeVisible();
    const desborde = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(desborde).toBeLessThanOrEqual(0);
  });
});

test.describe("Acceso según rol", () => {
  test("el editor no puede entrar a editar la empresa", async ({ page }) => {
    await ingresarOk(page, "editor");
    await page.goto("/empresas/1/editar");
    await expect(page.getByText("No autorizado (solo administrador).")).toBeVisible();
  });

  test("el editor no ve el botón para eliminar clientes", async ({ page }) => {
    await ingresarOk(page, "editor");
    await page.goto("/clientes");
    await expect(page.locator('[data-testid^="button-cliente-editar-"]').first()).toBeVisible();
    await expect(page.locator('[data-testid^="button-cliente-eliminar-"]')).toHaveCount(0);
  });

  test("[SEGURIDAD] el editor no ve el menú de administración de usuarios", async ({ page }) => {
    await ingresarOk(page, "editor");
    await expect(page.getByTestId("link-nav-usuarios")).toHaveCount(0);
  });

  test("[SEGURIDAD] RF-3.2: el editor no ve la opción de crear clientes", async ({ page }) => {
    await ingresarOk(page, "editor");
    await page.goto("/clientes");
    await expect(page.getByRole("tab", { name: "Listar Clientes" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Crear Cliente" })).toHaveCount(0);
  });
});
