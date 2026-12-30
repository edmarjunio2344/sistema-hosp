import {
  Award,
  BarChart3,
  BellRing,
  BookOpen,
  CheckSquare,
  ClipboardList,
  Compass,
  FileCheck2,
  KeyRound,
  ListChecks,
  LucideIcon,
  MessageSquareHeart,
  ScrollText,
  Search,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Workflow,
} from 'lucide-react';
import { UserRole } from '@rdt/shared';

export type ModuleSectionId =
  | 'tasks'
  | 'quality'
  | 'strategy'
  | 'accreditation'
  | 'information'
  | 'settings';

export interface NavItemConfig {
  to: string;
  label: string;
  description: string;
  icon: LucideIcon;
  roles?: UserRole[];
}

export interface ModuleSectionConfig {
  id: ModuleSectionId;
  title: string;
  shortTitle: string;
  subtitle: string;
  icon: LucideIcon;
  badge?: string;
  accent: 'sky' | 'emerald' | 'violet' | 'amber' | 'indigo' | 'slate';
  items: NavItemConfig[];
}

export const MODULE_SECTIONS: ModuleSectionConfig[] = [
  {
    id: 'tasks',
    title: 'Módulo de Tarefas',
    shortTitle: 'Tarefas',
    subtitle: 'Delegação de demandas por usuário, prazos, prioridades, régua automática de cobrança e validação.',
    icon: CheckSquare,
    badge: 'Régua Automática',
    accent: 'sky',
    items: [
      {
        to: '/tasks',
        label: 'Tarefas & Demandas',
        description: 'Abrir tarefas para responsáveis, acompanhar progresso, entregar e validar conclusões',
        icon: CheckSquare,
      },
      {
        to: '/tasks/executive',
        label: 'Resumo Executivo & Régua',
        description: 'Painel diário das 7h (atrasadas, críticas, vencem hoje e validação) e régua automática',
        icon: BellRing,
        roles: ['ADMIN', 'GESTOR', 'AUDITOR'],
      },
    ],
  },
  {
    id: 'quality',
    title: 'Módulo de Qualidade',
    shortTitle: 'Qualidade',
    subtitle: 'Processos, documentos, ouvidoria, riscos e não conformidades (RNC).',
    icon: ShieldAlert,
    badge: 'Qualidade',
    accent: 'emerald',
    items: [
      {
        to: '/quality/processes',
        label: 'Mapeamento de Processos',
        description: 'SIPOC, fluxograma visual, atividades, riscos, indicadores e POPs',
        icon: Workflow,
      },
      {
        to: '/quality/documents',
        label: 'Gestão de Documentos',
        description: 'Lista Mestra de manuais, políticas, POPs, prazos de revisão e setores',
        icon: FileCheck2,
      },
      {
        to: '/quality/ombudsman',
        label: 'Ouvidoria',
        description: 'Manifestações de pacientes, encaminhamento a setores, ações e retorno',
        icon: MessageSquareHeart,
        roles: ['ADMIN', 'GESTOR', 'AUDITOR'],
      },
      {
        to: '/quality',
        label: 'Não Conformidades',
        description: 'Abertura, triagem, causa raiz, plano de ação e verificação de eficácia',
        icon: ShieldAlert,
      },
    ],
  },
  {
    id: 'strategy',
    title: 'Planejamento Estratégico',
    shortTitle: 'Estratégico',
    subtitle: 'Ciclos estratégicos, participantes, Matriz SWOT, Objetivos BSC e Planos de Ação.',
    icon: Compass,
    badge: 'BSC & SWOT',
    accent: 'violet',
    items: [
      {
        to: '/strategy/plans',
        label: 'Planejamentos Estratégicos',
        description: 'Participantes, Matriz SWOT, objetivos por perspectiva BSC, ações e resumo',
        icon: Compass,
        roles: ['ADMIN', 'GESTOR', 'AUDITOR'],
      },
      {
        to: '/strategy/actions',
        label: 'Planos de Ação',
        description: 'Central 5W2H para criar, monitorar, registrar check-ins e acompanhar em Kanban',
        icon: ListChecks,
        roles: ['ADMIN', 'GESTOR', 'AUDITOR'],
      },
    ],
  },
  {
    id: 'accreditation',
    title: 'Acreditação',
    shortTitle: 'Acreditação',
    subtitle: 'Manuais ONA e normas, requisitos por processo, pré-auditoria e evidências.',
    icon: Award,
    badge: 'ONA & Normas',
    accent: 'amber',
    items: [
      {
        to: '/accreditation',
        label: 'Manuais & Pré-Auditoria',
        description: 'Cadastro de manuais, seções, requisitos, pré-auditoria e evidências',
        icon: Award,
        roles: ['ADMIN', 'GESTOR', 'AUDITOR'],
      },
      {
        to: '/accreditation/minutes',
        label: 'Atas de Reunião',
        description: 'Registro de atas, participantes, deliberações e vínculos com todo o sistema',
        icon: ScrollText,
        roles: ['ADMIN', 'GESTOR', 'AUDITOR'],
      },
    ],
  },
  {
    id: 'information',
    title: 'Gestão de Informações',
    shortTitle: 'Informações',
    subtitle: 'Comunicados, histórico de decisões entre setores, treinamentos e relatórios.',
    icon: ClipboardList,
    accent: 'indigo',
    items: [
      {
        to: '/demands',
        label: 'Informações',
        description: 'Registro e acompanhamento de informações, ocorrências e decisões',
        icon: ClipboardList,
      },
      {
        to: '/search',
        label: 'Pesquisar Informações',
        description: 'Busca avançada em textos, comentários, anexos e filtros salvos',
        icon: Search,
      },
      {
        to: '/trainings',
        label: 'Treinamentos',
        description: 'Procedimentos passo a passo versionados com comprovação de leitura',
        icon: BookOpen,
      },
      {
        to: '/reports',
        label: 'Relatórios',
        description: 'Indicadores consolidados, adesão a treinamentos e retenção LGPD',
        icon: BarChart3,
        roles: ['ADMIN', 'GESTOR', 'AUDITOR'],
      },
    ],
  },
  {
    id: 'settings',
    title: 'Configurações',
    shortTitle: 'Configurações',
    subtitle: 'Cadastros estruturais, usuários, permissões por setor, auditoria e segurança.',
    icon: Settings2,
    accent: 'slate',
    items: [
      {
        to: '/admin',
        label: 'Cadastros & Usuários',
        description: 'Usuários, convites, setores, sistemas e categorias do portal',
        icon: Settings2,
        roles: ['ADMIN', 'GESTOR', 'AUDITOR'],
      },
      {
        to: '/audit',
        label: 'Histórico & Verificação',
        description: 'Trilha de auditoria imutável e validação criptográfica Hash Chain',
        icon: ShieldCheck,
        roles: ['ADMIN', 'AUDITOR'],
      },
      {
        to: '/security',
        label: 'Segurança & 2FA',
        description: 'Autenticação em dois fatores (TOTP) e códigos de recuperação',
        icon: KeyRound,
      },
    ],
  },
];

