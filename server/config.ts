import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';

export interface ServerConfig {
  port: number;
  frontendOrigin: string;
  supabaseUrl: string;
  supabasePublicKey: string;
  /** Outside the project: the development server hands out files from in there. One for each port. */
  sessionFile: string;
}

/** This entry point deliberately supports local HTTP development only. */
export function requireLocalUrl(raw: string, label: string): URL {
  const value = new URL(raw);
  if (value.protocol !== 'http:' || value.hostname !== '127.0.0.1' || value.username || value.password
    || value.pathname !== '/' || value.search || value.hash) {
    throw new Error(`${label} precisa ser um endereço local http://127.0.0.1:PORTA.`);
  }
  return value;
}

export function loadServerConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  if (env.NODE_ENV === 'production') throw new Error('Este servidor é só para testes locais.');
  const port = Number(env.LERNPILOT_API_PORT ?? '8787');
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('A porta da API não é válida.');
  const frontendOrigin = requireLocalUrl(env.LERNPILOT_FRONTEND_ORIGIN ?? 'http://127.0.0.1:5174', 'Frontend-Origin').origin;
  const supabaseUrl = requireLocalUrl(env.SUPABASE_URL ?? 'http://127.0.0.1:54321', 'Supabase-URL').origin;
  const sessionFile = env.LERNPILOT_SESSION_FILE || join(homedir(), '.lernpilot', `sessions-${port}.json`);
  if (!isAbsolute(sessionFile)) throw new Error('O caminho do arquivo de sessões precisa ser absoluto.');
  const supabasePublicKey = env.SUPABASE_PUBLISHABLE_KEY ?? '';
  // New public keys are preferred. Legacy local anon JWTs remain supported, but no privileged key.
  let legacyAnon = false;
  try {
    const parts = supabasePublicKey.split('.');
    legacyAnon = parts.length === 3 && JSON.parse(Buffer.from(parts[1], 'base64url').toString()).role === 'anon';
  } catch { /* Not a legacy JWT. The public-key format is checked below. */ }
  if ((!supabasePublicKey.startsWith('sb_publishable_') && !legacyAnon) || supabasePublicKey.length > 4096) {
    throw new Error('Use só uma chave local do Supabase, do tipo publishable ou anon.');
  }
  return { port, frontendOrigin, supabaseUrl, supabasePublicKey, sessionFile };
}
