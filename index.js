const express = require("express");
const axios = require("axios");

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;
const PHONE_NUMBER_ID = process.env.PHONE_NUMBER_ID;
const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;
const VERIFY_TOKEN = process.env.VERIFY_TOKEN;
const ADMIN_PHONE_NUMBER = process.env.ADMIN_PHONE_NUMBER || "59175767760";
const ADMIN_API_KEY = process.env.ADMIN_API_KEY;
// Opcional: plantilla aprobada en Meta para alertar al equipo fuera de la ventana de 24h
const ADMIN_TEMPLATE_NAME = process.env.ADMIN_TEMPLATE_NAME;
const ADMIN_TEMPLATE_LANG = process.env.ADMIN_TEMPLATE_LANG || "es";

const SITE_URL = "https://www.dennisbaldivieso.com";

// Estado en memoria (para producción o reinicios frecuentes conviene persistir en BD)
const userSessions = new Map();
const recentLeads = new Map();

const TEXTS = {
  welcome:
    "👋 ¡Hola! Bienvenido al canal oficial de *Dennis Baldivieso* (www.dennisbaldivieso.com) 📈\n\n" +
    "🎓 Mentoría práctica para principiantes en la *Bolsa de EE. UU.* desde cero, paso a paso y con el 100% del control de tu capital 🔐.\n\n" +
    "Elige una opción para comenzar:\n" +
    "1️⃣ *INICIO* — Iniciar diagnóstico para mentoría 1 a 1 🎯\n" +
    "2️⃣ *MODULOS* — Ver el resumen de los 5 módulos 📚\n" +
    "3️⃣ *BROKER* — Dudas sobre bróker (Interactive Brokers) y capital 🏦\n" +
    "4️⃣ *ASESOR* — Hablar directamente con Dennis 💬",

  modulesSummary:
    "📚 *Resumen de los 5 Módulos — Mentoría en Bolsa de EE. UU.* 📊\n" +
    "✅ Abrir y verificar tu propia cuenta en un bróker regulado en EE. UU. (ej. Interactive Brokers).\n" +
    "✅ Diferenciar acciones, ETFs (como el S&P 500 o NASDAQ-100) y dividendos.\n" +
    "✅ Ejecutar tu primera compra real con estrategia y gestión de riesgo.\n" +
    "✅ Armar un plan de inversión mensual acorde a tu presupuesto.\n" +
    "✅ Mantener el 100% del control de tu capital sin depender de promesas irreales.\n\n" +
    "🌐 Más detalles en: " + SITE_URL + "\n\n" +
    "🚀 Responde *1* para iniciar tu diagnóstico o *4* para contactar directo con Dennis.",

  brokerInfo:
    "🏦 *Sobre bróker y control de tu capital* 🔐\n" +
    "💡 El enfoque del programa es educativo y práctico: aprendes a operar desde tu propia cuenta en un bróker regulado (como Interactive Brokers), manteniendo siempre el control de tus fondos y construyendo hábitos constantes sin requerir grandes montos iniciales.\n\n" +
    "🌐 Conoce más en: " + SITE_URL + "\n\n" +
    "📌 Responde *1* para iniciar tu diagnóstico o *4* para hablar directo con Dennis.",

  askBroker:
    "📝 *Paso 1 de 3:* ¿Ya tienes cuenta abierta en un bróker de EE. UU. (por ejemplo, Interactive Brokers) o partes completamente desde cero? 🏦\n" +
    "✍️ Responde brevemente.",

  askGoal:
    "🎯 *Paso 2 de 3:* ¿Cuál es tu objetivo principal o qué tema te interesa más? 📊\n" +
    "💡 Ej.: S&P 500, ETFs de dividendos, acciones tecnológicas, plan mensual o evitar errores al empezar.",

  askPreference:
    "🗓️ *Paso 3 de 3:* ¿Prefieres que Dennis te contacte para coordinar una mentoría 1 a 1 o deseas revisar primero más información en " +
    SITE_URL + "? 🤝",

  completed:
    "🎉 ¡Listo! Registré tus respuestas y envié el resumen a *nuestro equipo* 📲.\n\n" +
    "⏳ En breve se pondrán en contacto contigo. También puedes visitar " + SITE_URL + ".\n\n" +
    "⚠️ *Nota:* El contenido es de formación y educación financiera práctica; no constituye asesoría financiera regulada ni promesa de rentabilidad garantizada.",

  escalated:
    "💬 ¡Perfecto! Ya notifiqué a *nuestro equipo* para que atienda tu consulta de forma directa 📲.\n\n" +
    "⏳ Por favor aguarda su respuesta por este medio. Mientras tanto, puedes conocer más en " + SITE_URL + " 🌐."
};

