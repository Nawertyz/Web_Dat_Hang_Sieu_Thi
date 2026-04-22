(function(){
  const money = v => `đ${Number(v || 0).toLocaleString('vi-VN')}`;
  const qs = s => document.querySelector(s);
  const qsa = s => [...document.querySelectorAll(s)];
  const fmtDate = x => { const d = new Date(x); return isNaN(d) ? '' : d.toLocaleDateString('vi-VN'); };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  let adminState = { products: [], categories: [], suppliers: [], orders: [], orderDetail: null, customers: [], customerDetail: null, employees: [], report: null, selectedEmployeeId: null };

  const adminAccess = window.lynAdminAccess || {};
  const isReadOnlyStaff = !!adminAccess.isReadOnly;
  function blockReadOnlyAction(){ showMsg('Tài khoản nhân viên chỉ được xem và tìm kiếm.'); }
  function applyReadOnlyUI(){
    if(!isReadOnlyStaff) return;
    qsa('.btn-add, .btn-update, .btn-cancel, .link-edit, .link-delete, .edit-emp, .delete-emp').forEach(el => {
      el.style.pointerEvents = 'none';
      el.style.opacity = '0.5';
      el.style.cursor = 'not-allowed';
    });
    qsa('.permission-table input:not([disabled]), .password-form input').forEach(el => {
      el.disabled = true;
      el.style.cursor = 'not-allowed';
    });
  }

  function getStatusBadge(status){ return status === 'Hết hàng' ? '<span class="badge-status bg-het-hang">Hết hàng</span>' : '<span class="badge-status bg-con-hang">Còn hàng</span>'; }
  function showMsg(msg){ alert(msg); }

  function ensureBusyOverlay(){
    let el = document.getElementById('admin-busy-overlay');
    if(el) return el;
    el = document.createElement('div');
    el.id = 'admin-busy-overlay';
    el.style.cssText = 'position:fixed;inset:0;background:rgba(255,255,255,.75);display:none;align-items:center;justify-content:center;z-index:99999';
    el.innerHTML = '<div style="background:#fff;padding:18px 22px;border-radius:14px;box-shadow:0 10px 30px rgba(0,0,0,.12);font-weight:700;color:#0f766e">Đang cập nhật trạng thái đơn hàng...</div>';
    document.body.appendChild(el);
    return el;
  }
  function setBusy(message='Đang xử lý...'){
    const el = ensureBusyOverlay();
    el.querySelector('div').textContent = message;
    el.style.display = 'flex';
  }
  function clearBusy(){ const el = document.getElementById('admin-busy-overlay'); if(el) el.style.display = 'none'; }
  function setText(el, text){ if(el) el.textContent = text; }

  async function initProducts(){
    const [cats, sups] = await Promise.all([getAdminCategoriesApi(), getAdminSuppliersApi()]);
    adminState.categories = cats; adminState.suppliers = sups;
    const selects = qsa('.filter-bar select');
    if (selects[0]) selects[0].innerHTML = '<option value="">-- Danh mục --</option>' + cats.map(x => `<option value="${x.maLoai}">${esc(x.tenLoai)}</option>`).join('');
    if (selects[1]) selects[1].innerHTML = '<option value="">-- Trạng thái --</option><option value="Còn hàng">Còn hàng</option><option value="Hết hàng">Hết hàng</option>';
    await loadProducts();
    qs('.btn-add')?.addEventListener('click', addProduct);
    qs('.btn-search')?.addEventListener('click', loadProducts);
  }
  async function loadProducts(){
    const q = encodeURIComponent(qs('.search-input')?.value || '');
    const selects = qsa('.filter-bar select');
    const categoryId = selects[0]?.value || '';
    const status = selects[1]?.value || '';
    const params = new URLSearchParams(); if(q) params.set('q', decodeURIComponent(q)); if(categoryId) params.set('categoryId', categoryId); if(status) params.set('status', status);
    adminState.products = await getAdminProductsApi(params.toString());
    const tbody = qs('table tbody');
    tbody.innerHTML = adminState.products.map(x => `<tr>
      <td class="text-id">#SP${x.maSP}</td><td>${esc(x.tenSP)}</td><td>${esc(x.tenLoai)}</td><td>${money(x.gia)}</td><td>${x.soLuongTon}</td><td>${getStatusBadge(x.trangThai)}</td>
      <td class="action-links"><a href="#" class="link-edit" data-id="${x.maSP}">Sửa</a> <a href="#" class="link-delete" data-id="${x.maSP}">Xóa</a></td></tr>`).join('');
    qsa('.link-edit').forEach(a => a.onclick = e => { e.preventDefault(); editProduct(Number(a.dataset.id)); });
    qsa('.link-delete').forEach(a => a.onclick = e => { e.preventDefault(); removeProduct(Number(a.dataset.id)); });
    setText(qs('.pagination-area span'), `${adminState.products.length} sản phẩm | Trang 1/1`);
    applyReadOnlyUI();
  }
  async function addProduct(){ if(isReadOnlyStaff) return blockReadOnlyAction();
    const tenSP = prompt('Tên sản phẩm:'); if(!tenSP) return;
    const gia = Number(prompt('Giá:', '10000')); if(!gia && gia !== 0) return;
    const soLuongTon = Number(prompt('Tồn kho:', '0')); if(Number.isNaN(soLuongTon)) return;
    const maLoai = Number(prompt('Mã loại:\n' + adminState.categories.map(x => `${x.maLoai} - ${x.tenLoai}`).join('\n'), adminState.categories[0]?.maLoai || 1));
    const maNCC = Number(prompt('Mã nhà cung cấp:\n' + adminState.suppliers.map(x => `${x.maNCC} - ${x.tenNCC}`).join('\n'), adminState.suppliers[0]?.maNCC || 1));
    const hinhAnh = prompt('Ảnh sản phẩm (URL hoặc tên file trong /images):', 'download (9).jpg'); if(!hinhAnh) return showMsg('Bạn cần nhập ảnh sản phẩm'); const moTa = prompt('Thông tin sản phẩm / mô tả:', '') || ''; await createAdminProductApi({ tenSP, gia, soLuongTon, maLoai, maNCC, moTa, trangThai: soLuongTon > 0 ? 'Còn hàng' : 'Hết hàng', hinhAnh });
    showMsg('Đã thêm sản phẩm'); await loadProducts();
  }
  async function editProduct(id){ if(isReadOnlyStaff) return blockReadOnlyAction();
    const item = adminState.products.find(x => x.maSP === id); if(!item) return;
    const tenSP = prompt('Sửa tên sản phẩm:', item.tenSP); if(!tenSP) return;
    const gia = Number(prompt('Sửa giá:', item.gia));
    const soLuongTon = Number(prompt('Sửa tồn kho:', item.soLuongTon));
    const maLoai = Number(prompt('Sửa mã loại:', item.maLoai));
    const maNCC = Number(prompt('Sửa mã nhà cung cấp:', item.maNCC));
    const hinhAnh = prompt('Sửa ảnh sản phẩm:', item.hinhAnh || ''); const moTa = prompt('Sửa thông tin sản phẩm / mô tả:', item.moTa || '') || item.moTa || ''; await updateAdminProductApi(id, { tenSP, gia, soLuongTon, maLoai, maNCC, moTa, trangThai: soLuongTon > 0 ? 'Còn hàng' : 'Hết hàng', hinhAnh: hinhAnh || item.hinhAnh });
    showMsg('Đã cập nhật sản phẩm'); await loadProducts();
  }
  async function removeProduct(id){ if(isReadOnlyStaff) return blockReadOnlyAction(); if(!confirm('Xóa sản phẩm này?')) return; await deleteAdminProductApi(id); showMsg('Đã xóa sản phẩm'); await loadProducts(); }

  async function initOrders(){
    qsa('.filter-bar button')[0]?.addEventListener('click', loadOrders);
    document.getElementById('order-status-filter')?.addEventListener('change', loadOrders);
    await loadOrders();
    qsa('.btn-action.btn-update')[0]?.addEventListener('click', updateOrderStatus);
    qsa('.btn-action.btn-cancel')[0]?.addEventListener('click', cancelOrder);
    qsa('.btn-action.btn-print')[0]?.addEventListener('click', () => window.print());
  }
  async function loadOrders(selectedId = null){
    const inputs = qsa('.filter-bar input');
    const statusFilter = document.getElementById('order-status-filter');
    const params = new URLSearchParams();
    if(inputs[0]?.value) params.set('q', inputs[0].value); if(statusFilter?.value) params.set('status', statusFilter.value); if(inputs[1]?.value) params.set('from', inputs[1].value); if(inputs[2]?.value) params.set('to', inputs[2].value);
    adminState.orders = await getAdminOrdersApi(params.toString());
    const tbody = qs('#admin-order-list');
    tbody.innerHTML = adminState.orders.map(x => `<tr><td class="text-id">${x.code}</td><td>${esc(x.customerName)}</td><td>${fmtDate(x.ngayDat)}</td><td>${money(x.tongTien)}</td><td>${esc(x.trangThai)}</td><td class="action-links"><a href="#" class="view-order" data-id="${x.maDH}">Xem</a></td></tr>`).join('');
    qsa('.view-order').forEach(a => a.onclick = e => { e.preventDefault(); selectOrder(Number(a.dataset.id)); });
    setText(qs('.pagination-area span'), `${adminState.orders.length} đơn hàng | Trang 1/1`);
    const targetId = selectedId && adminState.orders.some(x => x.maDH === selectedId) ? selectedId : adminState.orders[0]?.maDH;
    if(targetId) await selectOrder(targetId);
  }
  async function selectOrder(id){ adminState.orderDetail = await getAdminOrderDetailApi(id); renderOrderDetail(); }
  function renderOrderDetail(){ const d = adminState.orderDetail; if(!d) return; const box = qs('.detail-box');
    const left = box.querySelector('.detail-info'); left.innerHTML = `<strong>Khách hàng:</strong> ${esc(d.customerName)}<br><strong>SĐT:</strong> ${esc(d.phone)}<br><strong>Địa chỉ:</strong> ${esc(d.address)}<br><strong>Ghi chú:</strong> ${esc(d.note || 'Không có')}<br><strong>Thanh toán:</strong> ${esc(d.paymentMethod)}<br><strong>Trạng thái:</strong> ${esc(d.trangThai)}${d.lyDoHuy ? `<br><strong>Lý do hủy:</strong> ${esc(d.lyDoHuy)}` : ''}`;
    const tbody = box.querySelector('table tbody'); tbody.innerHTML = d.items.map(x => `<tr><td>${esc(x.tenSP)}</td><td>${money(x.donGia)}</td><td>${x.soLuong}</td><td>${money(x.thanhTien)}</td></tr>`).join('') + `<tr><td colspan="3" class="text-end fw-bold">Tổng tiền:</td><td class="fw-bold">${money(d.tongTien)}</td></tr>`;
    box.querySelector('h6').textContent = `Chi tiết đơn hàng ${d.code}`;
  }
  async function updateOrderStatus(){ if(isReadOnlyStaff) return blockReadOnlyAction(); const d = adminState.orderDetail; if(!d) return; const trangThai = (prompt('Nhập trạng thái mới:\nChờ xử lý / Đã xác nhận / Đang chuẩn bị / Đang giao / Hoàn thành / Hủy', d.trangThai) || '').trim(); if(!trangThai) return; await updateAdminOrderStatusApi(d.maDH, { trangThai }); if(adminState.orderDetail) adminState.orderDetail.trangThai = trangThai; const orderRow = adminState.orders.find(x => x.maDH === d.maDH); if(orderRow) orderRow.trangThai = trangThai; renderOrderDetail(); const currentId = d.maDH; await loadOrders(currentId); await selectOrder(currentId); showMsg('Đã cập nhật trạng thái'); }
  async function cancelOrder(){ if(isReadOnlyStaff) return blockReadOnlyAction(); const d = adminState.orderDetail; if(!d) return; const lyDoHuy = prompt('Nhập lý do hủy đơn:', d.lyDoHuy || 'Hết hàng'); if(lyDoHuy === null) return; try { setBusy('Đang hủy đơn hàng...'); await cancelAdminOrderApi(d.maDH, { lyDoHuy }); const currentId = d.maDH; await loadOrders(currentId); clearBusy(); showMsg('Đã hủy đơn'); } catch (e) { clearBusy(); showMsg(e?.message || 'Hủy đơn thất bại'); } }

  async function initCustomers(){
    qs('.search-bar button')?.addEventListener('click', loadCustomers);
    await loadCustomers();
    const btns = qsa('.detail-box .btn-action');
    btns[0]?.addEventListener('click', editCustomer);
    btns[1]?.addEventListener('click', () => lockCustomer(true));
    btns[2]?.addEventListener('click', () => lockCustomer(false));
    qsa('.tabs .tab-item')[1]?.addEventListener('click', renderCustomerOrders);
    qsa('.tabs .tab-item')[0]?.addEventListener('click', renderCustomerInfo);
  }
  async function loadCustomers(){
    const q = qs('.search-bar input')?.value || ''; const params = new URLSearchParams(); if(q) params.set('q', q);
    adminState.customers = await getAdminCustomersApi(params.toString());
    const tbody = qs('table tbody'); tbody.innerHTML = adminState.customers.map(x => `<tr><td class="text-id">KH${x.maKH}</td><td>${esc(x.tenKH)}</td><td>${esc(x.soDienThoai)}</td><td>${esc(x.email)}</td><td class="${x.isLocked ? 'text-danger':''}">${x.isLocked ? 'Bị khóa' : 'Hoạt động'}</td><td class="action-links"><a href="#" class="view-customer" data-id="${x.maKH}" style="color:#666">Xem</a></td></tr>`).join('');
    qsa('.view-customer').forEach(a => a.onclick = e => { e.preventDefault(); selectCustomer(Number(a.dataset.id)); });
    setText(qs('.pagination-area span'), `${adminState.customers.length} khách hàng | Trang 1/1`);
    if(adminState.customers[0]) await selectCustomer(adminState.customers[0].maKH);
    applyReadOnlyUI();
  }
  async function selectCustomer(id){ adminState.customerDetail = await getAdminCustomerDetailApi(id); renderCustomerInfo(); }
  function renderCustomerInfo(){ const d = adminState.customerDetail; if(!d) return; const right = qs('.detail-content .col-md-9'); right.innerHTML = `<div><span class="info-label">Họ tên:</span> ${esc(d.tenKH)}</div><div><span class="info-label">SĐT:</span> ${esc(d.soDienThoai)}</div><div><span class="info-label">Email:</span> ${esc(d.email)}</div><div><span class="info-label">Địa chỉ:</span> ${esc(d.diaChi)}</div><div><span class="info-label">Tổng tiền đã mua:</span> <strong>${money(d.tongTienDaMua)}</strong></div><div><span class="info-label">Trạng thái:</span> <strong>${d.isLocked ? 'Bị khóa' : 'Hoạt động'}</strong></div>${d.lockReason ? `<div><span class="info-label">Lý do khóa:</span> ${esc(d.lockReason)}</div>` : ''}`; }
  function renderCustomerOrders(){ const d = adminState.customerDetail; if(!d) return; const right = qs('.detail-content .col-md-9'); right.innerHTML = d.orders?.length ? d.orders.map(x => `<div style="padding:8px 0;border-bottom:1px solid #eee">Đơn #ORDER${x.maDH} - ${fmtDate(x.ngayDat)} - ${esc(x.trangThai)} - <strong>${money(x.tongTien)}</strong></div>`).join('') : '<div>Khách hàng chưa có đơn hàng.</div>'; }
  async function editCustomer(){ if(isReadOnlyStaff) return blockReadOnlyAction(); const d = adminState.customerDetail; if(!d) return; const tenKH = prompt('Họ tên:', d.tenKH); if(!tenKH) return; const soDienThoai = prompt('SĐT:', d.soDienThoai) || d.soDienThoai; const email = prompt('Email:', d.email) || d.email; const diaChi = prompt('Địa chỉ:', d.diaChi) || d.diaChi; await updateAdminCustomerApi(d.maKH, { tenKH, soDienThoai, email, diaChi }); showMsg('Đã cập nhật khách hàng'); await loadCustomers(); await selectCustomer(d.maKH); }
  async function lockCustomer(isLocked){ if(isReadOnlyStaff) return blockReadOnlyAction(); const d = adminState.customerDetail; if(!d) return; let reason = ''; if(isLocked){ reason = (prompt('Nhập lý do khóa tài khoản:', d.lockReason || '') || '').trim(); if(!reason) return showMsg('Phải nhập lý do khóa tài khoản'); } await updateAdminCustomerLockApi(d.maKH, { isLocked, reason }); showMsg(isLocked ? 'Đã khóa tài khoản và gửi email thông báo' : 'Đã mở khóa tài khoản'); await loadCustomers(); await selectCustomer(d.maKH); }

  async function initEmployees(){
    qs('.btn-add')?.addEventListener('click', addEmployee);
    qs('.btn-update')?.addEventListener('click', changeAdminPassword);
    await loadEmployees();
    qsa('.permission-table input:not([disabled])').forEach(i => i.addEventListener('change', savePermissions));
  }
  async function loadEmployees(){
    adminState.employees = await getAdminEmployeesApi();
    const tbody = qs('table tbody'); tbody.innerHTML = adminState.employees.map(x => `<tr><td class="text-start text-id">NV${x.maNV}</td><td class="text-start">${esc(x.tenNV)}</td><td>${esc(x.email)}</td><td>${esc(x.role)}</td><td>${x.isLocked ? 'Bị khóa':'Hoạt động'}</td><td class="action-links"><a href="#" class="edit-emp" data-id="${x.maNV}">Sửa</a> <a href="#" class="delete-emp" data-id="${x.maNV}">Xóa</a></td></tr>`).join('');
    qsa('.edit-emp').forEach(a => a.onclick = e => { e.preventDefault(); selectEmployee(Number(a.dataset.id), true); });
    qsa('.delete-emp').forEach(a => a.onclick = async e => { e.preventDefault(); if(isReadOnlyStaff) return blockReadOnlyAction(); if(confirm('Xóa nhân viên này?')){ await deleteAdminEmployeeApi(Number(a.dataset.id)); showMsg('Đã xóa nhân viên'); await loadEmployees(); } });
    setText(qs('.pagination-area span'), `${adminState.employees.length} tài khoản | Trang 1/1`);
    if(adminState.employees[0]) selectEmployee(adminState.employees[0].maNV, false);
    applyReadOnlyUI();
  }
  function selectEmployee(id, promptEdit){ const emp = adminState.employees.find(x => x.maNV === id); if(!emp) return; adminState.selectedEmployeeId = id; const checks = qsa('.permission-table input:not([disabled])'); const p = emp.permissions || {}; [p.canManageProducts, p.canManageOrders, p.canManageCustomers, p.canViewReports, p.canManageEmployees].forEach((v, idx) => { if(checks[idx]) checks[idx].checked = !!v; }); if(promptEdit) editEmployee(id); }
  async function addEmployee(){ if(isReadOnlyStaff) return blockReadOnlyAction(); const tenNV = prompt('Họ tên:'); if(!tenNV) return; const soDienThoai = prompt('SĐT:'); if(!soDienThoai) return; const email = prompt('Email:') || ''; const username = prompt('Tên đăng nhập:', soDienThoai) || soDienThoai; const password = prompt('Mật khẩu:', '123456') || '123456'; const role = prompt('Vai trò (Admin/NhanVien):', 'NhanVien') || 'NhanVien'; await createAdminEmployeeApi({ tenNV, soDienThoai, email, username, password, role }); showMsg('Đã thêm nhân viên'); await loadEmployees(); }
  async function editEmployee(id){ if(isReadOnlyStaff) return blockReadOnlyAction(); const emp = adminState.employees.find(x => x.maNV === id); if(!emp) return; const tenNV = prompt('Họ tên:', emp.tenNV); if(!tenNV) return; const soDienThoai = prompt('SĐT:', emp.soDienThoai) || emp.soDienThoai; const email = prompt('Email:', emp.email) || emp.email; const username = prompt('Tên đăng nhập:', emp.username || soDienThoai) || emp.username || soDienThoai; const password = prompt('Mật khẩu mới (để trống nếu giữ nguyên):', '') || ''; const role = prompt('Vai trò (Admin/NhanVien):', emp.role) || emp.role; await updateAdminEmployeeApi(id, { tenNV, soDienThoai, email, username, password, role }); showMsg('Đã cập nhật nhân viên'); await loadEmployees(); selectEmployee(id, false); }
  async function savePermissions(){ if(isReadOnlyStaff) return blockReadOnlyAction(); if(!adminState.selectedEmployeeId) return; const checks = qsa('.permission-table input:not([disabled])'); const payload = { isLocked: false, canManageProducts: checks[0]?.checked, canManageOrders: checks[1]?.checked, canManageCustomers: checks[2]?.checked, canViewReports: checks[3]?.checked, canManageEmployees: checks[4]?.checked };
    await updateAdminEmployeePermissionsApi(adminState.selectedEmployeeId, payload); }
  async function changeAdminPassword(){ if(isReadOnlyStaff) return blockReadOnlyAction(); const inputs = qsa('.password-form input'); const oldPassword = inputs[0]?.value || ''; const newPassword = inputs[1]?.value || ''; const confirmPassword = inputs[2]?.value || ''; if(!oldPassword || !newPassword) return showMsg('Nhập đủ mật khẩu'); if(newPassword !== confirmPassword) return showMsg('Xác nhận mật khẩu chưa khớp'); await changeAdminPasswordApi({ oldPassword, newPassword }); showMsg('Đổi mật khẩu admin thành công'); inputs.forEach(i => i.value=''); }

  let lineChart, pieChart;
  async function initReports(){ qs('.btn-blue')?.addEventListener('click', loadReports); qs('.btn-red')?.addEventListener('click', exportReportCsv); await loadReports(true); }
  async function loadReports(firstLoad = false){ const inputs = qsa('.filter-tools input'); const params = new URLSearchParams(); if(!firstLoad){ if(inputs[0]?.value) params.set('from', inputs[0].value); if(inputs[1]?.value) params.set('to', inputs[1].value); } adminState.report = await getAdminReportsApi(params.toString()); if(inputs[0] && adminState.report?.dateRange?.from) inputs[0].value = adminState.report.dateRange.from; if(inputs[1] && adminState.report?.dateRange?.to) inputs[1].value = adminState.report.dateRange.to; renderReports(); }
  function renderReports(){ const r = adminState.report; if(!r) return; const stats = qsa('.stat-box h3'); if(stats[0]) stats[0].textContent = money(r.totalRevenue); if(stats[1]) stats[1].textContent = r.totalOrders; if(stats[2]) stats[2].textContent = r.totalCustomers; const tbody = qs('.table-mini tbody'); tbody.innerHTML = (r.topProducts || []).map(x => `<tr><td class="text-id">#SP${x.maSP}</td><td>${esc(x.tenSP)}</td><td class="text-center">${x.soLuong}</td><td class="text-end">${money(x.doanhThu)}</td></tr>`).join('') || '<tr><td colspan="4">Không có dữ liệu</td></tr>';
    const lineCtx = document.getElementById('lineChart').getContext('2d'); if(lineChart) lineChart.destroy(); lineChart = new Chart(lineCtx, { type:'line', data:{ labels:(r.daily||[]).map(x=>x.date), datasets:[{ label:'Doanh thu', data:(r.daily||[]).map(x=>x.revenue), borderColor:'#337ab7', backgroundColor:'rgba(51,122,183,0.1)', fill:true, tension:0.3 }] }, options:{ plugins:{ legend:{ display:false } } } });
    const pieCtx = document.getElementById('pieChart').getContext('2d'); if(pieChart) pieChart.destroy(); pieChart = new Chart(pieCtx, { type:'pie', data:{ labels:(r.statusCounts||[]).map(x=>x.status), datasets:[{ data:(r.statusCounts||[]).map(x=>x.count), backgroundColor:['#337ab7','#f0ad4e','#5cb85c','#d9534f','#6f42c1','#20c997'] }] }, options:{ plugins:{ legend:{ position:'right' } } } });
  }
  function exportReportCsv(){ const r = adminState.report; if(!r) return; let csv = 'Loại,Tên/Giá trị\n'; csv += `Tổng doanh thu,${r.totalRevenue}\nTổng đơn hàng,${r.totalOrders}\nTổng khách hàng,${r.totalCustomers}\n\nTop sản phẩm\nMã SP,Tên SP,Số lượng,Doanh thu\n`; (r.topProducts||[]).forEach(x=> csv += `${x.maSP},"${x.tenSP}",${x.soLuong},${x.doanhThu}\n`); const bom = '\uFEFF'; const blob = new Blob([bom, csv], {type:'text/csv;charset=utf-8;'}); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'bao-cao-admin.csv'; a.click(); URL.revokeObjectURL(a.href); }

  document.addEventListener('DOMContentLoaded', async () => {
    try {
      applyReadOnlyUI();
      if(location.pathname.endsWith('/admin/index.html')) await initProducts();
      else if(location.pathname.endsWith('/admin/orders.html')) await initOrders();
      else if(location.pathname.endsWith('/admin/customers.html')) await initCustomers();
      else if(location.pathname.endsWith('/admin/employees.html')) await initEmployees();
      else if(location.pathname.endsWith('/admin/reports.html')) await initReports();
    } catch (e) { console.error(e); alert(e.message || 'Lỗi tải dữ liệu admin'); }
  });
})();
