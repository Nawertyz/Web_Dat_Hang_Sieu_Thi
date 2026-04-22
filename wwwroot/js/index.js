function createProductCard(product) {
    const template = document.getElementById('product-card-template');
    const node = template.content.firstElementChild.cloneNode(true);
    node.dataset.id = product.id;
    node.querySelector('.pc-link').href = `/detail.html?id=${product.id}`;
    node.querySelector('.pc-image').src = product.img;
    node.querySelector('.pc-image').alt = product.name;
    node.querySelector('.pc-name').textContent = product.name;
    node.querySelector('.pc-unit').textContent = product.unit || 'Sản phẩm';
    node.querySelector('.pc-now').textContent = money(product.price);
    node.querySelector('.pc-old').textContent = money(product.oldPrice || getOldPrice(product.price));

    const badge = document.createElement('div');
    badge.className = 'pc-out-badge';
    if (product.isOutOfStock || Number(product.stock || 0) <= 0) {
        node.classList.add('out-of-stock');
        badge.textContent = 'Hết hàng';
    } else {
        badge.textContent = 'Còn hàng';
    }
    node.querySelector('.pc-img').appendChild(badge);

    const addBtn = node.querySelector('.pc-btn');
    const qtyBox = node.querySelector('.pc-cart-qty');
    const qtyNum = node.querySelector('.pc-qty-num');
    const qty = getCartQty(product.id);

    if (product.isOutOfStock || Number(product.stock || 0) <= 0) { addBtn.textContent = 'Hết hàng'; addBtn.disabled = true; qtyBox.classList.add('hidden'); }
    else if (qty > 0) { addBtn.classList.add('hidden'); qtyBox.classList.remove('hidden'); qtyNum.textContent = qty; }
    else { addBtn.classList.remove('hidden'); qtyBox.classList.add('hidden'); }

    addBtn.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); if (product.isOutOfStock || Number(product.stock || 0) <= 0) return; addToCart(product.id); renderCurrentHomeView(); });
    qtyBox.querySelector('.pc-qty-btn.minus').addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); decreaseFromCard(product.id); renderCurrentHomeView(); });
    qtyBox.querySelector('.pc-qty-btn.plus').addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); increaseFromCard(product.id); renderCurrentHomeView(); });
    return node;
}

function createSection(title, products, link) {
    const secTemplate = document.getElementById('section-template');
    const section = secTemplate.content.firstElementChild.cloneNode(true);
    section.querySelector('.sec-title').textContent = title;
    section.querySelector('.sec-view-all').href = link;
    const grid = section.querySelector('.pgg');
    products.forEach(p => grid.appendChild(createProductCard(p)));
    return section;
}

function renderHome() {
    const content = document.getElementById('content');
    content.replaceChildren();

    console.log('Render Home - CATS:', CATS);
    console.log('Render Home - PRODUCTS:', PRODUCTS);

    if (!CATS.length) {
        const empty = document.createElement('div');
        empty.className = 'empty-state';
        empty.textContent = 'Không có danh mục để hiển thị';
        content.appendChild(empty);
        return;
    }

    CATS.forEach(s => {
        const items = PRODUCTS[s.id] || [];
        if (items.length > 0) {
            content.appendChild(
                createSection(s.name, items.slice(0, 5), `/index.html?cat=${s.id}`)
            );
        }
    });

    if (!content.children.length) {
        const empty = document.createElement('div');
        empty.className = 'empty-state';
        empty.textContent = 'Có dữ liệu API nhưng không map được để hiển thị';
        content.appendChild(empty);
    }
}

function renderCategoryPage() {
    const content = document.getElementById('content');
    content.replaceChildren();
    const cat = CATS.find(c => c.id === curCat);
    if (cat) {
        const filterBlock = document.getElementById('brand-filter-template').content.firstElementChild.cloneNode(true);
        const chips = filterBlock.querySelector('.bf-chips');
        const all = document.getElementById('brand-chip-template').content.firstElementChild.cloneNode(true);
        all.textContent = 'Tất cả';
        all.classList.toggle('on', selBrands.length === 0);
        all.addEventListener('click', () => goCategory(cat.id));
        chips.appendChild(all);
        (cat.brands || []).forEach(brand => { const chip = document.getElementById('brand-chip-template').content.firstElementChild.cloneNode(true); chip.textContent = brand; chip.classList.toggle('on', selBrands.includes(brand)); chip.addEventListener('click', () => goCategoryBrand(cat.id, brand)); chips.appendChild(chip); });
        content.appendChild(filterBlock);
    }
    const title = document.createElement('div'); title.className = 'pg-hd'; title.textContent = cat ? cat.name : 'Danh mục sản phẩm'; content.appendChild(title);
    const grid = document.createElement('div'); grid.className = 'pgg four';
    const products = (PRODUCTS[curCat] || []).filter(p => selBrands.length ? selBrands.includes(p.brand) : true);
    if (products.length) { products.forEach(p => grid.appendChild(createProductCard(p))); content.appendChild(grid); }
    else { const empty = document.createElement('div'); empty.className = 'empty-state'; empty.textContent = 'Không tìm thấy sản phẩm'; content.appendChild(empty); }
}

