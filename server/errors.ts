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
/** The database refuses more rows than one account may keep. */
export const LIMIT_CODE = '54000';
export const limitReached = () => new ApiError(409, 'LIMIT_REACHED', 'Você chegou ao limite desta lista. Apague algo antes de criar mais.');
export const unavailable = () => new ApiError(503, 'INFRASTRUCTURE_UNAVAILABLE', 'O ambiente de teste local não está respondendo agora.');
