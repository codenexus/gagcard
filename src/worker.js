import { adminCard, adminList, fields, page, recipientGift } from './pages.js';
import { qrSvg } from './qr.js';
import { decryptGift, encryptGift, isAdmin, randomId } from './security.js';

const maxImage = 256 * 1024;
const maxForm = maxImage + 16 * 1024;
const recipientTitle = 'Fine. Here’s your actual gift.';
const idPattern = '[A-Za-z0-9_-]{22}';
const adminPattern = new RegExp(`^/admin/(${idPattern})(/qr\\.svg)?$`);
const giftPattern = new RegExp(`^/g/(${idPattern})$`);

class InputError extends Error {}

async function readForm(request) {
  const type = request.headers.get('Content-Type') || '';
  if (!/^(multipart\/form-data|application\/x-www-form-urlencoded)(;|$)/i.test(type)) {
    throw new InputError('Expected a form submission.');
  }
  const buffer = new Uint8Array(maxForm);
  let size = 0;
  if (!request.body) throw new InputError('The form was empty.');
  for await (const chunk of request.body) {
    if (size + chunk.byteLength > maxForm) throw new InputError('The form was too large.');
    buffer.set(chunk, size);
    size += chunk.byteLength;
  }
  try {
    return await new Response(buffer.subarray(0, size), { headers: { 'Content-Type': type } }).formData();
  } catch {
    throw new InputError('Could not read the form.');
  }
}

function textField(form, name, limit, required = false) {
  const raw = form.get(name) ?? '';
  if (typeof raw !== 'string' || raw.length > limit || (required && !raw.trim())) {
    throw new InputError(`Check the ${name} field.`);
  }
  return raw.trim();
}