async function sendWhatsAppMessage(to, body) {
  if (!PHONE_NUMBER_ID || !WHATSAPP_TOKEN) {
    console.warn("Faltan PHONE_NUMBER_ID o WHATSAPP_TOKEN en variables de entorno.");
    return null;
  }

  try {
    const res = await axios.post(
      `https://graph.facebook.com/v21.0/${PHONE_NUMBER_ID}/messages`,
      {
        messaging_product: "whatsapp",
        to,
        type: "text",
        text: { body }
      },
      {
        headers: {
          Authorization: `Bearer ${WHATSAPP_TOKEN}`,
          "Content-Type": "application/json"
        }
      }
    );
    return res.data;
  } catch (err) {
    console.error("Error Meta API (texto):", err.response?.data || err.message);
    return null;
  }
}

async function sendAdminTemplate(origin, prospectPhone) {
  if (!ADMIN_TEMPLATE_NAME || !PHONE_NUMBER_ID || !WHATSAPP_TOKEN) return false;

  try {
    await axios.post(
      `https://graph.facebook.com/v21.0/${PHONE_NUMBER_ID}/messages`,
      {
        messaging_product: "whatsapp",
        to: ADMIN_PHONE_NUMBER,
        type: "template",
        template: {
          name: ADMIN_TEMPLATE_NAME,
          language: { code: ADMIN_TEMPLATE_LANG },
          components: [
            {
              type: "body",
              parameters: [
                { type: "text", text: origin },
                { type: "text", text: prospectPhone }
              ]
            }
          ]
        }
      },
      {
        headers: {
          Authorization: `Bearer ${WHATSAPP_TOKEN}`,
          "Content-Type": "application/json"
        }
      }
    );
    return true;
  } catch (err) {
    console.error("Error Meta API (plantilla admin):", err.response?.data || err.message);
    return false;
  }
}

async function notifyAdmin(prospectPhone, origin, data) {
  const alertMsg =
    "🔔 *Nuevo prospecto — dennisbaldivieso.com*\n" +
    "📱 WhatsApp: " + prospectPhone + "\n" +
    "📍 Origen: " + origin + "\n" +
    (data.broker ? "🏦 Bróker / Punto de partida: " + data.broker + "\n" : "") +
    (data.goal ? "🎯 Objetivo / Consulta: " + data.goal + "\n" : "") +
    (data.preference ? "🤝 Preferencia: " + data.preference + "\n" : "");

  recentLeads.set(prospectPhone, {
    phone: prospectPhone,
    origin,
    data,
    updatedAt: new Date().toISOString()
  });

  const sentText = await sendWhatsAppMessage(ADMIN_PHONE_NUMBER, alertMsg);
  if (!sentText) {
    await sendAdminTemplate(origin, prospectPhone);
  }
}

