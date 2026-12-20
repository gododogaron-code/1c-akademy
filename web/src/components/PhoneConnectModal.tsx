import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Globe, RefreshCw, Smartphone, Wifi, X } from 'lucide-react';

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

export function PhoneConnectCard({ compact = false }: { compact?: boolean }) {
  const [info, setInfo] = useState<NetworkInfo | null>(null);
  const [qrSvg, setQrSvg] = useState<string>('');
  const [selectedUrl, setSelectedUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const cloudMode = Boolean(info?.isCloud) || isBrowserPublicOrigin();

  const loadInfo = () => {
    if (isBrowserPublicOrigin()) {
      setSelectedUrl(window.location.origin);
    }
    fetch('/api/network-info', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: NetworkInfo | null) => {
        if (!data) return;
        setInfo(data);
        if (data.isCloud || isBrowserPublicOrigin()) {
          setSelectedUrl(window.location.origin);
        } else {
          setSelectedUrl(data.primaryMobileUrl);
        }
      })
      .catch(() => {
        if (isBrowserPublicOrigin()) {
          setSelectedUrl(window.location.origin);
        }
      });
  };

  useEffect(() => {
    loadInfo();
  }, []);

  useEffect(() => {
    if (!selectedUrl) return;
    QRCode.toString(selectedUrl, {
      type: 'svg',
      margin: 1,
      width: compact ? 136 : 180,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then(setQrSvg)
      .catch(() => setQrSvg(''));
  }, [selectedUrl, compact]);

  const handleCopy = () => {
    if (!selectedUrl) return;
    navigator.clipboard?.writeText(selectedUrl).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  if (!selectedUrl) {
    return (
      <div className="phone-card">
        <div className="phone-card-title">
          <Smartphone size={18} /> Подключение с других устройств
        </div>
        <p className="muted-text">
          Запусти платформу локально или разверни на Amvera — здесь появится QR-код для мгновенного входа с телефона.
        </p>
      </div>
    );
  }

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
              ? 'Облачный доступ с любого устройства (4G / Wi-Fi)'
              : 'Занимайся с телефона по Wi-Fi'}
          </div>
          <p className="phone-card-desc">
            {cloudMode
              ? 'Отсканируй QR-код камерой телефона или открой ссылку на планшете / рабочем ПК. Введи свой PIN один раз — весь прогресс синхронизируется 24/7!'
              : 'Отсканируй QR-код камерой телефона в той же сети Wi-Fi. А чтобы работало из любой точки мира и по 4G — задеплой готовый 1c-ecom-deploy-amvera.zip на Amvera!'}
          </p>

          <div className="phone-url-row">
            <code className="phone-url-code">{selectedUrl}</code>
            <button type="button" className="btn btn-sm btn-secondary" onClick={handleCopy}>
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? 'Ок' : 'Копировать'}
            </button>
            {!cloudMode && (
              <button type="button" className="btn btn-sm btn-ghost" onClick={loadInfo} title="Обновить IP">
                <RefreshCw size={14} />
              </button>
            )}
          </div>

          {!cloudMode && info && info.lanUrls.length > 1 && (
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
              {!cloudMode && (
                <li>
                  Если телефон в домашнем Wi-Fi не открывает адрес, запусти 1 раз <code>open-firewall-for-phone.bat</code> в папке проекта (порт <code>{info?.port ?? 8785}</code>).
                </li>
              )}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

export function PhoneConnectModal({ isOpen, onClose }: PhoneConnectModalProps) {
  if (!isOpen) return null;
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>
            <Smartphone size={18} /> Доступ с телефона и других устройств
          </h3>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Закрыть">
            <X size={18} />
          </button>
        </div>
        <PhoneConnectCard />
      </div>
    </div>
  );
}
