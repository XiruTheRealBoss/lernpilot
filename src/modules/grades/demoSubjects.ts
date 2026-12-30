import type { LegacySubject } from './engine';

/** First semester closed at `closed`; in the second, Prova C is still open. Report card and statistics read the same grades. */
const subject = (nomeDisciplina: string, first: [exam: number, work: number, closed: number], second: [exam: number, work: number]): LegacySubject => ({
  nomeDisciplina,
  provas: [
    { codigoProva: 'P1_1', nomeProva: 'Prova A', nota: first[0], periodo: { subPeriodo: { codSubPeriodo: '1' } }, formulaNota: '(PR1+DS1)/2' },
    { codigoProva: 'D1_1', nomeProva: 'Atividade A', nota: first[1], periodo: { subPeriodo: { codSubPeriodo: '1' } } },
    { codigoProva: 'P1_2', nomeProva: 'Prova B', nota: second[0], periodo: { subPeriodo: { codSubPeriodo: '2' } }, formulaNota: '(PR2+DS2)/2' },
    { codigoProva: 'P2_2', nomeProva: 'Prova C', nota: null, periodo: { subPeriodo: { codSubPeriodo: '2' } } },
    { codigoProva: 'D1_2', nomeProva: 'Atividade B', nota: second[1], periodo: { subPeriodo: { codSubPeriodo: '2' } } },
  ],
  mediaSubperiodos: [{ nota: first[2], periodo: { subPeriodo: { codSubPeriodo: '1' } } }],
});

/** Invented grades, the same subjects as in the demo lessons. */
export const demoSubjects: readonly LegacySubject[] = [
  subject('Matemática', [6, 8, 7], [4, 6]),
  subject('Português', [8, 8, 8], [7, 8]),
  subject('História', [5, 6, 5.5], [6, 6]),
  subject('Inglês', [9, 9, 9], [8, 9]),
];
