import { DemandPriority, DemandStatus } from '@rdt/shared';

export function formatDateTimeBr(iso?: string | null): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(iso));
}

export function formatDateBr(iso?: string | null): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
  }).format(new Date(iso));
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val < 10 && idx > 0 ? val.toFixed(1) : Math.round(val)} ${units[idx]}`;
}

export function getDeadlineBadge(
  dueDate?: string | null,
  status?: DemandStatus,
): { label: string; className: string } | null {
  if (!dueDate) return null;
  if (status === 'CONCLUIDA' || status === 'CANCELADA') {
    return {
      label: formatDateBr(dueDate),
      className:
        'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400',
    };
  }
  const now = new Date();
  const due = new Date(dueDate);
  const diffDays = Math.ceil((due.getTime() - now.getTime()) / 86400_000);

  if (diffDays < 0) {
    return {
      label: `Atrasada (${Math.abs(diffDays)}d)`,
      className:
        'bg-red-100 text-red-800 border border-red-300 dark:bg-red-950/70 dark:text-red-300 dark:border-red-800',
    };
  }
  if (diffDays <= 2) {
    return {
      label: diffDays === 0 ? 'Vence hoje' : `Vence em ${diffDays}d`,
      className:
        'bg-amber-100 text-amber-800 border border-amber-300 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800',
    };
  }
  return {
    label: formatDateBr(dueDate),
    className:
      'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  };
}

export const PRIORITY_BADGE_CLASSES: Record<DemandPriority, string> = {
  BAIXA: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  MEDIA: 'bg-blue-100 text-blue-800 dark:bg-blue-950/70 dark:text-blue-300',
  ALTA: 'bg-orange-100 text-orange-800 dark:bg-orange-950/70 dark:text-orange-300',
  CRITICA: 'bg-red-100 text-red-800 font-semibold dark:bg-red-950/80 dark:text-red-300',
};

export const STATUS_BADGE_CLASSES: Record<DemandStatus, string> = {
  ABERTA: 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300',
  EM_ANDAMENTO:
    'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300',
  AGUARDANDO_TERCEIROS:
    'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300',
  CONCLUIDA:
    'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300',
  CANCELADA: 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300',
};
