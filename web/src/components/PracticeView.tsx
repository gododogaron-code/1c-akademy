import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  CreditCard,
  FolderGit2,
  HelpCircle,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { CURRICULUM_MODULES } from '../data/curriculum';
import { FLASHCARDS, QUIZ_QUESTIONS, isQuizCorrect } from '../data/quizzes';
import { PRACTICE_TASKS } from '../data/career';
import { UserProgress } from '../types';
import { RichText } from './RichText';

interface PracticeViewProps {
  progress: UserProgress;
  onAnswerQuiz: (id: string, idx: number) => void;
  onAnswerFillQuiz: (id: string, val: string) => void;
  onResetQuiz: (id: string) => void;
  onToggleCardMastered: (id: string) => void;
  onToggleTask: (id: string) => void;
}

export function PracticeView({
  progress,
  onAnswerQuiz,
  onAnswerFillQuiz,
  onResetQuiz,
  onToggleCardMastered,
  onToggleTask,
}: PracticeViewProps) {
  const [subTab, setSubTab] = useState<'cards' | 'quizzes' | 'projects'>('cards');
  const [moduleFilter, setModuleFilter] = useState<string>('all');
  const [cardIdx, setCardIdx] = useState<number>(0);
  const [flipped, setFlipped] = useState<boolean>(false);
  const [onlyUnmastered, setOnlyUnmastered] = useState<boolean>(false);
  const [fillDrafts, setFillDrafts] = useState<Record<string, string>>({});
  const [openSolutions, setOpenSolutions] = useState<Record<string, boolean>>({});

  const filteredQuizzes = useMemo(
    () =>
      moduleFilter === 'all'
        ? QUIZ_QUESTIONS
        : QUIZ_QUESTIONS.filter((q) => q.moduleId === moduleFilter),
    [moduleFilter]
  );

  const filteredCards = useMemo(() => {
    let list =
      moduleFilter === 'all'
        ? FLASHCARDS
        : FLASHCARDS.filter((c) => c.moduleId === moduleFilter);
    if (onlyUnmastered) {
      list = list.filter((c) => !progress.masteredCards.includes(c.id));
    }
    return list;
  }, [moduleFilter, onlyUnmastered, progress.masteredCards]);

  const safeCardIdx = filteredCards.length > 0 ? cardIdx % filteredCards.length : 0;
  const activeCard = filteredCards[safeCardIdx];

  const correctTotal = QUIZ_QUESTIONS.filter((q) => isQuizCorrect(q, progress)).length;

  return (
    <div className="view-stack">
      <div className="segmented-tabs">
        <button
          type="button"
          className={`seg-btn ${subTab === 'cards' ? 'seg-btn-active' : ''}`}
          onClick={() => setSubTab('cards')}
        >
          <CreditCard size={15} /> Карточки ({progress.masteredCards.length}/{FLASHCARDS.length})
        </button>
        <button
          type="button"
          className={`seg-btn ${subTab === 'quizzes' ? 'seg-btn-active' : ''}`}
          onClick={() => setSubTab('quizzes')}
        >
          <HelpCircle size={15} /> Тесты ({correctTotal}/{QUIZ_QUESTIONS.length})
        </button>
        <button
          type="button"
          className={`seg-btn ${subTab === 'projects' ? 'seg-btn-active' : ''}`}
          onClick={() => setSubTab('projects')}
        >
          <FolderGit2 size={15} /> Кейсы & Портфолио ({progress.solvedTasks.length}/{PRACTICE_TASKS.length})
        </button>
      </div>

      {/* Фильтр по модулям */}
      {subTab !== 'projects' && (
        <div className="pill-scroller">
          <button
            type="button"
            className={`chip-btn ${moduleFilter === 'all' ? 'chip-btn-active' : ''}`}
            onClick={() => {
              setModuleFilter('all');
              setCardIdx(0);
              setFlipped(false);
            }}
          >
            Все модули
          </button>
          {CURRICULUM_MODULES.map((m) => (
            <button
              key={m.id}
              type="button"
              className={`chip-btn ${moduleFilter === m.id ? 'chip-btn-active' : ''}`}
              onClick={() => {
                setModuleFilter(m.id);
                setCardIdx(0);
                setFlipped(false);
              }}
            >
              М{m.id.replace('m', '')}
            </button>
          ))}
        </div>
      )}

      {/* === ФЛЭШ-КАРТОЧКИ (СУПЕР-РЕЖИМ ДЛЯ ТЕЛЕФОНА!) === */}
      {subTab === 'cards' && (
        <section className="card">
          <div className="section-head">
            <div>
              <h2>Быстрые карточки (идеально с телефона)</h2>
              <p className="muted-text">
                Нажми на карточку, чтобы перевернуть и проверить себя. Отмечай выученные карточки!
              </p>
            </div>
            <label className="check-row">
              <input
                type="checkbox"
                checked={onlyUnmastered}
                onChange={(e) => {
                  setOnlyUnmastered(e.target.checked);
                  setCardIdx(0);
                  setFlipped(false);
                }}
              />
              <span>Только невыученные</span>
            </label>
          </div>

          {activeCard ? (
            <div className="flashcard-stage">
              <div className="flashcard-meta">
                <span className="badge badge-amber">{activeCard.category}</span>
                <span className="muted-text">
                  Карточка {safeCardIdx + 1} из {filteredCards.length}
                </span>
              </div>

              <button
                type="button"
                className={`flashcard-surface ${flipped ? 'flashcard-flipped' : ''}`}
                onClick={() => setFlipped((f) => !f)}
              >
                <div className="flashcard-side-label">
                  {flipped ? 'ОТВЕТ (нажми, чтобы вернуть вопрос)' : 'ВОПРОС (нажми, чтобы открыть ответ)'}
                </div>
                <div className="flashcard-text">
                  <RichText text={flipped ? activeCard.back : activeCard.front} />
                </div>
                {flipped && activeCard.codeHint && (
                  <code className="flashcard-code">{activeCard.codeHint}</code>
                )}
              </button>

              <div className="flashcard-controls">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setCardIdx((i) => (i - 1 + filteredCards.length) % filteredCards.length);
                    setFlipped(false);
                  }}
                >
                  ← Назад
                </button>
                <button
                  type="button"
                  className={`btn ${
                    progress.masteredCards.includes(activeCard.id) ? 'btn-success' : 'btn-primary'
                  }`}
                  onClick={() => {
                    onToggleCardMastered(activeCard.id);
                    if (!progress.masteredCards.includes(activeCard.id) && filteredCards.length > 1) {
                      setCardIdx((i) => (i + 1) % filteredCards.length);
                      setFlipped(false);
                    }
                  }}
                >
                  <CheckCircle2 size={16} />
                  {progress.masteredCards.includes(activeCard.id) ? 'Выучено' : 'Знаю уверенно!'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setCardIdx((i) => (i + 1) % filteredCards.length);
                    setFlipped(false);
                  }}
                >
                  Дальше →
                </button>
              </div>
            </div>
          ) : (
            <div className="empty-state">
              <Sparkles size={24} />
              <p>Все карточки в этом фильтре уже выучены!</p>
            </div>
          )}
        </section>
      )}

      {/* === ТЕСТЫ (КВИЗЫ) === */}
      {subTab === 'quizzes' && (
        <div className="quiz-stack">
          {filteredQuizzes.map((q, idx) => {
            const answered =
              q.type === 'fill'
                ? Boolean(progress.fillAnswers[q.id])
                : progress.quizAnswers[q.id] !== undefined;
            const correct = isQuizCorrect(q, progress);
            return (
              <div key={q.id} className="card">
                <div className="tag-row" style={{ marginBottom: 8 }}>
                  <span className="tag-chip">#{idx + 1} · Модуль {q.moduleId.replace('m', '')}</span>
                  <span className={`badge badge-diff-${q.difficulty}`}>{q.difficulty}</span>
                </div>
                <p className="quiz-q-text"><RichText text={q.question} /></p>

                {q.type === 'fill' ? (
                  <div className="fill-row">
                    <input
                      type="text"
                      className="text-input"
                      placeholder={q.placeholder || 'Введи ответ...'}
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
                      <strong>{correct ? 'Верно!' : 'Ошибка.'}</strong> <RichText text={q.explanation} />
                    </div>
                    <button
                      type="button"
                      className="btn-link"
                      onClick={() => onResetQuiz(q.id)}
                    >
                      <RotateCcw size={13} /> Заново
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* === ПРИКЛАДНЫЕ ЗАДАЧИ И 3 ПОРТФОЛИО-ПРОЕКТА === */}
      {subTab === 'projects' && (
        <div className="quiz-stack">
          {PRACTICE_TASKS.map((t) => {
            const done = progress.solvedTasks.includes(t.id);
            const showSol = Boolean(openSolutions[t.id]);
            return (
              <div key={t.id} className={`card ${t.isPortfolioProject ? 'card-portfolio' : ''}`}>
                <div className="section-head">
                  <div>
                    <div className="tag-row">
                      {t.isPortfolioProject && <span className="badge badge-amber">★ В резюме / GitHub</span>}
                      <span className="tag-chip">{t.category}</span>
                      <span className="tag-chip tag-chip-muted">~{t.estimatedHours} ч</span>
                    </div>
                    <h3 style={{ marginTop: 8 }}>{t.title}</h3>
                  </div>
                  <button
                    type="button"
                    className={`btn btn-sm ${done ? 'btn-success' : 'btn-secondary'}`}
                    onClick={() => onToggleTask(t.id)}
                  >
                    {done ? <CheckCircle2 size={15} /> : <Circle size={15} />}
                    {done ? 'Выполнено' : 'Отметить'}
                  </button>
                </div>

                <p className="prose-body"><RichText text={t.statement} /></p>

                <div className="deliverables-box">
                  <strong>Что должно получиться (артефакты):</strong>
                  <ul>
                    {t.deliverables.map((d, i) => (
                      <li key={i}>{d}</li>
                    ))}
                  </ul>
                </div>

                <div className="task-actions-row">
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    onClick={() =>
                      setOpenSolutions((prev) => ({ ...prev, [t.id]: !prev[t.id] }))
                    }
                  >
                    {showSol ? 'Скрыть архитектуру решения' : 'Показать ориентир решения и подсказки'}
                  </button>
                </div>

                {showSol && (
                  <div className="tip-callout" style={{ marginTop: 10 }}>
                    <div>
                      <strong>Подсказки:</strong>
                      <ul style={{ margin: '6px 0 10px 18px' }}>
                        {t.hints.map((h, i) => (
                          <li key={i}>{h}</li>
                        ))}
                      </ul>
                      <strong>Архитектурный ориентир:</strong> {t.solutionOutline}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
