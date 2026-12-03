import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2, Lock, Mail, Moon, Sun, User, UserPlus } from 'lucide-react';
import { ROLE_LABELS, UserDto, UserRole } from '@rdt/shared';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { apiFetch } from '../lib/api';
import { TecnalUpSignature } from '../components/TecnalUpSignature';

interface InviteInfo {
  valid: boolean;
  reason: string | null;
  departmentName: string;
  role: UserRole;
  inviterName: string;
  emailHint: string | null;
  expiresAt: string;
}

export const InviteAcceptPage: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const { completeSession } = useAuth();
  const { theme, toggleTheme } = useTheme();

  const [info, setInfo] = useState<InviteInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    apiFetch<InviteInfo>(`/auth/invites/${token}`, { skipAuthRefresh: true })
      .then((res) => {
        setInfo(res);
        if (res.emailHint) setEmail(res.emailHint);
      })
      .catch((err: any) => {
        setLoadError(err.message || 'Link de convite inválido ou expirado.');
      })
      .finally(() => setLoading(false));
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    if (password !== confirmPassword) {
      setSubmitError('As senhas não coincidem.');
      return;
    }
    if (!token) return;
    setSubmitting(true);
    try {
      const res = await apiFetch<{ accessToken: string; user: UserDto }>(
        `/auth/invites/${token}/accept`,
        {
          method: 'POST',
          body: JSON.stringify({ name, email, password }),
          skipAuthRefresh: true,
        },
      );
      completeSession(res.accessToken, res.user);
      navigate('/demands', { replace: true });
    } catch (err: any) {
      setSubmitError(err.message || 'Não foi possível criar sua conta.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-center items-center px-4 py-12 relative overflow-x-clip">
      <div className="pointer-events-none absolute -top-24 -right-24 w-96 h-96 rounded-full bg-indigo-400/15 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -left-24 w-96 h-96 rounded-full bg-indigo-700/15 blur-3xl" />

      <div className="fixed top-5 right-5 z-10">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label="Alternar tema"
          className="p-2.5 rounded-xl bg-white/85 dark:bg-slate-900/85 backdrop-blur-md border border-slate-200/80 dark:border-slate-800 shadow-sm text-slate-600 dark:text-slate-300"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>

      <div className="animate-modal-enter relative w-full max-w-[440px] rounded-3xl bg-white/90 dark:bg-slate-900/85 backdrop-blur-xl shadow-2xl border border-slate-200/80 dark:border-slate-800/90 p-7 md:p-9">
        <div className="flex flex-col items-center text-center gap-3 mb-6">
          <div className="rounded-2xl bg-white px-6 py-3 shadow-sm ring-1 ring-slate-200/70">
            <img
              src="/logo-hospital.png"
              alt="Hospital de Olhos do Norte de Minas"
              className="h-12 w-auto object-contain"
            />
          </div>
          <div>
            <h1 className="text-base font-bold text-slate-900 dark:text-white">
              Gestão de Comunicação
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Criar conta de acesso pelo convite
            </p>
          </div>
        </div>

        {loading ? (
          <div className="py-8 text-center text-xs text-slate-500">
            Validando convite...
          </div>
        ) : loadError || !info ? (
          <div className="space-y-4 text-center">
            <div className="rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 p-4 text-xs text-rose-700 dark:text-rose-300">
              {loadError || 'Link de convite inválido.'}
            </div>
            <Link to="/login" className="inline-block text-xs text-indigo-600 hover:underline">
              Ir para a tela de login
            </Link>
          </div>
        ) : !info.valid ? (
          <div className="space-y-4 text-center">
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 p-4 text-xs text-amber-800 dark:text-amber-200">
              {info.reason || 'Este convite não está mais ativo.'}
            </div>
            <Link to="/login" className="inline-block text-xs text-indigo-600 hover:underline">
              Ir para a tela de login
            </Link>
          </div>
        ) : (
          <>
            <div className="mb-5 rounded-2xl bg-indigo-50/75 dark:bg-indigo-950/40 border border-indigo-200/70 dark:border-indigo-800/70 p-3.5 text-xs space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-indigo-900 dark:text-indigo-200">
                <CheckCircle2 className="w-4 h-4 text-indigo-600 shrink-0" />
                Convite de {info.inviterName}
              </div>
              <div className="text-slate-600 dark:text-slate-300">
                Setor: <strong>{info.departmentName}</strong> • Perfil:{' '}
                <strong>{ROLE_LABELS[info.role]}</strong>
              </div>
            </div>

            {submitError && (
              <div className="mb-4 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 p-3 text-xs text-rose-700 dark:text-rose-300">
                {submitError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Nome completo *
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Seu nome completo"
                    className="w-full pl-10 pr-3 py-2.5 text-sm input-clean"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  E-mail *
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="seu.nome@hospital.com.br"
                    className="w-full pl-10 pr-3 py-2.5 text-sm input-clean"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Criar senha (mínimo 8 caracteres) *
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-10 pr-3 py-2.5 text-sm input-clean"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Confirmar senha *
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-10 pr-3 py-2.5 text-sm input-clean"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 text-sm btn-brand mt-1"
              >
                <UserPlus className="w-4 h-4" />
                {submitting ? 'Criando conta...' : 'Criar Minha Conta e Entrar'}
              </button>
            </form>

            <div className="mt-5 text-center text-xs text-slate-500">
              Já tem conta?{' '}
              <Link to="/login" className="text-indigo-600 dark:text-indigo-400 hover:underline font-medium">
                Fazer login
              </Link>
            </div>
          </>
        )}
      </div>

      <div className="mt-6 relative z-10">
        <TecnalUpSignature />
      </div>
    </div>
  );
};
