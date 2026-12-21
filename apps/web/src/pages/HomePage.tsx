import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ChevronRight,
  ClipboardList,
  Layers,
  Settings2,
  ShieldAlert,
} from 'lucide-react';
import {
  DemandSummaryDto,
  QualityProcessSummaryDto,
  QualityRecordSummaryDto,
  ROLE_LABELS,
} from '@rdt/shared';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import {
  getVisibleModuleSections,
  ModuleSectionConfig,
  ModuleSectionId,
} from '../config/navigation';

interface HubStats {
  processesTotal: number | null;
  qualityTotal: number | null;
  qualityOpen: number | null;
  qualityTriage: number | null;
  demandsTotal: number | null;
  demandsOpen: number | null;
}

const SECTION_STYLES: Record<
  ModuleSectionConfig['accent'],
  {
    topBar: string;
    iconBox: string;
    badge: string;
    itemHover: string;
    itemIcon: string;
    statChip: string;
  }
> = {
  emerald: {
    topBar: 'from-emerald-500 via-teal-500 to-cyan-500',
    iconBox:
      'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70',
    badge:
      'bg-emerald-100/90 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/70',
    itemHover:
      'hover:border-emerald-300/90 hover:bg-emerald-50/50 dark:hover:border-emerald-700/70 dark:hover:bg-emerald-950/30',
    itemIcon:
      'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/70 dark:text-emerald-300',
    statChip:
      'bg-emerald-50/90 text-emerald-800 border-emerald-200/80 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-800/70',
  },
  indigo: {
    topBar: 'from-indigo-600 via-indigo-500 to-sky-400',
    iconBox:
      'bg-indigo-50 text-indigo-700 border-indigo-200/80 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/70',
    badge:
      'bg-indigo-100/90 text-indigo-800 dark:bg-indigo-950/80 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/70',
    itemHover:
      'hover:border-indigo-300/90 hover:bg-indigo-50/50 dark:hover:border-indigo-700/70 dark:hover:bg-indigo-950/30',
    itemIcon:
      'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/70 dark:text-indigo-300',
    statChip:
      'bg-indigo-50/90 text-indigo-800 border-indigo-200/80 dark:bg-indigo-950/50 dark:text-indigo-200 dark:border-indigo-800/70',
  },
  slate: {
    topBar: 'from-slate-600 via-slate-500 to-slate-400',
    iconBox:
      'bg-slate-100 text-slate-700 border-slate-200/90 dark:bg-slate-800/80 dark:text-slate-200 dark:border-slate-700',
    badge:
      'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700',
    itemHover:
      'hover:border-slate-300 hover:bg-slate-50/90 dark:hover:border-slate-700 dark:hover:bg-slate-800/50',
    itemIcon:
      'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
    statChip:
      'bg-slate-100/90 text-slate-700 border-slate-200 dark:bg-slate-800/70 dark:text-slate-200 dark:border-slate-700',
  },
};

const SECTION_ICONS: Record<ModuleSectionId, React.ElementType> = {
  quality: ShieldAlert,
  information: ClipboardList,
  settings: Settings2,
};

