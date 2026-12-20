import { ApiMission, GroomingScenario, SkdChallenge } from '../types';

export const API_MISSIONS: ApiMission[] = [
  {
    id: 'api-m1',
    title: 'Миссия 1: Проверка защиты API (401 Unauthorized)',
    difficulty: 'easy',
    description:
      'Убедись, что наш HTTP-сервис 1С не отдаёт остатки дарксторов без ключа авторизации. Отправь запрос `GET /stocks` с пустыми заголовками и получи честный статус `401`.',
    goal: 'Получить код ответа 401 UNAUTHORIZED',
    method: 'GET',
    path: '/stocks?warehouse=DARKSTORE-CENTER',
    headers: {},
    body: '',
    expectedStatus: 401,
    expectedField: 'error',
    bslHandlerCode: `Функция ОстаткиGET(Запрос)
    Если НЕ ПроверитьАвторизацию(Запрос.Заголовки) Тогда
        Возврат ОтветJSON(401, Новый Структура("error, message", "UNAUTHORIZED", "Требуется X-API-Key"));
    КонецЕсли;
    // ...
КонецФункции`,
  },
  {
    id: 'api-m2',
    title: 'Миссия 2: Выгрузка доступных остатков Даркстора Центр',
    difficulty: 'easy',
    description:
      'Передай заголовок `X-API-Key: ecom-secret-2026` и запроси только доступные к продаже товары (`only_available=true`) по `DARKSTORE-CENTER`. Обрати внимание, что лосось (3 шт, все 3 в резерве) автоматически исключён!',
    goal: 'Получить 200 OK со списком свободных остатков',
    method: 'GET',
    path: '/stocks?warehouse=DARKSTORE-CENTER&only_available=true',
    headers: { 'X-API-Key': 'ecom-secret-2026' },
    body: '',
    expectedStatus: 200,
    expectedField: 'items',
    bslHandlerCode: `// Параметры URL из Запрос.ПараметрыЗапроса:
СкладКод = Запрос.ПараметрыЗапроса.Получить("warehouse");
ТолькоДоступные = (НРег(Запрос.ПараметрыЗапроса.Получить("only_available")) = "true");
// Пакетный запрос к Остатки(&ДатаСреза, Склад = &Склад) + СрезПоследних цен -> JSON`,
  },
  {
    id: 'api-m3',
    title: 'Миссия 3: Создание заказа с Idempotency-Key (201 Created)',
    difficulty: 'medium',
    description:
      'Отправь `POST /orders` с заголовками `X-API-Key` и `Idempotency-Key` для создания заказа весовых яблок и молока на открытый слот `SLT-C-11`. 1С проверит остатки, зарезервирует их и вернёт `201 Created`.',
    goal: 'Создать новый заказ и получить 201 Created (idempotent_replay = false)',
    method: 'POST',
    path: '/orders',
    headers: {
      'X-API-Key': 'ecom-secret-2026',
      'Idempotency-Key': 'web-order-mission-3',
    },
    body: JSON.stringify(
      {
        customer_id: 'CUST-01',
        warehouse: 'DARKSTORE-CENTER',
        slot_id: 'SLT-C-11',
        items: [
          { sku: 'SKU-MILK-01', qty: 2 },
          { sku: 'SKU-APPLE-04', qty: 1.0 },
        ],
      },
      null,
      2
    ),
    expectedStatus: 201,
    expectedField: 'order_id',
    bslHandlerCode: `// В транзакции:
// 1. Блокируем Idempotency-Key -> если уже есть, возвращаем 200 OK (idempotent_replay = Истина)
// 2. Блокируем РегистрНакопления.ТоварыНаСкладах по (Склад, Номенклатура)
// 3. Проверяем СвободныйОстаток >= qty (иначе 409 INSUFFICIENT_STOCK)
// 4. Проводим Документ.ЗаказКлиента -> возвращаем 201 Created`,
  },
  {
    id: 'api-m4',
    title: 'Миссия 4: Защита от оверселлинга (409 Conflict)',
    difficulty: 'medium',
    description:
      'Попробуй заказать 1 кг лосося (`SKU-SALMON-11`) на `DARKSTORE-CENTER` (где все 3 кг уже в резерве!) с новым `Idempotency-Key`. Убедись, что HTTP-сервис 1С предотвращает оверселлинг и возвращает `409 Conflict` с деталями дефицита `shortages`!',
    goal: 'Получить 409 INSUFFICIENT_STOCK с массивом shortages',
    method: 'POST',
    path: '/orders',
    headers: {
      'X-API-Key': 'ecom-secret-2026',
      'Idempotency-Key': 'web-order-oversell-4',
    },
    body: JSON.stringify(
      {
        customer_id: 'CUST-02',
        warehouse: 'DARKSTORE-CENTER',
        slot_id: 'SLT-C-11',
        items: [{ sku: 'SKU-SALMON-11', qty: 1.0 }],
      },
      null,
      2
    ),
    expectedStatus: 409,
    expectedField: 'shortages',
    bslHandlerCode: `Если Дефицит.Количество() > 0 Тогда
    ОтменитьТранзакцию();
    Тело = Новый Структура("error, message, shortages", "INSUFFICIENT_STOCK", "Оверселлинг предотвращён", Дефицит);
    Возврат ОтветJSON(409, Тело);
КонецЕсли;`,
  },
  {
    id: 'api-m5',
    title: 'Миссия 5: Пересчёт весового товара после сборки (PATCH)',
    difficulty: 'medium',
    description:
      'Сборщик собрал заказ `EC-2001`: вместо 1.0 кг яблок (`SKU-APPLE-04`) на весах вышло `1.18` кг. Отправь `PATCH /orders/EC-2001/weight` и посмотри, как 1С пересчитает `final_amount`, `delta_amount` (+36 ₽) и вернёт `payment_action: CAPTURE_EXTRA`.',
    goal: 'Получить 200 OK с пересчитанным delta_amount и payment_action',
    method: 'PATCH',
    path: '/orders/EC-2001/weight',
    headers: { 'X-API-Key': 'ecom-secret-2026' },
    body: JSON.stringify(
      {
        picked_items: [{ sku: 'SKU-APPLE-04', qty_picked: 1.18 }],
      },
      null,
      2
    ),
    expectedStatus: 200,
    expectedField: 'payment_action',
    bslHandlerCode: `// Обработчик PATCH /v1/orders/{order_id}/weight
НомерЗаказа = Запрос.ПараметрыURL.Получить("order_id");
// Обновляем КоличествоСобрано, пересчитываем Дельта = Факт - Холд,
// регистрируем событие Outbox для платёжного шлюза (досписание/возврат) и чека 54-ФЗ!`,
  },
  {
    id: 'api-m6',
    title: 'Миссия 6: Входящий вебхук от курьерской службы (HMAC)',
    difficulty: 'hard',
    description:
      'Симулируй вебхук от внешней службы доставки о вручении заказа `EC-2001` клиенту (`DELIVERED`). Обязательно передай заголовок подписи `X-Webhook-Signature: courier-hmac-key`.',
    goal: 'Получить 200 OK и обновить статус заказа EC-2001 -> DELIVERED',
    method: 'POST',
    path: '/webhooks/courier',
    headers: { 'X-Webhook-Signature': 'courier-hmac-key' },
    body: JSON.stringify(
      {
        order_id: 'EC-2001',
        status: 'DELIVERED',
      },
      null,
      2
    ),
    expectedStatus: 200,
    expectedField: 'status',
    bslHandlerCode: `// Проверка подписи входящего вебхука курьера:
Подпись = Запрос.Заголовки.Получить("X-Webhook-Signature");
Если НЕ ПодписьВебхукаВалидна(ТелоСтрока, Подпись) Тогда
    Возврат ОтветJSON(401, Новый Структура("error", "INVALID_SIGNATURE"));
КонецЕсли;
// Меняем статус заказа в 1С -> Доставлен и фиксируем время SLA`,
  },
];

