import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Code2,
  Layers,
  MessageSquare,
  Play,
  RefreshCw,
  Send,
  Sparkles,
} from 'lucide-react';
import {
  API_MISSIONS,
  GROOMING_SCENARIOS,
  SKD_CHALLENGES,
  SKD_DEMO_DATA,
  SkdSalesRow,
} from '../data/simulators';
import { UserProgress } from '../types';
import { CodeBlock1C } from './CodeBlock1C';
import { RichText } from './RichText';

interface SimulatorsViewProps {
  initialMode: 'rest' | 'skd' | 'grooming';
  progress: UserProgress;
  onCompleteApiMission: (id: string) => void;
  onCompleteSkdChallenge: (id: string) => void;
  onCompleteGrooming: (id: string) => void;
}

interface MockStateSnapshot {
  ordersCount: number;
  orders: {
    order_id: string;
    warehouse: string;
    status: string;
    hold_amount: number;
    final_amount: number;
    delta_amount: number;
  }[];
  logs: { time: string; method: string; path: string; status: number; summary: string }[];
}

interface SkdAggRow {
  key: string;
  level: number;
  label: string;
  qty: number;
  revenue: number;
  cost: number;
  margin: number;
  marginPct: number;
  sharePct: number;
  avgDelivery: number;
  lateCount: number;
}

