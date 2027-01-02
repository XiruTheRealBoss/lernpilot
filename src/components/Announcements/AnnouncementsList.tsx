import type { ReactNode } from 'react';
import { locale, t } from '../../i18n';
import { subjectName } from '../../i18n/subjects';
import type { NormalizedAnnouncement } from '../../types';
import { Chevron } from '../../design/DesignUi';
import '../../design/design.css';
import '../../design/supporting-pages.css';

interface AnnouncementsListProps {
  announcements: NormalizedAnnouncement[];
}

const byNewest = (a: NormalizedAnnouncement, b: NormalizedAnnouncement) =>
  (b.creationTime?.getTime() ?? 0) - (a.creationTime?.getTime() ?? 0);

/** One row per notice: the start of the text, then course, teacher and date. A tap shows the whole text in place. */
export function NoticeCard({ announcement, hint, children }: { announcement: NormalizedAnnouncement; hint?: ReactNode; children?: ReactNode }) {
  return (
    <details className="lp-design-card group">
      <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
        <span className="min-w-0">
          <span className="line-clamp-3 whitespace-pre-line break-words font-semibold group-open:line-clamp-none group-open:font-normal">{announcement.text}</span>
          <span className="lp-supporting-muted mt-1 block text-xs tabular-nums">
            {subjectName(announcement.courseName)}, {announcement.teacherName} · {formatAnnouncementDate(announcement.creationTime)}
          </span>
          {hint && <span className="mt-1 block text-sm">{hint}</span>}
        </span>
        <Chevron className="group-open:rotate-90" />
      </summary>
      {children}
      <p className="lp-supporting-notice-label">{t('Aviso de exemplo, sem conexão com a escola.')}</p>
    </details>
  );
}

function formatAnnouncementDate(date: Date | null): string {
  if (!date) return t('Sem data');
  return new Intl.DateTimeFormat(locale(), { day: '2-digit', month: '2-digit', year: 'numeric' }).format(date);
}

/** Lista de anúncios das professoras nas últimas 2 semanas. */
export function AnnouncementsList({ announcements }: AnnouncementsListProps) {
  if (announcements.length === 0) return null;

  const sorted = [...announcements].sort(byNewest);

  return (
    <section className="space-y-4" aria-label={t('Avisos')}>
      <ul className="space-y-3">
        {sorted.map((announcement) => (
          <li key={announcement.id}><NoticeCard announcement={announcement} /></li>
        ))}
      </ul>
    </section>
  );
}
