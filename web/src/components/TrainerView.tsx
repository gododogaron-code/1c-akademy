import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  Database,
  Eye,
  HelpCircle,
  Info,
  Play,
  RotateCcw,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { BSL_DRILLS, QUERY_DRILLS } from '../data/drills';
import { UserProgress } from '../types';
import { RichText } from './RichText';

interface TrainerViewProps {
  initialMode: 'query-drills' | 'bsl-drills' | 'sandbox';
  initialDrillId?: string;
  sandboxCode: string;
  sandboxLang: 'query' | 'bsl';
  onSandboxChange: (code: string, lang: 'query' | 'bsl') => void;
  progress: UserProgress;
  onMarkQuerySolved: (id: string) => void;
  onMarkBslSolved: (id: string) => void;
  onSaveQueryDraft: (id: string, query: string) => void;
  onSaveBslDraft: (id: string, code: string) => void;
}

interface QueryRunRes {
  ok: boolean;
  error: string;
  columns: string[];
  rows: (string | number | null)[][];
  rowCount?: number;
  translatedSql: string;
  hints: { level: 'warning' | 'info' | 'good'; title: string; detail: string }[];
  elapsedMs: number;
}

interface QueryCheckRes {
  passed: boolean;
  message: string;
  userResult: QueryRunRes;
  expectedPreview?: { columns: string[]; rows: (string | number | null)[][] } | null;
}

interface BslRunRes {
  ok: boolean;
  stdout: string;
  error: string;
  steps: number;
  stats: { mapsCreated: number; tablesCreated: number; tableIndexesAdded: number; arraysCreated: number };
}

interface BslCheckRes extends BslRunRes {
  passed: boolean;
  message: string;
}

interface SchemaTable {
  name: string;
  kind: string;
  description: string;
  columns: { name: string; type: string; note: string }[];
}

const QUERY_CHIPS = [
  'ВЫБРАТЬ\n    ',
  'ИЗ\n    ',
  'ЛЕВОЕ СОЕДИНЕНИЕ ',
  'ВНУТРЕННЕЕ СОЕДИНЕНИЕ ',
  ' ПО ',
  'ГДЕ\n    ',
  'КАК ',
  'ЕСТЬNULL(, 0)',
  'ПОМЕСТИТЬ ВТ_',
  'ИНДЕКСИРОВАТЬ ПО\n    ',
  'СГРУППИРОВАТЬ ПО\n    ',
  'ИМЕЮЩИЕ\n    ',
  'УПОРЯДОЧИТЬ ПО\n    ',
  'ОБЪЕДИНИТЬ ВСЕ\n',
  'ВЫБОР КОГДА  ТОГДА  ИНАЧЕ  КОНЕЦ',
  '&ДатаСреза',
];

const BSL_CHIPS = [
  'Функция Имя()\n    \n    Возврат ;\nКонецФункции',
  'Если  Тогда\n    \nКонецЕсли;',
  'Для Каждого Стр Из  Цикл\n    \nКонецЦикла;',
  'Новый Соответствие',
  'Новый Массив',
  'Новый Структура("")',
  'Новый ТаблицаЗначений',
  'Сообщить();',
  'Окр(, 2)',
  'Попытка\n    \nИсключение\n    \nКонецПопытки;',
];

