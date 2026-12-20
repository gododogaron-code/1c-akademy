import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Clock,
  HelpCircle,
  Lightbulb,
  Search,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import { ALL_LESSONS, CURRICULUM_MODULES } from '../data/curriculum';
import { BSL_DRILLS, QUERY_DRILLS } from '../data/drills';
import { QUIZ_QUESTIONS, isQuizCorrect } from '../data/quizzes';
import { UserProgress } from '../types';
import { CodeBlock1C } from './CodeBlock1C';
import { RichText } from './RichText';

interface CurriculumViewProps {
  progress: UserProgress;
  selectedModuleId: string;
  selectedLessonId: string;
  onSelectLesson: (moduleId: string, lessonId: string) => void;
  onToggleLesson: (lessonId: string) => void;
  onAnswerQuiz: (id: string, idx: number) => void;
  onAnswerFillQuiz: (id: string, val: string) => void;
  onResetQuiz: (id: string) => void;
  onSaveNote: (lessonId: string, text: string) => void;
  onOpenInSandbox: (code: string, lang: 'query' | 'bsl') => void;
  onOpenDrill: (kind: 'query' | 'bsl', drillId: string) => void;
}

export function CurriculumView({
  progress,
  selectedModuleId,
  selectedLessonId,
  onSelectLesson,
  onToggleLesson,
  onAnswerQuiz,
  onAnswerFillQuiz,
  onResetQuiz,
  onSaveNote,
  onOpenInSandbox,
  onOpenDrill,
}: CurriculumViewProps) {
  const [search, setSearch] = useState('');
  const [openChecks, setOpenChecks] = useState<Record<number, boolean>>({});
  const [fillDrafts, setFillDrafts] = useState<Record<string, string>>({});

  const activeModule =
    CURRICULUM_MODULES.find((m) => m.id === selectedModuleId) ?? CURRICULUM_MODULES[0];
  const activeLesson =
    activeModule.lessons.find((l) => l.id === selectedLessonId) ?? activeModule.lessons[0];

  const flatIdx = ALL_LESSONS.findIndex((l) => l.id === activeLesson.id);
  const prevLesson = flatIdx > 0 ? ALL_LESSONS[flatIdx - 1] : null;
  const nextLesson = flatIdx >= 0 && flatIdx < ALL_LESSONS.length - 1 ? ALL_LESSONS[flatIdx + 1] : null;

  const isDone = progress.completedLessons.includes(activeLesson.id);

  const searchResults = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q.length < 2) return [];
    return ALL_LESSONS.filter(
      (l) =>
        l.title.toLowerCase().includes(q) ||
        l.subtitle.toLowerCase().includes(q) ||
        l.vacancyTags.some((t) => t.toLowerCase().includes(q)) ||
        l.theorySections.some(
          (s) => s.title.toLowerCase().includes(q) || s.content.toLowerCase().includes(q)
        )
    ).slice(0, 8);
  }, [search]);

  const lessonQuizzes = useMemo(
    () => QUIZ_QUESTIONS.filter((q) => q.lessonId === activeLesson.id),
    [activeLesson.id]
  );

  const linkedQueryDrills = useMemo(
    () => QUERY_DRILLS.filter((d) => d.lessonId === activeLesson.id),
    [activeLesson.id]
  );

  const linkedBslDrills = useMemo(
    () => BSL_DRILLS.filter((d) => d.lessonId === activeLesson.id),
    [activeLesson.id]
  );

  return (
    <div className="view-stack">
      {/* Поиск по курсу */}
      <div className="search-bar-wrap">
        <Search size={16} className="search-icon" />
        <input
          type="text"
          className="search-input"
          placeholder="Поиск по курсу: СКД, БСП, БПО, Outbox, весовой, ЕСТЬNULL, блокировки..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {search && (
          <button type="button" className="btn-icon" onClick={() => setSearch('')}>
            <X size={15} />
          </button>
        )}
      </div>

      {searchResults.length > 0 && (
        <div className="search-results-box">
          {searchResults.map((hit) => (
            <button
              key={hit.id}
              type="button"
              className="search-hit-btn"
              onClick={() => {
                onSelectLesson(hit.moduleId, hit.id);
                setSearch('');
              }}
            >
              <strong>
                Урок {hit.lessonNumber}: {hit.title}
              </strong>
              <span className="muted-text">{hit.moduleTitle}</span>
            </button>
          ))}
        </div>
      )}

      {/* Горизонтальный выбор модулей (удобно с телефона!) */}
      <div className="pill-scroller" role="tablist" aria-label="Модули курса">
        {CURRICULUM_MODULES.map((mod) => {
          const active = mod.id === activeModule.id;
          const doneCount = mod.lessons.filter((l) =>
            progress.completedLessons.includes(l.id)
          ).length;
          return (
            <button
              key={mod.id}
              type="button"
              className={`module-pill ${active ? 'module-pill-active' : ''}`}
              onClick={() => onSelectLesson(mod.id, mod.lessons[0].id)}
            >
              <span className="module-pill-num">М{mod.id.replace('m', '')}</span>
              <span>{mod.title.split(':')[0].slice(0, 26)}</span>
              <span className="module-pill-count">
                {doneCount}/{mod.lessons.length}
              </span>
            </button>
          );
        })}
      </div>

      {/* Шапка активного модуля и выбор урока */}
      <section className="card">
        <div className="module-header-meta">
          <span className="badge badge-amber">{activeModule.stageLabel}</span>
          <span className="muted-text">{activeModule.badge}</span>
        </div>
        <h2 className="module-heading">{activeModule.title}</h2>
        <p className="muted-text">{activeModule.outcome}</p>

        <div className="lesson-switcher">
          {activeModule.lessons.map((l) => {
            const active = l.id === activeLesson.id;
            const done = progress.completedLessons.includes(l.id);
            return (
              <button
                key={l.id}
                type="button"
                className={`lesson-tab ${active ? 'lesson-tab-active' : ''}`}
                onClick={() => {
                  onSelectLesson(activeModule.id, l.id);
                  setOpenChecks({});
                }}
              >
                {done ? <CheckCircle2 size={16} className="icon-green" /> : <Circle size={16} />}
                <div className="lesson-tab-text">
                  <strong>Урок {l.lessonNumber}</strong>
                  <span>{l.title}</span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Контент активного урока */}
      <article className="card lesson-article">
        <div className="lesson-top-bar">
          <div className="tag-row">
            {activeLesson.vacancyTags.map((tag) => (
              <span key={tag} className="tag-chip">
                {tag}
              </span>
            ))}
            <span className="tag-chip tag-chip-muted">
              <Clock size={12} /> ~{activeLesson.hoursEstimate} ч
            </span>
          </div>
          <button
            type="button"
            className={`btn btn-sm ${isDone ? 'btn-success' : 'btn-primary'}`}
            onClick={() => onToggleLesson(activeLesson.id)}
          >
            {isDone ? <CheckCircle2 size={15} /> : <Circle size={15} />}
            {isDone ? 'Урок пройден' : 'Отметить пройденным'}
          </button>
        </div>

        <h1 className="lesson-title">
          Урок {activeLesson.lessonNumber}. {activeLesson.title}
        </h1>
        <p className="lesson-subtitle">{activeLesson.subtitle}</p>

        {/* Секции теории */}
        <div className="theory-sections">
          {activeLesson.theorySections.map((sec, idx) => (
            <section key={idx} className="theory-section">
              <h3>{sec.title}</h3>
              <div className="prose-body">
                {sec.content.split('\n\n').map((para, pIdx) => (
                  <p key={pIdx}><RichText text={para} /></p>
                ))}
              </div>
              {sec.formula && <div className="formula-callout">{sec.formula}</div>}
              {sec.code && (
                <CodeBlock1C
                  code={sec.code}
                  lang={sec.codeLang || 'bsl'}
                  onRunInSandbox={onOpenInSandbox}
                />
              )}
              {sec.tip && (
                <div className="tip-callout">
                  <Lightbulb size={17} className="tip-icon" />
                  <div>
                    <strong>Совет из продакшена:</strong> <RichText text={sec.tip} />
                  </div>
                </div>
              )}
            </section>
          ))}
        </div>

        {/* Разобранный кейс */}
        {activeLesson.workedExample && (
          <div className="worked-example-box">
            <div className="worked-head">
              <Sparkles size={16} /> Кейс доставки продуктов: {activeLesson.workedExample.title}
            </div>
            <p className="worked-problem">
              <strong>Задача:</strong> {activeLesson.workedExample.problem}
            </p>
            <ol className="worked-steps">
              {activeLesson.workedExample.steps.map((s, idx) => (
                <li key={idx}>{s}</li>
              ))}
            </ol>
            <div className="worked-result">
              <strong>Результат:</strong> {activeLesson.workedExample.result}
            </div>
          </div>
        )}

        {/* Связанные интерактивные задачи в тренажёре */}
        {(linkedQueryDrills.length > 0 || linkedBslDrills.length > 0) && (
          <div className="linked-drills-box">
            <h4>
              <Terminal size={16} /> Практика к этому уроку (автопроверка)
            </h4>
            <div className="linked-drills-list">
              {linkedQueryDrills.map((d) => {
                const solved = progress.solvedQueryDrills.includes(d.id);
                return (
                  <button
                    key={d.id}
                    type="button"
                    className={`linked-drill-btn ${solved ? 'linked-drill-solved' : ''}`}
                    onClick={() => onOpenDrill('query', d.id)}
                  >
                    <span>
                      {solved ? '✅ ' : '▶ '}Запрос 1С: {d.title}
                    </span>
                    <ArrowRight size={14} />
                  </button>
                );
              })}
              {linkedBslDrills.map((d) => {
                const solved = progress.solvedBslDrills.includes(d.id);
                return (
                  <button
                    key={d.id}
                    type="button"
                    className={`linked-drill-btn ${solved ? 'linked-drill-solved' : ''}`}
                    onClick={() => onOpenDrill('bsl', d.id)}
                  >
                    <span>
                      {solved ? '✅ ' : '▶ '}BSL: {d.title}
                    </span>
                    <ArrowRight size={14} />
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Встроенная мини-проверка знаний */}
        {lessonQuizzes.length > 0 && (
          <div className="inline-quiz-box">
            <h4>
              <BookOpen size={16} /> Быстрая проверка по уроку ({lessonQuizzes.filter((q) => isQuizCorrect(q, progress)).length}/{lessonQuizzes.length})
            </h4>
            <div className="inline-quiz-list">
              {lessonQuizzes.map((q) => {
                const answered =
                  q.type === 'fill'
                    ? Boolean(progress.fillAnswers[q.id])
                    : progress.quizAnswers[q.id] !== undefined;
                const correct = isQuizCorrect(q, progress);
                return (
                  <div key={q.id} className="quiz-card-mini">
                    <p className="quiz-q-text"><RichText text={q.question} /></p>
                    {q.type === 'fill' ? (
                      <div className="fill-row">
                        <input
                          type="text"
                          className="text-input"
                          placeholder={q.placeholder || 'Твой ответ...'}
                          value={fillDrafts[q.id] ?? progress.fillAnswers[q.id] ?? ''}
                          onChange={(e) =>
                            setFillDrafts((prev) => ({ ...prev, [q.id]: e.target.value }))
                          }
                        />
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          onClick={() =>
                            onAnswerFillQuiz(
                              q.id,
                              fillDrafts[q.id] ?? progress.fillAnswers[q.id] ?? ''
                            )
                          }
                        >
                          Проверить
                        </button>
                      </div>
                    ) : (
                      <div className="quiz-options-grid">
                        {q.options.map((opt, oIdx) => {
                          const selected = progress.quizAnswers[q.id] === oIdx;
                          let cls = 'quiz-opt';
                          if (answered) {
                            if (oIdx === q.correctIndex) cls += ' quiz-opt-correct';
                            else if (selected) cls += ' quiz-opt-wrong';
                          }
                          return (
                            <button
                              key={oIdx}
                              type="button"
                              className={cls}
                              onClick={() => onAnswerQuiz(q.id, oIdx)}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                    )}
                    {answered && (
                      <div className={`quiz-feedback ${correct ? 'fb-ok' : 'fb-err'}`}>
                        <div>
                          <strong>{correct ? 'Верно!' : 'Не совсем.'}</strong> <RichText text={q.explanation} />
                        </div>
                        <button
                          type="button"
                          className="btn-link"
                          onClick={() => onResetQuiz(q.id)}
                        >
                          Сбросить
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Вопросы для самопроверки */}
        {activeLesson.selfCheck && activeLesson.selfCheck.length > 0 && (
          <div className="selfcheck-box">
            <h4>
              <HelpCircle size={16} /> Проверь себя вслух (как на собеседовании)
            </h4>
            {activeLesson.selfCheck.map((item, idx) => {
              const open = Boolean(openChecks[idx]);
              return (
                <div key={idx} className="accordion-item">
                  <button
                    type="button"
                    className="accordion-trigger"
                    onClick={() => setOpenChecks((prev) => ({ ...prev, [idx]: !prev[idx] }))}
                  >
                    <span>{item.question}</span>
                    {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                  </button>
                  {open && <div className="accordion-body"><RichText text={item.answer} /></div>}
                </div>
              );
            })}
          </div>
        )}

        {/* Главные выводы */}
        <div className="takeaways-box">
          <h4>Главное из урока</h4>
          <ul>
            {activeLesson.keyTakeaways.map((t, idx) => (
              <li key={idx}>{t}</li>
            ))}
          </ul>
        </div>

        {/* Личные заметки (синхронизируются ПК <-> Телефон) */}
        <div className="notes-box">
          <label htmlFor="lesson-note">Личный конспект по уроку (сохраняется на ПК и телефоне)</label>
          <textarea
            id="lesson-note"
            className="note-textarea"
            rows={3}
            placeholder="Запиши сюда ключевые идеи, вопросы к грумингу или шпаргалку..."
            value={progress.notes[activeLesson.id] ?? ''}
            onChange={(e) => onSaveNote(activeLesson.id, e.target.value)}
          />
        </div>

        {/* Навигация Вперёд / Назад */}
        <div className="lesson-footer-nav">
          {prevLesson ? (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onSelectLesson(prevLesson.moduleId, prevLesson.id)}
            >
              <ArrowLeft size={15} /> Урок {prevLesson.lessonNumber}
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            className={`btn ${isDone ? 'btn-success' : 'btn-primary'}`}
            onClick={() => {
              if (!isDone) onToggleLesson(activeLesson.id);
              if (nextLesson) onSelectLesson(nextLesson.moduleId, nextLesson.id);
            }}
          >
            {nextLesson ? (
              <>
                {isDone ? 'Следующий урок' : 'Завершить и далее'}: Урок {nextLesson.lessonNumber}{' '}
                <ArrowRight size={15} />
              </>
            ) : (
              <>
                <CheckCircle2 size={15} /> Завершить курс!
              </>
            )}
          </button>
        </div>
      </article>
    </div>
  );
}
