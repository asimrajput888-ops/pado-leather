export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { items, customer } = req.body || {};
  if (!items || !items.length) return res.status(400).json({ error: 'Cart empty' });

  const token = process.env.SQUARE_ACCESS_TOKEN;
  const locationId = process.env.SQUARE_LOCATION_ID;

  if (!token || !locationId) {
    return res.status(500).json({ error: 'Square keys missing in Vercel' });
  }

  const SQUARE_BASE = 'https://connect.squareup.com';
  const subtotal = items.reduce((s, it) => s + Number(it.price) * Number(it.qty || 1), 0);
  const shipping = subtotal >= 99 ? 0 : 12; // CA$99+ free, warna CA$12

  const lineItems = items.map(it => ({
    name: it.title,
    quantity: String(it.qty || 1),
    base_price_money: {
      amount: Math.round(Number(it.price) * 100), // CAD cents
      currency: 'CAD'
    },
    note: [it.color, it.size ? 'Size ' + it.size : '', it.stamp ? 'Stamped: ' + it.stamp : '']
      .filter(Boolean).join(' · ')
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

  // 1. Square Order create karo
  const orderRes = await fetch(SQUARE_BASE + '/v2/orders', {
    method: 'POST',
    headers: {
      'Square-Version': '2024-01-18',
      'Authorization': 'Bearer ' + token,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      idempotency_key: crypto.randomUUID(),
      order: {
        location_id: locationId,
        line_items: lineItems
      }
    })
  });

  const orderData = await orderRes.json();
  if (!orderRes.ok) return res.status(500).json(orderData);

  // 2. Square hosted checkout link banao
  const checkoutRes = await fetch(SQUARE_BASE + '/v2/online-checkout/payment-links', {
    method: 'POST',
    headers: {
      'Square-Version': '2024-01-18',
      'Authorization': 'Bearer ' + token,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      idempotency_key: crypto.randomUUID(),
      order_id: orderData.order.id,
      checkout_options: {
        redirect_url: 'https://www.padoshop.com/#/order-success',
        ask_for_shipping_address: true
      },
      pre_populated_data: {
        buyer_email: customer?.email || ''
      }
    })
  });

  const checkoutData = await checkoutRes.json();
  if (!checkoutRes.ok) return res.status(500).json(checkoutData);

  return res.status(200).json({ url: checkoutData.payment_link.long_url });
}
