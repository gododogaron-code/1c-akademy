import { useCallback, useEffect, useRef, useState } from 'react';
import { detectBackendServer } from '../engines/runtimeApi';
import { UserProgress } from '../types';

const STORAGE_KEY = '1c-ecom-academy-progress-v1';

export function createEmptyProgress(): UserProgress {
  return {
    completedLessons: [],
    solvedQueryDrills: [],
    solvedBslDrills: [],
    queryDrafts: {},
    bslDrafts: {},
    quizAnswers: {},
    fillAnswers: {},
    masteredCards: [],
    solvedTasks: [],
    completedApiMissions: [],
    completedSkdChallenges: [],
    completedGrooming: [],
    checkedVacancyItems: [],
    masteredInterviews: [],
    notes: {},
    lastActiveDate: new Date().toISOString().slice(0, 10),
  };
}

function normalizeProgress(raw: unknown): UserProgress {
  const base = createEmptyProgress();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Partial<UserProgress>;
  return {
    completedLessons: Array.isArray(obj.completedLessons) ? obj.completedLessons : [],
    solvedQueryDrills: Array.isArray(obj.solvedQueryDrills) ? obj.solvedQueryDrills : [],
    solvedBslDrills: Array.isArray(obj.solvedBslDrills) ? obj.solvedBslDrills : [],
    queryDrafts: obj.queryDrafts && typeof obj.queryDrafts === 'object' ? obj.queryDrafts : {},
    bslDrafts: obj.bslDrafts && typeof obj.bslDrafts === 'object' ? obj.bslDrafts : {},
    quizAnswers: obj.quizAnswers && typeof obj.quizAnswers === 'object' ? obj.quizAnswers : {},
    fillAnswers: obj.fillAnswers && typeof obj.fillAnswers === 'object' ? obj.fillAnswers : {},
    masteredCards: Array.isArray(obj.masteredCards) ? obj.masteredCards : [],
    solvedTasks: Array.isArray(obj.solvedTasks) ? obj.solvedTasks : [],
    completedApiMissions: Array.isArray(obj.completedApiMissions) ? obj.completedApiMissions : [],
    completedSkdChallenges: Array.isArray(obj.completedSkdChallenges) ? obj.completedSkdChallenges : [],
    completedGrooming: Array.isArray(obj.completedGrooming) ? obj.completedGrooming : [],
    checkedVacancyItems: Array.isArray(obj.checkedVacancyItems) ? obj.checkedVacancyItems : [],
    masteredInterviews: Array.isArray(obj.masteredInterviews) ? obj.masteredInterviews : [],
    notes: obj.notes && typeof obj.notes === 'object' ? obj.notes : {},
    lastActiveDate: typeof obj.lastActiveDate === 'string' ? obj.lastActiveDate : base.lastActiveDate,
  };
}

function mergeUnionProgress(a: UserProgress, b: UserProgress): UserProgress {
  const uniq = (x: string[], y: string[]) => Array.from(new Set([...x, ...y]));
  return {
    completedLessons: uniq(a.completedLessons, b.completedLessons),
    solvedQueryDrills: uniq(a.solvedQueryDrills, b.solvedQueryDrills),
    solvedBslDrills: uniq(a.solvedBslDrills, b.solvedBslDrills),
    queryDrafts: { ...a.queryDrafts, ...b.queryDrafts },
    bslDrafts: { ...a.bslDrafts, ...b.bslDrafts },
    quizAnswers: { ...a.quizAnswers, ...b.quizAnswers },
    fillAnswers: { ...a.fillAnswers, ...b.fillAnswers },
    masteredCards: uniq(a.masteredCards, b.masteredCards),
    solvedTasks: uniq(a.solvedTasks, b.solvedTasks),
    completedApiMissions: uniq(a.completedApiMissions, b.completedApiMissions),
    completedSkdChallenges: uniq(a.completedSkdChallenges, b.completedSkdChallenges),
    completedGrooming: uniq(a.completedGrooming, b.completedGrooming),
    checkedVacancyItems: uniq(a.checkedVacancyItems, b.checkedVacancyItems),
    masteredInterviews: uniq(a.masteredInterviews, b.masteredInterviews),
    notes: { ...a.notes, ...b.notes },
    lastActiveDate: new Date().toISOString().slice(0, 10),
  };
}

