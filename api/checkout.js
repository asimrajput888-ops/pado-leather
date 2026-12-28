export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const items = Array.isArray(body.items) ? body.items : [];
    const customer = body.customer || {
      email: body.email || '',
      name: [body.firstName, body.lastName].filter(Boolean).join(' ').trim(),
      phone: body.phone || ''
    };

    if (!items.length) {
      return res.status(400).json({ error: 'Cart empty' });
    }

    const secretKey = (process.env.STRIPE_SECRET_KEY || '').trim();
    if (!secretKey) {
      return res.status(500).json({
        error: 'Config issue: STRIPE_SECRET_KEY Vercel mein missing hai'
      });
    }

    const subtotal = Number(body.subtotal) || items.reduce(
      (s, it) => s + Number(it.price || 0) * Number(it.qty || 1),
      0
    );

    const shipping = body.shipping != null
      ? Number(body.shipping)
      : (subtotal >= 99 ? 0 : 12);

    // Stripe Checkout Session ke liye form data tayyar karein
    const params = new URLSearchParams();
    params.append('mode', 'payment');
    params.append('success_url', 'https://www.padoshop.com/#/order-success?session_id={CHECKOUT_SESSION_ID}');
    params.append('cancel_url', 'https://www.padoshop.com/#/checkout');

    if (customer.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email)) {
      params.append('customer_email', customer.email);
    }

    // Cart items
    items.forEach((it, idx) => {
      const note = [
        it.color || '',
        it.size ? 'Size ' + it.size : '',
        it.stamp ? 'Stamped: ' + it.stamp : ''
      ].filter(Boolean).join(' · ');

      params.append(`line_items[${idx}][price_data][currency]`, 'cad');
      params.append(`line_items[${idx}][price_data][product_data][name]`, String(it.title || 'PADO Item').slice(0, 200));
      if (note) {
        params.append(`line_items[${idx}][price_data][product_data][description]`, note);
      }
      params.append(`line_items[${idx}][price_data][unit_amount]`, String(Math.round(Number(it.price || 0) * 100)));
      params.append(`line_items[${idx}][quantity]`, String(Number(it.qty) || 1));
    });

    // Shipping charge (agar CA$99 se kam hai)
    if (shipping > 0) {
      const idx = items.length;
      params.append(`line_items[${idx}][price_data][currency]`, 'cad');
      params.append(`line_items[${idx}][price_data][product_data][name]`, 'Shipping (Saskatoon, SK)');
      params.append(`line_items[${idx}][price_data][unit_amount]`, String(Math.round(shipping * 100)));
      params.append(`line_items[${idx}][quantity]`, '1');
    }

    // Stripe API call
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
      const detail =
        stripeData?.error?.message ||
        'Stripe checkout session failed';
      return res.status(stripeRes.status || 500).json({ error: detail });
    }

    return res.status(200).json({ url: stripeData.url });
  } catch (err) {
    return res.status(500).json({
      error: 'Server error: ' + (err.message || 'Unknown error')
    });
  }
}
