/**
 * kapda load test (T6.7a).
 *
 * Models two kinds of session against one API stack:
 *   browse    home, a category, a search with suggestions, a product page
 *   checkout  OTP sign-in, an address, a cart line, an order, payment through the gateway
 *
 * Launch traffic from the NFRs (docs/01, 1.4): 50,000 daily users and 5,000 orders a day. The
 * busiest hour is taken as 15% of the day, which is 2.1 sessions and 0.21 orders a second; the
 * `launch` profile runs at twice that for ten minutes. Thresholds are the NFR targets.
 *
 * The checkout scenario needs the stack's SMS and payment providers in fake mode (it reads the
 * OTP from /v1/dev/otp and pays through /v1/dev/payments) and OTP_REQUESTS_PER_HOUR raised, so it
 * runs on staging and locally, never on production. Phones use the 99890 series.
 *
 *   docker run --rm -i --network host -e BASE_URL=http://localhost:4000 -e PROFILE=smoke \
 *     -e CHECKOUT=1 grafana/k6:1.5.0 run - < scripts/load/k6-launch.js
 *
 * Environment: BASE_URL (API origin), MARKET (IN or AE, default IN), PROFILE (smoke or launch),
 * CHECKOUT (1 to run the checkout scenario), ADDRESS (JSON for the shopper address when the
 * market's default does not fit).
 */
/* global __ENV, __VU, __ITER */
import http from 'k6/http';
import { check, group, sleep } from 'k6';

const BASE = (__ENV.BASE_URL || 'http://localhost:4000').replace(/\/$/, '');
const MARKET = __ENV.MARKET || 'IN';
const PROFILE = __ENV.PROFILE || 'smoke';
const CHECKOUT = __ENV.CHECKOUT === '1';

const PROFILES = {
  // One of each flow, enough to prove the script and the stack still agree.
  smoke: {
    browse: {
      executor: 'constant-arrival-rate',
      rate: 2,
      timeUnit: '1s',
      duration: '20s',
      preAllocatedVUs: 5,
      maxVUs: 20,
    },
    checkout: { executor: 'per-vu-iterations', vus: 1, iterations: 1 },
  },
  // Twice the busiest launch hour: 4.2 browse sessions and 0.42 checkouts a second.
  launch: {
    browse: {
      executor: 'constant-arrival-rate',
      rate: 252,
      timeUnit: '1m',
      duration: '10m',
      preAllocatedVUs: 40,
      maxVUs: 200,
    },
    checkout: {
      executor: 'constant-arrival-rate',
      rate: 25,
      timeUnit: '1m',
      duration: '10m',
      preAllocatedVUs: 10,
      maxVUs: 60,
    },
  },
};

const profile = PROFILES[PROFILE];
if (!profile) throw new Error(`PROFILE must be smoke or launch, got ${PROFILE}`);

const scenarios = { browse: { ...profile.browse, exec: 'browse', tags: { flow: 'browse' } } };
if (CHECKOUT)
  scenarios.checkout = { ...profile.checkout, exec: 'checkout', tags: { flow: 'checkout' } };

// The smoke profile proves the script against any stack, including a laptop, so it only fails on
// errors; the launch profile holds the stack to the NFR latency targets as well.
const thresholds = {
  http_req_failed: ['rate<0.01'],
  checks: ['rate>0.99'],
};
if (PROFILE === 'launch') {
  thresholds['http_req_duration{kind:api}'] = ['p(95)<300'];
  thresholds['http_req_duration{kind:search}'] = ['p(95)<150'];
}

export const options = {
  scenarios,
  thresholds,
  summaryTrendStats: ['avg', 'p(50)', 'p(95)', 'p(99)', 'max'],
};

const DEFAULT_ADDRESS = {
  IN: {
    name: 'Load Test',
    phone: '+919989000000',
    line1: '12 MG Road',
    city: 'Bengaluru',
    region: 'Karnataka',
    postalCode: '560001',
  },
  AE: {
    name: 'Load Test',
    phone: '+971509890000',
    line1: 'Villa 12, Al Wasl Road',
    city: 'Dubai',
    region: 'Dubai',
  },
};
const ADDRESS = __ENV.ADDRESS ? JSON.parse(__ENV.ADDRESS) : DEFAULT_ADDRESS[MARKET];

const DIAL = { IN: '+91', AE: '+971' };

function headers(extra = {}) {
  return { 'Content-Type': 'application/json', 'X-Market': MARKET, ...extra };
}

/** Spreads per-IP limits across virtual users; the load balancer replaces it in a real stack. */
function forwardedFor() {
  return `10.${(__VU >> 8) & 255}.${__VU & 255}.${(__ITER % 250) + 1}`;
}

function get(path, kind, extra = {}) {
  return http.get(`${BASE}${path}`, {
    headers: headers(extra),
    tags: { kind, name: path.split('?')[0] },
  });
}

