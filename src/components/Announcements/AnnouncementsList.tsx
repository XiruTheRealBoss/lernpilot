import type { ReactNode } from 'react';
import type { NormalizedAnnouncement } from '../../types';
import { DesignCard } from '../../design/DesignUi';
import '../../design/supporting-pages.css';

interface AnnouncementsListProps {
  announcements: NormalizedAnnouncement[];
  /** Section heading; omit it where the page title already names the notices. */
  heading?: boolean;
}

const byNewest = (a: NormalizedAnnouncement, b: NormalizedAnnouncement) =>
  (b.creationTime?.getTime() ?? 0) - (a.creationTime?.getTime() ?? 0);

export function NoticeCard({ announcement, children }: { announcement: NormalizedAnnouncement; children?: ReactNode }) {
  return (
    <DesignCard>
      <header className="lp-supporting-notice-meta">
        <h3>{announcement.courseName}, {announcement.teacherName}</h3>
        <span className="lp-supporting-muted text-xs tabular-nums">{formatAnnouncementDate(announcement.creationTime)}</span>
      </header>
      <p className="whitespace-pre-line text-sm leading-relaxed">{announcement.text}</p>
      {children}
      <p className="lp-supporting-notice-label">Aviso fictício — conexão desativada.</p>
    </DesignCard>
  );
}

/** Formata a data de criação de um anúncio em pt-BR. */
function formatAnnouncementDate(date: Date | null): string {
  if (!date) return '—';
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(date);
}

/** Lista de anúncios das professoras nas últimas 2 semanas. */
export function AnnouncementsList({ announcements, heading = true }: AnnouncementsListProps) {
  if (announcements.length === 0) return null;

  const sorted = [...announcements].sort(byNewest);

  return (
    <section className={heading ? 'mt-8 space-y-4' : 'space-y-4'} aria-label={heading ? undefined : 'Avisos'}>
      {heading && <h2 className="lp-supporting-subhead">Avisos</h2>}
      <ul className="space-y-3">
        {sorted.map((announcement) => (
          <li key={announcement.id}><NoticeCard announcement={announcement} /></li>
        ))}
      </ul>
    </section>
  );
}