export function TrainerView({
  initialMode,
  initialDrillId,
  sandboxCode,
  sandboxLang,
  onSandboxChange,
  progress,
  onMarkQuerySolved,
  onMarkBslSolved,
  onSaveQueryDraft,
  onSaveBslDraft,
}: TrainerViewProps) {
  const [mode, setMode] = useState<'query-drills' | 'bsl-drills' | 'sandbox'>(initialMode);
  const [selectedQueryId, setSelectedQueryId] = useState<string>(
    initialMode === 'query-drills' && initialDrillId ? initialDrillId : QUERY_DRILLS[0].id
  );
  const [selectedBslId, setSelectedBslId] = useState<string>(
    initialMode === 'bsl-drills' && initialDrillId ? initialDrillId : BSL_DRILLS[0].id
  );

  const [showSchema, setShowSchema] = useState(false);
  const [schemaTables, setSchemaTables] = useState<SchemaTable[]>([]);
  const [showHint, setShowHint] = useState(false);
  const [showSolution, setShowSolution] = useState(false);
  const [showSql, setShowSql] = useState(false);
  const [running, setRunning] = useState(false);

  const [queryResult, setQueryResult] = useState<QueryRunRes | null>(null);
  const [queryCheck, setQueryCheck] = useState<QueryCheckRes | null>(null);
  const [bslResult, setBslResult] = useState<BslRunRes | null>(null);
  const [bslCheck, setBslCheck] = useState<BslCheckRes | null>(null);

  const editorRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    setMode(initialMode);
    if (initialMode === 'query-drills' && initialDrillId) setSelectedQueryId(initialDrillId);
    if (initialMode === 'bsl-drills' && initialDrillId) setSelectedBslId(initialDrillId);
  }, [initialMode, initialDrillId]);

  useEffect(() => {
    fetch('/api/query/schema')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.tables) setSchemaTables(data.tables);
      })
      .catch(() => {});
  }, []);

  const activeQueryDrill =
    QUERY_DRILLS.find((d) => d.id === selectedQueryId) ?? QUERY_DRILLS[0];
  const activeBslDrill = BSL_DRILLS.find((d) => d.id === selectedBslId) ?? BSL_DRILLS[0];

  const currentLang: 'query' | 'bsl' =
    mode === 'query-drills' ? 'query' : mode === 'bsl-drills' ? 'bsl' : sandboxLang;

  const currentCode =
    mode === 'query-drills'
      ? (progress.queryDrafts[activeQueryDrill.id] ?? activeQueryDrill.starterQuery)
      : mode === 'bsl-drills'
        ? (progress.bslDrafts[activeBslDrill.id] ?? activeBslDrill.starterCode)
        : sandboxCode;

  const setCurrentCode = (val: string) => {
    if (mode === 'query-drills') onSaveQueryDraft(activeQueryDrill.id, val);
    else if (mode === 'bsl-drills') onSaveBslDraft(activeBslDrill.id, val);
    else onSandboxChange(val, sandboxLang);
  };

  const insertSnippet = (snippet: string) => {
    const el = editorRef.current;
    if (!el) {
      setCurrentCode(currentCode + snippet);
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const updated = currentCode.slice(0, start) + snippet + currentCode.slice(end);
    setCurrentCode(updated);
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + snippet.length, start + snippet.length);
    });
  };

  const resetOutputs = () => {
    setQueryResult(null);
    setQueryCheck(null);
    setBslResult(null);
    setBslCheck(null);
    setShowHint(false);
    setShowSolution(false);
  };

  const handleRunOnly = async () => {
    setRunning(true);
    setQueryCheck(null);
    setBslCheck(null);
    try {
      if (currentLang === 'query') {
        const resp = await fetch('/api/query/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: currentCode }),
        });
        const data: QueryRunRes = await resp.json();
        setQueryResult(data);
        setBslResult(null);
      } else {
        const resp = await fetch('/api/bsl/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: currentCode }),
        });
        const data: BslRunRes = await resp.json();
        setBslResult(data);
        setQueryResult(null);
      }
    } catch {
      if (currentLang === 'query') {
        setQueryResult({
          ok: false,
          error: 'Нет связи с локальным сервером server.py. Убедись, что платформа запущена через start-platform.bat.',
          columns: [],
          rows: [],
          translatedSql: '',
          hints: [],
          elapsedMs: 0,
        });
      } else {
        setBslResult({
          ok: false,
          stdout: '',
          error: 'Нет связи с локальным сервером server.py.',
          steps: 0,
          stats: { mapsCreated: 0, tablesCreated: 0, tableIndexesAdded: 0, arraysCreated: 0 },
        });
      }
    } finally {
      setRunning(false);
    }
  };

  const handleCheckDrill = async () => {
    setRunning(true);
    try {
      if (mode === 'query-drills') {
        const resp = await fetch('/api/query/check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: currentCode,
            referenceQuery: activeQueryDrill.referenceQuery,
            params: activeQueryDrill.params,
            requiredKeywords: activeQueryDrill.requiredKeywords,
            orderSensitive: activeQueryDrill.orderSensitive,
          }),
        });
        const data: QueryCheckRes = await resp.json();
        setQueryCheck(data);
        setQueryResult(data.userResult);
        if (data.passed) onMarkQuerySolved(activeQueryDrill.id);
      } else if (mode === 'bsl-drills') {
        const resp = await fetch('/api/bsl/check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: currentCode,
            testCode: activeBslDrill.testCode,
            expectedStdout: activeBslDrill.expectedStdout,
            requireMapOrIndex: activeBslDrill.requireMapOrIndex,
          }),
        });
        const data: BslCheckRes = await resp.json();
        setBslCheck(data);
        setBslResult(data);
        if (data.passed) onMarkBslSolved(activeBslDrill.id);
      }
    } catch {
      // handled gracefully
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="view-stack">
      {/* Переключатель режимов тренажёра */}
      <div className="segmented-tabs">
        <button
          type="button"
          className={`seg-btn ${mode === 'query-drills' ? 'seg-btn-active' : ''}`}
          onClick={() => {
            setMode('query-drills');
            resetOutputs();
          }}
        >
          <Database size={15} /> Запросы 1С ({progress.solvedQueryDrills.length}/{QUERY_DRILLS.length})
        </button>
        <button
          type="button"
          className={`seg-btn ${mode === 'bsl-drills' ? 'seg-btn-active' : ''}`}
          onClick={() => {
            setMode('bsl-drills');
            resetOutputs();
          }}
        >
          <Code2 size={15} /> BSL & Алгоритмы ({progress.solvedBslDrills.length}/{BSL_DRILLS.length})
        </button>
        <button
          type="button"
          className={`seg-btn ${mode === 'sandbox' ? 'seg-btn-active' : ''}`}
          onClick={() => {
            setMode('sandbox');
            resetOutputs();
          }}
        >
          <Terminal size={15} /> Песочница
        </button>
      </div>

      {/* Выбор задачи (удобный скроллер на мобильном и сетка на ПК) */}
      {mode === 'query-drills' && (
        <div className="pill-scroller">
          {QUERY_DRILLS.map((d) => {
            const solved = progress.solvedQueryDrills.includes(d.id);
            const active = d.id === activeQueryDrill.id;
            return (
              <button
                key={d.id}
                type="button"
                className={`drill-pill ${active ? 'drill-pill-active' : ''} ${solved ? 'drill-pill-solved' : ''}`}
                onClick={() => {
                  setSelectedQueryId(d.id);
                  resetOutputs();
                }}
              >
                {solved ? '✅ ' : ''}
                {d.title}
              </button>
            );
          })}
        </div>
      )}

      {mode === 'bsl-drills' && (
        <div className="pill-scroller">
          {BSL_DRILLS.map((d) => {
            const solved = progress.solvedBslDrills.includes(d.id);
            const active = d.id === activeBslDrill.id;
            return (
              <button
                key={d.id}
                type="button"
                className={`drill-pill ${active ? 'drill-pill-active' : ''} ${solved ? 'drill-pill-solved' : ''}`}
                onClick={() => {
                  setSelectedBslId(d.id);
                  resetOutputs();
                }}
              >
                {solved ? '✅ ' : ''}
                {d.title}
              </button>
            );
          })}
        </div>
      )}

      {/* Карточка задания */}
      <section className="card">
        {mode === 'query-drills' && (
          <div className="drill-header">
            <div className="tag-row">
              <span className={`badge badge-diff-${activeQueryDrill.difficulty}`}>
                {activeQueryDrill.difficulty === 'easy'
                  ? 'Базовый'
                  : activeQueryDrill.difficulty === 'medium'
                    ? 'Middle'
                    : 'Сложный'}
              </span>
              {progress.solvedQueryDrills.includes(activeQueryDrill.id) && (
                <span className="badge badge-green">Решено</span>
              )}
              {activeQueryDrill.requiredKeywords && (
                <span className="muted-text">
                  Обязательно: {activeQueryDrill.requiredKeywords.join(', ')}
                </span>
              )}
            </div>
            <h2>{activeQueryDrill.title}</h2>
            <p className="drill-prompt"><RichText text={activeQueryDrill.prompt} /></p>
          </div>
        )}

        {mode === 'bsl-drills' && (
          <div className="drill-header">
            <div className="tag-row">
              <span className={`badge badge-diff-${activeBslDrill.difficulty}`}>
                {activeBslDrill.difficulty === 'easy'
                  ? 'Базовый'
                  : activeBslDrill.difficulty === 'medium'
                    ? 'Middle'
                    : 'Алгоритм'}
              </span>
              {activeBslDrill.requireMapOrIndex && (
                <span className="badge badge-purple">Проверка O(1) Соответствие / Индекс</span>
              )}
              {progress.solvedBslDrills.includes(activeBslDrill.id) && (
                <span className="badge badge-green">Решено</span>
              )}
            </div>
            <h2>{activeBslDrill.title}</h2>
            <p className="drill-prompt"><RichText text={activeBslDrill.prompt} /></p>
          </div>
        )}

        {mode === 'sandbox' && (
          <div className="sandbox-head">
            <div>
              <h2>Свободная песочница 1С</h2>
              <p className="muted-text">
                Экспериментируй с реальными запросами к учебной БД доставки продуктов или пиши алгоритмы на BSL.
              </p>
            </div>
            <div className="sandbox-lang-switch">
              <button
                type="button"
                className={`btn btn-sm ${sandboxLang === 'query' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => onSandboxChange(sandboxCode, 'query')}
              >
                Запрос 1С
              </button>
              <button
                type="button"
                className={`btn btn-sm ${sandboxLang === 'bsl' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => onSandboxChange(sandboxCode, 'bsl')}
              >
                Код BSL
              </button>
            </div>
          </div>
        )}

        {/* Схема БД (для запросов) */}
        {currentLang === 'query' && (
          <div className="schema-bar">
            <button
              type="button"
              className="btn btn-sm btn-secondary"
              onClick={() => setShowSchema((s) => !s)}
            >
              <Database size={14} /> {showSchema ? 'Скрыть схему БД доставки' : 'Схема БД 1С (нажми для вставки таблицы)'}
            </button>
            <span className="muted-text">
              Параметры по умолчанию: <code>&amp;ДатаСреза = 2026-12-20</code>, <code>&amp;ДатаНач..&amp;ДатаКон</code>
            </span>
          </div>
        )}

        {showSchema && currentLang === 'query' && (
          <div className="schema-grid">
            {schemaTables.map((t) => (
              <div key={t.name} className="schema-card">
                <div className="schema-card-head">
                  <button
                    type="button"
                    className="schema-insert-btn"
                    onClick={() => insertSnippet(t.name)}
                    title="Вставить имя таблицы в редактор"
                  >
                    + {t.name}
                  </button>
                  <span className="tag-chip tag-chip-muted">{t.kind}</span>
                </div>
                <div className="schema-desc">{t.description}</div>
                <div className="schema-cols">
                  {t.columns.map((c) => (
                    <button
                      key={c.name}
                      type="button"
                      className="col-chip"
                      onClick={() => insertSnippet(c.name)}
                      title={`${c.type}: ${c.note}`}
                    >
                      {c.name}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Мобильная панель быстрой вставки ключевых слов 1С! */}
        <div className="quick-chips-bar" aria-label="Быстрая вставка операторов 1С">
          {(currentLang === 'query' ? QUERY_CHIPS : BSL_CHIPS).map((chip) => (
            <button
              key={chip}
              type="button"
              className="keyword-chip"
              onClick={() => insertSnippet(chip)}
            >
              {chip.replace(/\n/g, ' ').trim().slice(0, 26)}
            </button>
          ))}
        </div>

        {/* Редактор кода */}
        <textarea
          ref={editorRef}
          className="code-editor-area"
          spellCheck={false}
          rows={11}
          value={currentCode}
          onChange={(e) => setCurrentCode(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              e.preventDefault();
              if (mode === 'sandbox') handleRunOnly();
              else handleCheckDrill();
            }
          }}
        />

        {/* Кнопки действий */}
        <div className="editor-actions">
          {mode !== 'sandbox' && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={running}
              onClick={handleCheckDrill}
            >
              <CheckCircle2 size={16} />
              {running ? 'Проверяю...' : 'Проверить решение (Ctrl+Enter)'}
            </button>
          )}
          <button
            type="button"
            className={`btn ${mode === 'sandbox' ? 'btn-primary' : 'btn-secondary'}`}
            disabled={running}
            onClick={handleRunOnly}
          >
            <Play size={15} /> Выполнить
          </button>

          {mode !== 'sandbox' && (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowHint((h) => !h)}
              >
                <HelpCircle size={15} /> Подсказка
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowSolution((s) => !s)}
              >
                <Eye size={15} /> Эталон
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setCurrentCode(
                    mode === 'query-drills'
                      ? activeQueryDrill.starterQuery
                      : activeBslDrill.starterCode
                  );
                  resetOutputs();
                }}
              >
                <RotateCcw size={14} /> Сбросить
              </button>
            </>
          )}
        </div>

        {showHint && mode !== 'sandbox' && (
          <div className="tip-callout">
            <Sparkles size={16} className="tip-icon" />
            <div>
              <strong>Подсказка:</strong>{' '}
              <RichText text={mode === 'query-drills' ? activeQueryDrill.hint : activeBslDrill.hint} />
            </div>
          </div>
        )}

        {showSolution && mode !== 'sandbox' && (
          <div className="solution-box">
            <div className="solution-head">
              <strong>Эталонное решение:</strong>
              <button
                type="button"
                className="btn btn-sm btn-secondary"
                onClick={() =>
                  setCurrentCode(
                    mode === 'query-drills'
                      ? activeQueryDrill.referenceQuery
                      : activeBslDrill.solutionCode
                  )
                }
              >
                Подставить в редактор
              </button>
            </div>
            <pre className="code-block-pre">
              <code>
                {mode === 'query-drills'
                  ? activeQueryDrill.referenceQuery
                  : activeBslDrill.solutionCode}
              </code>
            </pre>
          </div>
        )}

        {/* Баннер проверки Запроса */}
        {queryCheck && (
          <div className={`check-banner ${queryCheck.passed ? 'check-pass' : 'check-fail'}`}>
            <strong>{queryCheck.passed ? '✅ Задача решена!' : '❌ Пока не сходится'}</strong>
            <p>{queryCheck.message}</p>
          </div>
        )}

        {/* Баннер проверки BSL */}
        {bslCheck && (
          <div className={`check-banner ${bslCheck.passed ? 'check-pass' : 'check-fail'}`}>
            <strong>{bslCheck.passed ? '✅ Все автотесты BSL пройдены!' : '❌ Ошибка проверки'}</strong>
            <p style={{ whiteSpace: 'pre-wrap' }}>{bslCheck.message}</p>
          </div>
        )}

        {/* Вывод движка Запросов 1С */}
        {queryResult && (
          <div className="result-panel">
            <div className="result-meta-bar">
              <span>
                {queryResult.ok
                  ? `Строк: ${queryResult.rows.length} · ${queryResult.elapsedMs} мс`
                  : 'Ошибка выполнения'}
              </span>
              {queryResult.translatedSql && (
                <button
                  type="button"
                  className="btn-link"
                  onClick={() => setShowSql((s) => !s)}
                >
                  {showSql ? 'Скрыть SQL' : 'Показать SQL под капотом'}
                </button>
              )}
            </div>

            {queryResult.error && <div className="error-box">{queryResult.error}</div>}

            {showSql && queryResult.translatedSql && (
              <pre className="sql-preview">{queryResult.translatedSql}</pre>
            )}

            {/* Линтер практик 1С */}
            {queryResult.hints.length > 0 && (
              <div className="linter-list">
                {queryResult.hints.map((h, i) => (
                  <div key={i} className={`linter-item linter-${h.level}`}>
                    {h.level === 'warning' ? (
                      <AlertTriangle size={15} />
                    ) : h.level === 'good' ? (
                      <CheckCircle2 size={15} />
                    ) : (
                      <Info size={15} />
                    )}
                    <div>
                      <strong>{h.title}</strong>
                      <div>{h.detail}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Таблица результата */}
            {queryResult.ok && queryResult.columns.length > 0 && (
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      {queryResult.columns.map((c) => (
                        <th key={c}>{c}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {queryResult.rows.map((row, rIdx) => (
                      <tr key={rIdx}>
                        {row.map((cell, cIdx) => (
                          <td key={cIdx}>{cell === null ? 'NULL' : String(cell)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Ожидаемый эталон при несовпадении */}
            {queryCheck && !queryCheck.passed && queryCheck.expectedPreview && (
              <div className="expected-preview-box">
                <div className="muted-text" style={{ marginBottom: 6 }}>
                  Ожидаемый фрагмент результата (эталон):
                </div>
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        {queryCheck.expectedPreview.columns.map((c) => (
                          <th key={c}>{c}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {queryCheck.expectedPreview.rows.map((row, rIdx) => (
                        <tr key={rIdx}>
                          {row.map((cell, cIdx) => (
                            <td key={cIdx}>{cell === null ? 'NULL' : String(cell)}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Вывод движка BSL */}
        {bslResult && (
          <div className="result-panel">
            <div className="result-meta-bar">
              <span>Операций BSL: {bslResult.steps}</span>
              <span>
                Соответствий: {bslResult.stats.mapsCreated} · Индексов ТЗ:{' '}
                {bslResult.stats.tableIndexesAdded}
              </span>
            </div>
            {bslResult.error && <div className="error-box">{bslResult.error}</div>}
            <pre className="stdout-box">
              {bslResult.stdout || (bslResult.ok ? '<вывод Сообщить() пуст>' : '')}
            </pre>
          </div>
        )}
      </section>
    </div>
  );
}
