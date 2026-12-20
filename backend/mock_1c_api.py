"""Симулятор HTTP-сервиса 1С:Предприятие 8.3 для e-commerce и доставки продуктов.

Моделирует реальный REST API 1С (/hs/ecom/v1/...):
- Авторизация X-API-Key или Authorization: Bearer
- GET  /stocks                  — свободные остатки дарксторов (остаток - резерв) и цены
- GET  /slots                   — слоты доставки и оставшаяся вместимость
- POST /orders                  — создание заказа с Idempotency-Key и резервированием остатков
- GET  /orders/{order_id}       — карточка заказа
- PATCH /orders/{order_id}/weight — корректировка фактического веса (весовой товар -> перерасчёт чека)
- POST /orders/{order_id}/cancel  — отмена заказа с освобождением резерва
- POST /webhooks/courier        — входящий вебхук от курьерской службы (с проверкой X-Webhook-Signature)
"""

from __future__ import annotations

import copy
import datetime as dt
import hmac
import hashlib
import threading
from typing import Any
from urllib.parse import parse_qs

VALID_API_KEY = "ecom-secret-2026"
VALID_BEARER = "1c-token-middle"
WEBHOOK_SECRET = "courier-hmac-key"


def _initial_state() -> dict[str, Any]:
    return {
        "stocks": {
            "DARKSTORE-CENTER": {
                "SKU-MILK-01": {"name": "Молоко 3.2% 1л", "unit": "шт", "weighted": False, "qty": 45.0, "reserved": 4.0, "price": 99.0},
                "SKU-APPLE-04": {"name": "Яблоки Гренни Смит", "unit": "кг", "weighted": True, "qty": 33.85, "reserved": 0.0, "price": 200.0},
                "SKU-CHEESE-03": {"name": "Сыр Российский весовой", "unit": "кг", "weighted": True, "qty": 10.59, "reserved": 0.0, "price": 800.0},
                "SKU-CHICK-10": {"name": "Филе куриное охлаждённое", "unit": "кг", "weighted": True, "qty": 11.38, "reserved": 2.04, "price": 500.0},
                "SKU-SALMON-11": {"name": "Лосось стейк свежий", "unit": "кг", "weighted": True, "qty": 3.0, "reserved": 3.0, "price": 1750.0},
            },
            "DARKSTORE-NORTH": {
                "SKU-MILK-01": {"name": "Молоко 3.2% 1л", "unit": "шт", "weighted": False, "qty": 30.0, "reserved": 0.0, "price": 99.0},
                "SKU-APPLE-04": {"name": "Яблоки Гренни Смит", "unit": "кг", "weighted": True, "qty": 22.0, "reserved": 1.5, "price": 200.0},
                "SKU-SALMON-11": {"name": "Лосось стейк свежий", "unit": "кг", "weighted": True, "qty": 4.92, "reserved": 0.0, "price": 1750.0},
            },
        },
        "slots": [
            {"slot_id": "SLT-C-09", "warehouse": "DARKSTORE-CENTER", "date": "2026-12-21", "window": "09:00-11:00", "capacity": 20, "booked": 20},
            {"slot_id": "SLT-C-11", "warehouse": "DARKSTORE-CENTER", "date": "2026-12-21", "window": "11:00-13:00", "capacity": 20, "booked": 14},
            {"slot_id": "SLT-C-13", "warehouse": "DARKSTORE-CENTER", "date": "2026-12-21", "window": "13:00-15:00", "capacity": 25, "booked": 9},
            {"slot_id": "SLT-N-11", "warehouse": "DARKSTORE-NORTH", "date": "2026-12-21", "window": "11:00-13:00", "capacity": 15, "booked": 10},
        ],
        "orders": {
            "EC-2001": {
                "order_id": "EC-2001",
                "customer_id": "CUST-01",
                "warehouse": "DARKSTORE-CENTER",
                "slot_id": "SLT-C-11",
                "status": "NEW",
                "items": [
                    {"sku": "SKU-MILK-01", "qty_ordered": 2.0, "qty_picked": 2.0, "price": 99.0, "amount": 198.0},
                    {"sku": "SKU-APPLE-04", "qty_ordered": 1.0, "qty_picked": 1.0, "price": 200.0, "amount": 200.0},
                ],
                "hold_amount": 398.0,
                "final_amount": 398.0,
                "delta_amount": 0.0,
                "created_at": "2026-12-20T18:30:00+03:00",
            }
        },
        "idempotency": {},
        "next_order_num": 2002,
        "logs": [],
    }


