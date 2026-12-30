import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  ArrowLeft,
  Bell,
  BellRing,
  Check,
  CheckSquare,
  ChevronRight,
  ChevronsUpDown,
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
  getSectionEntryPath,
  getVisibleModuleSections,
  isNavItemActive,
  ModuleSectionConfig,
} from '../config/navigation';

const EMPTY_PENDING: PendingNotificationsSummaryDto = {
  totalPending: 0,
  pendingRncCount: 0,
  pendingOmbudsmanCount: 0,
  pendingTasksCount: 0,
  items: [],
};

const SECTION_ACCENTS: Record<
  ModuleSectionConfig['accent'],
  {
    dot: string;
    headerText: string;
    activeLink: string;
    crumbBadge: string;
    sectionCard: string;
    sectionIcon: string;
    topBar: string;
  }
> = {
  sky: {
    dot: 'bg-sky-500',
    headerText: 'text-sky-700 dark:text-sky-300',
    activeLink:
      'bg-sky-50/95 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300 shadow-[inset_3px_0_0_#0284c7]',
    crumbBadge:
      'bg-sky-50 text-sky-700 border-sky-200/80 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/70',
    sectionCard:
      'bg-sky-50/75 border-sky-200/80 dark:bg-sky-950/40 dark:border-sky-800/60',
    sectionIcon:
      'bg-sky-600 text-white shadow-sm shadow-sky-600/25',
    topBar: 'from-sky-500 via-cyan-500 to-blue-600',
  },
  emerald: {
    dot: 'bg-emerald-500',
    headerText: 'text-emerald-700 dark:text-emerald-300',
    activeLink:
      'bg-emerald-50/95 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300 shadow-[inset_3px_0_0_#10b981]',
    crumbBadge:
      'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70',
    sectionCard:
      'bg-emerald-50/75 border-emerald-200/80 dark:bg-emerald-950/40 dark:border-emerald-800/60',
    sectionIcon:
      'bg-emerald-600 text-white shadow-sm shadow-emerald-600/25',
    topBar: 'from-emerald-500 via-teal-500 to-cyan-500',
  },
  violet: {
    dot: 'bg-violet-500',
    headerText: 'text-violet-700 dark:text-violet-300',
    activeLink:
      'bg-violet-50/95 text-violet-800 dark:bg-violet-500/15 dark:text-violet-300 shadow-[inset_3px_0_0_#7c3aed]',
    crumbBadge:
      'bg-violet-50 text-violet-700 border-violet-200/80 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800/70',
    sectionCard:
      'bg-violet-50/75 border-violet-200/80 dark:bg-violet-950/40 dark:border-violet-800/60',
    sectionIcon:
      'bg-violet-600 text-white shadow-sm shadow-violet-600/25',
    topBar: 'from-violet-600 via-purple-500 to-fuchsia-500',
  },
  amber: {
    dot: 'bg-amber-500',
    headerText: 'text-amber-700 dark:text-amber-300',
    activeLink:
      'bg-amber-50/95 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300 shadow-[inset_3px_0_0_#f59e0b]',
    crumbBadge:
      'bg-amber-50 text-amber-800 border-amber-200/80 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70',
    sectionCard:
      'bg-amber-50/75 border-amber-200/80 dark:bg-amber-950/40 dark:border-amber-800/60',
    sectionIcon:
      'bg-amber-500 text-white shadow-sm shadow-amber-500/25',
    topBar: 'from-amber-500 via-orange-500 to-yellow-500',
  },
  indigo: {
    dot: 'bg-indigo-500',
    headerText: 'text-indigo-700 dark:text-indigo-300',
    activeLink:
      'bg-indigo-50/90 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300 shadow-[inset_3px_0_0_#0088cc]',
    crumbBadge:
      'bg-indigo-50 text-indigo-700 border-indigo-200/80 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/70',
    sectionCard:
      'bg-indigo-50/75 border-indigo-200/80 dark:bg-indigo-950/40 dark:border-indigo-800/60',
    sectionIcon:
      'bg-indigo-600 text-white shadow-sm shadow-indigo-600/25',
    topBar: 'from-indigo-600 via-indigo-500 to-sky-400',
  },
  slate: {
    dot: 'bg-slate-400 dark:bg-slate-500',
    headerText: 'text-slate-600 dark:text-slate-400',
    activeLink:
      'bg-slate-100/95 text-slate-900 dark:bg-slate-800/80 dark:text-white shadow-[inset_3px_0_0_#64748b]',
    crumbBadge:
      'bg-slate-100 text-slate-700 border-slate-200/90 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700',
    sectionCard:
      'bg-slate-100/80 border-slate-200/90 dark:bg-slate-900/70 dark:border-slate-800',
    sectionIcon:
      'bg-slate-700 text-white shadow-sm shadow-slate-700/25',
    topBar: 'from-slate-600 via-slate-500 to-slate-400',
  },
};