export interface SkdSalesRow {
  darkstore: string;
  category: string;
  product: string;
  qty: number;
  revenue: number;
  cost: number;
  deliveryMin: number;
  slaLimit: number;
  lateFlag: number;
}

export const SKD_DEMO_DATA: SkdSalesRow[] = [
  { darkstore: 'Даркстор Центр', category: 'Молочные продукты', product: 'Молоко 3.2% 1л', qty: 5, revenue: 495, cost: 340, deliveryMin: 34, slaLimit: 45, lateFlag: 0 },
  { darkstore: 'Даркстор Центр', category: 'Молочные продукты', product: 'Творог 5% 300г', qty: 2, revenue: 330, cost: 224, deliveryMin: 52, slaLimit: 45, lateFlag: 1 },
  { darkstore: 'Даркстор Центр', category: 'Молочные продукты', product: 'Сыр Российский вес.', qty: 1.41, revenue: 1128, cost: 761, deliveryMin: 34, slaLimit: 45, lateFlag: 0 },
  { darkstore: 'Даркстор Центр', category: 'Овощи и фрукты', product: 'Яблоки Гренни Смит', qty: 1.15, revenue: 230, cost: 144, deliveryMin: 38, slaLimit: 45, lateFlag: 0 },
  { darkstore: 'Даркстор Центр', category: 'Овощи и фрукты', product: 'Томаты Черри', qty: 0.92, revenue: 368, cost: 239, deliveryMin: 52, slaLimit: 45, lateFlag: 1 },
  { darkstore: 'Даркстор Центр', category: 'Мясо', product: 'Филе куриное охл.', qty: 2.62, revenue: 1310, cost: 812, deliveryMin: 33, slaLimit: 45, lateFlag: 0 },
  { darkstore: 'Даркстор Север', category: 'Рыба', product: 'Лосось стейк свежий', qty: 1.08, revenue: 1890, cost: 1350, deliveryMin: 41, slaLimit: 60, lateFlag: 0 },
  { darkstore: 'Даркстор Север', category: 'Овощи и фрукты', product: 'Авокадо Хасс', qty: 2, revenue: 400, cost: 260, deliveryMin: 41, slaLimit: 60, lateFlag: 0 },
  { darkstore: 'Даркстор Север', category: 'Напитки', product: 'Вода минеральная 1.5л', qty: 2, revenue: 100, cost: 68, deliveryMin: 41, slaLimit: 60, lateFlag: 0 },
  { darkstore: 'Даркстор Юг', category: 'Овощи и фрукты', product: 'Яблоки Гренни Смит', qty: 2.13, revenue: 426, cost: 266, deliveryMin: 68, slaLimit: 60, lateFlag: 1 },
  { darkstore: 'Даркстор Юг', category: 'Овощи и фрукты', product: 'Томаты Черри', qty: 1.05, revenue: 420, cost: 273, deliveryMin: 68, slaLimit: 60, lateFlag: 1 },
  { darkstore: 'Даркстор Юг', category: 'Молочные продукты', product: 'Йогурт греческий 2%', qty: 3, revenue: 280, cost: 174, deliveryMin: 68, slaLimit: 60, lateFlag: 1 },
];

