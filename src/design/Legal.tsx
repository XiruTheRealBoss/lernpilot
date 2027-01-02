import { useEffect } from 'react';
import { ACCOUNT_TERMS } from '../shared/contracts/core';
import { locale, t, tx } from '../i18n';
import { LanguageSelect } from '../i18n/LanguageSelect';
import { Brand } from './Brand';
import { PRIVACY_PATH, TERMS_PATH } from './LegalLinks';
import './legal.css';

interface Section { title: string; text?: string[]; list?: string[] }
interface Page { title: string; summary: string[]; sections: Section[]; other: { href: string; label: string } }

// A change of meaning needs a new ACCOUNT_TERMS, and everybody is asked again. Legal.test.tsx watches that.
const terms = (): Page => ({
  title: t('Termos de uso'),
  summary: [
    t('O Lernpilot ajuda você a organizar lições, provas e notas. É gratuito e está em teste.'),
    t('O que vale é sempre a informação da escola.'),
    t('Você pode excluir a conta quando quiser.'),
  ],
  sections: [
    { title: t('O que é o Lernpilot'), text: [t('Um app feito por alunos para anotar lições, provas e notas e ver como você está em cada matéria. Não é um app oficial da escola.')] },
    { title: t('Quem pode usar'), text: [t('Alunos. Com menos de 18 anos, só com a autorização da mãe, do pai ou de outro responsável legal.')] },
    { title: t('Durante o teste'), text: [t('Use só dados inventados e um e-mail terminado em .test. Não use uma senha real.')] },
    { title: t('O que pedimos a você'), list: [
      t('Use só a sua conta e não passe a senha a ninguém.'),
      t('Não escreva dados de outras pessoas, como as notas de um colega.'),
      t('Não tente entrar na conta de outros nem atrapalhar o app.'),
    ] },
    { title: t('Notas, médias e datas'), text: [t('O app calcula com o que você escreve. Um número ou uma data pode estar errado. Confira sempre com a escola.')] },
    { title: t('Se algo falhar'), text: [t('O app pode parar ou perder dados durante o teste. Em “Minha conta” você pode baixar uma cópia de tudo.')] },
    { title: t('Como terminar'), text: [t('Você pode excluir a conta quando quiser. O seu responsável pode parar a conta com o link que recebeu.')] },
    { title: t('Se este texto mudar'), text: [t('Cada mudança tem uma nova versão com data. Você lê e responde de novo antes de continuar. Para dados reais, o seu responsável também responde de novo.')] },
  ],
  other: { href: PRIVACY_PATH, label: t('Proteção de dados') },
});

const privacy = (): Page => ({
  title: t('Proteção de dados'),
  summary: [
    t('Guardamos só o que você escreve e o que o app precisa para funcionar.'),
    t('Não há anúncios. Ninguém vende os seus dados nem os usa para inteligência artificial.'),
    t('Em “Minha conta” você pode ver, baixar e apagar tudo.'),
  ],
  sections: [
    { title: t('Quem cuida dos dados'), text: [t('O Lernpilot é um projeto de alunos em teste. Ainda falta definir um adulto responsável pelos dados e um e-mail de contato. Por isso, use só dados inventados.')] },
    { title: t('O que guardamos'), list: [
      t('Conta: e-mail, senha embaralhada e datas de entrada.'),
      t('O que você escreve: matérias, notas, metas, provas e lições.'),
      t('Autorização: quem autorizou, quando e qual versão do texto. O nome do responsável não fica guardado.'),
      t('Aparelhos: tipo de navegador e sistema, só enquanto a conta está aberta neles.'),
      t('Lyceum, só se você conectar: matérias, notas e datas das provas. A senha do Lyceum não fica guardada.'),
    ] },
    { title: t('Para que usamos'), text: [t('Para mostrar e organizar a sua rotina escolar, e para mais nada.')] },
    { title: t('Onde fica e quem vê'), text: [
      t('No banco de dados do computador em que o Lernpilot está instalado. Outros alunos não veem. O link do responsável também não mostra notas nem lições. Quem cuida do computador pode ver.'),
      t('A demonstração sem conta guarda tudo só no seu navegador.'),
    ] },
    { title: t('Por quanto tempo'), list: [
      t('A conta e o que está nela: até você excluir a conta.'),
      t('Conta que o responsável não autoriza: 30 dias depois da resposta.'),
      t('Conta que ninguém ativou e link que o responsável não usou: 7 dias.'),
      t('Notas lidas do Lyceum que você não salvou: 7 dias.'),
      t('Registro de entradas na conta: 90 dias.'),
      t('Cópias de segurança podem guardar dados apagados até a própria cópia ser apagada.'),
    ] },
    { title: t('Os seus direitos'), text: [t('Em “Minha conta” você, ou o seu responsável com você, pode ver, corrigir, baixar e apagar os dados. É preciso a senha da conta. Se você a esqueceu, peça um link novo na página de entrada.')] },
    { title: t('Se você tem menos de 18 anos'), text: [t('O seu responsável recebe um link, lê este texto e decide. Ele pode retirar a autorização quando quiser. A conta para na hora. Sem autorização, o app não recebe dados reais da escola.')] },
    { title: t('O que fica no navegador'), list: [
      t('Um cookie mantém a conta aberta. O navegador também lembra o idioma que você escolheu. Não há cookies de outras empresas.'),
      t('Só se você ligar: uma cópia das lições e provas para ler sem internet, sem notas. Ela some quando você sai da conta ou depois de 14 dias sem conexão.'),
      t('Só se você ligar: lembretes na véspera. Guardamos o endereço do seu navegador para isso. O aviso passa pelo serviço do fabricante do navegador, por exemplo Google ou Apple, que recebe só um sinal vazio. Ao sair da conta, o endereço é apagado.'),
    ] },
  ],
  other: { href: TERMS_PATH, label: t('Termos de uso') },
});

export const LEGAL = { terms, privacy };

/** Public page for students and parents. Needs no account and asks the server nothing. */
export function Legal({ kind }: { kind: keyof typeof LEGAL }) {
  const page = LEGAL[kind]();
  useEffect(() => { document.title = `${page.title} - Lernpilot`; }, [page.title]);
  const since = new Date(`${ACCOUNT_TERMS}T12:00:00`).toLocaleDateString(locale(), { dateStyle: 'long' });
  return <div className="lp-legal">
    <header>
      <Brand />
      <LanguageSelect className="lp-design-language" />
    </header>
    <main>
      <h1>{page.title}</h1>
      <p className="lp-legal-version">{tx('Versão {version}, vale a partir de {date}.', { version: ACCOUNT_TERMS, date: <time dateTime={ACCOUNT_TERMS}>{since}</time> })}</p>
      <section className="lp-legal-summary" aria-labelledby="legal-summary">
        <h2 id="legal-summary">{t('Em resumo')}</h2>
        <ul>{page.summary.map(line => <li key={line}>{line}</li>)}</ul>
      </section>
      {page.sections.map(section => <section key={section.title}>
        <h2>{section.title}</h2>
        {section.text?.map(line => <p key={line}>{line}</p>)}
        {section.list && <ul>{section.list.map(line => <li key={line}>{line}</li>)}</ul>}
      </section>)}
      <p className="lp-legal-draft">{t('Este texto é um rascunho da equipe. Antes de dados reais, um adulto responsável e um especialista em proteção de dados precisam revisá-lo.')}</p>
      <nav aria-label={t('Outras páginas')}><a href={page.other.href}>{page.other.label}</a><a href="/">{t('Página inicial')}</a></nav>
    </main>
  </div>;
}
