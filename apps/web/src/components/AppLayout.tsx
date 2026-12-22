import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  Bell,
  BellRing,
  Check,
  ChevronRight,
  Copy,
  Download,
  LayoutGrid,
  LogOut,
  Menu,
  MessageSquareHeart,
  Moon,
  Puzzle,
  ShieldAlert,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import {
  NotificationDto,
  PendingNotificationsSummaryDto,
  ROLE_LABELS,
} from '@rdt/shared';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { apiFetch } from '../lib/api';
import { formatDateTimeBr } from '../lib/format';
import { TecnalUpSignature } from './TecnalUpSignature';
import {
  findActiveSectionAndItem,
  getVisibleModuleSections,
  isNavItemActive,
  ModuleSectionConfig,
} from '../config/navigation';

const EMPTY_PENDING: PendingNotificationsSummaryDto = {
  totalPending: 0,
  pendingRncCount: 0,
  pendingOmbudsmanCount: 0,
  items: [],
};

const SECTION_ACCENTS: Record<
  ModuleSectionConfig['accent'],
  {
    dot: string;
    headerText: string;
    activeLink: string;
    crumbBadge: string;
  }
> = {
  emerald: {
    dot: 'bg-emerald-500',
    headerText: 'text-emerald-700 dark:text-emerald-300',
    activeLink:
      'bg-emerald-50/95 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300 shadow-[inset_3px_0_0_#10b981]',
    crumbBadge:
      'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70',
  },
  violet: {
    dot: 'bg-violet-500',
    headerText: 'text-violet-700 dark:text-violet-300',
    activeLink:
      'bg-violet-50/95 text-violet-800 dark:bg-violet-500/15 dark:text-violet-300 shadow-[inset_3px_0_0_#7c3aed]',
    crumbBadge:
      'bg-violet-50 text-violet-700 border-violet-200/80 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800/70',
  },
  amber: {
    dot: 'bg-amber-500',
    headerText: 'text-amber-700 dark:text-amber-300',
    activeLink:
      'bg-amber-50/95 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300 shadow-[inset_3px_0_0_#f59e0b]',
    crumbBadge:
      'bg-amber-50 text-amber-800 border-amber-200/80 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70',
  },
  indigo: {
    dot: 'bg-indigo-500',
    headerText: 'text-indigo-700 dark:text-indigo-300',
    activeLink:
      'bg-indigo-50/90 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300 shadow-[inset_3px_0_0_#0088cc]',
    crumbBadge:
      'bg-indigo-50 text-indigo-700 border-indigo-200/80 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/70',
  },
  slate: {
    dot: 'bg-slate-400 dark:bg-slate-500',
    headerText: 'text-slate-600 dark:text-slate-400',
    activeLink:
      'bg-slate-100/95 text-slate-900 dark:bg-slate-800/80 dark:text-white shadow-[inset_3px_0_0_#64748b]',
    crumbBadge:
      'bg-slate-100 text-slate-700 border-slate-200/90 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700',
  },
};

