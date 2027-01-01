import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError, portalClient } from '../account/client';
import type { PortalPreview, PortalPreviewGrade } from '../../shared/contracts/portal-import';
import { PortalImportPage } from './PortalImportPage';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const user = { id: uuid(1), email: 'example@example.test' };
const scale = { min: 0, max: 10 };
const grade = (n: number, change: Partial<PortalPreviewGrade> = {}): PortalPreviewGrade => ({
  externalId: `MAT:${n}`, subject: 'MAT', period: '1', kind: 'assessment', label: `Prova ${n}`, value: 7.5, scale, weight: null,
  recordedOn: '2027-03-17', status: 'new', reason: null, previous: null, personalValue: null, personalWeight: null, ...change });
const preview = (change: Partial<PortalPreview> = {}): PortalPreview => ({
  fictional: true, revision: 3, receivedAt: '2027-07-01T10:00:00+00:00', missing: 0, notices: [], grades: [grade(1), grade(2, { externalId: 'POR:2', subject: 'POR' })],
  subjects: [{ externalId: 'MAT', name: 'Matemática', linkedId: null, suggestedId: uuid(2) }, { externalId: 'POR', name: 'Português', linkedId: null, suggestedId: null }],
  periods: [{ externalId: '1', name: '1º Semestre', linkedId: uuid(4), suggestedId: null, startsOn: '2027-02-01', endsOn: '2027-06-30' }],
  catalog: { subjects: [{ id: uuid(2), name: 'Matemática', archived: false }, { id: uuid(3), name: 'Antiga', archived: true }],
    periods: [{ id: uuid(4), name: 'Meu semestre', archived: false, starts_on: '2027-02-01', ends_on: '2027-06-30' }] }, ...change });

afterEach(() => { vi.restoreAllMocks(); });
function setup(...results: (PortalPreview | null)[]) {
  const load = vi.spyOn(portalClient, 'preview');
  results.forEach(result => load.mockResolvedValueOnce(result));
  const confirm = vi.spyOn(portalClient, 'confirm').mockResolvedValue({ created: 2, updated: 0 });
  vi.spyOn(portalClient, 'connection').mockResolvedValue({ state: 'unavailable' });
  const onError = vi.fn();
  render(<PortalImportPage user={user} onError={onError} onLogout={vi.fn()} />);
  return { load, confirm, onError };
}

it('erklärt ohne Lieferung, wann Noten erscheinen, und zeigt ohne Verbindung kein Passwortfeld', async () => {
  setup(null);
  expect(await screen.findByText(/Quando o Lyceum estiver conectado/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Salvar/ })).not.toBeInTheDocument();
});

it('speichert erst nach der Bestätigung, mit vorgeschlagener Zuordnung', async () => {
  const { confirm } = setup(preview(), preview({ revision: 3, grades: [grade(1, { status: 'unchanged' })] }));
  const save = await screen.findByRole('button', { name: 'Salvar 2 nota(s)' });
  expect(screen.getByLabelText('Matemática (portal)')).toHaveValue(uuid(2));
  expect(screen.queryByRole('option', { name: /Antiga/ })).not.toBeInTheDocument();
  expect(screen.queryByLabelText('1º Semestre (portal)')).not.toBeInTheDocument();
  expect(confirm).not.toHaveBeenCalled();
  fireEvent.click(save);
  expect(await screen.findByText('Importação concluída: 2 nova(s) e 0 atualizada(s).')).toBeInTheDocument();
  expect(confirm).toHaveBeenCalledWith(user.id, { revision: 3, periods: [],
    subjects: [{ externalId: 'MAT', id: uuid(2) }, { externalId: 'POR', id: null }] });
  expect(await screen.findByText('Nada novo para salvar.')).toBeInTheDocument();
});

it('nennt nur erfundene Lesungen fiktiv', async () => {
  setup(preview({ fictional: false }));
  expect(await screen.findByRole('button', { name: 'Salvar 2 nota(s)' })).toBeInTheDocument();
  expect(screen.queryByText(/fictícios/)).not.toBeInTheDocument();
});

