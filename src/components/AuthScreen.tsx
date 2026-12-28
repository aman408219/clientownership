import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
  User,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { api, ApiError, setAuthToken } from '../api';
import type { PublicUser, RegistrySettings } from '../types';

const SPARKLE_PARTICLES: Array<{
  id: number;
  x: string;
  y: string;
  size: number;
  scale: number;
  rotate: string;
  delay: number;
  color: string;
  kind: 'star' | 'dot';
  left: string;
  top: string;
}> = [
  { id: 1, x: '-42px', y: '-38px', size: 13, scale: 1.15, rotate: '120deg', delay: 0, color: '#0F766E', kind: 'star', left: '16%', top: '30%' },
  { id: 2, x: '-26px', y: '-48px', size: 11, scale: 1, rotate: '-95deg', delay: 20, color: '#14B8A6', kind: 'star', left: '28%', top: '18%' },
  { id: 3, x: '-14px', y: '-54px', size: 7, scale: 0.95, rotate: '60deg', delay: 40, color: '#38BDF8', kind: 'dot', left: '39%', top: '14%' },
  { id: 4, x: '0px', y: '-56px', size: 14, scale: 1.2, rotate: '140deg', delay: 10, color: '#10B981', kind: 'star', left: '50%', top: '10%' },
  { id: 5, x: '16px', y: '-52px', size: 10, scale: 1.05, rotate: '-110deg', delay: 30, color: '#0EA5E9', kind: 'star', left: '61%', top: '14%' },
  { id: 6, x: '28px', y: '-46px', size: 7, scale: 1, rotate: '45deg', delay: 15, color: '#14B8A6', kind: 'dot', left: '72%', top: '18%' },
  { id: 7, x: '42px', y: '-36px', size: 13, scale: 1.1, rotate: '130deg', delay: 25, color: '#0F766E', kind: 'star', left: '84%', top: '30%' },
  { id: 8, x: '-44px', y: '24px', size: 7, scale: 1, rotate: '-70deg', delay: 30, color: '#0EA5E9', kind: 'dot', left: '14%', top: '70%' },
  { id: 9, x: '-28px', y: '44px', size: 12, scale: 1.05, rotate: '100deg', delay: 15, color: '#10B981', kind: 'star', left: '26%', top: '82%' },
  { id: 10, x: '-12px', y: '48px', size: 7, scale: 0.95, rotate: '-85deg', delay: 40, color: '#334155', kind: 'dot', left: '40%', top: '88%' },
  { id: 11, x: '14px', y: '48px', size: 12, scale: 1.1, rotate: '90deg', delay: 5, color: '#14B8A6', kind: 'star', left: '60%', top: '86%' },
  { id: 12, x: '30px', y: '42px', size: 7, scale: 1, rotate: '-60deg', delay: 30, color: '#10B981', kind: 'dot', left: '74%', top: '82%' },
  { id: 13, x: '44px', y: '24px', size: 12, scale: 1.05, rotate: '115deg', delay: 20, color: '#0EA5E9', kind: 'star', left: '86%', top: '70%' },
  { id: 14, x: '0px', y: '52px', size: 11, scale: 1, rotate: '-135deg', delay: 25, color: '#0F766E', kind: 'star', left: '50%', top: '90%' },
];

interface AuthScreenProps {
  setupRequired: boolean;
  initialCompanyName: string;
  onAuthenticated: (user: PublicUser, settings: RegistrySettings) => void;
}

