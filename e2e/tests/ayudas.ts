import { expect, type APIRequestContext, type Page } from "@playwright/test";

export const API = process.env.API_URL || "http://localhost:4451";

export const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");

export const unico = () => `${Date.now()}${Math.floor(Math.random() * 1000)}`;

// Usuarios semilla de BACKEND/sql/dump-atlas.sql: admin/admin y editor/editor
export async function ingresar(page: Page, usuario = "admin", clave = usuario) {
  await page.goto("/login");
  await page.getByTestId("input-nombre-usuario").fill(usuario);
  await page.getByTestId("input-password").fill(clave);
  await page.getByTestId("button-login").click();
}

export async function ingresarOk(page: Page, usuario = "admin", clave = usuario) {
  await ingresar(page, usuario, clave);
  await expect(page).toHaveURL(/\/home$/);
}

export async function tokenDe(request: APIRequestContext, usuario = "admin", password = usuario) {
  const res = await request.post(`${API}/autenticacion/login`, {
    data: { nombre_usuario: usuario, password },
  });
  expect(res.ok()).toBeTruthy();
  return (await res.json()).token as string;
}

export const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

/** Registra una empresa nueva con su administrador, para aislar datos y auditoría. */
export async function nuevaEmpresa(request: APIRequestContext) {
  const id = unico();
  const usuario = `qa${id}`;
  const clave = "Clave.Segura.2026";
  const res = await request.post(`${API}/empresas`, {
    data: {
      usuario: { nombre_usuario: usuario, contrasena_hash: clave, correo: `${usuario}@qa.cl` },
      empresa: { nombre: `Empresa ${id}`, correo: `empresa${id}@qa.cl` },
    },
  });
  expect(res.status()).toBe(201);
  return { usuario, clave, token: await tokenDe(request, usuario, clave) };
}

export function datosCliente(nombre = `Cliente ${unico()}`) {
  const id = unico();
  return {
    nombre,
    correo: `c${id}@qa.cl`,
    telefono: "912345678",
    es_empresa: false,
    rut: "11.111.111-1",
    nombre_fantasia: "Prueba QA",
    giro_actividad_economica: "Servicios",
    nombre_representante: "Ana Soto",
    cargo_representante: "Gerente",
    correo_representante: "ana@qa.cl",
    telefono_representante: "912345679",
    relacion_representante: "Representante legal",
    direccion_calle: "Av. Providencia",
    direccion_numero: "100",
    direccion_ciudad: "Santiago",
    direccion_region: "Region Metropolitana",
    sitio_web: "https://www.qa.cl",
    telefono_corporativo: "223456789",
    nombre_banco: "Banco Estado",
    numero_cuenta: "123456789012",
    titular_cuenta: nombre,
    metodo_pago: "transferencia",
    dia_pago: "5",
    moneda: "CLP",
  };
}

export async function crearCliente(request: APIRequestContext, token: string, nombre?: string) {
  const data = datosCliente(nombre);
  const res = await request.post(`${API}/clientes`, { headers: auth(token), data });
  expect(res.status()).toBe(201);
  return { ...data, id: (await res.json()).id as string };
}

export async function crearContrato(request: APIRequestContext, token: string, clienteId: string) {
  const res = await request.post(`${API}/contratos`, {
    headers: auth(token),
    multipart: {
      cliente_id: String(clienteId),
      titulo: `Contrato ${unico()}`,
      fecha_inicio: "2026-01-01",
      fecha_fin: "2027-12-31",
      files: { name: "contrato.pdf", mimeType: "application/pdf", buffer: PDF },
    },
  });
  expect(res.status()).toBe(201);
  const contrato = await res.json();
  const archivos = await (await request.get(`${API}/contratos/${contrato.id}/files`)).json();
  return { id: contrato.id as string, titulo: contrato.titulo as string, archivoId: archivos[0].id as string };
}
