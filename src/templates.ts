// WhatsApp templates: what `GET /api/v1/templates` returns, normalised for the
// picker, plus the demo set used before a session is connected.

import type { TemplateData } from "./types";

export interface TemplateSummary {
  /** Wati's `elementName` — what `template_name` sends. */
  id: string;
  name: string;
  language?: string | { key?: string; value?: string; text?: string };
  category?: string;
  body: string;
  /** `{{1}}`-style slots found in the body and header. */
  variables: string[];
  /** APPROVED / PENDING / REJECTED / DRAFT, upper-cased. */
  status?: string;
  template: TemplateData;
}

/** The category names Wati sends, in the order the chips show them. */
export const CATEGORY_ORDER = ["MARKETING", "UTILITY", "AUTHENTICATION", "OTHER"];

export function categoryOf(template: TemplateSummary): string {
  const value = (template.category ?? "").toUpperCase();
  return CATEGORY_ORDER.includes(value) ? value : "OTHER";
}

export function isApproved(template: TemplateSummary): boolean {
  return (template.status ?? "").toUpperCase() === "APPROVED";
}

export function variablesOf(text: string): string[] {
  const found: string[] = [];
  const pattern = /\{\{\s*([\w.-]+)\s*\}\}/g;
  let match = pattern.exec(text);
  while (match) {
    if (!found.includes(match[1])) found.push(match[1]);
    match = pattern.exec(text);
  }
  return found;
}

/** Replaces the slots the user filled; leaves the rest as `{{n}}`. */
export function fillVariables(text: string, values: Record<string, string>): string {
  return text.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (whole, name: string) => {
    const value = values[name];
    return value && value.trim() ? value : whole;
  });
}

interface RawTemplate {
  elementName?: string;
  name?: string;
  templateName?: string;
  language?: string | { key?: string; value?: string; text?: string };
  category?: string;
  template?: TemplateData;
  body?: string;
  header?: TemplateData["header"];
  footer?: string;
  buttons?: TemplateData["buttons"];
  status?: string;
}

export function normalizeTemplate(raw: unknown): TemplateSummary | null {
  if (!raw || typeof raw !== "object") return null;
  const source = raw as RawTemplate;

  const id = source.elementName ?? source.templateName ?? source.name;
  if (!id) return null;

  const template: TemplateData = source.template ?? {
    header: source.header,
    body: source.body,
    footer: source.footer,
    buttons: source.buttons,
  };

  const body = template.body ?? "";
  const headerText = template.header?.text ?? "";
  const variables = [...variablesOf(body), ...variablesOf(headerText)].filter(
    (name, index, all) => all.indexOf(name) === index,
  );

  return {
    id,
    name: source.name ?? source.elementName ?? id,
    language:
      typeof source.language === "string"
        ? source.language
        : source.language?.value ?? source.language?.key,
    category: source.category,
    body,
    variables,
    status: typeof source.status === "string" ? source.status.toUpperCase() : undefined,
    template,
  };
}

/** Two templates to try the flow before a session is connected. */
export const demoTemplates: TemplateSummary[] = [
  {
    id: "order_shipped_pt",
    name: "Pedido enviado",
    language: "pt_BR",
    category: "UTILITY",
    body: "Olá {{1}}, seu pedido {{2}} saiu do centro de distribuição. A entrega está prevista para {{3}}.",
    variables: ["1", "2", "3"],
    status: "APPROVED",
    template: {
      header: { typeString: "text", text: "Atualização do pedido" },
      body: "Olá {{1}}, seu pedido {{2}} saiu do centro de distribuição. A entrega está prevista para {{3}}.",
      footer: "Clare AI · Logística",
      buttons: [
        { text: "Rastrear pedido", subType: "URL", url: "https://wati.io" },
        { text: "Falar com o time", subType: "QUICK_REPLY" },
      ],
    },
  },
  {
    id: "ss26_launch",
    name: "SS26 上新",
    language: "en_US",
    category: "MARKETING",
    body: "Hi {{1}}, the SS26 preview is live for 48 hours. Reply YES and I'll send the lookbook.",
    variables: ["1"],
    status: "APPROVED",
    template: {
      header: { typeString: "image", link: "" },
      body: "Hi {{1}}, the SS26 preview is live for 48 hours. Reply YES and I'll send the lookbook.",
      footer: "Clare AI · Studio",
      buttons: [{ text: "Send lookbook", subType: "QUICK_REPLY" }],
    },
  },
  {
    id: "appointment_confirm",
    name: "预约确认",
    language: "zh_CN",
    category: "UTILITY",
    body: "您好，您预约的顾问时间已确认。如需改期，请直接回复这条消息。",
    variables: [],
    status: "APPROVED",
    template: {
      header: { typeString: "text", text: "预约已确认" },
      body: "您好，您预约的顾问时间已确认。如需改期，请直接回复这条消息。",
      footer: "Clare AI · 客户成功",
      buttons: [{ text: "改期", subType: "QUICK_REPLY" }],
    },
  },
];
