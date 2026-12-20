import { useEffect, useState } from 'react';
import { ArrowLeft, BookOpen } from 'lucide-react';
import { Navigation } from './components/Navigation';
import { DashboardView } from './components/DashboardView';
import { CurriculumView } from './components/CurriculumView';
import { TrainerView } from './components/TrainerView';
import { SimulatorsView } from './components/SimulatorsView';
import { PracticeView } from './components/PracticeView';
import { CareerView } from './components/CareerView';
import { PhoneConnectModal } from './components/PhoneConnectModal';
import { AuthStatus, PinGate, SecurityModal } from './components/PinGate';
import { detectBackendServer } from './engines/runtimeApi';
import { useProgress } from './hooks/useProgress';
import { ALL_LESSONS, CURRICULUM_MODULES } from './data/curriculum';
import { BSL_DRILLS, QUERY_DRILLS } from './data/drills';
import { FLASHCARDS, QUIZ_QUESTIONS, isQuizCorrect } from './data/quizzes';
import { API_MISSIONS, GROOMING_SCENARIOS, SKD_CHALLENGES } from './data/simulators';
import { INTERVIEW_QUESTIONS, PRACTICE_TASKS, VACANCY_REQUIREMENTS } from './data/career';
import { NavSnapshot, TabId } from './types';

