function buildMega() {
    const left = document.getElementById('mega-left');
    const right = document.getElementById('mega-right');

    if (!left || !right) return;

    left.replaceChildren();

    CATS.forEach((cat, index) => {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'mc' + (index === 0 ? ' hov' : '');
        item.dataset.cat = cat.id;

        item.append(document.createTextNode(cat.name));

        const svg = document.createElementNS(
            'http://www.w3.org/2000/svg',
            'svg'
        );
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('stroke-width', '2');

        const poly = document.createElementNS(
            'http://www.w3.org/2000/svg',
            'polyline'
        );
        poly.setAttribute('points', '9 18 15 12 9 6');

        svg.appendChild(poly);
        item.appendChild(svg);

        item.addEventListener('mouseenter', () =>
            hoverMegaCat(cat.id, item)
        );

        item.addEventListener('click', () =>
            goCategory(cat.id)
        );

        left.appendChild(item);
    });

    if (CATS[0]) {
        hoverMegaCat(CATS[0].id, left.firstElementChild);
    }
}

function hoverMegaCat(catId, el) {
    document.querySelectorAll('.mc')
        .forEach(x => x.classList.remove('hov'));

    if (el) el.classList.add('hov');

    const cat = CATS.find(x => x.id === catId);
    const right = document.getElementById('mega-right');

    if (!right || !cat) return;

    right.replaceChildren();

    // Section 1: Brand
    const sec1 = document.createElement('div');
    sec1.className = 'mr-sec';

    const h1 = document.createElement('h5');
    h1.textContent = 'Thương hiệu';

    sec1.appendChild(h1);

    const brandWrap = document.createElement('div');
    brandWrap.className = 'brand-logos';

    cat.brands.forEach(brand => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'bl-item';
        b.textContent = brand;

        b.addEventListener('click', () =>
            goCategoryBrand(cat.id, brand)
        );

        brandWrap.appendChild(b);
    });

    sec1.appendChild(brandWrap);

    // Section 2: View all
    const sec2 = document.createElement('div');
    sec2.className = 'mr-sec';

    const h2 = document.createElement('h5');
    h2.textContent = 'Xem tất cả';

    sec2.appendChild(h2);

    const sub = document.createElement('div');
    sub.className = 'sub-list';

    const all = document.createElement('button');
    all.type = 'button';
    all.className = 'sub-item';
    all.textContent = `Tất cả ${cat.name}`;

    all.addEventListener('click', () =>
        goCategory(cat.id)
    );

    sub.appendChild(all);
    sec2.appendChild(sub);

    right.append(sec1, sec2);
}

function bindMega() {
    const wrap = document.getElementById('mega-wrap');
    const mega = document.getElementById('mega');
    const dmBtn = document.getElementById('dm-btn');

    if (!wrap || !mega) return;

    wrap.addEventListener('mouseenter', () => {
        clearTimeout(megaTimer);
        mega.classList.add('open');
    });

    wrap.addEventListener('mouseleave', () => {
        megaTimer = setTimeout(
            () => mega.classList.remove('open'),
            180
        );
    });
}

function goCategory(catId) {
    location.href =
        `/index.html?cat=${encodeURIComponent(catId)}`;
}

function goCategoryBrand(catId, brand) {
    location.href =
        `/index.html?cat=${encodeURIComponent(catId)}&brand=${encodeURIComponent(brand)}`;
}

function toggleUserMenu(event) {
    event?.stopPropagation();

    document.getElementById('user-dropdown')
        ?.classList.toggle('show');
}

function logoutUser() {
    setLoggedIn(false);
    setCurrentPhone('');
    setUserProfile({});
    renderHeaderState();
    updateCartBadge();
    ensureContactWidget();
    showToast('Đã đăng xuất', '#2E7D4F');
}

function renderHeaderState() {
    const guest = document.querySelectorAll('.guest-only');
    const user = document.querySelectorAll('.user-only');
    const userText = document.querySelectorAll('.user-menu-text');

    guest.forEach(el =>
        el.classList.toggle('hidden', isLoggedIn())
    );

    user.forEach(el =>
        el.classList.toggle('hidden', !isLoggedIn())
    );

    userText.forEach(el => {
        el.textContent = `Xin chào, ${getDisplayName()}`;
        el.title = `Xin chào, ${getDisplayName()}`;
    });

    document.querySelectorAll('.active-auth')
        .forEach(el => el.classList.remove('active-auth'));

    if (page === 'login') {
        document.querySelectorAll('.link-login')
            .forEach(el => el.classList.add('active-auth'));
    }

    if (page === 'register') {
        document.querySelectorAll('.link-register')
            .forEach(el => el.classList.add('active-auth'));
    }

    if (page === 'cart') {
        document.querySelectorAll('.cart-link')
            .forEach(el => el.classList.add('active-cart'));
    }
}

function ensureMapLink() {
    const nav = document.querySelector('.nb-inner');
    if (nav && !nav.querySelector('.store-map-link')) {
        const link = document.createElement('a');
        link.className = 'nb-link store-map-link';
        link.href = '/store-map.html';
        link.textContent = 'Chỉ đường siêu thị';
        if (page === 'store-map') link.classList.add('active');
        nav.appendChild(link);
    }

    const menu = document.getElementById('user-dropdown');
    if (menu && !menu.querySelector('.user-map-link')) {
        const link = document.createElement('a');
        link.className = 'user-map-link';
        link.href = '/store-map.html';
        link.textContent = 'Bản đồ / Chỉ đường';

        const logoutBtn = menu.querySelector('.logout-trigger');
        if (logoutBtn) menu.insertBefore(link, logoutBtn);
        else menu.appendChild(link);
    }
}

