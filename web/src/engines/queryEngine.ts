import initSqlJs, { Database, SqlJsStatic } from 'sql.js';

export interface SchemaColumn {
  name: string;
  type: string;
  note: string;
}

export interface SchemaTableInfo {
  name: string;
  kind: string;
  description: string;
  columns: SchemaColumn[];
}

export interface QueryLinterHint {
  level: 'warning' | 'info' | 'good';
  title: string;
  detail: string;
}

export interface QueryRunResult {
  ok: boolean;
  error: string;
  columns: string[];
  rows: (string | number | null)[][];
  rowCount: number;
  translatedSql: string;
  hints: QueryLinterHint[];
  elapsedMs: number;
}

export interface QueryCheckResult {
  passed: boolean;
  message: string;
  userResult: QueryRunResult;
  expectedPreview: { columns: string[]; rows: (string | number | null)[][] } | null;
}

export const DEFAULT_QUERY_PARAMS: Record<string, string | number> = {
  ДатаСреза: '2026-12-20 23:59:59',
  ДатаНач: '2026-12-01 00:00:00',
  ДатаКон: '2026-12-20 23:59:59',
  Склад: 'Даркстор Центр',
  Категория: 'Молочные продукты',
  Статус: 'Доставлен',
  ТипЦены: 'Розничная',
  Лимит: 5,
};

export const SCHEMA_INFO: SchemaTableInfo[] = [
  {
    name: 'Справочник.Номенклатура',
    kind: 'Справочник',
    description: 'Каталог продуктов интернет-магазина (штучные и весовые товары, маркировка Честный ЗНАК)',
    columns: [
      { name: 'Ссылка', type: 'Строка', note: 'Идентификатор товара (ID)' },
      { name: 'Артикул', type: 'Строка', note: 'SKU для интеграции с сайтом' },
      { name: 'Наименование', type: 'Строка', note: 'Название товара' },
      { name: 'Категория', type: 'Строка', note: 'Молочные продукты, Овощи и фрукты, Выпечка, Напитки, Мясо' },
      { name: 'ЕдиницаИзмерения', type: 'Строка', note: 'шт / кг / л' },
      { name: 'ВесовойТовар', type: 'Булево', note: '1 (Истина) для весовых продуктов' },
      { name: 'ТребуетМаркировки', type: 'Булево', note: '1 (Истина) для Честного ЗНАКа' },
      { name: 'СрокГодностиДней', type: 'Число', note: 'Срок годности для FEFO' },
      { name: 'Себестоимость', type: 'Число', note: 'Закупочная себестоимость, ₽' },
    ],
  },
  {
    name: 'Справочник.Склады',
    kind: 'Справочник',
    description: 'Дарксторы и распределительные центры доставки продуктов',
    columns: [
      { name: 'Ссылка', type: 'Строка', note: 'ID склада' },
      { name: 'Код', type: 'Строка', note: 'Код для REST API (DARKSTORE-CENTER и др.)' },
      { name: 'Наименование', type: 'Строка', note: 'Даркстор Центр, Даркстор Север, Даркстор Юг, РЦ Главный' },
      { name: 'ТипСклада', type: 'Строка', note: 'Даркстор / РЦ' },
      { name: 'ЗонаДоставки', type: 'Строка', note: 'Центр / Север / Юг / Вся сеть' },
      { name: 'Активен', type: 'Булево', note: 'Доступен ли для заказов сайта' },
    ],
  },
  {
    name: 'Справочник.Контрагенты',
    kind: 'Справочник',
    description: 'Покупатели сервиса доставки продуктов',
    columns: [
      { name: 'Ссылка', type: 'Строка', note: 'ID покупателя' },
      { name: 'Наименование', type: 'Строка', note: 'Имя клиента' },
      { name: 'Телефон', type: 'Строка', note: 'Телефон' },
      { name: 'УровеньЛояльности', type: 'Строка', note: 'Standard / Plus / VIP' },
      { name: 'ДатаРегистрации', type: 'Дата', note: 'Дата регистрации' },
    ],
  },
  {
    name: 'Документ.ЗаказКлиента',
    kind: 'Документ',
    description: 'Заказы с сайта и мобильного приложения доставки продуктов',
    columns: [
      { name: 'Ссылка', type: 'Строка', note: 'ID документа' },
      { name: 'Номер', type: 'Строка', note: 'Номер заказа (EC-1001...)' },
      { name: 'Дата', type: 'Дата', note: 'Дата и время оформления' },
      { name: 'Проведен', type: 'Булево', note: '1 = проведён' },
      { name: 'ПометкаУдаления', type: 'Булево', note: '1 = помечен на удаление' },
      { name: 'Контрагент', type: 'Ссылка', note: 'Справочник.Контрагенты.Ссылка' },
      { name: 'Склад', type: 'Ссылка', note: 'Справочник.Склады.Ссылка' },
      { name: 'Статус', type: 'Строка', note: 'Новый / Всборке / Собран / ВДоставке / Доставлен / Отменен' },
      { name: 'СлотДоставки', type: 'Строка', note: 'Например 10:00-12:00' },
      { name: 'СуммаДокумента', type: 'Число', note: 'Итоговая сумма заказа, ₽' },
      { name: 'СкидкаПромокода', type: 'Число', note: 'Сумма скидки, ₽' },
      { name: 'ВремяДоставкиМин', type: 'Число', note: 'Фактическое время доставки (мин)' },
      { name: 'ЛимитSLAМин', type: 'Число', note: 'Обещанный SLA (мин)' },
      { name: 'Курьер', type: 'Строка', note: 'Имя курьера' },
    ],
  },
  {
    name: 'Документ.ЗаказКлиента.Товары',
    kind: 'Табличная часть',
    description: 'Строки заказов (плановое и фактическое собранное количество для весовых товаров)',
    columns: [
      { name: 'Ссылка', type: 'Ссылка', note: 'Связь с Документ.ЗаказКлиента.Ссылка' },
      { name: 'НомерСтроки', type: 'Число', note: 'Порядковый номер' },
      { name: 'Номенклатура', type: 'Ссылка', note: 'Справочник.Номенклатура.Ссылка' },
      { name: 'КоличествоЗаказано', type: 'Число', note: 'Сколько заказал клиент' },
      { name: 'КоличествоСобрано', type: 'Число', note: 'Факт сборки (для весового отличается)' },
      { name: 'Цена', type: 'Число', note: 'Цена за единицу, ₽' },
      { name: 'Сумма', type: 'Число', note: 'Итого по строке, ₽' },
    ],
  },
  {
    name: 'РегистрНакопления.ТоварыНаСкладах.Остатки',
    kind: 'Виртуальная таблица',
    description: 'Остатки и резервы товаров по дарксторам на дату. Параметры: (&ДатаСреза, Условие)',
    columns: [
      { name: 'Склад', type: 'Ссылка', note: 'Измерение: Справочник.Склады.Ссылка' },
      { name: 'Номенклатура', type: 'Ссылка', note: 'Измерение: Справочник.Номенклатура.Ссылка' },
      { name: 'КоличествоОстаток', type: 'Число', note: 'Физический остаток' },
      { name: 'РезервОстаток', type: 'Число', note: 'Зарезервировано под активные заказы' },
      { name: 'СвободныйОстаток', type: 'Число', note: 'Доступно для выгрузки на сайт (Количество - Резерв)' },
    ],
  },
  {
    name: 'РегистрНакопления.Продажи.Обороты',
    kind: 'Виртуальная таблица',
    description: 'Обороты продаж за период. Параметры: (&ДатаНач, &ДатаКон, , Условие)',
    columns: [
      { name: 'Склад', type: 'Ссылка', note: 'Измерение: Склад' },
      { name: 'Номенклатура', type: 'Ссылка', note: 'Измерение: Номенклатура' },
      { name: 'Контрагент', type: 'Ссылка', note: 'Измерение: Покупатель' },
      { name: 'КоличествоОборот', type: 'Число', note: 'Продано единиц/кг' },
      { name: 'СуммаОборот', type: 'Число', note: 'Выручка, ₽' },
      { name: 'СебестоимостьОборот', type: 'Число', note: 'Себестоимость, ₽' },
    ],
  },
  {
    name: 'РегистрСведений.ЦеныНоменклатуры.СрезПоследних',
    kind: 'Виртуальная таблица',
    description: 'Актуальные цены на дату среза. Параметры: (&ДатаСреза, Условие)',
    columns: [
      { name: 'Период', type: 'Дата', note: 'Дата установки последней цены' },
      { name: 'Номенклатура', type: 'Ссылка', note: 'Измерение: Товар' },
      { name: 'ТипЦены', type: 'Строка', note: 'Розничная / Промо' },
      { name: 'Цена', type: 'Число', note: 'Актуальная цена, ₽' },
    ],
  },
  {
    name: 'РегистрСведений.СлотыДоставки',
    kind: 'Регистр сведений',
    description: 'Окна доставки по дарксторам и их загруженность',
    columns: [
      { name: 'ДатаСлота', type: 'Дата', note: 'Дата доставки' },
      { name: 'Склад', type: 'Ссылка', note: 'Даркстор' },
      { name: 'ОкноДоставки', type: 'Строка', note: '09:00-11:00, 11:00-13:00 и т.д.' },
      { name: 'Вместимость', type: 'Число', note: 'Максимум заказов в слоте' },
      { name: 'ЗанятоЗаказов', type: 'Число', note: 'Уже занято' },
    ],
  },
];

