'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { ArrowRight, MessagesSquare, Search, Shield } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { Logo } from './ui';

export function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const { login, register } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const [form, setForm] = useState({ email: '', username: '', name: '', password: '' });
  const [error, setError] = useState(params.get('banned') ? 'Your session was ended by a moderator.' : '');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      if (mode === 'login') await login(form.email, form.password);
      else await register({ email: form.email, username: form.username, password: form.password, name: form.name || undefined });
      router.push(params.get('next') ?? '/');
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden overflow-hidden border-r border-line/[0.06] p-12 lg:flex lg:flex-col">
        <div className="absolute -left-32 top-20 h-[420px] w-[420px] rounded-full bg-ember/25 blur-[120px]" />
        <div className="absolute bottom-0 right-0 h-[300px] w-[300px] rounded-full bg-flame/10 blur-[100px]" />
        <Logo />
        <div className="relative mt-auto max-w-lg">
          <h1 className="font-display text-5xl font-bold leading-[1.05] tracking-tight">
            Where your community <span className="bg-gradient-to-r from-flame to-ember bg-clip-text text-transparent">gathers.</span>
          </h1>
          <p className="mt-5 text-lg text-muted">Deep threads for the questions that matter. Live chat for everything in between.</p>
          <div className="mt-10 grid gap-3">
            {[
              [MessagesSquare, 'Channels, DMs, presence & typing — in real time'],
              [Search, 'Instant search across every thread and reply'],
              [Shield, 'Built-in moderation with auto-flagging'],
            ].map(([Icon, text], i) => {
              const I = Icon as typeof Search;
              return <div key={i} className="flex items-center gap-3 text-sm text-ink/80"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-ember/10 text-flame"><I className="h-4 w-4" /></span>{text as string}</div>;
            })}
          </div>
        </div>
      </section>

      <section className="flex items-center justify-center p-6">
        <form onSubmit={submit} className="w-full max-w-sm space-y-5">
          <div className="lg:hidden"><Logo /></div>
          <div>
            <h2 className="font-display text-3xl font-bold tracking-tight">{mode === 'login' ? 'Welcome back' : 'Create your account'}</h2>
            <p className="mt-1.5 text-sm text-muted">{mode === 'login' ? 'Sign in to pick up where you left off.' : 'It takes ten seconds. No credit card, ever.'}</p>
          </div>
          {error && <div className="rounded-xl border border-bad/30 bg-bad/10 px-3.5 py-2.5 text-sm text-bad">{error}</div>}
          <label className="block space-y-1.5"><span className="text-xs font-medium text-muted">{mode === 'login' ? 'Email or username' : 'Email'}</span>
            <input className="input" value={form.email} onChange={set('email')} type={mode === 'login' ? 'text' : 'email'} autoComplete="username" required />
          </label>
          {mode === 'register' && (
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1.5"><span className="text-xs font-medium text-muted">Username</span>
                <input className="input" value={form.username} onChange={set('username')} pattern="[A-Za-z0-9_]{3,24}" required />
              </label>
              <label className="block space-y-1.5"><span className="text-xs font-medium text-muted">Display name</span>
                <input className="input" value={form.name} onChange={set('name')} />
              </label>
            </div>
          )}
          <label className="block space-y-1.5"><span className="text-xs font-medium text-muted">Password</span>
            <input className="input" value={form.password} onChange={set('password')} type="password" minLength={mode === 'register' ? 8 : 1} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required />
          </label>
          <button disabled={busy} className="btn-primary w-full py-3">{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}<ArrowRight className="h-4 w-4" /></button>
          <p className="text-center text-sm text-muted">
            {mode === 'login' ? <>New here? <Link href="/register" className="text-flame hover:underline">Create an account</Link></> : <>Already a member? <Link href="/login" className="text-flame hover:underline">Sign in</Link></>}
          </p>
          {mode === 'login' && <p className="rounded-xl border border-line/[0.07] bg-line/[0.02] p-3 text-center text-xs text-muted">Demo: <span className="font-mono text-ink/80">ava@hearth.dev</span> / <span className="font-mono text-ink/80">password123</span></p>}
        </form>
      </section>
    </div>
  );
}
