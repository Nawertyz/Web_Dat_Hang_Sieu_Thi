function toggleCartItem(id, checked) {
    if (checked) {
        selectedCartIds.add(String(id));
    } else {
        selectedCartIds.delete(String(id));
    }
    renderCartPage();
}

function toggleSelectAll(checked) {
    selectedCartIds = checked
        ? new Set(getCart().map(x => String(x.id)))
        : new Set();
    renderCartPage();
}

function toggleShippingInfo(force) {
    const popup = document.getElementById('shipping-popup');
    if (!popup) return;

    const open = typeof force === 'boolean'
        ? force
        : !popup.classList.contains('show');

    popup.classList.toggle('show', open);
}

function togglePromoInput() {
    const panel = document.getElementById('promo-panel');
    const form = document.getElementById('promo-form');
    if (!panel) return;
    panel.classList.toggle('show');
    if (panel.classList.contains('show')) document.getElementById('promo-code')?.focus();
}

function saveCartPromoState(state) {
    cartPromoCode = (state?.code || '').trim().toUpperCase();
    cartPromoDiscount = Number(state?.discount || 0);
    localStorage.setItem('lyn_checkout_promo', JSON.stringify({
        code: cartPromoCode,
        discount: cartPromoDiscount,
        message: state?.message || ''
    }));
}

function renderPromoList(containerId, promotions, activeCode, onSelect) {
    const list = document.getElementById(containerId);
    if (!list) return;
    list.replaceChildren();

    promotions.forEach(promo => {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = `promo-item${promo.code === activeCode ? ' active' : ''}${promo.eligible ? '' : ' disabled'}`;
        item.disabled = !promo.eligible;
        item.innerHTML = `<div class="promo-item-head"><div class="promo-item-code">${promo.code}</div>${promo.eligible ? '<span class="promo-chip">Dùng được</span>' : '<span class="promo-chip off">Chưa đủ điều kiện</span>'}</div>
            <div class="promo-item-desc">${promo.name || ''}</div>
            <div class="promo-item-save">Giảm ${money(Number(promo.discountAmount || 0))}</div>
            <div class="promo-item-msg">${promo.message || ''}</div>`;
        item.addEventListener('click', () => onSelect(promo.code));
        list.appendChild(item);
    });
}

async function applyPromoCode(selectedCode = null) {
    const input = document.getElementById('promo-code');
    const code = (selectedCode || input?.value || '').trim().toUpperCase();
    const cart = getCart();
    const items = cart.map(item => {
        const p = findProduct(item.id);
        return p ? { ...p, qty: Number(item.qty || 0) } : null;
    }).filter(Boolean);
    const selectedItems = items.filter(i => selectedCartIds.has(String(i.id)));
    const subtotal = selectedItems.reduce((sum, item) => sum + item.price * item.qty, 0);

    if (!code) {
        showToast('Vui lòng nhập mã khuyến mãi');
        return;
    }

    try {
        const data = await validatePromotionApi({ code, orderAmount: subtotal });
        if (!data?.valid) {
            saveCartPromoState({ code: '', discount: 0, message: data?.message || 'Mã khuyến mãi không hợp lệ' });
            await renderCartPage();
            showToast(data?.message || 'Mã khuyến mãi không hợp lệ', '#222');
            return;
        }

        saveCartPromoState({ code: data.code || code, discount: Number(data.discountAmount || 0), message: data.message || '' });
        await renderCartPage();
        showToast(data.autoApplied ? (data.message || 'Đã tự áp dụng mã tốt nhất') : 'Áp dụng mã thành công', '#00853e');
    } catch (e) {
        showToast(e.message || 'Không kiểm tra được mã khuyến mãi', '#b91c1c');
    }
}

function proceedCheckout() {
    if (!selectedCartIds.size) {
        alert('Vui lòng chọn sản phẩm để thanh toán');
        return;
    }

    if (!isLoggedIn()) {
        location.href = '/login.html?next=' + encodeURIComponent('/checkout.html');
        return;
    }

    setSelectedCheckoutIds([...selectedCartIds]);
    location.href = '/checkout.html';
}

