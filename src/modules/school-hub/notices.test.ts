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

  it('puts every notice in exactly one group', () => {
    const all = [n('Reunião de pais'), n('Colônia de férias com desconto'), n('Cardápio')];
    const { important, promos } = splitPromos(all);
    expect(important.length + promos.length).toBe(all.length);
    expect(promos).toEqual([all[1]]);
  });
});
