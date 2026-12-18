async function submitRegister() {
    const fullName = document.getElementById('register-name').value.trim();
    const phone = document.getElementById('register-phone').value.trim();
    const email = document.getElementById('register-email').value.trim();
    const password = document.getElementById('register-password').value || '';
    const confirmPassword = document.getElementById('register-confirm').value || '';
    clearFormErrors(['register-name','register-phone','register-email','register-password','register-confirm']);
    let ok = true;
    if (fullName.length < 2) { setFieldError('register-name', 'Vui lòng nhập họ tên'); ok = false; }
    if (!validatePhone(phone)) { setFieldError('register-phone', 'Số điện thoại không hợp lệ'); ok = false; }
    if (!validateEmail(email)) { setFieldError('register-email', 'Email không hợp lệ'); ok = false; }
    if (!validatePassword(password)) { setFieldError('register-password', 'Mật khẩu tối thiểu 6 ký tự'); ok = false; }
    if (confirmPassword !== password) { setFieldError('register-confirm', 'Mật khẩu nhập lại chưa khớp'); ok = false; }
    if (!ok) return;
    try {
        const profile = await registerApi({ fullName, phone, email, password });
        setUserProfile({ fullName: profile.fullName, phone: profile.phone, email: profile.email, address: profile.address, maKH: profile.maKH, role: profile.role || 'KhachHang' });
        setAuthToken(profile.token);
        setUserRole(profile.role || 'KhachHang');
        setCurrentPhone(profile.phone); setLoggedIn(true); await syncCartAfterAuth(); showToast('Tạo tài khoản thành công', '#2E7D4F');
        setTimeout(() => { location.href = '/index.html'; }, 250);
    } catch (e) {
        const msg = e.message || 'Đăng ký thất bại';
        if (msg.toLowerCase().includes('email')) setFieldError('register-email', msg); else setFieldError('register-phone', msg);
    }
}
document.addEventListener('DOMContentLoaded', () => { if (page !== 'register') return; document.getElementById('register-submit-btn').addEventListener('click', submitRegister); });