function encodeBase64Utf8(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  bytes.forEach((b) => {
    bin += String.fromCharCode(b);
  });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeBase64Utf8(b64url: string): string {
  const pad = b64url.length % 4 === 0 ? '' : '='.repeat(4 - (b64url.length % 4));
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/') + pad;
  const bin = atob(b64);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function buildCompactSyncUrl(progress: UserProgress): string {
  const compact: Record<string, unknown> = {};
  if (progress.completedLessons.length) compact.cl = progress.completedLessons;
  if (progress.solvedQueryDrills.length) compact.sq = progress.solvedQueryDrills;
  if (progress.solvedBslDrills.length) compact.sb = progress.solvedBslDrills;
  if (Object.keys(progress.quizAnswers).length) compact.qa = progress.quizAnswers;
  if (Object.keys(progress.fillAnswers).length) compact.fa = progress.fillAnswers;
  if (progress.masteredCards.length) compact.mc = progress.masteredCards;
  if (progress.solvedTasks.length) compact.st = progress.solvedTasks;
  if (progress.completedApiMissions.length) compact.am = progress.completedApiMissions;
  if (progress.completedSkdChallenges.length) compact.sc = progress.completedSkdChallenges;
  if (progress.completedGrooming.length) compact.cg = progress.completedGrooming;
  if (progress.checkedVacancyItems.length) compact.cv = progress.checkedVacancyItems;
  if (progress.masteredInterviews.length) compact.mi = progress.masteredInterviews;
  if (Object.keys(progress.notes).length) compact.nt = progress.notes;
  const token = encodeBase64Utf8(JSON.stringify(compact));
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}#sync=${token}`;
}

function parseCompactSyncHash(hash: string): UserProgress | null {
  if (!hash.startsWith('#sync=')) return null;
  try {
    const raw = JSON.parse(decodeBase64Utf8(hash.slice(6)));
    return normalizeProgress({
      completedLessons: raw.cl ?? raw.completedLessons,
      solvedQueryDrills: raw.sq ?? raw.solvedQueryDrills,
      solvedBslDrills: raw.sb ?? raw.solvedBslDrills,
      quizAnswers: raw.qa ?? raw.quizAnswers,
      fillAnswers: raw.fa ?? raw.fillAnswers,
      masteredCards: raw.mc ?? raw.masteredCards,
      solvedTasks: raw.st ?? raw.solvedTasks,
      completedApiMissions: raw.am ?? raw.completedApiMissions,
      completedSkdChallenges: raw.sc ?? raw.completedSkdChallenges,
      completedGrooming: raw.cg ?? raw.completedGrooming,
      checkedVacancyItems: raw.cv ?? raw.checkedVacancyItems,
      masteredInterviews: raw.mi ?? raw.masteredInterviews,
      notes: raw.nt ?? raw.notes,
    });
  } catch {
    return null;
  }
}

function loadLocal(): UserProgress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyProgress();
    return normalizeProgress(JSON.parse(raw));
  } catch {
    return createEmptyProgress();
  }
}

function toggleInArray(arr: string[], id: string): string[] {
  return arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id];
}

function addToArray(arr: string[], id: string): string[] {
  return arr.includes(id) ? arr : [...arr, id];
}