it('lässt ein Fach aus und verhindert doppelte Zuordnungen', async () => {
  const { confirm } = setup(preview(), preview());
  const portuguese = await screen.findByLabelText('Português (portal)');
  fireEvent.change(portuguese, { target: { value: uuid(2) } });
  expect(screen.getByRole('alert')).toHaveTextContent('só pode receber uma entrada');
  expect(screen.getByRole('button', { name: 'Salvar 2 nota(s)' })).toBeDisabled();
  fireEvent.change(portuguese, { target: { value: 'skip' } });
  expect(screen.getByText('1 nota(s) deixada(s) de fora por sua escolha.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Salvar 1 nota(s)' }));
  await waitFor(() => expect(confirm).toHaveBeenCalledWith(user.id, expect.objectContaining({ subjects: [{ externalId: 'MAT', id: uuid(2) }] })));
});

it('zeigt Konflikt, Sperrgrund, Hinweise und fehlende Einträge', async () => {
  const previous = { label: 'Prova 1', value: 6.5, scale, weight: null, recordedOn: '2027-03-17' };
  setup(preview({ missing: 2, notices: [{ code: 'invalid_grade', count: 1, examples: ['Português: Leitura'] }], grades: [
    grade(1, { status: 'conflict', previous, personalValue: 9 }), grade(2, { status: 'blocked', reason: 'no_scale', scale: null })] }));
  const conflicts = within(await screen.findByRole('region', { name: 'Conflitos' }));
  expect(conflicts.getByRole('listitem')).toHaveTextContent('Portal: antes 6,5, agora 7,5');
  expect(conflicts.getByText(/Seu ajuste fica como está: nota 9/)).toBeInTheDocument();
  expect(within(screen.getByRole('region', { name: 'Não podem ser importadas' })).getByText('O portal não informou a escala desta nota.')).toBeInTheDocument();
  expect(screen.getByText(/Português: Leitura/)).toBeInTheDocument();
  expect(screen.getByText(/2 nota\(s\) salva\(s\) antes não vieram/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Salvar 1 nota(s)' })).toBeInTheDocument();
});

it('lädt bei einer veralteten Vorschau neu und meldet, dass nichts gespeichert wurde', async () => {
  const { confirm, load, onError } = setup(preview(), preview({ revision: 4 }));
  confirm.mockRejectedValue(new ApiError(409, 'PORTAL_CHANGED', 'x'));
  fireEvent.click(await screen.findByRole('button', { name: 'Salvar 2 nota(s)' }));
  expect(await screen.findByText(/Nada foi salvo/)).toBeInTheDocument();
  await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  expect(onError).toHaveBeenCalled();
});

it('bietet nach einem Ladefehler einen neuen Versuch an', async () => {
  const load = vi.spyOn(portalClient, 'preview').mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce(null);
  render(<PortalImportPage user={user} onError={vi.fn()} onLogout={vi.fn()} />);
  expect(await screen.findByText('Não foi possível carregar a prévia.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Atualizar prévia' }));
  expect(await screen.findByText('Não há notas do portal para conferir.')).toBeInTheDocument();
  expect(load).toHaveBeenCalledTimes(2);
});

it('verwirft eine nie gespeicherte Lesung, bietet das bei übernommenen aber nicht an', async () => {
  const fresh = preview({ periods: [{ ...preview().periods[0], linkedId: null }] });
  const { load } = setup(fresh, null);
  const disconnect = vi.spyOn(portalClient, 'disconnect').mockResolvedValue({ state: 'idle' });
  fireEvent.click(await screen.findByRole('button', { name: 'Descartar esta leitura' }));
  expect(await screen.findByText(/A leitura foi descartada/)).toBeInTheDocument();
  expect(await screen.findByText('Não há notas do portal para conferir.')).toBeInTheDocument();
  expect(disconnect).toHaveBeenCalledExactlyOnceWith(user.id);
  expect(load).toHaveBeenCalledTimes(2);
});

it('hat keinen Knopf zum Verwerfen, wenn schon etwas übernommen wurde', async () => {
  setup(preview());
  expect(await screen.findByRole('button', { name: /Salvar/ })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Descartar/ })).not.toBeInTheDocument();
});
