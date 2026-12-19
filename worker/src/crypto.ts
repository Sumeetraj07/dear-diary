// Web Crypto utilities for Cloudflare Workers — zero Node-only crypto dependencies.
// Uses PBKDF2-SHA256 (100,000 iterations, workerd max) + timingSafeEqual + HS256 JWTs.

const enc = new TextEncoder()
const dec = new TextDecoder()

const PBKDF2_ITERATIONS = 100_000

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4)
  const binary = atob(padded)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i)
  }
  return out
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

export async function timingSafeEqualStr(a: string, b: string): Promise<boolean> {
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ])
  return crypto.subtle.timingSafeEqual(ha, hb)
}

export async function hashPassword(password: string): Promise<string> {
  const salt = new Uint8Array(16)
  crypto.getRandomValues(salt)
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, [
    'deriveBits',
  ])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: PBKDF2_ITERATIONS },
    key,
    256,
  )
  return `pbkdf2$${PBKDF2_ITERATIONS}$${toBase64Url(salt)}$${toBase64Url(new Uint8Array(bits))}`
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$')
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false
  const iterations = Number(parts[1])
  if (!Number.isInteger(iterations) || iterations <= 0 || iterations > PBKDF2_ITERATIONS) return false
  try {
    const salt = fromBase64Url(parts[2])
    const expectedB64 = parts[3]
    const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, [
      'deriveBits',
    ])
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
      key,
      256,
    )
    const actualB64 = toBase64Url(new Uint8Array(bits))
    return timingSafeEqualStr(actualB64, expectedB64)
  } catch {
    return false
  }
}

export function generateOpaqueToken(byteLen = 24): string {
  const buf = new Uint8Array(byteLen)
  crypto.getRandomValues(buf)
  return toBase64Url(buf)
}

export async function sha256Hex(raw: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(raw))
  return toHex(new Uint8Array(digest))
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  )
}

export async function signJwt(
  payload: Record<string, unknown>,
  secret: string,
  expiresInSeconds: number,
): Promise<{ token: string; expiresAt: string }> {
  const nowSec = Math.floor(Date.now() / 1000)
  const expSec = nowSec + expiresInSeconds
  const fullPayload = { ...payload, iat: nowSec, exp: expSec }
  const headerB64 = toBase64Url(enc.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })))
  const payloadB64 = toBase64Url(enc.encode(JSON.stringify(fullPayload)))
  const signingInput = `${headerB64}.${payloadB64}`
  const key = await importHmacKey(secret)
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(signingInput))
  return {
    token: `${signingInput}.${toBase64Url(new Uint8Array(sig))}`,
    expiresAt: new Date(expSec * 1000).toISOString(),
  }
}

export async function verifyJwt(
  token: string,
  secret: string,
  expectedType: 'access' | 'media' | 'sse',
): Promise<Record<string, unknown> | null> {
  const parts = token.split('.')
  if (parts.length !== 3) return null
  const [headerB64, payloadB64, sigB64] = parts
  try {
    const header = JSON.parse(dec.decode(fromBase64Url(headerB64))) as { alg?: string }
    if (header.alg !== 'HS256') return null
    const signingInput = `${headerB64}.${payloadB64}`
    const key = await importHmacKey(secret)
    const sigBytes = fromBase64Url(sigB64)
    const valid = await crypto.subtle.verify('HMAC', key, sigBytes, enc.encode(signingInput))
    if (!valid) return null
    const payload = JSON.parse(dec.decode(fromBase64Url(payloadB64))) as Record<string, unknown>
    const exp = Number(payload.exp)
    if (!Number.isFinite(exp) || exp <= Math.floor(Date.now() / 1000)) return null
    if (payload.type !== expectedType) return null
    return payload
  } catch {
    return null
  }
}