function buildCartItem(item) {
    const template = document.getElementById('cart-item-template');
    const node = template.content.firstElementChild.cloneNode(true);

    node.classList.toggle('is-selected', selectedCartIds.has(String(item.id)));

    node.querySelector('.cart-item-check-input').checked =
        selectedCartIds.has(String(item.id));

    node.querySelector('.cart-item-check-input')
        .addEventListener('change', e => toggleCartItem(item.id, e.target.checked));

    node.querySelector('.cart-thumb img').src = item.img;
    node.querySelector('.cart-thumb img').alt = item.name;

    node.querySelector('.cart-name').textContent = item.name;
    node.querySelector('.cart-meta').textContent =
        `${item.brand} · ${item.unit}`;

    node.querySelector('.cart-price').textContent =
        money(item.price * item.qty);

    node.querySelector('.remove-link')
        .addEventListener('click', () => openCancelProductConfirm(item.id));

    const qtyInput = node.querySelector('.cart-qty-input');
    qtyInput.value = item.qty;
    qtyInput.addEventListener('input', () => {
        qtyInput.value = String(qtyInput.value || '').replace(/\D/g, '');
    });
    qtyInput.addEventListener('blur', async () => {
        const raw = String(qtyInput.value || '').trim();
        const nextQty = raw ? parseInt(raw, 10) : 0;
        if (!nextQty || nextQty <= 0) {
            qtyInput.value = String(item.qty);
            showToast('Số lượng phải là số nguyên dương', '#b91c1c');
            return;
        }
        const product = findProduct(item.id);
        if (product && nextQty > Number(product.stock || 0)) {
            const maxQty = Number(product.stock || 0);
            qtyInput.value = String(maxQty);
            showToast(`Tồn kho còn ${maxQty}`, '#b91c1c');
            if (maxQty > 0) await updateQty(item.id, 0, maxQty);
            return;
        }
        await updateQty(item.id, 0, nextQty);
    });

    node.querySelector('.qty-minus')
        .addEventListener('click', async () => {
            if (Number(item.qty || 0) <= 1) {
                if (confirm('Bạn có muốn xóa sản phẩm này khỏi giỏ hàng?')) await removeCartItem(item.id);
                return;
            }
            await updateQty(item.id, -1);
        });

    node.querySelector('.qty-plus')
        .addEventListener('click', () => updateQty(item.id, 1));

    return node;
}

function openCancelProductConfirm(id) {
    if (confirm('Bạn có chắc muốn xóa sản phẩm này khỏi giỏ hàng?')) {
        removeCartItem(id);
    }
}

