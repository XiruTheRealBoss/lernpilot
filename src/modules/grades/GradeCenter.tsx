import { useEffect, useRef, useState, type ComponentType } from 'react';
import type { GradeCatalog, GradingResult } from '../../shared/contracts/grading';
import { ApiError, gradingClient, type AccountUser } from '../account/client';
import { GradeCenterView, type GradeCenterViewProps } from './GradeCenterView';
import { accountOverview, describeGrades } from './overview';

export function GradeCenter({ user, onError, onLogout, view: View = GradeCenterView }: {
  user: AccountUser;
  onError: (failure: unknown) => void;
  onLogout: () => void;
  view?: ComponentType<GradeCenterViewProps>;
}) {
  const owner = user.id;
  const [catalog, setCatalog] = useState<GradeCatalog | null>(null);
  const [subjectId, setSubjectId] = useState('');
  const [periodId, setPeriodId] = useState('');
  const [revision, setRevision] = useState(0);
  const [snapshot, setSnapshot] = useState<{ key: string; result: GradingResult }>();
  const [loadError, setLoadError] = useState<{ key: string; message: string }>();
  const [targetSnapshot, setTargetSnapshot] = useState<{ key: string; value: number | null }>();
  const [targetError, setTargetError] = useState<{ key: string; message: string }>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<string>();
  const [deleting, setDeleting] = useState<string>();
  const running = useRef(false);
  const targetSaving = useRef<Promise<unknown>>(Promise.resolve());
  const mounted = useRef(false);
  const editor = useRef<HTMLDivElement>(null);
  const key = `${subjectId}/${periodId}/${revision}`;
  const data = snapshot?.key === key ? snapshot.result : undefined;

  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { if (editing) editor.current?.focus(); }, [editing]);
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
      if (active) { setTargetError({ key, message: 'Não foi possível carregar sua meta.' }); onError(failure); }
    });
    // Coming back to this scope must wait for the current target instead of showing the old one.
    return () => { active = false; setTargetSnapshot(undefined); };
  }, [owner, onError, subjectId, periodId, key]);

  function message(failure: unknown) {
    if (failure instanceof ApiError && failure.code === 'GRADE_CONFLICT') return 'O perfil mudou em outra aba. Atualize a lista antes de editar.';
    return failure instanceof ApiError ? failure.message : 'Não foi possível concluir a solicitação.';
  }
  function perform(work: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true); setError('');
    void work().then(() => {
      if (!mounted.current) return;
      setEditing(undefined); setDeleting(undefined); setRevision(value => value + 1);
    }).catch((failure: unknown) => {
      if (mounted.current) { setError(message(failure)); onError(failure); }
    }).finally(() => {
      running.current = false;
      if (mounted.current) setBusy(false);
    });
  }

  function saveTarget(target: number | null): Promise<boolean> {
    setTargetError(undefined);
    // One after another, so the last typed target always wins.
    const saving = targetSaving.current.then(() => gradingClient.saveTarget(owner, { subjectId, periodId, target }))
      .then(() => { if (mounted.current) setTargetError(undefined); return true; })
      .catch((failure: unknown) => {
        if (mounted.current) { setTargetError({ key, message: 'Sua meta não foi salva. Tente de novo.' }); onError(failure); }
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
  const editedGrade = data?.entries.find(grade => grade.id === editing);

  const { profile: currentProfile, rules = null, entries = [] } = data ? describeGrades(data, archived) : {};

  /** Reads all subjects of the period. One failed subject stops the export, so the sheet never silently lacks one. */
  async function loadOverviews() {
    if (!catalog || !period) return [];
    const subjects = catalog.subjects.filter(row => !row.archived || row.id === subjectId);
    try {
      return await Promise.all(subjects.map(async row => {
        const result = await gradingClient.scope(owner, { subjectId: row.id, periodId: period.id });
        return accountOverview({ subject: row, period, data: result, ...describeGrades(result, row.archived) });
      }));
    } catch (failure) {
      if (mounted.current) onError(failure);
      throw failure;
    }
  }

  return (
    <View
      email={user.email} catalog={catalog} scope={scope} subject={subject} period={period}
      archived={archived} busy={busy} error={error} loadError={loadError?.key === key ? loadError.message : undefined}
      revision={revision} scopeKey={key} data={data}
      target={targetSnapshot?.key === key ? targetSnapshot.value : undefined}
      targetError={targetError?.key === key ? targetError.message : undefined} rules={rules} profileId={currentProfile?.id ?? null}
      editedGrade={editedGrade} deleting={deleting} editor={editor} entries={entries}
      actions={{
        logout: onLogout,
        selectSubject: id => { setEditing(undefined); setDeleting(undefined); setSubjectId(id); },
        selectPeriod: id => { setEditing(undefined); setDeleting(undefined); setPeriodId(id); },
        saveSubject: (input, id) => perform(async () => {
          const saved = await gradingClient.subject(owner, input, id);
          if (mounted.current) setSubjectId(saved.id);
        }),
        savePeriod: (input, id) => perform(async () => {
          const saved = await gradingClient.period(owner, input, id);
          if (mounted.current) setPeriodId(saved.id);
        }),
        saveTarget,
        saveProfile: newRules => perform(async () => {
          await gradingClient.profile(owner, { ...scope, rules: newRules, basedOn: manual?.id ?? null });
        }),
        createGrade: input => perform(async () => { await gradingClient.create(owner, input); }),
        updateGrade: (id, input) => perform(async () => { await gradingClient.edit(owner, id, input); }),
        cancelEdit: () => setEditing(undefined),
        editGrade: id => { setEditing(id); setDeleting(undefined); },
        requestDelete: setDeleting,
        removeGrade: id => perform(async () => { await gradingClient.remove(owner, id); }),
        cancelDelete: () => setDeleting(undefined),
        loadOverviews,
        refresh: () => { setError(''); setRevision(value => value + 1); },
      }}
    />
  );
}