export const SKD_CHALLENGES: SkdChallenge[] = [
  {
    id: 'skd-c1',
    title: 'Задание 1: Маржинальность по Дарксторам и Категориям',
    description:
      'Собери двухуровневую группировку `Даркстор -> Категория`, включи вычисляемое поле `МаржаРуб` и ресурсы `Выручка`, `МаржаРуб` и `МаржаПроцент` (через отношение сумм!).',
    requiredDataset: 'sales',
    requiredGroupBy: ['darkstore', 'category'],
    requiredResources: ['revenue', 'margin', 'marginPct'],
    requireComputedField: 'margin',
    hint: 'Выбери группировки «Даркстор» и «Категория», включи вычисляемое поле «МаржаРуб» и отметь все 3 ресурса: Выручка, Маржа, Маржа %.',
  },
  {
    id: 'skd-c2',
    title: 'Задание 2: Монитор просрочек SLA с условным оформлением',
    description:
      'Собери отчёт по `Даркстор` с ресурсами `СреднееВремяМин` и `ОпозданийSLA`, и обязательно включи Условное оформление (подсветка проблемных строк красным)!',
    requiredDataset: 'sales',
    requiredGroupBy: ['darkstore'],
    requiredResources: ['avgDelivery', 'lateCount'],
    requireConditionalFormatting: true,
    hint: 'Выбери группировку «Даркстор», ресурсы «Среднее время доставки» и «Опозданий SLA», и активируй переключатель «Условное оформление».',
  },
  {
    id: 'skd-c3',
    title: 'Задание 3: Анализ товарных категорий для закупщика',
    description:
      'Сделай отчёт в разрезе `Категория -> Товар` с ресурсами `Количество`, `Выручка` и `ДоляВВыручке` (аналог `ВычислитьВыражение("Сумма(Выручка)", "ОбщийИтог")`).',
    requiredDataset: 'sales',
    requiredGroupBy: ['category', 'product'],
    requiredResources: ['qty', 'revenue', 'sharePct'],
    hint: 'Выбери группировки «Категория» и «Товар», и отметь ресурсы: Количество, Выручка и Доля в выручке (%).',
  },
  {
    id: 'skd-c4',
    title: 'Задание 4: Комплексный дашборд директора доставки',
    description:
      'Скомпонуй полный отчёт `Даркстор -> Категория` со всеми финансовыми и SLA-ресурсами (`Выручка`, `МаржаРуб`, `МаржаПроцент`, `ОпозданийSLA`) и Условным оформлением.',
    requiredDataset: 'sales',
    requiredGroupBy: ['darkstore', 'category'],
    requiredResources: ['revenue', 'margin', 'marginPct', 'lateCount'],
    requireComputedField: 'margin',
    requireConditionalFormatting: true,
    hint: 'Активируй группировки Даркстор + Категория, вычисляемое поле Маржа, 4 ресурса и Условное оформление.',
  },
];

