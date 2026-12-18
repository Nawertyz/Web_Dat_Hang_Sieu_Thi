#!/usr/bin/env node
/**
 * Evaluates the legacy SQL Server script (legacy-dotnet/QuanLySieuThiOnline_FULL_DATA.sql) into the
 * same JSON export format that scripts/migration/export-sqlserver.sql produces from a live database:
 * { exportedAt, timezone, tables: { TableName: [rows...] } }.
 *
 * It reproduces what SQL Server would hold after running the script: IDENTITY values, DATEADD
 * relative to GETDATE() (the reference time), the computed ThanhTien, the TongTien UPDATE and the
 * initial LichSuDonHang rows. Used to build the demo seed and to test the migration pipeline when
 * no production database export is available.
 *
 * Usage: node scripts/migration/legacy-sql-to-json.mjs <script.sql> <out.json> [referenceIsoLocal]
 */
import { readFileSync, writeFileSync } from 'node:fs';

const [input, output, refArg] = process.argv.slice(2);
if (!input || !output) {
  console.error(
    'Usage: legacy-sql-to-json.mjs <script.sql> <out.json> [reference local time, e.g. 2026-12-16T10:00:00]',
  );
  process.exit(2);
}
// Legacy timestamps are SQL Server DATETIME in Vietnam local time without offset.
const reference = refArg ?? new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 19);
const refMs = Date.parse(`${reference}Z`);
const sql = readFileSync(input, 'utf8').replace(new RegExp('^' + String.fromCharCode(0xfeff)), '');

/** Tokenizes and evaluates one VALUES tuple list. */
function parseTuples(text) {
  let i = 0;
  const ws = () => {
    while (i < text.length && /\s/.test(text[i])) i++;
  };
  const expect = (ch) => {
    ws();
    if (text[i] !== ch) throw new Error(`Expected ${ch} at ${i}: ${text.slice(i, i + 40)}`);
    i++;
  };
  function value() {
    ws();
    if (text[i] === 'N' && text[i + 1] === "'") i++;
    if (text[i] === "'") {
      i++;
      let s = '';
      for (;;) {
        if (text[i] === "'" && text[i + 1] === "'") {
          s += "'";
          i += 2;
        } else if (text[i] === "'") {
          i++;
          return s;
        } else s += text[i++];
      }
    }
    const word = /^[A-Za-z_]+/.exec(text.slice(i))?.[0];
    if (word?.toUpperCase() === 'NULL') {
      i += 4;
      return null;
    }
    if (word?.toUpperCase() === 'GETDATE') {
      i += word.length;
      expect('(');
      expect(')');
      return { date: refMs };
    }
    if (word?.toUpperCase() === 'DATEADD') {
      i += word.length;
      expect('(');
      ws();
      const unit = /^[A-Za-z]+/.exec(text.slice(i))[0].toUpperCase();
      i += unit.length;
      expect(',');
      const n = value();
      expect(',');
      const base = value();
      expect(')');
      const ms = { DAY: 86_400_000, MINUTE: 60_000, HOUR: 3_600_000, SECOND: 1000 }[unit];
      if (!ms) throw new Error(`Unsupported DATEADD unit ${unit}`);
      return { date: base.date + n * ms };
    }
    const num = /^-?\d+(\.\d+)?/.exec(text.slice(i));
    if (num) {
      i += num[0].length;
      return Number(num[0]);
    }
    throw new Error(`Cannot parse value at ${i}: ${text.slice(i, i + 40)}`);
  }
  const tuples = [];
  for (;;) {
    ws();
    if (text[i] !== '(') break;
    i++;
    const row = [];
    for (;;) {
      row.push(value());
      ws();
      if (text[i] === ',') {
        i++;
        continue;
      }
      expect(')');
      break;
    }
    tuples.push(row);
    ws();
    if (text[i] === ',') i++;
    else break;
  }
  return tuples;
}

