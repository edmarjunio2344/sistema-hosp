import React, { useEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Eye, EyeOff, KeyRound, Lock, Mail, Moon, ShieldCheck, Sun } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { apiFetch } from '../lib/api';
import { TecnalUpSignature } from '../components/TecnalUpSignature';

export const LoginPage: React.FC = () => {
  const { user, login, verifyTwoFactor } = useAuth();
  const { theme, toggleTheme } = useTheme();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [challengeToken, setChallengeToken] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [videoReady, setVideoReady] = useState(false);
  const [pointer, setPointer] = useState({ x: 50, y: 50, rx: 0, ry: 0, active: false });
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    apiFetch<{ googleWorkspaceSso: boolean }>('/auth/providers', {
      skipAuthRefresh: true,
    })
      .then((res) => setGoogleEnabled(res.googleWorkspaceSso))
      .catch(() => {});
  }, []);

  if (user) {
    return <Navigate to="/demands" replace />;
  }

  const handleScreenMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const x = (e.clientX / window.innerWidth) * 100;
    const y = (e.clientY / window.innerHeight) * 100;

    let rx = 0;
    let ry = 0;
    const rect = cardRef.current?.getBoundingClientRect();
    if (rect) {
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      rx = Math.max(-2.5, Math.min(2.5, ((e.clientY - cy) / 300) * -2.5));
      ry = Math.max(-2.5, Math.min(2.5, ((e.clientX - cx) / 300) * 2.5));
    }

    setPointer({ x, y, rx, ry, active: true });
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await login(email, password);
      if (res.requiresTwoFactor && res.challengeToken) {
        setChallengeToken(res.challengeToken);
      }
    } catch (err: any) {
      setError(err.message || 'Falha ao autenticar.');
    } finally {
      setSubmitting(false);
    }
  };

  const handle2faSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!challengeToken) return;
    setError(null);
    setSubmitting(true);
    try {
      await verifyTwoFactor(challengeToken, totpCode);
    } catch (err: any) {
      setError(err.message || 'Código 2FA inválido.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      onMouseMove={handleScreenMouseMove}
      onMouseLeave={() => setPointer((p) => ({ ...p, rx: 0, ry: 0, active: false }))}
      className="min-h-screen relative flex flex-col justify-center items-center px-4 py-10 overflow-x-clip bg-[#041b2d]"
    >
      {/* Vídeo em tela inteira por trás do login (sem áudio) */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <video
          src="/login-hero.mp4"
          autoPlay
          loop
          muted
          playsInline
          onCanPlay={() => setVideoReady(true)}
          className={`w-full h-full object-cover transition-opacity duration-1000 ${
            videoReady ? 'opacity-100' : 'opacity-0'
          }`}
        />
        {/* Vinheta suave na paleta do hospital para destacar o cartão central */}
        <div
          className={`absolute inset-0 transition-colors duration-500 ${
            theme === 'dark'
              ? 'bg-gradient-to-b from-[#02121f]/60 via-[#041f35]/50 to-[#02121f]/75'
              : 'bg-gradient-to-b from-[#042f4b]/40 via-[#042f4b]/35 to-[#042f4b]/60'
          }`}
        />
        {/* Halo de luz interativo seguindo o mouse */}
        <div
          className="absolute inset-0 transition-opacity duration-300"
          style={{
            opacity: pointer.active ? 1 : 0,
            background: `radial-gradient(480px circle at ${pointer.x}% ${pointer.y}%, rgba(62, 184, 238, 0.18), transparent 65%)`,
          }}
        />
      </div>

      {/* Botão de Tema */}
      <div className="fixed top-5 right-5 z-20">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label="Alternar tema claro ou escuro"
          className="p-2.5 rounded-xl bg-white/85 dark:bg-slate-900/80 backdrop-blur-md border border-white/40 dark:border-slate-700/80 shadow-lg text-slate-700 dark:text-slate-200 hover:text-indigo-600"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>

      {/* Quadrado de Login Centralizado */}
      <div
        ref={cardRef}
        className="animate-modal-enter relative z-10 w-full max-w-[420px] rounded-3xl bg-white/88 dark:bg-slate-950/78 backdrop-blur-2xl shadow-[0_28px_80px_-18px_rgba(0,0,0,0.55)] border border-white/55 dark:border-slate-700/60 p-7 md:p-9 transition-transform duration-300 ease-out"
        style={{
          transform: pointer.active
            ? `perspective(1200px) rotateX(${pointer.rx}deg) rotateY(${pointer.ry}deg)`
            : 'perspective(1200px) rotateX(0deg) rotateY(0deg)',
        }}
      >
        <div className="flex flex-col items-center text-center gap-3.5 mb-7">
          <div className="rounded-2xl bg-white px-6 py-3.5 shadow-sm ring-1 ring-slate-200/70 transition-transform duration-300 hover:scale-[1.03]">
            <img
              src="/logo-hospital.png"
              alt="Hospital de Olhos do Norte de Minas"
              className="h-14 w-auto object-contain"
            />
          </div>
          <div className="space-y-0.5">
            <h1 className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
              Gestão de Comunicação
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Acesso interno • Base de informações e comunicados entre setores
            </p>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="animate-modal-enter mb-5 rounded-xl bg-rose-50/95 dark:bg-rose-950/70 border border-rose-200/80 dark:border-rose-800/80 p-3 text-xs text-rose-700 dark:text-rose-300"
          >
            {error}
          </div>
        )}

        {!challengeToken ? (
          <>
            <form onSubmit={handlePasswordSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  E-mail
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="seu.nome@hospital.com.br"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm input-clean"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Senha
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-10 pr-10 py-2.5 text-sm input-clean"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                    className="absolute right-3 top-2.5 p-0.5 text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-300"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 text-sm btn-brand mt-1"
              >
                {submitting ? 'Autenticando...' : 'Entrar'}
              </button>
            </form>

            {googleEnabled && (
              <>
                <div className="my-5 flex items-center gap-3">
                  <div className="flex-1 h-px bg-slate-200/80 dark:bg-slate-800" />
                  <span className="text-[10px] uppercase tracking-widest text-slate-400">
                    ou
                  </span>
                  <div className="flex-1 h-px bg-slate-200/80 dark:bg-slate-800" />
                </div>

                <button
                  type="button"
                  onClick={() => {
                    window.location.href = `/api/v1/auth/google?redirect=${encodeURIComponent(
                      window.location.origin,
                    )}`;
                  }}
                  className="w-full py-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center justify-center gap-2"
                >
                  <ShieldCheck className="w-4 h-4 text-indigo-500" />
                  Continuar com Google Workspace
                </button>
              </>
            )}
          </>
        ) : (
          <form onSubmit={handle2faSubmit} className="space-y-4">
            <div className="rounded-xl bg-indigo-50/80 dark:bg-indigo-950/60 p-3.5 text-xs text-indigo-900 dark:text-indigo-200 flex items-start gap-2.5 border border-indigo-200/60 dark:border-indigo-800/60">
              <KeyRound className="w-4 h-4 shrink-0 mt-0.5 text-indigo-600 dark:text-indigo-400" />
              <span>
                Informe o código de 6 dígitos do seu aplicativo autenticador ou um código
                de recuperação.
              </span>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Código de Verificação (2FA)
              </label>
              <input
                type="text"
                required
                autoFocus
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                placeholder="000000"
                className="w-full px-3 py-3 text-center tracking-[0.35em] font-mono text-lg input-clean"
              />
            </div>

            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setChallengeToken(null);
                  setTotpCode('');
                }}
                className="flex-1 py-2.5 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Voltar
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 py-2.5 px-3 text-xs btn-brand"
              >
                {submitting ? 'Verificando...' : 'Confirmar'}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Assinatura discreta sobre o fundo */}
      <div className="relative z-10 mt-5 px-4 py-1.5 rounded-full bg-slate-950/45 backdrop-blur-md border border-white/10">
        <div className="dark">
          <TecnalUpSignature compact />
        </div>
      </div>
    </div>
  );
};
