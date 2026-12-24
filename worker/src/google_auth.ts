import { ApiError } from './helpers'

export interface VerifiedGoogleProfile {
  sub: string
  email: string
  name: string
  picture: string | null
}

interface GoogleJwk extends JsonWebKey {
  kid?: string
  alg?: string
}

let cachedJwks: { keys: GoogleJwk[]; expiresAt: number } | null = null

function base64UrlToBytes(input: string): Uint8Array {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/')
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4)
  const binary = atob(padded)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i)
  return out
}

function decodeJwtPart<T>(part: string): T {
  const bytes = base64UrlToBytes(part)
  return JSON.parse(new TextDecoder().decode(bytes)) as T
}

async function getGoogleJwks(forceRefresh = false): Promise<GoogleJwk[]> {
  if (!forceRefresh && cachedJwks && cachedJwks.expiresAt > Date.now()) {
    return cachedJwks.keys
  }
  const res = await fetch('https://www.googleapis.com/oauth2/v3/certs', {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(6000),
  })
  if (!res.ok) {
    throw new ApiError(502, 'google_certs_unavailable', 'Could not verify Google sign-in right now.')
  }
  const data = (await res.json()) as { keys?: GoogleJwk[] }
  const keys = Array.isArray(data.keys) ? data.keys : []
  cachedJwks = { keys, expiresAt: Date.now() + 60 * 60 * 1000 }
  return keys
}

/**
 * Cryptographically verifies a Google Identity Services ID token (RS256)
 * using Web Crypto API and Google's public JWKS certificates.
 */
export async function verifyGoogleIdToken(
  idToken: string,
  expectedClientId: string,
): Promise<VerifiedGoogleProfile> {
  const parts = idToken.split('.')
  if (parts.length !== 3) {
    throw new ApiError(401, 'invalid_google_token', 'Invalid Google sign-in token.')
  }
  const [headerB64, payloadB64, sigB64] = parts

  let header: { alg?: string; kid?: string }
  let payload: {
    iss?: string
    aud?: string
    sub?: string
    email?: string
    email_verified?: boolean | string
    name?: string
    picture?: string
    exp?: number
  }
  try {
    header = decodeJwtPart(headerB64)
    payload = decodeJwtPart(payloadB64)
  } catch {
    throw new ApiError(401, 'invalid_google_token', 'Could not parse Google sign-in token.')
  }

  if (header.alg !== 'RS256' || !header.kid) {
    throw new ApiError(401, 'invalid_google_token', 'Unsupported Google token signature.')
  }

  let keys = await getGoogleJwks(false)
  let jwk = keys.find((k) => k.kid === header.kid)
  if (!jwk) {
    keys = await getGoogleJwks(true)
    jwk = keys.find((k) => k.kid === header.kid)
  }
  if (!jwk) {
    throw new ApiError(401, 'invalid_google_token', 'Google signing key not recognized.')
  }

  const cryptoKey = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify'],
  )
  const signedData = new TextEncoder().encode(`${headerB64}.${payloadB64}`)
  const sigBytes = base64UrlToBytes(sigB64)
  const sigOk = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    sigBytes,
    signedData,
  )
  if (!sigOk) {
    throw new ApiError(401, 'invalid_google_token', 'Google token signature verification failed.')
  }

  const validIss =
    payload.iss === 'https://accounts.google.com' || payload.iss === 'accounts.google.com'
  if (!validIss) {
    throw new ApiError(401, 'invalid_google_token', 'Invalid Google token issuer.')
  }
  if (payload.aud !== expectedClientId) {
    throw new ApiError(401, 'invalid_google_token', 'Google token audience mismatch.')
  }
  const nowSec = Math.floor(Date.now() / 1000)
  if (!payload.exp || payload.exp < nowSec - 60) {
    throw new ApiError(401, 'expired_google_token', 'Google sign-in token expired. Please try again.')
  }
  const verifiedEmail = payload.email_verified === true || payload.email_verified === 'true'
  if (!verifiedEmail || !payload.email || !payload.sub) {
    throw new ApiError(401, 'unverified_google_email', 'A verified Google email address is required.')
  }

  return {
    sub: payload.sub,
    email: payload.email.trim().toLowerCase(),
    name: (payload.name || payload.email.split('@')[0] || 'Diary Writer').trim().slice(0, 80),
    picture: typeof payload.picture === 'string' && payload.picture.startsWith('https://')
      ? payload.picture
      : null,
  }
}
