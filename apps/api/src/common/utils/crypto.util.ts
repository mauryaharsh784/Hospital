import * as crypto from 'crypto';

/**
 * Generates an HMAC-SHA256 signature over the supplied payload.
 */
export function hmacSign(payload: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(payload).digest('hex');
}

/**
 * Constant-time HMAC verification to prevent timing side-channel attacks.
 */
export function hmacVerify(payload: string, signature: string, secret: string): boolean {
  const expected = hmacSign(payload, secret);
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(signature, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Generates a short opaque non-PHI reference token for QR codes.
 */
export function generateOpaqueRef(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(12).toString('hex')}`;
}

/**
 * SHA-256 hash used for refresh tokens and digital prescription signatures.
 */
export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export interface QrChallengePayload {
  stationId: string;
  nonce: string;
  exp: number; // unix epoch ms
  sig: string;
}

export function createSignedQrChallenge(
  stationId: string,
  ttlSeconds: number,
  secret: string,
): QrChallengePayload {
  const nonce = crypto.randomBytes(16).toString('hex');
  const exp = Date.now() + ttlSeconds * 1000;
  const sig = hmacSign(`${stationId}|${nonce}|${exp}`, secret);
  return { stationId, nonce, exp, sig };
}

export function verifySignedQrChallenge(
  challenge: QrChallengePayload,
  secret: string,
  nowMs: number = Date.now(),
): { valid: boolean; reason?: string } {
  if (typeof challenge?.stationId !== 'string' || typeof challenge.nonce !== 'string' || !Number.isSafeInteger(challenge.exp) || typeof challenge.sig !== 'string' || !/^[a-f0-9]{64}$/.test(challenge.sig) || !challenge.stationId || !challenge.nonce || !challenge.exp || !challenge.sig) {
    return { valid: false, reason: 'Malformed QR challenge' };
  }
  if (nowMs > challenge.exp) {
    return { valid: false, reason: 'QR challenge expired' };
  }
  const expectedOk = hmacVerify(
    `${challenge.stationId}|${challenge.nonce}|${challenge.exp}`,
    challenge.sig,
    secret,
  );
  if (!expectedOk) {
    return { valid: false, reason: 'Invalid QR signature' };
  }
  return { valid: true };
}
