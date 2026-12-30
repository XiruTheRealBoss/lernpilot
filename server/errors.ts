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
