export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export const unauthenticated = () => new ApiError(401, 'SESSION_EXPIRED', 'Entre de novo na sua conta.');
export const unavailable = () => new ApiError(503, 'INFRASTRUCTURE_UNAVAILABLE', 'O ambiente de teste local não está respondendo agora.');
export const invalidLink = () => new ApiError(400, 'LINK_INVALID', 'O link não é válido, já foi usado ou venceu. Peça um novo.');
export const passwordNotSaved = () => new ApiError(503, 'PASSWORD_NOT_SAVED', 'O servidor não confirmou a nova senha, e este link não vale mais. Peça um novo.');
export const rateLimited = () => new ApiError(429, 'RATE_LIMITED', 'Pedidos demais. Espere alguns minutos.');
