import type { NormalizedAnnouncement } from '../../types';
import { normalize } from '../../utils/announcementParser';

// Rule-based on purpose: the app runs without AI. Anything that could matter to the student wins over promo words.
const MUST_SEE = /\bprova|avaliac|autoriza|reuniao|urgente|atencao|cancelad|suspens|sem aula|feriado|horario|boleto|pagamento|vacina|uniforme obrigatorio/;
const PROMO = /inscricoes abertas|matriculas abertas|venha conhecer|\bdescont|promoc|colonia de ferias|curso de ferias|open (house|school)|vagas limitadas|garanta (ja|sua)|indique um amigo|siga (a gente|nosso|nossa)|instagram|parceri|patrocin|\bloja\b|a venda\b|concurso de bolsas|evento aberto|palestra gratuita/;

/** School marketing (summer camp, open house, discounts) as opposed to notices the student must read. */
export function isPromo(notice: Pick<NormalizedAnnouncement, 'text'>): boolean {
  const text = normalize(notice.text);
  return PROMO.test(text) && !MUST_SEE.test(text);
}

/** Splits notices so promos can be folded away instead of mixed in with what matters. */
export function splitPromos<T extends Pick<NormalizedAnnouncement, 'text'>>(notices: T[]): { important: T[]; promos: T[] } {
  return { important: notices.filter((n) => !isPromo(n)), promos: notices.filter(isPromo) };
}
