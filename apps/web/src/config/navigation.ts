import {
  BarChart3,
  BookOpen,
  ClipboardList,
  KeyRound,
  LucideIcon,
  Search,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Workflow,
} from 'lucide-react';
import { UserRole } from '@rdt/shared';

export type ModuleSectionId = 'quality' | 'information' | 'settings';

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
  badge?: string;
  accent: 'emerald' | 'indigo' | 'slate';
  items: NavItemConfig[];
}

export const MODULE_SECTIONS: ModuleSectionConfig[] = [
  {
    id: 'quality',
    title: 'Módulo de Qualidade',
    shortTitle: 'Qualidade',
    subtitle: 'Mapeamento de processos, fluxogramas, gestão de riscos e não conformidades (RNC).',
    badge: 'Qualidade',
    accent: 'emerald',
    items: [
      {
        to: '/quality/processes',
        label: 'Mapeamento de Processos',
        description: 'Processos por setor, fluxograma visual, atividades geradas e matriz de riscos',
        icon: Workflow,
      },
      {
        to: '/quality',
        label: 'Não Conformidades (RNC)',
        description: 'Abertura, triagem, causa raiz, plano de ação e verificação de eficácia',
        icon: ShieldAlert,
      },
    ],
  },
  {
    id: 'information',
    title: 'Gestão de Informações',
    shortTitle: 'Informações',
    subtitle: 'Comunicados, histórico de decisões entre setores, treinamentos e relatórios.',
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

export function isNavItemActive(pathname: string, itemTo: string): boolean {
  if (itemTo === '/quality') {
    if (pathname === '/quality/processes' || pathname.startsWith('/quality/processes/')) {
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
