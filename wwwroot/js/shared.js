const page = document.body.dataset.page || 'home';
let allProducts = [];
let curCat = null;
let selBrands = [];
let bannerIndex = 0;
let bannerTimer = null;
let megaTimer = null;
let selectedCartIds = new Set();
let cartPromoDiscount = 0;
let cartPromoCode = '';
let pendingCancelOrderId = null;
let catalogLoaded = false;
let cartSyncPromise = null;

function money(v) { return `${Number(v || 0).toLocaleString('vi-VN')} đ`; }
function getOldPrice(v) { const price = Number(v || 0); return Math.ceil((price * 1.28) / 100) * 100; }
function findProduct(id) { return allProducts.find(p => String(p.id) === String(id)); }
function validatePhone(phone) { return /^0\d{9}$/.test((phone || '').replace(/\s+/g, '')); }
function validateEmail(email) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((email || '').trim()); }
function validatePassword(password) { return typeof password === 'string' && password.length >= 6; }

function setFieldError(id, msg) {
    const input = document.getElementById(id);
    const error = document.getElementById(id + '-error');
    if (input) input.classList.toggle('input-error', !!msg);
    if (error) error.textContent = msg || '';
}
function clearFormErrors(ids) { ids.forEach(id => setFieldError(id, '')); }

function showToast(msg, color = '#222') {
    let t = document.querySelector('.toast');
    if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.appendChild(t); }
    t.textContent = msg; t.style.background = color; t.classList.add('show');
    clearTimeout(t._timer); t._timer = setTimeout(() => t.classList.remove('show'), 2200);
}

