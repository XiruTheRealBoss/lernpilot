import type { LyceumOptions, LyceumReport } from '../../server/grading/lyceum-format.ts';

// Entirely invented report card. Only the field names imitate the portal's format.
const semester = (codSubPeriodo: number) => ({ subPeriodo: { codSubPeriodo } });

export const fictionalOptions = (revision: number): LyceumOptions => ({
  connection: 'fixture-lyceum', revision, scale: { min: 0, max: 10 },
  periods: [
    { code: '1', name: '1º Semestre 2027', startsOn: '2027-02-01', endsOn: '2027-06-30' },
    { code: '2', name: '2º Semestre 2027', startsOn: '2027-08-01', endsOn: '2027-12-10' },
  ],
});

/** corrected = the second reading: P1 in mathematics was corrected and P2 was added. */
export const fictionalReport = (corrected = false): LyceumReport => ({
  boletim: { content: [
    { nomeDisciplina: 'MATEMÁTICA', codDisciplina: 'MAT-01', nomeDocente: 'DOCENTE FICTÍCIO', codDocente: 990001,
      faltas: [{ percentualPresenca: '97,5', faltasAcumuladas: 2, faltasPermitidas: 20 }],
      provas: [
        { codigoProva: 'P1_1', nomeProva: '1º Semestre - Prova 1', nota: corrected ? '7,5' : '6,5', formulaNota: '(P1_1+P2_1)/2', periodo: semester(1) },
        { codigoProva: 'P2_1', nomeProva: '1º Semestre - Prova 2', nota: corrected ? 8 : '', periodo: semester(1) },
        { codigoProva: 'D1_1', nomeProva: '1º Semestre - Trabalho', nota: '9,0' },
        { codigoProva: 'P3_1', nomeProva: '1º Semestre - Prova 3', nota: null, periodo: semester(1) },
      ],
      mediaSubperiodos: [{ nota: corrected ? '8,16667' : '7,75', periodo: semester(1) }] },
    { nomeDisciplina: 'LÍNGUA PORTUGUESA', codDisciplina: 'POR-01',
      provas: [
        { codigoProva: 'P1_1', nomeProva: '1º Semestre - Redação', nota: 8.25, periodo: semester(1) },
        { codigoProva: 'P2_1', nomeProva: '1º Semestre - Leitura', nota: 'Dispensado', periodo: semester(1) },
      ] },
  ] },
  provas: [{ subject: 'Matemática', items: [
    { codProva: 'P1_1', dataProva: '17/03/2027 08:00', notaMaxima: '10,0' },
    { codProva: 'P2_1', dataProva: '2027-05-12T08:00:00', notaMaxima: 10 },
  ] }],
});
