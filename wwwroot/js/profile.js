function requireLoginForProfile() { if (!isLoggedIn()) { location.href = '/login.html?next=' + encodeURIComponent('/profile.html'); return false; } return true; }
async function renderProfilePage() {
    if (!requireLoginForProfile()) return;
    const p = await getResolvedUserProfile();
    document.getElementById('profile-name').value = p.fullName || '';
    document.getElementById('profile-phone').value = p.phone || '';
    document.getElementById('profile-email').value = p.email || '';
    document.getElementById('profile-password').value = '';
    const current = document.getElementById('profile-current-password');
    if (current) current.value = '';
}
async function submitProfileUpdate() {
    if (!requireLoginForProfile()) return;
    const fullName = document.getElementById('profile-name').value.trim();
    const phone = document.getElementById('profile-phone').value.trim();
    const email = document.getElementById('profile-email').value.trim();
    const password = document.getElementById('profile-password').value || '';
    const currentPassword = document.getElementById('profile-current-password')?.value || '';
    clearFormErrors(['profile-name','profile-phone','profile-email','profile-password','profile-current-password']);
    let ok = true;
    if (fullName && fullName.length < 2) { setFieldError('profile-name', 'Họ tên tối thiểu 2 ký tự'); ok = false; }
    if (phone && !validatePhone(phone)) { setFieldError('profile-phone', 'Số điện thoại không hợp lệ'); ok = false; }
    if (email && !validateEmail(email)) { setFieldError('profile-email', 'Email không hợp lệ'); ok = false; }
    if (password && !validatePassword(password)) { setFieldError('profile-password', 'Mật khẩu tối thiểu 6 ký tự'); ok = false; }
    if (password && !currentPassword) { setFieldError('profile-current-password', 'Nhập mật khẩu hiện tại để đổi mật khẩu'); ok = false; }
    if (!ok) return;
    try {
        const currentPhone = getCurrentPhone();
        const currentProfile = await getResolvedUserProfile();
        const profile = await updateUserApi(currentPhone, { fullName, phone, email, password, currentPassword, address: currentProfile.address || '' });
        setUserProfile({ fullName: profile.fullName, phone: profile.phone, email: profile.email, address: profile.address, maKH: profile.maKH });
        if (profile.token) setAuthToken(profile.token);
        setCurrentPhone(profile.phone); renderHeaderState(); await renderProfilePage(); showToast('Đã cập nhật thông tin', '#2E7D4F');
    } catch (e) {
        const msg = e.message || 'Cập nhật thất bại';
        if (msg.toLowerCase().includes('mật khẩu')) setFieldError('profile-current-password', msg);
        else if (msg.toLowerCase().includes('email')) setFieldError('profile-email', msg);
        else if (msg.toLowerCase().includes('họ tên')) setFieldError('profile-name', msg);
        else setFieldError('profile-phone', msg);
    }
}
document.addEventListener('DOMContentLoaded', () => { if (page !== 'profile') return; renderProfilePage(); document.getElementById('profile-submit-btn').addEventListener('click', submitProfileUpdate); });
