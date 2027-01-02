import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi, type MockInstance } from 'vitest';
import { accountClient, ApiError } from './client';
import { Feedback } from './Feedback';
import { shrinkImage } from './shrinkImage';

vi.mock('./shrinkImage', () => ({ shrinkImage: vi.fn() }));
const owner = '00000000-0000-4000-8000-000000000001';
const onError = vi.fn();
let send: MockInstance<typeof accountClient.feedback>;
beforeEach(() => {
  send = vi.spyOn(accountClient, 'feedback').mockResolvedValue();
  // jsdom has no dialogs
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});
afterEach(() => { for (const name of ['showModal', 'close'] as const) Reflect.deleteProperty(HTMLDialogElement.prototype, name); });

const open = () => { render(<Feedback owner={owner} page="notas" onError={onError} />); fireEvent.click(screen.getByRole('button', { name: 'Falar com a equipe' })); };
const write = (value: string) => fireEvent.change(screen.getByLabelText('Conte em poucas palavras'), { target: { value } });
const choose = () => fireEvent.change(screen.getByLabelText('Imagem da tela (opcional)'), { target: { files: [new File(['x'], 'ana.png', { type: 'image/png' })] } });

it('sends the kind, the page and the text, then says thank you', async () => {
  open();
  expect(screen.getByRole('button', { name: 'Enviar' })).toBeDisabled();
  fireEvent.click(screen.getByLabelText('Tenho uma ideia'));
  write('  Um modo escuro melhor  ');
  fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
  expect(await screen.findByText('Obrigado! A equipe vai ler.')).toBeInTheDocument();
  expect(send).toHaveBeenCalledExactlyOnceWith({ kind: 'idea', page: 'notas', text: 'Um modo escuro melhor' }, owner);
  fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
  fireEvent.click(screen.getByRole('button', { name: 'Falar com a equipe' }));
  expect(screen.getByLabelText('Conte em poucas palavras')).toHaveValue('');
});

it('shows the picture before it goes and lets it be taken out', async () => {
  vi.mocked(shrinkImage).mockResolvedValue('/9j/AAAA');
  open(); write('Algo sumiu'); choose();
  expect(await screen.findByAltText('Imagem escolhida')).toHaveAttribute('src', 'data:image/jpeg;base64,/9j/AAAA');
  fireEvent.click(screen.getByRole('button', { name: 'Tirar a imagem' }));
  expect(screen.queryByAltText('Imagem escolhida')).not.toBeInTheDocument();
  choose();
  await screen.findByAltText('Imagem escolhida');
  fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
  await waitFor(() => expect(send).toHaveBeenCalledWith(expect.objectContaining({ image: '/9j/AAAA' }), owner));
});

it('keeps the text when a picture cannot be read or sending fails', async () => {
  vi.mocked(shrinkImage).mockRejectedValue(new Error());
  const failure = new ApiError(429, 'RATE_LIMITED', 'Muitas tentativas.');
  send.mockRejectedValue(failure);
  open(); write('Algo sumiu'); choose();
  expect(await screen.findByRole('alert')).toHaveTextContent('Não deu para usar esta imagem. Escolha outra.');
  fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
  expect(await screen.findByText('Muitas tentativas.')).toBeInTheDocument();
  expect(screen.getByLabelText('Conte em poucas palavras')).toHaveValue('Algo sumiu');
  expect(onError).toHaveBeenCalledWith(failure);
});
