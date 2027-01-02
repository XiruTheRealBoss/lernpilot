import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AccountSession } from '../../shared/contracts/sessions';
import { AccountSessions } from './AccountSessions';
import { accountClient, ApiError } from './client';

const owner = '00000000-0000-4000-8000-000000000001';
const row = (n: number, more: Partial<AccountSession>): AccountSession => ({ id: `00000000-0000-4000-8000-00000000001${n}`, browser: 'chrome', system: 'android', current: false,
  signedInAt: new Date(2027, 0, 2, 8, n).toISOString(), lastActiveAt: new Date(2027, 0, 2, 9, n).toISOString(), ...more });
const here = row(1, { current: true });
const school = row(2, { system: 'chromeos' });
const unknown = row(3, { browser: 'other', system: 'other' });
const onError = vi.fn();

beforeEach(() => { vi.spyOn(accountClient, 'sessions').mockResolvedValue([here, school, unknown]); });
afterEach(() => { vi.restoreAllMocks(); onError.mockReset(); });

it('shows device and time and has no button for the device in use', async () => {
  render(<AccountSessions owner={owner} onError={onError} />);
  expect(await screen.findByText('Chromebook, com Chrome')).toBeInTheDocument();
  expect(screen.getByText('Este aparelho. Entrou em 02/01, 8h01.')).toBeInTheDocument();
  expect(screen.getByText('Entrou em 02/01, 8h02. Último uso em 02/01, 9h02.')).toBeInTheDocument();
  expect(screen.getByText('Aparelho desconhecido')).toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: /^Desconectar .*, que entrou/ })).toHaveLength(2);
});

it('signs out one device, then all others, and says so', async () => {
  const end = vi.spyOn(accountClient, 'endSessions').mockResolvedValueOnce({ ended: 1, confirmed: true }).mockResolvedValueOnce({ ended: 1, confirmed: false });
  render(<AccountSessions owner={owner} onError={onError} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Desconectar Chromebook, com Chrome, que entrou em 02/01, 8h02' }));
  expect(await screen.findByText('Aparelho desconectado.')).toBeInTheDocument();
  expect(end).toHaveBeenLastCalledWith(owner, school.id);
  expect(screen.queryByText('Chromebook, com Chrome')).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Onde a conta está aberta' })).toHaveFocus();
  fireEvent.click(screen.getByRole('button', { name: 'Desconectar todos os outros' }));
  expect(await screen.findByText(/ainda não confirmou/)).toBeInTheDocument();
  expect(end).toHaveBeenLastCalledWith(owner, undefined);
  expect(screen.getByText('A conta só está aberta aqui.')).toBeInTheDocument();
});

it('keeps the list when signing out fails and can load again', async () => {
  const failure = new ApiError(503, 'INFRASTRUCTURE_UNAVAILABLE', 'x');
  vi.mocked(accountClient.sessions).mockRejectedValueOnce(failure);
  vi.spyOn(accountClient, 'endSessions').mockRejectedValue(failure);
  render(<AccountSessions owner={owner} onError={onError} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Tentar novamente' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Desconectar todos os outros' }));
  await waitFor(() => expect(onError).toHaveBeenCalledTimes(2));
  expect(screen.getByText('Chromebook, com Chrome')).toBeInTheDocument();
});
