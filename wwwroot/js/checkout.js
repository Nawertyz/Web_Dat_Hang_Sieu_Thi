function getCheckoutPromoState() {
    try {
        return JSON.parse(localStorage.getItem('lyn_checkout_promo') || 'null') || { code: '', discount: 0, message: '' };
    } catch {
        return { code: '', discount: 0, message: '' };
    }
}

function setCheckoutPromoState(state) {
    localStorage.setItem('lyn_checkout_promo', JSON.stringify({
        code: (state?.code || '').trim().toUpperCase(),
        discount: Number(state?.discount || 0),
        message: state?.message || ''
    }));
}

function syncPromoFromCartToCheckout() {
    const current = getCheckoutPromoState();
    if (current.code) return current;
    const code = (typeof cartPromoCode === 'string' ? cartPromoCode : '').trim().toUpperCase();
    const discount = Number(typeof cartPromoDiscount === 'number' ? cartPromoDiscount : 0);
    const state = { code, discount, message: discount ? `Đã áp dụng mã ${code}` : '' };
    setCheckoutPromoState(state);
    return state;
}

function renderCheckoutPromoList(promotions, activeCode) {
    const list = document.getElementById('checkout-promo-list');
    if (!list) return;
    list.replaceChildren();
    promotions.forEach(promo => {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = `promo-item${promo.code === activeCode ? ' active' : ''}${promo.eligible ? '' : ' disabled'}`;
        item.disabled = !promo.eligible;
        item.innerHTML = `<div class="promo-item-head"><div class="promo-item-code">${promo.code}</div>${promo.eligible ? '<span class="promo-chip">Dùng được</span>' : '<span class="promo-chip off">Chưa đủ điều kiện</span>'}</div><div class="promo-item-desc">${promo.name || ''}</div><div class="promo-item-save">Giảm ${money(Number(promo.discountAmount || 0))}</div><div class="promo-item-msg">${promo.message || ''}</div>`;
        item.addEventListener('click', () => {
            document.getElementById('checkout-promo-code').value = promo.code;
            applyCheckoutPromo(promo.code);
        });
        list.appendChild(item);
    });
}

function renderCheckoutItems(items) {
    const list = document.getElementById('checkout-order-list');
    list.replaceChildren();
    items.forEach(i => {
        const node = document.getElementById('checkout-order-item-template').content.firstElementChild.cloneNode(true);
        node.querySelector('img').src = i.img;
        node.querySelector('img').alt = i.name;
        node.querySelector('.checkout-order-name').textContent = i.name;
        node.querySelector('.checkout-order-meta').textContent = `${i.qty} x ${money(i.price)}`;
        node.querySelector('.checkout-order-total').textContent = money(i.price * i.qty);
        list.appendChild(node);
    });
}

function toggleCheckoutPromoInput() {
    const panel = document.getElementById('checkout-promo-panel');
    if (!panel) return;
    panel.classList.toggle('show');
    if (panel.classList.contains('show')) document.getElementById('checkout-promo-code')?.focus();
}

async function applyCheckoutPromo(selectedCode = null) {
    const input = document.getElementById('checkout-promo-code');
    const code = (selectedCode || input?.value || '').trim().toUpperCase();
    const items = getCheckoutItems();
    const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
    if (!code) return showToast('Vui lòng nhập mã khuyến mãi');
    try {
        const data = await validatePromotionApi({ code, orderAmount: subtotal });
        if (!data?.valid) {
            setCheckoutPromoState({ code: '', discount: 0, message: data?.message || 'Mã khuyến mãi không hợp lệ' });
            await renderCheckoutPage();
            return showToast(data?.message || 'Mã khuyến mãi không hợp lệ');
        }
        setCheckoutPromoState({ code: data.code || code, discount: Number(data.discountAmount || 0), message: data.message || '' });
        await renderCheckoutPage();
        showToast('Áp dụng mã thành công', '#2E7D4F');
    } catch (e) {
        showToast(e.message || 'Không kiểm tra được mã khuyến mãi', '#B42318');
    }
}

function clearPendingQrCart() {
    localStorage.removeItem('lyn_pending_qr_order_id');
}

