import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Globe, RefreshCw, Share2, Smartphone, Wifi, X } from 'lucide-react';
import { detectBackendServer } from '../engines/runtimeApi';
import { buildCompactSyncUrl } from '../hooks/useProgress';
import { UserProgress } from '../types';

interface NetworkInfo {
  isCloud?: boolean;
  port: number;
  localUrl: string;
  lanUrls: string[];
  primaryMobileUrl: string;
  hostname: string;
}

interface PhoneConnectModalProps {
  isOpen: boolean;
  onClose: () => void;
  progress: UserProgress;
}

function isBrowserPublicOrigin(): boolean {
  const host = window.location.hostname;
  if (!host) return false;
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.startsWith('192.168.') ||
    host.startsWith('10.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  ) {
    return false;
  }
  return true;
}

export function PhoneConnectCard({
  compact = false,
  progress,
}: {
  compact?: boolean;
  progress?: UserProgress;
}) {
  const [info, setInfo] = useState<NetworkInfo | null>(null);
  const [qrMode, setQrMode] = useState<'open' | 'sync'>('open');
  const [qrSvg, setQrSvg] = useState<string>('');
  const [selectedUrl, setSelectedUrl] = useState<string>(() =>
    isBrowserPublicOrigin() ? `${window.location.origin}${window.location.pathname}` : ''
  );
  const [copied, setCopied] = useState(false);

  const cloudMode = Boolean(info?.isCloud) || isBrowserPublicOrigin();

  const loadInfo = async () => {
    const publicOrigin = isBrowserPublicOrigin();
    if (publicOrigin) {
      setSelectedUrl(`${window.location.origin}${window.location.pathname}`);
    }
    const hasBackend = await detectBackendServer();
    if (!hasBackend) return;
    try {
      const r = await fetch('/api/network-info', { cache: 'no-store' });
      if (!r.ok) return;
      const data: NetworkInfo = await r.json();
      setInfo(data);
      if (data.isCloud || publicOrigin) {
        setSelectedUrl(`${window.location.origin}${window.location.pathname}`);
      } else {
        setSelectedUrl(data.primaryMobileUrl);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadInfo();
  }, []);

  const activeQrUrl =
    qrMode === 'sync' && progress ? buildCompactSyncUrl(progress) : selectedUrl;

  useEffect(() => {
    if (!activeQrUrl) return;
    // Если ссылка синхронизации слишком длинная для QR (>1400 символов), кодируем обычную ссылку, а копировать даём полную
    const qrPayload = activeQrUrl.length <= 1400 ? activeQrUrl : selectedUrl;
    QRCode.toString(qrPayload, {
      type: 'svg',
      margin: 1,
      width: compact ? 136 : 180,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then(setQrSvg)
      .catch(() => setQrSvg(''));
  }, [activeQrUrl, selectedUrl, compact]);

  const handleCopy = () => {
    if (!activeQrUrl) return;
    navigator.clipboard?.writeText(activeQrUrl).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  if (!selectedUrl) return null;

  return (
    <div className={`phone-card ${compact ? 'phone-card-compact' : ''}`}>
      <div className="phone-card-body">
        <div className="phone-qr-box" aria-label="QR-код для телефона">
          {qrSvg ? (
            <div dangerouslySetInnerHTML={{ __html: qrSvg }} />
          ) : (
            <div className="muted-text">QR...</div>
          )}
        </div>
        <div className="phone-card-info">
          <div className="phone-card-title">
            {cloudMode ? <Globe size={16} /> : <Wifi size={16} />}
            {cloudMode
              ? 'Доступ с любого телефона и ПК (4G / Wi-Fi / Офлайн)'
              : 'Занимайся с телефона по Wi-Fi'}
          </div>
          <p className="phone-card-desc">
            {qrMode === 'sync'
              ? 'Отсканируй этот QR камерой телефона (или отправь ссылку себе в Telegram) — прогресс с этого устройства автоматически перенесётся и объединится!'
              : cloudMode
                ? 'Платформа работает полностью в браузере (включая движок запросов 1С, BSL и REST API). Открой на любом устройстве и добавь на экран Домой!'
                : 'Отсканируй QR-код камерой телефона в той же сети Wi-Fi.'}
          </p>

          {progress && (
            <div className="phone-ip-switcher" style={{ marginBottom: 8, marginTop: 0 }}>
              <button
                type="button"
                className={`chip-btn ${qrMode === 'open' ? 'chip-btn-active' : ''}`}
                onClick={() => setQrMode('open')}
              >
                <Smartphone size={13} /> Открыть сайт
              </button>
              <button
                type="button"
                className={`chip-btn ${qrMode === 'sync' ? 'chip-btn-active' : ''}`}
                onClick={() => setQrMode('sync')}
              >
                <Share2 size={13} /> Перенести прогресс (QR / ссылка)
              </button>
            </div>
          )}

          <div className="phone-url-row">
            <code className="phone-url-code">
              {activeQrUrl.length > 56 ? `${activeQrUrl.slice(0, 56)}…` : activeQrUrl}
            </code>
            <button type="button" className="btn btn-sm btn-secondary" onClick={handleCopy}>
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? 'Скопировано' : 'Копировать'}
            </button>
            {!cloudMode && qrMode === 'open' && (
              <button type="button" className="btn btn-sm btn-ghost" onClick={loadInfo} title="Обновить IP">
                <RefreshCw size={14} />
              </button>
            )}
          </div>

          {!cloudMode && qrMode === 'open' && info && info.lanUrls.length > 1 && (
            <div className="phone-ip-switcher">
              <span className="muted-text">Другие адаптеры:</span>
              {info.lanUrls.map((u) => (
                <button
                  key={u}
                  type="button"
                  className={`chip-btn ${u === selectedUrl ? 'chip-btn-active' : ''}`}
                  onClick={() => setSelectedUrl(u)}
                >
                  {u.replace('http://', '')}
                </button>
              ))}
            </div>
          )}

          {!compact && (
            <ul className="phone-tips-list">
              <li>
                На iPhone/Android нажми <strong>«Поделиться → На экран Домой»</strong> — откроется на весь экран как приложение (PWA).
              </li>
              <li>
                Чтобы перенести прогресс между ПК и телефоном без регистрации — переключи режим выше на <strong>«Перенести прогресс»</strong> и отсканируй QR-код.
              </li>
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

export function PhoneConnectModal({ isOpen, onClose, progress }: PhoneConnectModalProps) {
  if (!isOpen) return null;
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>
            <Smartphone size={18} /> Доступ с телефона и перенос прогресса
          </h3>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Закрыть">
            <X size={18} />
          </button>
        </div>
        <PhoneConnectCard progress={progress} />
      </div>
    </div>
  );
}
