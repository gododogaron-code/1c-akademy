import {
  BookOpen,
  Briefcase,
  Cpu,
  GraduationCap,
  LayoutDashboard,
  Lock,
  Moon,
  Smartphone,
  Sun,
  Terminal,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { TabId } from '../types';

interface NavigationProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  overallPercent: number;
  completedLessons: number;
  totalLessons: number;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenPhoneModal: () => void;
  onOpenSecurityModal?: () => void;
  showSecurityBtn?: boolean;
  serverSynced: boolean;
}

const NAV_ITEMS: { id: TabId; label: string; shortLabel: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Дашборд', shortLabel: 'Главная', icon: LayoutDashboard },
  { id: 'curriculum', label: 'Учебный план (12 мод.)', shortLabel: 'Курс', icon: BookOpen },
  { id: 'trainer', label: 'Тренажёр Запросов & BSL', shortLabel: 'Тренажёр', icon: Terminal },
  { id: 'simulators', label: 'Симуляторы: REST, СКД, Agile', shortLabel: 'Симуляторы', icon: Cpu },
  { id: 'practice', label: 'Тесты, Карточки & Проекты', shortLabel: 'Практика', icon: GraduationCap },
  { id: 'career', label: 'Вакансия & Собеседование', shortLabel: 'Карьера', icon: Briefcase },
];

export function Navigation({
  activeTab,
  onSelectTab,
  overallPercent,
  completedLessons,
  totalLessons,
  theme,
  onToggleTheme,
  onOpenPhoneModal,
  onOpenSecurityModal,
  showSecurityBtn,
  serverSynced,
}: NavigationProps) {
  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="sidebar">
        <div className="sidebar-brand">
          <div className="brand-mark">1С</div>
          <div>
            <div className="brand-title">1С:E-Com Academy</div>
            <div className="brand-sub">8.3 · Интеграции · Доставка</div>
          </div>
        </div>

        <div className="sidebar-progress-box">
          <div className="sidebar-progress-row">
            <span>Готовность к офферу</span>
            <strong>{overallPercent}%</strong>
          </div>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${overallPercent}%` }} />
          </div>
          <div className="sidebar-progress-meta">
            <span>
              Уроков: {completedLessons}/{totalLessons}
            </span>
            <span className={`sync-pill ${serverSynced ? 'sync-ok' : 'sync-ok'}`}>
              {serverSynced ? <Wifi size={11} /> : <WifiOff size={11} />}
              {serverSynced ? 'Сервер' : 'Автономно'}
            </span>
          </div>
        </div>

        <nav className="sidebar-nav">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-btn ${active ? 'nav-btn-active' : ''}`}
                onClick={() => onSelectTab(item.id)}
              >
                <Icon size={18} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <button type="button" className="btn btn-phone-qr" onClick={onOpenPhoneModal}>
            <Smartphone size={16} /> Открыть на телефоне (QR)
          </button>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="btn btn-secondary btn-full" onClick={onToggleTheme}>
              {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
              {theme === 'light' ? 'Тёмная' : 'Светлая'}
            </button>
            {showSecurityBtn && onOpenSecurityModal && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={onOpenSecurityModal}
                title="PIN-код и выход"
                aria-label="Безопасность и выход"
              >
                <Lock size={15} />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="mobile-header">
        <div className="mobile-brand" onClick={() => onSelectTab('dashboard')}>
          <span className="brand-mark brand-mark-sm">1С</span>
          <div>
            <div className="mobile-brand-title">1С:E-Com Academy</div>
            <div className="mobile-brand-sub">Готовность: {overallPercent}%</div>
          </div>
        </div>
        <div className="mobile-header-actions">
          {showSecurityBtn && onOpenSecurityModal && (
            <button
              type="button"
              className="btn-icon"
              onClick={onOpenSecurityModal}
              aria-label="PIN-код и выход"
            >
              <Lock size={17} />
            </button>
          )}
          <button
            type="button"
            className="btn-icon"
            onClick={onOpenPhoneModal}
            aria-label="QR код телефона"
            title="QR для другого устройства"
          >
            <Smartphone size={18} />
          </button>
          <button
            type="button"
            className="btn-icon"
            onClick={onToggleTheme}
            aria-label="Переключить тему"
          >
            {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
          </button>
        </div>
      </header>

      {/* Mobile Bottom Tab Bar */}
      <nav className="mobile-bottom-nav" aria-label="Основная навигация">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`mobile-tab-btn ${active ? 'mobile-tab-active' : ''}`}
              onClick={() => onSelectTab(item.id)}
            >
              <Icon size={20} />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
