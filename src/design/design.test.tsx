import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DesignShell } from './DesignShell';
import { Landing } from './Landing';

describe('ported design', () => {
  it('offers the separate demo and account entry points from the landing page', () => {
    render(<Landing />);

    expect(screen.getByRole('heading', { name: /Toda a sua escola/ })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Abrir demonstração' })).toHaveAttribute('href', '/demo');
    const accountLinks = screen.getAllByRole('link', { name: 'Entrar com minha conta' });
    expect(accountLinks).toHaveLength(2);
    for (const link of accountLinks) expect(link).toHaveAttribute('href', '/account');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('reports menu state, returns focus on Escape and allows the caller to choose a page', () => {
    const go = vi.fn();
    render(
      <DesignShell mode="demo" active="tarefas" items={[
        { id: 'tarefas', href: '/tarefas', label: 'Lições' },
        { id: 'provas', href: '/provas', label: 'Provas', onSelect: go },
      ]}>
        <h1>Conteúdo de teste</h1>
      </DesignShell>,
    );

    const toggle = screen.getByRole('button', { name: 'Abrir menu' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const nav = screen.getByRole('navigation', { name: 'Seções' });
    const tasks = within(nav).getByRole('link', { name: 'Lições' });
    expect(tasks).toHaveAttribute('aria-current', 'page');
    tasks.focus();
    fireEvent.keyDown(tasks, { key: 'Escape' });
    expect(toggle).toHaveFocus();
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(toggle);
    fireEvent.click(within(nav).getByRole('button', { name: 'Provas' }));
    expect(go).toHaveBeenCalledOnce();
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('main')).toContainElement(screen.getByRole('heading', { name: 'Conteúdo de teste' }));
  });
});
