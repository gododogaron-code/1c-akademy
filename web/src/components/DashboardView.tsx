import { useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Briefcase,
  CheckCircle2,
  Cpu,
  Download,
  RotateCcw,
  Terminal,
  Upload,
} from 'lucide-react';
import { ALL_LESSONS, COMPETENCY_META, CURRICULUM_MODULES } from '../data/curriculum';
import { BSL_DRILLS, QUERY_DRILLS } from '../data/drills';
import { FLASHCARDS, QUIZ_QUESTIONS, isQuizCorrect } from '../data/quizzes';
import { API_MISSIONS, GROOMING_SCENARIOS, SKD_CHALLENGES } from '../data/simulators';
import { INTERVIEW_QUESTIONS, PRACTICE_TASKS, VACANCY_REQUIREMENTS } from '../data/career';
import { CompetencyKey, TabId, UserProgress } from '../types';
import { PhoneConnectCard } from './PhoneConnectModal';

interface DashboardViewProps {
  progress: UserProgress;
  overallPercent: number;
  onNavigate: (tab: TabId, opts?: { moduleId?: string; lessonId?: string; trainerMode?: 'query-drills' | 'bsl-drills' | 'sandbox'; simulatorMode?: 'rest' | 'skd' | 'grooming' }) => void;
  onExport: () => void;
  onImport: (jsonText: string) => boolean;
  onResetAll: () => void;
}

