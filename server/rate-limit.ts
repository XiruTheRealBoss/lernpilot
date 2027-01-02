import { ApiError } from './errors.ts';

export class RateLimiter {
  private readonly buckets = new Map<string, { count: number; until: number }>();
  private readonly now: () => number;

  constructor(now: () => number = Date.now) { this.now = now; }

  take(key: string, maximum: number, windowMs = 60_000): void {
    for (const [name, value] of this.buckets) if (value.until <= this.now()) this.buckets.delete(name);
    let bucket = this.buckets.get(key);
    if (!bucket) {
      if (this.buckets.size >= 1000) throw new ApiError(429, 'RATE_LIMITED', 'Tente de novo mais tarde.');
      bucket = { count: 0, until: this.now() + windowMs };
      this.buckets.set(key, bucket);
    }
    if (++bucket.count > maximum) throw new ApiError(429, 'RATE_LIMITED', 'Pedidos demais. Espere antes de tentar de novo.', Math.ceil((bucket.until - this.now()) / 1000));
  }
}
