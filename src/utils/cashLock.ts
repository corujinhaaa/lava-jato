/**
 * Utility helpers for hashing and verifying the owner's Caixa (Financeiro) access password.
 * Uses Web Crypto SHA-256 when available and falls back safely on non-secure HTTP contexts.
 */

function fallbackSaltedHash(input: string): string {
  // Deterministic 128-bit salted digest fallback for environments without crypto.subtle
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  let h3 = 0x9e3779b9 ^ input.length;
  let h4 = 0x85ebca6b ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
    h3 = Math.imul(h3 ^ (ch << 1), 2246822507);
    h4 = Math.imul(h4 ^ (ch >>> 1), 3266489909);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  h3 = Math.imul(h3 ^ (h3 >>> 16), 2246822507) ^ Math.imul(h4 ^ (h4 >>> 13), 3266489909);
  h4 = Math.imul(h4 ^ (h4 >>> 16), 2246822507) ^ Math.imul(h3 ^ (h3 >>> 13), 3266489909);
  return (
    'fb_' +
    [h1, h2, h3, h4]
      .map((n) => (n >>> 0).toString(16).padStart(8, '0'))
      .join('')
  );
}

export function generateCashSalt(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `${Date.now().toString(16)}_${Math.random().toString(16).slice(2, 14)}`;
}

export async function hashCashPassword(password: string, salt: string): Promise<string> {
  const material = `coruja-caixa-v1:${salt}:${password}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const encoded = new TextEncoder().encode(material);
      const buffer = await crypto.subtle.digest('SHA-256', encoded);
      const hex = Array.from(new Uint8Array(buffer), (b) =>
        b.toString(16).padStart(2, '0')
      ).join('');
      return `sha256_${hex}`;
    } catch {
      return fallbackSaltedHash(material);
    }
  }
  return fallbackSaltedHash(material);
}

export async function verifyCashPassword(
  password: string,
  salt: string | undefined,
  storedHash: string | undefined
): Promise<boolean> {
  if (!salt || !storedHash || !password) return false;
  const candidate = storedHash.startsWith('fb_')
    ? fallbackSaltedHash(`coruja-caixa-v1:${salt}:${password}`)
    : await hashCashPassword(password, salt);
  if (candidate.length !== storedHash.length) return false;
  let diff = 0;
  for (let i = 0; i < candidate.length; i++) {
    diff |= candidate.charCodeAt(i) ^ storedHash.charCodeAt(i);
  }
  return diff === 0;
}
