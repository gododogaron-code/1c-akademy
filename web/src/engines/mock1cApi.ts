/**
 * Браузерный симулятор HTTP-сервиса 1С:Предприятие 8.3 (/hs/ecom/v1/...).
 * Полностью повторяет поведение backend/mock_1c_api.py без бэкенда.
 */

const VALID_API_KEY = 'ecom-secret-2026';
const VALID_BEARER = '1c-token-middle';
const WEBHOOK_SECRET = 'courier-hmac-key';

interface StockEntry {
  name: string;
  unit: string;
  weighted: boolean;
  qty: number;
  reserved: number;
  price: number;
}

interface SlotEntry {
  slot_id: string;
  warehouse: string;
  date: string;
  window: string;
  capacity: number;
  booked: number;
}

interface OrderItem {
  sku: string;
  qty_ordered: number;
  qty_picked: number;
  price: number;
  amount: number;
}

interface OrderEntry {
  order_id: string;
  customer_id: string;
  warehouse: string;
  slot_id: string;
  status: string;
  items: OrderItem[];
  hold_amount: number;
  final_amount: number;
  delta_amount: number;
  idempotency_key?: string;
  created_at: string;
  courier_event_at?: string;
}

interface LogEntry {
  time: string;
  method: string;
  path: string;
  status: number;
  summary: string;
}

function initialState() {
  return {
    stocks: {
      'DARKSTORE-CENTER': {
        'SKU-MILK-01': { name: 'Молоко 3.2% 1л', unit: 'шт', weighted: false, qty: 45.0, reserved: 4.0, price: 99.0 },
        'SKU-APPLE-04': { name: 'Яблоки Гренни Смит', unit: 'кг', weighted: true, qty: 33.85, reserved: 0.0, price: 200.0 },
        'SKU-CHEESE-03': { name: 'Сыр Российский весовой', unit: 'кг', weighted: true, qty: 10.59, reserved: 0.0, price: 800.0 },
        'SKU-CHICK-10': { name: 'Филе куриное охлаждённое', unit: 'кг', weighted: true, qty: 11.38, reserved: 2.04, price: 500.0 },
        'SKU-SALMON-11': { name: 'Лосось стейк свежий', unit: 'кг', weighted: true, qty: 3.0, reserved: 3.0, price: 1750.0 },
      },
      'DARKSTORE-NORTH': {
        'SKU-MILK-01': { name: 'Молоко 3.2% 1л', unit: 'шт', weighted: false, qty: 30.0, reserved: 0.0, price: 99.0 },
        'SKU-APPLE-04': { name: 'Яблоки Гренни Смит', unit: 'кг', weighted: true, qty: 22.0, reserved: 1.5, price: 200.0 },
        'SKU-SALMON-11': { name: 'Лосось стейк свежий', unit: 'кг', weighted: true, qty: 4.92, reserved: 0.0, price: 1750.0 },
      },
    } as Record<string, Record<string, StockEntry>>,
    slots: [
      { slot_id: 'SLT-C-09', warehouse: 'DARKSTORE-CENTER', date: '2026-12-21', window: '09:00-11:00', capacity: 20, booked: 20 },
      { slot_id: 'SLT-C-11', warehouse: 'DARKSTORE-CENTER', date: '2026-12-21', window: '11:00-13:00', capacity: 20, booked: 14 },
      { slot_id: 'SLT-C-13', warehouse: 'DARKSTORE-CENTER', date: '2026-12-21', window: '13:00-15:00', capacity: 25, booked: 9 },
      { slot_id: 'SLT-N-11', warehouse: 'DARKSTORE-NORTH', date: '2026-12-21', window: '11:00-13:00', capacity: 15, booked: 10 },
    ] as SlotEntry[],
    orders: {
      'EC-2001': {
        order_id: 'EC-2001',
        customer_id: 'CUST-01',
        warehouse: 'DARKSTORE-CENTER',
        slot_id: 'SLT-C-11',
        status: 'NEW',
        items: [
          { sku: 'SKU-MILK-01', qty_ordered: 2.0, qty_picked: 2.0, price: 99.0, amount: 198.0 },
          { sku: 'SKU-APPLE-04', qty_ordered: 1.0, qty_picked: 1.0, price: 200.0, amount: 200.0 },
        ],
        hold_amount: 398.0,
        final_amount: 398.0,
        delta_amount: 0.0,
        created_at: '2026-12-20T18:30:00+03:00',
      },
    } as Record<string, OrderEntry>,
    idempotency: {} as Record<string, string>,
    nextOrderNum: 2002,
    logs: [] as LogEntry[],
  };
}