let sqlJsPromise: Promise<SqlJsStatic> | null = null;
let seedBytesCache: Uint8Array | null = null;

async function getSqlJs(wasmPathOverride?: string): Promise<SqlJsStatic> {
  if (!sqlJsPromise) {
    sqlJsPromise = initSqlJs({
      locateFile: () => wasmPathOverride || './sql-wasm.wasm',
    });
  }
  return sqlJsPromise;
}

function seedDatabase(SQL: SqlJsStatic): Uint8Array {
  if (seedBytesCache) return seedBytesCache;
  const db = new SQL.Database();
  db.run(`
    CREATE TABLE "Справочник_Номенклатура" (
      "Ссылка" TEXT PRIMARY KEY, "Артикул" TEXT, "Наименование" TEXT, "Категория" TEXT,
      "ЕдиницаИзмерения" TEXT, "ВесовойТовар" INTEGER, "ТребуетМаркировки" INTEGER,
      "СрокГодностиДней" INTEGER, "Себестоимость" REAL
    );
    CREATE TABLE "Справочник_Склады" (
      "Ссылка" TEXT PRIMARY KEY, "Код" TEXT, "Наименование" TEXT,
      "ТипСклада" TEXT, "ЗонаДоставки" TEXT, "Активен" INTEGER
    );
    CREATE TABLE "Справочник_Контрагенты" (
      "Ссылка" TEXT PRIMARY KEY, "Наименование" TEXT, "Телефон" TEXT,
      "УровеньЛояльности" TEXT, "ДатаРегистрации" TEXT
    );
    CREATE TABLE "Документ_ЗаказКлиента" (
      "Ссылка" TEXT PRIMARY KEY, "Номер" TEXT, "Дата" TEXT, "Проведен" INTEGER,
      "ПометкаУдаления" INTEGER, "Контрагент" TEXT, "Склад" TEXT, "Статус" TEXT,
      "СлотДоставки" TEXT, "СуммаДокумента" REAL, "СкидкаПромокода" REAL,
      "ВремяДоставкиМин" INTEGER, "ЛимитSLAМин" INTEGER, "Курьер" TEXT
    );
    CREATE TABLE "Документ_ЗаказКлиента_Товары" (
      "Ссылка" TEXT, "НомерСтроки" INTEGER, "Номенклатура" TEXT,
      "КоличествоЗаказано" REAL, "КоличествоСобрано" REAL, "Цена" REAL, "Сумма" REAL
    );
    CREATE TABLE "РегистрНакопления_ТоварыНаСкладах_Движения" (
      "Период" TEXT, "Склад" TEXT, "Номенклатура" TEXT,
      "ВидДвижения" TEXT, "Количество" REAL, "Резерв" REAL
    );
    CREATE TABLE "РегистрНакопления_Продажи_Движения" (
      "Период" TEXT, "Склад" TEXT, "Номенклатура" TEXT, "Контрагент" TEXT,
      "Количество" REAL, "Сумма" REAL, "Себестоимость" REAL
    );
    CREATE TABLE "РегистрСведений_ЦеныНоменклатуры_Записи" (
      "Период" TEXT, "Номенклатура" TEXT, "ТипЦены" TEXT, "Цена" REAL
    );
    CREATE TABLE "РегистрСведений_СлотыДоставки" (
      "ДатаСлота" TEXT, "Склад" TEXT, "ОкноДоставки" TEXT,
      "Вместимость" INTEGER, "ЗанятоЗаказов" INTEGER
    );
  `);

  const insertMany = (sql: string, rows: (string | number)[][]) => {
    const stmt = db.prepare(sql);
    for (const r of rows) stmt.run(r);
    stmt.free();
  };

  insertMany('INSERT INTO "Справочник_Номенклатура" VALUES (?,?,?,?,?,?,?,?,?)', [
    ['Т01', 'SKU-MILK-01', 'Молоко 3.2% 1л', 'Молочные продукты', 'шт', 0, 1, 7, 68.0],
    ['Т02', 'SKU-TVOROG-02', 'Творог 5% 300г', 'Молочные продукты', 'шт', 0, 1, 10, 112.0],
    ['Т03', 'SKU-CHEESE-03', 'Сыр Российский весовой', 'Молочные продукты', 'кг', 1, 1, 30, 540.0],
    ['Т04', 'SKU-APPLE-04', 'Яблоки Гренни Смит', 'Овощи и фрукты', 'кг', 1, 0, 21, 125.0],
    ['Т05', 'SKU-TOMATO-05', 'Томаты Черри сладкие', 'Овощи и фрукты', 'кг', 1, 0, 12, 260.0],
    ['Т06', 'SKU-AVOCADO-06', 'Авокадо Хасс спелое', 'Овощи и фрукты', 'шт', 0, 0, 6, 130.0],
    ['Т07', 'SKU-BREAD-07', 'Багет ремесленный', 'Выпечка', 'шт', 0, 0, 2, 42.0],
    ['Т08', 'SKU-CROISS-08', 'Круассан сливочный', 'Выпечка', 'шт', 0, 0, 2, 55.0],
    ['Т09', 'SKU-WATER-09', 'Вода минеральная 1.5л', 'Напитки', 'шт', 0, 1, 365, 34.0],
    ['Т10', 'SKU-CHICK-10', 'Филе куриное охлаждённое', 'Мясо', 'кг', 1, 0, 5, 310.0],
    ['Т11', 'SKU-SALMON-11', 'Лосось стейк свежий', 'Рыба', 'кг', 1, 0, 3, 1250.0],
    ['Т12', 'SKU-YOGURT-12', 'Йогурт греческий 2%', 'Молочные продукты', 'шт', 0, 1, 14, 58.0],
  ]);

  insertMany('INSERT INTO "Справочник_Склады" VALUES (?,?,?,?,?,?)', [
    ['С01', 'DARKSTORE-CENTER', 'Даркстор Центр', 'Даркстор', 'Центр', 1],
    ['С02', 'DARKSTORE-NORTH', 'Даркстор Север', 'Даркстор', 'Север', 1],
    ['С03', 'DARKSTORE-SOUTH', 'Даркстор Юг', 'Даркстор', 'Юг', 1],
    ['С04', 'RC-MAIN', 'РЦ Главный', 'РЦ', 'Вся сеть', 0],
  ]);

  insertMany('INSERT INTO "Справочник_Контрагенты" VALUES (?,?,?,?,?)', [
    ['К01', 'Анна Смирнова', '+79991112233', 'VIP', '2025-02-10'],
    ['К02', 'Дмитрий Волков', '+79992223344', 'Plus', '2025-06-18'],
    ['К03', 'Елена Козлова', '+79993334455', 'VIP', '2025-01-05'],
    ['К04', 'Максим Орлов', '+79994445566', 'Standard', '2026-08-22'],
    ['К05', 'Ольга Морозова', '+79995556677', 'Plus', '2026-03-14'],
  ]);

  insertMany('INSERT INTO "Документ_ЗаказКлиента" VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)', [
    ['З01', 'EC-1001', '2026-12-05 10:15:00', 1, 0, 'К01', 'С01', 'Доставлен', '11:00-13:00', 1418.0, 100.0, 38, 45, 'Иван П.'],
    ['З02', 'EC-1002', '2026-12-08 14:20:00', 1, 0, 'К02', 'С01', 'Доставлен', '15:00-17:00', 982.0, 0.0, 52, 45, 'Сергей К.'],
    ['З03', 'EC-1003', '2026-12-10 09:05:00', 1, 0, 'К03', 'С02', 'Доставлен', '10:00-12:00', 2390.0, 200.0, 41, 60, 'Артём В.'],
    ['З04', 'EC-1004', '2026-12-12 18:40:00', 1, 0, 'К04', 'С02', 'Отменен', '19:00-21:00', 650.0, 0.0, 0, 60, ''],
    ['З05', 'EC-1005', '2026-12-15 11:30:00', 1, 0, 'К01', 'С01', 'Доставлен', '12:00-14:00', 1845.0, 150.0, 29, 45, 'Иван П.'],
    ['З06', 'EC-1006', '2026-12-18 16:10:00', 1, 0, 'К05', 'С03', 'Доставлен', '17:00-19:00', 1126.0, 0.0, 68, 60, 'Денис Н.'],
    ['З07', 'EC-1007', '2026-12-19 12:05:00', 1, 0, 'К03', 'С01', 'Собран', '13:00-15:00', 1598.0, 0.0, 0, 45, 'Иван П.'],
    ['З08', 'EC-1008', '2026-12-20 10:00:00', 1, 0, 'К02', 'С02', 'Всборке', '11:00-13:00', 870.0, 50.0, 0, 60, ''],
    ['З09', 'EC-1009', '2026-12-20 11:45:00', 0, 1, 'К04', 'С03', 'Отменен', '13:00-15:00', 420.0, 0.0, 0, 60, ''],
  ]);

  insertMany('INSERT INTO "Документ_ЗаказКлиента_Товары" VALUES (?,?,?,?,?,?,?)', [
    ['З01', 1, 'Т01', 2.0, 2.0, 99.0, 198.0],
    ['З01', 2, 'Т04', 1.0, 1.15, 200.0, 230.0],
    ['З01', 3, 'Т03', 0.5, 0.55, 800.0, 440.0],
    ['З01', 4, 'Т10', 1.0, 1.1, 500.0, 550.0],
    ['З02', 1, 'Т02', 2.0, 2.0, 165.0, 330.0],
    ['З02', 2, 'Т05', 1.0, 0.92, 400.0, 368.0],
    ['З02', 3, 'Т07', 2.0, 2.0, 92.0, 184.0],
    ['З02', 4, 'Т09', 2.0, 2.0, 50.0, 100.0],
    ['З03', 1, 'Т11', 1.0, 1.08, 1750.0, 1890.0],
    ['З03', 2, 'Т06', 2.0, 2.0, 200.0, 400.0],
    ['З03', 3, 'Т09', 2.0, 2.0, 50.0, 100.0],
    ['З04', 1, 'Т01', 3.0, 0.0, 99.0, 297.0],
    ['З04', 2, 'Т08', 3.0, 0.0, 118.0, 353.0],
    ['З05', 1, 'Т01', 3.0, 3.0, 99.0, 297.0],
    ['З05', 2, 'Т03', 0.8, 0.86, 800.0, 688.0],
    ['З05', 3, 'Т10', 1.5, 1.52, 500.0, 760.0],
    ['З05', 4, 'Т09', 2.0, 2.0, 50.0, 100.0],
    ['З06', 1, 'Т04', 2.0, 2.13, 200.0, 426.0],
    ['З06', 2, 'Т05', 1.0, 1.05, 400.0, 420.0],
    ['З06', 3, 'Т12', 3.0, 3.0, 93.33, 280.0],
    ['З07', 1, 'Т01', 4.0, 4.0, 99.0, 396.0],
    ['З07', 2, 'Т10', 2.0, 2.04, 500.0, 1020.0],
    ['З07', 3, 'Т07', 2.0, 2.0, 91.0, 182.0],
    ['З08', 1, 'Т02', 3.0, 0.0, 165.0, 495.0],
    ['З08', 2, 'Т04', 1.5, 0.0, 200.0, 300.0],
    ['З08', 3, 'Т09', 1.5, 0.0, 50.0, 75.0],
  ]);

  insertMany('INSERT INTO "РегистрНакопления_ТоварыНаСкладах_Движения" VALUES (?,?,?,?,?,?)', [
    ['2026-12-01 08:00:00', 'С01', 'Т01', 'Приход', 50.0, 0.0],
    ['2026-12-05 10:20:00', 'С01', 'Т01', 'Расход', 2.0, 0.0],
    ['2026-12-15 11:35:00', 'С01', 'Т01', 'Расход', 3.0, 0.0],
    ['2026-12-19 12:10:00', 'С01', 'Т01', 'Приход', 0.0, 4.0],
    ['2026-12-01 08:00:00', 'С01', 'Т02', 'Приход', 18.0, 0.0],
    ['2026-12-08 14:25:00', 'С01', 'Т02', 'Расход', 2.0, 0.0],
    ['2026-12-01 08:00:00', 'С01', 'Т03', 'Приход', 12.0, 0.0],
    ['2026-12-15 11:35:00', 'С01', 'Т03', 'Расход', 1.41, 0.0],
    ['2026-12-01 08:00:00', 'С01', 'Т04', 'Приход', 35.0, 0.0],
    ['2026-12-05 10:20:00', 'С01', 'Т04', 'Расход', 1.15, 0.0],
    ['2026-12-01 08:00:00', 'С01', 'Т05', 'Приход', 15.0, 0.0],
    ['2026-12-08 14:25:00', 'С01', 'Т05', 'Расход', 15.0, 0.0],
    ['2026-12-01 08:00:00', 'С01', 'Т07', 'Приход', 20.0, 0.0],
    ['2026-12-19 12:10:00', 'С01', 'Т07', 'Приход', 0.0, 2.0],
    ['2026-12-01 08:00:00', 'С01', 'Т09', 'Приход', 60.0, 0.0],
    ['2026-12-01 08:00:00', 'С01', 'Т10', 'Приход', 14.0, 0.0],
    ['2026-12-15 11:35:00', 'С01', 'Т10', 'Расход', 2.62, 0.0],
    ['2026-12-19 12:10:00', 'С01', 'Т10', 'Приход', 0.0, 2.04],
    ['2026-12-01 08:00:00', 'С01', 'Т11', 'Приход', 3.0, 0.0],
    ['2026-12-19 15:00:00', 'С01', 'Т11', 'Приход', 0.0, 3.0],
    ['2026-12-01 08:00:00', 'С02', 'Т01', 'Приход', 30.0, 0.0],
    ['2026-12-01 08:00:00', 'С02', 'Т02', 'Приход', 10.0, 0.0],
    ['2026-12-20 10:05:00', 'С02', 'Т02', 'Приход', 0.0, 3.0],
    ['2026-12-01 08:00:00', 'С02', 'Т04', 'Приход', 22.0, 0.0],
    ['2026-12-20 10:05:00', 'С02', 'Т04', 'Приход', 0.0, 1.5],
    ['2026-12-01 08:00:00', 'С02', 'Т06', 'Приход', 8.0, 0.0],
    ['2026-12-10 09:10:00', 'С02', 'Т06', 'Расход', 2.0, 0.0],
    ['2026-12-01 08:00:00', 'С02', 'Т11', 'Приход', 6.0, 0.0],
    ['2026-12-10 09:10:00', 'С02', 'Т11', 'Расход', 1.08, 0.0],
    ['2026-12-01 08:00:00', 'С03', 'Т01', 'Приход', 25.0, 0.0],
    ['2026-12-01 08:00:00', 'С03', 'Т04', 'Приход', 16.0, 0.0],
    ['2026-12-18 16:15:00', 'С03', 'Т04', 'Расход', 2.13, 0.0],
    ['2026-12-01 08:00:00', 'С03', 'Т05', 'Приход', 9.0, 0.0],
    ['2026-12-18 16:15:00', 'С03', 'Т05', 'Расход', 1.05, 0.0],
    ['2026-12-01 08:00:00', 'С03', 'Т12', 'Приход', 24.0, 0.0],
    ['2026-12-18 16:15:00', 'С03', 'Т12', 'Расход', 3.0, 0.0],
  ]);

  insertMany('INSERT INTO "РегистрНакопления_Продажи_Движения" VALUES (?,?,?,?,?,?,?)', [
    ['2026-12-05 11:00:00', 'С01', 'Т01', 'К01', 2.0, 198.0, 136.0],
    ['2026-12-05 11:00:00', 'С01', 'Т04', 'К01', 1.15, 230.0, 143.75],
    ['2026-12-05 11:00:00', 'С01', 'Т03', 'К01', 0.55, 440.0, 297.0],
    ['2026-12-05 11:00:00', 'С01', 'Т10', 'К01', 1.1, 550.0, 341.0],
    ['2026-12-08 15:12:00', 'С01', 'Т02', 'К02', 2.0, 330.0, 224.0],
    ['2026-12-08 15:12:00', 'С01', 'Т05', 'К02', 0.92, 368.0, 239.2],
    ['2026-12-08 15:12:00', 'С01', 'Т07', 'К02', 2.0, 184.0, 84.0],
    ['2026-12-08 15:12:00', 'С01', 'Т09', 'К02', 2.0, 100.0, 68.0],
    ['2026-12-10 09:46:00', 'С02', 'Т11', 'К03', 1.08, 1890.0, 1350.0],
    ['2026-12-10 09:46:00', 'С02', 'Т06', 'К03', 2.0, 400.0, 260.0],
    ['2026-12-10 09:46:00', 'С02', 'Т09', 'К03', 2.0, 100.0, 68.0],
    ['2026-12-15 11:59:00', 'С01', 'Т01', 'К01', 3.0, 297.0, 204.0],
    ['2026-12-15 11:59:00', 'С01', 'Т03', 'К01', 0.86, 688.0, 464.4],
    ['2026-12-15 11:59:00', 'С01', 'Т10', 'К01', 1.52, 760.0, 471.2],
    ['2026-12-15 11:59:00', 'С01', 'Т09', 'К01', 2.0, 100.0, 68.0],
    ['2026-12-18 17:18:00', 'С03', 'Т04', 'К05', 2.13, 426.0, 266.25],
    ['2026-12-18 17:18:00', 'С03', 'Т05', 'К05', 1.05, 420.0, 273.0],
    ['2026-12-18 17:18:00', 'С03', 'Т12', 'К05', 3.0, 280.0, 174.0],
  ]);

  insertMany('INSERT INTO "РегистрСведений_ЦеныНоменклатуры_Записи" VALUES (?,?,?,?)', [
    ['2026-11-01 00:00:00', 'Т01', 'Розничная', 92.0],
    ['2026-12-01 00:00:00', 'Т01', 'Розничная', 99.0],
    ['2026-12-15 00:00:00', 'Т01', 'Промо', 85.0],
    ['2026-11-01 00:00:00', 'Т02', 'Розничная', 155.0],
    ['2026-12-01 00:00:00', 'Т02', 'Розничная', 165.0],
    ['2026-12-01 00:00:00', 'Т03', 'Розничная', 800.0],
    ['2026-11-10 00:00:00', 'Т04', 'Розничная', 185.0],
    ['2026-12-01 00:00:00', 'Т04', 'Розничная', 200.0],
    ['2026-12-01 00:00:00', 'Т05', 'Розничная', 400.0],
    ['2026-12-01 00:00:00', 'Т06', 'Розничная', 200.0],
    ['2026-12-01 00:00:00', 'Т07', 'Розничная', 92.0],
    ['2026-12-01 00:00:00', 'Т08', 'Розничная', 118.0],
    ['2026-12-01 00:00:00', 'Т09', 'Розничная', 50.0],
    ['2026-12-01 00:00:00', 'Т10', 'Розничная', 500.0],
    ['2026-12-01 00:00:00', 'Т11', 'Розничная', 1750.0],
    ['2026-12-01 00:00:00', 'Т12', 'Розничная', 95.0],
    ['2026-12-25 00:00:00', 'Т01', 'Розничная', 109.0],
  ]);

  insertMany('INSERT INTO "РегистрСведений_СлотыДоставки" VALUES (?,?,?,?,?)', [
    ['2026-12-21', 'С01', '09:00-11:00', 20, 20],
    ['2026-12-21', 'С01', '11:00-13:00', 20, 14],
    ['2026-12-21', 'С01', '13:00-15:00', 25, 9],
    ['2026-12-21', 'С02', '09:00-11:00', 15, 12],
    ['2026-12-21', 'С02', '11:00-13:00', 15, 15],
    ['2026-12-21', 'С03', '11:00-13:00', 12, 4],
    ['2026-12-21', 'С03', '13:00-15:00', 12, 10],
  ]);

  seedBytesCache = db.export();
  db.close();
  return seedBytesCache;
}