export const AppLayout: React.FC = () => {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [extModalOpen, setExtModalOpen] = useState(false);
  const [extCopied, setExtCopied] = useState(false);
  const [notifications, setNotifications] = useState<NotificationDto[]>([]);
  const [pendingSummary, setPendingSummary] =
    useState<PendingNotificationsSummaryDto>(EMPTY_PENDING);
  const [browserNotifPermission, setBrowserNotifPermission] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported',
  );

  const seenPendingIdsRef = useRef<Set<string> | null>(null);

  const triggerExtensionDownload = () => {
    const a = document.createElement('a');
    a.href = '/api/v1/extension/download';
    a.download = 'gestao-comunicacao-extensao.zip';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleOpenExtensionInstall = () => {
    triggerExtensionDownload();
    setExtModalOpen(true);
  };

  const requestBrowserNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const perm = await Notification.requestPermission();
      setBrowserNotifPermission(perm);
    } catch {
      // ignora
    }
  };

  const loadNotifications = useCallback(async () => {
    if (!user) return;
    try {
      const [listRes, pendingRes] = await Promise.allSettled([
        apiFetch<NotificationDto[]>('/notifications'),
        apiFetch<PendingNotificationsSummaryDto>('/notifications/pending-summary'),
      ]);

      if (listRes.status === 'fulfilled') {
        setNotifications(listRes.value || []);
      }

      if (pendingRes.status === 'fulfilled' && pendingRes.value) {
        const nextPending = pendingRes.value;
        setPendingSummary(nextPending);

        // Dispara alerta nativo do navegador caso apareça nova RNC ou Ouvidoria pendente
        const currentIds = new Set(nextPending.items.map((i) => `${i.kind}:${i.id}`));
        if (seenPendingIdsRef.current !== null) {
          if (
            typeof window !== 'undefined' &&
            'Notification' in window &&
            Notification.permission === 'granted'
          ) {
            for (const item of nextPending.items) {
              const key = `${item.kind}:${item.id}`;
              if (!seenPendingIdsRef.current.has(key)) {
                const title =
                  item.kind === 'OMBUDSMAN'
                    ? `Nova Ouvidoria pendente (${item.code})`
                    : `Nova Não Conformidade pendente (${item.code})`;
                new Notification(title, {
                  body: `${item.title} — ${item.stageLabel}`,
                });
              }
            }
          }
        }
        seenPendingIdsRef.current = currentIds;
      }
    } catch {
      // ignora erro transitório
    }
  }, [user]);

  useEffect(() => {
    loadNotifications();
    const timer = setInterval(loadNotifications, 30_000);
    return () => clearInterval(timer);
  }, [loadNotifications, location.pathname]);

  if (!user) return null;

  const unreadCount = notifications.filter((n) => !n.readAt).length;
  const activeAlertCount = unreadCount + pendingSummary.totalPending;
  const hasActivePending = pendingSummary.totalPending > 0;

  const moduleSections = getVisibleModuleSections(user.role);
  const activeContext = findActiveSectionAndItem(location.pathname, user.role);

  const getNavBadgeCount = (itemTo: string): number => {
    if (itemTo === '/quality') return pendingSummary.pendingRncCount;
    if (itemTo === '/quality/ombudsman') return pendingSummary.pendingOmbudsmanCount;
    return 0;
  };

  const initials = user.name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  return (
    <div className="min-h-screen flex w-full">
      {/* Sidebar Desktop Modular */}
      <aside className="hidden lg:flex lg:w-[244px] xl:w-[258px] shrink-0 lg:flex-col sticky top-0 h-screen border-r border-slate-200/75 dark:border-slate-800/80 bg-white/85 dark:bg-slate-950/75 backdrop-blur-xl">
        <Link
          to="/"
          className="shrink-0 px-4 pt-4 pb-3.5 flex flex-col items-center gap-2 border-b border-slate-200/60 dark:border-slate-800/70 hover:bg-slate-50/70 dark:hover:bg-slate-900/40"
        >
          <div className="w-full rounded-2xl bg-white px-3 py-2 flex items-center justify-center shadow-sm ring-1 ring-slate-200/70">
            <img
              src="/logo-hospital.png"
              alt="Hospital de Olhos do Norte de Minas"
              className="h-10 w-auto object-contain"
            />
          </div>
          <span className="text-[10px] font-semibold tracking-[0.14em] uppercase text-indigo-700/90 dark:text-indigo-300">
            Gestão & Qualidade
          </span>
        </Link>

        <nav className="flex-1 min-h-0 px-3 py-3.5 space-y-4 overflow-y-auto" aria-label="Menu principal">
          {/* Atalho para a Tela Inicial */}
          <div>
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                `group relative flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-semibold transition-all duration-200 ${
                  isActive
                    ? 'bg-indigo-50/90 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300 shadow-[inset_3px_0_0_#0088cc]'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800/50'
                }`
              }
            >
              <LayoutGrid className="w-4 h-4 shrink-0" />
              <span className="truncate">Início</span>
            </NavLink>
          </div>

          {/* Seções Separadas: Módulo de Qualidade, Gestão de Informações e Configurações */}
          {moduleSections.map((section) => {
            const accent = SECTION_ACCENTS[section.accent];
            return (
              <div
                key={section.id}
                className="pt-3 border-t border-slate-200/70 dark:border-slate-800/70 space-y-1"
              >
                <div className="px-3 pb-1 flex items-center gap-2">
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${accent.dot}`} />
                  <span
                    className={`text-[10px] font-bold uppercase tracking-[0.11em] truncate ${accent.headerText}`}
                  >
                    {section.title}
                  </span>
                </div>

                {section.items.map((item) => {
                  const Icon = item.icon;
                  const active = isNavItemActive(location.pathname, item.to);
                  const badgeCount = getNavBadgeCount(item.to);
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      className={() =>
                        `group relative flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-medium transition-all duration-200 ${
                          active
                            ? accent.activeLink
                            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800/50'
                        }`
                      }
                    >
                      <Icon className="w-4 h-4 shrink-0 transition-transform duration-200 group-hover:scale-105" />
                      <span className="truncate flex-1">{item.label}</span>
                      {badgeCount > 0 && (
                        <span
                          className={`shrink-0 min-w-[20px] h-5 px-1.5 rounded-full text-[10px] font-bold flex items-center justify-center text-white shadow-sm ${
                            item.to === '/quality/ombudsman'
                              ? 'bg-rose-500'
                              : 'bg-amber-500'
                          }`}
                          title={`${badgeCount} pendência(s) ativa(s)`}
                        >
                          {badgeCount}
                        </span>
                      )}
                    </NavLink>
                  );
                })}
              </div>
            );
          })}
        </nav>

        <div className="shrink-0 p-3 border-t border-slate-200/60 dark:border-slate-800/70 space-y-2">
          <div className="flex items-center gap-2.5 rounded-xl bg-slate-50/90 dark:bg-slate-900/80 border border-slate-200/60 dark:border-slate-800/70 p-2.5">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-600 to-indigo-400 text-white text-xs font-bold flex items-center justify-center shrink-0 shadow-sm">
              {initials || 'US'}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                {user.name}
              </div>
              <div className="text-[10px] text-indigo-700 dark:text-indigo-300 font-medium truncate">
                {ROLE_LABELS[user.role]}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={logout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-slate-500 hover:text-rose-600 hover:bg-rose-50/80 dark:text-slate-400 dark:hover:text-rose-300 dark:hover:bg-rose-950/40"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sair
          </button>

          <div className="pt-1.5 flex justify-center border-t border-slate-200/50 dark:border-slate-800/60">
            <TecnalUpSignature compact />
          </div>
        </div>
      </aside>

      {/* Conteúdo Principal */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 sm:h-16 flex items-center justify-between gap-2 px-4 sm:px-6 lg:px-8 border-b border-slate-200/70 dark:border-slate-800/75 bg-white/80 dark:bg-slate-950/75 backdrop-blur-xl sticky top-0 z-20">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(!mobileOpen)}
              className="lg:hidden p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              aria-label="Abrir menu"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <Link
              to="/"
              className="lg:hidden rounded-lg bg-white px-2 py-1 ring-1 ring-slate-200 shrink-0"
            >
              <img
                src="/logo-hospital.png"
                alt="Hospital de Olhos"
                className="h-7 w-auto object-contain"
              />
            </Link>

            {/* Indicador contextual de módulo no cabeçalho */}
            <div className="hidden md:flex items-center gap-1.5 min-w-0 text-xs">
              {activeContext ? (
                <>
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-semibold shrink-0 ${
                      SECTION_ACCENTS[activeContext.section.accent].crumbBadge
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        SECTION_ACCENTS[activeContext.section.accent].dot
                      }`}
                    />
                    {activeContext.section.title}
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="font-medium text-slate-700 dark:text-slate-200 truncate">
                    {activeContext.item.label}
                  </span>
                </>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900 font-semibold text-slate-700 dark:text-slate-200">
                  <LayoutGrid className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  Início • Visão Geral dos Módulos
                </span>
              )}
            </div>

            {user.role === 'AUDITOR' && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-amber-50 text-amber-800 dark:bg-amber-950/70 dark:text-amber-200 border border-amber-200/80 dark:border-amber-800/80 truncate">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Somente Leitura</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 relative shrink-0">
            <button
              type="button"
              onClick={handleOpenExtensionInstall}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-indigo-200/90 dark:border-indigo-800/80 bg-indigo-50/75 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100/80 dark:hover:bg-indigo-900/50 text-xs font-semibold"
              title="Baixar e instalar a Extensão Chrome"
            >
              <Puzzle className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Instalar Extensão</span>
            </button>

            {user.departmentName && (
              <span className="hidden sm:inline-flex items-center px-3 py-1 rounded-full text-[11px] font-medium bg-slate-100/80 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 text-slate-600 dark:text-slate-300 max-w-[220px] truncate">
                {user.departmentName}
              </span>
            )}

            {/* Central de Notificações (com indicador persistente para pendências de RNC & Ouvidoria) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen(!notifOpen)}
                aria-label="Notificações"
                className={`relative p-2 rounded-xl border transition-all ${
                  hasActivePending
                    ? 'border-rose-300 dark:border-rose-700 bg-rose-50/90 dark:bg-rose-950/50 text-rose-600 dark:text-rose-300 hover:bg-rose-100/80'
                    : 'border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-300 hover:border-indigo-300 dark:hover:border-indigo-700'
                }`}
              >
                {hasActivePending ? (
                  <BellRing className="w-4 h-4" />
                ) : (
                  <Bell className="w-4 h-4" />
                )}
                {activeAlertCount > 0 && (
                  <span
                    className={`absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-white dark:ring-slate-950 ${
                      hasActivePending ? 'bg-rose-600' : 'bg-indigo-600'
                    }`}
                  >
                    {activeAlertCount > 99 ? '99+' : activeAlertCount}
                  </span>
                )}
                {hasActivePending && (
                  <span className="pointer-events-none absolute -top-1.5 -right-1.5 w-[18px] h-[18px] rounded-full bg-rose-500 opacity-50 animate-ping" />
                )}
              </button>

              {notifOpen && (
                <div className="animate-modal-enter absolute right-0 mt-2 w-[min(24rem,calc(100vw-2rem))] rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border border-slate-200/80 dark:border-slate-800 shadow-2xl z-40 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-2">
                    <span className="text-xs font-bold">
                      Notificações ({activeAlertCount})
                    </span>
                    <div className="flex items-center gap-2">
                      {browserNotifPermission === 'default' && (
                        <button
                          type="button"
                          onClick={requestBrowserNotifications}
                          className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100"
                        >
                          Ativar alerta desktop
                        </button>
                      )}
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch('/notifications/read-all', {
                              method: 'POST',
                              body: JSON.stringify({}),
                            });
                            await loadNotifications();
                          }}
                          className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline"
                        >
                          Marcar lidas
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
                    {/* Seção Fixa: Pendências Ativas de RNC e Ouvidoria */}
                    {hasActivePending && (
                      <div className="bg-rose-50/45 dark:bg-rose-950/20">
                        <div className="px-4 py-2 border-b border-rose-200/60 dark:border-rose-900/50 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300">
                          <span>Pendências Ativas (RNC & Ouvidoria)</span>
                          <span>{pendingSummary.totalPending}</span>
                        </div>
                        <div className="divide-y divide-rose-100/80 dark:divide-rose-950/50">
                          {pendingSummary.items.slice(0, 12).map((p) => (
                            <Link
                              key={`${p.kind}-${p.id}`}
                              to={p.linkUrl}
                              onClick={() => setNotifOpen(false)}
                              className="block px-4 py-2.5 text-xs hover:bg-rose-50/80 dark:hover:bg-rose-950/40"
                            >
                              <div className="flex items-center gap-1.5 mb-0.5">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                                    p.kind === 'OMBUDSMAN'
                                      ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                                      : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                                  }`}
                                >
                                  {p.kind === 'OMBUDSMAN' ? 'Ouvidoria' : 'RNC'}
                                </span>
                                <span className="font-mono text-[10px] font-bold text-slate-700 dark:text-slate-300">
                                  {p.code}
                                </span>
                                <span className="text-[10px] text-slate-500 truncate">
                                  • {p.stageLabel}
                                </span>
                              </div>
                              <div className="font-semibold text-slate-900 dark:text-white line-clamp-1">
                                {p.title}
                              </div>
                              {p.departmentName && (
                                <div className="text-[10px] text-slate-500 mt-0.5">
                                  Setor: {p.departmentName}
                                </div>
                              )}
                            </Link>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Histórico de Notificações */}
                    {notifications.length === 0 && !hasActivePending ? (
                      <div className="p-5 text-center text-xs text-slate-400">
                        Tudo em dia por aqui.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <Link
                          key={n.id}
                          to={n.linkUrl || '/demands'}
                          onClick={async () => {
                            setNotifOpen(false);
                            if (!n.readAt) {
                              await apiFetch(`/notifications/${n.id}/read`, {
                                method: 'PATCH',
                                body: JSON.stringify({}),
                              });
                              await loadNotifications();
                            }
                          }}
                          className={`block p-3.5 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/60 ${
                            !n.readAt ? 'bg-indigo-50/50 dark:bg-indigo-950/30' : ''
                          }`}
                        >
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {n.title}
                          </div>
                          <div className="text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                            {n.body}
                          </div>
                          <div className="text-[10px] text-slate-400 mt-1">
                            {formatDateTimeBr(n.createdAt)}
                          </div>
                        </Link>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Ativar modo claro' : 'Ativar modo escuro'}
              className="p-2 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-300 hover:border-indigo-300 dark:hover:border-indigo-700"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 transition-transform duration-300 hover:rotate-45" />
              ) : (
                <Moon className="w-4 h-4 transition-transform duration-300 hover:-rotate-12" />
              )}
            </button>
          </div>
        </header>

        {/* Barra de Notificação Ativa Persistente (enquanto houver RNC ou Ouvidoria pendente) */}
        {hasActivePending && (
          <div className="px-4 sm:px-6 lg:px-8 py-2 bg-gradient-to-r from-rose-50 via-amber-50/90 to-rose-50 dark:from-rose-950/60 dark:via-amber-950/40 dark:to-rose-950/60 border-b border-rose-200/80 dark:border-rose-900/70">
            <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2 text-rose-900 dark:text-rose-200">
                <span className="relative flex h-2.5 w-2.5 shrink-0">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-500 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-600" />
                </span>
                <span className="font-bold">Pendências ativas da Qualidade:</span>

                {pendingSummary.pendingOmbudsmanCount > 0 && (
                  <Link
                    to="/quality/ombudsman"
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold shadow-sm"
                  >
                    <MessageSquareHeart className="w-3 h-3" />
                    {pendingSummary.pendingOmbudsmanCount}{' '}
                    {pendingSummary.pendingOmbudsmanCount === 1
                      ? 'Ouvidoria pendente'
                      : 'Ouvidorias pendentes'}
                  </Link>
                )}

                {pendingSummary.pendingRncCount > 0 && (
                  <Link
                    to="/quality"
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold shadow-sm"
                  >
                    <ShieldAlert className="w-3 h-3" />
                    {pendingSummary.pendingRncCount}{' '}
                    {pendingSummary.pendingRncCount === 1
                      ? 'Não Conformidade (RNC) pendente'
                      : 'Não Conformidades (RNC) pendentes'}
                  </Link>
                )}
              </div>

              <button
                type="button"
                onClick={() => setNotifOpen(true)}
                className="text-[11px] font-semibold text-rose-700 dark:text-rose-300 hover:underline shrink-0"
              >
                Ver detalhes ({pendingSummary.totalPending})
              </button>
            </div>
          </div>
        )}

        {/* Menu Mobile / Tablet Modular */}
        {mobileOpen && (
          <div className="animate-modal-enter lg:hidden border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl px-4 py-3 space-y-3">
            <NavLink
              to="/"
              end
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-semibold ${
                  isActive
                    ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`
              }
            >
              <LayoutGrid className="w-4 h-4" />
              Início
            </NavLink>

            {moduleSections.map((section) => {
              const accent = SECTION_ACCENTS[section.accent];
              return (
                <div
                  key={section.id}
                  className="pt-2.5 border-t border-slate-200/70 dark:border-slate-800 space-y-1"
                >
                  <div className="px-3 pb-0.5 flex items-center gap-2">
                    <span className={`w-1.5 h-1.5 rounded-full ${accent.dot}`} />
                    <span className={`text-[10px] font-bold uppercase tracking-[0.11em] ${accent.headerText}`}>
                      {section.title}
                    </span>
                  </div>
                  {section.items.map((item) => {
                    const Icon = item.icon;
                    const active = isNavItemActive(location.pathname, item.to);
                    const badgeCount = getNavBadgeCount(item.to);
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        onClick={() => setMobileOpen(false)}
                        className={() =>
                          `flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm ${
                            active
                              ? accent.activeLink
                              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`
                        }
                      >
                        <Icon className="w-4 h-4" />
                        <span className="flex-1 truncate">{item.label}</span>
                        {badgeCount > 0 && (
                          <span
                            className={`min-w-[20px] h-5 px-1.5 rounded-full text-[10px] font-bold flex items-center justify-center text-white ${
                              item.to === '/quality/ombudsman'
                                ? 'bg-rose-500'
                                : 'bg-amber-500'
                            }`}
                          >
                            {badgeCount}
                          </span>
                        )}
                      </NavLink>
                    );
                  })}
                </div>
              );
            })}

            <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800">
              <button
                type="button"
                onClick={logout}
                className="w-full text-left flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-rose-600 dark:text-rose-400"
              >
                <LogOut className="w-4 h-4" />
                Sair
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 min-w-0 px-4 py-5 sm:px-6 lg:px-8 max-w-[1440px] w-full mx-auto flex flex-col">
          <div key={location.pathname} className="animate-page-enter min-w-0 flex-1">
            <Outlet />
          </div>
          <footer className="lg:hidden pt-8 pb-2 flex justify-center">
            <TecnalUpSignature compact />
          </footer>
        </main>
      </div>

      {/* Modal Instalar Extensão Chrome */}
      {extModalOpen && (
        <div className="animate-backdrop fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="animate-modal-enter bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-5 sm:p-6 border border-slate-200/80 dark:border-slate-800 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-300">
                  <Puzzle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Instalar Extensão no Chrome
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    O download do pacote já foi iniciado automaticamente.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setExtModalOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <ol className="space-y-2.5 text-xs text-slate-700 dark:text-slate-300 bg-slate-50/90 dark:bg-slate-950/60 rounded-xl p-3.5 border border-slate-200/70 dark:border-slate-800">
              <li>
                <strong>1. Extraia</strong> o arquivo{' '}
                <code className="font-mono text-[11px] px-1 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                  gestao-comunicacao-extensao.zip
                </code>{' '}
                em uma pasta do seu computador.
              </li>
              <li className="space-y-1.5">
                <div>
                  <strong>2. Abra</strong> o endereço{' '}
                  <code className="font-mono text-[11px] px-1 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                    chrome://extensions
                  </code>{' '}
                  em uma nova aba do Chrome.
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText('chrome://extensions');
                    setExtCopied(true);
                    setTimeout(() => setExtCopied(false), 2000);
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-medium hover:border-indigo-400"
                >
                  {extCopied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      Endereço copiado!
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-indigo-600" />
                      Copiar chrome://extensions
                    </>
                  )}
                </button>
              </li>
              <li>
                <strong>3.</strong> Ative o <strong>Modo do desenvolvedor</strong> (canto superior direito), clique em <strong>Carregar sem compactação</strong> e selecione a pasta extraída.
              </li>
            </ol>

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={triggerExtensionDownload}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Download className="w-3.5 h-3.5" />
                Baixar novamente
              </button>
              <button
                type="button"
                onClick={() => setExtModalOpen(false)}
                className="px-4 py-2 text-xs btn-brand"
              >
                Entendi
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
