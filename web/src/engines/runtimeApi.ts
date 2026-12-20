/**
 * Единый адаптер выполнения:
 * - На GitHub Pages / любом статическом хостинге (и офлайн!) запускает все 3 движка
 *   (SQLite WASM для запросов 1С, BSL-интерпретатор и мок HTTP-сервиса) прямо в браузере!
 * - При запуске через локальный server.py или Amvera также умеет синхронизировать прогресс с сервером.
 */

import { checkBslDrillBrowser, runBslBrowser, BslCheckResult, BslRunResult } from './bslEngine';
import { BROWSER_MOCK_1C } from './mock1cApi';
import {
  check1CQueryDrillBrowser,
  DEFAULT_QUERY_PARAMS,
  execute1CQueryBrowser,
  QueryCheckResult,
  QueryRunResult,
  SCHEMA_INFO,
  SchemaTableInfo,
} from './queryEngine';

let serverAvailableCache: boolean | null = null;

export function isStaticHost(): boolean {
  const host = typeof window !== 'undefined' ? window.location.hostname : '';
  return host.endsWith('.github.io') || host.endsWith('.pages.dev') || host.endsWith('.netlify.app');
}

export async function detectBackendServer(): Promise<boolean> {
  if (serverAvailableCache !== null) return serverAvailableCache;
  if (isStaticHost()) {
    serverAvailableCache = false;
    return false;
  }
  try {
    const resp = await fetch('/api/health', { cache: 'no-store' });
    if (!resp.ok) {
      serverAvailableCache = false;
      return false;
    }
    const ct = resp.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      serverAvailableCache = false;
      return false;
    }
    const data = await resp.json();
    serverAvailableCache = Boolean(data?.ok);
    return serverAvailableCache;
  } catch {
    serverAvailableCache = false;
    return false;
  }
}

export function getQuerySchemaLocal(): { tables: SchemaTableInfo[]; defaultParams: Record<string, string | number> } {
  return { tables: SCHEMA_INFO, defaultParams: DEFAULT_QUERY_PARAMS };
}

export async function run1CQuery(
  query: string,
  params?: Record<string, string | number>
): Promise<QueryRunResult> {
  // В браузерном WASM SQLite работает мгновенно, без сети и 100% идентично серверу!
  return execute1CQueryBrowser(query, params);
}

export async function check1CQueryDrill(payload: {
  query: string;
  referenceQuery: string;
  params?: Record<string, string | number>;
  requiredKeywords?: string[];
  orderSensitive?: boolean;
}): Promise<QueryCheckResult> {
  return check1CQueryDrillBrowser(
    payload.query,
    payload.referenceQuery,
    payload.params,
    payload.requiredKeywords,
    payload.orderSensitive
  );
}

export function runBslCode(code: string): BslRunResult {
  return runBslBrowser(code);
}

export function checkBslDrill(payload: {
  code: string;
  testCode: string;
  expectedStdout?: string;
  requireMapOrIndex?: boolean;
}): BslCheckResult {
  return checkBslDrillBrowser(
    payload.code,
    payload.testCode,
    payload.expectedStdout,
    payload.requireMapOrIndex
  );
}

export async function callMock1C(
  method: string,
  path: string,
  headers: Record<string, string>,
  body: unknown
): Promise<{ status: number; body: Record<string, unknown>; elapsedMs: number }> {
  const t0 = performance.now();
  const res = BROWSER_MOCK_1C.handle(method, path, headers, body);
  const elapsedMs = Math.max(1, Math.round(performance.now() - t0));
  return { status: res.status, body: res.body, elapsedMs };
}

export function getMock1CState() {
  return BROWSER_MOCK_1C.getSnapshot();
}

export function resetMock1C() {
  return BROWSER_MOCK_1C.reset();
}