const WB_L = '(?<![А-Яа-яЁёA-Za-z0-9_])';
const WB_R = '(?![А-Яа-яЁёA-Za-z0-9_])';

function stripComments(text: string): string {
  let out = '';
  let inStr = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      inStr = !inStr;
      out += ch;
    } else if (!inStr && ch === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i++;
      if (i < text.length) out += '\n';
    } else {
      out += ch;
    }
  }
  return out;
}

function splitBatches(text: string): string[] {
  const batches: string[] = [];
  let buf = '';
  let inStr = false;
  for (const ch of text) {
    if (ch === '"') {
      inStr = !inStr;
      buf += ch;
    } else if (ch === ';' && !inStr) {
      if (buf.trim()) batches.push(buf.trim());
      buf = '';
    } else {
      buf += ch;
    }
  }
  if (buf.trim()) batches.push(buf.trim());
  return batches;
}

function splitTopLevelArgs(argStr: string): string[] {
  const args: string[] = [];
  let buf = '';
  let depth = 0;
  let inStr = false;
  for (const ch of argStr) {
    if (ch === '"' || ch === "'") {
      inStr = !inStr;
      buf += ch;
    } else if (!inStr && ch === '(') {
      depth++;
      buf += ch;
    } else if (!inStr && ch === ')') {
      depth--;
      buf += ch;
    } else if (!inStr && ch === ',' && depth === 0) {
      args.push(buf.trim());
      buf = '';
    } else {
      buf += ch;
    }
  }
  if (buf.length > 0 || argStr.trim().endsWith(',')) args.push(buf.trim());
  return args;
}