class BrowserMock1CService {
  private state = initialState();

  reset() {
    this.state = initialState();
    return { ok: true, message: 'Состояние мок-базы 1С сброшено к начальному.' };
  }

  getSnapshot() {
    return {
      ordersCount: Object.keys(this.state.orders).length,
      orders: Object.values(this.state.orders),
      logs: [...this.state.logs].slice(-20).reverse(),
    };
  }

  private checkAuth(headers: Record<string, string>): boolean {
    const low: Record<string, string> = {};
    for (const [k, v] of Object.entries(headers)) low[k.toLowerCase()] = String(v).trim();
    return low['x-api-key'] === VALID_API_KEY || low['authorization'] === `Bearer ${VALID_BEARER}`;
  }

  handle(
    method: string,
    rawPath: string,
    headers: Record<string, string>,
    body: unknown
  ): { status: number; body: Record<string, unknown> } {
    const [subpathRaw, qsRaw = ''] = rawPath.split('?');
    const subpath = subpathRaw.startsWith('/') ? subpathRaw : `/${subpathRaw}`;
    const res = this.dispatch(method.toUpperCase(), subpath, qsRaw, headers, body);
    const now = new Date().toTimeString().slice(0, 8);
    this.state.logs.push({
      time: now,
      method: method.toUpperCase(),
      path: `/hs/ecom/v1${subpath}${qsRaw ? `?${qsRaw}` : ''}`,
      status: res.status,
      summary: String(res.body.message || res.body.error || res.body.order_id || 'OK'),
    });
    if (this.state.logs.length > 40) this.state.logs = this.state.logs.slice(-40);
    return res;
  }

