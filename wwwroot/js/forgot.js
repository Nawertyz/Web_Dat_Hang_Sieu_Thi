/**
 * Password reset in two steps: request a 6-digit code by email, then set a new password with it.
 * The server answers the same way whether or not the phone is registered (no account enumeration).
 */
async function sendForgotCode() {
    const phone = document.getElementById('forgot-phone').value.trim();
    const btn = document.getElementById('forgot-send-code-btn');
    clearFormErrors(['forgot-phone']);
    if (!validatePhone(phone)) { setFieldError('forgot-phone', 'Số điện thoại không hợp lệ'); return; }
    btn.disabled = true;
    try {
        const res = await forgotPasswordApi({ phone });
        document.getElementById('forgot-send-hint').textContent = res.message;
        document.getElementById('forgot-code').focus();
        // Prevents request floods; the server also limits codes per hour.
        let left = 60;
        const timer = setInterval(() => {
            left -= 1;
            btn.textContent = left > 0 ? `Gửi lại mã (${left}s)` : 'Gửi lại mã';
            if (left <= 0) { clearInterval(timer); btn.disabled = false; }
        }, 1000);
    } catch (e) {
        btn.disabled = false;
        setFieldError('forgot-phone', e.message || 'Không gửi được mã');
    }
}

async function submitForgotPassword() {
    const phone = document.getElementById('forgot-phone').value.trim();
    const code = document.getElementById('forgot-code').value.trim();
    const password = document.getElementById('forgot-password').value || '';
    const confirmPassword = document.getElementById('forgot-password-confirm').value || '';
    const ids = ['forgot-phone', 'forgot-code', 'forgot-password', 'forgot-password-confirm'];
    clearFormErrors(ids);
    let ok = true;
    if (!validatePhone(phone)) { setFieldError('forgot-phone', 'Số điện thoại không hợp lệ'); ok = false; }
    if (!/^\d{6}$/.test(code)) { setFieldError('forgot-code', 'Nhập mã 6 chữ số đã gửi qua email'); ok = false; }
    if (!validatePassword(password)) { setFieldError('forgot-password', 'Mật khẩu tối thiểu 6 ký tự'); ok = false; }
    if (confirmPassword !== password) { setFieldError('forgot-password-confirm', 'Mật khẩu nhập lại chưa khớp'); ok = false; }
    if (!ok) return;
    const btn = document.getElementById('forgot-submit-btn');
    btn.disabled = true;
    try {
        await resetPasswordApi({ phone, code, password });
        showToast('Cập nhật mật khẩu thành công', '#2E7D4F');
        setTimeout(() => { location.href = '/login.html'; }, 600);
    } catch (e) {
        btn.disabled = false;
        setFieldError('forgot-code', e.message || 'Không cập nhật được mật khẩu');
    }
}

document.addEventListener('DOMContentLoaded', () => {
    if (page !== 'forgot') return;
    document.getElementById('forgot-send-code-btn').addEventListener('click', sendForgotCode);
    document.getElementById('forgot-submit-btn').addEventListener('click', submitForgotPassword);
});
