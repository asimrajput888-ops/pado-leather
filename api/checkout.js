export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const body = req.body || {};
    const items = Array.isArray(body.items) ? body.items : [];
    const customer = body.customer || {
      email: body.email || '',
      name: [body.firstName, body.lastName].filter(Boolean).join(' ').trim(),
      phone: body.phone || ''
    };

    if (!items.length) {
      return res.status(400).json({ error: 'Cart empty' });
    }

    const token = (process.env.SQUARE_ACCESS_TOKEN || '').trim();
    const locationId = (
      process.env.SQUARE_LOCATION_ID ||
      process.env.NEXT_PUBLIC_SQUARE_LOCATION_ID ||
      ''
    ).trim();

    if (!token || !locationId) {
      return res.status(500).json({
        error: 'Config issue: SQUARE_ACCESS_TOKEN ya SQUARE_LOCATION_ID Vercel mein missing hai'
      });
    }

    if (token.startsWith('sandbox-')) {
      return res.status(500).json({
        error: 'Config issue: Sandbox token use ho raha hai. Production Access Token lagayein.'
      });
    }

    const SQUARE_BASE = 'https://connect.squareup.com';

    const subtotal = Number(body.subtotal) || items.reduce(
      (s, it) => s + Number(it.price || 0) * Number(it.qty || 1),
      0
    );

    const shipping = body.shipping != null
      ? Number(body.shipping)
      : (subtotal >= 99 ? 0 : 12);

    const lineItems = items.map((it) => ({
      name: String(it.title || 'PADO Item').slice(0, 500),
      quantity: String(Number(it.qty) || 1),
      base_price_money: {
        amount: Math.round(Number(it.price || 0) * 100),
        currency: 'CAD'
      },
      note: [
        it.color || '',
        it.size ? 'Size ' + it.size : '',
        it.stamp ? 'Stamped: ' + it.stamp : ''
      ].filter(Boolean).join(' · ') || undefined
    }));

    if (shipping > 0) {
      lineItems.push({
        name: 'Shipping (Saskatoon, SK)',
        quantity: '1',
        base_price_money: {
          amount: Math.round(shipping * 100),
          currency: 'CAD'
        }
      });
    }

    const makeIdem = (prefix) =>
      (globalThis.crypto && globalThis.crypto.randomUUID)
        ? globalThis.crypto.randomUUID()
        : `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

    // 1. Square Order create karein
    const orderRes = await fetch(`${SQUARE_BASE}/v2/orders`, {
      method: 'POST',
      headers: {
        'Square-Version': '2024-01-18',
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        idempotency_key: makeIdem('order'),
        order: {
          location_id: locationId,
          line_items: lineItems
        }
      })
    });

    const orderData = await orderRes.json().catch(() => ({}));
    if (!orderRes.ok || !orderData.order) {
      const detail =
        orderData?.errors?.[0]?.detail ||
        orderData?.message ||
        'Square order creation failed';
      return res.status(orderRes.status || 500).json({ error: detail });
    }

    // 2. Payment Link create karein
    const prePopulated = {};
    if (customer.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email)) {
      prePopulated.buyer_email = customer.email;
    }
    if (customer.phone) {
      prePopulated.buyer_phone_number = customer.phone;
    }

    const linkPayload = {
      idempotency_key: makeIdem('link'),
      order_id: orderData.order.id,
      checkout_options: {
        redirect_url: 'https://www.padoshop.com/#/order-success',
        ask_for_shipping_address: true
      }
    };

    if (Object.keys(prePopulated).length > 0) {
      linkPayload.pre_populated_data = prePopulated;
    }

    const checkoutRes = await fetch(`${SQUARE_BASE}/v2/online-checkout/payment-links`, {
      method: 'POST',
      headers: {
        'Square-Version': '2024-01-18',
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(linkPayload)
    });

    const checkoutData = await checkoutRes.json().catch(() => ({}));
    if (!checkoutRes.ok || !checkoutData.payment_link) {
      const detail =
        checkoutData?.errors?.[0]?.detail ||
        checkoutData?.message ||
        'Square payment link failed';
      return res.status(checkoutRes.status || 500).json({ error: detail });
    }

    const url = checkoutData.payment_link.long_url || checkoutData.payment_link.url;
    return res.status(200).json({ url });
  } catch (err) {
    return res.status(500).json({
      error: 'Server error: ' + (err.message || 'Unknown error')
    });
  }
}
