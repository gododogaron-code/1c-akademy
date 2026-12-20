"""Автотесты движков 1C:E-Com Academy (Запросы 1С, BSL, Mock HTTP-сервис)."""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import tempfile
from backend.auth import PinAuthManager
from backend.bsl_engine import check_bsl_drill, run_bsl_code
from backend.mock_1c_api import MOCK_1C_SERVICE
from backend.query_engine import check_1c_query_drill, execute_1c_query


def test_query_engine() -> None:
    q_batch = '''
    ВЫБРАТЬ
        Остатки.Номенклатура КАК Номенклатура,
        Остатки.СвободныйОстаток КАК СвободныйОстаток
    ПОМЕСТИТЬ ВТ_Остатки
    ИЗ
        РегистрНакопления.ТоварыНаСкладах.Остатки(&ДатаСреза, Склад = "С01") КАК Остатки
    ИНДЕКСИРОВАТЬ ПО
        Номенклатура
    ;
    ВЫБРАТЬ
        Ном.Наименование КАК Товар,
        ВТ.СвободныйОстаток КАК Доступно,
        ЕСТЬNULL(Цены.Цена, 0) КАК Цена
    ИЗ
        ВТ_Остатки КАК ВТ
        ВНУТРЕННЕЕ СОЕДИНЕНИЕ Справочник.Номенклатура КАК Ном
            ПО ВТ.Номенклатура = Ном.Ссылка
        ЛЕВОЕ СОЕДИНЕНИЕ РегистрСведений.ЦеныНоменклатуры.СрезПоследних(&ДатаСреза, ТипЦены = "Розничная") КАК Цены
            ПО ВТ.Номенклатура = Цены.Номенклатура
    ГДЕ
        ВТ.СвободныйОстаток > 0
    УПОРЯДОЧИТЬ ПО
        Доступно УБЫВ
    '''
    res = execute_1c_query(q_batch)
    assert res["ok"], f"Batch query failed: {res}"
    assert res["rowCount"] >= 5, f"Expected >=5 rows, got {res['rowCount']}"
    assert any(h["level"] == "good" for h in res["hints"]), res["hints"]
    # Проверяем, что товар Т11 (Лосось, 3 шт и все 3 в резерве) отсечён фильтром СвободныйОстаток > 0
    names = [r[0] for r in res["rows"]]
    assert "Лосось стейк свежий" not in names, names
    # Проверяем, что цена молока на 2026-12-20 равна 99 (а не будущая 109 от 2026-12-25!)
    milk_row = next(r for r in res["rows"] if "Молоко" in r[0])
    assert milk_row[2] == 99.0, milk_row

    # Проверка антипаттерн-линтера
    q_bad = 'ВЫБРАТЬ * ИЗ РегистрНакопления.ТоварыНаСкладах.Остатки() КАК О ГДЕ О.Склад = "С01"'
    res_bad = execute_1c_query(q_bad)
    assert res_bad["ok"], res_bad
    assert sum(1 for h in res_bad["hints"] if h["level"] == "warning") >= 2, res_bad["hints"]

    # Проверка авточекера
    chk = check_1c_query_drill(q_batch, q_batch, required_keywords=["ПОМЕСТИТЬ", "ИНДЕКСИРОВАТЬ ПО"])
    assert chk["passed"], chk
    print(f"[PASS] Query Engine: {res['rowCount']} rows, {len(res['hints'])} hints, elapsed {res['elapsedMs']}ms")


def test_bsl_engine() -> None:
    code = '''
    Функция РаспределитьСкидку(Суммы, Скидка)
        Итого = 0;
        Для Каждого С Из Суммы Цикл
            Итого = Итого + С;
        КонецЦикла;
        Результат = Новый Массив;
        Остаток = Скидка;
        Для i = 0 По Суммы.Количество() - 1 Цикл
            Если i = Суммы.Количество() - 1 Тогда
                Доля = Окр(Остаток, 2);
            Иначе
                Доля = Окр(Скидка * Суммы[i] / Итого, 2);
                Остаток = Остаток - Доля;
            КонецЕсли;
            Результат.Добавить(Доля);
        КонецЦикла;
        Возврат Результат;
    КонецФункции

    ТЗ = Новый ТаблицаЗначений;
    ТЗ.Колонки.Добавить("Артикул");
    ТЗ.Колонки.Добавить("Остаток");
    ТЗ.Индексы.Добавить("Артикул");
    Стр = ТЗ.Добавить();
    Стр.Артикул = "SKU-MILK-01";
    Стр.Остаток = 41;

    Индекс = Новый Соответствие;
    Индекс.Вставить("SKU-MILK-01", 99);

    М = Новый Массив;
    М.Добавить(100);
    М.Добавить(200);
    М.Добавить(200);
    Р = РаспределитьСкидку(М, 50);
    Сообщить(СтрСоединить(Р, ","));
    Сообщить(Индекс.Получить("SKU-MILK-01"));
    '''
    res = run_bsl_code(code)
    assert res["ok"], res
    assert res["stdout"] == "10,20,20\n99", res
    assert res["stats"]["mapsCreated"] == 1 and res["stats"]["tableIndexesAdded"] == 1, res["stats"]

    chk = check_bsl_drill(code, "", expected_stdout="10,20,20\n99", require_map_or_index=True)
    assert chk["passed"], chk
    print(f"[PASS] BSL Engine: steps={res['steps']}, stats={res['stats']}")


