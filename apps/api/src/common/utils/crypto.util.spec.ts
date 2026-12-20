import {
  createSignedQrChallenge,
  verifySignedQrChallenge,
  hmacSign,
  hmacVerify,
  generateOpaqueRef,
} from './crypto.util';

describe('Crypto & Dynamic QR Attendance Challenge Security', () => {
  const SECRET = 'unit-test-qr-secret-key';

  it('creates and verifies a fresh signed QR challenge', () => {
    const ch = createSignedQrChallenge('RECEPTION-1', 30, SECRET);
    const res = verifySignedQrChallenge(ch, SECRET);
    expect(res.valid).toBe(true);
  });

  it('rejects an expired QR challenge', () => {
    const ch = createSignedQrChallenge('RECEPTION-1', 30, SECRET);
    const future = ch.exp + 1000;
    const res = verifySignedQrChallenge(ch, SECRET, future);
    expect(res.valid).toBe(false);
    expect(res.reason).toContain('expired');
  });

  it('rejects a tampered stationId or nonce', () => {
    const ch = createSignedQrChallenge('RECEPTION-1', 30, SECRET);
    const tampered = { ...ch, stationId: 'FAKE-STATION' };
    const res = verifySignedQrChallenge(tampered, SECRET);
    expect(res.valid).toBe(false);
    expect(res.reason).toContain('signature');
  });

  it('verifies payment webhook HMAC signatures safely', () => {
    const body = JSON.stringify({ invoiceId: 'inv-1', amountMinor: 50000 });
    const sig = hmacSign(body, SECRET);
    expect(hmacVerify(body, sig, SECRET)).toBe(true);
    expect(hmacVerify(body, sig.replace(/a/g, 'b'), SECRET)).toBe(false);
  });

  it('generates opaque non-PHI QR references', () => {
    const ref1 = generateOpaqueRef('QR');
    const ref2 = generateOpaqueRef('QR');
    expect(ref1.startsWith('QR-')).toBe(true);
    expect(ref1).not.toBe(ref2);
  });
});
