let trackingQrTimer = null;
let trackingQrPoll = null;

function clearTrackingQrTimers(){ clearInterval(trackingQrTimer); clearInterval(trackingQrPoll); }

async function renderTrackingQr(order){
    const box = document.getElementById('tracking-qr-box');
    if(!box) return;
    clearTrackingQrTimers();
    if (!(order?.payment === 'QR' && order?.status === 'Chờ thanh toán QR' && !order?.isPaid && !order?.qrExpired)) {
        box.classList.add('hidden');
        return;
    }
    box.classList.remove('hidden');
    const paint = (qr) => {
        document.getElementById('track-qr-image').src = qr.qrCodeUrl || order.qrCodeUrl || '';
        document.getElementById('track-qr-bank').textContent = qr.bankName || order.qrBankName || '';
        document.getElementById('track-qr-account').textContent = qr.bankAccount || order.qrBankAccount || '';
        document.getElementById('track-qr-name').textContent = qr.accountName || order.qrAccountName || '';
        document.getElementById('track-qr-amount').textContent = money(qr.amount || order.total || 0);
        document.getElementById('track-qr-content').textContent = qr.transferContent || order.qrTransferContent || '';
        document.getElementById('track-qr-expire').textContent = qr.expiresAt ? new Date(qr.expiresAt).toLocaleString('vi-VN') : '';
    };
    try {
        const qr = await getOrderPaymentQrApi(order.id);
        if (!qr || qr.isExpired) { box.classList.add('hidden'); return; }
        paint(qr);
        let expiring = false;
        const tick = async () => {
            try {
                const st = await getOrderPaymentStatusApi(order.id);
                if (st?.paid) { clearTrackingQrTimers(); showToast('Thanh toán thành công', '#00853e'); await renderTrackingPage(); return; }
                if (st?.expired) { clearTrackingQrTimers(); showToast('Đơn hàng đã hủy vì quá thời hạn thanh toán', '#b91c1c'); await renderTrackingPage(); return; }
            } catch {}
            const diff = new Date(qr.expiresAt).getTime() - Date.now();
            const countdown = document.getElementById('track-qr-countdown');
            if (diff <= 0) { countdown.textContent = '00:00'; if(!expiring){ expiring = true; try { await fetch(`/api/store/orders/${order.id}/expire-if-needed`, { method: 'POST', cache: 'no-store' }); } catch {} clearTrackingQrTimers(); await renderTrackingPage(); } return; }
            const mins = Math.floor(diff / 60000);
            const secs = Math.floor((diff % 60000) / 1000);
            countdown.textContent = `${String(mins).padStart(2,'0')}:${String(secs).padStart(2,'0')}`;
        };
        await tick();
        trackingQrTimer = setInterval(tick, 1000);
        trackingQrPoll = setInterval(tick, 4000);
        const checkBtn = document.getElementById('track-qr-check-btn');
        if (checkBtn) {
            checkBtn.classList.add('hidden');
            checkBtn.onclick = null;
        }
    } catch {
        box.classList.add('hidden');
    }
}

