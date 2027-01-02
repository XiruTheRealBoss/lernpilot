import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { GuardianView, OwnGuardian } from '../../shared/contracts/guardian';
import { accountClient, ApiError } from './client';
import GuardianApp from './GuardianApp';
import { GuardianCard } from './GuardianCard';
import LocalAccountApp from './LocalAccountApp';

const token = 'g'.repeat(43);
const owner = '00000000-0000-4000-8000-000000000001';
const at = new Date(2027, 0, 2, 8, 5).toISOString();
const view = (more: Partial<GuardianView> = {}): GuardianView => ({ account: 'a•••@example.test', state: 'none', answeredAt: null, ...more });
const own = (more: Partial<OwnGuardian> = {}): OwnGuardian => ({ state: 'none', needed: true, answeredAt: null, linkUntil: null, ...more });
beforeEach(() => { localStorage.clear(); });
afterEach(() => { window.history.replaceState(null, '', '/'); });

it('lets a guardian allow the account and take it back, and hides the link from the address bar', async () => {
  window.history.replaceState(null, '', `/guardian#token=${token}`);
  vi.spyOn(accountClient, 'viewGuardianLink').mockResolvedValue(view());
  const answer = vi.spyOn(accountClient, 'answerGuardianLink').mockResolvedValueOnce(view({ state: 'allowed', answeredAt: at })).mockResolvedValueOnce(view({ state: 'refused', answeredAt: at }));
  render(<GuardianApp />);
  expect(await screen.findByText('a•••@example.test')).toBeInTheDocument();
  expect(window.location.hash).toBe('');
  const allow = screen.getByRole('button', { name: 'Autorizar' });
  expect(screen.getByLabelText(/Sou mãe, pai ou responsável/)).toBeRequired();
  fireEvent.click(screen.getByLabelText(/Sou mãe, pai ou responsável/));
  fireEvent.click(allow);
  expect(await screen.findByText(/^Você autorizou em 2 de janeiro de 2027/)).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Conta autorizada' })).toHaveFocus();
  expect(answer).toHaveBeenLastCalledWith(token, true);
  fireEvent.click(screen.getByRole('button', { name: 'Retirar a autorização' }));
  expect(await screen.findByRole('heading', { name: 'Conta parada' })).toBeInTheDocument();
  expect(answer).toHaveBeenLastCalledWith(token, false);
  expect(screen.getByRole('button', { name: 'Autorizar de novo' })).toBeInTheDocument();
});

it('says when the link is over and offers another try when the server does not answer', async () => {
  window.history.replaceState(null, '', `/guardian#token=${token}`);
  vi.spyOn(accountClient, 'viewGuardianLink').mockRejectedValueOnce(new ApiError(503, 'X', 'Sem resposta.')).mockRejectedValueOnce(new ApiError(400, 'LINK_INVALID', 'x'));
  render(<GuardianApp />);
  expect(await screen.findByText('Sem resposta.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('O link não é válido ou venceu. Peça um novo ao aluno.');
});

it('gives the student a link once and says what the guardian answered', async () => {
  vi.spyOn(accountClient, 'guardian').mockResolvedValue(own());
  vi.spyOn(accountClient, 'createGuardianLink').mockResolvedValue({ token, until: at });
  const first = render(<GuardianCard owner={owner} onError={vi.fn()} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Criar link para o responsável' }));
  const address = await screen.findByLabelText('Mande este link para o seu responsável');
  expect(address).toHaveValue(`${window.location.origin}/guardian#token=${token}`);
  expect(address).toHaveFocus();
  first.unmount();
  vi.mocked(accountClient.guardian).mockResolvedValue(own({ state: 'allowed', answeredAt: at }));
  render(<GuardianCard owner={owner} onError={vi.fn()} />);
  expect(await screen.findByText(/^O seu responsável autorizou em 2 de janeiro de 2027/)).toBeInTheDocument();
});

it('asks nothing of an adult', async () => {
  const load = vi.spyOn(accountClient, 'guardian').mockResolvedValue(own({ needed: false }));
  const { container } = render(<GuardianCard owner={owner} onError={vi.fn()} />);
  await waitFor(() => expect(load).toHaveBeenCalled());
  await waitFor(() => expect(container).toBeEmptyDOMElement());
});

it('shows a paused account without its data, and lets it be taken away or opened again', async () => {
  const a = { id: owner, email: 'a@example.test' };
  const me = vi.spyOn(accountClient, 'me').mockResolvedValue({ ...a, paused: true });
  const tasks = vi.spyOn(accountClient, 'tasks').mockResolvedValue([]);
  vi.spyOn(accountClient, 'guardian').mockResolvedValue(own({ state: 'refused', answeredAt: at }));
  render(<LocalAccountApp />);
  expect(await screen.findByRole('heading', { name: 'Conta parada' })).toBeInTheDocument();
  expect(screen.getByText('Baixar meus dados')).toBeInTheDocument();
  expect(await screen.findByText('Só quem retirou a autorização pode dar de novo, com o mesmo link.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Criar outro link' })).not.toBeInTheDocument();
  expect(tasks).not.toHaveBeenCalled();
  me.mockResolvedValue(a);
  fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
  expect(await screen.findByRole('region', { name: 'Área protegida' })).toBeInTheDocument();
});