function bindHeader() {
    buildMega();
    bindMega();
    ensureMapLink();
    renderHeaderState();
    updateCartBadge();
    ensureContactWidget();

    document.querySelectorAll('.user-menu-btn')
        .forEach(btn =>
            btn.addEventListener('click', toggleUserMenu)
        );

    document.querySelectorAll('.logout-trigger')
        .forEach(btn =>
            btn.addEventListener('click', logoutUser)
        );

    document.addEventListener('click', e => {
        const menu = document.getElementById('user-dropdown');
        const btn = document.querySelector('.user-menu-btn');

        if (!menu) return;

        if (menu.contains(e.target) || btn?.contains(e.target)) return;

        menu.classList.remove('show');
    });
}

document.addEventListener('DOMContentLoaded', () => {
    ensureContactWidget();
    if (catalogLoaded) bindHeader();
    else document.addEventListener('catalog:loaded', bindHeader, { once: true });
});
function shouldShowContactWidget() {
  return !['login', 'register', 'forgot'].includes(page);
}

function ensureContactWidget() {
  const existing = document.getElementById('contact-widget');
  if (!shouldShowContactWidget()) {
    existing?.remove();
    return;
  }
  if (existing) return;
  const wrap = document.createElement('div');
  wrap.id = 'contact-widget';
  wrap.innerHTML = `
    <button type="button" class="contact-toggle" aria-label="Liên hệ chúng tôi" title="Liên hệ chúng tôi">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v7A2.5 2.5 0 0 1 17.5 15H9l-4.5 4v-4.5A2.5 2.5 0 0 1 4 12.5v-7Z" fill="currentColor"/><circle cx="9" cy="9" r="1.1" fill="#fff"/><circle cx="12" cy="9" r="1.1" fill="#fff"/><circle cx="15" cy="9" r="1.1" fill="#fff"/></svg>
    </button>
    <div class="contact-panel hidden">
      <a target="_blank" rel="noopener" class="contact-icon zalo" href="https://zalo.me/0337893954" title="Zalo" aria-label="Zalo"><img src="/images/zalo-icon.png" alt="Zalo" class="zalo-logo"></a>
      <a target="_blank" rel="noopener" class="contact-icon messenger" href="https://m.me/nawertyz1405" title="Messenger" aria-label="Messenger"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2C6.48 2 2 6.15 2 11.27c0 2.92 1.46 5.52 3.75 7.22V22l3.19-1.75c.97.27 2 .42 3.06.42 5.52 0 10-4.15 10-9.27S17.52 2 12 2Zm1.05 12.46-2.54-2.7-4.93 2.7 5.42-5.76 2.6 2.7 4.86-2.7-5.41 5.76Z" fill="currentColor"/></svg></a>
      <a target="_blank" rel="noopener" class="contact-icon whatsapp" href="https://wa.me/84337893954" title="WhatsApp" aria-label="WhatsApp"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.52 3.48A11.86 11.86 0 0 0 12.07 0C5.51 0 .17 5.34.17 11.9c0 2.1.55 4.15 1.6 5.95L0 24l6.34-1.67a11.82 11.82 0 0 0 5.73 1.46h.01c6.56 0 11.9-5.34 11.9-11.9 0-3.18-1.24-6.17-3.46-8.41ZM12.08 21.77h-.01a9.8 9.8 0 0 1-4.99-1.36l-.36-.22-3.76.99 1-3.66-.24-.38a9.78 9.78 0 0 1-1.5-5.23c0-5.42 4.41-9.83 9.84-9.83 2.63 0 5.1 1.02 6.96 2.88a9.8 9.8 0 0 1 2.88 6.96c0 5.43-4.41 9.84-9.82 9.84Zm5.39-7.33c-.29-.15-1.72-.85-1.99-.95-.27-.1-.46-.15-.65.15-.19.29-.75.95-.92 1.15-.17.19-.34.22-.63.07-.29-.15-1.22-.45-2.33-1.44-.86-.77-1.44-1.72-1.61-2.01-.17-.29-.02-.45.13-.6.13-.13.29-.34.44-.51.15-.17.19-.29.29-.48.1-.19.05-.36-.02-.51-.07-.15-.65-1.57-.89-2.15-.23-.56-.47-.48-.65-.49l-.55-.01c-.19 0-.51.07-.77.36-.27.29-1.03 1.01-1.03 2.46s1.05 2.85 1.2 3.05c.15.19 2.07 3.16 5.01 4.43.7.3 1.24.48 1.67.61.7.22 1.33.19 1.83.12.56-.08 1.72-.7 1.96-1.37.24-.67.24-1.24.17-1.37-.07-.12-.27-.19-.56-.34Z" fill="currentColor"/></svg></a>
    </div>`;
  document.body.appendChild(wrap);
  wrap.querySelector('.contact-toggle').addEventListener('click', () => wrap.querySelector('.contact-panel').classList.toggle('hidden'));
}