export const AppLayout: React.FC = () => {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sectionSwitcherOpen, setSectionSwitcherOpen] = useState(false);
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
  const switcherRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMobileOpen(false);
    setSectionSwitcherOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!sectionSwitcherOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (switcherRef.current && !switcherRef.current.contains(event.target as Node)) {
        setSectionSwitcherOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSectionSwitcherOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [sectionSwitcherOpen]);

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
                    : item.kind === 'TASK'
                      ? `Nova Tarefa pendente (${item.code})`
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
  const activeSection = activeContext?.section ?? null;
  const activeAccent = activeSection ? SECTION_ACCENTS[activeSection.accent] : null;
  const ActiveSectionIcon = activeSection?.icon;

  const getNavBadgeCount = (itemTo: string): number => {
    if (itemTo === '/tasks') return pendingSummary.pendingTasksCount || 0;
    if (itemTo === '/quality') return pendingSummary.pendingRncCount;
    if (itemTo === '/quality/ombudsman') return pendingSummary.pendingOmbudsmanCount;
    return 0;
  };

  const getSectionPendingCount = (sectionId: ModuleSectionConfig['id']): number => {
    if (sectionId === 'tasks') {
      return pendingSummary.pendingTasksCount || 0;
    }
    if (sectionId === 'quality') {
      return pendingSummary.pendingRncCount + pendingSummary.pendingOmbudsmanCount;
    }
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
      {/* Sidebar Contextual Desktop: aparece somente dentro de uma seção, exibindo apenas as opções dela */}
      {activeSection && activeAccent && ActiveSectionIcon && (
        <aside className="hidden lg:flex lg:w-[258px] xl:w-[272px] shrink-0 lg:flex-col sticky top-0 h-screen border-r border-slate-200/75 dark:border-slate-800/80 bg-white/85 dark:bg-slate-950/75 backdrop-blur-xl">
          <div className={`h-1 w-full bg-gradient-to-r shrink-0 ${activeAccent.topBar}`} />

          <Link
            to="/"
            title="Voltar para a seleção de seções"
            className="shrink-0 px-4 pt-3.5 pb-3 flex flex-col items-center gap-1.5 border-b border-slate-200/60 dark:border-slate-800/70 hover:bg-slate-50/70 dark:hover:bg-slate-900/40"
          >
            <div className="w-full rounded-2xl bg-white px-3 py-2 flex items-center justify-center shadow-sm ring-1 ring-slate-200/70">
              <img
                src="/logo-hospital.png"
                alt="Hospital de Olhos do Norte de Minas"
                className="h-9 w-auto object-contain"
              />
            </div>
            <span className="text-[10px] font-semibold tracking-[0.14em] uppercase text-indigo-700/90 dark:text-indigo-300">
              Gestão & Qualidade
            </span>
          </Link>

          <nav
            className="flex-1 min-h-0 px-3 py-3.5 space-y-3.5 overflow-y-auto"
            aria-label={`Menu da seção ${activeSection.title}`}
          >
            {/* Botão para voltar à Página Inicial (seleção de seções) */}
            <Link
              to="/"
              className="group flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:text-slate-900 bg-slate-100/70 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:text-white dark:bg-slate-900/80 dark:hover:bg-slate-800 border border-slate-200/70 dark:border-slate-800"
            >
              <ArrowLeft className="w-3.5 h-3.5 transition-transform group-hover:-translate-x-0.5 shrink-0" />
              <span className="truncate">Todas as Seções</span>
            </Link>

            {/* Cabeçalho da Seção Ativa + Seletor Rápido opcional */}
            <div ref={switcherRef} className="relative">
              <button
                type="button"
                onClick={() => setSectionSwitcherOpen((prev) => !prev)}
                className={`w-full text-left p-3 rounded-2xl border transition-all flex items-center gap-2.5 ${activeAccent.sectionCard} hover:shadow-sm`}
                aria-expanded={sectionSwitcherOpen}
                title="Clique para trocar de seção"
              >
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${activeAccent.sectionIcon}`}
                >
                  <ActiveSectionIcon className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] font-bold uppercase tracking-[0.11em] text-slate-500 dark:text-slate-400">
                    Seção atual
                  </div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    {activeSection.title}
                  </div>
                </div>
                <ChevronsUpDown className="w-4 h-4 text-slate-400 shrink-0" />
              </button>

              {sectionSwitcherOpen && (
                <div className="animate-modal-enter absolute left-0 right-0 mt-1.5 rounded-2xl bg-white/98 dark:bg-slate-900/98 backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 shadow-xl p-1.5 z-30 space-y-1">
                  <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Trocar de seção
                  </div>
                  {moduleSections.map((section) => {
                    const SIcon = section.icon;
                    const sAccent = SECTION_ACCENTS[section.accent];
                    const isCurrent = section.id === activeSection.id;
                    const secPending = getSectionPendingCount(section.id);
                    return (
                      <Link
                        key={section.id}
                        to={getSectionEntryPath(section)}
                        onClick={() => setSectionSwitcherOpen(false)}
                        className={`flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium transition-colors ${
                          isCurrent
                            ? `${sAccent.activeLink} font-semibold`
                            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80 dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-800/70'
                        }`}
                      >
                        <span className={`w-2 h-2 rounded-full shrink-0 ${sAccent.dot}`} />
                        <SIcon className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate flex-1">{section.shortTitle}</span>
                        {secPending > 0 && (
                          <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-rose-500 text-white">
                            {secPending}
                          </span>
                        )}
                      </Link>
                    );
                  })}
                  <div className="pt-1 mt-1 border-t border-slate-200/70 dark:border-slate-800">
                    <Link
                      to="/"
                      onClick={() => setSectionSwitcherOpen(false)}
                      className="flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50/70 dark:hover:bg-indigo-950/40"
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                      Ver tela inicial
                    </Link>
                  </div>
                </div>
              )}
            </div>

            {/* Opções Exclusivas da Seção Ativa */}
            <div className="pt-1 space-y-1.5">
              <div className="px-3 pb-0.5 flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.11em] text-slate-400 dark:text-slate-500">
                <span>Opções da Seção</span>
                <span>{activeSection.items.length}</span>
              </div>

              {activeSection.items.map((item) => {
                const Icon = item.icon;
                const active = isNavItemActive(location.pathname, item.to);
                const badgeCount = getNavBadgeCount(item.to);
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={() =>
                      `group relative flex items-start gap-2.5 px-3 py-2.5 rounded-xl transition-all duration-200 ${
                        active
                          ? activeAccent.activeLink
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800/50'
                      }`
                    }
                  >
                    <Icon className="w-4 h-4 shrink-0 mt-0.5 transition-transform duration-200 group-hover:scale-105" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[13px] font-semibold truncate flex-1">
                          {item.label}
                        </span>
                        {badgeCount > 0 && (
                          <span
                            className={`shrink-0 min-w-[20px] h-5 px-1.5 rounded-full text-[10px] font-bold flex items-center justify-center text-white shadow-sm ${
                              item.to === '/quality/ombudsman'
                                ? 'bg-rose-500'
                                : item.to === '/tasks'
                                  ? 'bg-sky-600'
                                  : 'bg-amber-500'
                            }`}
                            title={`${badgeCount} pendência(s) ativa(s)`}
                          >
                            {badgeCount}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] leading-snug text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5 opacity-85">
                        {item.description}
                      </p>
                    </div>
                  </NavLink>
                );
              })}
            </div>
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
      )}

      {/* Conteúdo Principal */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 sm:h-16 flex items-center justify-between gap-2 px-4 sm:px-6 lg:px-8 border-b border-slate-200/70 dark:border-slate-800/75 bg-white/80 dark:bg-slate-950/75 backdrop-blur-xl sticky top-0 z-20">
          <div className="flex items-center gap-2.5 min-w-0">
            {/* Botão Menu Mobile apenas quando estiver dentro de uma seção */}
            {activeSection && (
              <button
                type="button"
                onClick={() => setMobileOpen(!mobileOpen)}
                className="lg:hidden p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                aria-label="Abrir menu da seção"
              >
                {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
            )}

            {/* Logo no cabeçalho: sempre visível na Página Inicial (sem sidebar) e em mobile nas seções */}
            <Link
              to="/"
              className={`${
                activeSection ? 'lg:hidden' : 'flex items-center gap-2.5'
              } rounded-xl bg-white px-2.5 py-1 ring-1 ring-slate-200/80 shadow-xs shrink-0`}
            >
              <img
                src="/logo-hospital.png"
                alt="Hospital de Olhos do Norte de Minas"
                className="h-7 sm:h-8 w-auto object-contain"
              />
            </Link>

            {/* Indicador contextual no cabeçalho */}
            {activeContext && activeAccent ? (
              <div className="hidden md:flex items-center gap-1.5 min-w-0 text-xs">
                <Link
                  to="/"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 font-medium shrink-0"
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  Seções
                </Link>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-semibold shrink-0 ${activeAccent.crumbBadge}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${activeAccent.dot}`} />
                  {activeContext.section.title}
                </span>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                  {activeContext.item.label}
                </span>
              </div>
            ) : (
              <div className="hidden sm:flex flex-col min-w-0">
                <span className="text-xs font-bold tracking-tight text-slate-900 dark:text-white truncate">
                  Gestão & Qualidade
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  Selecione uma seção para começar
                </span>
              </div>
            )}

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
              <span className="hidden md:inline-flex items-center px-3 py-1 rounded-full text-[11px] font-medium bg-slate-100/80 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 text-slate-600 dark:text-slate-300 max-w-[200px] truncate">
                {user.departmentName}
              </span>
            )}

            {/* Central de Notificações */}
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
                    {hasActivePending && (
                      <div className="bg-rose-50/45 dark:bg-rose-950/20">
                        <div className="px-4 py-2 border-b border-rose-200/60 dark:border-rose-900/50 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300">
                          <span>Pendências Ativas (Tarefas, RNC & Ouvidoria)</span>
                          <span>{pendingSummary.totalPending}</span>
                        </div>
                        <div className="divide-y divide-rose-100/80 dark:divide-rose-950/50">
                          {pendingSummary.items.slice(0, 15).map((p) => (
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
                                      : p.kind === 'TASK'
                                        ? 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300'
                                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                                  }`}
                                >
                                  {p.kind === 'OMBUDSMAN'
                                    ? 'Ouvidoria'
                                    : p.kind === 'TASK'
                                      ? 'Tarefa'
                                      : 'RNC'}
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

            {/* Perfil compacto e Sair no topo quando estiver na Página Inicial (sem sidebar) */}
            {!activeSection && (
              <div className="flex items-center gap-2 pl-1.5 border-l border-slate-200/80 dark:border-slate-800">
                <div className="hidden sm:flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-600 to-indigo-400 text-white text-xs font-bold flex items-center justify-center shrink-0 shadow-sm">
                    {initials || 'US'}
                  </div>
                  <div className="leading-tight max-w-[140px]">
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
                  title="Sair do sistema"
                  className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 text-xs font-medium text-slate-600 hover:text-rose-600 hover:border-rose-300 hover:bg-rose-50/70 dark:text-slate-300 dark:hover:text-rose-300 dark:hover:bg-rose-950/40"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Sair</span>
                </button>
              </div>
            )}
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
                <span className="font-bold">Pendências ativas:</span>

                {(pendingSummary.pendingTasksCount || 0) > 0 && (
                  <Link
                    to="/tasks"
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-semibold shadow-sm"
                  >
                    <CheckSquare className="w-3 h-3" />
                    {pendingSummary.pendingTasksCount}{' '}
                    {pendingSummary.pendingTasksCount === 1
                      ? 'Tarefa pendente'
                      : 'Tarefas pendentes'}
                  </Link>
                )}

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

        {/* Menu Mobile / Tablet Contextual: mostra somente as opções da seção ativa */}
        {mobileOpen && activeSection && activeAccent && ActiveSectionIcon && (
          <div className="animate-modal-enter lg:hidden border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl px-4 py-3.5 space-y-3">
            <Link
              to="/"
              onClick={() => setMobileOpen(false)}
              className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100/80 dark:bg-slate-800/80"
            >
              <ArrowLeft className="w-4 h-4" />
              Voltar para Todas as Seções
            </Link>

            <div className={`p-3 rounded-xl border flex items-center gap-2.5 ${activeAccent.sectionCard}`}>
              <div
                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${activeAccent.sectionIcon}`}
              >
                <ActiveSectionIcon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Seção atual
                </div>
                <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  {activeSection.title}
                </div>
              </div>
            </div>

            <div className="space-y-1">
              {activeSection.items.map((item) => {
                const Icon = item.icon;
                const active = isNavItemActive(location.pathname, item.to);
                const badgeCount = getNavBadgeCount(item.to);
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileOpen(false)}
                    className={() =>
                      `flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium ${
                        active
                          ? activeAccent.activeLink
                          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`
                    }
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="flex-1 truncate">{item.label}</span>
                    {badgeCount > 0 && (
                      <span
                        className={`min-w-[20px] h-5 px-1.5 rounded-full text-[10px] font-bold flex items-center justify-center text-white ${
                          item.to === '/quality/ombudsman'
                            ? 'bg-rose-500'
                            : item.to === '/tasks'
                              ? 'bg-sky-600'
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
          <footer className={`${activeSection ? 'lg:hidden' : ''} pt-8 pb-2 flex justify-center`}>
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
