(function () {
  function getProfile() {
    try { return JSON.parse(localStorage.getItem('lyn_user_profile') || '{}'); } catch { return {}; }
  }
  function getRole() {
    return localStorage.getItem('lyn_user_role') || getProfile().role || '';
  }
  function isLoggedIn() {
    return localStorage.getItem('lyn_logged_in') === '1';
  }
  function isAdminRole(role) {
    return String(role || '').toLowerCase() === 'admin';
  }
  function isStaffRole(role) {
    const r = String(role || '').toLowerCase();
    return r === 'nhanvien' || r === 'nhân viên' || r === 'employee' || r === 'staff';
  }
  function logout() {
    localStorage.removeItem('lyn_logged_in');
    localStorage.removeItem('lyn_current_phone');
    localStorage.removeItem('lyn_user_profile');
    localStorage.removeItem('lyn_user_role');
    localStorage.removeItem('lyn_auth_token');
    location.href = '/login.html';
  }
  const token = localStorage.getItem('lyn_auth_token') || '';
  const role = getRole();
  const isAdmin = isAdminRole(role);
  const isStaff = isStaffRole(role);
  // Cho phép vào trang admin nếu đã có token hợp lệ và role là Admin/NhanVien.
  // Không phụ thuộc cứng vào lyn_logged_in để tránh trường hợp vừa đăng nhập xong bị đá về trang login.
  if (!token || (!isAdmin && !isStaff)) {
    location.href = '/login.html?next=/admin/index.html';
    return;
  }
  window.lynAdminAccess = { role, isAdmin, isStaff, isReadOnly: isStaff, logout };
  document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('.user-info').forEach(el => el.textContent = isStaff ? 'Hello Nhân viên' : 'Hello Admin');
    document.querySelectorAll('.header-icons').forEach(el => {
      if (el.textContent.trim().toLowerCase().includes('admin')) {
        el.innerHTML = `<i class="fas fa-sign-out-alt"></i>${isStaff ? 'Nhân viên' : 'Đăng xuất'}`;
        el.href = '#';
        el.addEventListener('click', function (e) { e.preventDefault(); logout(); });
      }
    });
    if (isStaff) {
      const restrictedPages = ['/admin/reports.html', '/admin/employees.html'];
      const currentPath = location.pathname.toLowerCase();
      if (restrictedPages.some(x => currentPath.endsWith(x))) {
        alert('Tài khoản nhân viên không được truy cập mục Báo cáo - Thống kê và Quản lý Nhân viên.');
        location.href = '/admin/index.html';
        return;
      }

      document.body.classList.add('staff-readonly');
      document.querySelectorAll('a[href="reports.html"], a[href="employees.html"]').forEach(el => el.remove());

      const note = document.createElement('div');
      note.style.cssText = 'background:#fff3cd;color:#856404;border:1px solid #ffe69c;padding:10px 14px;margin:12px;border-radius:6px;font-size:13px;';
      note.textContent = 'Bạn đang đăng nhập bằng tài khoản nhân viên: chỉ được xem và tìm kiếm, không được thêm, sửa, xóa hoặc cập nhật. Các mục Báo cáo - Thống kê và Quản lý Nhân viên chỉ dành cho admin.';
      const target = document.querySelector('.main-content, .content-wrapper, .container-fluid');
      if (target) target.prepend(note);
    }
  });
  window.adminLogout = logout;
})();
