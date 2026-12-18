#!/usr/bin/env bash
# Dumps every business table of the local D1 database to JSON for reconcile.mjs.
# Usage: scripts/migration/dump-d1-local.sh <out.json> [--remote]
set -euo pipefail
out="$1"; shift || true
tables=(KhachHang NhanVien TaiKhoan DiaChiGiaoHang LoaiSanPham NhaCungCap SanPham GioHang ChiTietGioHang KhuyenMai DonHang LichSuDonHang ChiTietDonHang ThanhToan DanhGia AdminCustomerStatus AdminEmployeePermission OrderInventoryStatus ThongBao)
echo '{"tables":{' > "$out"
first=1
for t in "${tables[@]}"; do
  rows=$(npx wrangler d1 execute lynmart --local "$@" --json --command "SELECT * FROM $t" 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>process.stdout.write(JSON.stringify(JSON.parse(s)[0].results)))')
  [ $first -eq 1 ] || echo ',' >> "$out"
  first=0
  printf '"%s":%s' "$t" "$rows" >> "$out"
done
echo '}}' >> "$out"
