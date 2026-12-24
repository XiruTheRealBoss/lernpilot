import type { RequestListener } from 'node:http';
import { fictionalReport } from './lyceum-report.ts';

/** Invented portal: signs in by itself after a second and sends the report card only when its page is opened. */
export function inventedPortal(requests: string[], menu = 'Boletim', route = '/boletim/notas'): RequestListener {
  const report = fictionalReport();
  return (req, res) => {
    requests.push(`${req.method} ${req.url}`);
    const json = (body: unknown) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(body)); };
    if (req.url === '/aluno/apix/comum/recurso') return json({});
    if (req.url === '/aluno/auth') return json({ secret: 'SEGREDO', provas: [] });
    if (req.url === '/aluno/apix/pessoas/1/alunos/2/avisos') return json([{ titulo: 'AVISO PRIVADO' }]);
    if (req.url === '/aluno/apix/pessoas/1/alunos/2/boletim') return json(report.boletim);
    if (req.url?.includes('/disciplina/MAT-01/')) return json({ content: report.provas![0].items });
    if (req.url?.includes('/provasBoletim')) return json({ content: [] });
    if (req.url !== '/aluno/') { res.statusCode = 404; return res.end(); }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    const tests = (code: string) => `<button title="Avaliações" onclick="modal.hidden = false;
      fetch('apix/api/rest/Prova/aluno/2/disciplina/${code}/turma/3/ano/2027/periodo/1/provasBoletim?page=0')">+</button>`;
    res.end(`<div id="menu" hidden><a href="#" onclick="show(); return false">${menu}</a>
        <a href="#" onclick="fetch('sair'); return false">Sair</a></div>
      <div id="card" hidden>${tests('MAT-01')}${tests('POR-01')}
        <button onclick="fetch('apix/enviar', { method: 'POST' })">Responder avaliação institucional</button></div>
      <div id="modal" hidden style="position:fixed;inset:0;background:#fff"><button onclick="modal.hidden = true">Fechar</button></div>
      <script>
      const show = () => { card.hidden = false; fetch('apix/pessoas/1/alunos/2/boletim'); };
      addEventListener('hashchange', () => { if (location.hash === '#/home${route}') show(); });
      location.hash = '#/login';
      fetch('apix/comum/recurso');
      setTimeout(async () => {
        await fetch('auth', { method: 'POST', body: 'password=SEGREDO' });
        await fetch('apix/pessoas/1/alunos/2/avisos');
        menu.hidden = false;
        location.hash = '#/home/inicio';
      }, 1000)</script>`);
  };
}