function renderSearchResults(query) {
    const content = document.getElementById('content'); content.replaceChildren();
    const title = document.createElement('div'); title.className = 'pg-hd'; title.textContent = 'Kết quả tìm kiếm'; content.appendChild(title);
    const grid = document.createElement('div'); grid.className = 'pgg four';
    const found = allProducts.filter(p => p.name.toLowerCase().includes(query) || p.brand.toLowerCase().includes(query));
    if (found.length) { found.forEach(p => grid.appendChild(createProductCard(p))); content.appendChild(grid); }
    else { const empty = document.createElement('div'); empty.className = 'empty-state'; empty.textContent = 'Không tìm thấy sản phẩm'; content.appendChild(empty); }
}

function renderCurrentHomeView() {
    const q = (document.getElementById('q')?.value || '').trim().toLowerCase();
    if (q) return renderSearchResults(q);
    if (curCat) renderCategoryPage(); else renderHome();
}

function bindSearch() {
    const input = document.getElementById('q'); if (!input) return;
    input.addEventListener('input', () => { const q = input.value.trim().toLowerCase(); if (!q) return renderCurrentHomeView(); renderSearchResults(q); });
}

function buildBanner() {
    const slides = document.getElementById('bn-slides');
    const dots = document.getElementById('bn-dots');
    const prev = document.getElementById('banner-prev');
    const next = document.getElementById('banner-next');
    if (!slides || !dots) return;

    slides.replaceChildren();
    dots.replaceChildren();
    bannerIndex = 0;

    BANNERS.forEach((b, i) => {
        const slide = document.getElementById('banner-slide-template').content.firstElementChild.cloneNode(true);
        const img = slide.querySelector('img');
        img.src = b.img;
        img.alt = `Banner ${i + 1}`;
        slides.appendChild(slide);

        const dot = document.createElement('button');
        dot.type = 'button';
        dot.className = 'bn-dot' + (i === 0 ? ' on' : '');
        dot.addEventListener('click', () => goBanner(i));
        dots.appendChild(dot);
    });

    prev?.addEventListener('click', () => stepBanner(-1));
    next?.addEventListener('click', () => stepBanner(1));
    updateBanner();
    startBanner();
}
function updateBanner() { const slides = document.getElementById('bn-slides'); if (!slides) return; slides.style.transform = `translateX(-${bannerIndex * 100}%)`; document.querySelectorAll('.bn-dot').forEach((dot, i) => dot.classList.toggle('on', i === bannerIndex)); }
function goBanner(i) { bannerIndex = (i + BANNERS.length) % BANNERS.length; updateBanner(); startBanner(); }
function stepBanner(delta) { bannerIndex = (bannerIndex + delta + BANNERS.length) % BANNERS.length; updateBanner(); startBanner(); }
function startBanner() { clearInterval(bannerTimer); if (!BANNERS.length) return; bannerTimer = setInterval(() => { bannerIndex = (bannerIndex + 1) % BANNERS.length; updateBanner(); }, 3500); }

function startFlashCountdown() {
    const h = document.getElementById('th');
    const m = document.getElementById('tm');
    const s = document.getElementById('ts');
    if (!h || !m || !s) return;

    const tick = () => {
        const now = new Date();
        const end = new Date();
        end.setHours(23, 59, 59, 999);
        let diff = Math.max(0, end.getTime() - now.getTime());
        const hours = Math.floor(diff / 3600000);
        diff %= 3600000;
        const minutes = Math.floor(diff / 60000);
        diff %= 60000;
        const seconds = Math.floor(diff / 1000);
        h.textContent = String(hours).padStart(2, '0');
        m.textContent = String(minutes).padStart(2, '0');
        s.textContent = String(seconds).padStart(2, '0');
    };

    tick();
    clearInterval(window.__lynFlashTimer);
    window.__lynFlashTimer = setInterval(tick, 1000);
}

function initHomePage() {
    const params = new URLSearchParams(location.search);
    curCat = params.get('cat') || '';
    const brand = params.get('brand');
    selBrands = brand ? [brand] : [];
    buildBanner(); startFlashCountdown(); bindSearch(); renderCurrentHomeView();
}

document.addEventListener('DOMContentLoaded', () => { if (page !== 'home') return; if (catalogLoaded) initHomePage(); else document.addEventListener('catalog:loaded', initHomePage, { once: true }); document.addEventListener('cart:changed', renderCurrentHomeView); });
