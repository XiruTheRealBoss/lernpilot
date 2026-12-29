import { beforeEach, expect, it } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import App from '../../App';
import { useStudyStore } from '../../hooks/useStudy';
import { useAlexStore } from './useAlex';

beforeEach(() => {
  localStorage.clear();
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
  expect(localStorage.getItem('lernpilot:demo:v1:demo-a:alex')).toContain('mock-classapp-1');
});

it('never removes an exam from Provas or the lesson list when its notice moves', () => {
  render(<App />);
  fireEvent.change(group('Para fazer').getByLabelText('Grupo do aviso de Matemática, Profa. Ana Paula'), { target: { value: 'promo' } });
  expect(screen.getByText('Divulgação da escola (2)')).toBeVisible();
  act(() => useStudyStore.setState({ tab: 'provas' }));
  expect(screen.getByText(/A prova de Matemática foi remarcada/)).toBeVisible();
  act(() => useStudyStore.setState({ tab: 'central' }));
  expect(screen.getAllByText(/A prova de Matemática foi remarcada/).length).toBeGreaterThan(0);
  expect(screen.getByRole('button', { name: /^5 avisos/ })).toBeVisible();
});

it('can be switched off and then shows every notice in one plain list', () => {
  render(<App />);
  fireEvent.click(screen.getByLabelText('Alex organiza os avisos'));
  expect(screen.queryByRole('region', { name: 'Para fazer' })).toBeNull();
  expect(screen.getByText(/Colônia de férias/)).toBeVisible();
  expect(screen.getByText('O Alex está desligado. Os avisos aparecem do mais novo para o mais antigo.')).toBeVisible();
});
