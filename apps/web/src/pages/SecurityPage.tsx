import React, { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';

export const SecurityPage: React.FC = () => {
  const { user, refreshUser } = useAuth();
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [disablePassword, setDisablePassword] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  if (!user) return null;

  const startSetup = async () => {
    setMsg(null);
    const res = await apiFetch<{ secret: string; qrCodeDataUrl: string }>(
      '/auth/2fa/setup',
      { method: 'POST', body: JSON.stringify({}) },
    );
    setSecret(res.secret);
    setQrCode(res.qrCodeDataUrl);
  };

  const confirmEnable = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      const res = await apiFetch<{ recoveryCodes: string[] }>('/auth/2fa/enable', {
        method: 'POST',
        body: JSON.stringify({ code }),
      });
      setRecoveryCodes(res.recoveryCodes);
      setQrCode(null);
      setCode('');
      await refreshUser();
    } catch (err: any) {
      setMsg(err.message);
    }
  };

  const handleDisable = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/auth/2fa/disable', {
        method: 'POST',
        body: JSON.stringify({ password: disablePassword }),
      });
      setDisablePassword('');
      setRecoveryCodes(null);
      await refreshUser();
      setMsg('Autenticação em dois fatores desativada.');
    } catch (err: any) {
      setMsg(err.message);
    }
  };

  return (
    <div className="max-w-2xl space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">
          Segurança da Conta & Segundo Fator (2FA TOTP)
        </h1>
        <p className="text-xs text-slate-500">
          Proteja sua credencial corporativa com Google Authenticator, Microsoft
          Authenticator ou Authy.
        </p>
      </div>

      {msg && (
        <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-xs">
          {msg}
        </div>
      )}

      <div className="surface-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldCheck className="w-5 h-5 text-indigo-600 shrink-0" />
            <div className="min-w-0">
              <div className="text-sm font-bold">Status do 2FA</div>
              <div className="text-xs text-slate-500">
                {user.twoFactorEnabled
                  ? 'Habilitado e exigido no login'
                  : 'Ainda não habilitado nesta conta'}
              </div>
            </div>
          </div>
          {!user.twoFactorEnabled && !qrCode && (
            <button
              type="button"
              onClick={startSetup}
              className="px-4 py-2 text-xs btn-brand shrink-0"
            >
              Configurar 2FA Agora
            </button>
          )}
        </div>

        {qrCode && secret && (
          <form onSubmit={confirmEnable} className="space-y-4 border-t border-slate-200 dark:border-slate-800 pt-4">
            <div className="flex flex-col sm:flex-row items-center gap-4">
              <img
                src={qrCode}
                alt="QR Code TOTP"
                className="w-40 h-40 rounded-lg border border-slate-200 bg-white p-2"
              />
              <div className="text-xs space-y-2">
                <p>
                  1. Escaneie o QR Code no aplicativo autenticador ou digite a chave
                  manual:
                </p>
                <code className="block p-2 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[11px] break-all">
                  {secret}
                </code>
                <p>2. Digite o código de 6 dígitos gerado para ativar:</p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="000000"
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-sm w-32"
                  />
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold"
                  >
                    Ativar 2FA
                  </button>
                </div>
              </div>
            </div>
          </form>
        )}

        {recoveryCodes && (
          <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-800 p-4 text-xs space-y-2">
            <div className="font-bold text-emerald-900 dark:text-emerald-200">
              Guarde seus Códigos de Recuperação (exibidos uma única vez):
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 font-mono">
              {recoveryCodes.map((rc) => (
                <span
                  key={rc}
                  className="p-1.5 rounded bg-white dark:bg-slate-900 text-center border border-emerald-200 dark:border-emerald-800"
                >
                  {rc}
                </span>
              ))}
            </div>
          </div>
        )}

        {user.twoFactorEnabled && (
          <form onSubmit={handleDisable} className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">
                Confirme sua senha para desativar o 2FA
              </label>
              <input
                type="password"
                required
                value={disablePassword}
                onChange={(e) => setDisablePassword(e.target.value)}
                className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold"
            >
              Desativar 2FA
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