export function useProgress() {
  const [progress, setProgress] = useState<UserProgress>(() => loadLocal());
  const [serverSynced, setServerSynced] = useState<boolean>(false);
  const [syncNotice, setSyncNotice] = useState<string>('');
  const hydratedRef = useRef(false);
  const skipNextPostRef = useRef(false);

  // Автоимпорт прогресса при открытии ссылки / QR вида #sync=...
  useEffect(() => {
    const imported = parseCompactSyncHash(window.location.hash);
    if (imported) {
      setProgress((prev) => {
        const merged = mergeUnionProgress(prev, imported);
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
        } catch {
          // ignore
        }
        return merged;
      });
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      setSyncNotice('Прогресс с другого устройства успешно объединён и сохранён!');
      window.setTimeout(() => setSyncNotice(''), 5000);
    }
  }, []);

  const pullFromServer = useCallback(async () => {
    const hasBackend = await detectBackendServer();
    if (!hasBackend) {
      setServerSynced(false);
      hydratedRef.current = true;
      return;
    }
    try {
      const resp = await fetch('/api/progress', { cache: 'no-store' });
      if (!resp.ok) return;
      const data = await resp.json();
      setServerSynced(true);
      if (data && typeof data === 'object' && Object.keys(data).length > 0) {
        const normalized = normalizeProgress(data);
        skipNextPostRef.current = true;
        setProgress(normalized);
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
        } catch {
          // ignore
        }
      }
    } catch {
      setServerSynced(false);
    } finally {
      hydratedRef.current = true;
    }
  }, []);

  useEffect(() => {
    pullFromServer();
    const onVis = () => {
      if (document.visibilityState === 'visible') pullFromServer();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [pullFromServer]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    } catch {
      // ignore
    }
    if (!hydratedRef.current) return;
    if (skipNextPostRef.current) {
      skipNextPostRef.current = false;
      return;
    }
    const timer = window.setTimeout(async () => {
      const hasBackend = await detectBackendServer();
      if (!hasBackend) return;
      fetch('/api/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(progress),
      })
        .then((r) => setServerSynced(r.ok))
        .catch(() => setServerSynced(false));
    }, 280);
    return () => window.clearTimeout(timer);
  }, [progress]);

  const update = useCallback((updater: (prev: UserProgress) => UserProgress) => {
    setProgress((prev) => ({
      ...updater(prev),
      lastActiveDate: new Date().toISOString().slice(0, 10),
    }));
  }, []);

  const toggleLesson = useCallback(
    (id: string) => update((p) => ({ ...p, completedLessons: toggleInArray(p.completedLessons, id) })),
    [update]
  );
  const markQueryDrillSolved = useCallback(
    (id: string) => update((p) => ({ ...p, solvedQueryDrills: addToArray(p.solvedQueryDrills, id) })),
    [update]
  );
  const markBslDrillSolved = useCallback(
    (id: string) => update((p) => ({ ...p, solvedBslDrills: addToArray(p.solvedBslDrills, id) })),
    [update]
  );
  const saveQueryDraft = useCallback(
    (id: string, query: string) => update((p) => ({ ...p, queryDrafts: { ...p.queryDrafts, [id]: query } })),
    [update]
  );
  const saveBslDraft = useCallback(
    (id: string, code: string) => update((p) => ({ ...p, bslDrafts: { ...p.bslDrafts, [id]: code } })),
    [update]
  );
  const answerQuiz = useCallback(
    (id: string, idx: number) => update((p) => ({ ...p, quizAnswers: { ...p.quizAnswers, [id]: idx } })),
    [update]
  );
  const answerFillQuiz = useCallback(
    (id: string, val: string) => update((p) => ({ ...p, fillAnswers: { ...p.fillAnswers, [id]: val } })),
    [update]
  );
  const resetQuizQuestion = useCallback(
    (id: string) =>
      update((p) => {
        const qa = { ...p.quizAnswers };
        const fa = { ...p.fillAnswers };
        delete qa[id];
        delete fa[id];
        return { ...p, quizAnswers: qa, fillAnswers: fa };
      }),
    [update]
  );
  const toggleCardMastered = useCallback(
    (id: string) => update((p) => ({ ...p, masteredCards: toggleInArray(p.masteredCards, id) })),
    [update]
  );
  const toggleTask = useCallback(
    (id: string) => update((p) => ({ ...p, solvedTasks: toggleInArray(p.solvedTasks, id) })),
    [update]
  );
  const markApiMissionDone = useCallback(
    (id: string) => update((p) => ({ ...p, completedApiMissions: addToArray(p.completedApiMissions, id) })),
    [update]
  );
  const markSkdChallengeDone = useCallback(
    (id: string) => update((p) => ({ ...p, completedSkdChallenges: addToArray(p.completedSkdChallenges, id) })),
    [update]
  );
  const markGroomingDone = useCallback(
    (id: string) => update((p) => ({ ...p, completedGrooming: addToArray(p.completedGrooming, id) })),
    [update]
  );
  const toggleVacancyItem = useCallback(
    (id: string) => update((p) => ({ ...p, checkedVacancyItems: toggleInArray(p.checkedVacancyItems, id) })),
    [update]
  );
  const toggleInterviewMastered = useCallback(
    (id: string) => update((p) => ({ ...p, masteredInterviews: toggleInArray(p.masteredInterviews, id) })),
    [update]
  );
  const saveNote = useCallback(
    (key: string, text: string) => update((p) => ({ ...p, notes: { ...p.notes, [key]: text } })),
    [update]
  );

  const exportProgress = useCallback(() => {
    const blob = new Blob([JSON.stringify(progress, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `1c-ecom-progress-${progress.lastActiveDate}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [progress]);

  const importProgress = useCallback((jsonText: string): boolean => {
    try {
      const parsed = normalizeProgress(JSON.parse(jsonText));
      setProgress(parsed);
      return true;
    } catch {
      return false;
    }
  }, []);

  const resetAll = useCallback(async () => {
    const empty = createEmptyProgress();
    setProgress(empty);
    const hasBackend = await detectBackendServer();
    if (hasBackend) {
      fetch('/api/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...empty, _forceOverwrite: true }),
      }).catch(() => {});
    }
  }, []);

  return {
    progress,
    serverSynced,
    syncNotice,
    pullFromServer,
    toggleLesson,
    markQueryDrillSolved,
    markBslDrillSolved,
    saveQueryDraft,
    saveBslDraft,
    answerQuiz,
    answerFillQuiz,
    resetQuizQuestion,
    toggleCardMastered,
    toggleTask,
    markApiMissionDone,
    markSkdChallengeDone,
    markGroomingDone,
    toggleVacancyItem,
    toggleInterviewMastered,
    saveNote,
    exportProgress,
    importProgress,
    resetAll,
  };
}