const DEFAULT_SANDBOX_QUERY = `// Песочница Запросов 1С: нажми «Выполнить» или Ctrl+Enter!
ВЫБРАТЬ
    Ном.Артикул КАК SKU,
    Ном.Наименование КАК Товар,
    ЕСТЬNULL(Ост.СвободныйОстаток, 0) КАК Свободно,
    ЕСТЬNULL(Цены.Цена, 0) КАК Цена
ИЗ
    Справочник.Номенклатура КАК Ном
    ЛЕВОЕ СОЕДИНЕНИЕ РегистрНакопления.ТоварыНаСкладах.Остатки(&ДатаСреза, Склад = "С01") КАК Ост
        ПО Ном.Ссылка = Ост.Номенклатура
    ЛЕВОЕ СОЕДИНЕНИЕ РегистрСведений.ЦеныНоменклатуры.СрезПоследних(&ДатаСреза, ТипЦены = "Розничная") КАК Цены
        ПО Ном.Ссылка = Цены.Номенклатура
УПОРЯДОЧИТЬ ПО
    Свободно УБЫВ
`;

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>('dashboard');
  const [moduleId, setModuleId] = useState<string>(CURRICULUM_MODULES[0].id);
  const [lessonId, setLessonId] = useState<string>(CURRICULUM_MODULES[0].lessons[0].id);
  const [trainerMode, setTrainerMode] = useState<'query-drills' | 'bsl-drills' | 'sandbox'>('query-drills');
  const [trainerDrillId, setTrainerDrillId] = useState<string | undefined>(undefined);
  const [simulatorMode, setSimulatorMode] = useState<'rest' | 'skd' | 'grooming'>('rest');
  const [sandboxCode, setSandboxCode] = useState<string>(DEFAULT_SANDBOX_QUERY);
  const [sandboxLang, setSandboxLang] = useState<'query' | 'bsl'>('query');
  const [phoneModalOpen, setPhoneModalOpen] = useState<boolean>(false);
  const [securityModalOpen, setSecurityModalOpen] = useState<boolean>(false);
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [history, setHistory] = useState<NavSnapshot[]>([]);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('1c-ecom-theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('1c-ecom-theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const {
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
  } = useProgress();

  const totalUnits =
    ALL_LESSONS.length +
    QUERY_DRILLS.length +
    BSL_DRILLS.length +
    QUIZ_QUESTIONS.length +
    FLASHCARDS.length +
    PRACTICE_TASKS.length +
    API_MISSIONS.length +
    SKD_CHALLENGES.length +
    GROOMING_SCENARIOS.length +
    VACANCY_REQUIREMENTS.length +
    INTERVIEW_QUESTIONS.length;

  const correctQuizzes = QUIZ_QUESTIONS.filter((q) => isQuizCorrect(q, progress)).length;
  const doneUnits =
    progress.completedLessons.length +
    progress.solvedQueryDrills.length +
    progress.solvedBslDrills.length +
    correctQuizzes +
    progress.masteredCards.length +
    progress.solvedTasks.length +
    progress.completedApiMissions.length +
    progress.completedSkdChallenges.length +
    progress.completedGrooming.length +
    progress.checkedVacancyItems.length +
    progress.masteredInterviews.length;

  const overallPercent = totalUnits > 0 ? Math.round((doneUnits / totalUnits) * 100) : 0;

  const currentLessonObj = ALL_LESSONS.find((l) => l.id === lessonId) ?? ALL_LESSONS[0];

  const pushHistory = () => {
    const labelMap: Record<TabId, string> = {
      dashboard: 'Дашборд',
      curriculum: `Урок ${currentLessonObj.lessonNumber}`,
      trainer: 'Тренажёр 1С',
      simulators: 'Симуляторы',
      practice: 'Практика',
      career: 'Карьера',
    };
    setHistory((prev) => [
      ...prev.slice(-19),
      {
        tab: activeTab,
        label: labelMap[activeTab],
        moduleId,
        lessonId,
        trainerMode,
        simulatorMode,
      },
    ]);
  };

  const handleNavigate = (
    tab: TabId,
    opts?: {
      moduleId?: string;
      lessonId?: string;
      trainerMode?: 'query-drills' | 'bsl-drills' | 'sandbox';
      simulatorMode?: 'rest' | 'skd' | 'grooming';
    }
  ) => {
    pushHistory();
    setActiveTab(tab);
    if (opts?.moduleId) {
      setModuleId(opts.moduleId);
      const mod = CURRICULUM_MODULES.find((m) => m.id === opts.moduleId);
      if (opts.lessonId) setLessonId(opts.lessonId);
      else if (mod) setLessonId(mod.lessons[0].id);
    } else if (opts?.lessonId) {
      const found = ALL_LESSONS.find((l) => l.id === opts.lessonId);
      if (found) {
        setModuleId(found.moduleId);
        setLessonId(found.id);
      }
    }
    if (opts?.trainerMode) setTrainerMode(opts.trainerMode);
    if (opts?.simulatorMode) setSimulatorMode(opts.simulatorMode);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleGoBack = () => {
    setHistory((prev) => {
      if (prev.length === 0) return prev;
      const target = prev[prev.length - 1];
      setActiveTab(target.tab);
      if (target.moduleId) setModuleId(target.moduleId);
      if (target.lessonId) setLessonId(target.lessonId);
      if (target.trainerMode) setTrainerMode(target.trainerMode);
      if (target.simulatorMode) setSimulatorMode(target.simulatorMode);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return prev.slice(0, -1);
    });
  };

  const handleOpenInSandbox = (code: string, lang: 'query' | 'bsl') => {
    pushHistory();
    setSandboxCode(code);
    setSandboxLang(lang);
    setTrainerMode('sandbox');
    setActiveTab('trainer');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenDrill = (kind: 'query' | 'bsl', drillId: string) => {
    pushHistory();
    setTrainerDrillId(drillId);
    setTrainerMode(kind === 'query' ? 'query-drills' : 'bsl-drills');
    setActiveTab('trainer');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const prevSnap = history.length > 0 ? history[history.length - 1] : null;

  const refreshAuth = async () => {
    const hasBackend = await detectBackendServer();
    if (!hasBackend) {
      setAuthStatus({ requirePin: false, hasPin: false, authenticated: true, isCloud: false, envPinLocked: false });
      return;
    }
    try {
      const r = await fetch('/api/auth/status', { cache: 'no-store' });
      const data: AuthStatus | null = r.ok ? await r.json() : null;
      if (data) {
        setAuthStatus(data);
        if (!data.requirePin || data.authenticated) {
          pullFromServer();
        }
      } else {
        setAuthStatus({ requirePin: false, hasPin: false, authenticated: true, isCloud: false, envPinLocked: false });
      }
    } catch {
      setAuthStatus({ requirePin: false, hasPin: false, authenticated: true, isCloud: false, envPinLocked: false });
    }
  };

  useEffect(() => {
    refreshAuth();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setSecurityModalOpen(false);
    refreshAuth();
  };

  if (authStatus === null) {
    return (
      <div className="pin-gate-shell">
        <div className="muted-text">Загрузка 1С:E-Com Academy...</div>
      </div>
    );
  }

  if (authStatus.requirePin && !authStatus.authenticated) {
    return <PinGate status={authStatus} onAuthenticated={refreshAuth} />;
  }

  return (
    <div className="app-shell">
      <Navigation
        activeTab={activeTab}
        onSelectTab={(t) => handleNavigate(t)}
        overallPercent={overallPercent}
        completedLessons={progress.completedLessons.length}
        totalLessons={ALL_LESSONS.length}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        onOpenPhoneModal={() => setPhoneModalOpen(true)}
        onOpenSecurityModal={() => setSecurityModalOpen(true)}
        showSecurityBtn={authStatus.requirePin}
        serverSynced={serverSynced}
      />

      <main className="main-content">
        {syncNotice && (
          <div className="check-banner check-pass" style={{ marginTop: 0, marginBottom: 12 }}>
            ✅ {syncNotice}
          </div>
        )}
        {(prevSnap || activeTab !== 'curriculum') && (
          <div className="top-context-bar">
            <div>
              {prevSnap ? (
                <button type="button" className="btn btn-sm btn-secondary" onClick={handleGoBack}>
                  <ArrowLeft size={14} /> Назад: {prevSnap.label}
                </button>
              ) : (
                <span className="muted-text">1С 8.3 · E-Commerce & Интеграции</span>
              )}
            </div>
            {activeTab !== 'curriculum' && (
              <button
                type="button"
                className="btn btn-sm btn-secondary"
                onClick={() => handleNavigate('curriculum', { moduleId, lessonId })}
              >
                <BookOpen size={14} /> К Уроку {currentLessonObj.lessonNumber}
              </button>
            )}
          </div>
        )}

        {activeTab === 'dashboard' && (
          <DashboardView
            progress={progress}
            overallPercent={overallPercent}
            onNavigate={handleNavigate}
            onExport={exportProgress}
            onImport={importProgress}
            onResetAll={resetAll}
          />
        )}

        {activeTab === 'curriculum' && (
          <CurriculumView
            progress={progress}
            selectedModuleId={moduleId}
            selectedLessonId={lessonId}
            onSelectLesson={(mId, lId) => {
              setModuleId(mId);
              setLessonId(lId);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onToggleLesson={toggleLesson}
            onAnswerQuiz={answerQuiz}
            onAnswerFillQuiz={answerFillQuiz}
            onResetQuiz={resetQuizQuestion}
            onSaveNote={saveNote}
            onOpenInSandbox={handleOpenInSandbox}
            onOpenDrill={handleOpenDrill}
          />
        )}

        {activeTab === 'trainer' && (
          <TrainerView
            initialMode={trainerMode}
            initialDrillId={trainerDrillId}
            sandboxCode={sandboxCode}
            sandboxLang={sandboxLang}
            onSandboxChange={(code, lang) => {
              setSandboxCode(code);
              setSandboxLang(lang);
            }}
            progress={progress}
            onMarkQuerySolved={markQueryDrillSolved}
            onMarkBslSolved={markBslDrillSolved}
            onSaveQueryDraft={saveQueryDraft}
            onSaveBslDraft={saveBslDraft}
          />
        )}

        {activeTab === 'simulators' && (
          <SimulatorsView
            initialMode={simulatorMode}
            progress={progress}
            onCompleteApiMission={markApiMissionDone}
            onCompleteSkdChallenge={markSkdChallengeDone}
            onCompleteGrooming={markGroomingDone}
          />
        )}

        {activeTab === 'practice' && (
          <PracticeView
            progress={progress}
            onAnswerQuiz={answerQuiz}
            onAnswerFillQuiz={answerFillQuiz}
            onResetQuiz={resetQuizQuestion}
            onToggleCardMastered={toggleCardMastered}
            onToggleTask={toggleTask}
          />
        )}

        {activeTab === 'career' && (
          <CareerView
            progress={progress}
            onToggleVacancyItem={toggleVacancyItem}
            onToggleInterviewMastered={toggleInterviewMastered}
            onOpenModule={(mId) => handleNavigate('curriculum', { moduleId: mId })}
          />
        )}
      </main>

      <PhoneConnectModal
        isOpen={phoneModalOpen}
        onClose={() => setPhoneModalOpen(false)}
        progress={progress}
      />
      <SecurityModal
        isOpen={securityModalOpen}
        envPinLocked={authStatus.envPinLocked}
        onClose={() => setSecurityModalOpen(false)}
        onLogout={handleLogout}
      />
    </div>
  );
}

export default App;