async function removeCheckoutItemsFromCart(items) {
    const ids = new Set((items || []).map(i => String(i.id)));
    const remain = getCart().filter(item => !ids.has(String(item.id)));
    setCart(remain);
    setSelectedCheckoutIds([]);
    await syncCartToApi(remain, true);
}

function startQrCountdown(expiresAt, orderId) {
    const el = document.getElementById('qr-countdown');
    if (!el || !expiresAt) return;
    clearInterval(window.__lynQrTimer);
    clearInterval(window.__lynQrPoll);
    const poll = async () => {
        try {
            const st = await getOrderPaymentStatusApi(orderId);
            if (st?.paid) {
                clearInterval(window.__lynQrTimer);
                clearInterval(window.__lynQrPoll);
                showToast('Thanh toán thành công', '#2E7D4F');
                await renderCheckoutSuccessPage();
                return;
            }
            if (st?.expired) {
                clearInterval(window.__lynQrTimer);
                clearInterval(window.__lynQrPoll);
                el.textContent = '00:00';
                showToast('Đơn hàng đã hủy vì quá thời hạn thanh toán', '#B42318');
                setTimeout(() => location.href = '/tracking.html?order=' + encodeURIComponent(orderId), 300);
                return;
            }
        } catch {}
        const diff = new Date(expiresAt).getTime() - Date.now();
        if (diff <= 0) {
            el.textContent = '00:00';
            return;
        }
        const mins = Math.floor(diff / 60000);
        const secs = Math.floor((diff % 60000) / 1000);
        el.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    };
    poll();
    window.__lynQrTimer = setInterval(poll, 1000);
    window.__lynQrPoll = setInterval(poll, 4000);
}

async function renderQrPaymentBox(order) {
    const box = document.getElementById('qr-payment-box');
    const confirmBtn = document.getElementById('qr-confirm-btn');
    if (!box) return;
    if (!(order.payment === 'QR' && !order.isPaid && order.status === 'Chờ thanh toán QR')) {
        box.classList.add('hidden');
        if (confirmBtn) confirmBtn.classList.add('hidden');
        return;
    }
    try {
        const qr = await getOrderPaymentQrApi(order.id);
        if (!qr || qr.isExpired) {
            box.classList.add('hidden');
            return;
        }
        box.classList.remove('hidden');
        if (confirmBtn) {
            confirmBtn.classList.add('hidden');
            confirmBtn.onclick = null;
        }
        document.getElementById('qr-image').src = qr.qrCodeUrl;
        document.getElementById('qr-bank-name').textContent = qr.bankName;
        document.getElementById('qr-bank-account').textContent = qr.bankAccount;
        document.getElementById('qr-account-name').textContent = qr.accountName;
        document.getElementById('qr-amount').textContent = money(qr.amount);
        document.getElementById('qr-transfer-content').textContent = qr.transferContent;
        document.getElementById('qr-expires-at').textContent = new Date(qr.expiresAt).toLocaleString('vi-VN');
        startQrCountdown(qr.expiresAt, order.id);
    } catch {
        box.classList.add('hidden');
    }
}