function getCartStorageKey(phone = '') {
    const normalizedPhone = String(phone || '').trim();
    return normalizedPhone ? `lyn_cart_${normalizedPhone}` : 'lyn_cart_guest';
}
function getGuestCart() { try { return JSON.parse(localStorage.getItem(getCartStorageKey()) || '[]'); } catch { return []; } }
function getCart() {
    try {
        const currentPhone = getCurrentPhone();
        const scopedKey = getCartStorageKey(currentPhone);
        const scopedCart = localStorage.getItem(scopedKey);
        if (scopedCart !== null) return JSON.parse(scopedCart || '[]');
        const legacyCart = localStorage.getItem('lyn_cart');
        if (legacyCart !== null) {
            localStorage.setItem(scopedKey, legacyCart);
            localStorage.removeItem('lyn_cart');
            return JSON.parse(legacyCart || '[]');
        }
        return [];
    } catch { return []; }
}
function setCartLocal(cart, phone = null) {
    const targetPhone = phone === null ? getCurrentPhone() : phone;
    localStorage.setItem(getCartStorageKey(targetPhone), JSON.stringify(cart || []));
    updateCartBadge();
}
function normalizeCartItems(items = []) {
    return (items || [])
        .map(item => ({ id: Number(item.id ?? item.productId ?? item.Id ?? 0), qty: Number(item.qty ?? item.Qty ?? 0) }))
        .filter(item => item.id > 0 && item.qty > 0);
}
function setCart(cart) { setCartLocal(cart); }
function getCartQty(productId) { const item = getCart().find(x => String(x.id) === String(productId)); return item ? Number(item.qty || 0) : 0; }
function isServerCartEnabled() { return isLoggedIn() && !!getCurrentPhone(); }
async function refreshCartFromApi(silent = true) {
    if (!isServerCartEnabled()) return getCart();
    try {
        const data = await getCartApi(getCurrentPhone());
        const localCart = normalizeCartItems((data?.items || []).map(item => ({ id: item.id, qty: item.qty })));
        setCartLocal(localCart);
        document.dispatchEvent(new CustomEvent('cart:changed'));
        return localCart;
    } catch (e) {
        if (!silent) showToast(e.message || 'Không tải được giỏ hàng', '#b91c1c');
        return getCart();
    }
}
async function syncCartToApi(cart = getCart(), silent = true) {
    if (!isServerCartEnabled()) return cart;
    if (cartSyncPromise) {
        try { await cartSyncPromise; } catch { }
    }
    cartSyncPromise = replaceCartApi(getCurrentPhone(), {
        items: normalizeCartItems(cart).map(item => ({ productId: item.id, qty: item.qty }))
    });
    try {
        const data = await cartSyncPromise;
        const synced = normalizeCartItems((data?.items || []).map(item => ({ id: item.id, qty: item.qty })));
        setCartLocal(synced);
        return synced;
    } catch (e) {
        if (!silent) showToast(e.message || 'Không đồng bộ được giỏ hàng', '#b91c1c');
        return cart;
    } finally {
        cartSyncPromise = null;
    }
}
async function syncCartAfterAuth() {
    if (!isServerCartEnabled()) return getCart();
    const guestCart = getGuestCart();
    try {
        const serverCart = await getCartApi(getCurrentPhone());
        const mergedMap = new Map();
        normalizeCartItems((serverCart?.items || []).map(item => ({ id: item.id, qty: item.qty }))).forEach(item => mergedMap.set(String(item.id), item));
        normalizeCartItems(guestCart).forEach(item => {
            const key = String(item.id);
            const current = mergedMap.get(key);
            mergedMap.set(key, { id: item.id, qty: (current?.qty || 0) + item.qty });
        });
        const merged = [...mergedMap.values()];
        setCartLocal(merged);
        localStorage.removeItem(getCartStorageKey(''));
        await syncCartToApi(merged, true);
        document.dispatchEvent(new CustomEvent('cart:changed'));
        return merged;
    } catch {
        setCartLocal(guestCart);
        return guestCart;
    }
}
async function addToCart(productId, qty = 1, silent = false) {
    const p = findProduct(productId);
    if (!p) return false;
    const cart = getCart();
    const e = cart.find(x => String(x.id) === String(productId));
    const stock = Number(p.stock || 0);
    if (stock <= 0) { if (!silent) showToast('Sản phẩm đã hết hàng', '#b91c1c'); return false; }
    const currentQty = Number(e?.qty || 0);
    let nextQty = currentQty + Number(qty || 0);
    if (nextQty > stock) {
        if (currentQty >= stock) { if (!silent) showToast(`Tồn kho còn ${stock}`, '#b91c1c'); return false; }
        nextQty = stock;
        if (!silent) showToast(`Đã cập nhật tối đa ${stock} sản phẩm trong giỏ`, '#b91c1c');
    } else if (!silent) {
        showToast('Đã thêm vào giỏ hàng', '#00853e');
    }
    if (e) e.qty = nextQty; else cart.push({ id: p.id, qty: nextQty });
    setCartLocal(cart);
    document.dispatchEvent(new CustomEvent('cart:changed'));
    await syncCartToApi(cart, true);
    return true;
}
async function decreaseFromCard(productId) {
    const cart = getCart();
    const item = cart.find(x => String(x.id) === String(productId));
    if (!item) return;
    item.qty -= 1;
    const nextCart = cart.filter(x => Number(x.qty) > 0);
    setCartLocal(nextCart);
    document.dispatchEvent(new CustomEvent('cart:changed'));
    await syncCartToApi(nextCart, true);
}
async function increaseFromCard(productId) { await addToCart(productId, 1, true); }
async function updateQty(id, step, absoluteQty = null) {
    const cart = getCart();
    const item = cart.find(x => String(x.id) === String(id));
    if (!item) return false;
    const product = findProduct(id);
    const nextQty = absoluteQty === null ? Number(item.qty || 0) + Number(step || 0) : Number(absoluteQty || 0);
    if (!Number.isInteger(nextQty) || nextQty <= 0) { showToast('Số lượng phải là số nguyên dương', '#b91c1c'); return false; }
    if (product && nextQty > Number(product.stock || 0)) { showToast(`Tồn kho còn ${Number(product.stock || 0)}`, '#b91c1c'); return false; }
    item.qty = nextQty;
    setCartLocal(cart);
    document.dispatchEvent(new CustomEvent('cart:changed'));
    await syncCartToApi(cart, true);
    return true;
}
async function removeCartItem(id, silent = false) {
    selectedCartIds.delete(String(id));
    const nextCart = getCart().filter(x => String(x.id) !== String(id));
    setCartLocal(nextCart);
    if (!silent) showToast('Đã xóa sản phẩm khỏi giỏ hàng', '#b91c1c');
    document.dispatchEvent(new CustomEvent('cart:changed'));
    await syncCartToApi(nextCart, true);
}
async function clearCart() {
    selectedCartIds = new Set();
    setCartLocal([]);
    document.dispatchEvent(new CustomEvent('cart:changed'));
    await syncCartToApi([], true);
}

