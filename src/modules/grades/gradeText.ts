import { locale, t } from '../../i18n';

const numberFormat = new Intl.NumberFormat(locale(), { maximumFractionDigits: 4 });

/** Shared by the Grade Center and the printed overview so both always show the same number. */
export const display = (value: number | null) => value === null ? '—' : numberFormat.format(value);

/** A plain school date ("YYYY-MM-DD") the way the chosen language writes it. */
export const fullDate = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString(locale(), { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });

export const problemLabels: Record<string, string> = {
  invalid_profile: t('As regras do perfil são inválidas.'),
  incomplete_profile: t('Informe o modo, a escala e o arredondamento.'),
  unknown_category_weight: t('Informe os pesos das categorias.'),
  invalid_category_weight_sum: t('Os pesos das categorias devem somar 100%.'),
  unassigned_grade: t('Vincule as avaliações às categorias do perfil atual.'),
  unexpected_category: t('No modo direto, edite as avaliações para retirar as categorias.'),
  incompatible_scale: t('Confira as escalas das avaliações e do perfil.'),
  invalid_item_weight: t('Confira os pesos individuais.'),
  unknown_item_weight: t('Informe os pesos individuais ou permita peso 1 no perfil.'),
  invalid_grade: t('Confira as notas informadas.'),
  duplicate_grade: t('Há avaliações duplicadas.'),
};