function post(method, path, body, kind, extra = {}) {
  return http.request(method, `${BASE}${path}`, body === undefined ? null : JSON.stringify(body), {
    headers: headers(extra),
    tags: { kind, name: path.replace(/[0-9a-f-]{36}|fake_[a-z0-9]+/g, ':id') },
  });
}

function json(res) {
  try {
    return res.json();
  } catch {
    return null;
  }
}

function think(seconds) {
  if (PROFILE !== 'smoke') sleep(seconds);
}

export function browse() {
  let productSlug;
  group('home', () => {
    const categories = get('/v1/categories', 'api');
    const deals = get('/v1/products?sort=discount&pageSize=8', 'api');
    check(categories, { 'categories 200': (r) => r.status === 200 });
    check(deals, { 'deals 200': (r) => r.status === 200 });
    const list = json(deals);
    const cats = json(categories);
    const items = list && list.items ? list.items : [];
    if (items.length) productSlug = items[Math.floor(Math.random() * items.length)].slug;
    think(2);
    if (Array.isArray(cats) && cats.length) {
      const cat = cats[Math.floor(Math.random() * cats.length)];
      const listing = get(
        `/v1/products?category=${encodeURIComponent(cat.slug)}&pageSize=24`,
        'api',
      );
      check(listing, { 'category 200': (r) => r.status === 200 });
    }
  });
  think(3);
  group('search', () => {
    const suggest = get('/v1/search/suggest?q=ku', 'search');
    const results = get('/v1/search?q=kurta&pageSize=24', 'search');
    check(suggest, { 'suggest 200': (r) => r.status === 200 });
    check(results, { 'search 200': (r) => r.status === 200 });
    const found = json(results);
    if (!productSlug && found && found.items && found.items.length)
      productSlug = found.items[0].slug;
  });
  think(3);
  if (productSlug) {
    const product = get(`/v1/products/${productSlug}`, 'api');
    check(product, { 'product 200': (r) => r.status === 200 });
  }
  think(5);
}

export function checkout() {
  const phone = `${DIAL[MARKET]}99890${String((__VU * 997 + __ITER) % 100000).padStart(5, '0')}`;
  const ip = forwardedFor();
  let token;
  group('sign in', () => {
    const requested = post('POST', '/v1/auth/otp', { phone }, 'api', { 'X-Forwarded-For': ip });
    check(requested, { 'otp requested': (r) => r.status === 200 });
    const code = get(`/v1/dev/otp?phone=${encodeURIComponent(phone)}`, 'dev');
    check(code, { 'otp read': (r) => r.status === 200 });
    const verified = post(
      'POST',
      '/v1/auth/verify',
      { phone, code: (json(code) || {}).code, client: 'mobile' },
      'api',
      { 'X-Forwarded-For': ip },
    );
    check(verified, { 'signed in': (r) => r.status === 200 });
    token = (json(verified) || {}).accessToken;
  });
  if (!token) return;
  const auth = { Authorization: `Bearer ${token}`, 'X-Forwarded-For': ip };

  let variantId;
  group('pick', () => {
    const list = get('/v1/products?pageSize=8', 'api', auth);
    const items = (json(list) || {}).items || [];
    const item = items[Math.floor(Math.random() * items.length)];
    if (!item) return;
    const product = get(`/v1/products/${item.slug}`, 'api', auth);
    const variants = ((json(product) || {}).variants || []).filter((v) => v.inStock !== false);
    if (variants.length) variantId = variants[0].id;
  });
  if (!variantId) return;
  think(4);

  let orderId;
  group('order', () => {
    const line = post('PUT', `/v1/cart/items/${variantId}`, { quantity: 1 }, 'api', auth);
    check(line, { 'cart line 200': (r) => r.status === 200 });
    const address = post('POST', '/v1/me/addresses', ADDRESS, 'api', auth);
    check(address, { 'address 201': (r) => r.status === 201 });
    const addressId = (json(address) || {}).id;
    if (!addressId) return;
    const order = post('POST', '/v1/orders', { addressId, paymentMethod: 'online' }, 'api', {
      ...auth,
      'Idempotency-Key': crypto.randomUUID(),
    });
    check(order, { 'order 201': (r) => r.status === 201 });
    orderId = (json(order) || {}).id;
  });
  if (!orderId) return;
  think(2);

  group('pay', () => {
    const intent = post('POST', `/v1/orders/${orderId}/pay`, undefined, 'api', auth);
    check(intent, { 'intent 201': (r) => r.status === 201 });
    const providerOrderId = (json(intent) || {}).providerOrderId;
    if (!providerOrderId) return;
    const paid = post(
      'POST',
      `/v1/dev/payments/${providerOrderId}/capture`,
      undefined,
      'dev',
      auth,
    );
    check(paid, { captured: (r) => r.status >= 200 && r.status < 300 });
    const order = get(`/v1/orders/${orderId}`, 'api', auth);
    check(order, {
      'order placed': (r) => r.status === 200 && (json(r) || {}).status === 'placed',
    });
  });
}