  private dispatch(
    method: string,
    subpath: string,
    qsRaw: string,
    headers: Record<string, string>,
    body: unknown
  ): { status: number; body: Record<string, unknown> } {
    const qs = new URLSearchParams(qsRaw);
    const lowH: Record<string, string> = {};
    for (const [k, v] of Object.entries(headers)) lowH[k.toLowerCase()] = String(v).trim();

    if (method === 'POST' && subpath === '/webhooks/courier') {
      if (!body || typeof body !== 'object') {
        return { status: 400, body: { error: 'INVALID_JSON', message: 'Тело вебхука должно быть JSON-объектом' } };
      }
      const b = body as Record<string, unknown>;
      const sig = lowH['x-webhook-signature'] || '';
      const orderId = String(b.order_id || '');
      const newStatus = String(b.status || '');
      if (sig !== WEBHOOK_SECRET) {
        return {
          status: 401,
          body: { error: 'INVALID_SIGNATURE', message: `Неверная подпись X-Webhook-Signature. Для теста передай '${WEBHOOK_SECRET}'.` },
        };
      }
      const order = this.state.orders[orderId];
      if (!order) return { status: 404, body: { error: 'ORDER_NOT_FOUND', message: `Заказ ${orderId} не найден в 1С` } };
      if (!['IN_DELIVERY', 'DELIVERED'].includes(newStatus)) {
        return { status: 422, body: { error: 'INVALID_STATUS', message: 'Допустимые статусы вебхука: IN_DELIVERY, DELIVERED' } };
      }
      order.status = newStatus;
      order.courier_event_at = new Date().toISOString().slice(0, 19);
      return {
        status: 200,
        body: { ok: true, order_id: orderId, status: newStatus, message: `Статус заказа ${orderId} обновлён курьерским вебхуком -> ${newStatus}` },
      };
    }

    if (!this.checkAuth(headers)) {
      return {
        status: 401,
        body: { error: 'UNAUTHORIZED', message: 'Требуется заголовок X-API-Key: ecom-secret-2026 или Authorization: Bearer 1c-token-middle' },
      };
    }

    if (method === 'GET' && subpath === '/stocks') {
      const whFilter = qs.get('warehouse');
      const skuFilter = qs.get('sku');
      const onlyAvail = (qs.get('only_available') || 'false').toLowerCase() === 'true';
      const items: Record<string, unknown>[] = [];
      for (const [whCode, skus] of Object.entries(this.state.stocks)) {
        if (whFilter && whCode !== whFilter) continue;
        for (const [sku, info] of Object.entries(skus)) {
          if (skuFilter && sku !== skuFilter) continue;
          const freeQty = Math.round((info.qty - info.reserved) * 1000) / 1000;
          if (onlyAvail && freeQty <= 0) continue;
          items.push({ warehouse: whCode, sku, ...info, free_qty: freeQty });
        }
      }
      return { status: 200, body: { count: items.length, items } };
    }

    if (method === 'GET' && subpath === '/slots') {
      const whFilter = qs.get('warehouse');
      const onlyOpen = (qs.get('only_open') || 'false').toLowerCase() === 'true';
      const slots = this.state.slots
        .filter((s) => (!whFilter || s.warehouse === whFilter) && (!onlyOpen || s.capacity - s.booked > 0))
        .map((s) => ({ ...s, available: Math.max(0, s.capacity - s.booked) }));
      return { status: 200, body: { count: slots.length, slots } };
    }

    if (method === 'POST' && subpath === '/orders') {
      if (!body || typeof body !== 'object') {
        return { status: 400, body: { error: 'INVALID_JSON', message: 'Ожидался JSON-объект заказа' } };
      }
      const idemKey = lowH['idempotency-key'] || '';
      if (!idemKey) {
        return { status: 400, body: { error: 'IDEMPOTENCY_KEY_REQUIRED', message: 'Передай заголовок Idempotency-Key для защиты от дублей' } };
      }
      if (this.state.idempotency[idemKey]) {
        const prevId = this.state.idempotency[idemKey];
        return {
          status: 200,
          body: { ...structuredClone(this.state.orders[prevId]), idempotent_replay: true, message: `Идемпотентный повтор: возвращён заказ ${prevId} без дубля` },
        };
      }

      const b = body as Record<string, unknown>;
      const wh = String(b.warehouse || '');
      const slotId = String(b.slot_id || '');
      const customerId = String(b.customer_id || '');
      const reqItems = b.items;
      const whStocks = this.state.stocks[wh];
      if (!whStocks) return { status: 422, body: { error: 'UNKNOWN_WAREHOUSE', message: `Даркстор '${wh}' не найден` } };
      if (!customerId || !Array.isArray(reqItems) || reqItems.length === 0) {
        return { status: 422, body: { error: 'VALIDATION_ERROR', message: 'Обязательны customer_id и непустой массив items' } };
      }
      const slotObj = this.state.slots.find((s) => s.slot_id === slotId && s.warehouse === wh);
      if (!slotObj) return { status: 422, body: { error: 'SLOT_NOT_FOUND', message: `Слот '${slotId}' не найден` } };
      if (slotObj.booked >= slotObj.capacity) return { status: 409, body: { error: 'SLOT_FULL', message: `Слот ${slotId} уже заполнен!` } };

      const shortages: Record<string, unknown>[] = [];
      const resolvedItems: OrderItem[] = [];
      let total = 0;
      for (const line of reqItems as Record<string, unknown>[]) {
        const sku = String(line.sku || '');
        const qty = Number(line.qty || 0);
        const info = whStocks[sku];
        if (!info || qty <= 0) return { status: 422, body: { error: 'INVALID_ITEM', message: `Некорректный товар '${sku}'` } };
        const freeQty = Math.round((info.qty - info.reserved) * 1000) / 1000;
        if (qty > freeQty) {
          shortages.push({ sku, requested: qty, free_qty: freeQty });
        } else {
          const amount = Math.round(qty * info.price * 100) / 100;
          total = Math.round((total + amount) * 100) / 100;
          resolvedItems.push({ sku, qty_ordered: qty, qty_picked: qty, price: info.price, amount });
        }
      }
      if (shortages.length > 0) {
        return {
          status: 409,
          body: { error: 'INSUFFICIENT_STOCK', message: 'Недостаточно свободного остатка на дарксторе (оверселлинг предотвращён)', shortages },
        };
      }

      for (const item of resolvedItems) {
        whStocks[item.sku].reserved = Math.round((whStocks[item.sku].reserved + item.qty_ordered) * 1000) / 1000;
      }
      slotObj.booked++;
      const orderId = `EC-${this.state.nextOrderNum++}`;
      const order: OrderEntry = {
        order_id: orderId,
        customer_id: customerId,
        warehouse: wh,
        slot_id: slotId,
        status: 'NEW',
        items: resolvedItems,
        hold_amount: total,
        final_amount: total,
        delta_amount: 0,
        idempotency_key: idemKey,
        created_at: new Date().toISOString().slice(0, 19),
      };
      this.state.orders[orderId] = order;
      this.state.idempotency[idemKey] = orderId;
      return {
        status: 201,
        body: { ...structuredClone(order), idempotent_replay: false, message: `Заказ ${orderId} создан и зарезервирован` },
      };
    }

    if (method === 'GET' && subpath.startsWith('/orders/') && subpath.split('/').length === 3) {
      const orderId = subpath.split('/')[2];
      const order = this.state.orders[orderId];
      if (!order) return { status: 404, body: { error: 'ORDER_NOT_FOUND', message: `Заказ ${orderId} не найден` } };
      return { status: 200, body: structuredClone(order) as unknown as Record<string, unknown> };
    }

    if (method === 'PATCH' && subpath.startsWith('/orders/') && subpath.endsWith('/weight')) {
      const orderId = subpath.split('/')[2];
      const order = this.state.orders[orderId];
      if (!order) return { status: 404, body: { error: 'ORDER_NOT_FOUND', message: `Заказ ${orderId} не найден` } };
      if (['CANCELLED', 'DELIVERED'].includes(order.status)) {
        return { status: 409, body: { error: 'INVALID_STATE', message: `Нельзя менять вес в статусе ${order.status}` } };
      }
      const picked = (body as Record<string, unknown>)?.picked_items;
      if (!Array.isArray(picked)) {
        return { status: 422, body: { error: 'VALIDATION_ERROR', message: 'Передай массив picked_items: [{sku, qty_picked}]' } };
      }
      const map = new Map<string, number>();
      for (const p of picked as Record<string, unknown>[]) {
        if (p.sku !== undefined && p.qty_picked !== undefined) map.set(String(p.sku), Number(p.qty_picked));
      }
      let newTotal = 0;
      for (const item of order.items) {
        if (map.has(item.sku)) {
          item.qty_picked = Math.round(map.get(item.sku)! * 1000) / 1000;
          item.amount = Math.round(item.qty_picked * item.price * 100) / 100;
        }
        newTotal = Math.round((newTotal + item.amount) * 100) / 100;
      }
      order.final_amount = newTotal;
      order.delta_amount = Math.round((newTotal - order.hold_amount) * 100) / 100;
      order.status = 'PACKED';
      const paymentAction =
        order.delta_amount > 0 ? 'CAPTURE_EXTRA' : order.delta_amount < 0 ? 'PARTIAL_REFUND' : 'EXACT_CAPTURE';
      return {
        status: 200,
        body: {
          ...structuredClone(order),
          payment_action: paymentAction,
          message: `Вес заказа ${orderId} пересчитан: дельта ${order.delta_amount >= 0 ? '+' : ''}${order.delta_amount.toFixed(2)} ₽ (${paymentAction})`,
        },
      };
    }

    if (method === 'POST' && subpath.startsWith('/orders/') && subpath.endsWith('/cancel')) {
      const orderId = subpath.split('/')[2];
      const order = this.state.orders[orderId];
      if (!order) return { status: 404, body: { error: 'ORDER_NOT_FOUND', message: `Заказ ${orderId} не найден` } };
      if (order.status === 'DELIVERED') {
        return { status: 409, body: { error: 'ALREADY_DELIVERED', message: 'Нельзя отменить уже доставленный заказ — оформляй возврат' } };
      }
      if (order.status === 'CANCELLED') {
        return { status: 200, body: { ...structuredClone(order), message: 'Заказ уже был отменён ранее (идемпотентно)' } };
      }
      const whStocks = this.state.stocks[order.warehouse] || {};
      for (const item of order.items) {
        if (whStocks[item.sku]) {
          whStocks[item.sku].reserved = Math.max(0, Math.round((whStocks[item.sku].reserved - item.qty_ordered) * 1000) / 1000);
        }
      }
      order.status = 'CANCELLED';
      return {
        status: 200,
        body: { ...structuredClone(order), message: `Заказ ${orderId} отменён, резерв на дарксторе освобождён` },
      };
    }

    return { status: 404, body: { error: 'ENDPOINT_NOT_FOUND', message: `Маршрут ${method} /hs/ecom/v1${subpath} не найден` } };
  }
}

export const BROWSER_MOCK_1C = new BrowserMock1CService();
