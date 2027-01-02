import { useEffect, useRef, useState, type ComponentType } from 'react';
import type { GradeCatalog, GradingResult } from '../../shared/contracts/grading';
import { ApiError, gradingClient, type AccountUser } from '../account/client';
import { t } from '../../i18n';
import { gradeCategory } from './engine';
import { USUAL_RULES, type GradeDraft, type ProfileDraft } from './GradeCenterForms';
import { GradeCenterView, type GradeCenterViewProps } from './GradeCenterView';

/** What the account page remembers while the grades are off the screen. */
export interface GradePlace { subjectId?: string; periodId?: string; draft?: GradeDraft; /** New grades half typed in the other subjects and periods. */ parked?: Record<string, GradeDraft | undefined>; /** The grade being changed, and what was typed for it. */ editing?: string; edit?: GradeDraft; profile?: ProfileDraft; catalog?: { subject?: GradeDraft; period?: GradeDraft }; /** The draft came from Provas: show its form. */ show?: boolean }

export function GradeCenter({ user, onError, view: View = GradeCenterView, place = {} }: {
  user: AccountUser;
  onError: (failure: unknown) => void;
  view?: ComponentType<GradeCenterViewProps>;
  place?: GradePlace;
}) {
  const owner = user.id;
  const [catalog, setCatalog] = useState<GradeCatalog | null>(null);
  const [subjectId, setSubjectId] = useState(place.subjectId ?? '');
  const [periodId, setPeriodId] = useState(place.periodId ?? '');
  const [revision, setRevision] = useState(0);
  const [snapshot, setSnapshot] = useState<{ key: string; result: GradingResult }>();
  const [loadError, setLoadError] = useState<{ key: string; message: string }>();
  const [targetSnapshot, setTargetSnapshot] = useState<{ key: string; value: number | null }>();
  const [targetError, setTargetError] = useState<{ key: string; message: string }>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [editing, setEditing] = useState(place.editing);
  const [deleting, setDeleting] = useState<string>();
  const running = useRef(false);
  const targetSaving = useRef<Promise<unknown>>(Promise.resolve());
  const mounted = useRef(false);
  const editor = useRef<HTMLDivElement>(null);
  const key = `${subjectId}/${periodId}/${revision}`;
  // The last answer stays on screen while the same subject and period load again, so the page keeps its place.
  const shown = snapshot?.key.startsWith(`${subjectId}/${periodId}/`) && loadError?.key !== key ? snapshot : undefined;
  const data = shown?.result;

  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { Object.assign(place, { subjectId, periodId, editing }); }, [place, subjectId, periodId, editing]);
  useEffect(() => { if (editing) editor.current?.focus(); }, [editing]);
  useEffect(() => { if (data && (data.profiles.length || data.entries.length) && place.show && editor.current) { place.show = false; editor.current.focus(); } }, [data, place]);
  useEffect(() => {
    let active = true;
    void gradingClient.catalog(owner).then(value => {
      if (!active) return;
      setCatalog(value);
      setSubjectId(current => current || value.subjects.find(s => !s.archived)?.id || value.subjects[0]?.id || '');
      setPeriodId(current => current || value.periods.find(p => !p.archived)?.id || value.periods[0]?.id || '');
    }).catch((failure: unknown) => {
      if (active) { setError(message(failure)); onError(failure); }
    });
    return () => { active = false; };
  }, [owner, onError, revision]);
  useEffect(() => {
    if (!subjectId || !periodId) return;
    let active = true;
    void gradingClient.scope(owner, { subjectId, periodId }).then(result => {
      if (active) setSnapshot({ key, result });
    }).catch((failure: unknown) => {
      if (active) { setLoadError({ key, message: message(failure) }); onError(failure); }
    });
    return () => { active = false; };
  }, [owner, onError, subjectId, periodId, key]);
  useEffect(() => {
    if (!subjectId || !periodId) return;
    let active = true;
    // A target typed just before this reload must reach the server first.
    void targetSaving.current.then(() => gradingClient.target(owner, { subjectId, periodId })).then(result => {
      if (active) { setTargetSnapshot({ key, value: result.target }); setTargetError(undefined); }
    }).catch((failure: unknown) => {
      if (active) { setTargetError({ key, message: t('Não foi possível carregar sua meta.') }); onError(failure); }
    });
    // Coming back to this scope must wait for the current target instead of showing the old one.
    return () => { active = false; setTargetSnapshot(undefined); };
  }, [owner, onError, subjectId, periodId, key]);

  function message(failure: unknown) {
    if (failure instanceof ApiError && failure.code === 'GRADE_CONFLICT') return t('O perfil mudou em outra aba. Atualize a lista antes de editar.');
    return failure instanceof ApiError ? failure.message : t('Não deu certo agora. Tente de novo daqui a pouco.');
  }
  function perform(work: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true); setError(''); setSaved(false);
    void work().then(() => {
      if (!mounted.current) return;
      place.edit = undefined;
      setEditing(undefined); setDeleting(undefined); setRevision(value => value + 1);
    }).catch((failure: unknown) => {
      if (mounted.current) { setError(message(failure)); onError(failure); }
    }).finally(() => {
      running.current = false;
      if (mounted.current) setBusy(false);
    });
  }

  // A subject of the student's own starts with the usual rules, so that the average and the goal are there from the first grade.
  const started = useRef(new Set<string>());
  useEffect(() => {
    const scope = `${subjectId}/${periodId}`;
    const open = [catalog?.subjects.find(row => row.id === subjectId), catalog?.periods.find(row => row.id === periodId)].every(row => row && !row.archived);
    if (!data || !open || running.current || data.profiles.length || data.entries.some(grade => grade.fixture_external_id) || started.current.has(scope)) return;
    started.current.add(scope);
    perform(async () => { await gradingClient.profile(owner, { subjectId, periodId, rules: USUAL_RULES, basedOn: null }); });
  });

  function leave(nextSubject: string, nextPeriod: string) {
    place.parked = { ...place.parked, [`${subjectId}/${periodId}`]: place.draft };
    place.draft = place.parked[`${nextSubject}/${nextPeriod}`];
    place.edit = place.profile = undefined;
    setEditing(undefined); setDeleting(undefined); setSaved(false);
  }

  function saveTarget(target: number | null): Promise<boolean> {
    setTargetError(undefined);
    // One after another, so the last typed target always wins.
    const saving = targetSaving.current.then(() => gradingClient.saveTarget(owner, { subjectId, periodId, target }))
      .then(() => { if (mounted.current) setTargetError(undefined); return true; })
      .catch((failure: unknown) => {
        if (mounted.current) { setTargetError({ key, message: t('Sua meta não foi salva. Tente de novo.') }); onError(failure); }
        return false;
      });
    targetSaving.current = saving;
    return saving;
  }

  const subject = catalog?.subjects.find(row => row.id === subjectId);
  const period = catalog?.periods.find(row => row.id === periodId);
  const archived = Boolean(subject?.archived || period?.archived);
  const scope = { subjectId, periodId };
  const manual = data?.profiles.find(row => row.origin === 'manual');
  const currentProfile = data?.profiles.find(row => row.id === data.calculation?.profileId);
  const rules = currentProfile?.rules ?? null;
  const editedGrade = data?.entries.find(grade => grade.id === editing);

  const entries = data?.entries.map(grade => ({
    grade,
    editable: !archived && grade.source === 'manual' && grade.fixture_external_id === null,
    adjustable: !archived && grade.fixture_external_id !== null && grade.grade_kind === 'assessment',
    categoryName: rules?.categories.find(row => row.id === gradeCategory(grade))?.name,
    value: grade.personal_value ?? grade.value,
    weight: grade.personal_weight ?? grade.weight,
    personallyEdited: grade.personal_value !== null || grade.personal_weight !== null,
    origin: grade.fixture_external_id ? (grade.fixture_external_id.startsWith('fixture') ? t('Importação fictícia') : t('Importado do Lyceum')) : grade.source === 'manual' ? t('Registro manual') : t('Outro registro'),
    conflicted: data.conflictedGradeIds.includes(grade.id),
  })) ?? [];

  return (
    <View
      email={user.email} catalog={catalog} scope={scope} subject={subject} period={period}
      archived={archived} saved={saved} busy={busy || (shown !== undefined && shown.key !== key)} error={error} loadError={loadError?.key === key ? loadError.message : undefined}
      revision={revision} scopeKey={shown?.key ?? key} data={data}
      target={targetSnapshot?.key === key ? targetSnapshot.value : undefined}
      targetError={targetError?.key === key ? targetError.message : undefined} rules={rules} profileId={currentProfile?.id ?? null}
      editedGrade={editedGrade} draft={editedGrade ? place.edit : place.draft} profileDraft={place.profile} catalogDrafts={place.catalog ??= {}} deleting={deleting} editor={editor} entries={entries}
      actions={{
        selectSubject: id => { leave(id, periodId); setSubjectId(id); },
        selectPeriod: id => { leave(subjectId, id); setPeriodId(id); },
        saveSubject: (input, id) => perform(async () => {
          const saved = await gradingClient.subject(owner, input, id);
          if (!id) delete place.catalog?.subject;
          if (mounted.current) { if (!id) leave(saved.id, periodId); setSubjectId(saved.id); }
        }),
        savePeriod: (input, id) => perform(async () => {
          const saved = await gradingClient.period(owner, input, id);
          if (!id) delete place.catalog?.period;
          if (mounted.current) { if (!id) leave(subjectId, saved.id); setPeriodId(saved.id); }
        }),
        saveTarget,
        saveProfile: newRules => perform(async () => {
          await gradingClient.profile(owner, { ...scope, rules: newRules, basedOn: manual?.id ?? null });
          place.profile = undefined;
        }),
        createGrade: input => (!data?.entries.some(grade => input.label && grade.label === input.label && grade.recorded_on === input.recordedOn)
          || window.confirm(t('Você já tem “{name}” neste dia. Adicionar de novo?', { name: input.label ?? '' }))) && perform(async () => { await gradingClient.create(owner, input); place.draft = { label: '' }; setSaved(true); }),
        updateGrade: (id, input) => perform(async () => { await gradingClient.edit(owner, id, input); setSaved(true); }),
        // One after another; repeating a partly saved list is harmless.
        assignCategories: grades => perform(async () => {
          for (const { id, input } of grades) await gradingClient.edit(owner, id, input);
        }),
        keepProfile: draft => { place.profile = draft; },
        keepDraft: draft => { if (editedGrade) place.edit = draft; else place.draft = draft; },
        cancelEdit: () => { place.edit = undefined; setEditing(undefined); },
        editGrade: id => { place.edit = undefined; setEditing(id); setDeleting(undefined); },
        requestDelete: setDeleting,
        removeGrade: id => perform(async () => { await gradingClient.remove(owner, id); }),
        cancelDelete: () => setDeleting(undefined),
        refresh: () => { setError(''); setRevision(value => value + 1); },
      }}
    />
  );
}