function renderOrderInfo(order) {
    const items = Array.isArray(order?.items) ? order.items : [];
    document.getElementById('track-order-code').textContent = '#' + (order.code || order.id);
    document.getElementById('track-order-created').textContent = 'Đặt lúc ' + order.createdAtText;
    const badge = document.getElementById('track-order-status'); badge.textContent = getOrderStatusLabel(order); badge.className = 'tracking-status ' + getOrderStatusClass(order);
    document.getElementById('track-receiver').textContent = `${order.receiver} - ${order.phone}`;
    document.getElementById('track-address').textContent = order.address;
    document.getElementById('track-payment').textContent = order.payment;
    document.getElementById('track-delivery').textContent = order.deliveryLabel;
    const promoWrap = document.getElementById('track-promo-wrap');
    const promoCode = (order.appliedPromoCode || '').trim();
    if (promoCode) {
        promoWrap.classList.remove('hidden');
        document.getElementById('track-promo-code').textContent = promoCode;
    } else {
        promoWrap.classList.add('hidden');
    }
    const subtotal = Number(order.subtotal || items.reduce((sum, item) => sum + Number(item.price || 0) * Number(item.qty || 0), 0));
    const shippingFee = Number(order.shippingFee || 0);
    const discountAmount = Number(order.discountAmount || 0);
    document.getElementById('track-subtotal').textContent = money(subtotal);
    document.getElementById('track-shipping').textContent = money(shippingFee);
    const discountWrap = document.getElementById('track-discount-wrap');
    if (discountAmount > 0) {
        discountWrap.classList.remove('hidden');
        document.getElementById('track-discount').textContent = '-' + money(discountAmount);
    } else {
        discountWrap.classList.add('hidden');
    }
    const noteWrap = document.getElementById('track-note-wrap'); const noteText = [order.note, order.cancelReason ? `Lý do hủy: ${order.cancelReason}` : ''].filter(Boolean).join(' | '); if (noteText) { noteWrap.classList.remove('hidden'); document.getElementById('track-note').textContent = noteText; } else noteWrap.classList.add('hidden');
    const list = document.getElementById('track-order-items'); list.replaceChildren();
    items.forEach(i => { const node = document.getElementById('track-order-item-template').content.firstElementChild.cloneNode(true); node.querySelector('img').src = i.img; node.querySelector('img').alt = i.name; node.querySelector('.checkout-order-name').textContent = i.name; node.querySelector('.checkout-order-meta').textContent = `${i.qty} x ${money(i.price)}`; node.querySelector('.checkout-order-total').textContent = money(i.price * i.qty); list.appendChild(node); });
    document.getElementById('track-total').textContent = money(order.total);
    const cancelBtn = document.getElementById('track-cancel-btn'); cancelBtn.classList.toggle('hidden', !isOrderCancelable(order)); cancelBtn.onclick = async () => {
        const reason = prompt('Nhập lý do hủy đơn hàng:', order.cancelReason || 'Tôi muốn hủy đơn hàng');
        if (reason === null) return;
        try {
            await cancelOrderApi(order.id, { lyDoHuy: reason });
            showToast('Hủy đơn hàng thành công', '#00853e');
            await renderTrackingPage();
        } catch (e) {
            showToast(e.message || 'Không thể hủy đơn hàng', '#b91c1c');
        }
    };
    const timeline = document.getElementById('track-timeline'); timeline.replaceChildren(); getOrderStatusSteps(order).forEach(step => { if (step.st === 'hidden') return; const node = document.getElementById('timeline-item-template').content.firstElementChild.cloneNode(true); node.classList.add(step.st); node.querySelector('.timeline-title').textContent = step.label; node.querySelector('.timeline-time').textContent = step.time; node.querySelector('.timeline-detail').textContent = step.detail || ''; timeline.appendChild(node); });
    renderTrackingQr(order);
}
function renderOrderList(orders) {
    const list = document.getElementById('orders-list'); list.replaceChildren();
    orders.forEach(order => { const node = document.getElementById('order-list-item-template').content.firstElementChild.cloneNode(true); node.querySelector('.order-list-code').textContent = '#' + (order.code || order.id); node.querySelector('.order-list-created').textContent = order.createdAtText; node.querySelector('.order-list-receiver').textContent = `${order.receiver} - ${order.phone}`; const badge = node.querySelector('.tracking-status'); badge.textContent = getOrderStatusLabel(order); badge.className = 'tracking-status small ' + getOrderStatusClass(order); node.querySelector('.order-list-total').textContent = money(order.total); node.querySelector('.order-view-link').href = '/tracking.html?order=' + encodeURIComponent(order.id); const cancel = node.querySelector('.order-cancel-link'); cancel.classList.toggle('hidden', !isOrderCancelable(order)); cancel.addEventListener('click', async () => { const reason = prompt('Nhập lý do hủy đơn hàng:', order.cancelReason || 'Tôi muốn hủy đơn hàng'); if (reason === null) return; try { await cancelOrderApi(order.id, { lyDoHuy: reason }); showToast('Hủy đơn hàng thành công', '#00853e'); await renderTrackingPage(); } catch (e) { showToast(e.message || 'Không thể hủy đơn hàng', '#b91c1c'); } }); list.appendChild(node); });
}
async function renderTrackingPage() {
    const orderId = new URLSearchParams(location.search).get('order');
    if (!isLoggedIn()) {
        location.href = '/login.html?next=' + encodeURIComponent(location.pathname + location.search);
        return;
    }

    let orders = [];
    let order = null;

    try {
        orders = await getOrders();
        order = await getOrderById(orderId) || (orderId ? null : orders[0] || null);
    } catch (e) {
        console.error('renderTrackingPage error:', e);
        orders = [];
        order = null;
    }

    document.getElementById('tracking-detail-view').classList.add('hidden');
    document.getElementById('tracking-list-view').classList.add('hidden');
    document.getElementById('tracking-empty-view').classList.add('hidden');

    if (orderId && order) {
        document.getElementById('tracking-detail-view').classList.remove('hidden');
        renderOrderInfo(order);
        return;
    }

    if (!Array.isArray(orders) || !orders.length) {
        document.getElementById('tracking-empty-view').classList.remove('hidden');
        return;
    }

    document.getElementById('tracking-list-view').classList.remove('hidden');
    renderOrderList(orders.filter(Boolean));
}
document.addEventListener('DOMContentLoaded', () => { if (page !== 'tracking') return; document.addEventListener('orders:changed', renderTrackingPage); renderTrackingPage(); });