async function renderCheckoutPage() {
    const wrap = document.getElementById('checkout-content');
    const success = document.getElementById('checkout-success');
    const empty = document.getElementById('checkout-empty');
    const params = new URLSearchParams(location.search);
    if (params.get('success') === '1') {
        wrap.classList.add('hidden');
        empty.classList.add('hidden');
        success.classList.remove('hidden');
        return renderCheckoutSuccessPage();
    }
    if (!isLoggedIn()) {
        location.href = '/login.html?next=' + encodeURIComponent('/checkout.html');
        return;
    }
    const items = getCheckoutItems();
    if (!items.length) {
        wrap.classList.add('hidden');
        success.classList.add('hidden');
        empty.classList.remove('hidden');
        return;
    }
    wrap.classList.remove('hidden');
    success.classList.add('hidden');
    empty.classList.add('hidden');

    const profile = await getResolvedUserProfile();
    document.getElementById('co-name').value = profile.fullName || '';
    const phoneInput = document.getElementById('co-phone');
    phoneInput.value = profile.phone || '';
    // Orders belong to the signed-in account; the phone is changed from the profile page.
    phoneInput.readOnly = true;
    phoneInput.title = 'Số điện thoại của tài khoản. Đổi trong trang Thông tin tài khoản.';
    document.getElementById('co-address').value = profile.address || '';
    renderCheckoutItems(items);

    const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
    const originalSubtotal = subtotal;
    const shipping = subtotal >= 300000 ? 0 : 15000;

    let promoState = syncPromoFromCartToCheckout();
    const promotions = await getAvailablePromotionsApi(subtotal);
    const activePromotion = promotions.find(x => x.code === promoState.code && x.eligible);
    const bestPromotion = promotions.find(x => x.isBest && x.eligible);
    if (!activePromotion && bestPromotion) {
        promoState = { code: bestPromotion.code, discount: Number(bestPromotion.discountAmount || 0), message: `Đã tự áp dụng mã ${bestPromotion.code}` };
        setCheckoutPromoState(promoState);
    } else if (activePromotion) {
        promoState = { code: activePromotion.code, discount: Number(activePromotion.discountAmount || 0), message: activePromotion.message || '' };
        setCheckoutPromoState(promoState);
    } else {
        promoState = { code: '', discount: 0, message: '' };
        setCheckoutPromoState(promoState);
    }
    const promoDiscount = Math.min(Number(promoState.discount || 0), subtotal + shipping);
    const total = Math.max(0, subtotal + shipping - promoDiscount);

    const promoInput = document.getElementById('checkout-promo-code');
    if (promoInput) promoInput.value = promoState.code || '';
    const promoToggle = document.getElementById('checkout-promo-toggle-btn');
    if (promoToggle) promoToggle.textContent = promoState.code ? `Đã áp dụng: ${promoState.code}` : 'Chọn hoặc nhập khuyến mãi';
    renderCheckoutPromoList(promotions, promoState.code || '');
    const promoNote = document.getElementById('checkout-promo-note');
    if (promoNote) {
        promoNote.textContent = promoDiscount ? `Đã áp dụng mã ${promoState.code} - giảm ${money(promoDiscount)}` : (bestPromotion?.message || promoState.message || 'Đơn hàng chưa áp dụng khuyến mãi.');
        promoNote.classList.toggle('success', !!promoDiscount);
    }
    document.getElementById('checkout-summary-original').textContent = money(originalSubtotal);
    document.getElementById('checkout-summary-shipping').textContent = shipping === 0 ? 'Miễn phí' : money(shipping);
    document.getElementById('checkout-summary-promo').textContent = promoDiscount ? '-' + money(promoDiscount) : '0 đ';
    document.getElementById('checkout-summary-total').textContent = money(total);
}

async function submitCheckoutOrder() {
    const submitBtn = document.getElementById('checkout-submit-btn');
    if (submitBtn?.disabled) return;
    const ids = ['co-name','co-phone','co-city','co-district','co-ward','co-address'];
    clearFormErrors(ids);
    const values = Object.fromEntries(ids.map(id => [id, document.getElementById(id)?.value.trim() || '']));
    let ok = true;
    if (values['co-name'].length < 2) { setFieldError('co-name', 'Vui lòng nhập họ tên người nhận'); ok = false; }
    if (!validatePhone(values['co-phone'])) { setFieldError('co-phone', 'Số điện thoại không hợp lệ'); ok = false; }
    if (!values['co-city']) { setFieldError('co-city', 'Vui lòng nhập tỉnh / thành phố'); ok = false; }
    if (!values['co-district']) { setFieldError('co-district', 'Vui lòng nhập quận / huyện'); ok = false; }
    if (!values['co-ward']) { setFieldError('co-ward', 'Vui lòng nhập phường / xã'); ok = false; }
    if (!values['co-address']) { setFieldError('co-address', 'Vui lòng nhập địa chỉ cụ thể'); ok = false; }
    if (!ok) return;

    const items = getCheckoutItems();
    const payment = document.querySelector('input[name="payment-method"]:checked')?.value || 'Thanh toán khi nhận hàng';
    const deliveryLabel = document.querySelector('input[name="delivery-time"]:checked')?.value || 'Hôm nay 15:00 - 18:00';
    const profile = await getResolvedUserProfile();
    const promoState = getCheckoutPromoState();
    try {
        submitBtn.disabled = true;
        submitBtn.textContent = 'ĐANG XỬ LÝ...';
        // One key per checkout attempt: a double click or network retry cannot create two orders.
        window.__lynCheckoutKey = window.__lynCheckoutKey || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random());
        const order = await createOrderApi({
            phone: values['co-phone'],
            receiver: values['co-name'],
            email: profile.email || '',
            city: values['co-city'],
            district: values['co-district'],
            ward: values['co-ward'],
            address: values['co-address'],
            payment,
            deliveryLabel,
            note: document.getElementById('co-note')?.value.trim() || '',
            promoCode: promoState.code || '',
            items: items.map(i => ({ productId: i.id, qty: i.qty }))
        }, window.__lynCheckoutKey);
        window.__lynCheckoutKey = null;
        saveOrder(order);
        setUserProfile({ ...profile, fullName: values['co-name'], phone: values['co-phone'], address: values['co-address'] });
        setCurrentPhone(values['co-phone']);
        await removeCheckoutItemsFromCart(items);
        clearPendingQrCart();
        clearBuyNowState();
        if (order.payment === 'QR') localStorage.setItem('lyn_pending_qr_order_id', String(order.id));
        setCheckoutPromoState({ code: '', discount: 0, message: '' });
        if (typeof cartPromoCode !== 'undefined') cartPromoCode = '';
        if (typeof cartPromoDiscount !== 'undefined') cartPromoDiscount = 0;
        showToast(order.payment === 'QR' ? 'Đơn hàng đang chờ thanh toán QR' : 'Đặt hàng thành công', order.payment === 'QR' ? '#C8102E' : '#2E7D4F');
        location.href = '/checkout.html?success=1&order=' + encodeURIComponent(order.id);
    } catch (e) {
        showToast(e.message || 'Đặt hàng thất bại', '#B42318');
        submitBtn.disabled = false;
        submitBtn.textContent = 'ĐẶT HÀNG';
    }
}