function translateTokens(text: string): string {
  const parts = text.split(/("(?:""|[^"])*"|'(?:''|[^'])*')/g);
  const phrases: [RegExp, string][] = [
    [new RegExp(`${WB_L}ЛЕВОЕ\\s+ВНЕШНЕЕ\\s+СОЕДИНЕНИЕ${WB_R}`, 'gi'), 'LEFT JOIN'],
    [new RegExp(`${WB_L}ЛЕВОЕ\\s+СОЕДИНЕНИЕ${WB_R}`, 'gi'), 'LEFT JOIN'],
    [new RegExp(`${WB_L}ПРАВОЕ\\s+ВНЕШНЕЕ\\s+СОЕДИНЕНИЕ${WB_R}`, 'gi'), 'RIGHT JOIN'],
    [new RegExp(`${WB_L}ПРАВОЕ\\s+СОЕДИНЕНИЕ${WB_R}`, 'gi'), 'RIGHT JOIN'],
    [new RegExp(`${WB_L}ПОЛНОЕ\\s+ВНЕШНЕЕ\\s+СОЕДИНЕНИЕ${WB_R}`, 'gi'), 'FULL OUTER JOIN'],
    [new RegExp(`${WB_L}ПОЛНОЕ\\s+СОЕДИНЕНИЕ${WB_R}`, 'gi'), 'FULL OUTER JOIN'],
    [new RegExp(`${WB_L}ВНУТРЕННЕЕ\\s+СОЕДИНЕНИЕ${WB_R}`, 'gi'), 'INNER JOIN'],
    [new RegExp(`${WB_L}СГРУППИРОВАТЬ\\s+ПО${WB_R}`, 'gi'), 'GROUP BY'],
    [new RegExp(`${WB_L}УПОРЯДОЧИТЬ\\s+ПО${WB_R}`, 'gi'), 'ORDER BY'],
    [new RegExp(`${WB_L}ОБЪЕДИНИТЬ\\s+ВСЕ${WB_R}`, 'gi'), 'UNION ALL'],
    [new RegExp(`${WB_L}ОБЪЕДИНИТЬ${WB_R}`, 'gi'), 'UNION'],
    [new RegExp(`${WB_L}ЕСТЬ\\s+НЕ\\s+NULL${WB_R}`, 'gi'), 'IS NOT NULL'],
    [new RegExp(`${WB_L}ЕСТЬ\\s+NULL${WB_R}`, 'gi'), 'IS NULL'],
    [new RegExp(`${WB_L}НЕ\\s+В\\s*\\(`, 'gi'), 'NOT IN ('],
    [new RegExp(`${WB_L}ДЛЯ\\s+ИЗМЕНЕНИЯ${WB_R}`, 'gi'), ''],
    [new RegExp(`${WB_L}АВТОУПОРЯДОЧИВАНИЕ${WB_R}`, 'gi'), ''],
  ];

  const words: [RegExp, string][] = [
    [new RegExp(`${WB_L}ВЫБРАТЬ${WB_R}`, 'gi'), 'SELECT'],
    [new RegExp(`${WB_L}РАЗРЕШЕННЫЕ${WB_R}`, 'gi'), ''],
    [new RegExp(`${WB_L}РАЗЛИЧНЫЕ${WB_R}`, 'gi'), 'DISTINCT'],
    [new RegExp(`${WB_L}ИЗ${WB_R}`, 'gi'), 'FROM'],
    [new RegExp(`${WB_L}КАК${WB_R}`, 'gi'), 'AS'],
    [new RegExp(`${WB_L}ГДЕ${WB_R}`, 'gi'), 'WHERE'],
    [new RegExp(`${WB_L}ИМЕЮЩИЕ${WB_R}`, 'gi'), 'HAVING'],
    [new RegExp(`${WB_L}ПО${WB_R}`, 'gi'), 'ON'],
    [new RegExp(`${WB_L}ВЫБОР${WB_R}`, 'gi'), 'CASE'],
    [new RegExp(`${WB_L}КОГДА${WB_R}`, 'gi'), 'WHEN'],
    [new RegExp(`${WB_L}ТОГДА${WB_R}`, 'gi'), 'THEN'],
    [new RegExp(`${WB_L}ИНАЧЕ${WB_R}`, 'gi'), 'ELSE'],
    [new RegExp(`${WB_L}КОНЕЦ${WB_R}`, 'gi'), 'END'],
    [new RegExp(`${WB_L}И${WB_R}`, 'gi'), 'AND'],
    [new RegExp(`${WB_L}ИЛИ${WB_R}`, 'gi'), 'OR'],
    [new RegExp(`${WB_L}НЕ${WB_R}`, 'gi'), 'NOT'],
    [new RegExp(`${WB_L}МЕЖДУ${WB_R}`, 'gi'), 'BETWEEN'],
    [new RegExp(`${WB_L}В(?=\\s*\\()`, 'gi'), 'IN'],
    [new RegExp(`${WB_L}ПОДОБНО${WB_R}`, 'gi'), 'LIKE'],
    [new RegExp(`${WB_L}ВОЗР${WB_R}`, 'gi'), 'ASC'],
    [new RegExp(`${WB_L}УБЫВ${WB_R}`, 'gi'), 'DESC'],
    [new RegExp(`${WB_L}ИСТИНА${WB_R}`, 'gi'), '1'],
    [new RegExp(`${WB_L}ЛОЖЬ${WB_R}`, 'gi'), '0'],
    [new RegExp(`${WB_L}ЕСТЬNULL\\s*\\(`, 'gi'), 'COALESCE('],
    [new RegExp(`${WB_L}СУММА\\s*\\(`, 'gi'), 'SUM('],
    [new RegExp(`${WB_L}КОЛИЧЕСТВО\\s*\\(`, 'gi'), 'COUNT('],
    [new RegExp(`${WB_L}МАКСИМУМ\\s*\\(`, 'gi'), 'MAX('],
    [new RegExp(`${WB_L}МИНИМУМ\\s*\\(`, 'gi'), 'MIN('],
    [new RegExp(`${WB_L}СРЕДНЕЕ\\s*\\(`, 'gi'), 'AVG('],
    [new RegExp(`${WB_L}ПОДСТРОКА\\s*\\(`, 'gi'), 'SUBSTR('],
    [new RegExp(`${WB_L}СТРДЛИНА\\s*\\(`, 'gi'), 'LENGTH('],
    [new RegExp(`${WB_L}ОКР\\s*\\(`, 'gi'), 'ROUND('],
  ];

  return parts
    .map((part, idx) => {
      if (idx % 2 === 1) {
        if (part.startsWith('"') && part.endsWith('"')) {
          const inner = part.slice(1, -1).replace(/""/g, '"').replace(/'/g, "''");
          return `'${inner}'`;
        }
        return part;
      }
      let s = part.replace(/&([А-Яа-яЁёA-Za-z_][А-Яа-яЁёA-Za-z0-9_]*)/g, ':$1');
      for (const [rx, repl] of phrases) s = s.replace(rx, repl);
      for (const [rx, repl] of words) s = s.replace(rx, repl);
      return s;
    })
    .join('');
}

function expandVirtualTables(query: string): string {
  const replaceVt = (text: string, pattern: RegExp, builder: (argsRaw: string) => string): string => {
    let out = text;
    while (true) {
      const m = pattern.exec(out);
      if (!m) break;
      const start = m.index;
      let end = m.index + m[0].length;
      let argsRaw = '';
      let k = end;
      while (k < out.length && /\s/.test(out[k])) k++;
      if (out[k] === '(') {
        let depth = 0;
        let inStr = false;
        for (let p = k; p < out.length; p++) {
          const ch = out[p];
          if (ch === '"' || ch === "'") inStr = !inStr;
          else if (!inStr) {
            if (ch === '(') depth++;
            else if (ch === ')') {
              depth--;
              if (depth === 0) {
                argsRaw = out.slice(k + 1, p);
                end = p + 1;
                break;
              }
            }
          }
        }
      }
      out = out.slice(0, start) + builder(argsRaw) + out.slice(end);
    }
    return out;
  };

  let res = replaceVt(
    query,
    new RegExp(`РегистрНакопления\\.ТоварыНаСкладах\\.Остатки${WB_R}`, 'i'),
    (argsRaw) => {
      const args = argsRaw.trim() ? splitTopLevelArgs(argsRaw) : [];
      const dateExpr = args[0] ? translateTokens(args[0]) : '';
      const condExpr = args[1] ? translateTokens(args[1]) : '';
      const whereSql = dateExpr ? `WHERE [Период] <= ${dateExpr}` : '';
      const outerWhere = condExpr ? `WHERE ${condExpr}` : '';
      return `(SELECT * FROM (SELECT [Склад], [Номенклатура], ROUND(SUM(CASE WHEN [ВидДвижения] = 'Приход' THEN [Количество] ELSE -[Количество] END), 3) AS [КоличествоОстаток], ROUND(SUM(CASE WHEN [ВидДвижения] = 'Приход' THEN [Резерв] ELSE -[Резерв] END), 3) AS [РезервОстаток], ROUND(SUM(CASE WHEN [ВидДвижения] = 'Приход' THEN ([Количество] - [Резерв]) ELSE -([Количество] - [Резерв]) END), 3) AS [СвободныйОстаток] FROM [РегистрНакопления_ТоварыНаСкладах_Движения] ${whereSql} GROUP BY [Склад], [Номенклатура] HAVING ABS([КоличествоОстаток]) > 0.0001 OR ABS([РезервОстаток]) > 0.0001) ${outerWhere})`;
    }
  );

  res = replaceVt(
    res,
    new RegExp(`РегистрНакопления\\.Продажи\\.Обороты${WB_R}`, 'i'),
    (argsRaw) => {
      const args = argsRaw.trim() ? splitTopLevelArgs(argsRaw) : [];
      const d1 = args[0] ? translateTokens(args[0]) : '';
      const d2 = args[1] ? translateTokens(args[1]) : '';
      const condRaw =
        args.length >= 4 && args[3]
          ? args[3]
          : args.length === 3 && (args[2].includes('=') || args[2].toUpperCase().includes('В'))
            ? args[2]
            : '';
      const condExpr = condRaw ? translateTokens(condRaw) : '';
      const parts: string[] = [];
      if (d1) parts.push(`[Период] >= ${d1}`);
      if (d2) parts.push(`[Период] <= ${d2}`);
      if (condExpr) parts.push(`(${condExpr})`);
      const whereSql = parts.length ? `WHERE ${parts.join(' AND ')}` : '';
      return `(SELECT [Склад], [Номенклатура], [Контрагент], ROUND(SUM([Количество]), 3) AS [КоличествоОборот], ROUND(SUM([Сумма]), 2) AS [СуммаОборот], ROUND(SUM([Себестоимость]), 2) AS [СебестоимостьОборот] FROM [РегистрНакопления_Продажи_Движения] ${whereSql} GROUP BY [Склад], [Номенклатура], [Контрагент])`;
    }
  );

  res = replaceVt(
    res,
    new RegExp(`РегистрСведений\\.ЦеныНоменклатуры\\.СрезПоследних${WB_R}`, 'i'),
    (argsRaw) => {
      const args = argsRaw.trim() ? splitTopLevelArgs(argsRaw) : [];
      const dateExpr = args[0] ? translateTokens(args[0]) : '';
      const condExpr = args[1] ? translateTokens(args[1]) : '';
      const parts: string[] = [];
      if (dateExpr) parts.push(`[Период] <= ${dateExpr}`);
      if (condExpr) parts.push(`(${condExpr})`);
      const whereSql = parts.length ? `WHERE ${parts.join(' AND ')}` : '';
      return `(SELECT [Период], [Номенклатура], [ТипЦены], [Цена] FROM (SELECT [Период], [Номенклатура], [ТипЦены], [Цена], ROW_NUMBER() OVER (PARTITION BY [Номенклатура], [ТипЦены] ORDER BY [Период] DESC) AS _rn FROM [РегистрСведений_ЦеныНоменклатуры_Записи] ${whereSql}) WHERE _rn = 1)`;
    }
  );

  return res;
}

function replacePhysicalTables(query: string): string {
  return query
    .replace(new RegExp(`Документ\\.ЗаказКлиента\\.Товары${WB_R}`, 'gi'), '[Документ_ЗаказКлиента_Товары]')
    .replace(new RegExp(`Документ\\.ЗаказКлиента${WB_R}`, 'gi'), '[Документ_ЗаказКлиента]')
    .replace(new RegExp(`Справочник\\.Номенклатура${WB_R}`, 'gi'), '[Справочник_Номенклатура]')
    .replace(new RegExp(`Справочник\\.Склады${WB_R}`, 'gi'), '[Справочник_Склады]')
    .replace(new RegExp(`Справочник\\.Контрагенты${WB_R}`, 'gi'), '[Справочник_Контрагенты]')
    .replace(new RegExp(`РегистрСведений\\.СлотыДоставки${WB_R}`, 'gi'), '[РегистрСведений_СлотыДоставки]');
}

function translateSingleBatch(batch: string): { sql: string; extras: string[] } {
  let clean = batch.trim();

  const mDrop = new RegExp(`^УНИЧТОЖИТЬ\\s+([А-Яа-яЁёA-Za-z_][А-Яа-яЁёA-Za-z0-9_]*)\\s*$`, 'i').exec(clean);
  if (mDrop) return { sql: `DROP TABLE IF EXISTS "${mDrop[1]}"`, extras: [] };

  let indexFields: string[] = [];
  const mIdx = new RegExp(`${WB_L}ИНДЕКСИРОВАТЬ\\s+ПО\\s+([^\\n;]+)$`, 'i').exec(clean);
  if (mIdx) {
    indexFields = mIdx[1].split(',').map((f) => f.trim()).filter(Boolean);
    clean = clean.slice(0, mIdx.index).trim();
  }

  let tempName: string | null = null;
  const mInto = new RegExp(`${WB_L}ПОМЕСТИТЬ\\s+([А-Яа-яЁёA-Za-z_][А-Яа-яЁёA-Za-z0-9_]*)`, 'i').exec(clean);
  if (mInto) {
    tempName = mInto[1];
    clean = (clean.slice(0, mInto.index) + ' ' + clean.slice(mInto.index + mInto[0].length)).trim();
  }

  let limitExpr: string | null = null;
  const mTop = new RegExp(`${WB_L}ПЕРВЫЕ\\s+(\\d+|&[А-Яа-яЁёA-Za-z_][А-Яа-яЁёA-Za-z0-9_]*)`, 'i').exec(clean);
  if (mTop) {
    limitExpr = mTop[1].startsWith('&') ? ':' + mTop[1].slice(1) : mTop[1];
    clean = (clean.slice(0, mTop.index) + ' ' + clean.slice(mTop.index + mTop[0].length)).trim();
  }

  clean = expandVirtualTables(clean);
  clean = replacePhysicalTables(clean);
  let sql = translateTokens(clean).replace(/\s+/g, ' ').trim();

  if (limitExpr && !/\bLIMIT\b/i.test(sql)) {
    sql = `${sql} LIMIT ${limitExpr}`;
  }

  const extras: string[] = [];
  if (tempName) {
    sql = `CREATE TEMP TABLE "${tempName}" AS ${sql}`;
    if (indexFields.length > 0) {
      const colsSql = indexFields.map((f) => `"${f}"`).join(', ');
      extras.push(`CREATE INDEX "idx_${tempName}_${indexFields.length}" ON "${tempName}" (${colsSql})`);
    }
  }
  return { sql, extras };
}

export function lint1CQuery(rawQuery: string): QueryLinterHint[] {
  const hints: QueryLinterHint[] = [];
  const upper = stripComments(rawQuery).toUpperCase();

  if (/ВЫБРАТЬ\s+\*/.test(upper)) {
    hints.push({
      level: 'warning',
      title: 'Избегай ВЫБРАТЬ * в продакшене 1С',
      detail: 'Явно перечисляй поля: СУБД не вычитывает лишние колонки и запрос не сломается при добавлении реквизитов.',
    });
  }
  if (/\.(ОСТАТКИ|СРЕЗПОСЛЕДНИХ|ОБОРОТЫ)\s*\(\s*\)/.test(upper) && upper.includes('ГДЕ')) {
    hints.push({
      level: 'warning',
      title: 'Условия для виртуальной таблицы передавай в её параметры',
      detail: 'Отбор по измерениям (Склад, ТипЦены) передавай в параметры ВТ — например, Остатки(&ДатаСреза, Склад = &Склад), а не в ГДЕ.',
    });
  }
  if (upper.includes('ПОМЕСТИТЬ') && upper.includes('СОЕДИНЕНИЕ') && !upper.includes('ИНДЕКСИРОВАТЬ ПО')) {
    hints.push({
      level: 'warning',
      title: 'Добавь ИНДЕКСИРОВАТЬ ПО для временной таблицы',
      detail: 'Временная таблица в СОЕДИНЕНИЕ без индекса вызывает Table Scan под нагрузкой.',
    });
  }
  if (/ПОДОБНО\s+"%/.test(upper)) {
    hints.push({
      level: 'warning',
      title: 'Шаблон ПОДОБНО "%..." отключает индекс',
      detail: 'Ведущий % заставляет СУБД сканировать таблицу целиком. В 1С для этого используют Полнотекстовый поиск.',
    });
  }
  if (upper.includes('ЛЕВОЕ СОЕДИНЕНИЕ') && !upper.includes('ЕСТЬNULL')) {
    hints.push({
      level: 'info',
      title: 'Проверь обработку NULL после ЛЕВОЕ СОЕДИНЕНИЕ',
      detail: 'Любая арифметика с NULL даёт NULL. Оборачивай поля правой таблицы в ЕСТЬNULL(Поле, 0).',
    });
  }
  if (upper.includes('ПОМЕСТИТЬ') && upper.includes('ИНДЕКСИРОВАТЬ ПО')) {
    hints.push({
      level: 'good',
      title: 'Отличная практика: ВТ с индексированием',
      detail: 'Пакетный запрос с ПОМЕСТИТЬ и ИНДЕКСИРОВАТЬ ПО — стандарт оптимизации сложных запросов 1С.',
    });
  }
  if (/\.(ОСТАТКИ|СРЕЗПОСЛЕДНИХ|ОБОРОТЫ)\s*\([^)]+\)/.test(upper)) {
    hints.push({
      level: 'good',
      title: 'Правильная работа с параметрами виртуальной таблицы',
      detail: 'Фильтрация передана в параметры ВТ — данные отсекаются на раннем этапе.',
    });
  }
  return hints;
}