async function renderCartPage() {
    const wrap = document.getElementById('cart-page');
    if (!wrap) return;

    const cart = getCart();

    const items = cart.map(item => {
        const p = findProduct(item.id);
        return p ? { ...p, qty: Number(item.qty || 0) } : null;
    }).filter(Boolean);

    if (!items.length) {
        selectedCartIds = new Set();
        cartPromoDiscount = 0;
        cartPromoCode = '';

        document.getElementById('cart-box-full').classList.add('hidden');
        document.getElementById('cart-empty').classList.remove('hidden');
        return;
    }

    document.getElementById('cart-box-full').classList.remove('hidden');
    document.getElementById('cart-empty').classList.add('hidden');

    if (!selectedCartIds.size) {
        selectedCartIds = new Set(items.map(i => String(i.id)));
    }

    selectedCartIds = new Set(
        [...selectedCartIds].filter(id =>
            items.some(i => String(i.id) === id)
        )
    );

    const selectedItems = items.filter(i =>
        selectedCartIds.has(String(i.id))
    );

    const subtotal = selectedItems.reduce(
        (sum, item) => sum + item.price * item.qty,
        0
    );

    const originalSubtotal = selectedItems.reduce(
        (sum, item) =>
            sum + (item.oldPrice || getOldPrice(item.price)) * item.qty,
        0
    );

    const saved = Math.max(0, originalSubtotal - subtotal);

    const shipping = selectedItems.length
        ? (subtotal >= 300000 ? 0 : 15000)
        : 0;

    const promotions = selectedItems.length ? await getAvailablePromotionsApi(subtotal) : [];
    const activePromotion = promotions.find(x => x.code === cartPromoCode && x.eligible);
    const bestPromotion = promotions.find(x => x.isBest && x.eligible);

    if (selectedItems.length && !activePromotion && bestPromotion) {
        saveCartPromoState({ code: bestPromotion.code, discount: Number(bestPromotion.discountAmount || 0), message: `Đã tự áp dụng mã ${bestPromotion.code}` });
    } else if (!selectedItems.length) {
        saveCartPromoState({ code: '', discount: 0, message: '' });
    } else if (activePromotion) {
        saveCartPromoState({ code: activePromotion.code, discount: Number(activePromotion.discountAmount || 0), message: activePromotion.message || '' });
    } else {
        saveCartPromoState({ code: '', discount: 0, message: '' });
    }

    const promoDiscount = Math.min(cartPromoDiscount, subtotal + shipping);

    const total = Math.max(0, subtotal + shipping - promoDiscount);

    document.getElementById('cart-count-title').textContent =
        `Giỏ hàng (${items.length})`;

    const allChecked =
        items.length > 0 &&
        selectedItems.length === items.length;

    document.getElementById('select-all-checkbox').checked = allChecked;

    document.getElementById('select-all-text').textContent =
        `Chọn tất cả (${items.length} sản phẩm)`;

    const list = document.getElementById('cart-items-list');
    list.replaceChildren();

    items.forEach(i => list.appendChild(buildCartItem(i)));

    document.getElementById('promo-code').value = cartPromoCode;
    const promoToggle = document.getElementById('promo-toggle-btn');
    if (promoToggle) promoToggle.textContent = cartPromoCode ? `Đã áp dụng: ${cartPromoCode}` : 'Chọn hoặc nhập khuyến mãi';
    renderPromoList('promo-list', promotions, cartPromoCode, code => {
        document.getElementById('promo-code').value = code;
        applyPromoCode(code);
    });

    document.getElementById('promo-note').textContent = promoDiscount
        ? `Đã áp dụng mã ${cartPromoCode} - giảm ${money(promoDiscount)}`
        : (bestPromotion?.message || 'Đơn hàng chưa đủ điều kiện áp dụng khuyến mãi.');

    document.getElementById('promo-note')
        .classList.toggle('success', !!promoDiscount);

    document.getElementById('summary-original').textContent =
        money(originalSubtotal);

    document.getElementById('summary-saved').textContent =
        '-' + money(saved);

    document.getElementById('summary-shipping').textContent =
        shipping === 0 ? 'Miễn phí' : money(shipping);

    document.getElementById('summary-promo').textContent =
        promoDiscount ? '-' + money(promoDiscount) : '0 đ';

    document.getElementById('summary-total').textContent =
        money(total);

    document.getElementById('summary-free')
        .classList.toggle('hidden', !(shipping === 0 && selectedItems.length));

    const checkoutBtn = document.getElementById('checkout-btn');
    checkoutBtn.textContent = isLoggedIn()
        ? 'ĐẶT HÀNG'
        : 'Mời bạn đăng nhập để đặt hàng';
}

document.addEventListener('DOMContentLoaded', async () => {
    if (page !== 'cart') return;

    document.getElementById('clear-cart-btn')
        .addEventListener('click', () => {
            if (confirm('Bạn có chắc muốn xóa tất cả sản phẩm trong giỏ hàng?')) {
                clearCart();
            }
        });

    document.getElementById('select-all-checkbox')
        .addEventListener('change', e => toggleSelectAll(e.target.checked));

    document.getElementById('promo-toggle-btn')
        .addEventListener('click', togglePromoInput);

    document.getElementById('promo-apply-btn')
        .addEventListener('click', applyPromoCode);

    document.getElementById('shipping-info-btn')
        .addEventListener('click', () => toggleShippingInfo());

    document.getElementById('shipping-close-btn')
        .addEventListener('click', () => toggleShippingInfo(false));

    document.getElementById('checkout-btn')
        .addEventListener('click', proceedCheckout);

    document.addEventListener('cart:changed', renderCartPage);
    document.addEventListener('catalog:loaded', renderCartPage);

    try {
        await loadCatalog(true);
    } catch (e) {
        console.error('Load catalog failed:', e);
    }

    renderCartPage();
});