async function renderCheckoutSuccessPage() {
    const orderId = new URLSearchParams(location.search).get('order');
    const order = await getOrderById(orderId) || getLastOrder();
    if (!order) { location.href = '/index.html'; return; }
    const successTitle = document.querySelector('.checkout-success-card h1');
    const successText = document.querySelector('.checkout-success-card p');
    if (order.payment === 'QR' && !order.isPaid && order.status === 'Chờ thanh toán QR') {
        if (successTitle) successTitle.textContent = 'Đơn hàng đang chờ thanh toán';
        if (successText) successText.innerHTML = 'Vui lòng chuyển khoản để xác nhận đơn hàng.<br>Đơn hàng chỉ được xem là thành công sau khi thanh toán QR hoàn tất.';
    } else {
        if (successTitle) successTitle.textContent = 'Đặt hàng thành công!';
        if (successText) successText.innerHTML = 'Cảm ơn bạn đã mua sắm tại LYN Mart.<br>Đơn hàng của bạn đang được xử lý.';
    }
    document.getElementById('success-order-id').textContent = '#' + (order.code || order.id);
    document.getElementById('success-total').textContent = money(order.total);
    document.getElementById('success-delivery').textContent = order.deliveryLabel;
    document.getElementById('success-payment').textContent = order.payment;
    document.getElementById('success-address').textContent = order.address;
    const trackLink = document.getElementById('success-track-link');
    trackLink.href = '/tracking.html?order=' + encodeURIComponent(order.id);
    trackLink.classList.remove('hidden');
    await renderQrPaymentBox(order);
}

document.addEventListener('DOMContentLoaded', () => {
    if (page !== 'checkout') return;
    document.getElementById('checkout-submit-btn').addEventListener('click', submitCheckoutOrder);
    document.getElementById('checkout-shipping-info-btn').addEventListener('click', () => document.getElementById('shipping-popup').classList.toggle('show'));
    document.getElementById('checkout-shipping-close-btn').addEventListener('click', () => document.getElementById('shipping-popup').classList.remove('show'));
    document.getElementById('checkout-promo-toggle-btn')?.addEventListener('click', toggleCheckoutPromoInput);
    document.getElementById('checkout-promo-apply-btn')?.addEventListener('click', applyCheckoutPromo);
    document.getElementById('checkout-promo-code')?.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); applyCheckoutPromo(); } });
    if (catalogLoaded) renderCheckoutPage();
    else document.addEventListener('catalog:loaded', renderCheckoutPage, { once: true });
});
