const locale = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 4 });

/** Shared by the Grade Center and the printed overview so both always show the same number. */
export const display = (value: number | null) => value === null ? '—' : locale.format(value);

export const problemLabels: Record<string, string> = {
  invalid_profile: 'As regras do perfil são inválidas.',
  incomplete_profile: 'Informe o modo, a escala e o arredondamento.',
  unknown_category_weight: 'Informe os pesos das categorias.',
  invalid_category_weight_sum: 'Os pesos das categorias devem somar 100%.',
  unassigned_grade: 'Vincule as avaliações às categorias do perfil atual.',
  unexpected_category: 'No modo direto, edite as avaliações para retirar as categorias.',
  incompatible_scale: 'Confira as escalas das avaliações e do perfil.',
  invalid_item_weight: 'Confira os pesos individuais.',
  unknown_item_weight: 'Informe os pesos individuais ou permita peso 1 no perfil.',
  invalid_grade: 'Confira as notas informadas.',
  duplicate_grade: 'Há avaliações duplicadas.',
};
