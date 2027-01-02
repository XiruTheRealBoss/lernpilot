/** How far this browser got with one account. Without it the server is asked: an account with a subject or an exam needs no introduction. */
export const MARK = 'lernpilot:primeiros-passos';
export const forgetWelcome = () => { try { localStorage.removeItem(MARK); } catch { /* nothing was kept */ } };
