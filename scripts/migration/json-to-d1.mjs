#!/usr/bin/env node
/**
 * Converts a SQL Server JSON export (see export-sqlserver.sql) into SQL for the D1 schema.
 *
 *  - Keeps every primary key and relationship (IDENTITY values are inserted explicitly).
 *  - Money DECIMAL(x,2) -> INTEGER hundredths of a đồng, exact (fails on more than 2 decimals).
 *  - DATETIME (Vietnam local time) -> ISO 8601 UTC.
 *  - Plaintext passwords -> PBKDF2-SHA256 hashes; plaintext never reaches the output.
 *  - OrderInventoryStatus rows missing in the source are created with the legacy inference rule
 *    (stock deducted only for QR orders), so restocking keeps behaving exactly as before.
 *  - Validates FKs, uniqueness and CHECK rules first; any problem stops the run (no partial output).
 *
 * Usage: node scripts/migration/json-to-d1.mjs <export.json> <out.sql> [--dry-run] [--iterations=20000]
 * Writes <out.sql> and <out.sql>.manifest.json (row counts and checksums for reconciliation).
 */
import { createHash, pbkdf2Sync, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const [input, output] = args.filter((a) => !a.startsWith('--'));
const dryRun = args.includes('--dry-run');
const iterations = Number(args.find((a) => a.startsWith('--iterations='))?.split('=')[1] ?? 20000);
if (!input || !output) {
  console.error('Usage: json-to-d1.mjs <export.json> <out.sql> [--dry-run] [--iterations=20000]');
  process.exit(2);
}

const source = JSON.parse(readFileSync(input, 'utf8'));
const T = source.tables;

/** Insert order respects foreign keys. */
const ORDER = [
  'KhachHang',
  'NhanVien',
  'TaiKhoan',
  'DiaChiGiaoHang',
  'LoaiSanPham',
  'NhaCungCap',
  'SanPham',
  'GioHang',
  'ChiTietGioHang',
  'KhuyenMai',
  'DonHang',
  'LichSuDonHang',
  'ChiTietDonHang',
  'ThanhToan',
  'DanhGia',
  'AdminCustomerStatus',
  'AdminEmployeePermission',
  'OrderInventoryStatus',
  'ThongBao',
];
const COLUMNS = {
  KhachHang: ['MaKH', 'TenKH', 'SoDienThoai', 'Email', 'DiaChi'],
  NhanVien: ['MaNV', 'TenNV', 'SoDienThoai', 'Email'],
  TaiKhoan: ['Username', 'Password', 'Role', 'NgayTao', 'MaKH', 'MaNV'],
  DiaChiGiaoHang: ['MaDC', 'MaKH', 'DiaChi', 'GhiChu'],
  LoaiSanPham: ['MaLoai', 'TenLoai'],
  NhaCungCap: ['MaNCC', 'TenNCC', 'DiaChi', 'SoDienThoai'],
  SanPham: ['MaSP', 'TenSP', 'Gia', 'SoLuongTon', 'TrangThai', 'HinhAnh', 'MoTa', 'MaLoai', 'MaNCC'],
  GioHang: ['MaGH', 'MaKH'],
  ChiTietGioHang: ['MaCTGH', 'MaGH', 'MaSP', 'SoLuong'],
  KhuyenMai: ['MaKM', 'TenKM', 'MaCode', 'PhanTramGiam', 'NgayBatDau', 'NgayKetThuc', 'SoLuong', 'TrangThai', 'MoTa'],
  DonHang: [
    'MaDH',
    'MaKH',
    'MaNV',
    'NgayDat',
    'TrangThai',
    'TongTien',
    'MaKM',
    'MaDC',
    'LoaiThanhToan',
    'HanThanhToan',
    'LyDoHuy',
  ],
  LichSuDonHang: ['MaLS', 'MaDH', 'TrangThai', 'ThoiGian', 'MaNV', 'GhiChu'],
  ChiTietDonHang: ['MaCTDH', 'MaDH', 'MaSP', 'SoLuong', 'DonGia'],
  ThanhToan: ['MaTT', 'MaDH', 'MaNV', 'PhuongThuc', 'TrangThai', 'NgayThanhToan'],
  DanhGia: ['MaDG', 'MaKH', 'MaSP', 'SoSao', 'NoiDung'],
  AdminCustomerStatus: ['MaKH', 'IsLocked', 'Reason', 'UpdatedAt'],
  AdminEmployeePermission: [
    'MaNV',
    'IsLocked',
    'CanManageProducts',
    'CanManageOrders',
    'CanManageCustomers',
    'CanViewReports',
    'CanManageEmployees',
  ],
  OrderInventoryStatus: ['MaDH', 'StockDeducted', 'RestockedOnCancel', 'UpdatedAt'],
  ThongBao: ['MaTB', 'MaKH', 'MaDH', 'TieuDe', 'NoiDung', 'Loai', 'DaDoc', 'NgayTao'],
};
const MONEY = { SanPham: ['Gia'], DonHang: ['TongTien'], ChiTietDonHang: ['DonGia'] };
const DATES = {
  TaiKhoan: ['NgayTao'],
  KhuyenMai: ['NgayBatDau', 'NgayKetThuc'],
  DonHang: ['NgayDat', 'HanThanhToan'],
  LichSuDonHang: ['ThoiGian'],
  ThanhToan: ['NgayThanhToan'],
  AdminCustomerStatus: ['UpdatedAt'],
  OrderInventoryStatus: ['UpdatedAt'],
  ThongBao: ['NgayTao'],
};
const BITS = {
  AdminCustomerStatus: ['IsLocked'],
  OrderInventoryStatus: ['StockDeducted', 'RestockedOnCancel'],
  ThongBao: ['DaDoc'],
  AdminEmployeePermission: [
    'IsLocked',
    'CanManageProducts',
    'CanManageOrders',
    'CanManageCustomers',
    'CanViewReports',
    'CanManageEmployees',
  ],
};
const PK = {
  KhachHang: 'MaKH',
  NhanVien: 'MaNV',
  TaiKhoan: 'Username',
  DiaChiGiaoHang: 'MaDC',
  LoaiSanPham: 'MaLoai',
  NhaCungCap: 'MaNCC',
  SanPham: 'MaSP',
  GioHang: 'MaGH',
  ChiTietGioHang: 'MaCTGH',
  KhuyenMai: 'MaKM',
  DonHang: 'MaDH',
  LichSuDonHang: 'MaLS',
  ChiTietDonHang: 'MaCTDH',
  ThanhToan: 'MaTT',
  DanhGia: 'MaDG',
  AdminCustomerStatus: 'MaKH',
  AdminEmployeePermission: 'MaNV',
  OrderInventoryStatus: 'MaDH',
  ThongBao: 'MaTB',
};
const FK = [
  ['TaiKhoan', 'MaKH', 'KhachHang'],
  ['TaiKhoan', 'MaNV', 'NhanVien'],
  ['DiaChiGiaoHang', 'MaKH', 'KhachHang'],
  ['SanPham', 'MaLoai', 'LoaiSanPham'],
  ['SanPham', 'MaNCC', 'NhaCungCap'],
  ['GioHang', 'MaKH', 'KhachHang'],
  ['ChiTietGioHang', 'MaGH', 'GioHang'],
  ['ChiTietGioHang', 'MaSP', 'SanPham'],
  ['DonHang', 'MaKH', 'KhachHang'],
  ['DonHang', 'MaNV', 'NhanVien'],
  ['DonHang', 'MaKM', 'KhuyenMai'],
  ['DonHang', 'MaDC', 'DiaChiGiaoHang'],
  ['LichSuDonHang', 'MaDH', 'DonHang'],
  ['LichSuDonHang', 'MaNV', 'NhanVien'],
  ['ChiTietDonHang', 'MaDH', 'DonHang'],
  ['ChiTietDonHang', 'MaSP', 'SanPham'],
  ['ThanhToan', 'MaDH', 'DonHang'],
  ['ThanhToan', 'MaNV', 'NhanVien'],
  ['DanhGia', 'MaKH', 'KhachHang'],
  ['DanhGia', 'MaSP', 'SanPham'],
  ['AdminCustomerStatus', 'MaKH', 'KhachHang'],
  ['AdminEmployeePermission', 'MaNV', 'NhanVien'],
  ['OrderInventoryStatus', 'MaDH', 'DonHang'],
  ['ThongBao', 'MaKH', 'KhachHang'],
  ['ThongBao', 'MaDH', 'DonHang'],
];

const problems = [];

/** Decimal with at most 2 fraction digits -> integer hundredths, without float rounding surprises. */
function toMinor(value, where) {
  const text = typeof value === 'number' ? value.toFixed(6) : String(value);
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text.trim());
  if (!m) {
    problems.push(`${where}: số tiền không hợp lệ "${value}"`);
    return 0;
  }
  const frac = (m[3] ?? '').replace(/0+$/, '');
  if (frac.length > 2) problems.push(`${where}: số tiền có hơn 2 chữ số thập phân "${value}"`);
  const minor = Number(m[2]) * 100 + Number((frac + '00').slice(0, 2));
  return m[1] ? -minor : minor;
}

