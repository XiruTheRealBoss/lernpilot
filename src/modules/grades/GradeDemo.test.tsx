import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { GradeDemo } from './GradeDemo';

const row = (name: string) => within(screen.getByRole('button', { name: new RegExp(`^${name}`) }).closest('li')!);

describe('isolierte Notenoberfläche', () => {
  it('zeigt Herkunft und wechselt zwischen Halbjahr und Jahr ohne Netzwerk', () => {
    render(<GradeDemo />);
    expect(screen.getByText(/dados inventados/)).toBeInTheDocument();
    expect(row('Matemática').getByText('5,00')).toBeInTheDocument();
    expect(row('Matemática').getByText('Precisa de 4,0')).toBeInTheDocument();
    expect(screen.getByText('Tire 4,0 na Prova C para fechar o ano com 6. O 1º semestre fechou em 7,00.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '1º semestre' }));
    expect(row('Matemática').getByText('importada')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ano' }));
    expect(screen.getByText(/estimativa parcial, sem previsão de aprovação/)).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('klappt jedes Fach einzeln auf', () => {
    render(<GradeDemo />);
    const history = screen.getByRole('button', { name: /^História/ });
    expect(history).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(history);
    expect(history).toHaveAttribute('aria-expanded', 'true');
    expect(row('História').getByText(/^Tire 8,0 na Prova C/)).toBeInTheDocument();
    expect(row('Matemática').getByText(/^Tire 4,0 na Prova C/)).toBeInTheDocument();
  });

  it('verarbeitet das Ziel Null und lehnt ungültige Ziele sichtbar ab', () => {
    render(<GradeDemo />);
    const input = screen.getByRole('textbox', { name: 'Meta do ano' });
    fireEvent.change(input, { target: { value: '0' } });
    expect(row('Matemática').getByText('Meta já garantida')).toBeInTheDocument();
    fireEvent.change(input, { target: { value: 'Infinity' } });
    fireEvent.blur(input);
    expect(screen.getByRole('alert')).toHaveTextContent('Digite um número de 0 a 10.');
    expect(screen.getByText('Escolha sua meta')).toBeInTheDocument();
    expect(screen.queryByText('Meta já garantida')).toBeNull();
  });

  it('sagt bei einer simulierten Note, ob das Jahr das Ziel erreicht', () => {
    render(<GradeDemo />);
    const grade = screen.getByRole('textbox', { name: 'Testar uma nota na Prova C' });
    fireEvent.change(grade, { target: { value: '1' } });
    expect(screen.getByText('Com 1 na Prova C, o ano fecharia em 5,63, abaixo da sua meta de 6.')).toBeInTheDocument();
    expect(screen.queryByText('Todas as notas deste semestre já saíram.')).toBeNull();
    // 6,11 is met exactly, but the floating point average is 6.109999999999999.
    fireEvent.change(screen.getByRole('textbox', { name: 'Meta do ano' }), { target: { value: '6,11' } });
    fireEvent.change(grade, { target: { value: '4,88' } });
    expect(screen.getByText('Com 4,88 na Prova C, o ano fecharia em 6,11 e chegaria à sua meta de 6,11.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '1º semestre' }));
    expect(screen.getByText('Todas as notas deste semestre já saíram.')).toBeInTheDocument();
  });

  it('übernimmt ausschließlich gültige fiktive Nachtragsnoten und speichert nichts', () => {
    const persist = vi.spyOn(Storage.prototype, 'setItem');
    render(<GradeDemo />);
    let input = screen.getByRole('textbox', { name: 'Testar uma nota na Prova C' });
    fireEvent.change(input, { target: { value: '8' } });
    expect(row('Matemática').getByText('8,00')).toBeInTheDocument();
    expect(row('Matemática').getByText('simulada')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ano' }));
    expect(row('Matemática').getByText('simulada')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '2º semestre' }));
    input = screen.getByRole('textbox', { name: 'Testar uma nota na Prova C' });
    fireEvent.change(input, { target: { value: '<img src=x onerror=alert(1)>' } });
    fireEvent.blur(input);
    expect(screen.getByRole('alert')).toHaveTextContent('Digite um número de 0 a 10.');
    expect(row('Matemática').getByText('parcial')).toBeInTheDocument();
    expect(row('Matemática').getByText('5,00')).toBeInTheDocument();
    expect(document.querySelector('img')).toBeNull();
    expect(persist).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
});