class Mock1CService:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.state = _initial_state()

    def reset(self) -> dict[str, Any]:
        with self._lock:
            self.state = _initial_state()
            return {"ok": True, "message": "Состояние мок-базы 1С сброшено к начальному."}

    def get_snapshot(self) -> dict[str, Any]:
        with self._lock:
            return {
                "ordersCount": len(self.state["orders"]),
                "orders": list(self.state["orders"].values()),
                "logs": self.state["logs"][-20:][::-1],
                "authHints": {
                    "apiKeyHeader": f"X-API-Key: {VALID_API_KEY}",
                    "bearerHeader": f"Authorization: Bearer {VALID_BEARER}",
                    "webhookSecret": WEBHOOK_SECRET,
                },
            }

    def _check_auth(self, headers: dict[str, str]) -> bool:
        low = {k.lower(): v.strip() for k, v in headers.items()}
        if low.get("x-api-key") == VALID_API_KEY:
            return True
        if low.get("authorization") == f"Bearer {VALID_BEARER}":
            return True
        return False

    def handle(
        self,
        method: str,
        subpath: str,
        query_string: str,
        headers: dict[str, str],
        body: Any,
    ) -> tuple[int, dict[str, Any]]:
        with self._lock:
            status, payload = self._dispatch(method.upper(), subpath, query_string, headers, body)
            self.state["logs"].append(
                {
                    "time": dt.datetime.now().strftime("%H:%M:%S"),
                    "method": method.upper(),
                    "path": f"/hs/ecom/v1{subpath}" + (f"?{query_string}" if query_string else ""),
                    "status": status,
                    "summary": payload.get("message") or payload.get("error") or payload.get("order_id") or "OK",
                }
            )
            if len(self.state["logs"]) > 40:
                self.state["logs"] = self.state["logs"][-40:]
            return status, payload

    def _dispatch(
        self,
        method: str,
        subpath: str,
        query_string: str,
        headers: dict[str, str],
        body: Any,
    ) -> tuple[int, dict[str, Any]]:
        qs = parse_qs(query_string)
        low_headers = {k.lower(): v.strip() for k, v in headers.items()}

        # Webhook uses HMAC or X-Webhook-Signature instead of API key
        if method == "POST" and subpath == "/webhooks/courier":
            if not isinstance(body, dict):
                return 400, {"error": "INVALID_JSON", "message": "Тело вебхука должно быть JSON-объектом"}
            sig = low_headers.get("x-webhook-signature", "")
            order_id = str(body.get("order_id", ""))
            new_status = str(body.get("status", ""))
            expected_demo = f"sha256={hmac.new(WEBHOOK_SECRET.encode(), order_id.encode(), hashlib.sha256).hexdigest()[:16]}"
            if sig not in {WEBHOOK_SECRET, expected_demo}:
                return 401, {
                    "error": "INVALID_SIGNATURE",
                    "message": f"Неверная подпись X-Webhook-Signature. Для теста передай '{WEBHOOK_SECRET}' или '{expected_demo}'.",
                }
            order = self.state["orders"].get(order_id)
            if not order:
                return 404, {"error": "ORDER_NOT_FOUND", "message": f"Заказ {order_id} не найден в 1С"}
            if new_status not in {"IN_DELIVERY", "DELIVERED"}:
                return 422, {"error": "INVALID_STATUS", "message": "Допустимые статусы вебхука: IN_DELIVERY, DELIVERED"}
            order["status"] = new_status
            order["courier_event_at"] = dt.datetime.now().isoformat(timespec="seconds")
            return 200, {
                "ok": True,
                "order_id": order_id,
                "status": new_status,
                "message": f"Статус заказа {order_id} обновлён курьерским вебхуком -> {new_status}",
            }

        # All standard REST endpoints require API Key or Bearer token
        if not self._check_auth(headers):
            return 401, {
                "error": "UNAUTHORIZED",
                "message": "Требуется заголовок X-API-Key: ecom-secret-2026 или Authorization: Bearer 1c-token-middle",
            }

        # GET /stocks
        if method == "GET" and subpath == "/stocks":
            wh_filter = qs.get("warehouse", [None])[0]
            sku_filter = qs.get("sku", [None])[0]
            only_avail = qs.get("only_available", ["false"])[0].lower() == "true"
            items = []
            for wh_code, skus in self.state["stocks"].items():
                if wh_filter and wh_code != wh_filter:
                    continue
                for sku, info in skus.items():
                    if sku_filter and sku != sku_filter:
                        continue
                    free_qty = round(info["qty"] - info["reserved"], 3)
                    if only_avail and free_qty <= 0:
                        continue
                    items.append(
                        {
                            "warehouse": wh_code,
                            "sku": sku,
                            "name": info["name"],
                            "unit": info["unit"],
                            "weighted": info["weighted"],
                            "qty": info["qty"],
                            "reserved": info["reserved"],
                            "free_qty": free_qty,
                            "price": info["price"],
                        }
                    )
            return 200, {"count": len(items), "items": items}

        # GET /slots
        if method == "GET" and subpath == "/slots":
            wh_filter = qs.get("warehouse", [None])[0]
            only_open = qs.get("only_open", ["false"])[0].lower() == "true"
            out = []
            for slot in self.state["slots"]:
                if wh_filter and slot["warehouse"] != wh_filter:
                    continue
                available = max(0, slot["capacity"] - slot["booked"])
                if only_open and available <= 0:
                    continue
                out.append({**slot, "available": available})
            return 200, {"count": len(out), "slots": out}

        # POST /orders
        if method == "POST" and subpath == "/orders":
            if not isinstance(body, dict):
                return 400, {"error": "INVALID_JSON", "message": "Ожидался JSON-объект заказа"}
            idem_key = low_headers.get("idempotency-key", "")
            if not idem_key:
                return 400, {
                    "error": "IDEMPOTENCY_KEY_REQUIRED",
                    "message": "Для защиты от дублей заказов передай заголовок Idempotency-Key (например, web-ord-9001)",
                }
            if idem_key in self.state["idempotency"]:
                prev_id = self.state["idempotency"][idem_key]
                return 200, {
                    **copy.deepcopy(self.state["orders"][prev_id]),
                    "idempotent_replay": True,
                    "message": f"Идемпотентный повтор: возвращён существующий заказ {prev_id} без создания дубля",
                }

            wh = str(body.get("warehouse", ""))
            slot_id = str(body.get("slot_id", ""))
            customer_id = str(body.get("customer_id", ""))
            req_items = body.get("items")

            if wh not in self.state["stocks"]:
                return 422, {"error": "UNKNOWN_WAREHOUSE", "message": f"Даркстор '{wh}' не найден"}
            if not customer_id or not isinstance(req_items, list) or len(req_items) == 0:
                return 422, {"error": "VALIDATION_ERROR", "message": "Обязательны customer_id и непустой массив items"}

            slot_obj = next((s for s in self.state["slots"] if s["slot_id"] == slot_id and s["warehouse"] == wh), None)
            if not slot_obj:
                return 422, {"error": "SLOT_NOT_FOUND", "message": f"Слот '{slot_id}' не найден на складе {wh}"}
            if slot_obj["booked"] >= slot_obj["capacity"]:
                return 409, {"error": "SLOT_FULL", "message": f"Слот {slot_id} ({slot_obj['window']}) уже заполнен!"}

            # Проверка свободных остатков (защита от оверселлинга!)
            shortages = []
            resolved_items = []
            total = 0.0
            wh_stocks = self.state["stocks"][wh]
            for line in req_items:
                sku = str(line.get("sku", ""))
                qty = float(line.get("qty", 0))
                if sku not in wh_stocks or qty <= 0:
                    return 422, {"error": "INVALID_ITEM", "message": f"Некорректный товар '{sku}' или qty <= 0"}
                info = wh_stocks[sku]
                free_qty = round(info["qty"] - info["reserved"], 3)
                if qty > free_qty:
                    shortages.append({"sku": sku, "requested": qty, "free_qty": free_qty})
                else:
                    amt = round(qty * info["price"], 2)
                    total = round(total + amt, 2)
                    resolved_items.append(
                        {
                            "sku": sku,
                            "qty_ordered": qty,
                            "qty_picked": qty,
                            "price": info["price"],
                            "amount": amt,
                        }
                    )

            if shortages:
                return 409, {
                    "error": "INSUFFICIENT_STOCK",
                    "message": "Недостаточно свободного остатка на дарксторе (оверселлинг предотвращён)",
                    "shortages": shortages,
                }

            # Резервируем товары и слот атомарно (аналог транзакции + управляемой блокировки в 1С)
            for item in resolved_items:
                wh_stocks[item["sku"]]["reserved"] = round(
                    wh_stocks[item["sku"]]["reserved"] + item["qty_ordered"], 3
                )
            slot_obj["booked"] += 1

            order_id = f"EC-{self.state['next_order_num']}"
            self.state["next_order_num"] += 1
            order = {
                "order_id": order_id,
                "customer_id": customer_id,
                "warehouse": wh,
                "slot_id": slot_id,
                "status": "NEW",
                "items": resolved_items,
                "hold_amount": total,
                "final_amount": total,
                "delta_amount": 0.0,
                "idempotency_key": idem_key,
                "created_at": dt.datetime.now().isoformat(timespec="seconds"),
            }
            self.state["orders"][order_id] = order
            self.state["idempotency"][idem_key] = order_id
            return 201, {**copy.deepcopy(order), "idempotent_replay": False, "message": f"Заказ {order_id} создан и зарезервирован"}

        # GET /orders/{id}
        if method == "GET" and subpath.startswith("/orders/") and subpath.count("/") == 2:
            order_id = subpath.split("/")[2]
            order = self.state["orders"].get(order_id)
            if not order:
                return 404, {"error": "ORDER_NOT_FOUND", "message": f"Заказ {order_id} не найден"}
            return 200, copy.deepcopy(order)

        # PATCH /orders/{id}/weight
        if method == "PATCH" and subpath.startswith("/orders/") and subpath.endswith("/weight"):
            order_id = subpath.split("/")[2]
            order = self.state["orders"].get(order_id)
            if not order:
                return 404, {"error": "ORDER_NOT_FOUND", "message": f"Заказ {order_id} не найден"}
            if order["status"] in {"CANCELLED", "DELIVERED"}:
                return 409, {"error": "INVALID_STATE", "message": f"Нельзя менять вес в статусе {order['status']}"}
            if not isinstance(body, dict) or not isinstance(body.get("picked_items"), list):
                return 422, {"error": "VALIDATION_ERROR", "message": "Передай массив picked_items: [{sku, qty_picked}]"}

            picked_map = {str(x["sku"]): float(x["qty_picked"]) for x in body["picked_items"] if "sku" in x and "qty_picked" in x}
            new_total = 0.0
            for item in order["items"]:
                if item["sku"] in picked_map:
                    item["qty_picked"] = round(picked_map[item["sku"]], 3)
                    item["amount"] = round(item["qty_picked"] * item["price"], 2)
                new_total = round(new_total + item["amount"], 2)

            order["final_amount"] = new_total
            order["delta_amount"] = round(new_total - order["hold_amount"], 2)
            order["status"] = "PACKED"
            payment_action = (
                "CAPTURE_EXTRA"
                if order["delta_amount"] > 0
                else ("PARTIAL_REFUND" if order["delta_amount"] < 0 else "EXACT_CAPTURE")
            )
            return 200, {
                **copy.deepcopy(order),
                "payment_action": payment_action,
                "message": f"Вес заказа {order_id} пересчитан: дельта {order['delta_amount']:+.2f} ₽ ({payment_action})",
            }

        # POST /orders/{id}/cancel
        if method == "POST" and subpath.startswith("/orders/") and subpath.endswith("/cancel"):
            order_id = subpath.split("/")[2]
            order = self.state["orders"].get(order_id)
            if not order:
                return 404, {"error": "ORDER_NOT_FOUND", "message": f"Заказ {order_id} не найден"}
            if order["status"] == "DELIVERED":
                return 409, {"error": "ALREADY_DELIVERED", "message": "Нельзя отменить уже доставленный заказ — оформляй возврат"}
            if order["status"] == "CANCELLED":
                return 200, {**copy.deepcopy(order), "message": "Заказ уже был отменён ранее (идемпотентно)"}

            wh_stocks = self.state["stocks"].get(order["warehouse"], {})
            for item in order["items"]:
                if item["sku"] in wh_stocks:
                    wh_stocks[item["sku"]]["reserved"] = max(
                        0.0, round(wh_stocks[item["sku"]]["reserved"] - item["qty_ordered"], 3)
                    )
            order["status"] = "CANCELLED"
            return 200, {**copy.deepcopy(order), "message": f"Заказ {order_id} отменён, резерв на дарксторе освобождён"}

        return 404, {"error": "ENDPOINT_NOT_FOUND", "message": f"Маршрут {method} /hs/ecom/v1{subpath} не найден в HTTP-сервисе"}


MOCK_1C_SERVICE = Mock1CService()
