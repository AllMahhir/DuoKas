/**
 * Derives a deterministic 64-character lowercase hex digest from the shared room PIN
 * using PBKDF2-SHA256 bound to the normalized 6-character room_code.
 */
export async function derivePinDigest(roomCode: string, pin: string): Promise<string> {
  if (typeof window === 'undefined' || !window.crypto?.subtle) {
    throw new Error('Browser tidak mendukung Web Crypto API untuk verifikasi PIN yang aman.');
  }
  const enc = new TextEncoder();
  const normalizedCode = roomCode.trim().toUpperCase();
  const normalizedPin = pin.trim();

  const keyMaterial = await window.crypto.subtle.importKey(
    'raw',
    enc.encode(normalizedPin),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );

  const bits = await window.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: enc.encode(`duokas:firebase:v1:${normalizedCode}`),
      iterations: 150_000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );

  return Array.from(new Uint8Array(bits))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