export function getVisibleModuleSections(role: UserRole): ModuleSectionConfig[] {
  return MODULE_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter((item) => !item.roles || item.roles.includes(role)),
  })).filter((section) => section.items.length > 0);
}

export function getSectionEntryPath(section: ModuleSectionConfig): string {
  return section.items[0]?.to ?? '/';
}

export function isNavItemActive(pathname: string, itemTo: string): boolean {
  if (itemTo === '/tasks') {
    if (
      pathname === '/tasks/executive' ||
      pathname.startsWith('/tasks/executive/')
    ) {
      return false;
    }
  }
  if (itemTo === '/quality') {
    if (
      pathname === '/quality/processes' ||
      pathname.startsWith('/quality/processes/') ||
      pathname === '/quality/documents' ||
      pathname.startsWith('/quality/documents/') ||
      pathname === '/quality/ombudsman' ||
      pathname.startsWith('/quality/ombudsman/')
    ) {
      return false;
    }
  }
  if (itemTo === '/accreditation') {
    if (
      pathname === '/accreditation/minutes' ||
      pathname.startsWith('/accreditation/minutes/')
    ) {
      return false;
    }
  }
  return pathname === itemTo || pathname.startsWith(`${itemTo}/`);
}

export function findActiveSectionAndItem(
  pathname: string,
  role: UserRole,
): { section: ModuleSectionConfig; item: NavItemConfig } | null {
  const sections = getVisibleModuleSections(role);
  for (const section of sections) {
    for (const item of section.items) {
      if (isNavItemActive(pathname, item.to)) {
        return { section, item };
      }
    }
  }
  return null;
}
