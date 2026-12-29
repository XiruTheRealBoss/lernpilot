import type { NormalizedAnnouncement } from '../../types';
import { normalize } from '../../utils/announcementParser';

// Rule-based on purpose: the app runs without AI. Anything that could matter to the student wins over promo words.
// Hiding a deadline is worse than showing an advert, so words that also occur in homework (loja, parceria,
// Instagram, a venda) are not promo words on their own.
const MUST_SEE = /\bprova|avaliac|autoriza|reuniao|urgente|atencao|cancelad|suspens|sem aula|feriado|horario|boleto|pagamento|vacina|uniforme obrigatorio|trabalh|entreg|\blicao|\blicoes|tarefa|redacao|exercicio|recuperac|rematricul|prazo|adiad|confirm/;
const PROMO = /inscricoes abertas|matriculas abertas|venha conhecer|\bdescont|promoc|colonia de ferias|curso de ferias|open (house|school)|vagas limitadas|garanta (ja|sua)|indique um amigo|siga (a gente|nosso|nossa)|patrocin|concurso de bolsas|evento aberto|palestra gratuita/;

/** Alex may move these between groups, but the model may never fold them away as school marketing. */
export const isProtected = (notice: Pick<NormalizedAnnouncement, 'text'>) => MUST_SEE.test(normalize(notice.text));

/** School marketing (summer camp, open house, discounts) as opposed to notices the student must read. */
export function isPromo(notice: Pick<NormalizedAnnouncement, 'text'>): boolean {
  return PROMO.test(normalize(notice.text)) && !isProtected(notice);
}
