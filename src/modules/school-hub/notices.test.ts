import { describe, expect, it } from 'vitest';
import { isPromo, splitPromos } from './notices';

const n = (text: string) => ({ text });

describe('promo separation', () => {
  it('flags school marketing', () => {
    expect(isPromo(n('Colônia de férias: inscrições abertas, com desconto para irmãos.'))).toBe(true);
    expect(isPromo(n('Venha conhecer o novo laboratório! Siga a gente no Instagram.'))).toBe(true);
  });

  it('keeps anything the student must see', () => {
    expect(isPromo(n('Reunião de pais na quinta às 19h.'))).toBe(false);
    expect(isPromo(n('Tragam a autorização assinada para a saída de estudo.'))).toBe(false);
    expect(isPromo(n('Inscrições abertas para a recuperação. A prova será sexta.'))).toBe(false);
    expect(isPromo(n('Cardápio da cantina da semana.'))).toBe(false);
  });

  it('never hides homework, deadlines or changes because of a broad word', () => {
    for (const text of [
      'Façam o trabalho em parceria com um colega e entreguem na sexta.',
      'Trabalho de matemática: montem uma loja e calculem o troco. Entrega segunda.',
      'Para a redação, analisem uma publicação do Instagram.',
      'Rematrícula: matrículas abertas só até sexta. Quem não fizer perde a vaga.',
      'Recuperação: inscrições abertas até amanhã.',
      'Saída de estudo com vagas limitadas. Confirmem até sexta.',
      'Entreguem a lista de exercícios sobre descontos e juros.',
      'O passeio foi adiado. Acompanhem no Instagram da escola.',
      'Lembrete: lição sobre a venda de escravizados no Brasil colonial.',
      'Lições sobre promoção da saúde.',
      'Simulado sábado: vagas limitadas.',
      'Teste de inglês na sexta, vagas limitadas na sala 3.',
    ]) expect(isPromo(n(text)), text).toBe(false);
  });

  it('puts every notice in exactly one group', () => {
    const all = [n('Reunião de pais'), n('Colônia de férias com desconto'), n('Cardápio')];
    const { important, promos } = splitPromos(all);
    expect(important.length + promos.length).toBe(all.length);
    expect(promos).toEqual([all[1]]);
  });
});
