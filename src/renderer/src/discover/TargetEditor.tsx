/** The box of scan targets: each target a chip, with the ones that are not valid or too large marked. */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { X } from 'lucide-react';
import { useStore } from '../store';
import { useI18n } from '../i18n';
import { splitTokens } from './targets';

export function TargetEditor({ disabled }: { disabled: boolean }) {
  const { t: tr } = useI18n();
  const targets = useStore((s) => s.settings.targets);
  const setSettings = useStore((s) => s.setSettings);
  const [draft, setDraft] = useState('');
  const [invalid, setInvalid] = useState<Set<string>>(new Set());
  const [oversized, setOversized] = useState<Set<string>>(new Set());
  const inputRef = useRef<HTMLInputElement>(null);
  const tokens = useMemo(() => splitTokens(targets), [targets]);

  useEffect(() => {
    let alive = true;
    void Promise.all(
      tokens.map(async (t) => {
        const r = await window.api.scan.parseTargets(t);
        return [t, r.errors.length > 0, r.tooLarge] as const;
      }),
    ).then((rows) => {
      if (!alive) return;
      setInvalid(new Set(rows.filter(([, bad]) => bad).map(([t]) => t)));
      setOversized(new Set(rows.filter(([, , big]) => big).map(([t]) => t)));
    });
    return () => {
      alive = false;
    };
  }, [tokens]);

  const commit = (text: string) => {
    const add = splitTokens(text).filter((t) => !tokens.includes(t));
    if (add.length) setSettings({ targets: [...tokens, ...add].join('; ') });
    setDraft('');
  };
  const remove = (t: string) => setSettings({ targets: tokens.filter((x) => x !== t).join('; ') });
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (['Enter', ',', ';', ' '].includes(e.key)) {
      e.preventDefault();
      if (draft.trim()) commit(draft);
    } else if (e.key === 'Backspace' && !draft && tokens.length) {
      remove(tokens[tokens.length - 1] as string);
    }
  };

  return (
    <div className="box" onClick={() => inputRef.current?.focus()}>
      {tokens.map((t) => (
        <span key={t} className={`tchip ${invalid.has(t) || oversized.has(t) ? 'bad' : ''}`} title={invalid.has(t) ? tr('disc.targetInvalid') : oversized.has(t) ? tr('disc.targetTooLarge') : undefined}>
          {t}
          {!disabled && (
            <button aria-label={`${t}`} onClick={() => remove(t)}>
              <X className="icon" />
            </button>
          )}
        </span>
      ))}
      <input
        ref={inputRef}
        value={draft}
        disabled={disabled}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={onKey}
        onBlur={() => draft.trim() && commit(draft)}
        onPaste={(e) => {
          e.preventDefault();
          commit(e.clipboardData.getData('text'));
        }}
        placeholder={tokens.length ? tr('disc.targetPlaceholderAdd') : tr('disc.targetPlaceholder')}
        aria-label={tr('disc.targetLabel')}
        spellCheck={false}
      />
    </div>
  );
}
