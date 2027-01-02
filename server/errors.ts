export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  /** Seconds to wait, for 429. */
  readonly retryAfter: number;

  constructor(status: number, code: string, message: string, retryAfter = 60) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

export const unauthenticated = () => new ApiError(401, 'SESSION_EXPIRED', 'Entre de novo na sua conta.');
/** The database refuses more rows than one account may keep. */
export const LIMIT_CODE = '54000';
export const limitReached = () => new ApiError(409, 'LIMIT_REACHED', 'Você chegou ao limite desta lista. Apague algo antes de criar mais.');
export const unavailable = () => new ApiError(503, 'INFRASTRUCTURE_UNAVAILABLE', 'O ambiente de teste local não está respondendo agora.');
export const invalidResetLink = () => new ApiError(400, 'RESET_LINK_INVALID', 'O link não é válido, já foi usado ou venceu. Peça um novo.');
export const resetNotSaved = () => new ApiError(503, 'RESET_NOT_SAVED', 'O servidor não confirmou a nova senha, e este link não vale mais. Peça um novo.');
export const rateLimited = () => new ApiError(429, 'RATE_LIMITED', 'Pedidos demais. Espere antes de tentar de novo.');
