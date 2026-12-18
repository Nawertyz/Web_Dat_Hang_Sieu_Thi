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
    const saved = await adminForm({ title: 'Thêm sản phẩm', submitLabel: 'Thêm sản phẩm', fields: [
      { name: 'tenSP', label: 'Tên sản phẩm', required: true, maxLength: 200, value: null?.tenSP },
      { name: 'gia', label: 'Giá bán (đồng)', type: 'number', required: true, min: 0, step: 100, value: null?.gia ?? '' },
      { name: 'soLuongTon', label: 'Tồn kho', type: 'number', required: true, min: 0, value: null?.soLuongTon ?? 0 },
      { name: 'maLoai', label: 'Danh mục', type: 'select', required: true, options: adminState.categories.map(x => ({ value: x.maLoai, label: x.tenLoai })), value: null?.maLoai },
      { name: 'maNCC', label: 'Nhà cung cấp', type: 'select', required: true, options: adminState.suppliers.map(x => ({ value: x.maNCC, label: x.tenNCC })), value: null?.maNCC },
      { name: 'hinhAnh', label: 'Ảnh sản phẩm', required: true, maxLength: 255, value: null?.hinhAnh, hint: 'Tên file trong thư mục /images (ví dụ milo.jpg) hoặc đường dẫn https://' },
      { name: 'moTa', label: 'Mô tả', type: 'textarea', maxLength: 2000, value: null?.moTa },
    ],
      onSubmit: v => createAdminProductApi({ ...v, maLoai: Number(v.maLoai), maNCC: Number(v.maNCC) }) });
    if(saved){ showMsg('Đã thêm sản phẩm'); await loadProducts(); }
  }
  async function editProduct(id){ if(isReadOnlyStaff) return blockReadOnlyAction();
    const item = adminState.products.find(x => x.maSP === id); if(!item) return;
    const saved = await adminForm({ title: `Sửa sản phẩm #SP${id}`, fields: [
      { name: 'tenSP', label: 'Tên sản phẩm', required: true, maxLength: 200, value: item?.tenSP },
      { name: 'gia', label: 'Giá bán (đồng)', type: 'number', required: true, min: 0, step: 100, value: item?.gia ?? '' },
      { name: 'soLuongTon', label: 'Tồn kho', type: 'number', required: true, min: 0, value: item?.soLuongTon ?? 0 },
      { name: 'maLoai', label: 'Danh mục', type: 'select', required: true, options: adminState.categories.map(x => ({ value: x.maLoai, label: x.tenLoai })), value: item?.maLoai },
      { name: 'maNCC', label: 'Nhà cung cấp', type: 'select', required: true, options: adminState.suppliers.map(x => ({ value: x.maNCC, label: x.tenNCC })), value: item?.maNCC },
      { name: 'hinhAnh', label: 'Ảnh sản phẩm', required: true, maxLength: 255, value: item?.hinhAnh, hint: 'Tên file trong thư mục /images (ví dụ milo.jpg) hoặc đường dẫn https://' },
      { name: 'moTa', label: 'Mô tả', type: 'textarea', maxLength: 2000, value: item?.moTa },
    ],
      onSubmit: v => updateAdminProductApi(id, { ...v, maLoai: Number(v.maLoai), maNCC: Number(v.maNCC), trangThai: v.soLuongTon > 0 ? 'Còn hàng' : 'Hết hàng' }) });
    if(saved){ showMsg('Đã cập nhật sản phẩm'); await loadProducts(); }
  }
  async function removeProduct(id){ if(isReadOnlyStaff) return blockReadOnlyAction(); if(!confirm('Xóa sản phẩm này? Sản phẩm đã có trong đơn hàng sẽ chỉ được chuyển sang Hết hàng.')) return;
    try { const res = await deleteAdminProductApi(id); showMsg(res?.message || 'Đã xóa sản phẩm'); await loadProducts(); } catch (e) { showMsg(e.message || 'Xóa thất bại'); } }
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
    tbody.innerHTML = adminState.orders.map(x => `<tr><td class="text-id">${x.code}</td><td>${esc(x.customerName)}</td><td>${fmtDate(x.ngayDat)}</td><td>${money(x.tongTien)}</td><td><span class="badge-status">${esc(x.trangThai)}</span></td><td class="action-links"><a href="#" class="view-order" data-id="${x.maDH}">Xem</a></td></tr>`).join('');
    qsa('.view-order').forEach(a => a.onclick = e => { e.preventDefault(); selectOrder(Number(a.dataset.id)); });
    setText(qs('.pagination-area span'), `${adminState.orders.length} đơn hàng | Trang 1/1`);
    const targetId = selectedId && adminState.orders.some(x => x.maDH === selectedId) ? selectedId : adminState.orders[0]?.maDH;
    if(targetId) await selectOrder(targetId);
  }
  async function selectOrder(id){ adminState.orderDetail = await getAdminOrderDetailApi(id); renderOrderDetail(); }
  /** Detail panel: customer, items, a status selector limited to transitions the API allows, and the history. */
  function renderOrderDetail(){ const d = adminState.orderDetail; if(!d) return; const box = qs('.detail-box');
    const left = box.querySelector('.detail-info');
    left.innerHTML = `<strong>Khách hàng:</strong> ${esc(d.customerName)}<br><strong>SĐT:</strong> ${esc(d.phone)}<br><strong>Địa chỉ:</strong> ${esc(d.address)}<br><strong>Ghi chú:</strong> ${esc(d.note || 'Không có')}<br><strong>Thanh toán:</strong> ${esc(d.paymentMethod)} – ${esc(d.paymentStatus || '')}<br><strong>Trạng thái:</strong> ${esc(d.trangThai)}${d.lyDoHuy ? `<br><strong>Lý do hủy:</strong> ${esc(d.lyDoHuy)}` : ''}`;
    const tbody = box.querySelector('table tbody'); tbody.innerHTML = d.items.map(x => `<tr><td>${esc(x.tenSP)}</td><td>${money(x.donGia)}</td><td>${x.soLuong}</td><td>${money(x.thanhTien)}</td></tr>`).join('') + `<tr><td colspan="3" class="text-end fw-bold">Tổng tiền:</td><td class="fw-bold">${money(d.tongTien)}</td></tr>`;
    box.querySelector('h6').textContent = `Chi tiết đơn hàng ${d.code}`;
    const allowed = (d.allowedStatuses || []).filter(x => x !== 'Đã hủy');
    let picker = box.querySelector('#order-next-status');
    if(!picker){ picker = document.createElement('select'); picker.id = 'order-next-status'; picker.setAttribute('aria-label', 'Trạng thái mới'); picker.style.marginRight = '8px'; const btn = qsa('.btn-action.btn-update')[0]; btn?.parentNode.insertBefore(picker, btn); }
    picker.innerHTML = allowed.length ? allowed.map(x => `<option value="${esc(x)}">${esc(x)}</option>`).join('') : '<option value="">Không còn bước tiếp theo</option>';
    picker.disabled = !allowed.length || isReadOnlyStaff;
    const upd = qsa('.btn-action.btn-update')[0]; if(upd) upd.disabled = !allowed.length || isReadOnlyStaff;
    const cancel = qsa('.btn-action.btn-cancel')[0]; if(cancel) cancel.disabled = !(d.allowedStatuses || []).includes('Đã hủy') || isReadOnlyStaff;
    let hist = box.querySelector('.order-history');
    if(!hist){ hist = document.createElement('div'); hist.className = 'order-history'; box.appendChild(hist); }
    const fmt = x => { const t = new Date(x); return isNaN(t) ? '' : t.toLocaleString('vi-VN', { hour12: false }); };
    hist.innerHTML = `<h5>Lịch sử trạng thái</h5><ol>${(d.history || []).map(h => `<li><time>${fmt(h.thoiGian)}</time><span><strong>${esc(h.trangThai)}</strong>${h.ghiChu ? ' – ' + esc(h.ghiChu) : ''}</span></li>`).join('')}</ol>`;
  }
  async function updateOrderStatus(){ if(isReadOnlyStaff) return blockReadOnlyAction(); const d = adminState.orderDetail; if(!d) return;
    const trangThai = document.getElementById('order-next-status')?.value || ''; if(!trangThai) return;
    if(!confirm(`Chuyển đơn ${d.code} sang "${trangThai}"?`)) return;
    try { setBusy('Đang cập nhật trạng thái đơn hàng...'); await updateAdminOrderStatusApi(d.maDH, { trangThai }); await loadOrders(d.maDH); clearBusy(); showMsg('Đã cập nhật trạng thái'); }
    catch (e) { clearBusy(); showMsg(e?.message || 'Cập nhật trạng thái thất bại'); }
  }
  async function cancelOrder(){ if(isReadOnlyStaff) return blockReadOnlyAction(); const d = adminState.orderDetail; if(!d) return;
    const saved = await adminForm({ title: `Hủy đơn ${d.code}`, submitLabel: 'Hủy đơn hàng', fields: [{ name: 'lyDoHuy', label: 'Lý do hủy', type: 'textarea', required: true, maxLength: 500, hint: 'Khách hàng nhận được lý do này qua email và thông báo. Hàng sẽ được hoàn lại kho.' }],
      onSubmit: v => cancelAdminOrderApi(d.maDH, v) });
    if(saved){ await loadOrders(d.maDH); showMsg('Đã hủy đơn'); }
  }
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
  async function editCustomer(){ if(isReadOnlyStaff) return blockReadOnlyAction(); const d = adminState.customerDetail; if(!d) return;
    const saved = await adminForm({ title: `Sửa khách hàng KH${d.maKH}`, fields: [
      { name: 'tenKH', label: 'Họ tên', required: true, maxLength: 100, value: d.tenKH },
      { name: 'soDienThoai', label: 'Số điện thoại', type: 'tel', required: true, maxLength: 15, value: d.soDienThoai, hint: 'Đổi số điện thoại cũng đổi tên đăng nhập của khách.' },
      { name: 'email', label: 'Email', type: 'email', maxLength: 100, value: d.email },
      { name: 'diaChi', label: 'Địa chỉ', maxLength: 200, value: d.diaChi },
    ], onSubmit: v => updateAdminCustomerApi(d.maKH, v) });
    if(saved){ showMsg('Đã cập nhật khách hàng'); await loadCustomers(); }
  }
  async function lockCustomer(isLocked){ if(isReadOnlyStaff) return blockReadOnlyAction(); const d = adminState.customerDetail; if(!d) return;
    if(!isLocked){ if(!confirm(`Mở khóa tài khoản ${d.tenKH}?`)) return; try { await updateAdminCustomerLockApi(d.maKH, { isLocked: false, reason: '' }); } catch(e){ return showMsg(e.message); } }
    else { const saved = await adminForm({ title: `Khóa tài khoản ${d.tenKH}`, submitLabel: 'Khóa tài khoản', fields: [{ name: 'reason', label: 'Lý do khóa', type: 'textarea', required: true, maxLength: 500, value: d.lockReason, hint: 'Khách hàng thấy lý do này khi đăng nhập và qua email.' }], onSubmit: v => updateAdminCustomerLockApi(d.maKH, { isLocked: true, reason: v.reason }) }); if(!saved) return; }
    showMsg(isLocked ? 'Đã khóa tài khoản và gửi email thông báo' : 'Đã mở khóa tài khoản'); await loadCustomers(); await selectCustomer(d.maKH); }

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
  async function addEmployee(){ if(isReadOnlyStaff) return blockReadOnlyAction();
    const saved = await adminForm({ title: 'Thêm nhân viên', submitLabel: 'Tạo tài khoản', fields: [
      { name: 'tenNV', label: 'Họ tên', required: true, maxLength: 100, value: null?.tenNV },
      { name: 'soDienThoai', label: 'Số điện thoại', type: 'tel', required: true, maxLength: 15, value: null?.soDienThoai },
      { name: 'email', label: 'Email', type: 'email', required: true, maxLength: 100, value: null?.email },
      { name: 'username', label: 'Tên đăng nhập', required: true, maxLength: 50, value: null?.username, hint: 'Mặc định là số điện thoại.' },
      { name: 'password', label: 'Mật khẩu', type: 'password', required: true, autocomplete: 'new-password', hint: 'Tối thiểu 6 ký tự. Gửi riêng cho nhân viên.' },
    ], onSubmit: v => createAdminEmployeeApi(v) });
    if(saved){ showMsg('Đã thêm nhân viên'); await loadEmployees(); }
  }
  async function editEmployee(id){ if(isReadOnlyStaff) return blockReadOnlyAction(); const emp = adminState.employees.find(x => x.maNV === id); if(!emp) return;
    const saved = await adminForm({ title: `Sửa nhân viên NV${id}`, fields: [
      { name: 'tenNV', label: 'Họ tên', required: true, maxLength: 100, value: emp?.tenNV },
      { name: 'soDienThoai', label: 'Số điện thoại', type: 'tel', required: true, maxLength: 15, value: emp?.soDienThoai },
      { name: 'email', label: 'Email', type: 'email', required: true, maxLength: 100, value: emp?.email },
      { name: 'username', label: 'Tên đăng nhập', required: true, maxLength: 50, value: emp?.username, hint: 'Mặc định là số điện thoại.' },
      { name: 'password', label: 'Mật khẩu mới', type: 'password', required: false, autocomplete: 'new-password', hint: 'Để trống nếu giữ nguyên.' },
    ], onSubmit: v => updateAdminEmployeeApi(id, v) });
    if(saved){ showMsg('Đã cập nhật nhân viên'); await loadEmployees(); }
  }
  async function savePermissions(){ if(isReadOnlyStaff) return blockReadOnlyAction(); if(!adminState.selectedEmployeeId) return; const checks = qsa('.permission-table input:not([disabled])'); const current = adminState.employees.find(x => x.maNV === adminState.selectedEmployeeId); const payload = { isLocked: !!current?.isLocked, canManageProducts: checks[0]?.checked, canManageOrders: checks[1]?.checked, canManageCustomers: checks[2]?.checked, canViewReports: checks[3]?.checked, canManageEmployees: checks[4]?.checked };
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
      const adminPage = (location.pathname.replace(/\/$/, '/index').split('/').pop() || 'index').replace(/\.html$/, '');
      if(adminPage === 'index' || adminPage === 'admin') await initProducts();
      else if(adminPage === 'orders') await initOrders();
      else if(adminPage === 'customers') await initCustomers();
      else if(adminPage === 'employees') await initEmployees();
      else if(adminPage === 'reports') await initReports();
    } catch (e) { console.error(e); alert(e.message || 'Lỗi tải dữ liệu admin'); }
  });
})();
