import { describe, expect, it } from 'vitest';
import { addDays, countdown, daysBetween, examsPerWeek, localToday, shortDate, splitExams, weekStart, type DatedExam } from './examDates';

const exam = (id: string, scheduledOn: string, title = `Prova ${id}`): DatedExam => ({ id, title, scheduledOn, subjectId: null });

describe('Datum der Prüfungen', () => {
  it('rechnet Tage ohne Zeitzonen- oder Sommerzeitfehler', () => {
    expect(daysBetween('2027-03-10', '2027-03-15')).toBe(5);
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
    expect(daysBetween('2028-02-28', '2028-03-01')).toBe(2); // Schaltjahr
    expect(daysBetween('2027-03-27', '2027-03-29')).toBe(2); // Sommerzeit in Europa
    expect(addDays('2027-12-31', 1)).toBe('2028-01-01');
  });

  it('nimmt „heute“ aus dem Kalender des Browsers, nicht aus UTC', () => {
    expect(localToday(new Date(2027, 0, 5, 23, 59))).toBe('2027-01-05');
    expect(localToday(new Date(2027, 0, 6, 0, 1))).toBe('2027-01-06');
  });

  it('beschreibt den Abstand in einfachen Worten', () => {
    expect(countdown('2027-03-15', '2027-03-15')).toBe('Hoje');
    expect(countdown('2027-03-16', '2027-03-15')).toBe('Amanhã');
    expect(countdown('2027-03-20', '2027-03-15')).toBe('Faltam 5 dias');
    expect(countdown('2027-03-14', '2027-03-15')).toBe('Ontem');
    expect(countdown('2027-03-10', '2027-03-15')).toBe('Há 5 dias');
  });

  it('zeigt das Jahr nur, wenn es nicht das aktuelle ist', () => {
    expect(shortDate('2027-03-05', '2027-01-01')).toBe('05/03');
    expect(shortDate('2028-03-05', '2027-01-01')).toBe('05/03/2028');
    expect(shortDate('2028-03-05')).toBe('05/03');
  });

  it('trennt kommende und vergangene Prüfungen, heute zählt als kommend', () => {
    const { upcoming, past } = splitExams([
      exam('c', '2027-04-01'), exam('a', '2027-03-15'), exam('old', '2027-03-01'), exam('older', '2027-02-01'), exam('b', '2027-03-15', 'Aaa'),
    ], '2027-03-15');
    expect(upcoming.map(item => item.id)).toEqual(['b', 'a', 'c']);
    expect(past.map(item => item.id)).toEqual(['old', 'older']);
  });
});

describe('Provas por semana', () => {
  it('beginnt die Woche am Montag', () => {
    expect(weekStart('2027-03-15')).toBe('2027-03-15'); // Montag
    expect(weekStart('2027-03-21')).toBe('2027-03-15'); // Sonntag
    expect(weekStart('2027-01-01')).toBe('2026-12-28'); // Jahreswechsel
  });

  it('zählt acht Wochen und lässt Vergangenes und Späteres weg', () => {
    const today = '2027-03-17'; // Mittwoch
    const weeks = examsPerWeek([
      exam('montag-vorbei', '2027-03-15'), exam('heute', '2027-03-17'), exam('sonntag', '2027-03-21'),
      exam('naechste', '2027-03-22'), exam('naechste-2', '2027-03-28'), exam('letzte', '2027-05-09'), exam('zu-spaet', '2027-05-10'),
    ], today);
    expect(weeks).toHaveLength(8);
    expect(weeks[0]).toEqual({ start: '2027-03-15', end: '2027-03-21', count: 2 });
    expect(weeks[1]).toEqual({ start: '2027-03-22', end: '2027-03-28', count: 2 });
    expect(weeks[7]).toEqual({ start: '2027-05-03', end: '2027-05-09', count: 1 });
    expect(weeks.reduce((sum, week) => sum + week.count, 0)).toBe(5);
  });

  it('liefert leere Wochen ohne Prüfungen und über den Jahreswechsel', () => {
    const weeks = examsPerWeek([exam('neujahr', '2027-01-01')], '2026-12-30', 2);
    expect(weeks).toEqual([
      { start: '2026-12-28', end: '2027-01-03', count: 1 },
      { start: '2027-01-04', end: '2027-01-10', count: 0 },
    ]);
    expect(examsPerWeek([], '2027-03-17').every(week => week.count === 0)).toBe(true);
  });
});
