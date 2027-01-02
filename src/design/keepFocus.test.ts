import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { keepFocus } from './keepFocus';

let visible: boolean;
beforeEach(() => {
  visible = true;
  // jsdom never sees the keyboard: here every focus counts as its focus, unless a test says it was a click
  const matches = Element.prototype.matches;
  vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector: string) { return selector === ':focus-visible' ? visible : matches.call(this, selector); });
  document.body.innerHTML = '<main><h1>Provas</h1><div id="place"><button id="open">Editar</button></div></main>';
});
afterEach(() => { document.body.innerHTML = ''; });
keepFocus();

const get = (id: string) => document.getElementById(id)!;
const settle = () => new Promise(resolve => setTimeout(resolve, 120));
function openForm() {
  get('open').focus(); get('open').click();
  get('place').innerHTML = '<form><input id="title"><button type="button" id="cancel">Cancelar</button></form>';
  get('title').focus(); get('cancel').focus();
}

it('goes back to the control that opened what has closed, even when it was drawn anew', async () => {
  openForm();
  get('place').innerHTML = '<button>Outro</button><button id="again">Editar</button>';
  await settle();
  expect(get('again')).toHaveFocus();
});

it('goes back to a control that was switched off for a moment', async () => {
  const button = get('open') as HTMLButtonElement;
  button.focus(); button.disabled = true; button.blur();
  await settle();
  expect(document.body).toHaveFocus();
  button.disabled = false;
  await settle();
  expect(button).toHaveFocus();
});

it('goes to the nearest heading when nothing is left', async () => {
  get('open').focus();
  get('place').innerHTML = '';
  await settle();
  expect(document.querySelector('h1')).toHaveFocus();
});

it('moves nothing after a click, after leaving on purpose, or when the page sets the focus itself', async () => {
  visible = false;
  openForm(); get('place').innerHTML = '<button id="again">Editar</button>';
  await settle();
  expect(document.body).toHaveFocus();

  visible = true;
  get('again').focus(); document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })); get('again').blur();
  get('place').innerHTML = '<button id="other">Outro</button>';
  await settle();
  expect(document.body).toHaveFocus();

  get('other').focus(); get('place').innerHTML = '<input id="next">'; get('next').focus();
  await settle();
  expect(get('next')).toHaveFocus();
});
