import { afterAll, beforeEach, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import App from '../../App';
import { useStudyStore } from '../../hooks/useStudy';
import { useAlexStore } from './useAlex';

// Mock notices compute their publication dates when the module loads.
vi.hoisted(() => vi.setSystemTime(new Date(2026, 11, 30, 12)));
afterAll(() => vi.useRealTimers());

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  useAlexStore.setState({ enabled: true, corrections: {} });
  window.history.replaceState(null, '', '/avisos?demo');
  useStudyStore.setState({ tab: 'avisos', tests: [] });
});
const group = (name: string) => within(screen.getByRole('region', { name }));

it('groups the demo notices without any request', () => {
  render(<App />);
  expect(group('Para fazer').getByText(/prova de Matemática/)).toBeVisible();
  expect(group('Para fazer').getByText(/autorização assinada/)).toBeVisible();
  expect(group('Fique sabendo').getByText(/Reunião de pais/)).toBeVisible();
  expect(screen.getByText('Divulgação da escola (1)')).toBeVisible();
  expect(group('Para fazer').getByText(/^Prazo: .* · Sua média nesta matéria está abaixo da meta\.$/)).toBeVisible();
  expect(fetch).not.toHaveBeenCalled();
});

it('lets the student move a notice, keeps the focus and remembers the choice', () => {
  render(<App />);
  fireEvent.change(group('Fique sabendo').getByLabelText('Grupo do aviso de Escola, Coordenação (ClassApp)'), { target: { value: 'todo' } });
  expect(group('Para fazer').getByText(/Reunião de pais/)).toBeVisible();
  expect(group('Para fazer').getByText('Você escolheu este grupo.')).toBeInTheDocument();
  expect(screen.getByText('Aviso movido para Para fazer.')).toHaveAttribute('role', 'status');
  expect(document.activeElement?.tagName).toBe('SUMMARY');
  expect(document.activeElement).toHaveTextContent('Reunião de pais');
  expect(JSON.parse(sessionStorage.getItem('lernpilot:demo:v1:demo-a:alex') ?? '{}').state?.corrections).toEqual({ 'mock-classapp-1': 'todo' });
});

it('never removes an exam from Provas or the lesson list when its notice moves', () => {
  render(<App />);
  fireEvent.change(group('Para fazer').getByLabelText('Grupo do aviso de Matemática, Profa. Ana Paula'), { target: { value: 'promo' } });
  expect(screen.getByText('Divulgação da escola (2)')).toBeVisible();
  act(() => useStudyStore.setState({ tab: 'provas' }));
  expect(screen.getByRole('heading', { name: /^Prova de Matemática$/ })).toBeVisible();
  act(() => useStudyStore.setState({ tab: 'central' }));
  expect(screen.getByRole('button', { name: 'Planejar: Matemática' })).toBeVisible();
  expect(screen.getByRole('button', { name: /^5 avisos/ })).toBeVisible();
});

it('can be switched off and then shows every notice in one plain list', () => {
  render(<App />);
  fireEvent.click(screen.getByLabelText('Alex organiza os avisos'));
  expect(screen.queryByRole('region', { name: 'Para fazer' })).toBeNull();
  expect(screen.getByText(/Colônia de férias/)).toBeVisible();
  expect(screen.getByText('O Alex está desligado. Os avisos aparecem do mais novo para o mais antigo.')).toBeVisible();
});