export function SimulatorsView({
  initialMode,
  progress,
  onCompleteApiMission,
  onCompleteSkdChallenge,
  onCompleteGrooming,
}: SimulatorsViewProps) {
  const [mode, setMode] = useState<'rest' | 'skd' | 'grooming'>(initialMode);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  // --- REST API state ---
  const [activeMissionId, setActiveMissionId] = useState(API_MISSIONS[0].id);
  const activeMission = API_MISSIONS.find((m) => m.id === activeMissionId) ?? API_MISSIONS[0];
  const [httpMethod, setHttpMethod] = useState<'GET' | 'POST' | 'PATCH'>(activeMission.method);
  const [httpPath, setHttpPath] = useState(activeMission.path);
  const [httpHeadersText, setHttpHeadersText] = useState(
    JSON.stringify(activeMission.headers, null, 2)
  );
  const [httpBody, setHttpBody] = useState(activeMission.body);
  const [httpResp, setHttpResp] = useState<{ status: number; body: unknown; elapsedMs: number } | null>(null);
  const [missionBanner, setMissionBanner] = useState<string>('');
  const [showBslHandler, setShowBslHandler] = useState(false);
  const [mockSnapshot, setMockSnapshot] = useState<MockStateSnapshot | null>(null);
  const [sending, setSending] = useState(false);

  const loadMockSnapshot = () => {
    fetch('/api/mock-1c/state')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setMockSnapshot(d);
      })
      .catch(() => {});
  };

  useEffect(() => {
    if (mode === 'rest') loadMockSnapshot();
  }, [mode]);

  const selectMission = (missionId: string) => {
    const m = API_MISSIONS.find((x) => x.id === missionId) ?? API_MISSIONS[0];
    setActiveMissionId(m.id);
    setHttpMethod(m.method);
    setHttpPath(m.path);
    setHttpHeadersText(JSON.stringify(m.headers, null, 2));
    setHttpBody(m.body);
    setHttpResp(null);
    setMissionBanner('');
  };

  const handleSendHttp = async () => {
    setSending(true);
    setMissionBanner('');
    const t0 = performance.now();
    try {
      let headers: Record<string, string> = {};
      if (httpHeadersText.trim()) {
        headers = JSON.parse(httpHeadersText);
      }
      if (httpMethod !== 'GET') {
        headers['Content-Type'] = 'application/json';
      }
      const resp = await fetch(`/api/mock-1c/hs/ecom/v1${httpPath}`, {
        method: httpMethod,
        headers,
        body: httpMethod === 'GET' ? undefined : httpBody || '{}',
      });
      const data = await resp.json();
      const elapsedMs = Math.round(performance.now() - t0);
      setHttpResp({ status: resp.status, body: data, elapsedMs });
      loadMockSnapshot();

      const statusMatches = resp.status === activeMission.expectedStatus;
      const fieldMatches =
        !activeMission.expectedField ||
        (data && typeof data === 'object' && activeMission.expectedField in data);
      if (statusMatches && fieldMatches) {
        onCompleteApiMission(activeMission.id);
        setMissionBanner(
          `✅ Миссия выполнена! Получен статус ${resp.status} и ожидаемая структура ответа.`
        );
      } else {
        setMissionBanner(
          `Получен статус ${resp.status}. Для текущей миссии ожидается статус ${activeMission.expectedStatus}.`
        );
      }
    } catch (err) {
      setHttpResp({ status: 0, body: { error: String(err) }, elapsedMs: 0 });
    } finally {
      setSending(false);
    }
  };

  const handleResetMock = async () => {
    await fetch('/api/mock-1c/reset', { method: 'POST' });
    loadMockSnapshot();
    setHttpResp(null);
    setMissionBanner('Мок-база 1С сброшена к начальному состоянию.');
  };

  // --- SKD Builder state ---
  const [skdGroupBy, setSkdGroupBy] = useState<string[]>(['darkstore', 'category']);
  const [skdComputedMargin, setSkdComputedMargin] = useState<boolean>(true);
  const [skdResources, setSkdResources] = useState<string[]>([
    'revenue',
    'margin',
    'marginPct',
  ]);
  const [skdDarkstoreFilter, setSkdDarkstoreFilter] = useState<string>('ALL');
  const [skdCondFormat, setSkdCondFormat] = useState<boolean>(false);
  const [skdCheckMsg, setSkdCheckMsg] = useState<string>('');
  const [activeSkdId, setActiveSkdId] = useState<string>(SKD_CHALLENGES[0].id);

  const activeSkdChallenge =
    SKD_CHALLENGES.find((c) => c.id === activeSkdId) ?? SKD_CHALLENGES[0];

  const toggleGroup = (g: string) => {
    setSkdGroupBy((prev) => (prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g]));
  };

  const toggleResource = (r: string) => {
    setSkdResources((prev) => (prev.includes(r) ? prev.filter((x) => x !== r) : [...prev, r]));
  };

  const skdRows = useMemo(() => {
    const filtered =
      skdDarkstoreFilter === 'ALL'
        ? SKD_DEMO_DATA
        : SKD_DEMO_DATA.filter((r) => r.darkstore === skdDarkstoreFilter);

    const grandRevenue = filtered.reduce((acc, r) => acc + r.revenue, 0);

    const agg = (items: SkdSalesRow[], key: string, level: number, label: string): SkdAggRow => {
      const qty = Math.round(items.reduce((a, x) => a + x.qty, 0) * 100) / 100;
      const revenue = Math.round(items.reduce((a, x) => a + x.revenue, 0) * 100) / 100;
      const cost = Math.round(items.reduce((a, x) => a + x.cost, 0) * 100) / 100;
      const margin = Math.round((revenue - cost) * 100) / 100;
      const marginPct = revenue > 0 ? Math.round((margin / revenue) * 1000) / 10 : 0;
      const sharePct = grandRevenue > 0 ? Math.round((revenue / grandRevenue) * 1000) / 10 : 0;
      const avgDelivery =
        items.length > 0
          ? Math.round((items.reduce((a, x) => a + x.deliveryMin, 0) / items.length) * 10) / 10
          : 0;
      const lateCount = items.reduce((a, x) => a + x.lateFlag, 0);
      return { key, level, label, qty, revenue, cost, margin, marginPct, sharePct, avgDelivery, lateCount };
    };

    const result: SkdAggRow[] = [];
    const orderedGroups = ['darkstore', 'category', 'product'].filter((g) =>
      skdGroupBy.includes(g)
    );

    const buildLevel = (items: SkdSalesRow[], lvl: number, prefix: string) => {
      if (lvl >= orderedGroups.length) return;
      const field = orderedGroups[lvl] as keyof SkdSalesRow;
      const map = new Map<string, SkdSalesRow[]>();
      items.forEach((row) => {
        const k = String(row[field]);
        if (!map.has(k)) map.set(k, []);
        map.get(k)!.push(row);
      });
      for (const [val, groupItems] of map.entries()) {
        const key = `${prefix}/${val}`;
        result.push(agg(groupItems, key, lvl, val));
        buildLevel(groupItems, lvl + 1, key);
      }
    };

    if (orderedGroups.length === 0) {
      result.push(agg(filtered, 'total', 0, 'Общий итог'));
    } else {
      buildLevel(filtered, 0, '');
      result.push(agg(filtered, '__grand_total__', -1, 'ИТОГО ПО ОТЧЁТУ'));
    }
    return result;
  }, [skdGroupBy, skdDarkstoreFilter]);

  const checkSkdChallenge = () => {
    const c = activeSkdChallenge;
    const groupsOk = c.requiredGroupBy.every((g) => skdGroupBy.includes(g));
    const resOk = c.requiredResources.every((r) => skdResources.includes(r));
    const compOk = !c.requireComputedField || skdComputedMargin;
    const cfOk = !c.requireConditionalFormatting || skdCondFormat;
    if (groupsOk && resOk && compOk && cfOk) {
      onCompleteSkdChallenge(c.id);
      setSkdCheckMsg(`✅ Задание «${c.title}» выполнено! Настройки СКД полностью соответствуют ТЗ.`);
    } else {
      const missing: string[] = [];
      if (!groupsOk) missing.push('проверь выбранные группировки');
      if (!resOk) missing.push('отметь все требуемые ресурсы');
      if (!compOk) missing.push('включи вычисляемое поле МаржаРуб');
      if (!cfOk) missing.push('включи Условное оформление');
      setSkdCheckMsg(`Пока не все требования выполнены: ${missing.join(', ')}. Подсказка: ${c.hint}`);
    }
  };

  const generatedSkdCode = `// Сгенерированный BSL-код программного формирования вашей настройки СКД
Схема = Отчеты.АнализДоставкиEcom.ПолучитьМакет("ОсновнаяСхемаКомпоновкиДанных");
Компоновщик = Новый КомпоновщикНастроекКомпоновкиДанных;
Компоновщик.Инициализировать(Новый ИсточникДоступныхНастроекКомпоновкиДанных(Схема));
// Группировки: ${skdGroupBy.join(' -> ') || 'Без группировок'}
// Вычисляемые поля: ${skdComputedMargin ? 'МаржаРуб = Выручка - Себестоимость' : 'Нет'}
// Ресурсы: ${skdResources.join(', ') || 'Нет'}
// Условное оформление: ${skdCondFormat ? 'Подсветка ОпозданийSLA > 0 красным' : 'Отключено'}
КомпоновщикМакета = Новый КомпоновщикМакетаКомпоновкиДанных;
Макет = КомпоновщикМакета.Выполнить(Схема, Компоновщик.ПолучитьНастройки());
Процессор = Новый ПроцессорКомпоновкиДанных;
Процессор.Инициализировать(Макет);`;

  // --- Grooming Simulator state ---
  const [activeGroomingId, setActiveGroomingId] = useState(GROOMING_SCENARIOS[0].id);
  const [groomingAnswers, setGroomingAnswers] = useState<Record<string, string>>({});
  const activeGrooming =
    GROOMING_SCENARIOS.find((g) => g.id === activeGroomingId) ?? GROOMING_SCENARIOS[0];

  const handleSelectGroomingOption = (stepIdx: number, optId: string) => {
    const key = `${activeGrooming.id}-${stepIdx}`;
    const updated = { ...groomingAnswers, [key]: optId };
    setGroomingAnswers(updated);

    const allBest = activeGrooming.steps.every((st, idx) => {
      const chosenId = updated[`${activeGrooming.id}-${idx}`];
      return st.options.some((o) => o.id === chosenId && o.isBest);
    });
    if (allBest) {
      onCompleteGrooming(activeGrooming.id);
    }
  };

  return (
    <div className="view-stack">
      <div className="segmented-tabs">
        <button
          type="button"
          className={`seg-btn ${mode === 'rest' ? 'seg-btn-active' : ''}`}
          onClick={() => setMode('rest')}
        >
          <Send size={15} /> REST API 1С ({progress.completedApiMissions.length}/{API_MISSIONS.length})
        </button>
        <button
          type="button"
          className={`seg-btn ${mode === 'skd' ? 'seg-btn-active' : ''}`}
          onClick={() => setMode('skd')}
        >
          <Layers size={15} /> Конструктор СКД ({progress.completedSkdChallenges.length}/{SKD_CHALLENGES.length})
        </button>
        <button
          type="button"
          className={`seg-btn ${mode === 'grooming' ? 'seg-btn-active' : ''}`}
          onClick={() => setMode('grooming')}
        >
          <MessageSquare size={15} /> Grooming ({progress.completedGrooming.length}/{GROOMING_SCENARIOS.length})
        </button>
      </div>

      {/* === 1. REST API & HTTP-СЕРВИС 1С === */}
      {mode === 'rest' && (
        <>
          <div className="pill-scroller">
            {API_MISSIONS.map((m) => {
              const done = progress.completedApiMissions.includes(m.id);
              const active = m.id === activeMission.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  className={`drill-pill ${active ? 'drill-pill-active' : ''} ${done ? 'drill-pill-solved' : ''}`}
                  onClick={() => selectMission(m.id)}
                >
                  {done ? '✅ ' : ''}
                  {m.title}
                </button>
              );
            })}
          </div>

          <section className="card">
            <div className="section-head">
              <div>
                <div className="tag-row">
                  <span className="badge badge-green">Живой мок /hs/ecom/v1</span>
                  {progress.completedApiMissions.includes(activeMission.id) && (
                    <span className="badge badge-amber">Миссия пройдена</span>
                  )}
                </div>
                <h2>{activeMission.title}</h2>
                <p className="drill-prompt"><RichText text={activeMission.description} /></p>
              </div>
              <button type="button" className="btn btn-sm btn-secondary" onClick={handleResetMock}>
                <RefreshCw size={14} /> Сбросить БД 1С
              </button>
            </div>

            <div className="http-bar">
              <select
                className="http-method-select"
                value={httpMethod}
                onChange={(e) => setHttpMethod(e.target.value as 'GET' | 'POST' | 'PATCH')}
              >
                <option value="GET">GET</option>
                <option value="POST">POST</option>
                <option value="PATCH">PATCH</option>
              </select>
              <span className="http-prefix">/hs/ecom/v1</span>
              <input
                type="text"
                className="text-input http-path-input"
                value={httpPath}
                onChange={(e) => setHttpPath(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-primary"
                disabled={sending}
                onClick={handleSendHttp}
              >
                <Play size={15} /> {sending ? 'Отправка...' : 'Отправить'}
              </button>
            </div>

            <div className="http-editors-grid">
              <div>
                <label className="field-label">HTTP-заголовки (JSON)</label>
                <textarea
                  className="code-editor-area code-editor-sm"
                  rows={5}
                  value={httpHeadersText}
                  onChange={(e) => setHttpHeadersText(e.target.value)}
                />
                <div className="muted-text" style={{ marginTop: 4 }}>
                  Ключи: <code>X-API-Key: ecom-secret-2026</code> · Вебхук: <code>X-Webhook-Signature: courier-hmac-key</code>
                </div>
              </div>
              <div>
                <label className="field-label">Тело запроса (JSON Body)</label>
                <textarea
                  className="code-editor-area code-editor-sm"
                  rows={5}
                  disabled={httpMethod === 'GET'}
                  placeholder={httpMethod === 'GET' ? 'Для GET тело запроса не передаётся' : '{ ... }'}
                  value={httpBody}
                  onChange={(e) => setHttpBody(e.target.value)}
                />
              </div>
            </div>

            {missionBanner && (
              <div
                className={`check-banner ${missionBanner.startsWith('✅') ? 'check-pass' : 'check-info'}`}
              >
                {missionBanner}
              </div>
            )}

            {httpResp && (
              <div className="result-panel">
                <div className="result-meta-bar">
                  <span
                    className={`status-code-pill ${
                      httpResp.status >= 200 && httpResp.status < 300
                        ? 'sc-2xx'
                        : httpResp.status >= 400
                          ? 'sc-4xx'
                          : 'sc-err'
                    }`}
                  >
                    HTTP {httpResp.status}
                  </span>
                  <span>Время ответа: {httpResp.elapsedMs} мс</span>
                </div>
                <CodeBlock1C
                  code={JSON.stringify(httpResp.body, null, 2)}
                  lang="json"
                  title="Ответ HTTP-сервиса 1С"
                />
              </div>
            )}

            <div style={{ marginTop: 12 }}>
              <button
                type="button"
                className="btn btn-sm btn-secondary"
                onClick={() => setShowBslHandler((v) => !v)}
              >
                <Code2 size={14} />{' '}
                {showBslHandler ? 'Скрыть BSL-код обработчика 1С' : 'Посмотреть BSL-код обработчика на стороне 1С'}
              </button>
              {showBslHandler && (
                <div style={{ marginTop: 10 }}>
                  <CodeBlock1C
                    code={activeMission.bslHandlerCode}
                    lang="bsl"
                    title="Обработчик модуля HTTP-сервиса 1С"
                  />
                </div>
              )}
            </div>
          </section>

          {/* Живое состояние заказов и логов мок-базы 1С */}
          {mockSnapshot && (
            <section className="card">
              <h3>Состояние базы 1С (Заказы: {mockSnapshot.ordersCount}) и Журнал HTTP</h3>
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Заказ</th>
                      <th>Даркстор</th>
                      <th>Статус</th>
                      <th>Холд, ₽</th>
                      <th>Итог, ₽</th>
                      <th>Дельта, ₽</th>
                    </tr>
                  </thead>
                  <tbody>
                    {mockSnapshot.orders.map((o) => (
                      <tr key={o.order_id}>
                        <td><strong>{o.order_id}</strong></td>
                        <td>{o.warehouse}</td>
                        <td><span className="tag-chip">{o.status}</span></td>
                        <td>{o.hold_amount}</td>
                        <td>{o.final_amount}</td>
                        <td>{o.delta_amount > 0 ? `+${o.delta_amount}` : o.delta_amount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {mockSnapshot.logs.length > 0 && (
                <div className="http-logs-box">
                  <div className="muted-text" style={{ marginBottom: 6 }}>
                    Последние вызовы Журнала обмена 1С:
                  </div>
                  {mockSnapshot.logs.slice(0, 6).map((l, idx) => (
                    <div key={idx} className="http-log-line">
                      <span className="muted-text">{l.time}</span>
                      <strong>{l.method}</strong>
                      <code>{l.path}</code>
                      <span className={`badge ${l.status < 300 ? 'badge-green' : 'badge-amber'}`}>
                        {l.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}

      {/* === 2. ИНТЕРАКТИВНЫЙ КОНСТРУКТОР СКД === */}
      {mode === 'skd' && (
        <>
          <div className="pill-scroller">
            {SKD_CHALLENGES.map((c) => {
              const done = progress.completedSkdChallenges.includes(c.id);
              const active = c.id === activeSkdChallenge.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  className={`drill-pill ${active ? 'drill-pill-active' : ''} ${done ? 'drill-pill-solved' : ''}`}
                  onClick={() => {
                    setActiveSkdId(c.id);
                    setSkdCheckMsg('');
                  }}
                >
                  {done ? '✅ ' : ''}
                  {c.title}
                </button>
              );
            })}
          </div>

          <section className="card">
            <div className="section-head">
              <div>
                <h2>{activeSkdChallenge.title}</h2>
                <p className="drill-prompt"><RichText text={activeSkdChallenge.description} /></p>
              </div>
              <button type="button" className="btn btn-primary" onClick={checkSkdChallenge}>
                <CheckCircle2 size={15} /> Проверить настройку СКД
              </button>
            </div>

            {skdCheckMsg && (
              <div
                className={`check-banner ${skdCheckMsg.startsWith('✅') ? 'check-pass' : 'check-fail'}`}
              >
                {skdCheckMsg}
              </div>
            )}

            <div className="skd-config-grid">
              <div className="skd-panel">
                <h4>1. Группировки (Настройки)</h4>
                {[
                  { id: 'darkstore', label: 'Даркстор' },
                  { id: 'category', label: 'Категория' },
                  { id: 'product', label: 'Товар (детально)' },
                ].map((g) => (
                  <label key={g.id} className="check-row">
                    <input
                      type="checkbox"
                      checked={skdGroupBy.includes(g.id)}
                      onChange={() => toggleGroup(g.id)}
                    />
                    <span>{g.label}</span>
                  </label>
                ))}
              </div>

              <div className="skd-panel">
                <h4>2. Вычисляемые поля и Отбор</h4>
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={skdComputedMargin}
                    onChange={(e) => setSkdComputedMargin(e.target.checked)}
                  />
                  <span>МаржаРуб = Выручка - Себестоимость</span>
                </label>
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={skdCondFormat}
                    onChange={(e) => setSkdCondFormat(e.target.checked)}
                  />
                  <span>Условное оформление (ОпозданийSLA &gt; 0 → красный)</span>
                </label>
                <div style={{ marginTop: 8 }}>
                  <label className="field-label">Отбор по Даркстору:</label>
                  <select
                    className="text-input"
                    value={skdDarkstoreFilter}
                    onChange={(e) => setSkdDarkstoreFilter(e.target.value)}
                  >
                    <option value="ALL">Все дарксторы</option>
                    <option value="Даркстор Центр">Даркстор Центр</option>
                    <option value="Даркстор Север">Даркстор Север</option>
                    <option value="Даркстор Юг">Даркстор Юг</option>
                  </select>
                </div>
              </div>

              <div className="skd-panel">
                <h4>3. Ресурсы СКД (Агрегаты)</h4>
                {[
                  { id: 'qty', label: 'Количество — Сумма(Количество)' },
                  { id: 'revenue', label: 'Выручка — Сумма(Выручка)' },
                  { id: 'margin', label: 'МаржаРуб — Сумма(МаржаРуб)' },
                  { id: 'marginPct', label: 'Маржа % — Сумма(Маржа)/Сумма(Выручка)*100' },
                  { id: 'sharePct', label: 'Доля % — ВычислитьВыражение("Сумма(Выручка)", "Итог")' },
                  { id: 'avgDelivery', label: 'Ср. время доставки — Среднее(ВремяМин)' },
                  { id: 'lateCount', label: 'Опозданий SLA — Сумма(ФлагОпоздания)' },
                ].map((r) => (
                  <label key={r.id} className="check-row">
                    <input
                      type="checkbox"
                      checked={skdResources.includes(r.id)}
                      onChange={() => toggleResource(r.id)}
                    />
                    <span>{r.label}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Живой результат отчёта СКД */}
            <h3 style={{ marginTop: 18 }}>Сформированный отчёт СКД (живой расчёт)</h3>
            <div className="table-scroll">
              <table className="data-table skd-table">
                <thead>
                  <tr>
                    <th>Группировка</th>
                    {skdResources.includes('qty') && <th>Кол-во</th>}
                    {skdResources.includes('revenue') && <th>Выручка, ₽</th>}
                    {skdResources.includes('margin') && skdComputedMargin && <th>Маржа, ₽</th>}
                    {skdResources.includes('marginPct') && skdComputedMargin && <th>Маржа %</th>}
                    {skdResources.includes('sharePct') && <th>Доля %</th>}
                    {skdResources.includes('avgDelivery') && <th>Ср. время, мин</th>}
                    {skdResources.includes('lateCount') && <th>Опозданий SLA</th>}
                  </tr>
                </thead>
                <tbody>
                  {skdRows.map((row) => {
                    const isTotal = row.level === -1;
                    const alertRow = skdCondFormat && !isTotal && row.lateCount > 0;
                    return (
                      <tr
                        key={row.key}
                        className={`${isTotal ? 'skd-row-total' : row.level === 0 ? 'skd-row-lvl0' : ''} ${alertRow ? 'skd-row-alert' : ''}`}
                      >
                        <td style={{ paddingLeft: isTotal ? 12 : 12 + row.level * 18 }}>
                          {row.label}
                        </td>
                        {skdResources.includes('qty') && <td>{row.qty}</td>}
                        {skdResources.includes('revenue') && <td>{row.revenue}</td>}
                        {skdResources.includes('margin') && skdComputedMargin && <td>{row.margin}</td>}
                        {skdResources.includes('marginPct') && skdComputedMargin && (
                          <td>{row.marginPct}%</td>
                        )}
                        {skdResources.includes('sharePct') && <td>{row.sharePct}%</td>}
                        {skdResources.includes('avgDelivery') && <td>{row.avgDelivery}</td>}
                        {skdResources.includes('lateCount') && <td>{row.lateCount}</td>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div style={{ marginTop: 14 }}>
              <CodeBlock1C code={generatedSkdCode} lang="bsl" title="Программный вывод СКД (BSL)" />
            </div>
          </section>
        </>
      )}

      {/* === 3. СИМУЛЯТОР GROOMING-СЕССИЙ === */}
      {mode === 'grooming' && (
        <>
          <div className="pill-scroller">
            {GROOMING_SCENARIOS.map((g) => {
              const done = progress.completedGrooming.includes(g.id);
              const active = g.id === activeGrooming.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  className={`drill-pill ${active ? 'drill-pill-active' : ''} ${done ? 'drill-pill-solved' : ''}`}
                  onClick={() => setActiveGroomingId(g.id)}
                >
                  {done ? '✅ ' : ''}
                  {g.title}
                </button>
              );
            })}
          </div>

          <section className="card">
            <div className="tag-row">
              <span className="badge badge-purple">Agile · Продуктовая команда</span>
              {progress.completedGrooming.includes(activeGrooming.id) && (
                <span className="badge badge-green">Сценарий пройден блестяще</span>
              )}
            </div>
            <h2>{activeGrooming.title}</h2>
            <p className="muted-text">{activeGrooming.sprintContext}</p>

            <div className="grooming-steps">
              {activeGrooming.steps.map((step, sIdx) => {
                const chosenId = groomingAnswers[`${activeGrooming.id}-${sIdx}`];
                const chosenOpt = step.options.find((o) => o.id === chosenId);
                return (
                  <div key={sIdx} className="grooming-step-card">
                    <div className="grooming-bubble">
                      <div className="grooming-speaker">{step.speaker}</div>
                      <p>{step.message}</p>
                    </div>
                    <div className="grooming-question">
                      <Sparkles size={15} /> {step.question}
                    </div>
                    <div className="quiz-options-grid">
                      {step.options.map((opt) => {
                        const selected = chosenId === opt.id;
                        let cls = 'quiz-opt';
                        if (selected) {
                          cls += opt.isBest ? ' quiz-opt-correct' : ' quiz-opt-wrong';
                        }
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            className={cls}
                            onClick={() => handleSelectGroomingOption(sIdx, opt.id)}
                          >
                            {opt.text}
                          </button>
                        );
                      })}
                    </div>
                    {chosenOpt && (
                      <div
                        className={`quiz-feedback ${chosenOpt.isBest ? 'fb-ok' : 'fb-err'}`}
                      >
                        <div>
                          <strong>
                            {chosenOpt.isBest ? 'Сильный ответ Middle+:' : 'Разбор архитектора:'}
                          </strong>{' '}
                          {chosenOpt.feedback}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