export const HomePage: React.FC = () => {
  const { user } = useAuth();
  const [stats, setStats] = useState<HubStats>({
    processesTotal: null,
    qualityTotal: null,
    qualityOpen: null,
    qualityTriage: null,
    demandsTotal: null,
    demandsOpen: null,
  });

  useEffect(() => {
    let active = true;
    (async () => {
      const [processesRes, qualityRes, demandsRes] = await Promise.allSettled([
        apiFetch<QualityProcessSummaryDto[]>('/quality-processes'),
        apiFetch<{ items: QualityRecordSummaryDto[] }>('/quality'),
        apiFetch<DemandSummaryDto[]>('/demands'),
      ]);

      if (!active) return;

      const next: HubStats = {
        processesTotal: null,
        qualityTotal: null,
        qualityOpen: null,
        qualityTriage: null,
        demandsTotal: null,
        demandsOpen: null,
      };

      if (processesRes.status === 'fulfilled') {
        const list = Array.isArray(processesRes.value) ? processesRes.value : [];
        next.processesTotal = list.length;
      }

      if (qualityRes.status === 'fulfilled') {
        const list = qualityRes.value.items || [];
        next.qualityTotal = list.length;
        next.qualityOpen = list.filter((i) => i.stage !== 'ENCERRADA').length;
        next.qualityTriage = list.filter((i) => i.stage === 'TRIAGEM_QUALIDADE').length;
      }

      if (demandsRes.status === 'fulfilled') {
        const list = Array.isArray(demandsRes.value) ? demandsRes.value : [];
        next.demandsTotal = list.length;
        next.demandsOpen = list.filter(
          (d) => d.status !== 'CONCLUIDA' && d.status !== 'CANCELADA',
        ).length;
      }

      setStats(next);
    })();

    return () => {
      active = false;
    };
  }, []);

  if (!user) return null;

  const sections = getVisibleModuleSections(user.role);
  const firstName = user.name.trim().split(' ')[0] || user.name;

  const renderSectionMeta = (sectionId: ModuleSectionId, style: (typeof SECTION_STYLES)['indigo']) => {
    if (sectionId === 'quality' && (stats.qualityTotal !== null || stats.processesTotal !== null)) {
      return (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {stats.processesTotal !== null && (
            <span className={`inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${style.statChip}`}>
              {stats.processesTotal} {stats.processesTotal === 1 ? 'processo' : 'processos'}
            </span>
          )}
          {stats.qualityTotal !== null && (
            <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-medium bg-amber-50/90 text-amber-800 border border-amber-200/70 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60">
              {stats.qualityOpen ?? 0} RNCs abertas
            </span>
          )}
          {(stats.qualityTriage ?? 0) > 0 && (
            <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-medium bg-rose-50/90 text-rose-700 border border-rose-200/70 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60">
              {stats.qualityTriage} em triagem
            </span>
          )}
        </div>
      );
    }

    if (sectionId === 'information' && stats.demandsTotal !== null) {
      return (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className={`inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${style.statChip}`}>
            {stats.demandsTotal} {stats.demandsTotal === 1 ? 'informação' : 'informações'}
          </span>
          <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-medium bg-slate-100/80 text-slate-700 border border-slate-200/80 dark:bg-slate-800/70 dark:text-slate-300 dark:border-slate-700">
            {stats.demandsOpen ?? 0} abertas / revisão
          </span>
        </div>
      );
    }

    return null;
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho de Boas-Vindas */}
      <section className="surface-card p-5 sm:p-6 relative overflow-hidden">
        <div className="pointer-events-none absolute -top-20 -right-20 w-72 h-72 rounded-full bg-indigo-500/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 w-72 h-72 rounded-full bg-emerald-500/10 blur-3xl" />

        <div className="relative flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/70">
              <Layers className="w-3.5 h-3.5" />
              Portal Modular • {sections.length} áreas disponíveis
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Olá, {firstName}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
              Escolha o módulo que deseja acessar abaixo. O sistema está organizado em{' '}
              <strong className="text-slate-800 dark:text-slate-200">Módulo de Qualidade</strong>,{' '}
              <strong className="text-slate-800 dark:text-slate-200">Gestão de Informações</strong> e{' '}
              <strong className="text-slate-800 dark:text-slate-200">Configurações</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Link
              to="/quality"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs font-semibold shadow-sm shadow-emerald-600/20"
            >
              <ShieldAlert className="w-4 h-4" />
              Abrir Módulo de Qualidade
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <div className="px-3 py-2 rounded-xl bg-slate-50/90 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300">
              <span className="font-semibold text-slate-900 dark:text-white">
                {ROLE_LABELS[user.role]}
              </span>
              {user.departmentName ? ` • ${user.departmentName}` : ''}
            </div>
          </div>
        </div>
      </section>

      {/* Grade dos 3 Módulos Separados */}
      <section className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-start">
        {sections.map((section) => {
          const style = SECTION_STYLES[section.accent];
          const SectionIcon = SECTION_ICONS[section.id];

          return (
            <div
              key={section.id}
              className="surface-card overflow-hidden flex flex-col"
            >
              <div className={`h-1.5 w-full bg-gradient-to-r ${style.topBar}`} />

              <div className="p-5 space-y-4 flex-1 flex flex-col">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className={`p-2.5 rounded-xl border shrink-0 ${style.iconBox}`}>
                      <SectionIcon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-base font-bold text-slate-900 dark:text-white leading-snug">
                        {section.title}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                        {section.subtitle}
                      </p>
                    </div>
                  </div>
                  {section.badge && (
                    <span className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold ${style.badge}`}>
                      {section.badge}
                    </span>
                  )}
                </div>

                {renderSectionMeta(section.id, style)}

                <div className="space-y-2 pt-1 flex-1">
                  {section.items.map((item) => {
                    const ItemIcon = item.icon;
                    return (
                      <Link
                        key={item.to}
                        to={item.to}
                        className={`group flex items-center gap-3 p-3 rounded-xl border border-slate-200/80 dark:border-slate-800/90 bg-white/70 dark:bg-slate-950/40 transition-all ${style.itemHover}`}
                      >
                        <div className={`p-2 rounded-lg shrink-0 ${style.itemIcon}`}>
                          <ItemIcon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {item.label}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5">
                            {item.description}
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200 group-hover:translate-x-0.5 transition-transform shrink-0" />
                      </Link>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
};