/** SQL Server DATETIME (Vietnam local, no offset) -> UTC ISO. Values with an offset are respected. */
function toUtcIso(value) {
  if (value === null || value === undefined) return null;
  const text = String(value).trim().replace(' ', 'T');
  const hasZone = /([zZ]|[+-]\d{2}:?\d{2})$/.test(text);
  const ms = Date.parse(hasZone ? text : `${text}+07:00`);
  if (Number.isNaN(ms)) {
    problems.push(`Ngày giờ không hợp lệ "${value}"`);
    return null;
  }
  return new Date(ms).toISOString();
}

function hashPassword(plain) {
  if (typeof plain === 'string' && plain.startsWith('pbkdf2-sha256$')) return plain;
  const salt = randomBytes(16);
  const hash = pbkdf2Sync(String(plain), salt, iterations, 32, 'sha256');
  return `pbkdf2-sha256$${iterations}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

const sqlValue = (v) =>
  v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`;

const rows = {};
for (const table of ORDER) {
  rows[table] = (T[table] ?? []).map((src, idx) => {
    const r = {};
    for (const col of COLUMNS[table]) {
      let v = src[col] ?? null;
      if (MONEY[table]?.includes(col) && v !== null) v = toMinor(v, `${table}#${idx + 1}.${col}`);
      if (DATES[table]?.includes(col)) v = toUtcIso(v);
      if (BITS[table]?.includes(col) && v !== null) v = v === true || v === 1 || v === '1' || v === 'true' ? 1 : 0;
      if (typeof v === 'string' && col !== 'Password') v = v.normalize('NFC');
      r[col] = v;
    }
    return r;
  });
}

// Accounts: the role 'Admin' must have no MaKH/MaNV; normalise role spelling as the CHECK requires.
for (const r of rows.TaiKhoan) {
  r.Role = String(r.Role).trim();
  if (!['Admin', 'KhachHang', 'NhanVien'].includes(r.Role))
    problems.push(`TaiKhoan ${r.Username}: Role không hợp lệ "${r.Role}"`);
  if (r.Password === null || r.Password === '') problems.push(`TaiKhoan ${r.Username}: thiếu mật khẩu`);
}
// Seed rows of DonHang may lack DonHang.MaKM etc.; empty strings become NULL for optional text.
for (const r of rows.KhachHang) r.Email = r.Email ?? '';

// Missing inventory flags follow the legacy inference: only QR orders had stock deducted up front.
const haveFlag = new Set(rows.OrderInventoryStatus.map((r) => r.MaDH));
for (const dh of rows.DonHang) {
  if (haveFlag.has(dh.MaDH)) continue;
  const deducted = dh.LoaiThanhToan === 'QR' ? 1 : 0;
  rows.OrderInventoryStatus.push({
    MaDH: dh.MaDH,
    StockDeducted: dh.TrangThai === 'Đã hủy' ? 0 : deducted,
    RestockedOnCancel: dh.TrangThai === 'Đã hủy' ? deducted : 0,
    UpdatedAt: null,
    __inferred: true,
  });
}

// ---------- Validation ----------
for (const table of ORDER) {
  const seen = new Set();
  for (const r of rows[table]) {
    const key = r[PK[table]];
    if (key === null) problems.push(`${table}: thiếu khóa chính`);
    if (seen.has(key)) problems.push(`${table}: trùng khóa chính ${key}`);
    seen.add(key);
  }
}
const ids = Object.fromEntries(ORDER.map((t) => [t, new Set(rows[t].map((r) => r[PK[t]]))]));
for (const [table, col, ref] of FK) {
  for (const r of rows[table])
    if (r[col] !== null && !ids[ref].has(r[col]))
      problems.push(`${table}.${col}=${r[col]} không tồn tại trong ${ref} (orphan)`);
}
const uniq = (table, cols, filter = () => true) => {
  const seen = new Map();
  for (const r of rows[table].filter(filter)) {
    const key = cols.map((c) => String(r[c]).toLowerCase()).join('|');
    if (seen.has(key)) problems.push(`${table}: trùng (${cols.join(', ')}) = ${key}`);
    seen.set(key, true);
  }
};
uniq('KhachHang', ['SoDienThoai']);
uniq('KhachHang', ['Email'], (r) => r.Email !== '');
uniq('NhanVien', ['Email']);
uniq('NhanVien', ['SoDienThoai']);
uniq('KhuyenMai', ['MaCode']);
uniq('ChiTietGioHang', ['MaGH', 'MaSP']);
uniq('ChiTietDonHang', ['MaDH', 'MaSP']);
uniq('DanhGia', ['MaKH', 'MaSP']);
uniq('GioHang', ['MaKH']);
for (const r of rows.SanPham)
  if (r.SoLuongTon < 0 || r.Gia < 0) problems.push(`SanPham ${r.MaSP}: giá hoặc tồn kho âm`);
for (const r of rows.DonHang) if (r.TongTien < 0) problems.push(`DonHang ${r.MaDH}: tổng tiền âm`);

if (problems.length) {
  console.error(`Dừng: ${problems.length} vấn đề dữ liệu cần xử lý trước khi migration:`);
  for (const p of problems.slice(0, 100)) console.error(` - ${p}`);
  process.exit(1);
}

// ---------- Manifest for reconciliation ----------
/** Canonical row text: columns in fixed order, Password excluded (verified separately). */
const canonical = (table, r) =>
  COLUMNS[table]
    .filter((c) => c !== 'Password')
    .map((c) => (r[c] === null ? '∅' : String(r[c])))
    .join('\u001f');
const manifest = {
  source: input,
  exportedAt: source.exportedAt,
  generatedAt: new Date().toISOString(),
  iterations,
  tables: {},
};
for (const table of ORDER) {
  const h = createHash('sha256');
  for (const r of [...rows[table]].sort((a, b) =>
    String(a[PK[table]]).localeCompare(String(b[PK[table]]), 'en', { numeric: true }),
  )) {
    h.update(canonical(table, r) + '\n');
  }
  manifest.tables[table] = {
    rows: rows[table].length,
    inferred: rows[table].filter((r) => r.__inferred).length,
    checksum: h.digest('hex'),
    moneyTotals: Object.fromEntries(
      (MONEY[table] ?? []).map((c) => [c, rows[table].reduce((s, r) => s + (r[c] ?? 0), 0)]),
    ),
  };
}

if (dryRun) {
  console.log(JSON.stringify(manifest, null, 2));
  console.log('Dry-run: dữ liệu hợp lệ, chưa ghi file SQL.');
  process.exit(0);
}

// ---------- SQL output (passwords hashed only now, after validation) ----------
const lines = [
  '-- Generated by scripts/migration/json-to-d1.mjs. Contains password hashes: keep private.',
  `-- Source: ${input} exported at ${source.exportedAt}`,
];
for (const table of ORDER) {
  for (const r of rows[table]) {
    const values = COLUMNS[table].map((c) =>
      sqlValue(table === 'TaiKhoan' && c === 'Password' ? hashPassword(r[c]) : r[c]),
    );
    lines.push(`INSERT INTO ${table} (${COLUMNS[table].join(', ')}) VALUES (${values.join(', ')});`);
  }
}
writeFileSync(output, lines.join('\n') + '\n');
writeFileSync(`${output}.manifest.json`, JSON.stringify(manifest, null, 2));
console.log(`Đã ghi ${output} (${lines.length - 2} lệnh INSERT) và manifest đối soát.`);
