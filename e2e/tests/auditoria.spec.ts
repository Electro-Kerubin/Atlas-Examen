import { test, expect } from "@playwright/test";
import { API, auth, crearCliente, ingresarOk, nuevaEmpresa } from "./ayudas";

test.describe("Auditoría", () => {
  test("editar un cliente queda registrado en la auditoría", async ({ page, request }) => {
    const { usuario, clave, token } = await nuevaEmpresa(request);
    const cliente = await crearCliente(request, token);
    await ingresarOk(page, usuario, clave);

    await page.goto(`/clientes/${cliente.id}/editar`);
    await expect(page.getByTestId("input-cliente-nombre")).toHaveValue(cliente.nombre);
    await page.getByTestId("input-cliente-nombre").fill(`${cliente.nombre} v2`);
    await page.getByTestId("button-cliente-guardar").click();
    await expect(page).toHaveURL(/\/clientes$/);

    await page.goto("/auditoria");
    await expect(page.getByText(`CLIENTES_ACTUALIZAR: actualizó cliente ID ${cliente.id}`)).toBeVisible();
  });

  test("[SEGURIDAD] varios logins fallidos generan una alerta de seguridad", async ({ request }) => {
    const { usuario, token } = await nuevaEmpresa(request);
    for (let i = 0; i < 5; i++) {
      await request.post(`${API}/autenticacion/login`, { data: { nombre_usuario: usuario, password: "mala" } });
    }
    const registros = await (await request.get(`${API}/auditoria`, { headers: auth(token) })).json();
    expect(registros.map((r: { accion: string }) => r.accion).join("\n")).toMatch(/ALERTA|FALLID|BLOQUEO/i);
  });

  test("[HALLAZGO] la pantalla permite filtrar por usuario o fecha", async ({ page }) => {
    await ingresarOk(page);
    await page.goto("/auditoria");
    await expect(page.getByRole("columnheader", { name: /Usuario/ })).toBeVisible();
    await expect(page.getByPlaceholder(/filtrar|buscar|usuario|fecha/i).first()).toBeVisible();
  });
});
