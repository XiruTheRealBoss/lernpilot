import { Chevron, DesignCard, DesignPageHead } from '../../design/DesignUi';
import { clearDemoProfile, removeLegacyData } from '../../infrastructure/profileStorage';
import { getDemoProfileId } from '../../infrastructure/runtime';
import '../../design/supporting-pages.css';
import { LanguageSelect } from '../../i18n/LanguageSelect';
import { t } from '../../i18n';

function switchProfile(profile: string) {
  const url = new URL(window.location.href);
  url.searchParams.set('demo', '');
  url.searchParams.set('profile', profile);
  window.location.assign(url.href);
}

function deleteAllData() {
  if (!confirm(t('Apagar os dados fictícios deste perfil? O outro perfil será mantido.'))) return;
  clearDemoProfile();
  location.reload();
}

export function PrivacyPolicy() {
  return (
    <article>
      <DesignPageHead eyebrow={t('Demonstração')} title={t('Minha conta')}>
        {t('Use somente dados fictícios. Não insira nomes reais, notas de alunos ou credenciais.')}
      </DesignPageHead>
      <div className="grid gap-6 lg:grid-cols-2">
        <DesignCard title={t('Preferências e dados')} className="space-y-4 text-sm leading-relaxed">
          <div className="flex flex-wrap items-center gap-3 font-semibold"><span aria-hidden="true">{t('Idioma')}</span><LanguageSelect className="lp-design-language" /></div>
          <label className="flex flex-wrap items-center gap-3 font-semibold">
            {t('Perfil de exemplo')}
            <select value={getDemoProfileId()} onChange={(event) => switchProfile(event.target.value)} className="lp-supporting-field !w-auto">
              <option value="demo-a">{t('Demo A')}</option><option value="demo-b">{t('Demo B')}</option>
            </select>
          </label>
          <p>{t('Provas, anotações, perfis fictícios e preferências ficam só nesta aba, separados entre Demo A e Demo B, e somem quando você fecha a aba.')}</p>
          <p>{t('As notas da demonstração nunca são salvas.')}</p>
          <p>{t('O idioma escolhido também fica guardado neste navegador.')}</p>
          <button type="button" onClick={deleteAllData} className="lp-supporting-button lp-supporting-danger">{t('Apagar dados deste perfil')}</button>
          <details className="group/old"><summary className="flex min-h-11 cursor-pointer items-center gap-2 font-semibold [&::-webkit-details-marker]:hidden"><Chevron className="group-open/old:rotate-90" />{t('Dados da versão antiga')}</summary>
          <p className="mb-3">{t('Se este navegador foi usado com a versão antiga, você pode remover apenas os dados antigos conhecidos do Lernpilot. Dados de outros aplicativos serão mantidos.')}</p>
          <button type="button" onClick={() => {
            if (confirm(t('Remover os dados locais da versão antiga do Lernpilot?'))) { removeLegacyData(); location.reload(); }
          }} className="lp-supporting-button lp-supporting-danger">{t('Remover dados da versão antiga')}</button></details>
        </DesignCard>

        <DesignCard title={t('Como seus dados são tratados')} className="space-y-4 text-sm leading-relaxed">
          <p>{t('A demonstração não se conecta ao Google nem ao Lyceum. Ela é separada da conta de teste e não busca nada no servidor.')}</p>
          <p>{t('Só a conta de teste pode ler o boletim do Lyceum, e só se alguém ligar isso neste computador, com autorização da escola e de um responsável.')}</p>
          <p>{t('Nada da versão antiga é copiado, e os logins antigos são apagados quando o app abre. Isso não tira a permissão que você deu ao Google ou ao Lyceum: faça isso na conta de cada um.')}</p>
          <p>{t('Esta é uma versão de teste, ainda sem autorização para dados reais. Não coloque dados reais.')}</p>
        </DesignCard>
      </div>
    </article>
  );
}
