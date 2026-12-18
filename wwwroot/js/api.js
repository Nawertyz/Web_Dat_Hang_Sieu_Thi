const API_BASE = '/api/store';

function getAuthToken() { return localStorage.getItem('lyn_auth_token') || ''; }
function buildAuthHeaders(extra = {}) { const token = getAuthToken(); return token ? { Authorization: `Bearer ${token}`, ...extra } : extra; }

async function apiFetch(url, options = {}) {
    const method = (options.method || 'GET').toUpperCase();
    const isGet = method === 'GET';
    const finalUrl = isGet
        ? `${url}${url.includes('?') ? '&' : '?'}_ts=${Date.now()}`
        : url;

    const response = await fetch(finalUrl, {
        cache: 'no-store',
        headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            'Pragma': 'no-cache',
            'Expires': '0',
            ...buildAuthHeaders(options.headers || {})
        },
        method: options.method,
        body: options.body
    });

    const text = await response.text();
    let data;

    try { data = text ? JSON.parse(text) : null; } catch { data = text; }

    if (!response.ok) {
        let message = data?.message || '';
        if (!message && data?.errors && typeof data.errors === 'object') {
            const firstError = Object.values(data.errors).flat().find(Boolean);
            if (firstError) message = firstError;
        }
        if (!message && typeof data === 'string' && data.trim()) message = data.trim();
        throw new Error(message || 'Có lỗi xảy ra khi gọi API');
    }

    return data;
}

function getProductsApi(params = '') {
    return apiFetch(`${API_BASE}/products${params ? `?${params}` : ''}`);
}
function getProductApi(id) {
    return apiFetch(`${API_BASE}/products/${id}`);
}
function getCategoriesApi() {
    return apiFetch(`${API_BASE}/categories`);
}
function registerApi(payload) {
    return apiFetch(`${API_BASE}/auth/register`, { method: 'POST', body: JSON.stringify(payload) });
}
function loginApi(payload) {
    return apiFetch(`${API_BASE}/auth/login`, { method: 'POST', body: JSON.stringify(payload) });
}
function forgotPasswordApi(payload) {
    return apiFetch(`${API_BASE}/auth/forgot-password`, { method: 'POST', body: JSON.stringify(payload) });
}
function resetPasswordApi(payload) {
    return apiFetch(`${API_BASE}/auth/reset-password`, { method: 'POST', body: JSON.stringify(payload) });
}
function getUserApi(phone) {
    return apiFetch(`${API_BASE}/users/${encodeURIComponent(phone)}`);
}
function updateUserApi(phone, payload) {
    return apiFetch(`${API_BASE}/users/${encodeURIComponent(phone)}`, { method: 'PUT', body: JSON.stringify(payload) });
}
function createOrderApi(payload, idempotencyKey = '') {
    return apiFetch(`${API_BASE}/orders`, { method: 'POST', headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}, body: JSON.stringify(payload) });
}
function validatePromotionApi(payload) {
    return apiFetch(`${API_BASE}/promotions/validate`, { method: 'POST', body: JSON.stringify(payload) });
}

function getAvailablePromotionsApi(orderAmount, phone = "") {
    const url = `${API_BASE}/promotions/available?orderAmount=${encodeURIComponent(orderAmount)}${phone ? `&phone=${encodeURIComponent(phone)}` : ""}`;
    return apiFetch(url);
}
function getOrderApi(id, phone = '') {
    const query = phone ? `?phone=${encodeURIComponent(phone)}` : '';
    return apiFetch(`${API_BASE}/orders/${id}${query}`);
}
function getOrderPaymentQrApi(id) {
    return apiFetch(`${API_BASE}/orders/${id}/payment-qr`);
}
function getOrderPaymentStatusApi(id) {
    return apiFetch(`${API_BASE}/orders/${id}/payment-status`);
}
function confirmQrOrderApi(id) {
    return apiFetch(`${API_BASE}/orders/${id}/confirm-qr`, { method: 'POST' });
}
function getOrdersByPhoneApi(phone) {
    return apiFetch(`${API_BASE}/orders/by-phone/${encodeURIComponent(phone)}`);
}
function cancelOrderApi(id, payload) {
    const phone = typeof getCurrentPhone === 'function' ? getCurrentPhone() : '';
    const query = phone ? `?phone=${encodeURIComponent(phone)}` : '';
    return apiFetch(`${API_BASE}/orders/${id}/cancel${query}`, { method: 'POST', body: JSON.stringify(payload || {}) });
}
function getCartApi(phone) {
    return apiFetch(`${API_BASE}/cart/${encodeURIComponent(phone)}`);
}
function replaceCartApi(phone, payload) {
    return apiFetch(`${API_BASE}/cart/${encodeURIComponent(phone)}`, { method: 'PUT', body: JSON.stringify(payload) });
}
function addCartItemApi(phone, payload) {
    return apiFetch(`${API_BASE}/cart/${encodeURIComponent(phone)}/items`, { method: 'POST', body: JSON.stringify(payload) });
}
function updateCartItemApi(phone, productId, payload) {
    return apiFetch(`${API_BASE}/cart/${encodeURIComponent(phone)}/items/${encodeURIComponent(productId)}`, { method: 'PUT', body: JSON.stringify(payload) });
}
function deleteCartItemApi(phone, productId) {
    return apiFetch(`${API_BASE}/cart/${encodeURIComponent(phone)}/items/${encodeURIComponent(productId)}`, { method: 'DELETE' });
}
function clearCartApi(phone) {
    return apiFetch(`${API_BASE}/cart/${encodeURIComponent(phone)}`, { method: 'DELETE' });
}

