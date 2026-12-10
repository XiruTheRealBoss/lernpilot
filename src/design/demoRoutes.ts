import type { AppTab } from '../hooks/useStudy';

export const demoPaths: Record<AppTab, string> = {
  central: '/central',
  licoes: '/tarefas',
  provas: '/provas',
  professores: '/professores',
  notas: '/notas',
  estatisticas: '/estatisticas',
  avisos: '/avisos',
  privacidade: '/privacidade',
};

export function demoTab(path: string): AppTab {
  const normalized = path.replace(/\/$/, '');
  return (Object.entries(demoPaths).find(([, value]) => value === normalized)?.[0] as AppTab | undefined) ?? 'central';
}
