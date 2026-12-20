import { useCallback, useEffect, useRef, useState } from 'react';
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
  const hydratedRef = useRef(false);
  const skipNextPostRef = useRef(false);

  const pullFromServer = useCallback(async () => {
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

  // Первичная загрузка с сервера + ресинхронизация при возврате на вкладку (ПК <-> Телефон!)
  useEffect(() => {
    pullFromServer();
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        pullFromServer();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [pullFromServer]);

  // Автосохранение локально и на сервер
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
    const timer = window.setTimeout(() => {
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
    (id: string, query: string) =>
      update((p) => ({ ...p, queryDrafts: { ...p.queryDrafts, [id]: query } })),
    [update]
  );

  const saveBslDraft = useCallback(
    (id: string, code: string) =>
      update((p) => ({ ...p, bslDrafts: { ...p.bslDrafts, [id]: code } })),
    [update]
  );

  const answerQuiz = useCallback(
    (id: string, idx: number) =>
      update((p) => ({ ...p, quizAnswers: { ...p.quizAnswers, [id]: idx } })),
    [update]
  );

  const answerFillQuiz = useCallback(
    (id: string, val: string) =>
      update((p) => ({ ...p, fillAnswers: { ...p.fillAnswers, [id]: val } })),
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
    (key: string, text: string) =>
      update((p) => ({ ...p, notes: { ...p.notes, [key]: text } })),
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

  const resetAll = useCallback(() => {
    const empty = createEmptyProgress();
    setProgress(empty);
    fetch('/api/progress', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...empty, _forceOverwrite: true }),
    }).catch(() => {});
  }, []);

  return {
    progress,
    serverSynced,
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
