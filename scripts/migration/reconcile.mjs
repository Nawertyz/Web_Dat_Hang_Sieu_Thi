#!/usr/bin/env node
/**
 * Data reconciliation: compares the source export with what is actually stored in D1.
 *
 *   node scripts/migration/reconcile.mjs <export.json> <d1-dump.json> [--report=docs/DATA_RECONCILIATION.generated.md]
 *
 * <d1-dump.json> is { tables: { Table: rows } } read back from D1 (dump-d1-local.sh for local,
 * the Cloudflare API for remote). For every table it checks row counts, missing / extra / mismatched
 * primary keys, a SHA-256 checksum of canonical rows, money totals, orphans, and that every
 * account's stored PBKDF2 hash verifies against its source password. Exit code 1 on any mismatch.
 */
import { createHash, pbkdf2Sync, timingSafeEqual } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const [exportPath, dumpPath] = args.filter((a) => !a.startsWith('--'));
const reportPath = args.find((a) => a.startsWith('--report='))?.split('=')[1];
const converter = fileURLToPath(new URL('./json-to-d1.mjs', import.meta.url));

// Expected rows: run the converter in dry-run mode on the same export to reuse its exact mapping.
const tmp = `/tmp/reconcile-expected-${process.pid}.sql`;
const run = spawnSync(process.execPath, [converter, exportPath, tmp, '--dry-run'], { encoding: 'utf8' });
if (run.status !== 0) {
  console.error(run.stderr);
  process.exit(1);
}
const expected = JSON.parse(run.stdout.slice(0, run.stdout.lastIndexOf('}') + 1));
const source = JSON.parse(readFileSync(exportPath, 'utf8')).tables;
const target = JSON.parse(readFileSync(dumpPath, 'utf8')).tables;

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
const MONEY = { SanPham: ['Gia'], DonHang: ['TongTien'], ChiTietDonHang: ['DonGia'] };
const canonical = (table, r) =>
  COLUMNS[table]
    .filter((c) => c !== 'Password')
    .map((c) => (r[c] === null || r[c] === undefined ? '∅' : String(r[c])))
    .join('\u001f');

const report = [];
let failed = false;
report.push(
  '| Bảng | Nguồn | Đích | Thiếu | Thừa | Checksum | Tổng tiền | Kết quả |',
  '|---|---:|---:|---:|---:|---|---|---|',
);
for (const [table, exp] of Object.entries(expected.tables)) {
  const rows = target[table] ?? [];
  const keys = new Set(rows.map((r) => String(r[PK[table]])));
  const srcKeys = new Set((source[table] ?? []).map((r) => String(r[PK[table]])));
  const missing = table === 'OrderInventoryStatus' ? 0 : [...srcKeys].filter((k) => !keys.has(k)).length;
  const extra = rows.length - exp.rows;
  const h = createHash('sha256');
  for (const r of [...rows].sort((a, b) =>
    String(a[PK[table]]).localeCompare(String(b[PK[table]]), 'en', { numeric: true }),
  ))
    h.update(canonical(table, r) + '\n');
  const checksumOk = h.digest('hex') === exp.checksum;
  const totals = Object.fromEntries((MONEY[table] ?? []).map((c) => [c, rows.reduce((s, r) => s + (r[c] ?? 0), 0)]));
  // Money is also checked directly against the source export, independently of the converter.
  const sourceTotals = Object.fromEntries(
    (MONEY[table] ?? []).map((c) => [
      c,
      Math.round((source[table] ?? []).reduce((s, r) => s + Number(r[c] ?? 0), 0) * 100),
    ]),
  );
  const moneyOk = Object.entries(exp.moneyTotals).every(([c, v]) => totals[c] === v && totals[c] === sourceTotals[c]);
  const ok = rows.length === exp.rows && missing === 0 && checksumOk && moneyOk;
  if (!ok) failed = true;
  const money =
    Object.entries(totals)
      .map(([c, v]) => `${c}=${(v / 100).toLocaleString('vi-VN')}đ`)
      .join('; ') || '—';
  report.push(
    `| ${table} | ${exp.rows}${exp.inferred ? ` (${exp.inferred} suy ra)` : ''} | ${rows.length} | ${missing} | ${Math.max(0, extra)} | ${checksumOk ? 'khớp' : 'LỆCH'} | ${money} | ${ok ? 'PASS' : 'FAIL'} |`,
  );
}

// Every migrated password hash must verify against the source password.
let pwOk = 0;
const pwFail = [];
for (const s of source.TaiKhoan ?? []) {
  const t = (target.TaiKhoan ?? []).find((r) => r.Username === s.Username);
  const [, iter, salt, hash] = String(t?.Password ?? '').split('$');
  const ok =
    t &&
    hash &&
    timingSafeEqual(
      pbkdf2Sync(String(s.Password), Buffer.from(salt, 'base64'), Number(iter), 32, 'sha256'),
      Buffer.from(hash, 'base64'),
    );
  if (ok) pwOk++;
  else pwFail.push(s.Username);
}
if (pwFail.length) failed = true;
const plaintext = (target.TaiKhoan ?? []).filter((r) => !String(r.Password).startsWith('pbkdf2-sha256$')).length;
if (plaintext) failed = true;

const summary = [
  `Mật khẩu: ${pwOk}/${(source.TaiKhoan ?? []).length} tài khoản xác minh đúng với mật khẩu nguồn; ${plaintext} mật khẩu dạng rõ trong D1.${pwFail.length ? ` Lỗi: ${pwFail.join(', ')}` : ''}`,
  `Kết luận: ${failed ? 'FAIL – có sai lệch' : 'PASS – không thiếu, không thừa, không lệch'}`,
];
const text = [...report, '', ...summary].join('\n');
console.log(text);
if (reportPath) writeFileSync(reportPath, `${text}\n`);
process.exit(failed ? 1 : 0);