function bindRelevantParams(sql: string, params: Record<string, string | number>): Record<string, string | number> {
  const used: Record<string, string | number> = {};
  const matches = sql.match(/:([А-Яа-яЁёA-Za-z_][А-Яа-яЁёA-Za-z0-9_]*)/g) || [];
  for (const m of matches) {
    const key = m.slice(1);
    if (key in params) {
      used[m] = params[key];
    }
  }
  return used;
}

export async function execute1CQueryBrowser(
  rawQuery: string,
  params?: Record<string, string | number>,
  wasmPathOverride?: string
): Promise<QueryRunResult> {
  const started = performance.now();
  const merged: Record<string, string | number> = { ...DEFAULT_QUERY_PARAMS, ...(params || {}) };
  const batches = splitBatches(stripComments(rawQuery));

  if (batches.length === 0) {
    return {
      ok: false,
      error: 'Запрос пуст. Напиши запрос, например: ВЫБРАТЬ Наименование, Категория ИЗ Справочник.Номенклатура',
      columns: [],
      rows: [],
      rowCount: 0,
      translatedSql: '',
      hints: [],
      elapsedMs: 0,
    };
  }

  let db: Database | null = null;
  const executedSqls: string[] = [];
  let columns: string[] = [];
  let rows: (string | number | null)[][] = [];

  try {
    const SQL = await getSqlJs(wasmPathOverride);
    db = new SQL.Database(seedDatabase(SQL));

    for (const batch of batches) {
      const { sql, extras } = translateSingleBatch(batch);
      executedSqls.push(sql);
      const bound = bindRelevantParams(sql, merged);
      const stmt = db.prepare(sql);
      if (Object.keys(bound).length > 0) stmt.bind(bound);
      const batchRows: (string | number | null)[][] = [];
      const batchCols = stmt.getColumnNames();
      while (stmt.step()) {
        batchRows.push(stmt.get() as (string | number | null)[]);
      }
      stmt.free();
      if (batchCols.length > 0) {
        columns = batchCols;
        rows = batchRows;
      }
      for (const extra of extras) {
        executedSqls.push(extra);
        db.run(extra);
      }
    }

    const elapsedMs = Math.round((performance.now() - started) * 100) / 100;
    return {
      ok: true,
      error: '',
      columns,
      rows,
      rowCount: rows.length,
      translatedSql: executedSqls.join(';\n\n'),
      hints: lint1CQuery(rawQuery),
      elapsedMs,
    };
  } catch (err) {
    const elapsedMs = Math.round((performance.now() - started) * 100) / 100;
    return {
      ok: false,
      error: `Ошибка выполнения запроса 1С: ${err instanceof Error ? err.message : String(err)}`,
      columns: [],
      rows: [],
      rowCount: 0,
      translatedSql: executedSqls.join(';\n\n'),
      hints: lint1CQuery(rawQuery),
      elapsedMs,
    };
  } finally {
    if (db) db.close();
  }
}