function clearAuthState() {
    localStorage.removeItem('lyn_logged_in');
    localStorage.removeItem('lyn_current_phone');
    localStorage.removeItem('lyn_user_profile');
    localStorage.removeItem('lyn_user_role');
    localStorage.removeItem('lyn_auth_token');
}
function forceLogoutToIndex(message = 'Tài khoản của bạn đã bị khóa.') {
    sessionStorage.setItem('lyn_forced_logout_message', message);
    clearAuthState();
    location.href = '/index.html';
}
function bootstrapFreshSession() {
    try {
        if (!sessionStorage.getItem('lyn_session_bootstrapped')) {
            clearAuthState();
            sessionStorage.setItem('lyn_session_bootstrapped', '1');
        }
    } catch { }
}
bootstrapFreshSession();
function setLoggedIn(val) { localStorage.setItem('lyn_logged_in', val ? '1' : '0'); }
function isLoggedIn() { return localStorage.getItem('lyn_logged_in') === '1' && !!getCurrentPhone(); }
function getCurrentPhone() { return localStorage.getItem('lyn_current_phone') || ''; }
function setCurrentPhone(phone) { if (phone) localStorage.setItem('lyn_current_phone', phone); else localStorage.removeItem('lyn_current_phone'); }
function getUserProfile() { try { return JSON.parse(localStorage.getItem('lyn_user_profile') || '{}'); } catch { return {}; } }
function setUserProfile(profile) { localStorage.setItem('lyn_user_profile', JSON.stringify(profile || {})); }
function setUserRole(role) { if (role) localStorage.setItem('lyn_user_role', role); else localStorage.removeItem('lyn_user_role'); }
function setAuthToken(token) { if (token) localStorage.setItem('lyn_auth_token', token); else localStorage.removeItem('lyn_auth_token'); }
function getAuthTokenLocal() { return localStorage.getItem('lyn_auth_token') || ''; }
function getUserRole() { return localStorage.getItem('lyn_user_role') || getUserProfile().role || 'KhachHang'; }
function isAdminUser() { return String(getUserRole()).toLowerCase() === 'admin'; }
function getDisplayName() { const p = getUserProfile(); return p.fullName || p.phone || (isAdminUser() ? 'Admin' : 'Khách hàng'); }

let sessionLockCheckTimer = null;
async function verifyCurrentSessionLock(silent = true) {
    if (!isLoggedIn()) return { isLocked: false };
    try {
        const params = new URLSearchParams();
        const phone = getCurrentPhone();
        const profile = getUserProfile();
        if (phone) params.set('phone', phone);
        if (profile?.phone) params.set('username', profile.phone);
        params.set('role', getUserRole());
        const result = await getSessionStatusApi(params.toString());
        if (result?.isLocked) {
            forceLogoutToIndex(result.reason ? `Tài khoản đã bị khóa. Lý do: ${result.reason}` : 'Tài khoản của bạn đã bị khóa.');
            return result;
        }
        return result || { isLocked: false };
    } catch (e) {
        if (!silent) console.error(e);
        return { isLocked: false };
    }
}
function startSessionLockWatcher() {
    if (sessionLockCheckTimer) clearInterval(sessionLockCheckTimer);
    if (!isLoggedIn()) return;
    sessionLockCheckTimer = setInterval(() => { verifyCurrentSessionLock(true); }, 15000);
}
async function getResolvedUserProfile() {
    const local = getUserProfile();
    const phone = getCurrentPhone() || local.phone;
    if (!phone) return local;
    try {
        const profile = await getUserApi(phone);
        const normalized = { fullName: profile.fullName, phone: profile.phone, email: profile.email, address: profile.address, maKH: profile.maKH };
        setUserProfile(normalized);
        if (profile.phone && profile.phone !== phone) setCurrentPhone(profile.phone);
        return normalized;
    } catch {
        return local;
    }
}