async function readGift(form, current) {
  const gift = Object.fromEntries(fields.map(([name, , limit, required]) =>
    [name, textField(form, name, limit, required)]));
  const url = URL.parse(gift.url);
  if (!url || url.protocol !== 'https:' || url.username || url.password) {
    throw new InputError('Enter an HTTPS redemption URL.');
  }
  gift.url = url.href;
  gift.image = form.has('removeImage') ? '' : current?.image || '';
  const file = form.get('image');
  if (file instanceof File && file.size) {
    if (file.size > maxImage) throw new InputError('The image must be 256 KiB or smaller.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const magic = bytes.subarray(0, 12).toHex();
    const mime = magic.startsWith('89504e470d0a1a0a') ? 'image/png'
      : magic.startsWith('ffd8ff') ? 'image/jpeg'
      : /^52494646.{8}57454250$/.test(magic) ? 'image/webp' : '';
    if (!mime) throw new InputError('Choose a PNG, JPEG or WebP image.');
    gift.image = `data:${mime};base64,${bytes.toBase64()}`;
  }
  return gift;
}

function createResponder(admin) {
  const nonce = randomId();
  const headers = {
    'Cache-Control': 'no-store, private',
    'X-Robots-Tag': 'noindex, nofollow, noarchive, nosnippet',
    'Referrer-Policy': admin ? 'same-origin' : 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy': `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; img-src data:; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`,
  };
  return {
    html(title, body, status = 200, copy = false, extraHeaders = {}) {
      return new Response(page(title, body, nonce, copy), {
        status, headers: { ...headers, ...extraHeaders, 'Content-Type': 'text/html; charset=utf-8' },
      });
    },
    redirect(location) {
      return new Response(null, { status: 303, headers: { ...headers, Location: location } });
    },
    svg(value) {
      return new Response(qrSvg(value), {
        headers: {
          ...headers, 'Content-Type': 'image/svg+xml',
          'Content-Disposition': 'attachment; filename="gagcard-qr.svg"',
        },
      });
    },
  };
}

async function adminRoute(request, env, url, response) {
  if (!await isAdmin(request, env)) {
    if (env.ADMIN_PASSWORD) {
      return response.html('Sign-in required', '', 401, false, {
        'WWW-Authenticate': 'Basic realm="Gagcard admin", charset="UTF-8"',
      });
    }
    return response.html('Sign-in required', '', 403);
  }
  const creating = url.pathname === '/admin';
  const match = adminPattern.exec(url.pathname);
  if (!creating && !match) return response.html('Page unavailable', '', 404);
  const [, id, svg] = match || [];
  const db = env.DB;
  if (request.method === 'GET') {
    if (creating) {
      const { results } = await db.prepare(
        'SELECT id, label, active, gift IS NOT NULL AS has_gift FROM cards ORDER BY label, id',
      ).all();
      return response.html('Physical cards', adminList(results));
    }
    const card = await db.prepare('SELECT * FROM cards WHERE id = ?').bind(id).first();
    if (!card) return response.html('Card unavailable', '', 404);
    const publicUrl = new URL('/g/' + id, env.PUBLIC_ORIGIN).href;
    if (svg) return response.svg(publicUrl);
    const gift = card.gift && await decryptGift(card.gift, id, env.GIFT_KEY);
    return response.html(card.label, adminCard(card, gift, publicUrl));
  }

  if (request.method !== 'POST' || svg) return response.html('Method unavailable', '', 405);
  if (request.headers.get('Origin') !== url.origin) return response.html('Request blocked', '', 403);
  const form = await readForm(request);
  if (creating) {
    const label = textField(form, 'label', 80, true);
    const newId = randomId();
    await db.prepare('INSERT INTO cards (id, label) VALUES (?, ?)').bind(newId, label).run();
    return response.redirect('/admin/' + newId);
  }

  const card = await db.prepare('SELECT * FROM cards WHERE id = ?').bind(id).first();
  if (!card) return response.html('Card unavailable', '', 404);
  if (String(card.revision) !== form.get('revision')) return outdated(response, id);

  let payload = card.gift;
  let active = 0;
  switch (form.get('action')) {
    case 'save': {
      const current = card.gift && await decryptGift(card.gift, id, env.GIFT_KEY);
      payload = await encryptGift(await readGift(form, current), id, env.GIFT_KEY);
      break;
    }
    case 'activate':
      if (!payload) throw new InputError('Save a gift before activating the card.');
      await decryptGift(payload, id, env.GIFT_KEY);
      active = 1;
      break;
    case 'deactivate':
      break;
    case 'clear':
      payload = null;
      break;
    default:
      throw new InputError('Choose a card action.');
  }
  const result = await db.prepare(
    'UPDATE cards SET gift = ?, active = ?, revision = revision + 1 WHERE id = ? AND revision = ?',
  ).bind(payload, active, id, card.revision).run();
  return result.meta.changes ? response.redirect('/admin/' + id) : outdated(response, id);
}

function outdated(response, id) {
  return response.html('Card changed', `<p><a href="/admin/${id}">Reload the card</a> to see the current details.</p>`, 409);
}

async function recipientRoute(request, env, id, response) {
  if (request.method === 'GET') {
    const card = await env.DB.prepare('SELECT 1 FROM cards WHERE id = ? AND active = 1').bind(id).first();
    if (!card) return unavailable(response);
    return response.html(recipientTitle, '<form method="post"><button>Reveal gift</button></form>');
  }
  if (request.method !== 'POST') return response.html('Method unavailable', '', 405);
  const card = await env.DB.prepare('SELECT gift FROM cards WHERE id = ? AND active = 1').bind(id).first();
  if (!card) return unavailable(response);
  const gift = await decryptGift(card.gift, id, env.GIFT_KEY);
  return response.html(recipientTitle, recipientGift(gift), 200, true);
}

function unavailable(response) {
  return response.html('Gift unavailable', '<p>There’s no active gift at this link right now.</p>', 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const admin = url.pathname === '/admin' || url.pathname.startsWith('/admin/');
    const response = createResponder(admin);
    if (url.origin !== env.PUBLIC_ORIGIN || url.protocol !== 'https:') return unavailable(response);
    try {
      if (admin) return await adminRoute(request, env, url, response);
      const gift = giftPattern.exec(url.pathname);
      return gift ? await recipientRoute(request, env, gift[1], response) : unavailable(response);
    } catch (error) {
      if (error instanceof InputError) return response.html('Check your entry', `<p>${error.message}</p>`, 400);
      return response.html('Temporarily unavailable', '<p>Please try again shortly.</p>', 503);
    }
  },
};
