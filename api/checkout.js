// api/checkout.js — PADO Stripe Checkout (Country-based shipping + Address Collection)
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const body = req.body || {};
    const items = Array.isArray(body.items) ? body.items : [];
    if (!items.length) {
      return res.status(400).json({ error: 'Cart empty' });
    }

    const secretKey = (process.env.STRIPE_SECRET_KEY || '').trim();
    if (!secretKey) {
      return res.status(500).json({
        error: 'Config issue: STRIPE_SECRET_KEY Vercel Environment Variables mein missing hai.'
      });
    }

    // Server-side subtotal recalculation
    let subtotal = 0;
    const cleanItems = [];
    for (const it of items) {
      const price = Number(it.price) || 0;
      const qty = Math.max(1, Math.floor(Number(it.qty) || 1));
      if (price < 0) continue;
      subtotal += price * qty;
      cleanItems.push({
        title: String(it.title || 'PADO Item').slice(0, 250),
        price,
        qty,
        color: String(it.color || '').slice(0, 100),
        size: it.size != null ? String(it.size).slice(0, 50) : '',
        stamp: String(it.stamp || '').slice(0, 10)
      });
    }
    if (!cleanItems.length) {
      return res.status(400).json({ error: 'No valid items in cart' });
    }

    const customer = body.customer || {};
    const email = String(customer.email || body.email || '').trim();
    const firstName = String(customer.firstName || body.firstName || '').trim();
    const lastName = String(customer.lastName || body.lastName || '').trim();
    const phone = String(customer.phone || body.phone || '').trim();
    const country = String(body.country || (body.address && body.address.country) || 'SK').toUpperCase();
    const addressLine = String((body.address && body.address.line) || body.address || '').trim();
    const city = String((body.address && body.address.city) || body.city || '').trim();
    const postal = String((body.address && body.address.postal) || body.postal || '').trim();

    // Country-based shipping tiers (CAD)
    function getShipping(sub, c) {
      let flat = 30, freeAt = 179, label = 'International', minD = 7, maxD = 15;
      if (c === 'SK') {
        flat = 10; freeAt = 99; label = 'Saskatchewan'; minD = 1; maxD = 3;
      } else if (['YT', 'NT', 'NU'].includes(c)) {
        flat = 20; freeAt = 129; label = 'Canadian Territories'; minD = 5; maxD = 10;
      } else if (['AB', 'MB', 'BC', 'ON', 'QC', 'NB', 'NS', 'PE', 'NL', 'CA'].includes(c)) {
        flat = 13; freeAt = 99; label = 'Canada'; minD = 2; maxD = 7;
      } else if (c === 'US') {
        flat = 17; freeAt = 129; label = 'United States'; minD = 5; maxD = 8;
      }
      const isFree = sub >= freeAt;
      return {
        cost: isFree ? 0 : flat,
        flat,
        freeAt,
        label,
        isFree,
        minD,
        maxD
      };
    }

    const shipInfo = getShipping(subtotal, country);
    const shippingCost = shipInfo.cost;

    // Redirect URLs (works on padoshop.com and vercel preview)
    const host = req.headers['x-forwarded-host'] || req.headers.host || 'www.padoshop.com';
    const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
    const origin = `${proto}://${host}`;
    const successUrl = `${origin}/#/order-success?session_id={CHECKOUT_SESSION_ID}`;
    const cancelUrl = `${origin}/#/checkout`;

    // Build Stripe Checkout Session params
    const params = new URLSearchParams();
    params.append('mode', 'payment');
    params.append('success_url', successUrl);
    params.append('cancel_url', cancelUrl);
    params.append('locale', 'auto');
    params.append('payment_method_types[0]', 'card');
    params.append('phone_number_collection[enabled]', 'true');
    params.append('billing_address_collection', 'auto');

    // Collect shipping address on Stripe
    const allowedCountries = [
      'CA', 'US', 'GB', 'AU', 'NZ', 'IN', 'AE', 'SA', 'QA', 'KW', 'BH', 'OM',
      'DE', 'FR', 'IE', 'IT', 'ES', 'NL', 'AT', 'BE', 'PT', 'FI', 'CH', 'SG', 'JP'
    ];
    allowedCountries.forEach((cc, i) => {
      params.append(`shipping_address_collection[allowed_countries][${i}]`, cc);
    });

    if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      params.append('customer_email', email);
    }

    // Line items
    cleanItems.forEach((it, i) => {
      params.append(`line_items[${i}][price_data][currency]`, 'cad');
      params.append(`line_items[${i}][price_data][product_data][name]`, it.title);

      const descParts = [];
      if (it.color) descParts.push('Colour: ' + it.color);
      if (it.size) descParts.push('Size: ' + it.size);
      if (it.stamp) descParts.push('Monogram: ' + it.stamp);

      if (descParts.length) {
        params.append(`line_items[${i}][price_data][product_data][description]`, descParts.join(' · '));
      }

      params.append(`line_items[${i}][price_data][unit_amount]`, String(Math.round(it.price * 100)));
      params.append(`line_items[${i}][quantity]`, String(it.qty));
    });

    // Shipping option (Free or Flat)
    params.append('shipping_options[0][shipping_rate_data][type]', 'fixed_amount');
    params.append('shipping_options[0][shipping_rate_data][fixed_amount][amount]', String(Math.round(shippingCost * 100)));
    params.append('shipping_options[0][shipping_rate_data][fixed_amount][currency]', 'cad');
    params.append(
      'shipping_options[0][shipping_rate_data][display_name]',
      shipInfo.isFree
        ? `Free Shipping — ${shipInfo.label}`
        : `Standard Shipping — ${shipInfo.label}`
    );
    params.append('shipping_options[0][shipping_rate_data][delivery_estimate][minimum][unit]', 'business_day');
    params.append('shipping_options[0][shipping_rate_data][delivery_estimate][minimum][value]', String(shipInfo.minD));
    params.append('shipping_options[0][shipping_rate_data][delivery_estimate][maximum][unit]', 'business_day');
    params.append('shipping_options[0][shipping_rate_data][delivery_estimate][maximum][value]', String(shipInfo.maxD));

    // Metadata for tracking
    params.append('metadata[source]', 'pado_website');
    params.append('metadata[customer_name]', `${firstName} ${lastName}`.trim().slice(0, 200));
    params.append('metadata[phone]', phone.slice(0, 50));
    params.append('metadata[shipping_country]', country);
    params.append('metadata[shipping_city]', city.slice(0, 100));
    params.append('metadata[shipping_postal]', postal.slice(0, 50));
    params.append('metadata[shipping_address]', addressLine.slice(0, 300));
    params.append('metadata[subtotal_cad]', subtotal.toFixed(2));
    params.append('metadata[shipping_cad]', shippingCost.toFixed(2));
    params.append('metadata[total_cad]', (subtotal + shippingCost).toFixed(2));
    params.append(
      'metadata[items_summary]',
      cleanItems
        .map(
          it =>
            `${it.qty}x ${it.title}${it.color ? ' (' + it.color + ')' : ''}${
              it.size ? ' sz ' + it.size : ''
            }${it.stamp ? ' [' + it.stamp + ']' : ''}`
        )
        .join('; ')
        .slice(0, 490)
    );

    const stripeRes = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${secretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: params.toString()
    });

    const stripeData = await stripeRes.json().catch(() => ({}));

    if (!stripeRes.ok || !stripeData.url) {
      const msg =
        (stripeData.error && stripeData.error.message) ||
        stripeData.message ||
        `Stripe error (${stripeRes.status})`;
      console.error('Stripe API Error:', stripeRes.status, JSON.stringify(stripeData));
      return res.status(stripeRes.status || 500).json({ error: msg, details: stripeData });
    }

    return res.status(200).json({
      url: stripeData.url,
      id: stripeData.id
    });
  } catch (err) {
    console.error('Checkout handler error:', err);
    return res.status(500).json({ error: 'Server error: ' + (err.message || 'Unknown') });
  }
}
