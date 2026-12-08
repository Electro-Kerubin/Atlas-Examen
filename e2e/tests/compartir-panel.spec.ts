import { test, expect, type APIRequestContext } from "@playwright/test";
import { API, auth, crearCliente, crearContrato, ingresarOk, nuevaEmpresa } from "./ayudas";

async function contratoNuevo(request: APIRequestContext) {
  const empresa = await nuevaEmpresa(request);
  const cliente = await crearCliente(request, empresa.token);
  const contrato = await crearContrato(request, empresa.token, cliente.id);
  return { ...empresa, cliente, contrato };
}

async function compartir(request: APIRequestContext, token: string, id: string) {
  const res = await request.post(`${API}/contratos/${id}/share`, {
    headers: auth(token),
    data: { password: "clave-1234" },
  });
  return (await res.json()).shareToken as string;
}

test.describe("Contratos compartidos", () => {
  // Hoy la pantalla queda en blanco: "WarningIcon is not defined" en ContratoDetalle.jsx.
  test("[HALLAZGO] el administrador genera un enlace desde el detalle", async ({ page, request }) => {
    const { usuario, clave, contrato } = await contratoNuevo(request);
    await ingresarOk(page, usuario, clave);
    await page.goto(`/contratos/${contrato.id}`);
    await page.getByRole("button", { name: "Compartir Contrato" }).click();
    await page.getByLabel("Contraseña para compartir").fill("clave-1234");
    await page.getByRole("button", { name: "Generar Enlace" }).click();
    await expect(page.getByText(/\/contratos\/compartido\/[0-9a-f]{64}/)).toBeVisible();
  });

  test("un invitado accede con la clave y ve los documentos", async ({ page, request }) => {
    const { token, contrato } = await contratoNuevo(request);
    await page.goto(`/contratos/compartido/${await compartir(request, token, contrato.id)}`);
    await page.getByLabel("Contraseña").fill("clave-1234");
    await page.getByRole("button", { name: "Acceder" }).click();
    await expect(page.getByRole("heading", { name: contrato.titulo })).toBeVisible();
    await expect(page.getByText("contrato.pdf")).toBeVisible();
  });

  test("negativo: una clave incorrecta no da acceso", async ({ page, request }) => {
    const { token, contrato } = await contratoNuevo(request);
    await page.goto(`/contratos/compartido/${await compartir(request, token, contrato.id)}`);
    await page.getByLabel("Contraseña").fill("incorrecta");
    await page.getByRole("button", { name: "Acceder" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "no es correcta" }).first()).toBeVisible();
    await expect(page.getByText(contrato.titulo)).toHaveCount(0);
  });

  test("al desactivar el enlace se pierde el acceso", async ({ request }) => {
    const { token, contrato } = await contratoNuevo(request);
    const enlace = await compartir(request, token, contrato.id);
    await request.delete(`${API}/contratos/${contrato.id}/share`, { headers: auth(token) });
    const res = await request.post(`${API}/public/contratos/${enlace}/verify`, { data: { password: "clave-1234" } });
    expect(res.status()).toBe(404);
  });
});

test.describe("Panel de inicio", () => {
  test("muestra las métricas de la empresa", async ({ page, request }) => {
    const { usuario, clave, cliente } = await contratoNuevo(request);
    await ingresarOk(page, usuario, clave);
    await expect(page.getByText(`Bienvenido, ${usuario}`)).toBeVisible();
    await expect(page.getByText("Usuarios de la Empresa").locator("..")).toContainText("1");
    await expect(page.getByText("Clientes Creados").locator("..")).toContainText("1");
    expect(cliente.id).toBeTruthy();
  });

  test("los contratos vencidos aparecen en su pestaña", async ({ page, request }) => {
    const { usuario, clave, token } = await nuevaEmpresa(request);
    const cliente = await crearCliente(request, token);
    await request.post(`${API}/contratos`, {
      headers: auth(token),
      multipart: {
        cliente_id: String(cliente.id),
        titulo: "Vencido",
        fecha_inicio: "2020-01-01",
        fecha_fin: "2020-12-31",
      },
    });
    await ingresarOk(page, usuario, clave);
    await page.getByRole("tab", { name: /Vencidos/ }).click();
    await expect(page.getByText(cliente.nombre).first()).toBeVisible();
  });
});
