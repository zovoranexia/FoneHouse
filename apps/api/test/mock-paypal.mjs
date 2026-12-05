// A tiny stand-in for the PayPal REST API, just big enough for the commerce smoke test.
//   Start the API with PAYPAL_API_BASE_OVERRIDE=http://localhost:4010 (ignored in production).
//   Credentials it accepts: client id "mock-client-id", secret "mock-client-secret". Webhook id "mock-webhook-id".
//   A webhook is "genuine" when its paypal-transmission-sig header is "valid-signature".
import { createServer } from 'node:http';

export const MOCK = { clientId: 'mock-client-id', clientSecret: 'mock-client-secret', webhookId: 'mock-webhook-id' };

export function startMockPayPal(port = 4010) {
  const orders = new Map();
  let seq = 0;
  const prefix = Date.now().toString(36).toUpperCase(); // ids stay unique across test runs, like real PayPal ids
  /** Test controls: what the next capture returns. */
  const control = { captureStatus: 'COMPLETED', amountOverride: null, tokenCalls: 0, captureCalls: 0 };

  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks).toString('utf8');
    const json = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    const url = new URL(req.url, 'http://x');

    if (url.pathname === '/v1/oauth2/token') {
      control.tokenCalls++;
      const expected = 'Basic ' + Buffer.from(`${MOCK.clientId}:${MOCK.clientSecret}`).toString('base64');
      if (req.headers.authorization !== expected) return json(401, { error: 'invalid_client' });
      return json(200, { access_token: 'mock-token', expires_in: 3600, token_type: 'Bearer' });
    }
    if (req.headers.authorization !== 'Bearer mock-token') return json(401, { name: 'AUTHENTICATION_FAILURE' });

    if (url.pathname === '/v2/checkout/orders' && req.method === 'POST') {
      const body = JSON.parse(raw);
      const unit = body.purchase_units[0];
      const id = `MOCKORDER${prefix}${++seq}`;
      orders.set(id, { unit });
      return json(201, { id, status: 'CREATED' });
    }
    const cap = url.pathname.match(/^\/v2\/checkout\/orders\/([^/]+)\/capture$/);
    if (cap && req.method === 'POST') {
      control.captureCalls++;
      const order = orders.get(cap[1]);
      if (!order) return json(404, { name: 'RESOURCE_NOT_FOUND' });
      if (control.captureStatus === 'FAILED') return json(422, { name: 'UNPROCESSABLE_ENTITY', details: [{ issue: 'INSTRUMENT_DECLINED' }] });
      const amount = control.amountOverride ?? order.unit.amount;
      return json(201, {
        id: cap[1],
        status: 'COMPLETED',
        purchase_units: [{ payments: { captures: [{ id: `MOCKCAP${cap[1]}`, status: control.captureStatus, amount, custom_id: order.unit.custom_id, invoice_id: order.unit.invoice_id }] } }],
      });
    }
    if (url.pathname === '/v1/notifications/verify-webhook-signature' && req.method === 'POST') {
      const body = JSON.parse(raw);
      const ok = body.transmission_sig === 'valid-signature' && body.webhook_id === MOCK.webhookId && body.webhook_event?.id;
      return json(200, { verification_status: ok ? 'SUCCESS' : 'FAILURE' });
    }
    json(404, { error: 'not found' });
  });

  return new Promise((resolve) => server.listen(port, () => resolve({ server, control, orders, close: () => new Promise((r) => server.close(r)) })));
}