export function AuthScreen({
  setupRequired,
  initialCompanyName,
  onAuthenticated,
}: AuthScreenProps) {
  const [mode, setMode] = useState<'setup' | 'login'>(setupRequired ? 'setup' : 'login');

  // Login state
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Setup state
  const [companyName, setCompanyName] = useState(initialCompanyName || 'Emperium Properties');
  const [adminName, setAdminName] = useState('Aarav Mehta');
  const [adminLoginId, setAdminLoginId] = useState('admin');
  const [adminEmail, setAdminEmail] = useState('admin@emperium.local');
  const [adminPassword, setAdminPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [seedSample, setSeedSample] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [signInSuccess, setSignInSuccess] = useState(false);
  const successTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (successTimerRef.current !== null) {
        window.clearTimeout(successTimerRef.current);
      }
    };
  }, []);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await api.login(loginId.trim(), password);
      setAuthToken(res.token);
      setSubmitting(false);
      setSignInSuccess(true);
      toast.success(`Welcome back, ${res.user.name}!`);
      successTimerRef.current = window.setTimeout(() => {
        onAuthenticated(res.user, res.settings);
      }, 680);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Unable to sign in.');
      setSubmitting(false);
    }
  }

  async function handleSetup(e: React.FormEvent) {
    e.preventDefault();
    if (adminPassword.length < 8) {
      toast.error('Administrator password must be at least 8 characters.');
      return;
    }
    if (adminPassword !== confirmPassword) {
      toast.error('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.setup({
        name: adminName.trim(),
        loginId: adminLoginId.trim().toLowerCase(),
        password: adminPassword,
        companyName: companyName.trim() || 'Emperium Properties',
        email: adminEmail.trim(),
        seedSample,
        samplePassword: adminPassword,
      });
      setAuthToken(res.token);
      setMode('login');
      toast.success(`Setup complete. Welcome, ${res.user.name}!`);
      onAuthenticated(res.user, res.settings);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Setup failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="relative flex min-h-[100dvh] items-center justify-center bg-white p-4 sm:p-6 lg:h-[100dvh] lg:overflow-hidden lg:p-8">
      <img
        src="/assets/aistudio/Twilight_Luxury_Residential_Complex_6e79f401.png"
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-[0.10]"
      />
      <div className="relative z-10 grid w-full max-w-[1040px] overflow-hidden rounded-[24px] bg-white shadow-[0_24px_60px_rgba(15,23,42,0.14)] ring-4 ring-white/90 lg:min-h-[600px] lg:max-h-[calc(100dvh-4rem)] lg:grid-cols-12">
        {/* Left column: full-bleed existing twilight residential building */}
        <div className="relative hidden overflow-hidden lg:col-span-6 lg:block">
          <img
            src="/assets/aistudio/Twilight_Luxury_Residential_Complex_6e79f401.png"
            alt="Emperium luxury residential complex at twilight"
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
          <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-start p-6">
            <div className="inline-flex items-center rounded-xl bg-white px-3 py-1.5 shadow-md">
              <img
                src="/assets/aistudio/emperium-logo_b8bd3575.png"
                alt="Emperium Building Values"
                className="h-11 w-auto object-contain"
              />
            </div>
          </div>
        </div>

        {/* Right column: clean white Sign In / Setup panel */}
        <div className="flex flex-col justify-center bg-white px-7 py-9 sm:px-11 lg:col-span-6 lg:overflow-y-auto lg:px-12 lg:py-10">
          <div className="mx-auto flex w-full max-w-[380px] flex-col">
            <div className="mb-6 flex justify-center lg:hidden">
              <img
                src="/assets/aistudio/emperium-logo_b8bd3575.png"
                alt="Emperium Building Values"
                className="h-14 w-auto object-contain"
              />
            </div>

            <div className="w-full">
          {mode === 'setup' ? (
            <div>
              <div className="mb-7">
                <p className="text-xs font-semibold tracking-wider text-[#0F766E] uppercase">
                  First-Run Setup
                </p>
                <h2 className="mt-1.5 font-display text-2xl font-semibold text-slate-900">
                  Initialize Administrator Account
                </h2>
                <p className="mt-2 text-sm text-slate-600">
                  Create the primary administrator account to lock initial setup and begin managing
                  the centralized registry.
                </p>
              </div>

              <form onSubmit={handleSetup} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Company Name
                  </label>
                  <input
                    type="text"
                    required
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 transition-colors focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-teal-500/15"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Administrator Name
                    </label>
                    <input
                      type="text"
                      required
                      value={adminName}
                      onChange={(e) => setAdminName(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 transition-colors focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-teal-500/15"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Login ID
                    </label>
                    <input
                      type="text"
                      required
                      pattern="[a-z0-9._\-]+"
                      value={adminLoginId}
                      onChange={(e) => setAdminLoginId(e.target.value.toLowerCase())}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 transition-colors focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-teal-500/15"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Email Address (Optional)
                  </label>
                  <input
                    type="email"
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 transition-colors focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-teal-500/15"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Password (8+ characters)
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      placeholder="Choose password"
                      className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 transition-colors focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-teal-500/15"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Confirm Password
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 transition-colors focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-teal-500/15"
                    />
                  </div>
                </div>

                <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 text-sm text-slate-700 transition-colors hover:border-teal-200 hover:bg-teal-50/30">
                  <input
                    type="checkbox"
                    checked={seedSample}
                    onChange={(e) => setSeedSample(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-[#0F766E]"
                  />
                  <span>
                    <span className="font-medium text-slate-900">
                      Pre-load sample projects, agents, and brokers (0 clients)
                    </span>
                    <span className="mt-0.5 block text-xs text-slate-500">
                      Sample accounts (<span className="font-mono">agent.priya</span>,{' '}
                      <span className="font-mono">broker.vikram</span>,{' '}
                      <span className="font-mono">broker.ananya</span>) will use the same password you
                      set above so you can test every role immediately.
                    </span>
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-4 py-2.5 text-sm font-medium text-white shadow-sm transition-colors duration-150 hover:bg-[#115E59] disabled:opacity-60"
                >
                  <ShieldCheck className="h-4 w-4" />
                  {submitting ? 'Initializing Registry...' : 'Create Administrator & Launch'}
                </button>
              </form>
            </div>
          ) : (
            <div>
              <div className="mb-7">
                <p className="text-xs font-semibold tracking-wider text-[#0F766E] uppercase">
                  Registry Access
                </p>
                <h2 className="mt-1.5 font-display text-2xl font-semibold text-slate-900">
                  Sign in to Emperium
                </h2>
                <p className="mt-2 text-sm text-slate-600">
                  Enter your assigned login ID and password to access the Client Ownership Registry.
                </p>
              </div>

              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Login ID
                  </label>
                  <div className="relative mt-1.5">
                    <User className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      required
                      autoComplete="username"
                      value={loginId}
                      onChange={(e) => setLoginId(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-3.5 font-mono text-sm text-slate-900 transition-colors focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-teal-500/15"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Password
                  </label>
                  <div className="relative mt-1.5">
                    <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-10 text-sm text-slate-900 transition-colors focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-teal-500/15"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-2 flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div className="relative mt-3">
                  {signInSuccess && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 overflow-visible"
                    >
                      {SPARKLE_PARTICLES.map((p) => (
                        <span
                          key={p.id}
                          style={
                            {
                              left: p.left,
                              top: p.top,
                              color: p.color,
                              animationDelay: `${p.delay}ms`,
                              '--sx': p.x,
                              '--sy': p.y,
                              '--ss': p.scale,
                              '--sr': p.rotate,
                            } as React.CSSProperties
                          }
                          className="animate-sparkle-blast absolute"
                        >
                          {p.kind === 'star' ? (
                            <svg
                              width={p.size}
                              height={p.size}
                              viewBox="0 0 24 24"
                              fill="currentColor"
                            >
                              <path d="M12 1L14.8 9.2L23 12L14.8 14.8L12 23L9.2 14.8L1 12L9.2 9.2L12 1Z" />
                            </svg>
                          ) : (
                            <span
                              style={{ width: p.size, height: p.size }}
                              className="block rounded-full bg-current"
                            />
                          )}
                        </span>
                      ))}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting || signInSuccess}
                    className={`relative z-10 flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium text-white shadow-sm transition-colors duration-150 ${
                      signInSuccess
                        ? 'animate-signin-pop bg-[#15803D]'
                        : 'bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60'
                    }`}
                  >
                    {signInSuccess ? (
                      <>
                        <CheckCircle2 className="h-4 w-4" />
                        Signed In!
                      </>
                    ) : (
                      <>
                        <KeyRound className="h-4 w-4" />
                        {submitting ? 'Signing In...' : 'Sign In'}
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          )}
            </div>

            <p className="mt-7 flex items-center justify-center gap-1.5 border-t border-slate-100 pt-5 text-xs text-slate-500">
              <span>Powered and design by</span>
              <a
                href="https://www.ravan.ai/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-medium text-slate-900 underline decoration-slate-300 underline-offset-2 transition-colors hover:text-[#0F766E] hover:decoration-[#0F766E]"
              >
                <span className="inline-flex h-4 w-4 shrink-0 overflow-hidden rounded-[4px]">
                  <img
                    src="/assets/aistudio/ravan-logo-1_2b9a5b68.jpg"
                    alt="ravan.ai"
                    className="h-full w-full scale-[1.08] object-cover"
                  />
                </span>
                <span>ravan.ai</span>
              </a>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
