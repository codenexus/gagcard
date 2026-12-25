export function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

const styles = `
  :root{color-scheme:light;background:#eee9dd;color:#222116;font:17px/1.5 system-ui,sans-serif}
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;display:grid;align-items:center;padding:24px 16px}
  main{width:min(100%,38rem);margin:auto;padding:clamp(20px,5vw,48px);background:#fffdf6;
       border:2px solid;border-radius:22px;box-shadow:6px 7px #27271f}
  h1{font-size:clamp(2rem,7vw,3.7rem);line-height:1.03;letter-spacing:-.06em;margin:0 0 .5em}
  h2{line-height:1.15;margin-top:0}
  p{margin:0 0 1rem}
  a{color:inherit;text-underline-offset:.18em}
  form{margin:0}
  form + form{margin-top:.65rem}
  button,.button{font:inherit;font-weight:700;color:#222116;background:#e9ef9b;cursor:pointer;
    border:2px solid;border-radius:9px;padding:.55rem .85rem;text-decoration:none;display:inline-block}
  button:hover,.button:hover{background:#f2f6bc}
  :focus-visible{outline:3px solid #4552d5;outline-offset:3px}
  .gift{background:#f2eee0;border-radius:13px;padding:1rem;margin-bottom:1rem}
  .gift img{display:block;max-width:100%;max-height:18rem;border-radius:8px;margin-bottom:1rem}
  .value{font-size:1.4rem;font-weight:700}
  .message{white-space:pre-wrap;overflow-wrap:anywhere}
  .copy{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem;margin:.5rem 0 1rem}
  code{overflow-wrap:anywhere;user-select:all}
  label{display:block;font-weight:650;margin-bottom:.8rem}
  input,textarea{display:block;width:100%;font:inherit;margin-top:.2rem;padding:.45rem;
    background:white;border:1px solid #6d695b;border-radius:5px}
  .checkbox{display:inline;width:auto}
  small{display:block;font-weight:400}
  .actions{display:flex;flex-wrap:wrap;align-items:center;gap:.65rem;margin-top:1rem}
  .actions form{margin:0}
  ul{padding-left:1.4em}
  li{margin:.4rem 0;overflow-wrap:anywhere}
  #copy-status:empty{display:none}
`;

const copyScript = `
  for (const button of document.querySelectorAll('[data-copy]')) {
    button.addEventListener('click', async () => {
      const value = document.getElementById(button.dataset.copy);
      const status = document.getElementById('copy-status');
      try {
        await navigator.clipboard.writeText(value.textContent);
        status.textContent = 'Copied ' + button.dataset.copy + '.';
      } catch {
        const selection = window.getSelection();
        selection.selectAllChildren(value);
        status.textContent = 'Copy the selected text.';
      }
    });
  }
`;

export function page(title, body, nonce, copy = false) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title><style nonce="${nonce}">${styles}</style>
</head><body><main><h1>${escapeHtml(title)}</h1>${body}</main>
${copy ? `<script nonce="${nonce}">${copyScript}</script>` : ''}</body></html>`;
}

export function recipientGift(gift) {
  const copyField = (label, id, value) => `<strong>${label}</strong><div class="copy">
    <code id="${id}">${escapeHtml(value)}</code><button data-copy="${id}">Copy ${id}</button></div>`;
  return `<section class="gift" aria-label="Gift card">
    ${gift.image ? `<img alt="Gift card artwork" src="${escapeHtml(gift.image)}">` : ''}
    <h2>${escapeHtml(gift.retailer)}</h2>
    <p class="value">${escapeHtml(gift.value)}</p>
    ${gift.message ? `<p class="message">${escapeHtml(gift.message)}</p>` : ''}
    ${copyField('Gift card number or code', 'code', gift.code)}
    ${gift.pin ? copyField('PIN', 'PIN', gift.pin) : ''}
    <p id="copy-status" role="status"></p>
    </section><a class="button" href="${escapeHtml(gift.url)}" rel="noreferrer">Redeem gift card</a>`;
}

export function adminList(cards) {
  const list = cards.map(card => `<li><a href="/admin/${card.id}">${escapeHtml(card.label)}</a>
    · ${card.active ? 'Active' : card.has_gift ? 'Inactive' : 'Empty'}</li>`).join('');
  return `${list ? `<ul>${list}</ul>` : '<p>No physical cards yet.</p>'}
    <form method="post"><label>New card label <input name="label" required maxlength="80"></label>
    <button>Create card</button></form>`;
}

export const fields = [
  ['retailer', 'Retailer', 120, true],
  ['value', 'Value including currency', 40, true],
  ['code', 'Gift card number or code', 256, true],
  ['pin', 'PIN', 80, false],
  ['url', 'HTTPS redemption URL', 2048, true],
  ['message', 'Personal message', 1200, false],
];

export function adminCard(card, gift, publicUrl) {
  const version = `<input type="hidden" name="revision" value="${card.revision}">`;
  const inputs = fields.map(([name, label, limit, required]) => {
    const value = escapeHtml(gift?.[name]);
    const control = name === 'message'
      ? `<textarea name="${name}" maxlength="${limit}" rows="4">${value}</textarea>`
      : `<input name="${name}" type="${name === 'url' ? 'url' : 'text'}"
        value="${value}" maxlength="${limit}" ${required ? 'required' : ''}>`;
    return `<label>${label}${control}</label>`;
  }).join('');
  const action = (name, title) => `<form method="post">${version}<button name="action" value="${name}">${title}</button></form>`;
  return `<p><a href="/admin">All cards</a></p>
    <p>Status <strong>${card.active ? 'Active' : gift ? 'Inactive' : 'Empty'}</strong></p>
    <p><a href="${escapeHtml(publicUrl)}">Recipient page</a> · <a href="/admin/${card.id}/qr.svg">Download QR SVG</a></p>
    <form method="post" enctype="multipart/form-data" autocomplete="off">${version}${inputs}
      <label>Gift image <small>Optional PNG, JPEG or WebP, up to 256 KiB.</small>
      <input type="file" name="image" accept="image/png,image/jpeg,image/webp"></label>
      ${gift?.image ? '<label>Remove current image <input type="checkbox" name="removeImage" class="checkbox"></label>' : ''}
      <button name="action" value="save">Save as inactive</button>
    </form>
    <div class="actions">
      ${gift ? (card.active ? action('deactivate', 'Deactivate') : action('activate', 'Activate')) : ''}
      ${gift ? action('clear', 'Clear gift') : ''}
    </div>`;
}
