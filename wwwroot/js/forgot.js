async function submitForgotPassword() {
    const phone = document.getElementById('forgot-phone').value.trim();
    const password = document.getElementById('forgot-password').value || '';
    const confirmPassword = document.getElementById('forgot-password-confirm').value || '';
    clearFormErrors(['forgot-phone','forgot-password','forgot-password-confirm']);
    let ok = true;
    if (!validatePhone(phone)) { setFieldError('forgot-phone', 'Số điện thoại không hợp lệ'); ok = false; }
    if (!validatePassword(password)) { setFieldError('forgot-password', 'Mật khẩu tối thiểu 6 ký tự'); ok = false; }
    if (confirmPassword !== password) { setFieldError('forgot-password-confirm', 'Mật khẩu nhập lại chưa khớp'); ok = false; }
    if (!ok) return;
    try {
        await resetPasswordApi({ phone, password });
        showToast('Cập nhật mật khẩu thành công', '#00853e');
        setTimeout(() => { location.href = '/login.html'; }, 400);
    } catch (e) {
        setFieldError('forgot-phone', e.message || 'Không cập nhật được mật khẩu');
    }
}
document.addEventListener('DOMContentLoaded', () => { if (page !== 'forgot') return; document.getElementById('forgot-submit-btn').addEventListener('click', submitForgotPassword); });
