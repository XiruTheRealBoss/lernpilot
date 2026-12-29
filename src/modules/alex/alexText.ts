import type { NoticeLabel, NoticeReason } from '../../shared/contracts/alex';
import type { ForYou } from './organize';

/** Every sentence Alex can show, in one place for translation. He never writes text of his own. */
export const alexText = {
  toggle: 'Alex organiza os avisos',
  about: 'O Alex, assistente do Lernpilot, separou estes avisos em grupos e pôs os prazos mais próximos primeiro. Ele pode errar: mude o grupo quando precisar.',
  off: 'O Alex está desligado. Os avisos aparecem do mais novo para o mais antigo.',
  groups: { todo: 'Para fazer', info: 'Fique sabendo', past: 'Já passou', promo: 'Divulgação da escola' },
  todoEmpty: 'Nada para fazer nos avisos.',
  move: 'Grupo',
  moveLabel: (sender: string) => `Grupo do aviso de ${sender}`,
  moved: (label: NoticeLabel) => `Aviso movido para ${alexText.groups[label]}.`,
  corrected: 'Você escolheu este grupo.',
  due: (day: string, reason: NoticeReason) => `${reason === 'exam' ? 'Data' : 'Prazo'}: ${day}`,
  reasons: {
    exam: 'Fala de prova.', homework: 'Pede uma tarefa.', document: 'Pede um documento ou assinatura.', payment: 'Fala de pagamento.',
    meeting: 'Avisa de uma reunião.', schedule: 'Fala de calendário ou horário.', promo: 'É divulgação.', other: 'Aviso geral.',
  } satisfies Record<NoticeReason, string>,
  forYou: (hint: ForYou) => hint.kind === 'below_target' ? 'Sua média nesta matéria está abaixo da meta.'
    : hint.days === 0 ? 'Você tem prova desta matéria hoje.'
      : hint.days === 1 ? 'Você tem prova desta matéria amanhã.' : `Você tem prova desta matéria em ${hint.days} dias.`,
};
