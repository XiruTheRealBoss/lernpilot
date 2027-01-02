import { useEffect, useRef, useState } from 'react';
import type { NormalizedAnnouncement } from '../../types';
import { noticeLabel, type NoticeLabel } from '../../shared/contracts/alex';
import type { OrganizedNotice, OrganizedNotices } from './organize';
import { useAlexStore } from './useAlex';
import { AnnouncementsList, NoticeCard } from '../../components/Announcements/AnnouncementsList';
import { alexText } from './alexText';
import { t } from '../../i18n';

const dayFormat = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' });

function Items({ items, onMove }: { items: OrganizedNotice[]; onMove: (id: string, label: NoticeLabel) => void }) {
  return (
    <ul className="space-y-3">
      {items.map(({ notice, label, reason, dueDate, forYou, corrected }) => (
        <li key={notice.id}>
          <NoticeCard announcement={notice} hint={label !== 'promo' && [
            label === 'todo' && dueDate && alexText.due(dayFormat.format(dueDate), reason), forYou && alexText.forYou(forYou),
          ].filter(Boolean).join(' · ')}>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm">
              <p className="lp-supporting-muted">{corrected ? alexText.corrected : alexText.reasons[reason]}</p>
              <label className="flex items-center gap-2">
                <span aria-hidden="true">{alexText.move}</span>
                <select data-notice={notice.id} aria-label={alexText.moveLabel(`${notice.courseName}, ${notice.teacherName}`)} value={label}
                  onChange={(event) => onMove(notice.id, noticeLabel.parse(event.target.value))} className="lp-supporting-field">
                  {noticeLabel.options.map((option) => <option key={option} value={option}>{alexText.groups[option]}</option>)}
                </select>
              </label>
            </div>
          </NoticeCard>
        </li>
      ))}
    </ul>
  );
}

/** Notices in Alex's groups. The student can move any notice or switch him off. */
export function AlexNotices({ organized, all }: { organized: OrganizedNotices; all: NormalizedAnnouncement[] }) {
  const { enabled, setEnabled, correct } = useAlexStore();
  const [moved, setMoved] = useState<{ id: string; label: NoticeLabel } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  // The card is rebuilt in its new group; without this, keyboard users would lose their place.
  useEffect(() => {
    if (!moved) return;
    const select = [...root.current?.querySelectorAll<HTMLElement>('[data-notice]') ?? []].find((node) => node.dataset.notice === moved.id);
    // Focus what is visible: the closed group if there is one, otherwise the closed notice in its new place.
    const folded = [...root.current?.querySelectorAll<HTMLElement>('details:not([open])') ?? []].find((node) => node.contains(select ?? null));
    (folded?.querySelector<HTMLElement>('summary') ?? select)?.focus();
  }, [moved]);
  const move = (id: string, label: NoticeLabel) => { correct(id, label); setMoved({ id, label }); };

  return (
    <div ref={root} className="space-y-6">
      <div className="space-y-1 text-sm">
        <label className="inline-flex min-h-11 items-center gap-2 font-semibold">
          <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} /> {alexText.toggle}
        </label>
        <p className="lp-supporting-muted">{enabled ? alexText.about : alexText.off}</p>
        <p role="status" className="sr-only">{enabled && moved ? alexText.moved(moved.label) : ''}</p>
      </div>
      {!enabled ? <AnnouncementsList announcements={all} /> : <>
        <section aria-label={alexText.groups.todo} className="space-y-3">
          <h2 className="text-lg font-semibold">{alexText.groups.todo} ({organized.todo.length})</h2>
          {organized.todo.length ? <Items items={organized.todo} onMove={move} /> : <p className="lp-supporting-muted text-sm">{alexText.todoEmpty}</p>}
        </section>
        {organized.info.length > 0 && <section aria-label={alexText.groups.info} className="space-y-3">
          <h2 className="text-lg font-semibold">{alexText.groups.info} ({organized.info.length})</h2>
          <Items items={organized.info} onMove={move} />
        </section>}
        {(['past', 'promo'] as const).map((group) => organized[group].length > 0 && (
          <details key={group} className="space-y-3">
            <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold">{group === 'promo' ? t('Divulgação da escola ({n})', { n: organized[group].length }) : `${alexText.groups[group]} (${organized[group].length})`}</summary>
            {group === 'promo' && <p className="lp-supporting-muted text-sm">{t('Estes ficam separados para não esconder os avisos que importam.')}</p>}
            <Items items={organized[group]} onMove={move} />
          </details>
        ))}
      </>}
    </div>
  );
}
