import { test, expect, type Page, type APIRequestContext } from "@playwright/test";
import { API, PDF, auth, crearCliente, crearContrato, ingresarOk, nuevaEmpresa, unico } from "./ayudas";

async function preparar(page: Page, request: APIRequestContext) {
  const empresa = await nuevaEmpresa(request);
  const cliente = await crearCliente(request, empresa.token);
  await ingresarOk(page, empresa.usuario, empresa.clave);
  return { ...empresa, cliente };
}

async function abrirFormulario(page: Page) {
  await page.goto("/contratos");
  await page.getByRole("tab", { name: "Crear Contrato" }).click();
  return page.getByTestId("input-contrato-archivo-tab");
}

const archivo = (name: string, mimeType: string, buffer: Buffer = PDF) => ({ name, mimeType, buffer });

test.describe("Contratos", () => {
  test("subir un PDF válido y verlo en el detalle del contrato", async ({ page, request }) => {
    const { cliente, token } = await preparar(page, request);
    const titulo = `Contrato ${unico()}`;
    const input = await abrirFormulario(page);

    await page.getByRole("combobox").first().click();
    await page.getByRole("option", { name: cliente.nombre }).click();
    await page.getByLabel("Título").fill(titulo);
    await page.getByLabel("Fecha inicio").fill("2026-01-01");
    await page.getByLabel("Fecha fin").fill("2027-12-31");
    await input.setInputFiles(archivo("acuerdo.pdf", "application/pdf"));
    await page.getByRole("button", { name: "Crear Contrato" }).click();

    await expect(page.getByRole("cell", { name: titulo }).first()).toBeVisible();

    const lista = await (await request.get(`${API}/contratos`, { headers: auth(token) })).json();
    await page.goto(`/contratos/${lista[0].id}`);
    await expect(page.getByText("acuerdo.pdf")).toBeVisible();
  });

  test("[HALLAZGO] hacer clic en un contrato de la lista abre su detalle", async ({ page, request }) => {
    const { token, cliente } = await preparar(page, request);
    const contrato = await crearContrato(request, token, cliente.id);
    await page.goto("/contratos");
    await page.getByRole("cell", { name: contrato.titulo }).first().click();
    await expect(page).toHaveURL(new RegExp(`/contratos/${contrato.id}$`));
  });

  test.describe("en horario de Chile", () => {
    test.use({ timezoneId: "America/Santiago" });

    test("[HALLAZGO] RF-5.4: la lista muestra la fecha de inicio registrada", async ({ page, request }) => {
      const { token, cliente } = await preparar(page, request);
      await crearContrato(request, token, cliente.id); // inicia el 2026-01-01
      await page.goto("/contratos");
      await expect(page.getByRole("cell", { name: /1 ene 2026/ })).toBeVisible();
    });
  });

  test("negativo: un archivo que no es PDF es rechazado", async ({ page, request }) => {
    await preparar(page, request);
    const input = await abrirFormulario(page);
    await input.setInputFiles(archivo("nota.txt", "text/plain"));
    await expect(page.getByText("El archivo nota.txt no es un PDF válido")).toBeVisible();
    await expect(page.getByText(/Archivos seleccionados/)).toHaveCount(0);
  });

  test("[HALLAZGO] RF-5.2: permite adjuntar imágenes PNG", async ({ page, request }) => {
    await preparar(page, request);
    const input = await abrirFormulario(page);
    await input.setInputFiles(archivo("firma.png", "image/png"));
    await expect(page.getByText(/Archivos seleccionados \(1/)).toBeVisible();
  });

  test("negativo: un archivo sobre 10 MB es rechazado", async ({ page, request }) => {
    await preparar(page, request);
    const input = await abrirFormulario(page);
    await input.setInputFiles(archivo("grande.pdf", "application/pdf", Buffer.alloc(10 * 1024 * 1024 + 1)));
    await expect(page.getByText("El archivo grande.pdf excede el tamaño máximo de 10MB")).toBeVisible();
    await expect(page.getByText(/Archivos seleccionados/)).toHaveCount(0);
  });

  test("descargar un documento del contrato", async ({ page, request }) => {
    const { token, cliente } = await preparar(page, request);
    const contrato = await crearContrato(request, token, cliente.id);
    await page.goto(`/contratos/${contrato.id}`);

    // "Ver" abre otra pestaña y su descarga no se puede observar de forma estable:
    // se quita target para capturarla en la misma página.
    const ver = page.getByRole("link", { name: "Ver" });
    await ver.evaluate((enlace) => enlace.removeAttribute("target"));
    const [descarga] = await Promise.all([page.waitForEvent("download"), ver.click()]);
    expect(descarga.suggestedFilename()).toBe("contrato.pdf");
  });
});

test.describe("Contratos: acceso sin permisos", () => {
  async function ajeno(request: APIRequestContext) {
    const duena = await nuevaEmpresa(request);
    const cliente = await crearCliente(request, duena.token);
    return crearContrato(request, duena.token, cliente.id);
  }

  test("[SEGURIDAD] sin sesión no se puede descargar un documento", async ({ request }) => {
    const { id, archivoId } = await ajeno(request);
    const res = await request.get(`${API}/contratos/${id}/file/${archivoId}`);
    expect(res.status()).toBe(401);
  });

  test("[SEGURIDAD] RB-2: otra empresa no puede ver el contrato", async ({ request }) => {
    const { id } = await ajeno(request);
    const intrusa = await nuevaEmpresa(request);
    const res = await request.get(`${API}/contratos/${id}`, { headers: auth(intrusa.token) });
    expect([403, 404]).toContain(res.status());
  });

  test("negativo: otra empresa no puede compartir el contrato", async ({ request }) => {
    const { id } = await ajeno(request);
    const intrusa = await nuevaEmpresa(request);
    const res = await request.post(`${API}/contratos/${id}/share`, {
      headers: auth(intrusa.token),
      data: { password: "intruso-1234" },
    });
    expect(res.status()).toBe(404);
  });
});
