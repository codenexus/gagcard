const encoder = new TextEncoder();
const decoder = new TextDecoder();
const signingKeys = new Map();

export function base64url(bytes) {
  return bytes.toBase64({ alphabet: 'base64url', omitPadding: true });
}

export function randomId() {
  return base64url(crypto.getRandomValues(new Uint8Array(16)));
}

async function giftKey(secret) {
  const raw = Uint8Array.fromBase64(secret);
  if (raw.length !== 32) throw new Error('Invalid encryption key');
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function encryptGift(gift, id, secret) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await giftKey(secret);
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode(id) },
    key, encoder.encode(JSON.stringify(gift)),
  );
  return iv.toBase64() + '.' + new Uint8Array(ciphertext).toBase64();
}

export async function decryptGift(stored, id, secret) {
  const [iv, ciphertext] = stored.split('.').map(part => Uint8Array.fromBase64(part));
  const key = await giftKey(secret);
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode(id) }, key, ciphertext,
  );
  return JSON.parse(decoder.decode(plaintext));
}

async function getSigningKey(issuer, kid) {
  let entry = signingKeys.get(issuer);
  if (!entry || entry.expiresAt <= Date.now()) {
    const response = await fetch(issuer + '/cdn-cgi/access/certs', { redirect: 'error' });
    if (!response.ok) throw new Error('Could not load Access signing keys');
    const { keys } = await response.json();
    entry = { keys, expiresAt: Date.now() + 60_000 };
    signingKeys.set(issuer, entry);
  }
  return entry.keys.find(key => key.kid === kid && key.kty === 'RSA');
}

export async function isAdmin(request, env) {
  if (env.ADMIN_PASSWORD) {
    return verifyAdminPassword(request, env.ADMIN_PASSWORD);
  }
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  const issuer = env.ACCESS_ISSUER;
  const audience = env.ACCESS_AUD;
  if (!token || !audience || !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer)) return false;

  try {
    const parts = token.split('.');
    if (parts.length !== 3 || parts.some(part => !/^[\w-]+$/.test(part))) return false;
    const [header, payload, signature] = parts;
    const decode = part => Uint8Array.fromBase64(part, { alphabet: 'base64url' });
    const { alg, kid } = JSON.parse(decoder.decode(decode(header)));
    if (alg !== 'RS256' || typeof kid !== 'string') return false;
    const claims = JSON.parse(decoder.decode(decode(payload)));
    const now = Date.now() / 1000;
    if (claims.iss !== issuer || !Array.isArray(claims.aud) || !claims.aud.includes(audience)
      || !Number.isFinite(claims.exp) || claims.exp <= now
      || (claims.nbf !== undefined && (!Number.isFinite(claims.nbf) || claims.nbf > now))
      || typeof claims.email !== 'string' || !claims.email || claims.type !== 'app') return false;
    const jwk = await getSigningKey(issuer, kid);
    if (!jwk) return false;
    const key = await crypto.subtle.importKey(
      'jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify'],
    );
    return await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5', key, decode(signature), encoder.encode(header + '.' + payload),
    );
  } catch {
    return false;
  }
}

async function verifyAdminPassword(request, password) {
  const header = request.headers.get('Authorization') || '';
  if (password.length < 32 || header.length > 512 || !/^Basic [A-Za-z0-9+/]+=*$/i.test(header)) {
    return false;
  }
  try {
    const credentials = atob(header.slice(6));
    if (!credentials.startsWith('admin:')) return false;
    const submitted = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(credentials.slice(6))));
    const expected = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(password)));
    let different = 0;
    for (let index = 0; index < expected.length; index++) {
      different |= submitted[index] ^ expected[index];
    }
    return different === 0;
  } catch {
    return false;
  }
}
