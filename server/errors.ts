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
export const invalidResetLink = () => new ApiError(400, 'RESET_LINK_INVALID', 'O link não é válido, já foi usado ou venceu. Peça um novo.');
export const resetNotSaved = () => new ApiError(503, 'RESET_NOT_SAVED', 'O servidor não confirmou a nova senha, e este link não vale mais. Peça um novo.');
export const rateLimited = () => new ApiError(429, 'RATE_LIMITED', 'Pedidos demais. Espere alguns minutos.');
export const invalidConfirmationLink = () => new ApiError(400, 'CONFIRMATION_LINK_INVALID', 'O link não é válido, já foi usado ou venceu. Peça um novo.');
export const emailNotConfirmed = () => new ApiError(403, 'EMAIL_NOT_CONFIRMED', 'Confirme seu e-mail antes de entrar.');
