// Pruebas negativas y destructivas contra el staging real (con base de datos).
import { test, expect } from "@playwright/test";
import { API, auth, tokenDe } from "./ayudas";

const sinDetalles = /at \w+ \(|node_modules|syntax error|invalid input syntax|SyntaxError/i;

test.describe("Robustez de la API", () => {
  test("negativo: una ruta inexistente responde 404", async ({ request }) => {
    expect((await request.get(`${API}/no-existe`)).status()).toBe(404);
  });

  test("[SEGURIDAD] un JSON malformado no expone detalles internos", async ({ request }) => {
    const res = await request.post(`${API}/autenticacion/login`, {
      headers: { "Content-Type": "application/json" },
      data: Buffer.from("{esto no es json"),
    });
    expect(res.status()).toBe(400);
    expect(await res.text()).not.toMatch(sinDetalles);
  });

  for (const id of ["abc", "99999999999999999999", "1;DROP TABLE clientes"]) {
    test(`[HALLAZGO] un identificador "${id}" responde 400 o 404`, async ({ request }) => {
      const token = await tokenDe(request);
      const res = await request.get(`${API}/clientes/${encodeURIComponent(id)}`, { headers: auth(token) });
      expect([400, 404]).toContain(res.status());
      expect(await res.text()).not.toMatch(sinDetalles);
    });
  }

  test("la API sigue disponible después de las entradas anómalas", async ({ request }) => {
    const res = await request.get(`${API}/`);
    expect(await res.json()).toMatchObject({ status: "ok" });
  });
});
