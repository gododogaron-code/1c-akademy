import { useMemo, useState } from 'react';
import { Check, Copy, Play } from 'lucide-react';
import { CodeLang } from '../types';
import { tokenize1C } from '../utils/highlight1c';

interface CodeBlock1CProps {
  code: string;
  lang?: CodeLang;
  onRunInSandbox?: (code: string, lang: 'query' | 'bsl') => void;
  title?: string;
}

const LANG_LABEL: Record<CodeLang, string> = {
  bsl: '1С · BSL',
  query: '1С · Запрос',
  json: 'JSON',
  http: 'HTTP',
};

export function CodeBlock1C({
  code,
  lang = 'bsl',
  onRunInSandbox,
  title,
}: CodeBlock1CProps) {
  const [copied, setCopied] = useState(false);
  const tokens = useMemo(() => tokenize1C(code, lang), [code, lang]);

  const handleCopy = () => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const canRun = onRunInSandbox && (lang === 'query' || lang === 'bsl');

  return (
    <div className="code-block-wrap">
      <div className="code-block-header">
        <span className="code-lang-badge">{title || LANG_LABEL[lang]}</span>
        <div className="code-block-actions">
          {canRun && (
            <button
              type="button"
              className="btn-inline-code btn-inline-run"
              onClick={() => onRunInSandbox(code, lang)}
            >
              <Play size={12} /> Открыть в тренажёре
            </button>
          )}
          <button type="button" className="btn-inline-code" onClick={handleCopy}>
            {copied ? <Check size={12} /> : <Copy size={12} />}
            {copied ? 'Скопировано' : 'Копировать'}
          </button>
        </div>
      </div>
      <pre className="code-block-pre">
        <code>
          {tokens.map((tok, idx) =>
            tok.cls ? (
              <span key={idx} className={tok.cls}>
                {tok.text}
              </span>
            ) : (
              tok.text
            )
          )}
        </code>
      </pre>
    </div>
  );
}
