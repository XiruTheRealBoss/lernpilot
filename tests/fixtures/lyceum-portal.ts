import type { RequestListener } from 'node:http';
import { fictionalReport } from './lyceum-report.ts';

/** Invented sign-in for the invented portal only. */
export const inventedSignIn = { username: 'aluno.ficticio@example.test', password: 'senha-ficticia-SEGREDO' };
export interface InventedPortal {
  menu?: string; route?: string;
  /** Answer to a correct sign-in, to imitate a block or an outage. */
  status?: number;
  /** Shows a captcha instead of signing in. */
  captcha?: boolean;
  /** Changed while the portal runs: a corrected report card, or a portal session that ended. */
  corrected?: boolean; expired?: boolean;
  /** Another address that the page tries to reach on its own. */
  elsewhere?: string;
  /** The answer to the sign-in form sends the browser to this address. 307 repeats what was typed, 302 does not. */
  redirect?: { status: 302 | 307; to: string };
  /** After the sign-in the page tries to change something on its own. */
  changes?: boolean;
  /** Asks for a student's address before the sign-in is answered: the portal says 200 there to anyone. */
  early?: boolean;
}

/** Invented portal with a sign-in form. It sends the report card only when its page is opened. */
export function inventedPortal(requests: string[], options: InventedPortal = {}): RequestListener {
  const { menu = 'Boletim', route = '/boletim/notas-e-faltas' } = options;
  return (req, res) => {
    const report = fictionalReport(options.corrected);
    requests.push(`${req.method} ${req.url}`);
    const json = (body: unknown) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(body)); };
    if (req.url === '/aluno/apix/comum/recurso') return json({});
    if (req.url === '/aluno/auth' && options.redirect) { res.statusCode = options.redirect.status; res.setHeader('Location', options.redirect.to); return res.end(); }
    if (req.url === '/aluno/entered') return json({});
    if (req.url === '/aluno/auth') {
      let body = '';
      req.on('data', (chunk: Buffer) => { body += chunk.toString('utf8'); });
      req.on('end', () => {
        const right = body === JSON.stringify(inventedSignIn);
        res.statusCode = right ? options.status ?? 200 : 401;
        json({ secret: 'SEGREDO', provas: [] });
      });
      return;
    }
    if (req.url === '/aluno/apix/pessoas/1/alunos/2/avisos') return json([{ titulo: 'AVISO PRIVADO' }]);
    if (req.url === '/aluno/apix/pessoas/1/alunos/2/ultimasNotas') return json([]);
    if (req.url === '/aluno/apix/pessoas/1/alunos/2/boletim') return json(report.boletim);
    if (req.url?.includes('/disciplina/MAT-01/')) return json({ content: report.provas![0].items });
    if (req.url?.includes('/provasBoletim')) return json({ content: [] });
    if (req.url === '/aluno/ended') { res.statusCode = options.expired ? 410 : 200; return res.end(); }
    if (req.url !== '/aluno/') { res.statusCode = 404; return res.end(); }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    const tests = (code: string) => `<button title="Avaliações" onclick="modal.hidden = false;
      fetch('apix/api/rest/Prova/aluno/2/disciplina/${code}/turma/3/ano/2027/periodo/1/provasBoletim?page=0')">+</button>`;
    res.end(`<form id="entry"><input id="username"><input id="password" type="password"><button id="button-login">Entrar</button>
        <a id="button-login" href="login">Entrar com</a></form>
      <div id="menu" hidden><a href="#" onclick="show(); return false">${menu}</a>
        <a href="#" onclick="fetch('sair'); return false">Sair</a></div>
      <button onclick="fetch('imprimir')">Boletim</button>
      <div id="card" hidden>${tests('MAT-01')}${tests('POR-01')}
        <button onclick="fetch('apix/enviar', { method: 'POST' })">Responder avaliação institucional</button></div>
      <div id="modal" hidden style="position:fixed;inset:0;background:#fff"><button onclick="modal.hidden = true">Fechar</button></div>
      <script>
      const show = () => { card.hidden = false; fetch('apix/pessoas/1/alunos/2/boletim'); };
      const ended = async () => (await fetch('ended')).status === 410;
      addEventListener('hashchange', async () => {
        if (location.hash === '#/login') return;
        if (await ended()) { location.hash = '#/login'; return; }
        if (location.hash === '#/home/boletim/notas') fetch('apix/pessoas/1/alunos/2/ultimasNotas');
        if (location.hash === '#/home${route}') show();
      });
      location.hash = '#/login';
      fetch('apix/comum/recurso');
      const elsewhere = ${JSON.stringify(options.elsewhere ?? '')};
      if (elsewhere) { fetch(elsewhere, { mode: 'no-cors' }).catch(() => 0); new Image().src = elsewhere; new WebSocket(elsewhere.replace('http', 'ws')); }
      entry.onsubmit = async event => {
        event.preventDefault();
        if (${Boolean(options.captcha)}) { entry.insertAdjacentHTML('beforeend', '<iframe title="recaptcha challenge" src="captcha"></iframe>'); return; }
        if (${Boolean(options.early)}) { fetch('apix/pessoas/1/alunos/2/avisos'); await new Promise(go => setTimeout(go, 300)); }
        const answer = await fetch('auth', { method: 'POST', body: JSON.stringify({ username: username.value, password: password.value }) });
        if (!answer.ok) return;
        await fetch('apix/pessoas/1/alunos/2/avisos');
        if (${Boolean(options.changes)}) { for (const method of ['POST', 'PUT', 'DELETE']) fetch('apix/mudar', { method }).catch(() => 0); fetch('apix/webrtc/' + typeof RTCPeerConnection + typeof webkitRTCPeerConnection); }
        menu.hidden = false;
        location.hash = '#/home/inicio';
      }</script>`);
  };
}
