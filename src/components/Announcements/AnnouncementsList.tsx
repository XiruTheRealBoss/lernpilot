import { locale, t } from '../../i18n';
import { subjectName } from '../../i18n/subjects';
import type { NormalizedAnnouncement } from '../../types';
import { Chevron } from '../../design/DesignUi';
import '../../design/design.css';
import '../../design/supporting-pages.css';

interface AnnouncementsListProps {
  announcements: NormalizedAnnouncement[];
  /** School marketing already separated by the school-hub rule; shown folded below the real notices. */
  promos?: NormalizedAnnouncement[];
}

const byNewest = (a: NormalizedAnnouncement, b: NormalizedAnnouncement) =>
  (b.creationTime?.getTime() ?? 0) - (a.creationTime?.getTime() ?? 0);

/** One row per notice: the start of the text, then course, teacher and date. A tap shows the whole text in place. */
function NoticeCard({ announcement }: { announcement: NormalizedAnnouncement }) {
  return (
    <details className="lp-design-card group">
      <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
        <span className="min-w-0">
          <span className="line-clamp-3 whitespace-pre-line break-words font-semibold group-open:line-clamp-none group-open:font-normal">{announcement.text}</span>
          <span className="lp-supporting-muted mt-1 block text-xs tabular-nums">
            {subjectName(announcement.courseName)}, {announcement.teacherName} · {formatAnnouncementDate(announcement.creationTime)}
          </span>
        </span>
        <Chevron className="group-open:rotate-90" />
      </summary>
      <p className="lp-supporting-notice-label">{t('Aviso de exemplo, sem conexão com a escola.')}</p>
    </details>
  );
}

function formatAnnouncementDate(date: Date | null): string {
  if (!date) return t('Sem data');
  return new Intl.DateTimeFormat(locale(), { day: '2-digit', month: '2-digit', year: 'numeric' }).format(date);
}

/** Lista de anúncios das professoras nas últimas 2 semanas. */
export function AnnouncementsList({ announcements, promos = [] }: AnnouncementsListProps) {
  if (announcements.length === 0 && promos.length === 0) return null;

  const sorted = [...announcements].sort(byNewest);

  return (
    <section className="space-y-4" aria-label={t('Avisos')}>
      <ul className="space-y-3">
        {sorted.map((announcement) => (
          <li key={announcement.id}><NoticeCard announcement={announcement} /></li>
        ))}
      </ul>
      {promos.length > 0 && (
        <details className="group/promos space-y-3">
          <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold [&::-webkit-details-marker]:hidden"><Chevron className="group-open/promos:rotate-90" />{t('Divulgação da escola ({n})', { n: promos.length })}</summary>
          <p className="lp-supporting-muted text-sm">{t('Estes ficam separados para não esconder os avisos que importam.')}</p>
          <ul className="space-y-3">
            {[...promos].sort(byNewest).map((announcement) => (
              <li key={announcement.id}><NoticeCard announcement={announcement} /></li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
