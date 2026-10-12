type ResetAttempt = { count: number; windowStartedAt: number; blockedUntil: number };

const WINDOW_MS = 30 * 60 * 1000;
const BLOCK_MS = 30 * 60 * 1000;
const MAXIMUM_ADDRESS_REQUESTS = 20;
const MAXIMUM_IDENTITY_REQUESTS = 5;
const MAXIMUM_TRACKED_KEYS = 10_000;

function normalizedEmail(email: string) {
  return email.trim().toLowerCase().slice(0, 320) || "unknown";
}

export class PasswordResetLimiter {
  private readonly identities = new Map<string, ResetAttempt>();
  private readonly addresses = new Map<string, ResetAttempt>();

  checkAndRecord(address: string, email: string, now = Date.now()) {
    this.prune(now);
    const identityKey = `${address}|${normalizedEmail(email)}`;
    const blockedUntil = Math.max(this.identities.get(identityKey)?.blockedUntil ?? 0, this.addresses.get(address)?.blockedUntil ?? 0);
    if (blockedUntil > now) return { allowed: false as const, retryAfterSeconds: Math.max(1, Math.ceil((blockedUntil - now) / 1000)) };
    this.increment(this.identities, identityKey, MAXIMUM_IDENTITY_REQUESTS, now);
    this.increment(this.addresses, address, MAXIMUM_ADDRESS_REQUESTS, now);
    return { allowed: true as const, retryAfterSeconds: 0 };
  }

  private increment(store: Map<string, ResetAttempt>, key: string, maximum: number, now: number) {
    const previous = store.get(key);
    const record = !previous || now - previous.windowStartedAt >= WINDOW_MS
      ? { count: 0, windowStartedAt: now, blockedUntil: 0 }
      : previous;
    record.count += 1;
    if (record.count >= maximum) record.blockedUntil = now + BLOCK_MS;
    store.delete(key);
    store.set(key, record);
    if (store.size > MAXIMUM_TRACKED_KEYS) store.delete(store.keys().next().value as string);
  }

  private prune(now: number) {
    for (const store of [this.identities, this.addresses]) {
      for (const [key, record] of store) {
        if (record.blockedUntil <= now && now - record.windowStartedAt >= WINDOW_MS) store.delete(key);
      }
    }
  }
}

const shared = globalThis as typeof globalThis & { __marketClawPasswordResetLimiter?: PasswordResetLimiter };
export const productionPasswordResetLimiter = shared.__marketClawPasswordResetLimiter
  ?? (shared.__marketClawPasswordResetLimiter = new PasswordResetLimiter());
