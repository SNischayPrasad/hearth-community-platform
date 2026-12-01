'use client';
import clsx from 'clsx';
import { Bold, Code, Image as ImageIcon, Italic, Link2, List, Loader2, Quote } from 'lucide-react';
import { useRef, useState } from 'react';
import { api } from '@/lib/api';
import { Markdown } from './Markdown';

/** Markdown editor with toolbar, Write/Preview tabs and drag-free image upload. */
export function Composer({ value, onChange, placeholder, minRows = 6, autoFocus }: {
  value: string; onChange: (v: string) => void; placeholder?: string; minRows?: number; autoFocus?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<'write' | 'preview'>('write');
  const [uploading, setUploading] = useState(false);

  function wrap(before: string, after = before, fallback = 'text') {
    const el = ref.current; if (!el) return;
    const { selectionStart: s, selectionEnd: e } = el;
    const sel = value.slice(s, e) || fallback;
    onChange(value.slice(0, s) + before + sel + after + value.slice(e));
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(s + before.length, s + before.length + sel.length); });
  }
  function prefix(p: string) {
    const el = ref.current; if (!el) return;
    const s = value.lastIndexOf('\n', el.selectionStart - 1) + 1;
    onChange(value.slice(0, s) + p + value.slice(s));
  }
  async function upload(f: File) {
    setUploading(true);
    try {
      const r = await api.upload(f);
      onChange(`${value}${value.endsWith('\n') || !value ? '' : '\n'}${r.isImage ? '!' : ''}[${r.name}](${r.url})\n`);
    } catch (e) { alert((e as Error).message); }
    finally { setUploading(false); }
  }

  const tools = [
    { icon: Bold, run: () => wrap('**'), label: 'Bold' },
    { icon: Italic, run: () => wrap('_'), label: 'Italic' },
    { icon: Code, run: () => wrap('`'), label: 'Code' },
    { icon: Link2, run: () => wrap('[', '](https://)', 'link'), label: 'Link' },
    { icon: Quote, run: () => prefix('> '), label: 'Quote' },
    { icon: List, run: () => prefix('- '), label: 'List' },
  ];

  return (
    <div className="overflow-hidden rounded-xl border border-line/10 bg-bg/50 focus-within:border-ember/50 focus-within:ring-4 focus-within:ring-ember/10">
      <div className="flex items-center gap-1 border-b border-line/[0.07] px-2 py-1.5">
        {(['write', 'preview'] as const).map((t) => (
          <button type="button" key={t} onClick={() => setTab(t)}
            className={clsx('rounded-lg px-2.5 py-1 text-xs font-medium capitalize', tab === t ? 'bg-line/[0.07] text-ink' : 'text-muted hover:text-ink')}>{t}</button>
        ))}
        <span className="mx-1 h-4 w-px bg-line/10" />
        {tab === 'write' && tools.map(({ icon: I, run, label }) => (
          <button type="button" key={label} title={label} onClick={run} className="rounded-lg p-1.5 text-muted hover:bg-line/[0.06] hover:text-ink"><I className="h-4 w-4" /></button>
        ))}
        {tab === 'write' && (
          <button type="button" title="Upload image or file" onClick={() => file.current?.click()} className="rounded-lg p-1.5 text-muted hover:bg-line/[0.06] hover:text-ink">
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageIcon className="h-4 w-4" />}
          </button>
        )}
        <span className="ml-auto pr-1 text-[11px] text-muted/60">Markdown supported</span>
        <input ref={file} type="file" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
      </div>
      {tab === 'write' ? (
        <textarea ref={ref} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoFocus={autoFocus}
          rows={minRows} className="block w-full resize-y bg-transparent px-4 py-3 font-mono text-[13.5px] leading-6 text-ink outline-none placeholder:font-sans placeholder:text-muted/60"
          onPaste={(e) => { const f = e.clipboardData.files?.[0]; if (f) { e.preventDefault(); upload(f); } }} />
      ) : (
        <div className="min-h-[140px] px-4 py-3">{value.trim() ? <Markdown>{value}</Markdown> : <p className="text-sm text-muted">Nothing to preview.</p>}</div>
      )}
    </div>
  );
}
