import { DesignCard, DesignPageHead } from '../../design/DesignUi';
import { clearDemoProfile, removeLegacyData } from '../../infrastructure/profileStorage';
import '../../design/supporting-pages.css';

export function deleteAllData() {
  if (!confirm('Apagar os dados fictícios deste perfil? O outro perfil será mantido.')) return;
  clearDemoProfile();
  location.reload();
}

export function PrivacyPolicy() {
  return (
    <article>
      <DesignPageHead eyebrow="Perfil e privacidade" title="Privacidade na demonstração">
        Use somente dados fictícios. Não insira nomes reais, notas de alunos ou credenciais.
      </DesignPageHead>
      <div className="grid gap-6 lg:grid-cols-2">
        <DesignCard title="O que fica neste navegador" className="space-y-4 text-sm leading-relaxed">
          <p>Provas, anotações, perfis fictícios e preferências ficam neste navegador, separados entre Demo A e Demo B. Isso não é autenticação: quem usa este navegador pode abrir ambos os perfis.</p>
          <p>Com armazenamento bloqueado, os dados permanecem apenas durante esta sessão. Notas demonstrativas não são persistidas.</p>
          <button type="button" onClick={deleteAllData} className="lp-supporting-button lp-supporting-danger">Apagar dados deste perfil</button>
          <p>Se este navegador foi usado com a versão antiga, você pode remover apenas os dados antigos conhecidos do LernPilot. Dados de outros aplicativos serão mantidos.</p>
          <button type="button" onClick={() => {
            if (confirm('Remover os dados locais da versão antiga do LernPilot?')) { removeLegacyData(); location.reload(); }
          }} className="lp-supporting-button lp-supporting-danger">Remover dados da versão antiga</button>
        </DesignCard>

        <DesignCard title="Como seus dados são tratados" className="space-y-4 text-sm leading-relaxed">
          <p>Google, Lyceum e demais provedores estão desativados. A demonstração é separada da conta de teste e não consulta dados do servidor.</p>
          <p>Dados antigos não são importados. Credenciais antigas conhecidas são removidas ao iniciar. O descarte local não revoga permissões concedidas a provedores.</p>
          <p>Antes de qualquer uso real, a equipe ainda precisa definir responsáveis, contato, consentimento quando aplicável, retenção, exclusão e controles de acesso. Esta tela não comprova autorização para dados reais.</p>
        </DesignCard>
      </div>
    </article>
  );
}
