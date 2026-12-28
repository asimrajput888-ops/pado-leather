// api/checkout.js: prices Supabase se aate hain, browser se nahi
const SUPA_URL = 'https://hosomojzhbqtnatohkxr.supabase.co';
const SUPA_KEY = 'sb_publishable_GzK0BajPHPxKz_mBMGlXgA_EAPn1Eg6';
const COUNTRIES = ['CA','US','GB','AU','NZ','IN','AE','SA','QA','KW','BH','OM','DE','FR','IE','IT','ES','NL','AT','BE','PT','FI','CH','SG','JP'];
const PROVINCES = ['SK','AB','MB','BC','ON','QC','NB','NS','PE','NL','YT','NT','NU','CA'];

function shipping(sub, c) {
  const [flat, freeAt, label, min, max] =
    c === 'SK' ? [10, 99, 'Saskatchewan', 1, 3] :
    ['YT','NT','NU'].includes(c) ? [20, 129, 'Canadian Territories', 5, 10] :
    PROVINCES.includes(c) ? [13, 99, 'Canada', 2, 7] :
    c === 'US' ? [17, 129, 'United States', 5, 8] :
    [30, 179, 'International', 7, 15];
  return { cost: sub >= freeAt ? 0 : flat, label, min, max };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const b = req.body || {};
    const key = (process.env.STRIPE_SECRET_KEY || '').trim();
    if (!key) return res.status(500).json({ error: 'STRIPE_SECRET_KEY missing hai' });
    const items = Array.isArray(b.items) ? b.items.slice(0, 30) : [];
    if (!items.length) return res.status(400).json({ error: 'Cart empty' });

    const ids = [...new Set(items.map(i => String(i.id).replace(/[^\w-]/g, '')))];
    const db = await fetch(`${SUPA_URL}/rest/v1/products?id=in.(${ids.join(',')})&select=id,title,price,stock,hidden`,
      { headers: { apikey: SUPA_KEY, Authorization: `Bearer ${SUPA_KEY}` } });
    if (!db.ok) throw new Error('Product lookup failed');
    const catalog = new Map((await db.json()).map(p => [String(p.id), p]));

    const params = new URLSearchParams();
    const add = (k, v) => params.append(k, String(v));
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    const origin = `https://${host}`;
    add('mode', 'payment');
    add('success_url', `${origin}/#/order-success?session_id={CHECKOUT_SESSION_ID}`);
    add('cancel_url', `${origin}/#/checkout`);
    add('payment_method_types[0]', 'card');
    add('phone_number_collection[enabled]', true);
    COUNTRIES.forEach((c, i) => add(`shipping_address_collection[allowed_countries][${i}]`, c));

    let subtotal = 0;
    const summary = [];
    const used = {};
    for (const [i, it] of items.entries()) {
      const p = catalog.get(String(it.id));
      const qty = Math.min(10, Math.max(1, Math.floor(Number(it.qty) || 1)));
      if (!p || p.hidden || !(Number(p.price) > 0)) return res.status(400).json({ error: 'Item unavailable, cart refresh karein' });
      used[p.id] = (used[p.id] || 0) + qty;
      if (used[p.id] > p.stock) return res.status(400).json({ error: `${p.title}: stock kam hai` });
      subtotal += Number(p.price) * qty;
      const stamp = String(it.stamp || '').toUpperCase().replace(/[^A-Z ]/g, '').slice(0, 10).trim();
      const finish = it.finish === 'gold' ? 'Gold foil' : 'Blind deboss';
      const desc = [it.color && 'Colour: ' + String(it.color).slice(0, 40), it.size && 'Size: ' + String(it.size).slice(0, 10),
        stamp && `Stamp: ${stamp} (${finish})`].filter(Boolean).join(' · ');
      add(`line_items[${i}][price_data][currency]`, 'cad');
      add(`line_items[${i}][price_data][product_data][name]`, p.title);
      if (desc) add(`line_items[${i}][price_data][product_data][description]`, desc);
      add(`line_items[${i}][price_data][unit_amount]`, Math.round(p.price * 100));
      add(`line_items[${i}][quantity]`, qty);
      summary.push(`${qty}x ${p.title} ${desc}`);
    }

    const s = shipping(subtotal, String(b.country || 'SK').toUpperCase());
    const r = 'shipping_options[0][shipping_rate_data]';
    add(`${r}[type]`, 'fixed_amount');
    add(`${r}[fixed_amount][amount]`, Math.round(s.cost * 100));
    add(`${r}[fixed_amount][currency]`, 'cad');
    add(`${r}[display_name]`, `${s.cost ? 'Standard' : 'Free'} Shipping: ${s.label}`);
    for (const [edge, v] of [['minimum', s.min], ['maximum', s.max]]) {
      add(`${r}[delivery_estimate][${edge}][unit]`, 'business_day');
      add(`${r}[delivery_estimate][${edge}][value]`, v);
    }
    const email = String(b.email || '').trim();
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) add('customer_email', email);
    add('metadata[source]', 'pado_website');
    add('metadata[customer_name]', `${b.firstName || ''} ${b.lastName || ''}`.trim().slice(0, 200));
    add('metadata[items_summary]', summary.join('; ').slice(0, 490));

    const out = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString()
    });
    const data = await out.json().catch(() => ({}));
    if (!out.ok || !data.url) {
      console.error('Stripe error', out.status, data);
      return res.status(502).json({ error: data.error?.message || 'Stripe error' });
    }
    return res.status(200).json({ url: data.url, id: data.id });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error: ' + err.message });
  }
}
