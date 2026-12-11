// Demo data. It stands in for `/api/v3/conversations/list` +
// `/api/v1/conversations/getbyconversation/{id}` until a token is wired in
// (see src/api.ts). Names, numbers and copy mirror a real Wati team inbox.

import type { Channel, Message, TemplateData } from "./types";
import noteAudio from "../assets/voice/note.m4a";
import linen from "../assets/demo/linen.jpg";
import wool from "../assets/demo/wool.jpg";
import silk from "../assets/demo/silk.jpg";
import studio from "../assets/demo/studio.jpg";

const MIN = 60_000;
const HOUR = 60 * MIN;

function msg(id: string, text: string, at: number, mine: boolean, state?: Message["state"]): Message {
  return { id, text, at, mine, state, kind: "text" };
}

function fileMsg(id: string, name: string, size: number, mime: string, at: number, mine: boolean, state?: Message["state"]): Message {
  return { id, text: name, at, mine, state, kind: "text", file: { name, size, mime } };
}

function imageMsg(id: string, uri: string, at: number, mine: boolean, state?: Message["state"]): Message {
  return { id, text: "[photo]", at, mine, state, kind: "text", image: { uri } };
}

/** The demo voice notes play the same bundled clip; the lengths are its own. */
function voiceMsg(id: string, seconds: number, at: number, mine: boolean, state?: Message["state"]): Message {
  return {
    id,
    text: "语音",
    at,
    mine,
    state,
    kind: "text",
    voice: { seconds, size: Math.round(seconds * 8000), uri: noteAudio },
  };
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
      msg("m_link", "Se quiser, os valores estão em https://wati.io/precos", now - 35 * MIN, false, "read"),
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
      tpl(
        "m7",
        now - 2 * MIN,
        true,
        {
          header: { typeString: "text", text: "Última chamada" },
          body: "O cupom de 12% para o próximo pedido expira hoje à meia-noite.",
          footer: "Clare AI · Ofertas",
          limitedTimeOffer: { text: "12% off · termina hoje", expiresAt: now + 9 * HOUR },
          buttons: [
            { text: "Finalizar no WhatsApp", subType: "FLOW" },
            { text: "Copiar cupom", subType: "COPY_CODE", code: "CLARE12" },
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
    type: "tiktok",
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
          {
            title: "Look 01",
            subtitle: "Linen, sand",
            imageUrl: linen.url,
            buttons: [{ text: "Pick 01", subType: "QUICK_REPLY" }],
          },
          {
            title: "Look 02",
            subtitle: "Wool, ink",
            imageUrl: wool.url,
            buttons: [{ text: "Pick 02", subType: "QUICK_REPLY" }],
          },
          {
            title: "Look 03",
            subtitle: "Silk, moss",
            imageUrl: silk.url,
            buttons: [{ text: "Pick 03", subType: "QUICK_REPLY" }],
          },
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
      tpl(
        "r6",
        now - 90 * MIN,
        true,
        {
          header: { typeString: "text", text: "Pedido #1042" },
          body: "Tu plan anual queda reservado con el 15%. Confirma antes del viernes y lo dejamos listo.",
          footer: "Clare AI · Facturación",
          order: {
            orderNumber: "1042",
            status: "AWAITING_PAYMENT",
            currency: "MXN $",
            items: [
              { name: "Plan anual · Pro", quantity: 1, price: "5,949.00" },
              { name: "Asiento adicional", quantity: 2, price: "1,198.00" },
            ],
            subtotal: "8,345.00",
            tax: "1,335.20",
            total: "9,680.20",
          },
          limitedTimeOffer: { text: "15% off · hasta el viernes", expiresAt: now + 5 * HOUR },
          buttons: [
            { text: "Pagar ahora", subType: "FLOW" },
            { text: "Copiar referencia", subType: "COPY_CODE", code: "MX-1042" },
          ],
        },
        "read",
      ),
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
      tpl("n5", now - 6 * HOUR, false, {
        header: { typeString: "text", text: "SS26 · pre-orders" },
        body: "These three ship from Tuesday. Tap one to open it in the shop.",
        footer: "Catalog · 3 items",
        products: [
          {
            name: "Linen overshirt",
            description: "Sand · S–XL",
            price: "₹4,200",
            imageUrl: linen.url,
            url: "https://wati.io",
          },
          {
            name: "Merino scarf",
            description: "Ink · one size",
            price: "₹2,150",
            imageUrl: wool.url,
            url: "https://wati.io",
          },
          {
            name: "Moss silk bandana",
            description: "Moss · 50 cm",
            price: "₹1,480",
            imageUrl: silk.url,
            url: "https://wati.io",
          },
        ],
        buttons: [{ text: "Open catalog", subType: "URL", url: "https://wati.io" }],
      }),
    ],
  };

  const diego: Channel = {
    id: "c_diego",
    name: "Diego Fuentes",
    handle: "+34 611 220 918",
    hue: 338,
    type: "messenger",
    status: "solved",
    unread: 0,
    windowClosesAt: now - 2 * HOUR,
    messages: [
      msg("d1", "Hola, el pedido llegó con una caja abollada.", now - 50 * HOUR, false),
      msg("d2", "Lo siento. ¿Puedes enviarme una foto de la caja?", now - 49 * HOUR, true, "read"),
      msg("d3", "Claro, aquí va.", now - 48 * HOUR, false),
      imageMsg("d3b", studio.url, now - 47.9 * HOUR, false),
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
      // Our answer, quoting the question: the quote block sits above the reply.
      {
        ...msg("w2", "We do — you can route each number to its own team.", now - 28 * MIN, true, "delivered"),
        quoted: { text: "Hi, do you support multiple WhatsApp numbers?" },
      },
      // A ticket event and a private note: system rows, from neither side of the chat.
      { id: "w2a", text: "Ravi Patel assigned the conversation to themselves", at: now - 27 * MIN, mine: false, kind: "event" },
      { id: "w2c", text: "Can you confirm the Growth discount before I reply?", at: now - 26.5 * MIN, mine: false, kind: "note", author: "Ravi Patel" },
      tpl(
        "w3",
        now - 26 * MIN,
        true,
        {
          header: { typeString: "image", link: studio.url },
          body: "Here's the setup guide — the first page covers adding a second number.",
          footer: "Clare AI · Support",
          buttons: [
            { text: "Call support", subType: "CALL", phoneNumber: "+1 415 555 0100" },
            { text: "Copy welcome code", subType: "COPY_OFFER_CODE", code: "WELCOME10" },
            { text: "Talk to sales", subType: "QUICK_REPLY" },
          ],
        },
        "read",
      ),
      tpl("w4", now - 24 * MIN, true, {
        header: { typeString: "text", text: "Plans" },
        body: "Pick the plan that fits — tap one to see the details.",
        footer: "Clare AI · Pricing",
        limitedTimeOffer: { text: "20% off the first year" },
        carouselCards: [
          { title: "Starter", body: "1 number · 2 agents", imageUrl: linen.url, buttons: [{ text: "Choose Starter", subType: "QUICK_REPLY" }] },
          { title: "Growth", body: "3 numbers · 10 agents", imageUrl: wool.url, buttons: [{ text: "Choose Growth", subType: "QUICK_REPLY" }] },
        ],
      }),
      msg("w5", "Our office, in case you want to drop by:", now - 20 * MIN, false),
      { ...msg("w5b", "", now - 20 * MIN, false), location: { latitude: 38.7223, longitude: -9.1393, address: "Rua da Prata 80, Lisbon" } },
      {
        ...msg("w6", "", now - 18 * MIN, false),
        contacts: [
          { name: "Marta Reis", phones: ["+351 21 555 0192"] },
          { name: "Pedro Alves", phones: ["+351 91 555 0117"] },
        ],
      },
      // The customer's reply to ours, with a reaction from us and one from a teammate.
      {
        ...msg("w7", "Perfect, that's what we needed 🙌", now - 16 * MIN, false),
        quoted: { author: "Ravi Patel", text: "We do — you can route each number to its own team.", mine: true },
        reactions: [
          { emoji: "❤️", operator: true, mine: true },
          { emoji: "👍", operator: true, mine: false },
        ],
      },
      { ...msg("w8", "This message was deleted", now - 14 * MIN, false), notice: "deleted" },
      // A call: the web inbox links it into its call log, which this panel has no page for.
      { ...msg("w9", "Incoming call", now - 12 * MIN, false), notice: "unsupported" },
    ],
  };

  return [ana, josh, rodrigo, meera, diego, web];
}
