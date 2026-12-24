
const ADMIN_ID = 452667439;

const menu = {
  inline_keyboard: [
    [{ text: "🚘 Подобрать автомобиль", callback_data: "selection" }],
    [{ text: "💰 Рассчитать стоимость", callback_data: "price" }],
    [{ text: "🔥 Каталог автомобилей", callback_data: "catalog" }],
    [{ text: "📞 Связаться с менеджером", callback_data: "manager" }]
  ]
};

const cars = [
  "🚘 Jetta VS5 — от 2 220 000 ₽",
  "🚘 Nissan X-Trail 2025 — 2 630 000 ₽",
  "🚘 iCar V23 2025 — 1 990 000 ₽",
  "🚘 Mazda CX-50 — цена по запросу",
  "🚘 Volkswagen Tayron — цена по запросу"
];

const api = (env, method) =>
  `https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`;

async function telegram(env, method, data) {
  const response = await fetch(api(env, method), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data)
  });
  const result = await response.json();
  if (!result.ok) throw new Error(result.description);
  return result;
}

async function send(env, chatId, text, keyboard) {
  return telegram(env, "sendMessage", {
    chat_id: chatId,
    text,
    ...(keyboard ? { reply_markup: keyboard } : {})
  });
}

function contact(user) {
  const name = [user.first_name, user.last_name]
    .filter(Boolean).join(" ");
  const username = user.username
    ? `@${user.username}`
    : "Не указан";
  return `Имя: ${name}\nTelegram: ${username}\nID: ${user.id}`;
}

async function startForm(env, chatId, user, type) {
  await env.BOT_STATE.put(
    `user:${user.id}`,
    JSON.stringify({ type, step: 0, answers: [] }),
    { expirationTtl: 86400 }
  );

  const question = type === "selection"
    ? "🚘 Какой автомобиль ищете? Укажите марку, модель или тип кузова."
    : "💰 Какой автомобиль нужно рассчитать? Укажите марку, модель и год.";

  await send(env, chatId, question);
}

function questions(type) {
  if (type === "selection") {
    return [
      "Какой автомобиль ищете?",
      "Какой бюджет в рублях?",
      "Новый или с пробегом?",
      "Какой тип двигателя и привод предпочитаете?",
      "В какой город доставить автомобиль?",
      "Укажите номер телефона для связи или напишите «Пропустить»."
    ];
  }
  return [
    "Марка, модель и год автомобиля?",
    "Желаемая комплектация и двигатель?",
    "В какой город доставить автомобиль?",
    "Какой бюджет в рублях?",
    "Номер телефона для связи или «Пропустить»?"
  ];
}

async function handleMessage(env, msg) {
  const chatId = msg.chat.id;
  const user = msg.from;
  if (!user || !msg.text) return;

  if (msg.text === "/start" || msg.text === "/menu") {
    await env.BOT_STATE.delete(`user:${user.id}`);
    await send(
      env, chatId,
      "👋 Добро пожаловать в IN CARS!\n\n" +
      "🚘 Автомобили из Китая, Кореи и других стран.\n" +
      "Поможем подобрать и привезти автомобиль под ключ.\n\n" +
      "Выберите интересующий раздел:",
      menu
    );
    return;
  }

  const key = `user:${user.id}`;
  const saved = await env.BOT_STATE.get(key);

  if (!saved) {
    await send(env, chatId, "Выберите раздел меню:", menu);
    return;
  }

  const state = JSON.parse(saved);
  const qs = questions(state.type);

  state.answers.push(msg.text.trim());
  state.step++;

  if (state.step < qs.length) {
    await env.BOT_STATE.put(key, JSON.stringify(state), {
      expirationTtl: 86400
    });
    await send(env, chatId, qs[state.step]);
    return;
  }

  await env.BOT_STATE.delete(key);

  const details = qs.map((q, i) =>
    `${q}\n${state.answers[i]}`
  ).join("\n\n");

  const title = state.type === "selection"
    ? "🚘 НОВАЯ ЗАЯВКА НА ПОДБОР"
    : "💰 НОВАЯ ЗАЯВКА НА РАСЧЁТ";

  await send(
    env,
    ADMIN_ID,
    `${title}\n\n${contact(user)}\n\n${details}`
  );

  await send(
    env, chatId,
    "✅ Спасибо! Ваша заявка отправлена менеджеру IN CARS.\n" +
    "Мы свяжемся с вами для уточнения деталей.",
    menu
  );
}

async function handleCallback(env, callback) {
  const chatId = callback.message.chat.id;
  const user = callback.from;
  const action = callback.data;

  await telegram(env, "answerCallbackQuery", {
    callback_query_id: callback.id
  });

  if (action === "selection" || action === "price") {
    await startForm(env, chatId, user, action);
    return;
  }

  if (action === "catalog") {
    await send(
      env, chatId,
      "🔥 КАТАЛОГ IN CARS\n\n" +
      cars.join("\n") +
      "\n\nСтоимость ориентировочная и требует подтверждения.\n" +
      "Для индивидуального предложения выберите подбор.",
      menu
    );
    return;
  }

  if (action === "manager") {
    await send(
      env, chatId,
      "📞 Менеджер IN CARS — Александр\n" +
      "Телефон: +7 961 317-78-87\n" +
      "Telegram-канал: https://t.me/InCars_Rostov\n\n" +
      "Для отправки заявки выберите подбор или расчёт.",
      menu
    );
  }
}

export default {
  async fetch(request, env) {
    if (request.method !== "POST") {
      return new Response("IN CARS bot is ready");
    }

    if (!env.BOT_TOKEN || !env.BOT_STATE) {
      return new Response("Configuration missing", { status: 503 });
    }

    if (!env.WEBHOOK_SECRET ||
        request.headers.get(
          "X-Telegram-Bot-Api-Secret-Token"
        ) !== env.WEBHOOK_SECRET) {
      return new Response("Unauthorized", { status: 403 });
    }

    try {
      const update = await request.json();

      if (update.message) {
        await handleMessage(env, update.message);
      }

      if (update.callback_query) {
        await handleCallback(env, update.callback_query);
      }

      return new Response("OK");
    } catch (error) {
      console.error(error);
      return new Response("Error", { status: 500 });
    }
  }
};