function normalizeRows(rows: (string | number | null)[][], orderSensitive: boolean) {
  const norm = rows.map((r) =>
    r.map((c) => (typeof c === 'number' ? Math.round(c * 100) / 100 : c))
  );
  if (!orderSensitive) {
    norm.sort((a, b) => a.map(String).join('|').localeCompare(b.map(String).join('|')));
  }
  return norm;
}

export async function check1CQueryDrillBrowser(
  userQuery: string,
  referenceQuery: string,
  params?: Record<string, string | number>,
  requiredKeywords?: string[],
  orderSensitive = false,
  wasmPathOverride?: string
): Promise<QueryCheckResult> {
  const userRes = await execute1CQueryBrowser(userQuery, params, wasmPathOverride);
  if (!userRes.ok) {
    return { passed: false, message: userRes.error, userResult: userRes, expectedPreview: null };
  }
  const refRes = await execute1CQueryBrowser(referenceQuery, params, wasmPathOverride);
  if (!refRes.ok) {
    return {
      passed: false,
      message: `Ошибка эталонного запроса: ${refRes.error}`,
      userResult: userRes,
      expectedPreview: null,
    };
  }

  const upperUser = stripComments(userQuery).toUpperCase();
  const missingKw = (requiredKeywords || []).filter((kw) => !upperUser.includes(kw.toUpperCase()));

  const uRows = normalizeRows(userRes.rows, orderSensitive);
  const rRows = normalizeRows(refRes.rows, orderSensitive);

  let dataMatch = uRows.length === rRows.length;
  if (dataMatch) {
    for (let i = 0; i < uRows.length; i++) {
      if (uRows[i].length !== rRows[i].length) {
        dataMatch = false;
        break;
      }
      for (let j = 0; j < uRows[i].length; j++) {
        const ca = uRows[i][j];
        const cb = rRows[i][j];
        if (typeof ca === 'number' && typeof cb === 'number') {
          if (Math.abs(ca - cb) > 0.02) {
            dataMatch = false;
            break;
          }
        } else if (ca !== cb) {
          dataMatch = false;
          break;
        }
      }
      if (!dataMatch) break;
    }
  }

  if (dataMatch && missingKw.length === 0) {
    return {
      passed: true,
      message: 'Отлично! Запрос 1С вернул точный результат и соответствует требованиям оптимизации.',
      userResult: userRes,
      expectedPreview: { columns: refRes.columns, rows: refRes.rows.slice(0, 8) },
    };
  }

  const reasons: string[] = [];
  if (!dataMatch) {
    reasons.push(
      `Результат отличается от эталона: получено ${uRows.length} строк (колонок: ${userRes.columns.length}), ожидалось ${rRows.length} строк (колонок: ${refRes.columns.length}).`
    );
  }
  if (missingKw.length > 0) {
    reasons.push(`Добавь обязательные конструкции 1С по условию: ${missingKw.join(', ')}`);
  }

  return {
    passed: false,
    message: reasons.join(' '),
    userResult: userRes,
    expectedPreview: { columns: refRes.columns, rows: refRes.rows.slice(0, 8) },
  };
}