const toLocalText = (v) =>
  v && typeof v === 'object' && 'date' in v ? new Date(v.date).toISOString().slice(0, 23) : v;

const tables = {};
const identity = {};
const IDENTITY_COLUMNS = {
  KhachHang: 'MaKH',
  NhanVien: 'MaNV',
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
  ThongBao: 'MaTB',
};
const DEFAULTS = {
  TaiKhoan: { NgayTao: { date: refMs } },
  DonHang: { NgayDat: { date: refMs }, TrangThai: 'Chờ xác nhận', TongTien: 0, LoaiThanhToan: 'COD' },
  ThongBao: { DaDoc: 0, NgayTao: { date: refMs } },
  SanPham: { TrangThai: 'Còn hàng' },
  KhuyenMai: { TrangThai: 'Hoạt động' },
  ThanhToan: { TrangThai: 'Chưa thanh toán' },
};

const insertRe = /INSERT\s+INTO\s+(\w+)\s*\(([^)]*)\)\s*VALUES\s*/gi;
let m;
while ((m = insertRe.exec(sql))) {
  const table = m[1];
  const cols = m[2].split(',').map((c) => c.trim());
  // VALUES ends at the next statement; the parser stops after the last tuple.
  const rest = sql.slice(insertRe.lastIndex);
  const tuples = parseTuples(rest);
  tables[table] ??= [];
  for (const t of tuples) {
    const row = {};
    const idCol = IDENTITY_COLUMNS[table];
    if (idCol) {
      identity[table] = (identity[table] ?? 0) + 1;
      row[idCol] = identity[table];
    }
    for (const [k, v] of Object.entries(DEFAULTS[table] ?? {})) row[k] = v;
    cols.forEach((c, idx) => (row[c] = t[idx]));
    for (const k of Object.keys(row)) row[k] = toLocalText(row[k]);
    tables[table].push(row);
  }
}

// Computed column and the UPDATE DonHang SET TongTien = SUM(ThanhTien) * (1 - pct/100).
for (const ct of tables.ChiTietDonHang ?? []) ct.ThanhTien = ct.SoLuong * ct.DonGia;
for (const dh of tables.DonHang ?? []) {
  const sum = (tables.ChiTietDonHang ?? []).filter((x) => x.MaDH === dh.MaDH).reduce((s, x) => s + x.ThanhTien, 0);
  const km = (tables.KhuyenMai ?? []).find((k) => k.MaKM === dh.MaKM);
  // DECIMAL(12,2): round half away from zero to 2 decimals, computed on integer hundredths.
  const cents = Math.round((sum * 100 * (100 - (km?.PhanTramGiam ?? 0))) / 100);
  dh.TongTien = cents / 100;
}
// INSERT INTO LichSuDonHang SELECT ... FROM DonHang (run after the trigger was created).
tables.LichSuDonHang = (tables.DonHang ?? []).map((dh, idx) => ({
  MaLS: idx + 1,
  MaDH: dh.MaDH,
  TrangThai: dh.TrangThai,
  ThoiGian: dh.NgayDat,
  MaNV: dh.MaNV ?? 1,
  GhiChu:
    dh.TrangThai === 'Chờ thanh toán QR'
      ? 'Tạo đơn và chờ thanh toán QR'
      : dh.TrangThai === 'Đã hủy' && dh.LyDoHuy
        ? `Tạo đơn và đã hủy. Lý do: ${dh.LyDoHuy}`
        : 'Tạo đơn hàng',
}));
tables.OrderInventoryStatus ??= [];

writeFileSync(
  output,
  JSON.stringify({ exportedAt: reference, timezone: 'Asia/Ho_Chi_Minh', source: input, tables }, null, 1),
);
console.log(
  `Wrote ${output}: ${Object.entries(tables)
    .map(([t, r]) => `${t}=${r.length}`)
    .join(', ')}`,
);
