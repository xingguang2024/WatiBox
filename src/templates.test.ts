// Template parsing is pure and the server shape is an internal contract, so
// pin what the picker depends on.
import { expect, test } from "nsh/test";
import { fillVariables, normalizeTemplate, variablesOf } from "./templates";

test("finds the slots in order, without duplicates", () => {
  expect(variablesOf("Olá {{1}}, pedido {{2}} de {{1}}")).toEqual(["1", "2"]);
  expect(variablesOf("no slots here")).toEqual([]);
});

test("fills only what the agent typed", () => {
  expect(fillVariables("Olá {{1}}, pedido {{2}}", { "1": "Ana" })).toBe("Olá Ana, pedido {{2}}");
  expect(fillVariables("Olá {{1}}", { "1": "  " })).toBe("Olá {{1}}");
});

test("normalises a Wati template", () => {
  const template = normalizeTemplate({
    elementName: "order_shipped_pt",
    name: "Pedido enviado",
    language: "pt_BR",
    category: "UTILITY",
    template: {
      header: { type: 1, typeString: "text", text: "Atualização {{3}}" },
      body: "Olá {{1}}, pedido {{2}}",
      footer: "Clare AI",
      buttons: [{ text: "Rastrear", subType: "URL", url: "https://wati.io" }],
    },
  });

  expect(template?.id).toBe("order_shipped_pt");
  expect(template?.name).toBe("Pedido enviado");
  expect(template?.variables).toEqual(["1", "2", "3"]);
  expect(template?.template.buttons?.length).toBe(1);
});

test("rejects rows without an id", () => {
  expect(normalizeTemplate({ body: "x" })).toBe(null);
  expect(normalizeTemplate(null)).toBe(null);
});

test("reads the language object the API actually sends", () => {
  const template = normalizeTemplate({
    elementName: "welcomeutilitytemplate1",
    category: "MARKETING",
    status: "APPROVED",
    language: { key: "English", value: "en", text: "English" },
    body: "Hi {{name}}",
    customParams: [{ paramName: "name", paramValue: "dean" }],
  });
  expect(template?.language).toBe("en");
  expect(template?.name).toBe("welcomeutilitytemplate1");
  expect(template?.variables).toEqual(["name"]);
});