function getSelectedCheckoutIds() { try { return JSON.parse(localStorage.getItem('lyn_checkout_selected') || '[]'); } catch { return []; } }
function setSelectedCheckoutIds(ids) { localStorage.setItem('lyn_checkout_selected', JSON.stringify(ids || [])); }
function getBuyNowState() { try { return JSON.parse(localStorage.getItem('lyn_buy_now_item') || 'null'); } catch { return null; } }
function setBuyNowState(item) { if (item) localStorage.setItem('lyn_buy_now_item', JSON.stringify(item)); else localStorage.removeItem('lyn_buy_now_item'); }
function clearBuyNowState() { localStorage.removeItem('lyn_buy_now_item'); }
function getCheckoutItems() {
    const params = new URLSearchParams(location.search);
    const buyNowMode = params.get('buyNow') === '1';
    const buyNowId = buyNowMode ? params.get('id') : '';
    const savedSelectedIds = getSelectedCheckoutIds();
    const selectedIds = new Set(buyNowId ? [String(buyNowId)] : (savedSelectedIds.length ? savedSelectedIds : getCart().map(item => String(item.id))));
    const items = getCart().map(item => { const p = findProduct(item.id); return p && selectedIds.has(String(item.id)) ? { ...p, qty: Number(item.qty || 0) } : null; }).filter(Boolean);
    if (items.length)
        return items;
    if (buyNowMode) {
        const pending = getBuyNowState();
        if (pending && String(pending.id) === String(buyNowId))
            return [{ ...pending, qty: Number(pending.qty || 1) }];
    } return items;
}

function normalizeOrder(raw) {
    return {
        id: raw.id,
        code: raw.code,
        createdAt: raw.createdAt,
        createdAtText: raw.createdAtText,
        receiver: raw.receiver,
        phone: raw.phone,
        address: raw.address,
        payment: raw.payment,
        deliveryLabel: raw.deliveryLabel,
        note: raw.note,
        items: raw.items || [],
        total: Number(raw.total || 0),
        subtotal: Number(raw.subtotal || 0),
        shippingFee: Number(raw.shippingFee || 0),
        discountAmount: Number(raw.discountAmount || 0),
        appliedPromoCode: raw.appliedPromoCode || '',
        qrCodeUrl: raw.qrCodeUrl || '',
        qrTransferContent: raw.qrTransferContent || '',
        qrBankName: raw.qrBankName || '',
        qrBankAccount: raw.qrBankAccount || '',
        qrAccountName: raw.qrAccountName || '',
        qrExpiresAt: raw.qrExpiresAt || '',
        qrRemainingSeconds: Number(raw.qrRemainingSeconds || 0),
        qrExpired: !!raw.qrExpired,
        isPaid: !!raw.isPaid,
        cancelReason: raw.cancelReason || '',
        status: raw.status || 'Chờ xác nhận',
        statusText: raw.statusText || 'Đang xử lý',
        canCancel: !!raw.canCancel
    };
}
function saveOrder(order) { localStorage.setItem('lyn_last_order', JSON.stringify(order)); document.dispatchEvent(new CustomEvent('orders:changed')); }
function getLastOrder() { try { const x = JSON.parse(localStorage.getItem('lyn_last_order') || 'null'); return x ? normalizeOrder(x) : null; } catch { return null; } }
async function getOrders() { const phone = getCurrentPhone(); if (!phone) return []; try { const data = await getOrdersByPhoneApi(phone); return (data || []).map(normalizeOrder); } catch { return []; } }
async function getOrderById(id) { if (!id) return null; const phone = getCurrentPhone(); if (!phone) return null; try { return normalizeOrder(await getOrderApi(id, phone)); } catch { return null; } }
function isOrderCancelable(order) { return !!order?.canCancel; }
function getOrderStatusLabel(order) { return order?.statusText || 'Đang xử lý'; }
function getOrderStatusClass(order) { return ['Đã hủy','Hết hạn thanh toán'].includes(order?.status) ? 'cancelled' : order?.status === 'Đã giao' ? 'completed' : order?.status === 'Đang giao' ? 'handover' : order?.status === 'Đã xác nhận' || order?.status === 'Đang chuẩn bị' ? 'confirmed' : 'preparing'; }
function getOrderStatusSteps(order) {
    const created = order?.createdAtText || '';
    const isQrPending = order?.status === 'Chờ thanh toán QR' && !order?.isPaid;
    const isConfirmed = ['Đã xác nhận','Đang chuẩn bị','Đang giao','Đã giao'].includes(order?.status);
    const isShipping = ['Đang giao','Đã giao'].includes(order?.status);
    const isDone = order?.status === 'Đã giao';
    const isCancelled = ['Đã hủy','Hết hạn thanh toán'].includes(order?.status);
    const first = { label: isQrPending ? 'Đơn hàng đang chờ thanh toán QR' : 'Đặt hàng thành công', time: created, detail: isQrPending ? 'Vui lòng quét mã QR và hoàn tất chuyển khoản trong 10 phút.' : 'Đơn hàng đã được ghi nhận.', st: 'done' };
    const confirmed = { label: 'Đã xác nhận / chuẩn bị', time: isConfirmed ? created : '', detail: 'Shop đang chuẩn bị đơn hàng.', st: isConfirmed ? 'done' : 'pending' };
    const shipping = { label: 'Đang giao hàng', time: isShipping ? created : '', detail: 'Đơn hàng đang được giao tới bạn.', st: isShipping ? 'done' : 'pending' };
    const done = { label: 'Giao hàng thành công', time: isDone ? created : '', detail: 'Đơn hàng đã giao hoàn tất.', st: isDone ? 'done' : 'pending' };
    const cancelled = { label: 'Đơn hàng đã hủy', time: isCancelled ? created : '', detail: order?.cancelReason || 'Đơn hàng đã bị hủy.', st: isCancelled ? 'done' : 'hidden' };
    return isCancelled ? [first, cancelled] : [first, confirmed, shipping, done];
}