export const GROOMING_SCENARIOS: GroomingScenario[] = [
  {
    id: 'gr-1',
    title: 'Grooming #1: Запуск весовых товаров с автодосписанием',
    sprintContext:
      'Продуктовая команда доставки продуктов (Спринт 14). Продакт хочет запустить продажу весовых яблок, сыра и мяса с оплатой картой онлайн.',
    difficulty: 'medium',
    steps: [
      {
        speaker: 'Product Manager',
        message:
          'Ребята, запускаем весовые товары! Клиент выбирает 1 кг яблок, оплачивает, сборщик взвешивает 1.15 кг, и мы просто списываем разницу. Оценим задачу в 3 SP и возьмём в этот спринт?',
        question: 'Какую реакцию и вопросы должен задать Middle 1С-разработчик на этом этапе?',
        options: [
          {
            id: 'a',
            text: '«Да, 3 SP хватит! Просто поменяю Количество в документе ЗаказКлиента при сборке.»',
            isBest: false,
            feedback:
              'Слишком рискованно! Ты упустил финансовую и регуляторную часть: холдирование с буфером (+10–15%), пересчёт скидки промокода, 2 чека 54-ФЗ и случай отказа банка при досписании.',
          },
          {
            id: 'b',
            text: '«Задача шире 3 SP — давай уточним краевые случаи: 1) Холдируем на карте +15% или досписываем отдельной транзакцией? 2) Что если на карте не хватит денег при перевесе? 3) Как ведёт себя промокод и второй чек 54-ФЗ при изменении веса?»',
            isBest: true,
            feedback:
              'Идеальный ответ уровня Middle+! Ты вскрыл ключевые продуктовые и 54-ФЗ риски ДО начала разработки и защитил команду от провала спринта.',
          },
          {
            id: 'c',
            text: '«В 1С весовые товары в e-commerce сделать невозможно, давайте продавать только фасованные штуки.»',
            isBest: false,
            feedback:
              'Категоричный отказ без предложений не подходит продуктовой команде. Бизнес теряет категорию фреш-продуктов — нужно декомпозировать и предложить рабочую архитектуру.',
          },
        ],
      },
      {
        speaker: 'Backend Lead (Сайт)',
        message:
          'Со стороны сайта и платёжки мы будем холдировать +15% на весовые позиции. Когда сборщик на весах в дарксторе взвесит товар, как 1С передаст нам итоговый вес и сумму?',
        question: 'Какой протокол интеграции ты предложишь бэкенду сайта?',
        options: [
          {
            id: 'a',
            text: '«Буду дёргать ваш HTTP-эндпоинт прямо из ОбработкаПроведения документа СборкаЗаказа в 1С.»',
            isBest: false,
            feedback:
              'Антипаттерн! HTTP-вызов внутри транзакции проведения заблокирует регистры даркстора, если сайт/банк ответит за 5 секунд.',
          },
          {
            id: 'b',
            text: '«При записи фактического веса в 1С мы атомарно пишем событие `order.weight_reconciled` с `event_id` в регистр Outbox, а фоновое задание за 2–3 секунды шлёт JSON-вебхук на сайт с ретраями. Согласуем OpenAPI-контракт с полями `qty_ordered`, `qty_picked`, `delta_amount`!»',
            isBest: true,
            feedback:
              'Блестяще! Паттерн Transactional Outbox + идемпотентный `event_id` + согласованный OpenAPI-контракт — это ровно то, что ждут от разработчика на этой вакансии.',
          },
          {
            id: 'c',
            text: '«Дайте нам прямой доступ к вашей базе PostgreSQL сайта, 1С сама сделает UPDATE.»',
            isBest: false,
            feedback:
              'Прямая запись в чужую БД нарушает инкапсуляцию сервисов и ломает бизнес-инварианты бэкенда.',
          },
        ],
      },
    ],
  },
  {
    id: 'gr-2',
    title: 'Grooming #2: Оверселлинг и «мгновенные остатки» на сайте',
    sprintContext:
      'Поддержка фиксирует 8% отмен товаров при сборке: покупатели заказывают молоко и клубнику, которые уже закончились в дарксторе.',
    difficulty: 'hard',
    steps: [
      {
        speaker: 'Операционный директор (Даркстор)',
        message:
          'Надоели отмены! Сделайте так, чтобы 1С каждые 30 секунд полностью выгружала на сайт все 35 000 товаров по всем 12 дарксторам — тогда остатки всегда будут точными!',
        question: 'Как конструктивно ответить внутреннему заказчику и предложить правильную архитектуру?',
        options: [
          {
            id: 'a',
            text: '«Понял, настрою регламентное задание на полную выгрузку 420 000 строк каждые 30 секунд.»',
            isBest: false,
            feedback:
              'Такая выгрузка положит СУБД 1С и API сайта на первом же часе пика!',
          },
          {
            id: 'b',
            text: '«Понимаю боль с отменами! Полная пересылка 420 тысяч строк каждые 30 сек перегрузит и сайт, и склад. Предлагаю решение быстрее и точнее: 1) Подпиской регистрируем только изменившиеся товары и шлём компактные дельты каждые 10 сек; 2) Выгружаем СвободныйОстаток минус страховой буфер; 3) При создании заказа в 1С ставим управляемую блокировку на остаток.»',
            isBest: true,
            feedback:
              'Супер! Ты перевёл технику на язык бизнеса, решил корневую причину отмен (резервы + буфер + дельта за 10 сек) и спас инфраструктуру от перегрузки.',
          },
          {
            id: 'c',
            text: '«Это проблема сайта, пусть сами считают остатки у себя, 1С тут ни при чём.»',
            isBest: false,
            feedback:
              '1С является мастер-системой по складским остаткам (списания, приёмка, инвентаризации, брак происходят в 1С). Перекладывание ответственности не решает проблему продукта.',
          },
        ],
      },
      {
        speaker: 'QA Lead',
        message:
          'Как мы убедимся на тестировании, что два покупателя не смогут купить последний пакет молока в одну миллисекунду?',
        question: 'Какой тест-кейс и механизм 1С ты назовёшь?',
        options: [
          {
            id: 'a',
            text: '«Под управляемой исключительной блокировкой по (Склад, Номенклатура) в `ОбработкаПроведения` запустим 2 параллельных POST /orders на последний пакет: первый получит 201 Created, второй — 409 INSUFFICIENT_STOCK.»',
            isBest: true,
            feedback:
              'Точно в цель! Именно параллельный нагрузочный тест подтверждает корректность управляемых блокировок и честный 409 Conflict.',
          },
          {
            id: 'b',
            text: '«Просто проверим глазами в коде, что есть `Если Остаток >= 1 Тогда`.»',
            isBest: false,
            feedback:
              'Без управляемой блокировки до чтения остатков `Если Остаток >= 1` не спасает от race condition (TOCTOU).',
          },
        ],
      },
    ],
  },
  {
    id: 'gr-3',
    title: 'Grooming #3: Новая аналитика SLA и рефакторинг старого отчёта',
    sprintContext:
      'Операционисты жалуются, что старый отчёт по опозданиям курьеров формируется 4 минуты и вешает 1С, а теперь туда просят добавить маржинальность и подсветку.',
    difficulty: 'medium',
    steps: [
      {
        speaker: 'Product Manager',
        message:
          'Нужно доработать старый самописный отчёт: добавить маржу в процентах, разрез по слотам доставки и красную подсветку дарксторов, где опозданий больше 10%.',
        question: 'С чего ты начнёшь техническую оценку на груминге?',
        options: [
          {
            id: 'a',
            text: '«Сначала замерим, почему старый отчёт работает 4 минуты (наверняка запросы в цикле или соединение ВТ без индексов), и переведём его на чистый пакетный запрос + СКД: маржу % посчитаем формулой ресурса `Сумма(Маржа)/Сумма(Выручка)*100`, а подсветку сделаем штатным Условным оформлением без кода!»',
            isBest: true,
            feedback:
              'Отличный инженерный подход! Ты сразу учёл техдолг (ускорение), корректную математику СКД-ресурсов и гибкость пользовательских настроек.',
          },
          {
            id: 'b',
            text: '«Допишу ещё один запрос в цикле в старый макет ТабличныйДокумент — так быстрее сдать задачу.»',
            isBest: false,
            feedback:
              'Отчёт начнёт работать 10 минут и окончательно убьёт UX пользователей. Техдолг нужно лечить, когда ты уже открыл этот модуль.',
          },
        ],
      },
    ],
  },
];