const ADMIN_API_BASE = '/api/admin';
function getAdminProductsApi(params = '') { return apiFetch(`${ADMIN_API_BASE}/products${params ? `?${params}` : ''}`); }
function getAdminCategoriesApi() { return apiFetch(`${ADMIN_API_BASE}/categories`); }
function getAdminSuppliersApi() { return apiFetch(`${ADMIN_API_BASE}/suppliers`); }
function createAdminProductApi(payload) { return apiFetch(`${ADMIN_API_BASE}/products`, { method: 'POST', body: JSON.stringify(payload) }); }
function updateAdminProductApi(id, payload) { return apiFetch(`${ADMIN_API_BASE}/products/${id}`, { method: 'PUT', body: JSON.stringify(payload) }); }
function deleteAdminProductApi(id) { return apiFetch(`${ADMIN_API_BASE}/products/${id}`, { method: 'DELETE' }); }
function getAdminOrdersApi(params = '') { return apiFetch(`${ADMIN_API_BASE}/orders${params ? `?${params}` : ''}`); }
function getAdminOrderDetailApi(id) { return apiFetch(`${ADMIN_API_BASE}/orders/${id}`); }
function updateAdminOrderStatusApi(id, payload) { return apiFetch(`${ADMIN_API_BASE}/orders/${id}/status`, { method: 'PUT', body: JSON.stringify(payload) }); }
function cancelAdminOrderApi(id, payload) { return apiFetch(`${ADMIN_API_BASE}/orders/${id}/cancel`, { method: 'POST', body: JSON.stringify(payload || {}) }); }
function getAdminCustomersApi(params = '') { return apiFetch(`${ADMIN_API_BASE}/customers${params ? `?${params}` : ''}`); }
function getAdminCustomerDetailApi(id) { return apiFetch(`${ADMIN_API_BASE}/customers/${id}`); }
function updateAdminCustomerApi(id, payload) { return apiFetch(`${ADMIN_API_BASE}/customers/${id}`, { method: 'PUT', body: JSON.stringify(payload) }); }
function updateAdminCustomerLockApi(id, payload) { return apiFetch(`${ADMIN_API_BASE}/customers/${id}/lock`, { method: 'PUT', body: JSON.stringify(payload) }); }
function getAdminEmployeesApi() { return apiFetch(`${ADMIN_API_BASE}/employees`); }
function createAdminEmployeeApi(payload) { return apiFetch(`${ADMIN_API_BASE}/employees`, { method: 'POST', body: JSON.stringify(payload) }); }
function updateAdminEmployeeApi(id, payload) { return apiFetch(`${ADMIN_API_BASE}/employees/${id}`, { method: 'PUT', body: JSON.stringify(payload) }); }
function deleteAdminEmployeeApi(id) { return apiFetch(`${ADMIN_API_BASE}/employees/${id}`, { method: 'DELETE' }); }
function updateAdminEmployeePermissionsApi(id, payload) { return apiFetch(`${ADMIN_API_BASE}/employees/${id}/permissions`, { method: 'PUT', body: JSON.stringify(payload) }); }
function changeAdminPasswordApi(payload) { return apiFetch(`${ADMIN_API_BASE}/admin-password`, { method: 'PUT', body: JSON.stringify(payload) }); }
function getAdminReportsApi(params = '') { return apiFetch(`${ADMIN_API_BASE}/reports${params ? `?${params}` : ''}`); }

function getSessionStatusApi(params = '') { return apiFetch(`${API_BASE}/auth/session-status${params ? `?${params}` : ''}`); }