function updateCartBadge() { const count = getCart().reduce((sum, item) => sum + Number(item.qty || 0), 0); document.querySelectorAll('#cart-cnt').forEach(el => { el.textContent = count; el.classList.toggle('show', count > 0); }); }

function normalizeCategory(item) {
    return {
        id: item.id ?? item.Id ?? '',
        name: item.name ?? item.Name ?? '',
        brands: item.brands ?? item.Brands ?? []
    };
}

function normalizeProduct(item) {
    return {
        id: item.id ?? item.Id ?? 0,
        name: item.name ?? item.Name ?? '',
        price: item.price ?? item.Price ?? 0,
        stock: item.stock ?? item.Stock ?? 0,
        img: item.img ?? item.Img ?? '/images/cantay.jpg',
        brand: item.brand ?? item.Brand ?? '',
        unit: item.unit ?? item.Unit ?? 'Sản phẩm',
        desc: item.desc ?? item.Desc ?? '',
        categoryId: item.categoryId ?? item.CategoryId ?? 'khac',
        categoryName: item.categoryName ?? item.CategoryName ?? ''
    };
}

async function loadCatalog(force = false) {
    if (catalogLoaded && !force) return;

    const [catsRaw, productsRaw] = await Promise.all([
        getCategoriesApi(),
        getProductsApi()
    ]);

    const cats = (catsRaw || []).map(normalizeCategory);
    const products = (productsRaw || []).map(normalizeProduct);

    console.log('CATS API:', cats);
    console.log('PRODUCTS API:', products);

    CATS = cats;
    PRODUCTS = products.reduce((acc, item) => {
        const key = item.categoryId || 'khac';
        if (!acc[key]) acc[key] = [];
        acc[key].push(item);
        return acc;
    }, {});
    allProducts = products;
    catalogLoaded = true;
}

document.addEventListener('DOMContentLoaded', async () => {
    const forcedLogoutMessage = sessionStorage.getItem('lyn_forced_logout_message');
    if (forcedLogoutMessage) {
        sessionStorage.removeItem('lyn_forced_logout_message');
        showToast(forcedLogoutMessage, '#b91c1c');
    }
    updateCartBadge();
    if (isLoggedIn()) {
        await verifyCurrentSessionLock(true);
        startSessionLockWatcher();
    }
    if (isServerCartEnabled()) await refreshCartFromApi(true);
    try { await loadCatalog(); document.dispatchEvent(new CustomEvent('catalog:loaded')); } catch (e) { console.error(e); showToast('Không tải được dữ liệu từ API', '#b91c1c'); }
});
