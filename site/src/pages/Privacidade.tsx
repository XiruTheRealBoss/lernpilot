import { useEffect, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Brand } from '@/components/brand'

const UPDATED = '12 de dezembro de 2026'
const CONTACT = 'https://github.com/XiruTheRealBoss/lernpilot/issues'

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="mt-10">
    <h2 className="font-display text-[22px] font-semibold text-white">{title}</h2>
    <div className="mt-3 space-y-3 text-[15.5px] leading-relaxed text-slate-300 [&_li]:ml-5 [&_li]:list-disc [&_ul]:space-y-1.5">{children}</div>
  </section>
)

/** Public privacy policy and terms. Keep in step with Login's short version, Perfil and server/lyceum.ts. */
export default function Privacidade() {
  useEffect(() => {
    document.title = 'Privacidade e termos — Lernpilot'
  }, [])

  return (
    <div className="min-h-dvh bg-ink text-slate-200 [color-scheme:dark]">
      <header className="border-b border-white/[0.07]">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-6">
          <Link to="/" aria-label="Página inicial do Lernpilot"><Brand /></Link>
          <Link to="/login" className="inline-flex min-h-11 items-center text-sm font-semibold text-white hover:text-blue-200">Entrar</Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-6 py-12">
        <h1 className="font-display text-[clamp(32px,5vw,44px)] leading-tight font-bold text-white">Privacidade e termos de uso</h1>
        <p className="mt-3 text-[14px] text-slate-400">Atualizado em {UPDATED}.</p>

        <Section title="Quem faz o Lernpilot">
          <p>
            O Lernpilot é um projeto de estudantes. Não é um app oficial da escola, do Lyceum, do ClassApp nem do Google. Dúvidas, pedidos
            sobre seus dados e problemas de segurança: abra um pedido em <a href={CONTACT} target="_blank" rel="noreferrer" className="text-blue-300 underline underline-offset-4 hover:text-white">github.com/XiruTheRealBoss/lernpilot</a>.
            Não escreva senhas nem notas no pedido.
          </p>
        </Section>

        <Section title="Onde seus dados ficam">
          <p>Tudo o que o Lernpilot mostra fica guardado só no navegador do seu aparelho. Não existe banco de dados do Lernpilot com dados de alunos.</p>
          <ul>
            <li>Com "Lembrar de mim" ligado, os dados ficam no navegador até você apagar. Desligado, somem quando você fecha o navegador.</li>
            <li>As fotos de provas feitas ficam no armazenamento do navegador (IndexedDB) e só saem dele se você mesmo compartilhar.</li>
            <li>Guardamos também a confirmação de quem autorizou o uso (responsável ou maior de 18 anos) e quando.</li>
          </ul>
        </Section>

        <Section title="O que é lido de cada conta">
          <ul>
            <li><b className="text-white">Lyceum (Aluno Online):</b> nome, curso, boletim, notas, faltas, avisos e eventos. A senha é usada uma vez para entrar no portal e não é gravada. Por enquanto, essa conexão só funciona com o Lernpilot rodando no computador; no site publicado ela fica desligada e a senha nunca é enviada.</li>
            <li><b className="text-white">Google:</b> nome, e-mail, turmas, atividades, avisos e materiais do Classroom, eventos da Agenda e nomes de arquivos do Drive. Só permissões de leitura. O acesso do Google fica na memória da página por até uma hora e não é gravado.</li>
            <li>O Lernpilot nunca publica, entrega, altera ou apaga nada nessas contas.</li>
          </ul>
        </Section>

        <Section title="Quem mais recebe alguma coisa">
          <p>O Lernpilot não usa anúncios, cookies de rastreamento nem inteligência artificial. Para a página funcionar, alguns serviços recebem o endereço IP e dados técnicos do navegador, como acontece com qualquer site:</p>
          <ul>
            <li>Vercel, que hospeda o site.</li>
            <li>Google Fonts, de onde vêm as letras do site.</li>
            <li>Os servidores das imagens da animação da página inicial (getlayers.ai e threejs.org).</li>
            <li>Lyceum e Google, quando você conecta essas contas.</li>
          </ul>
        </Section>

        <Section title="Menores de 18 anos">
          <p>
            A maioria de quem usa o Lernpilot é menor de idade. Antes do primeiro acesso, um pai, mãe ou responsável precisa ler esta página e
            autorizar o uso, conforme o artigo 14 da LGPD (Lei 13.709/2018). O responsável pode pedir para ver ou apagar os dados a qualquer momento,
            e o próprio aparelho já permite apagar tudo.
          </p>
        </Section>

        <Section title="Seus direitos e como apagar">
          <p>
            Pela LGPD, você pode saber quais dados existem, corrigir, apagar e retirar a autorização. Como os dados estão no seu navegador, você faz
            isso sozinho em <b className="text-white">Perfil e privacidade → Apagar meus dados e sair</b>. Para cortar o acesso do Google, remova o
            Lernpilot em myaccount.google.com/permissions.
          </p>
        </Section>

        <Section title="Termos de uso">
          <ul>
            <li>Use só as suas contas, ou as do seu filho com a autorização dele. Não use o login de outra pessoa.</li>
            <li>As médias e estatísticas são calculadas pelo Lernpilot e podem ter erros. O boletim oficial é o da escola.</li>
            <li>O Lernpilot é oferecido de graça e como está, sem garantia de que vai funcionar sempre.</li>
            <li>Se esta página mudar, a data no topo muda junto.</li>
          </ul>
        </Section>

        <p className="mt-12 border-t border-white/10 pt-6 text-[14px] text-slate-400">
          <Link to="/" className="text-blue-300 hover:text-white">Voltar para a página inicial</Link>
        </p>
      </main>
    </div>
  )
}
