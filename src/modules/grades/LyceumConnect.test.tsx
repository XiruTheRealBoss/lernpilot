import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { portalClient } from '../account/client';
import type { PortalConnection } from '../../shared/contracts/portal-import';
import { LyceumConnect } from './LyceumConnect';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });
const tick = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
async function setup(first: PortalConnection, offerDates = false) {
  const connection = vi.spyOn(portalClient, 'connection').mockResolvedValueOnce(first);
  const connect = vi.spyOn(portalClient, 'connect').mockResolvedValue({ state: 'waiting' });
  const onDone = vi.fn();
  render(<LyceumConnect owner="a" offerDates={offerDates} onDone={onDone} onError={vi.fn()} />);
  await tick();
  return { connection, connect, onDone };
}

it('erscheint nicht, wenn die Verbindung ausgeschaltet ist', async () => {
  await setup({ state: 'unavailable' });
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});

it('führt von der Anmeldung bis zum Ergebnis und hat kein Passwortfeld', async () => {
  const { connection, connect, onDone } = await setup({ state: 'idle' });
  expect(document.querySelector('input')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Conectar ao Lyceum' }));
  await tick();
  expect(connect).toHaveBeenCalledWith('a', false);
  expect(screen.getByRole('status')).toHaveTextContent('Entre no Lyceum');
  connection.mockResolvedValueOnce({ state: 'help' }).mockResolvedValueOnce({ state: 'done', grades: 206, undated: 149, seconds: 4.5 });
  await tick(1000);
  expect(screen.getByRole('status')).toHaveTextContent('Abra o Boletim');
  await tick(1000);
  await tick(3000);
  expect(screen.getByRole('status')).toHaveTextContent('206 nota(s) lida(s) em 4,5 segundos, 149 sem data');
  expect(onDone).toHaveBeenCalledTimes(1);
});

it('erklärt einen Fehler und wiederholt kein altes Ergebnis', async () => {
  const { connection, connect } = await setup({ state: 'done', grades: 1, undated: 0, seconds: 1 }, true);
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Buscar datas das provas' }));
  await tick();
  expect(connect).toHaveBeenCalledWith('a', true);
  connection.mockResolvedValueOnce({ state: 'failed', reason: 'not_signed_in' });
  await tick(1000);
  expect(screen.getByRole('alert')).toHaveTextContent('antes de você entrar');
  expect(screen.getByRole('button', { name: 'Conectar ao Lyceum' })).toBeEnabled();
});
