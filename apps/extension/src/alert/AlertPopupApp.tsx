import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCheck,
  CheckCircle2,
  CheckSquare,
  ExternalLink,
  MessageSquareHeart,
  ShieldAlert,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AlertPopupItem } from '../shared/alertTypes';
import { DEFAULT_SERVER_URL } from '../shared/extApi';

function playAttentionChime() {
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, start: number, duration: number, gainPeak: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.02);
    };

    // Dois toques suaves e nítidos de atenção
    playTone(784, now, 0.16, 0.12);
    playTone(1046.5, now + 0.17, 0.24, 0.12);

    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 600);
  } catch {
    // Ignora se navegador bloquear áudio automático
  }
}

function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

export const AlertPopupApp: React.FC = () => {
  const [alerts, setAlerts] = useState<AlertPopupItem[]>([]);
  const [webBaseUrl, setWebBaseUrl] = useState(DEFAULT_SERVER_URL);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmingAll, setConfirmingAll] = useState(false);
  const playedInitialSoundRef = useRef(false);

  const loadAlerts = useCallback(async () => {
    if (typeof chrome === 'undefined' || !chrome?.storage?.local) return;
    const stored = await chrome.storage.local.get([
      'unacknowledgedAlerts',
      'webBaseUrl',
      'alertSoundEnabled',
    ]);
    const list: AlertPopupItem[] = Array.isArray(stored.unacknowledgedAlerts)
      ? stored.unacknowledgedAlerts
      : [];
    const base = (stored.webBaseUrl || DEFAULT_SERVER_URL).replace(/\/+$/, '');
    const sound = stored.alertSoundEnabled !== false;

    setAlerts(list);
    setWebBaseUrl(base);
    setSoundEnabled(sound);

    if (list.length > 0 && sound && !playedInitialSoundRef.current) {
      playedInitialSoundRef.current = true;
      playAttentionChime();
    }

    if (list.length === 0) {
      window.close();
    }
  }, []);

  useEffect(() => {
    loadAlerts();

    if (typeof chrome === 'undefined' || !chrome?.runtime?.onMessage) return;
    const listener = (message: any) => {
      if (message?.type === 'ALERTS_UPDATED') {
        playedInitialSoundRef.current = false;
        loadAlerts();
      }
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => {
      chrome.runtime.onMessage.removeListener(listener);
    };
  }, [loadAlerts]);

  const acknowledgeKeys = async (keys: string[], openUrl?: string) => {
    if (typeof chrome === 'undefined' || !chrome?.runtime?.sendMessage) return;
    await new Promise<void>((resolve) => {
      chrome.runtime.sendMessage(
        {
          type: 'ACKNOWLEDGE_ALERTS',
          keys,
          openUrl,
        },
        () => resolve(),
      );
    });
    await loadAlerts();
  };

  const handleOpenItem = async (item: AlertPopupItem) => {
    setBusyKey(item.key);
    try {
      await acknowledgeKeys([item.key], `${webBaseUrl}${item.linkUrl || '/'}`);
    } finally {
      setBusyKey(null);
    }
  };

  const handleAcknowledgeItem = async (item: AlertPopupItem) => {
    setBusyKey(item.key);
    try {
      await acknowledgeKeys([item.key]);
    } finally {
      setBusyKey(null);
    }
  };

  const handleAcknowledgeAll = async () => {
    if (alerts.length === 0) {
      window.close();
      return;
    }
    setConfirmingAll(true);
    try {
      await acknowledgeKeys(alerts.map((a) => a.key));
      window.close();
    } finally {
      setConfirmingAll(false);
    }
  };

  const toggleSound = async () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    if (typeof chrome !== 'undefined' && chrome?.storage?.local) {
      await chrome.storage.local.set({ alertSoundEnabled: next });
    }
    if (next) playAttentionChime();
  };

  const hasUrgentQuality = alerts.some(
    (a) => a.source === 'RNC' || a.source === 'OMBUDSMAN',
  );

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950">
      {/* Cabeçalho de Alerta em Destaque */}
      <header
        className={`px-4 py-3.5 text-white shrink-0 ${
          hasUrgentQuality
            ? 'bg-gradient-to-r from-rose-600 via-rose-500 to-amber-500'
            : 'bg-gradient-to-r from-indigo-700 via-indigo-600 to-sky-500'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/20 backdrop-blur-sm flex items-center justify-center shrink-0">
              <BellRing className="w-5 h-5 animate-bounce" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-white/85">
                Gestão & Qualidade • Aviso Obrigatório
              </div>
              <h1 className="text-sm font-bold leading-tight truncate">
                {alerts.length === 1
                  ? '1 nova notificação aguardando leitura'
                  : `${alerts.length} novas notificações aguardando leitura`}
              </h1>
            </div>
          </div>

          <button
            type="button"
            onClick={toggleSound}
            title={soundEnabled ? 'Silenciar som de alerta' : 'Ativar som de alerta'}
            className="p-2 rounded-lg bg-white/15 hover:bg-white/25 transition-colors shrink-0"
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Faixa de aviso sobre confirmação */}
      <div className="px-4 py-2 bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200/80 dark:border-amber-900/70 flex items-center gap-2 text-[11px] text-amber-900 dark:text-amber-200 shrink-0">
        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
        <span>
          Confirme leitura em <strong>"Estou ciente"</strong> ou abra o item para encerrar este alerta. Se fechar sem confirmar, ele reabrirá automaticamente em 2 minutos.
        </span>
      </div>

      {/* Lista de Notificações Aguardando Confirmação */}
      <main className="flex-1 overflow-y-auto p-4 space-y-3">
        {alerts.map((item) => {
          const isBusy = busyKey === item.key || confirmingAll;
          const isOmb = item.source === 'OMBUDSMAN';
          const isRnc = item.source === 'RNC';
          const isTask = item.source === 'TASK';
          const isTest = item.source === 'TEST';

          return (
            <div
              key={item.key}
              className={`rounded-2xl border p-3.5 shadow-sm space-y-2.5 bg-white dark:bg-slate-900 ${
                isOmb
                  ? 'border-rose-300 dark:border-rose-800/80'
                  : isRnc
                    ? 'border-amber-300 dark:border-amber-800/80'
                    : isTask
                      ? 'border-sky-300 dark:border-sky-800/80'
                      : 'border-indigo-200 dark:border-indigo-800/80'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      isOmb
                        ? 'bg-rose-600 text-white'
                        : isRnc
                          ? 'bg-amber-500 text-white'
                          : isTask
                            ? 'bg-sky-600 text-white'
                            : isTest
                              ? 'bg-emerald-600 text-white'
                              : 'bg-indigo-600 text-white'
                    }`}
                  >
                    {isOmb ? (
                      <MessageSquareHeart className="w-3 h-3" />
                    ) : isRnc ? (
                      <ShieldAlert className="w-3 h-3" />
                    ) : isTask ? (
                      <CheckSquare className="w-3 h-3" />
                    ) : (
                      <BellRing className="w-3 h-3" />
                    )}
                    {isOmb
                      ? 'Ouvidoria'
                      : isRnc
                        ? 'Não Conformidade'
                        : isTask
                          ? 'Tarefa'
                          : isTest
                            ? 'Teste de Alerta'
                            : 'Sistema'}
                  </span>
                  {item.code && (
                    <span className="font-mono text-[11px] font-bold text-slate-700 dark:text-slate-300">
                      {item.code}
                    </span>
                  )}
                </div>
                {item.createdAt && (
                  <span className="text-[10px] text-slate-400 shrink-0">
                    {formatDateTime(item.createdAt)}
                  </span>
                )}
              </div>

              <div className="space-y-1">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                  {item.title}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {item.body}
                </p>
                {(item.stageLabel || item.departmentName) && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                    {item.stageLabel && (
                      <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-medium">
                        Etapa: {item.stageLabel}
                      </span>
                    )}
                    {item.departmentName && (
                      <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-medium">
                        Setor: {item.departmentName}
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleOpenItem(item)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Abrir no Sistema
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleAcknowledgeItem(item)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:hover:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 text-xs font-semibold disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Estou ciente
                </button>
              </div>
            </div>
          );
        })}
      </main>

      {/* Rodapé Fixo de Confirmação Geral */}
      <footer className="p-4 border-t border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 space-y-2 shrink-0">
        <button
          type="button"
          disabled={confirmingAll || alerts.length === 0}
          onClick={handleAcknowledgeAll}
          className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 shadow-sm disabled:opacity-50"
        >
          <CheckCheck className="w-4 h-4" />
          {confirmingAll
            ? 'Confirmando leitura...'
            : alerts.length === 1
              ? 'Confirmar leitura e continuar trabalhando'
              : `Confirmar leitura de todas (${alerts.length}) e continuar`}
        </button>
      </footer>
    </div>
  );
};
