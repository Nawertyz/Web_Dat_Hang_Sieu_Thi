function renderLoginDefaults() {
    const phoneInput = document.getElementById('login-phone');
    const passInput = document.getElementById('login-password');
    if (phoneInput) phoneInput.value = '';
    if (passInput) passInput.value = '';
    clearFormErrors(['login-phone', 'login-password']);
}

async function submitLogin() {
    const phoneInput = document.getElementById('login-phone');
    const passInput = document.getElementById('login-password');
    const phone = (phoneInput?.value || '').trim();
    const password = passInput?.value || '';
    const isAdminAttempt = phone.toLowerCase() === 'admin';

    clearFormErrors(['login-phone', 'login-password']);

    if (isAdminAttempt) {
        if (!password || password.length < 6) {
            setFieldError('login-password', 'Mật khẩu admin tối thiểu 6 ký tự');
            return;
        }
        try {
            const profile = await loginApi({ phone: 'admin', password });
            setUserProfile({
                fullName: profile.fullName || 'Admin',
                phone: 'admin',
                email: profile.email || 'admin@lynmart.local',
                address: profile.address || '',
                maKH: profile.maKH || null,
                role: 'Admin',
                isAdmin: true
            });
            setUserRole('Admin');
            setAuthToken(profile.token || '');
            setCurrentPhone('admin');
            setLoggedIn(true);
            showToast('Đăng nhập admin thành công', '#2E7D4F');
            setTimeout(() => { location.href = '/admin/index.html'; }, 150);
            return;
        } catch (e) {
            setFieldError('login-password', e.message || 'Sai tài khoản admin hoặc mật khẩu admin');
            return;
        }
    }

    let ok = true;
    if (!validatePhone(phone)) {
        setFieldError('login-phone', 'Nhập số điện thoại hoặc gõ admin để vào trang quản trị');
        ok = false;
    }
    if (!validatePassword(password)) {
        setFieldError('login-password', 'Mật khẩu tối thiểu 6 ký tự');
        ok = false;
    }
    if (!ok) return;

    try {
        const profile = await loginApi({ phone, password });
        setUserProfile({
            fullName: profile.fullName,
            phone: profile.phone,
            email: profile.email,
            address: profile.address,
            maKH: profile.maKH,
            role: profile.role,
            isAdmin: !!profile.isAdmin
        });
        const resolvedRole = profile.role || (profile.isAdmin ? 'Admin' : 'Customer');
        setUserRole(resolvedRole);
        setAuthToken(profile.token || '');
        setCurrentPhone(profile.phone || phone);
        setLoggedIn(true);
        if (!profile.isAdmin && resolvedRole !== 'NhanVien') await syncCartAfterAuth();
        showToast(resolvedRole === 'NhanVien' ? 'Đăng nhập nhân viên thành công' : 'Đăng nhập thành công', '#2E7D4F');
        const nextParam = new URLSearchParams(location.search).get('next');
        const next = resolvedRole === 'NhanVien'
            ? '/admin/index.html'
            : (nextParam || profile.redirectUrl || '/index.html');
        setTimeout(() => { location.href = next; }, 250);
    } catch (e) {
        const msg = e.message || 'Đăng nhập thất bại';
        if (msg.toLowerCase().includes('sdt')) setFieldError('login-phone', msg);
        else setFieldError('login-password', msg);
    }
}

document.addEventListener('DOMContentLoaded', () => {
    if (page !== 'login') return;
    renderLoginDefaults();

    const phoneInput = document.getElementById('login-phone');
    const passInput = document.getElementById('login-password');
    const submitBtn = document.getElementById('login-submit-btn');
    const forgotLink = document.getElementById('forgot-link');

    if (phoneInput) phoneInput.addEventListener('input', () => setFieldError('login-phone', ''));
    if (passInput) {
        passInput.addEventListener('input', () => setFieldError('login-password', ''));
        passInput.addEventListener('keydown', e => {
            if (e.key === 'Enter') submitLogin();
        });
    }
    if (submitBtn) submitBtn.addEventListener('click', submitLogin);
    if (forgotLink) forgotLink.addEventListener('click', e => {
        e.preventDefault();
        location.href = '/forgot.html';
    });
});