def test_mock_1c_api() -> None:
    MOCK_1C_SERVICE.reset()
    # 1. Без авторизации -> 401
    st, _ = MOCK_1C_SERVICE.handle("GET", "/stocks", "", {}, None)
    assert st == 401, st
    # 2. С ключом -> 200
    headers = {"X-API-Key": "ecom-secret-2026", "Idempotency-Key": "order-idem-1"}
    st, stocks = MOCK_1C_SERVICE.handle("GET", "/stocks", "warehouse=DARKSTORE-CENTER&only_available=true", headers, None)
    assert st == 200 and stocks["count"] == 4, (st, stocks)  # лосось исключён (free_qty=0)
    # 3. Создание заказа + идемпотентный повтор
    body = {
        "customer_id": "CUST-77",
        "warehouse": "DARKSTORE-CENTER",
        "slot_id": "SLT-C-11",
        "items": [{"sku": "SKU-APPLE-04", "qty": 1.0}],
    }
    st1, ord1 = MOCK_1C_SERVICE.handle("POST", "/orders", "", headers, body)
    assert st1 == 201 and ord1["idempotent_replay"] is False, (st1, ord1)
    st2, ord2 = MOCK_1C_SERVICE.handle("POST", "/orders", "", headers, body)
    assert st2 == 200 and ord2["idempotent_replay"] is True and ord2["order_id"] == ord1["order_id"], (st2, ord2)
    # 4. Корректировка веса весового товара
    st3, patched = MOCK_1C_SERVICE.handle(
        "PATCH",
        f"/orders/{ord1['order_id']}/weight",
        "",
        headers,
        {"picked_items": [{"sku": "SKU-APPLE-04", "qty_picked": 1.15}]},
    )
    assert st3 == 200 and patched["delta_amount"] == 30.0 and patched["payment_action"] == "CAPTURE_EXTRA", (st3, patched)
    # 5. Вебхук курьера
    st4, wh = MOCK_1C_SERVICE.handle(
        "POST",
        "/webhooks/courier",
        "",
        {"X-Webhook-Signature": "courier-hmac-key"},
        {"order_id": ord1["order_id"], "status": "DELIVERED"},
    )
    assert st4 == 200 and wh["status"] == "DELIVERED", (st4, wh)
    MOCK_1C_SERVICE.reset()
    print("[PASS] Mock 1C HTTP-Service API: auth, stocks, idempotency, weight patch, courier webhook OK")


def test_pin_auth() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        mgr = PinAuthManager(Path(tmp), require_pin=True)
        assert mgr.require_pin is True and mgr.has_pin is False
        assert mgr.is_authenticated("") is False

        ok, _ = mgr.setup_pin("12")
        assert not ok, "Too short PIN must fail"

        ok, _ = mgr.setup_pin("2026")
        assert ok and mgr.has_pin is True

        ok_bad, st_bad, _ = mgr.verify_pin("9999", "1.2.3.4")
        assert not ok_bad and st_bad == 401

        ok_good, st_good, _ = mgr.verify_pin("2026", "1.2.3.4")
        assert ok_good and st_good == 200

        token = mgr.issue_session_token()
        cookie_hdr = f"academy_session={token}"
        assert mgr.is_authenticated(cookie_hdr) is True
        assert mgr.is_authenticated("academy_session=tampered.token.value") is False

        # Смена PIN сбрасывает старые сессии
        ok_chg, st_chg, _ = mgr.change_pin("2026", "5566", "1.2.3.4")
        assert ok_chg and st_chg == 200
        assert mgr.is_authenticated(cookie_hdr) is False
        ok_new, _, _ = mgr.verify_pin("5566", "1.2.3.4")
        assert ok_new
        print("[PASS] PIN Auth Manager: setup, PBKDF2 verify, HMAC cookie, change-pin rotation OK")


if __name__ == "__main__":
    test_query_engine()
    test_bsl_engine()
    test_mock_1c_api()
    test_pin_auth()
    print("ALL BACKEND ENGINE TESTS PASSED!")
