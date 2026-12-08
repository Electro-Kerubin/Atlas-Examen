import { test, expect, type Page } from "@playwright/test";
import { API, auth, crearCliente, datosCliente, ingresarOk, nuevaEmpresa, unico } from "./ayudas";

// Cada prueba usa una empresa nueva: el listado queda aislado y sin paginación.
async function entrar(page: Page, request: Parameters<typeof nuevaEmpresa>[0]) {
  const empresa = await nuevaEmpresa(request);
  await ingresarOk(page, empresa.usuario, empresa.clave);
  return empresa;
}

async function elegir(page: Page, testid: string, opcion: string) {
  await page.getByTestId(testid).fill(opcion.slice(0, 5));
  await page.getByRole("option").first().click();
}

async function seleccionar(page: Page, testid: string, opcion: RegExp) {
  await page.locator(".MuiFormControl-root", { has: page.getByTestId(testid) }).getByRole("combobox").click();
  await page.getByRole("option", { name: opcion }).click();
}

async function llenarFormulario(page: Page, datos: ReturnType<typeof datosCliente>) {
  const campos = {
    rut: datos.rut,
    nombre: datos.nombre,
    "nombre-fantasia": datos.nombre_fantasia,
    "nombre-representante": datos.nombre_representante,
    "correo-representante": datos.correo_representante,
    "telefono-representante": datos.telefono_representante,
    "relacion-representante": datos.relacion_representante,
    "direccion-calle": datos.direccion_calle,
    "direccion-numero": datos.direccion_numero,
    "direccion-ciudad": datos.direccion_ciudad,
    "sitio-web": datos.sitio_web,
    "telefono-corporativo": datos.telefono_corporativo,
    correo: datos.correo,
    telefono: datos.telefono,
    "dia-pago": datos.dia_pago,
    "numero-cuenta": datos.numero_cuenta,
    "titular-cuenta": datos.titular_cuenta,
  };
  for (const [campo, valor] of Object.entries(campos)) {
    await page.getByTestId(`input-cliente-${campo}`).fill(valor);
  }
  for (const campo of ["giro", "cargo-representante", "direccion-region", "nombre-banco"]) {
    await page.getByTestId(`autocomplete-cliente-${campo}`).click();
    await page.getByRole("option").first().click();
  }
  await seleccionar(page, "select-cliente-metodo-pago", /Transferencia/);
  await seleccionar(page, "select-cliente-moneda", /CLP/);
}

test.describe("Gestión de clientes", () => {
  test("crear un cliente y verlo en el listado", async ({ page, request }) => {
    await entrar(page, request);
    const datos = datosCliente(`Nuevo ${unico()}`);
    await page.goto("/clientes/nuevo");
    await llenarFormulario(page, datos);
    await page.getByTestId("button-cliente-guardar").click();
    await expect(page).toHaveURL(/\/clientes$/);
    await expect(page.getByText(datos.nombre)).toBeVisible();
  });

  test("editar un cliente y comprobar que se guardó", async ({ page, request }) => {
    const { token } = await entrar(page, request);
    const cliente = await crearCliente(request, token);
    const nombre = `Editado ${unico()}`;

    await page.goto(`/clientes/${cliente.id}/editar`);
    await expect(page.getByTestId("input-cliente-nombre")).toHaveValue(cliente.nombre);
    await page.getByTestId("input-cliente-nombre").fill(nombre);
    await page.getByTestId("button-cliente-guardar").click();

    await expect(page).toHaveURL(/\/clientes$/);
    await expect(page.getByText(nombre)).toBeVisible();
  });

  test("eliminar un cliente pide confirmación y lo quita del listado", async ({ page, request }) => {
    const { token } = await entrar(page, request);
    const cliente = await crearCliente(request, token);
    await page.goto("/clientes");

    await page.getByTestId(`button-cliente-eliminar-${cliente.id}`).click();
    await page.getByTestId("button-cliente-eliminar-cancelar").click();
    await expect(page.getByText(cliente.nombre)).toBeVisible();

    await page.getByTestId(`button-cliente-eliminar-${cliente.id}`).click();
    await page.getByTestId("button-cliente-eliminar-confirmar").click();
    await expect(page.getByText(cliente.nombre)).toHaveCount(0);
  });

  test("negativo: el formulario avisa los campos obligatorios y el correo mal escrito", async ({ page }) => {
    await ingresarOk(page);
    await page.goto("/clientes/nuevo");
    await page.getByTestId("input-cliente-correo").fill("correo-malo");
    // El mensaje desplaza la página al salir del campo: se espera antes de guardar.
    await page.getByTestId("input-cliente-correo").blur();
    await expect(page.getByText("El correo debe tener un formato válido")).toBeVisible();
    await page.getByTestId("button-cliente-guardar").click();
    await expect(page.getByText("El nombre es requerido")).toBeVisible();
    await expect(page.getByText("El RUT es requerido")).toBeVisible();
    await expect(page.getByText("El correo debe tener un formato válido")).toBeVisible();
  });

  test("[HALLAZGO] RF-4.3: el formulario rechaza un RUT inválido", async ({ page }) => {
    await ingresarOk(page);
    await page.goto("/clientes/nuevo");
    await page.getByTestId("input-cliente-rut").fill("11.111.111-9");
    await page.getByTestId("input-cliente-nombre").click();
    await expect(page.getByText(/RUT.*(inválido|válido)/i)).toBeVisible();
  });
});

test.describe("Búsqueda y filtros (API)", () => {
  test("encuentra un cliente existente y devuelve vacío si no existe", async ({ request }) => {
    const { token } = await nuevaEmpresa(request);
    const cliente = await crearCliente(request, token, `Buscado ${unico()}`);
    const buscar = async (name: string) =>
      (await request.get(`${API}/clientes/search`, { headers: auth(token), params: { name } })).json();

    expect(await buscar(cliente.nombre)).toHaveLength(1);
    expect(await buscar("no-existe-zzz")).toHaveLength(0);
  });

  test("[HALLAZGO] RF-4.2: el listado ofrece un campo para filtrar", async ({ page }) => {
    await ingresarOk(page);
    await page.goto("/clientes");
    await expect(page.getByRole("tab", { name: "Listar Clientes" })).toBeVisible();
    await expect(page.getByPlaceholder(/buscar|filtrar/i).first()).toBeVisible();
  });

  test("[HALLAZGO] no se aceptan dos clientes con el mismo RUT", async ({ request }) => {
    const { token } = await nuevaEmpresa(request);
    await crearCliente(request, token);
    const res = await request.post(`${API}/clientes`, { headers: auth(token), data: datosCliente() });
    expect(res.status()).toBe(409);
  });

  test("[HALLAZGO] un correo duplicado responde 409 y no un error 500", async ({ request }) => {
    const { token } = await nuevaEmpresa(request);
    const { correo } = await crearCliente(request, token);
    const data = { ...datosCliente(), correo };
    const res = await request.post(`${API}/clientes`, { headers: auth(token), data });
    expect(res.status()).toBe(409);
  });
});
