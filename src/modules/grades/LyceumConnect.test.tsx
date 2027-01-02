import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError, portalClient } from '../account/client';
import { PORTAL_TERMS, type PortalConnection } from '../../shared/contracts/portal-import';
import { LyceumConnect } from './LyceumConnect';

const at = (minute: number) => `2027-05-01T12:${String(minute).padStart(2, '0')}:00.000Z`;
const connected = (changed: number, checked = changed): PortalConnection =>
  ({ state: 'connected', grades: 206, undated: 149, seconds: 4.5, student: '•••345', changedAt: at(changed), checkedAt: at(checked) });
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });
const tick = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
async function setup(first: PortalConnection, offerDates = false) {
  const connection = vi.spyOn(portalClient, 'connection').mockResolvedValue(first);
  const connect = vi.spyOn(portalClient, 'connect').mockResolvedValue({ state: 'signing_in' });
  const refresh = vi.spyOn(portalClient, 'refresh').mockResolvedValue({ state: 'reading' });
  const disconnect = vi.spyOn(portalClient, 'disconnect').mockResolvedValue({ state: 'idle' });
  const onDone = vi.fn();
  render(<LyceumConnect owner="a" offerDates={offerDates} onDone={onDone} onError={vi.fn()} />);
  await tick();
  return { connection, connect, refresh, disconnect, onDone };
}
const password = () => screen.getByLabelText<HTMLInputElement>('Senha do Lyceum');
async function submit() {
  fireEvent.change(screen.getByLabelText(/^E-mail/), { target: { value: ' aluno@example.test ' } });
  fireEvent.change(password(), { target: { value: ' segredo ' } });
  fireEvent.click(screen.getByRole('radio', { name: /responsável/ }));
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.submit(password().form!);
}

it('erscheint nicht, wenn die Verbindung ausgeschaltet ist', async () => {
  await setup({ state: 'unavailable' });
  expect(document.querySelector('input')).toBeNull();
});

it('meldet sich an, leert das Passwort sofort und zeigt das Ergebnis', async () => {
  const { connection, connect, onDone } = await setup({ state: 'idle' });
  expect(password()).toHaveAttribute('type', 'password');
  const field = password();
  // Nobody signs in without saying who allowed it, nor without the school.
  for (const box of [...screen.getAllByRole('radio'), screen.getByRole('checkbox')]) { expect(box).toBeRequired(); expect(box).not.toBeChecked(); }
  await submit();
  expect(field.value).toBe('');
  expect(connect).toHaveBeenCalledWith('a', { username: 'aluno@example.test', password: ' segredo ', consent: { allowedBy: 'guardian', terms: PORTAL_TERMS, school: true } });
  await tick();
  expect(screen.getByRole('status')).toHaveTextContent('Entrando no Lyceum');
  expect(document.querySelector('input')).toBeNull();
  connection.mockResolvedValue(connected(1));
  await tick(1000);
  expect(screen.getByRole('status')).toHaveTextContent('Notas lidas: 206. Tempo: 4,5 segundos. Sem data no portal: 149.');
  expect(onDone).toHaveBeenCalledTimes(1);
});

it('übernimmt neue Lesungen von selbst, aber nur bei Änderungen', async () => {
  const { connection, onDone } = await setup(connected(1));
  await tick(20_000);
  connection.mockResolvedValue(connected(1, 16));
  await tick(20_000);
  expect(onDone).not.toHaveBeenCalled();
  connection.mockResolvedValue(connected(31));
  await tick(20_000);
  expect(onDone).toHaveBeenCalledTimes(1);
});

it('nutzt für weitere Lesungen kein Passwort und lässt sich trennen', async () => {
  const { connect, refresh, disconnect, onDone } = await setup(connected(1), true);
  fireEvent.click(screen.getByRole('button', { name: 'Buscar datas das provas' }));
  await tick();
  expect(refresh).toHaveBeenCalledWith('a', true);
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
  await tick();
  expect(disconnect).toHaveBeenCalledWith('a');
  // What was read and not saved is gone, so the page looks again.
  expect(onDone).toHaveBeenCalledTimes(1);
  expect(password()).toHaveValue('');
  expect(connect).not.toHaveBeenCalled();
});

it('erklärt Ablehnung, abgelaufene Sitzung und Pause', async () => {
  const { connection, connect } = await setup({ state: 'failed', reason: 'expired' });
  expect(screen.getByRole('alert')).toHaveTextContent('Entre de novo');
  await submit();
  connection.mockResolvedValue({ state: 'failed', reason: 'rejected' });
  await tick(1000);
  expect(screen.getByRole('alert')).toHaveTextContent('não aceitou');
  connect.mockRejectedValue(new ApiError(429, 'PORTAL_PAUSED', 'x'));
  await submit();
  await tick();
  expect(screen.getAllByRole('alert').pop()).toHaveTextContent('Espere 15 minutos');
});

it('stays connected when one answer is lost, and says so only until the next one', async () => {
  const { connection } = await setup(connected(1));
  connection.mockRejectedValueOnce(new Error('offline'));
  await tick(20_000);
  expect(screen.getByText('Não foi possível falar com o servidor local.')).toBeInTheDocument();
  expect(document.querySelector('input[type=password]')).toBeNull();
  await tick(20_000);
  expect(screen.queryByText('Não foi possível falar com o servidor local.')).not.toBeInTheDocument();
});

it('sagt, wenn die Zustimmung der Eltern fehlt', async () => {
  const { connect } = await setup({ state: 'idle' });
  connect.mockRejectedValue(new ApiError(403, 'GUARDIAN_REQUIRED', 'Falta a confirmação do seu responsável. Crie o link em “Minha conta”.'));
  await submit();
  await tick();
  expect(screen.getByRole('alert')).toHaveTextContent('Crie o link em “Minha conta”.');
});
