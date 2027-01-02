import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DesignShell } from './DesignShell';
import { Landing } from './Landing';

describe('ported design', () => {
  it('offers the separate demo and account entry points from the landing page', () => {
    render(<Landing />);

    expect(screen.getByRole('heading', { name: /Toda a sua escola/ })).toBeVisible();
    const demoLinks = screen.getAllByRole('link', { name: 'Abrir demonstração' });
    expect(demoLinks).toHaveLength(2);
    for (const link of demoLinks) expect(link).toHaveAttribute('href', '/demo');
    const accountLinks = screen.getAllByRole('link', { name: 'Entrar na conta de teste' });
    expect(accountLinks).toHaveLength(2);
    for (const link of accountLinks) expect(link).toHaveAttribute('href', '/account');
    expect(vi.mocked(fetch).mock.calls.filter(([address]) => !String(address).startsWith('/design-models/'))).toEqual([]);
  });

  it('shows the sections as a tab bar, the section pages as tabs and lets the caller choose a page', () => {
    const go = vi.fn();
    const account = vi.fn();
    render(
      <DesignShell mode="demo" active="professores" account={{ id: 'privacidade', label: 'Minha conta', href: '/privacidade', onSelect: account }}
        sections={[
          { id: 'licoes', label: 'Lições', pages: [{ id: 'licoes', href: '/tarefas', label: 'Lições' }] },
          { id: 'provas', label: 'Provas', pages: [
            { id: 'provas', href: '/provas', label: 'Próximas', onSelect: go },
            { id: 'professores', href: '/professores', label: 'Professores' },
          ] },
        ]}>
        <h1>Conteúdo de teste</h1>
      </DesignShell>,
    );

    expect(screen.queryByRole('button', { name: 'Abrir menu' })).toBeNull();
    const sections = screen.getByRole('navigation', { name: 'Seções' });
    expect(within(sections).getByRole('link', { name: 'Lições' })).toHaveAttribute('href', '/tarefas');
    expect(within(sections).getByRole('link', { name: 'Lições' })).not.toHaveAttribute('aria-current');
    const provas = within(sections).getByRole('button', { name: 'Provas' });
    expect(provas).toHaveAttribute('aria-current', 'page');

    const tabs = screen.getByRole('navigation', { name: 'Provas' });
    expect(within(tabs).getByRole('link', { name: 'Professores' })).toHaveAttribute('aria-current', 'page');
    fireEvent.click(within(tabs).getByRole('button', { name: 'Próximas' }));
    fireEvent.click(provas);
    expect(go).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByRole('button', { name: 'Minha conta' }));
    expect(account).toHaveBeenCalledOnce();
    expect(screen.getByRole('main')).toContainElement(screen.getByRole('heading', { name: 'Conteúdo de teste' }));
  });

  it('offers no tabs for a single-page section and a way out of the account area', () => {
    render(
      <DesignShell mode="account" active="tasks" exit={{ label: 'Página inicial', href: '/' }}
        sections={[{ id: 'tasks', label: 'Tarefas', pages: [{ id: 'tasks', href: '/account', label: 'Tarefas' }] }]}>
        <p>Conteúdo</p>
      </DesignShell>,
    );

    expect(screen.getAllByRole('navigation')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Página inicial' })).toHaveAttribute('href', '/');
    expect(screen.queryByText('Sair da demonstração')).toBeNull();
  });
});