export function DashboardView({
  progress,
  overallPercent,
  onNavigate,
  onExport,
  onImport,
  onResetAll,
}: DashboardViewProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [importStatus, setImportStatus] = useState<string>('');

  const nextLesson =
    ALL_LESSONS.find((l) => !progress.completedLessons.includes(l.id)) ?? ALL_LESSONS[0];

  const correctQuizzes = QUIZ_QUESTIONS.filter((q) => isQuizCorrect(q, progress)).length;
  const totalSimulators = API_MISSIONS.length + SKD_CHALLENGES.length + GROOMING_SCENARIOS.length;
  const doneSimulators =
    progress.completedApiMissions.length +
    progress.completedSkdChallenges.length +
    progress.completedGrooming.length;

  const getCompetencyPercent = (key: CompetencyKey): number => {
    const mods = CURRICULUM_MODULES.filter((m) => m.competencyKey === key);
    const modIds = new Set(mods.map((m) => m.id));
    const lessons = mods.flatMap((m) => m.lessons);
    const qDrills = QUERY_DRILLS.filter((d) => modIds.has(d.moduleId));
    const bDrills = BSL_DRILLS.filter((d) => modIds.has(d.moduleId));
    const quizzes = QUIZ_QUESTIONS.filter((q) => modIds.has(q.moduleId));

    const total = lessons.length + qDrills.length + bDrills.length + quizzes.length;
    if (total === 0) return 0;
    const done =
      lessons.filter((l) => progress.completedLessons.includes(l.id)).length +
      qDrills.filter((d) => progress.solvedQueryDrills.includes(d.id)).length +
      bDrills.filter((d) => progress.solvedBslDrills.includes(d.id)).length +
      quizzes.filter((q) => isQuizCorrect(q, progress)).length;
    return Math.round((done / total) * 100);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const ok = onImport(String(reader.result ?? ''));
      setImportStatus(ok ? 'Прогресс успешно импортирован!' : 'Ошибка: некорректный JSON-файл.');
      window.setTimeout(() => setImportStatus(''), 3000);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleReset = () => {
    if (window.confirm('Сбросить весь прогресс обучения на ПК и телефоне? Это действие нельзя отменить.')) {
      onResetAll();
    }
  };

  return (
    <div className="view-stack">
      {/* Hero */}
      <section className="hero-card">
        <div className="hero-main">
          <div className="hero-eyebrow">Трек подготовки · Вакансия 1С:Предприятие 8.3 (E-Commerce)</div>
          <h1>Путь к Middle 1С-разработчику в доставке продуктов и интеграциях</h1>
          <p className="hero-desc">
            Практическая автономная среда для быстрого старта с нуля в 1С на базе опыта программирования:
            реальный движок запросов 1С без конструктора, интерпретатор BSL, мок HTTP-сервиса, конструктор СКД и симулятор груминг-сессий.
          </p>
          <div className="hero-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() =>
                onNavigate('curriculum', { moduleId: nextLesson.moduleId, lessonId: nextLesson.id })
              }
            >
              <BookOpen size={16} />
              Продолжить: Урок {nextLesson.lessonNumber}
              <ArrowRight size={15} />
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onNavigate('trainer', { trainerMode: 'query-drills' })}
            >
              <Terminal size={16} /> Тренажёр запросов 1С
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onNavigate('simulators', { simulatorMode: 'rest' })}
            >
              <Cpu size={16} /> Симулятор REST API
            </button>
          </div>
        </div>

        <div className="hero-score-box">
          <div className="score-ring" style={{ ['--pct' as string]: `${overallPercent}%` }}>
            <div className="score-ring-inner">
              <span className="score-value">{overallPercent}%</span>
              <span className="score-label">Готовность</span>
            </div>
          </div>
          <div className="hero-mini-stats">
            <div>
              <strong>{progress.completedLessons.length}/{ALL_LESSONS.length}</strong>
              <span>Уроков</span>
            </div>
            <div>
              <strong>{progress.solvedQueryDrills.length + progress.solvedBslDrills.length}/{QUERY_DRILLS.length + BSL_DRILLS.length}</strong>
              <span>Кода & Запросов</span>
            </div>
            <div>
              <strong>{doneSimulators}/{totalSimulators}</strong>
              <span>Симуляций</span>
            </div>
          </div>
        </div>
      </section>

      {/* Карточка подключения с телефона и переноса прогресса */}
      <PhoneConnectCard compact progress={progress} />

      {/* Быстрая сводка по разделам */}
      <section className="kpi-grid">
        <button type="button" className="kpi-card" onClick={() => onNavigate('trainer', { trainerMode: 'query-drills' })}>
          <div className="kpi-top">
            <span className="kpi-label">Запросы 1С (без конструктора)</span>
            <span className="badge badge-blue">{progress.solvedQueryDrills.length}/{QUERY_DRILLS.length}</span>
          </div>
          <div className="kpi-sub">12 задач на БД доставки продуктов + линтер антипаттернов</div>
        </button>

        <button type="button" className="kpi-card" onClick={() => onNavigate('trainer', { trainerMode: 'bsl-drills' })}>
          <div className="kpi-top">
            <span className="kpi-label">BSL & Алгоритмы O(N)</span>
            <span className="badge badge-amber">{progress.solvedBslDrills.length}/{BSL_DRILLS.length}</span>
          </div>
          <div className="kpi-sub">Весовой товар, 54-ФЗ, FEFO, DFS, бинарный поиск</div>
        </button>

        <button type="button" className="kpi-card" onClick={() => onNavigate('simulators', { simulatorMode: 'rest' })}>
          <div className="kpi-top">
            <span className="kpi-label">REST, СКД & Grooming</span>
            <span className="badge badge-green">{doneSimulators}/{totalSimulators}</span>
          </div>
          <div className="kpi-sub">Живой HTTP-сервис 1С, конструктор отчётов СКД, Agile</div>
        </button>

        <button type="button" className="kpi-card" onClick={() => onNavigate('practice')}>
          <div className="kpi-top">
            <span className="kpi-label">Тесты & Флэш-карточки</span>
            <span className="badge badge-purple">
              {correctQuizzes + progress.masteredCards.length}/{QUIZ_QUESTIONS.length + FLASHCARDS.length}
            </span>
          </div>
          <div className="kpi-sub">Удобно учить с телефона в дороге + {PRACTICE_TASKS.length} кейсов</div>
        </button>
      </section>

      {/* Радар / Полосы компетенций вакансии */}
      <section className="card">
        <div className="section-head">
          <div>
            <h2>Карта компетенций по вакансии</h2>
            <p className="muted-text">Прогресс по каждому из 6 инженерных блоков должности</p>
          </div>
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => onNavigate('career')}>
            <Briefcase size={14} /> Чек-лист вакансии ({progress.checkedVacancyItems.length}/{VACANCY_REQUIREMENTS.length})
          </button>
        </div>

        <div className="competency-grid">
          {COMPETENCY_META.map((comp) => {
            const pct = getCompetencyPercent(comp.key);
            return (
              <div key={comp.key} className="competency-item">
                <div className="competency-head">
                  <span>{comp.label}</span>
                  <strong>{pct}%</strong>
                </div>
                <div className="progress-track">
                  <div
                    className="progress-fill"
                    style={{ width: `${pct}%`, background: comp.color }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Дорожная карта 12 модулей */}
      <section className="card">
        <div className="section-head">
          <div>
            <h2>Дорожная карта: 12 модулей (4 этапа)</h2>
            <p className="muted-text">Нажми на любой модуль, чтобы сразу открыть теорию и встроенные задания</p>
          </div>
        </div>

        <div className="modules-grid">
          {CURRICULUM_MODULES.map((mod) => {
            const doneCount = mod.lessons.filter((l) =>
              progress.completedLessons.includes(l.id)
            ).length;
            const complete = doneCount === mod.lessons.length;
            return (
              <button
                key={mod.id}
                type="button"
                className={`module-card ${complete ? 'module-card-done' : ''}`}
                onClick={() =>
                  onNavigate('curriculum', { moduleId: mod.id, lessonId: mod.lessons[0].id })
                }
              >
                <div className="module-card-top">
                  <span className="module-badge" style={{ borderColor: mod.accentColor, color: mod.accentColor }}>
                    {mod.badge}
                  </span>
                  {complete ? (
                    <CheckCircle2 size={18} className="icon-green" />
                  ) : (
                    <span className="muted-text">
                      {doneCount}/{mod.lessons.length}
                    </span>
                  )}
                </div>
                <h3 className="module-card-title">{mod.title}</h3>
                <p className="module-card-desc">{mod.description}</p>
                <div className="module-card-stage">{mod.stageLabel}</div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Резервное копирование */}
      <section className="card card-muted">
        <div className="backup-row">
          <div>
            <strong>Прогресс и резервная копия</strong>
            <div className="muted-text">
              Последняя активность: {progress.lastActiveDate} · Отработано вопросов интервью:{' '}
              {progress.masteredInterviews.length}/{INTERVIEW_QUESTIONS.length}
            </div>
            {importStatus && <div className="status-banner-inline">{importStatus}</div>}
          </div>
          <div className="backup-actions">
            <button type="button" className="btn btn-sm btn-secondary" onClick={onExport}>
              <Download size={14} /> Экспорт JSON
            </button>
            <button
              type="button"
              className="btn btn-sm btn-secondary"
              onClick={() => fileRef.current?.click()}
            >
              <Upload size={14} /> Импорт JSON
            </button>
            <button type="button" className="btn btn-sm btn-danger-ghost" onClick={handleReset}>
              <RotateCcw size={14} /> Сброс
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json"
              style={{ display: 'none' }}
              onChange={handleFileChange}
            />
          </div>
        </div>
      </section>
    </div>
  );
}
