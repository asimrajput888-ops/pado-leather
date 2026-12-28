// api/checkout.js - PADO Stripe Checkout (Country-based Shipping + New Stripe API)

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const items = Array.isArray(body.items) ? body.items : [];

    if (!items.length) {
      return res.status(400).json({ error: 'Cart empty' });
    }

    const secretKey = (process.env.STRIPE_SECRET_KEY || '').trim();
    if (!secretKey) {
      return res.status(500).json({
        error: 'Config issue: STRIPE_SECRET_KEY missing in Vercel Environment Variables'
      });
    }

    // Server-side subtotal recalculation
    let subtotal = 0;
    const cleanItems = [];

    for (const it of items) {
      const price = Number(it.price) || 0;
      const qty = Math.max(1, Math.floor(Number(it.qty) || 1));
      if (price < 0) continue;

      const title = String(it.title || 'PADO Leather Item').trim();
      const color = String(it.color || '').trim();
      const size = it.size != null ? String(it.size).trim() : '';
      const stamp = String(it.stamp || '').trim().toUpperCase();

      subtotal += price * qty;
      cleanItems.push({ title, price, qty, color, size, stamp });
    }

    if (!cleanItems.length) {
      return res.status(400).json({ error: 'No valid items in cart' });
    }

    // Country & shipping calculation (matches storefront CAD logic)
    const rawCountry = (
      body.country ||
      (body.address && body.address.country) ||
      (body.customer && body.customer.country) ||
      'SK'
    ).toString().toUpperCase();

    let flat = 30;
    let freeAt = 179;
    let label = 'International';

    if (rawCountry === 'SK') {
      flat = 10; freeAt = 99; label = 'Saskatchewan';
    } else if (['YT', 'NT', 'NU'].includes(rawCountry)) {
      flat = 20; freeAt = 129; label = 'Canadian Territories';
    } else if (['AB', 'MB', 'BC', 'ON', 'QC', 'NB', 'NS', 'PE', 'NL', 'CA'].includes(rawCountry)) {
      flat = 13; freeAt = 99; label = 'Canada';
    } else if (rawCountry === 'US') {
      flat = 17; freeAt = 129; label = 'United States';
    }

    const shipping = subtotal >= freeAt ? 0 : flat;

    // Base URL for Stripe redirects (supports hash routing #/ )
    const origin =
      (req.headers.origin && String(req.headers.origin)) ||
      (req.headers.host ? `https://${req.headers.host}` : '') ||
      process.env.SITE_URL ||
      'https://pado-leather.vercel.app';

    const baseUrl = origin.replace(/\/+$/, '');
    const successUrl = `${baseUrl}/?paid=1&session_id={CHECKOUT_SESSION_ID}#/`;
    const cancelUrl = `${baseUrl}/#/checkout`;

    // Build Stripe Checkout Session params
    const params = new URLSearchParams();
    params.append('mode', 'payment');
    params.append('success_url', successUrl);
    params.append('cancel_url', cancelUrl);

    // ✅ FIX: New Stripe API (2026+) no longer accepts payment_method_types
    // Use allowed_payment_method_types or omit to use Dashboard defaults
    params.append('allowed_payment_method_types[0]', 'card');

    // Collect phone & shipping details
    params.append('phone_number_collection[enabled]', 'true');
    const allowedCountries = ['CA', 'US', 'GB', 'AU', 'NZ', 'IN', 'AE', 'DE', 'FR', 'IT', 'ES', 'NL', 'CH', 'SG', 'JP'];
    allowedCountries.forEach((c, idx) => {
      params.append(`shipping_address_collection[allowed_countries][${idx}]`, c);
    });

    // Customer email prefill
    const email =
      (body.customer && body.customer.email) ||
      body.email ||
      '';
    if (email) params.append('customer_email', String(email).trim());

    // Line items
    cleanItems.forEach((it, idx) => {
      const metaParts = [];
      if (it.color) metaParts.push(`Colour: ${it.color}`);
      if (it.size) metaParts.push(`Size: ${it.size}`);
      if (it.stamp) metaParts.push(`Monogram: ${it.stamp}`);

      params.append(`line_items[${idx}][price_data][currency]`, 'cad');
      params.append(`line_items[${idx}][price_data][product_data][name]`, it.title);
      if (metaParts.length) {
        params.append(
          `line_items[${idx}][price_data][product_data][description]`,
          metaParts.join(' · ')
        );
      }
      params.append(
        `line_items[${idx}][price_data][unit_amount]`,
        String(Math.round(it.price * 100))
      );
      params.append(`line_items[${idx}][quantity]`, String(it.qty));
    });

    // Shipping option
    params.append('shipping_options[0][shipping_rate_data][type]', 'fixed_amount');
    params.append(
      'shipping_options[0][shipping_rate_data][display_name]',
      shipping === 0 ? `Free Shipping (${label})` : `Standard Shipping (${label})`
    );
    params.append(
      'shipping_options[0][shipping_rate_data][fixed_amount][amount]',
      String(Math.round(shipping * 100))
    );
    params.append(
      'shipping_options[0][shipping_rate_data][fixed_amount][currency]',
      'cad'
    );

    // Metadata
    params.append('metadata[subtotal_cad]', subtotal.toFixed(2));
    params.append('metadata[shipping_cad]', shipping.toFixed(2));
    params.append('metadata[country]', rawCountry);
    params.append('metadata[shipping_label]', label);

    // Call Stripe API
    const stripeRes = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${secretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: params.toString()
    });

    const session = await stripeRes.json();

    if (!stripeRes.ok) {
      return res.status(stripeRes.status).json({
        error: session.error?.message || 'Stripe checkout session failed',
        stripe_error: session.error || null
      });
    }

    return res.status(200).json({
      id: session.id,
      url: session.url
    });
  } catch (err) {
    return res.status(500).json({
      error: err.message || 'Internal server error'
    });
  }
}
