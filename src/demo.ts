// Demo data. It stands in for `/api/v3/conversations/list` +
// `/api/v1/conversations/getbyconversation/{id}` until a token is wired in
// (see src/api.ts). Names, numbers and copy mirror a real Wati team inbox.

import type { Channel, Message, TemplateData } from "./types";

const MIN = 60_000;
const HOUR = 60 * MIN;

function msg(id: string, text: string, at: number, mine: boolean, state?: Message["state"]): Message {
  return { id, text, at, mine, state, kind: "text" };
}

function fileMsg(id: string, name: string, size: number, mime: string, at: number, mine: boolean, state?: Message["state"]): Message {
  return { id, text: name, at, mine, state, kind: "text", file: { name, size, mime } };
}

function voiceMsg(id: string, seconds: number, at: number, mine: boolean, state?: Message["state"]): Message {
  return { id, text: "语音", at, mine, state, kind: "text", voice: { seconds, size: Math.round(seconds * 8000) } };
}

function tpl(
  id: string,
  at: number,
  mine: boolean,
  template: TemplateData,
  state?: Message["state"],
): Message {
  return { id, text: template.body ?? "[模板]", at, mine, state, kind: "text", template };
}

export function seed(): Channel[] {
  const now = Date.now();

  const ana: Channel = {
    id: "c_ana",
    name: "Ana Duarte",
    handle: "+55 11 99812-4471",
    hue: 152,
    type: "whatsapp",
    status: "open",
    unread: 2,
    windowClosesAt: now + 11 * HOUR,
    messages: [
      msg("m1", "Oi! Conseguiu ver o orçamento que enviei ontem?", now - 3 * HOUR, false),
      msg("m2", "Vi sim, obrigado. O valor do frete tá correto?", now - 2.8 * HOUR, true, "read"),
      msg("m3", "Tá sim, já inclui o seguro.", now - 2.7 * HOUR, false),
      msg("m4", "Perfeito. Vou emitir a nota agora e te mando aqui.", now - 40 * MIN, true, "read"),
      msg("m5", "Consegue mandar a nota fiscal?", now - 12 * MIN, false),
      msg("m6", "Preciso dela até amanhã de manhã, por favor 🙏", now - 11 * MIN, false),
      fileMsg("m6b", "price-list-2026.pdf", 1_482_112, "application/pdf", now - 8 * MIN, false),
      tpl(
        "m5b",
        now - 5 * MIN,
        true,
        {
          header: { typeString: "document", fileName: "nota-fiscal-1042.pdf" },
          body: "Olá Ana, sua nota fiscal de novembro está pronta. Qualquer dúvida é só responder por aqui.",
          footer: "Clare AI · Pedidos",
          buttons: [
            { text: "Falar com o time", subType: "QUICK_REPLY" },
            { text: "Acompanhar pedido", subType: "URL", url: "https://wati.io" },
          ],
        },
        "read",
      ),

    ],
  };

  const josh: Channel = {
    id: "c_josh",
    name: "Josh Kim",
    handle: "+1 (415) 555-0188",
    hue: 212,
    type: "whatsapp",
    status: "open",
    unread: 0,
    windowClosesAt: now + 20 * HOUR,
    messages: [
      msg("j1", "Pushed the new build to staging — can you take a look?", now - 5 * HOUR, false),
      msg("j2", "On it. Anything specific you want eyes on?", now - 4.9 * HOUR, true, "read"),
      msg("j3", "The onboarding step 2, mostly. I think the copy is off.", now - 4.8 * HOUR, false),
      msg("j4", "Got it. I'll drop notes in the thread before standup.", now - 4.5 * HOUR, true, "read"),
      voiceMsg("j4b", 9, now - 4.4 * HOUR, false),
      tpl("j5", now - 10 * MIN, false, {
        header: { typeString: "text", text: "SS26 preview" },
        body: "Three looks from the new collection — tap one and tell me which to shoot first.",
        footer: "Preview · 3 looks",
        carouselCards: [
          { title: "Look 01", subtitle: "Linen, sand" },
          { title: "Look 02", subtitle: "Wool, ink" },
          { title: "Look 03", subtitle: "Silk, moss" },
        ],
        buttons: [{ text: "See all", subType: "URL", url: "https://wati.io" }],
      }),
    ],
  };

  const rodrigo: Channel = {
    id: "c_rodrigo",
    name: "Rodrigo Salas",
    handle: "+52 55 4821 9930",
    hue: 28,
    type: "whatsapp",
    status: "pending",
    unread: 1,
    windowClosesAt: now + 6 * HOUR,
    messages: [
      msg("r1", "Buenas, ¿sigue disponible el plan anual?", now - 26 * HOUR, false),
      msg("r2", "Sí, con el 15% de descuento hasta el viernes.", now - 25 * HOUR, true, "read"),
      msg("r3", "Perfecto. ¿Me pasas la factura a nombre de la empresa?", now - 25 * HOUR, false),
      msg("r4", "Claro, necesito el RFC y la razón social.", now - 24.5 * HOUR, true, "read"),
      msg("r5", "Te los mando en un rato 🙌", now - 2 * HOUR, false),
    ],
  };

  const meera: Channel = {
    id: "c_meera",
    name: "Meera Nair",
    handle: "+91 98204 77120",
    hue: 282,
    type: "instagram",
    status: "open",
    unread: 0,
    windowClosesAt: now + 22 * HOUR,
    messages: [
      msg("n1", "Hi! Saw your story about the new collection 👀", now - 8 * HOUR, false),
      msg("n2", "It drops next Tuesday. Want a preview link?", now - 7.8 * HOUR, true, "delivered"),
      msg("n3", "Yes please!", now - 7.5 * HOUR, false),
      msg("n4", "Sent it to your email — subject line “Preview · SS26”.", now - 7.4 * HOUR, true, "read"),
    ],
  };

  const diego: Channel = {
    id: "c_diego",
    name: "Diego Fuentes",
    handle: "+34 611 220 918",
    hue: 338,
    type: "whatsapp",
    status: "solved",
    unread: 0,
    windowClosesAt: now - 2 * HOUR,
    messages: [
      msg("d1", "Hola, el pedido llegó con una caja abollada.", now - 50 * HOUR, false),
      msg("d2", "Lo siento. ¿Puedes enviarme una foto de la caja?", now - 49 * HOUR, true, "read"),
      msg("d3", "Claro, aquí va.", now - 48 * HOUR, false),
      msg("d4", "Gracias. Te envío un reemplazo sin coste, sale mañana.", now - 47 * HOUR, true, "read"),
      msg("d5", "Perfecto, muchas gracias por la rapidez.", now - 46 * HOUR, false),
    ],
  };

  const web: Channel = {
    id: "c_web",
    name: "Visitor · #4021",
    handle: "webchat · pricing page",
    hue: 190,
    type: "webchat",
    status: "pending",
    unread: 0,
    windowClosesAt: now + 24 * HOUR,
    messages: [
      msg("w1", "Hi, do you support multiple WhatsApp numbers?", now - 30 * MIN, false),
      msg("w2", "We do — you can route each number to its own team.", now - 28 * MIN, true, "delivered"),
    ],
  };

  return [ana, josh, rodrigo, meera, diego, web];
}
