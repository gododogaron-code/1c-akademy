import { useState } from 'react';
import {
  ArrowRight,
  Briefcase,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  MessageCircleQuestion,
  ShieldAlert,
} from 'lucide-react';
import { INTERVIEW_QUESTIONS, VACANCY_REQUIREMENTS } from '../data/career';
import { UserProgress } from '../types';
import { RichText } from './RichText';

interface CareerViewProps {
  progress: UserProgress;
  onToggleVacancyItem: (id: string) => void;
  onToggleInterviewMastered: (id: string) => void;
  onOpenModule: (moduleId: string) => void;
}

export function CareerView({
  progress,
  onToggleVacancyItem,
  onToggleInterviewMastered,
  onOpenModule,
}: CareerViewProps) {
  const [subTab, setSubTab] = useState<'vacancy' | 'interview'>('vacancy');
  const [openIq, setOpenIq] = useState<Record<string, boolean>>({});
  const [catFilter, setCatFilter] = useState<string>('ALL');

  const categories = ['ALL', ...Array.from(new Set(INTERVIEW_QUESTIONS.map((q) => q.category)))];
  const visibleQuestions =
    catFilter === 'ALL'
      ? INTERVIEW_QUESTIONS
      : INTERVIEW_QUESTIONS.filter((q) => q.category === catFilter);

  const taskReqs = VACANCY_REQUIREMENTS.filter((r) => r.group === 'tasks');
  const expReqs = VACANCY_REQUIREMENTS.filter((r) => r.group === 'expectations');

  return (
    <div className="view-stack">
      <div className="segmented-tabs">
        <button
          type="button"
          className={`seg-btn ${subTab === 'vacancy' ? 'seg-btn-active' : ''}`}
          onClick={() => setSubTab('vacancy')}
        >
          <Briefcase size={15} /> Требования вакансии ({progress.checkedVacancyItems.length}/{VACANCY_REQUIREMENTS.length})
        </button>
        <button
          type="button"
          className={`seg-btn ${subTab === 'interview' ? 'seg-btn-active' : ''}`}
          onClick={() => setSubTab('interview')}
        >
          <MessageCircleQuestion size={15} /> Собеседование 1С ({progress.masteredInterviews.length}/{INTERVIEW_QUESTIONS.length})
        </button>
      </div>

      {subTab === 'vacancy' && (
        <>
          <section className="card">
            <h2>Чем предстоит заниматься (из вашей вакансии)</h2>
            <p className="muted-text">
              Отмечай пункты, в которых уже чувствуешь уверенность, или переходи сразу к нужному модулю курса.
            </p>
            <div className="vacancy-list">
              {taskReqs.map((req) => {
                const checked = progress.checkedVacancyItems.includes(req.id);
                return (
                  <div key={req.id} className={`vacancy-row ${checked ? 'vacancy-row-done' : ''}`}>
                    <button
                      type="button"
                      className="vacancy-check-btn"
                      onClick={() => onToggleVacancyItem(req.id)}
                    >
                      {checked ? (
                        <CheckCircle2 size={20} className="icon-green" />
                      ) : (
                        <Circle size={20} />
                      )}
                      <div>
                        <div className="vacancy-text">{req.text}</div>
                        <div className="muted-text">{req.drillCountHint}</div>
                      </div>
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-secondary"
                      onClick={() => onOpenModule(req.moduleIds[0])}
                    >
                      К модулю <ArrowRight size={13} />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="card">
            <h2>Мы ожидаем, что вы (требования к кандидату)</h2>
            <div className="vacancy-list">
              {expReqs.map((req) => {
                const checked = progress.checkedVacancyItems.includes(req.id);
                return (
                  <div key={req.id} className={`vacancy-row ${checked ? 'vacancy-row-done' : ''}`}>
                    <button
                      type="button"
                      className="vacancy-check-btn"
                      onClick={() => onToggleVacancyItem(req.id)}
                    >
                      {checked ? (
                        <CheckCircle2 size={20} className="icon-green" />
                      ) : (
                        <Circle size={20} />
                      )}
                      <div>
                        <div className="vacancy-text">{req.text}</div>
                        <div className="muted-text">{req.drillCountHint}</div>
                      </div>
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-secondary"
                      onClick={() => onOpenModule(req.moduleIds[0])}
                    >
                      К модулю <ArrowRight size={13} />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="card card-muted">
            <h3>План подготовки за 7 дней до собеседования</h3>
            <ol className="worked-steps">
              <li>Прорешай заново без подсказок задачи №4, №6, №8, №11 и №12 в Тренажёре Запросов 1С.</li>
              <li>Уверенно объясняй вслух: управляемые блокировки против оверселлинга, Transactional Outbox, Idempotency-Key и 2 чека 54-ФЗ для весовых товаров.</li>
              <li>Повтори на телефоне все 36 флэш-карточек и пройди все 3 сценария Grooming-симулятора.</li>
              <li>Оформи на GitHub хотя бы Портфолио-проект №1 (OpenAPI + HTTP-сервис 1С) — его можно показать прямо на экране интервьюеру!</li>
            </ol>
          </section>
        </>
      )}

      {subTab === 'interview' && (
        <>
          <div className="pill-scroller">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`chip-btn ${catFilter === cat ? 'chip-btn-active' : ''}`}
                onClick={() => setCatFilter(cat)}
              >
                {cat === 'ALL' ? 'Все темы' : cat}
              </button>
            ))}
          </div>

          <div className="quiz-stack">
            {visibleQuestions.map((iq) => {
              const open = Boolean(openIq[iq.id]);
              const mastered = progress.masteredInterviews.includes(iq.id);
              return (
                <div key={iq.id} className={`card ${mastered ? 'card-mastered' : ''}`}>
                  <div className="interview-head">
                    <div className="tag-row">
                      <span className="tag-chip">{iq.category}</span>
                      <span className={`badge badge-diff-${iq.difficulty}`}>{iq.difficulty}</span>
                    </div>
                    <button
                      type="button"
                      className={`btn btn-sm ${mastered ? 'btn-success' : 'btn-secondary'}`}
                      onClick={() => onToggleInterviewMastered(iq.id)}
                    >
                      {mastered ? <CheckCircle2 size={14} /> : <Circle size={14} />}
                      {mastered ? 'Отработано' : 'Отметить'}
                    </button>
                  </div>

                  <button
                    type="button"
                    className="interview-q-trigger"
                    onClick={() => setOpenIq((prev) => ({ ...prev, [iq.id]: !prev[iq.id] }))}
                  >
                    <span><RichText text={iq.question} /></span>
                    {open ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                  </button>

                  {open && (
                    <div className="interview-answer-wrap">
                      <div className="interview-answer">
                        <strong>Ответ уровня Middle+:</strong>
                        <p><RichText text={iq.idealAnswer} /></p>
                      </div>
                      <div className="interview-trap">
                        <ShieldAlert size={16} />
                        <div>
                          <strong>Каверзный доп. вопрос интервьюера:</strong> <RichText text={iq.followUpTrap} />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
