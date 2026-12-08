const githubOrigin = 'https://mr-ace-w.github.io';
const amount = 100;
const currency = 980;
const mono = 'https://api.monobank.ua/api/merchant/invoice/';
const uuid = /^[0-9a-f-]{36}$/;

function json(data, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

async function bank(token, path, options = {}) {
  const response = await fetch(mono + path, {
    ...options,
    headers: { 'X-Token': token, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(8000)
  });
  if (!response.ok) {
    const reason = await response.json().catch(() => ({}));
    const code = typeof reason.errCode === 'string' && /^[A-Z_0-9]{1,40}$/.test(reason.errCode)
      ? reason.errCode : undefined;
    throw Object.assign(new Error('Bank unavailable'), { bankStatus: response.status, bankCode: code });
  }
  return response.json();
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    if (origin !== githubOrigin) return handleRequest(request, env);

    const headers = {
      'Access-Control-Allow-Origin': githubOrigin,
      'Vary': 'Origin',
      'Cache-Control': 'no-store'
    };
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          ...headers,
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'X-Revive-Id'
        }
      });
    }

    const response = await handleRequest(request, env);
    for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
    return response;
  }
};

async function handleRequest(request, env) {
  const url = new URL(request.url);
  const test = env.PAYMENT_MODE === 'test';
  const token = test ? env.MONO_TEST_TOKEN : env.PAYMENT_MODE === 'live' ? env.MONO_LIVE_TOKEN : null;
  if (url.pathname === '/api/revive/config') {
    return json({ enabled: Boolean(env.DB && token), test });
  }

  if (!env.DB || !token) return json({ status: 'unavailable' }, 503);
  if (request.method !== 'POST') return json({ status: 'method' }, 405);
  const origin = request.headers.get('Origin');
  if (origin !== url.origin && origin !== githubOrigin) return json({ status: 'forbidden' }, 403);

  let step = 'request';
  try {
    if (url.pathname === '/api/revive/create') {
      const id = crypto.randomUUID();
      step = 'bank-create';
      const invoice = await bank(token, 'create', {
        method: 'POST',
        body: JSON.stringify({
          amount, ccy: currency, validity: 900,
          merchantPaymInfo: { reference: id, destination: 'VIPERR revive' }
        })
      });
      step = 'checkout-url';
      const checkout = new URL(invoice.pageUrl);
      if (!invoice.invoiceId || !['https://pay.mbnk.biz', 'https://pay.monobank.ua'].includes(checkout.origin)) {
        throw new Error('Invalid checkout response');
      }
      step = 'database-insert';
      await env.DB.prepare('INSERT INTO payments (id, invoice, expires) VALUES (?, ?, ?)')
        .bind(id, invoice.invoiceId, Date.now() + 1800_000).run();
      return json({ id, checkout: checkout.href });
    }

    if (url.pathname !== '/api/revive/claim') return json({ status: 'not_found' }, 404);
    const id = request.headers.get('X-Revive-Id');
    if (!id || !uuid.test(id)) return json({ status: 'not_found' }, 404);

    const now = Date.now();
    const payment = await env.DB.prepare('SELECT * FROM payments WHERE id = ? AND expires > ?')
      .bind(id, now).first();
    if (!payment) return json({ status: 'expired' }, 404);
    if (payment.used) return json({ status: 'used' }, 409);

    const check = await env.DB.prepare(
      'UPDATE payments SET checked = ? WHERE id = ? AND checked <= ? AND used = 0'
    ).bind(now, id, now - 3000).run();
    if (check.meta.changes !== 1) return json({ status: 'pending' });

    const invoice = await bank(token, 'status?invoiceId=' + encodeURIComponent(payment.invoice));
    if (invoice.status !== 'success') {
      const failed = ['failure', 'expired', 'reversed'].includes(invoice.status);
      return json({ status: failed ? 'failed' : 'pending' });
    }

    if (invoice.invoiceId !== payment.invoice || invoice.reference !== id ||
        invoice.ccy !== currency || invoice.amount !== amount || invoice.finalAmount !== amount) {
      return json({ status: 'invalid' }, 409);
    }

    const claim = await env.DB.prepare(
      'UPDATE payments SET used = 1 WHERE id = ? AND used = 0 AND expires > ?'
    ).bind(id, Date.now()).run();
    return claim.meta.changes === 1 ? json({ status: 'paid' }) : json({ status: 'used' }, 409);
  } catch (error) {
    if (test) {
      return json({ status: 'unavailable', step, bankStatus: error.bankStatus, bankCode: error.bankCode }, 503);
    }
    return json({ status: 'unavailable' }, 503);
  }
}