async function handleIncomingText(from, rawText) {
  const text = (rawText || "").trim();
  const upper = text.toUpperCase();
  const session = userSessions.get(from) || { step: "IDLE", data: {} };

  // Disparadores desde los botones y formulario de www.dennisbaldivieso.com
  if (upper.includes("FORM_CONTACTO")) {
    session.step = "IDLE";
    session.data = { rawForm: text };
    userSessions.set(from, session);
    await notifyAdmin(from, "FORM_CONTACTO (Web)", { goal: text });
    await sendWhatsAppMessage(
      from,
      "✅ ¡Gracias por escribir desde *dennisbaldivieso.com*! Ya envié los datos de tu formulario a *nuestro equipo* para seguimiento 📲.\n\n" +
        "⏳ En breve te responderán. Si quieres ver el temario mientras esperas, responde *2* o *MODULOS* 📚."
    );
    return;
  }

  if (upper.includes("PENSUM_5_MODULOS") || upper === "2" || upper === "MODULOS") {
    session.step = "IDLE";
    userSessions.set(from, session);
    await sendWhatsAppMessage(from, TEXTS.modulesSummary);
    return;
  }

  if (upper.includes("INICIO_MENTORIA") || upper === "1" || upper === "INICIO") {
    session.step = "WAIT_BROKER";
    session.data = {
      origin: upper.includes("INICIO_MENTORIA")
        ? "Botón Web (INICIO_MENTORIA)"
        : "Comando 1/INICIO"
    };
    userSessions.set(from, session);
    await sendWhatsAppMessage(from, TEXTS.askBroker);
    return;
  }

  if (upper === "3" || upper === "BROKER" || upper === "BRÓKER") {
    session.step = "IDLE";
    userSessions.set(from, session);
    await sendWhatsAppMessage(from, TEXTS.brokerInfo);
    return;
  }

  if (upper === "4" || upper === "ASESOR" || upper === "DENNIS") {
    session.step = "IDLE";
    userSessions.set(from, session);
    await notifyAdmin(from, "Solicitud directa (ASESOR / 4)", { goal: text });
    await sendWhatsAppMessage(from, TEXTS.escalated);
    return;
  }

  if (upper === "MENU" || upper === "HOLA") {
    session.step = "IDLE";
    userSessions.set(from, session);
    await sendWhatsAppMessage(from, TEXTS.welcome);
    return;
  }

  // Flujo secuencial del diagnóstico en 3 pasos
  if (session.step === "WAIT_BROKER") {
    session.data.broker = text;
    session.step = "WAIT_GOAL";
    userSessions.set(from, session);
    await sendWhatsAppMessage(from, TEXTS.askGoal);
    return;
  }

  if (session.step === "WAIT_GOAL") {
    session.data.goal = text;
    session.step = "WAIT_PREFERENCE";
    userSessions.set(from, session);
    await sendWhatsAppMessage(from, TEXTS.askPreference);
    return;
  }

  if (session.step === "WAIT_PREFERENCE") {
    session.data.preference = text;
    session.step = "IDLE";
    userSessions.set(from, session);
    await notifyAdmin(from, session.data.origin || "Diagnóstico WhatsApp", session.data);
    await sendWhatsAppMessage(from, TEXTS.completed);
    return;
  }

  // Respuesta por defecto si no coincide con un comando o paso activo
  await sendWhatsAppMessage(from, TEXTS.welcome);
}

// Endpoint protegido para consultar últimos prospectos
app.get("/admin/leads", (req, res) => {
  if (ADMIN_API_KEY && req.headers["x-api-key"] !== ADMIN_API_KEY) {
    return res.sendStatus(401);
  }
  return res.json(Array.from(recentLeads.values()));
});

// Endpoint protegido para responder directamente al estudiante por WhatsApp
app.post("/admin/reply", async (req, res) => {
  if (ADMIN_API_KEY && req.headers["x-api-key"] !== ADMIN_API_KEY) {
    return res.sendStatus(401);
  }
  const { to, message } = req.body || {};
  if (!to || !message) {
    return res.status(400).json({ error: "Faltan 'to' o 'message'" });
  }

  const cleanPhone = String(to).replace(/\D/g, "");
  const result = await sendWhatsAppMessage(cleanPhone, message);
  if (!result) {
    return res.status(502).json({ error: "No se pudo enviar el mensaje en Meta API" });
  }
  return res.json({ ok: true, result });
});

// Verificación del Webhook de Meta
app.get("/webhook", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode === "subscribe" && token === VERIFY_TOKEN) {
    return res.status(200).send(challenge);
  }
  return res.sendStatus(403);
});

// Recepción de mensajes entrantes desde Meta
app.post("/webhook", async (req, res) => {
  res.sendStatus(200);

  try {
    const entry = req.body?.entry?.[0];
    const change = entry?.changes?.[0];
    const message = change?.value?.messages?.[0];

    if (!message) return;

    const from = message.from;
    const bodyText =
      message.type === "text"
        ? message.text?.body || ""
        : message.interactive?.button_reply?.title ||
          message.interactive?.list_reply?.title ||
          "";

    if (!bodyText) return;
    await handleIncomingText(from, bodyText);
  } catch (err) {
    console.error("Error procesando webhook:", err.response?.data || err.message);
  }
});

app.get("/", (req, res) => {
  res.status(200).send("Bot mentoría dennisbaldivieso.com activo");
});

app.listen(PORT, () => {
  console.log(`Servidor escuchando en puerto ${PORT}`);
});
