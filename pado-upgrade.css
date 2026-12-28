/* PADO upgrade layer. index.html ke main script ke BAAD load hota hai. */
(() => {
const EMAIL = 'padoleather@gmail.com';
const MAX = 10;
/* Sirf sachi values bharein; khali row site par nahi dikhti. */
const SPECS = {
  Wallet: { 'Leather thickness':'', 'Card capacity':'', 'RFID protection':'' },
  Belt:   { 'Leather thickness':'', 'Width':'', 'Buckle':'Solid brass' }
};
const clean = v => v.toUpperCase().replace(/[^A-Z ]/g,'').slice(0,MAX);
const finishName = f => f === 'gold' ? 'Gold foil' : 'Blind deboss';
const mail = `<a class="mail" href="mailto:${EMAIL}">${EMAIL}</a>`;

lineKey = l => [l.id,l.size||'-',l.color||'-',l.stamp||'-',l.finish||'-'].join('|');

addToCart = (id, o = {}) => {
  const p = products.find(x => x.id === id);
  if (!p || p.stock <= 0) return toast('Sold out');
  const stamp = clean(o.stamp || '').trim();
  const line = { id, size: o.size ?? p.sizes?.[0] ?? '', color: o.color || p.colors?.[0] || '',
    stamp, finish: stamp ? (pdp.finish || 'blind') : '', qty: o.qty || 1 };
  const ex = cart.find(c => lineKey(c) === lineKey(line));
  ex ? ex.qty += line.qty : cart.push(line);
  store.set('cart', cart); renderCart(); openCart(); toast('Added to bag');
};

const baseCart = renderCart;
renderCart = () => {
  baseCart();
  document.querySelectorAll('#cbody .citem').forEach((row,i) => {
    const s = row.querySelector('.cistamp');
    if (s && cart[i]?.finish) s.textContent += ' · ' + finishName(cart[i].finish);
  });
  const have = cart.map(c => products.find(p => p.id === c.id)?.category);
  const want = have.includes('Belt') ? 'Wallet' : 'Belt';
  if (!cart.length || have.includes(want)) return;
  const u = products.find(p => p.category === want && !p.hidden && p.stock > 0);
  if (u) $('#cbody').insertAdjacentHTML('beforeend',
    `<div class="upsell"><span>Pair with a matching ${want.toLowerCase()}<br><b>${esc(u.title)}</b> ${money(u.price)}</span><a class="btn b-out b-sm" href="#/product/${u.id}" data-act="close-cart">View</a></div>`);
};

function preview() {
  const el = $('#mprev'); if (!el) return;
  const p = products.find(x => x.id === pdp.id);
  const c = p?.colors?.indexOf(pdp.color) ?? 0;
  const t = toneOf(p, Math.max(0,c));
  el.style.background = `linear-gradient(135deg,${t.hi},${t.mid} 55%,${t.dark})`;
  el.firstElementChild.textContent = pdp.stamp || 'YOUR NAME';
  el.firstElementChild.className = pdp.finish === 'gold' ? 'gold' : 'blind';
}

function builder() {
  const opt = $('#stampin')?.closest('.opt'); if (!opt) return;
  const on = pdp.mono || !!pdp.stamp, f = pdp.finish || 'blind';
  opt.outerHTML = `<div class="mono"><label><input type="checkbox" id="mon" ${on?'checked':''}>Add custom name stamping (free)</label>
  <div class="mono-body" ${on?'':'hidden'}>
    <input id="pname" class="stamp" maxlength="${MAX}" placeholder="Name or initials" aria-label="Name or initials" value="${esc(pdp.stamp)}">
    <div class="swrow">${['blind','gold'].map(k=>`<button type="button" class="swbtn ${k===f?'on':''}" data-finish="${k}" aria-pressed="${k===f}">${finishName(k)}</button>`).join('')}</div>
    <div class="mono-prev" id="mprev"><span></span></div>
    <p class="hint">Up to ${MAX} letters. Preview is an illustration; final placement and tone vary with the leather.</p>
  </div></div>`;
  preview();
}

function enhance() {
  const path = (location.hash.slice(1) || '/').split('?')[0];
  if (path === '/') {
    document.querySelectorAll('#app .press, #reviews').forEach(e => e.remove());
    document.querySelectorAll('.hero-glass')[1]?.remove();
    $('.tstrip')?.insertAdjacentHTML('afterend', `<section class="sec"><div class="wrap gift"><div class="gbox" role="img" aria-label="Matte black PADO gift box on kraft paper"><div>PADO</div></div>
      <div><h2 class="h2">Ready to give</h2><p class="sub">PADO's matte black and kraft gift box, with the recipient's name stamped on the leather.</p><p style="margin-top:20px"><a class="btn b-dark" href="#/collection">Shop gifts</a></p></div></div></section>`);
  }
  if (path.startsWith('/product/')) {
    builder();
    const p = products.find(x => x.id === pdp.id); if (!p) return;
    const rows = [['Leather',p.leather], ...Object.entries(SPECS[p.category]||{}).filter(r=>r[1]),
      ['Ships to','Canada and USA'], ['Packaging','PADO gift box']];
    $('.buyrow')?.insertAdjacentHTML('beforebegin', '<dl class="specs">'+rows.map(([k,v])=>`<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')+'</dl>');
    document.querySelector('.ppanel .pstars')?.remove();
  }
  if (path === '/checkout') $('.chead p')?.insertAdjacentHTML('beforeend', ' or email '+mail);
}

const baseRender = render;
render = s => { baseRender(s); enhance(); };

document.addEventListener('input', e => {
  if (e.target.id !== 'pname') return;
  pdp.stamp = e.target.value = clean(e.target.value); preview();
});
document.addEventListener('change', e => {
  if (e.target.id !== 'mon') return;
  pdp.mono = e.target.checked;
  if (!pdp.mono) { pdp.stamp = ''; $('#pname').value = ''; }
  $('.mono-body').hidden = !pdp.mono; preview();
});
document.addEventListener('click', e => {
  const b = e.target.closest('[data-finish]'); if (!b) return;
  pdp.finish = b.dataset.finish;
  document.querySelectorAll('[data-finish]').forEach(x => { x.classList.toggle('on', x===b); x.setAttribute('aria-pressed', x===b); });
  preview();
});

/* Finish ko checkout request mein shamil karta hai */
const baseFetch = window.fetch.bind(window);
window.fetch = (url, o) => {
  if (url === '/api/checkout') {
    const body = JSON.parse(o.body);
    body.items.forEach((it,i) => it.finish = cart[i]?.finish || '');
    o = { ...o, body: JSON.stringify(body) };
  }
  return baseFetch(url, o);
};

$('.topbar')?.insertAdjacentHTML('beforeend', mail);
$('.footer .nform')?.insertAdjacentHTML('beforebegin', `<p style="margin:8px 0">✉️ <a href="mailto:${EMAIL}" style="text-decoration:underline">${EMAIL}</a></p>`);
render(false);
})();
