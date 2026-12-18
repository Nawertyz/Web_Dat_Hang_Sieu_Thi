/**
 * Outgoing email. The legacy API sent mail through Gmail SMTP; Workers reach SMTP over TCP
 * sockets (worker-mailer, ports 587/465). When SMTP is not configured or sending fails, the
 * message is kept in EmailOutbox instead of being lost, replacing the legacy pickup folder.
 * Business operations never fail because an email could not be sent.
 */
import { WorkerMailer } from 'worker-mailer';
import type { Env } from '../env';
import { formatVnd } from '../lib/money';
import { extractDeliveryLabel, extractPlainNote, htmlEncode, normalizeImagePath, orderCode } from '../lib/text';
import { formatVnDateTime, formatVnDateTimeSeconds } from '../lib/time';

export interface OutgoingEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export type EmailTransport = (env: Env, mail: OutgoingEmail) => Promise<void>;

const smtpTransport: EmailTransport = async (env, mail) => {
  const port = Number.parseInt(env.SMTP_PORT ?? '587', 10);
  const mailer = await WorkerMailer.connect({
    host: env.SMTP_HOST!,
    port,
    secure: port === 465,
    startTls: port !== 465,
    credentials: { username: env.SMTP_USER!, password: env.SMTP_PASS! },
    authType: 'plain',
  });
  try {
    await mailer.send({
      from: { name: env.MAIL_FROM_NAME ?? 'LYN Mart', email: env.MAIL_FROM_EMAIL ?? env.SMTP_USER! },
      to: { email: mail.to },
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
    });
  } finally {
    await mailer.close().catch(() => undefined);
  }
};

let transportOverride: EmailTransport | null = null;

/** Test hook: replaces SMTP with an in-memory transport. */
export function setEmailTransportForTests(transport: EmailTransport | null): void {
  transportOverride = transport;
}

export const isSmtpConfigured = (env: Env): boolean => Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS);

export async function sendEmail(env: Env, mail: OutgoingEmail): Promise<'sent' | 'queued'> {
  if (!mail.to) return 'queued';
  const transport = transportOverride ?? (isSmtpConfigured(env) ? smtpTransport : null);
  let error: string | null = transport ? null : 'SMTP chưa được cấu hình';
  if (transport) {
    try {
      await transport(env, mail);
      return 'sent';
    } catch (e) {
      error = e instanceof Error ? e.message.slice(0, 300) : 'Gửi email thất bại';
    }
  }
  await env.DB.prepare(
    `INSERT INTO EmailOutbox (ToEmail, Subject, BodyText, Status, LastError) VALUES (?, ?, ?, 'pending', ?)`,
  )
    .bind(mail.to, mail.subject, mail.text, error)
    .run();
  return 'queued';
}

const STATUS_COLORS: Record<string, string> = {
  'Chờ thanh toán QR': '#9A5B00',
  'Chờ xác nhận': '#1F5F8B',
  'Đã xác nhận': '#1F6F5C',
  'Đang chuẩn bị': '#5B4A8A',
  'Đang giao': '#5B4A8A',
  'Đã giao': '#2E7D4F',
  'Đã hủy': '#B42318',
};

export interface OrderEmailData {
  maDH: number;
  tenKH: string;
  trangThai: string;
  loaiThanhToan: string;
  diaChi: string;
  ghiChu: string | null;
  lyDoHuy: string | null;
  maCode: string | null;
  tongTien: number;
  hanThanhToan: string | null;
  items: Array<{ tenSP: string; hinhAnh: string | null; soLuong: number; donGia: number }>;
}

export function buildOrderEmail(order: OrderEmailData, title: string, baseUrl: string, includeQrHint = false) {
  const code = orderCode(order.maDH);
  const delivery = extractDeliveryLabel(order.ghiChu);
  const note = extractPlainNote(order.ghiChu);
  const rows = order.items
    .map((item) => {
      const img = normalizeImagePath(item.hinhAnh);
      const src = img.startsWith('http') ? img : `${baseUrl}${img}`;
      return `<tr>
  <td style="padding:10px;border-bottom:1px solid #E6E8EB"><img src="${htmlEncode(src)}" alt="" width="54" height="54" style="object-fit:contain;border:1px solid #E6E8EB;border-radius:6px;background:#fff"></td>
  <td style="padding:10px;border-bottom:1px solid #E6E8EB">${htmlEncode(item.tenSP)}</td>
  <td style="padding:10px;border-bottom:1px solid #E6E8EB;text-align:center">${item.soLuong}</td>
  <td style="padding:10px;border-bottom:1px solid #E6E8EB;text-align:right">${formatVnd(item.donGia)}</td>
</tr>`;
    })
    .join('');
  const block = (bg: string, border: string, html: string) =>
    `<div style="margin-top:12px;padding:12px;border-radius:8px;background:${bg};border:1px solid ${border}">${html}</div>`;
  const qrHint =
    includeQrHint && order.loaiThanhToan === 'QR'
      ? block(
          '#FFF8EB',
          '#F2D9A6',
          `<div><strong>Đơn hàng đang chờ thanh toán QR</strong></div><div>Số tiền: <strong>${formatVnd(order.tongTien)}</strong></div><div>Nội dung chuyển khoản: <strong>${code}</strong></div><div>Hạn thanh toán: <strong>${order.hanThanhToan ? formatVnDateTimeSeconds(order.hanThanhToan) : '--'}</strong></div>`,
        )
      : '';
  const html = `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${htmlEncode(title)}</title></head>
<body style="margin:0;background:#F5F6F7;font-family:Arial,Helvetica,sans-serif;color:#1D2430">
<div style="max-width:680px;margin:24px auto;background:#fff;border:1px solid #E6E8EB;border-radius:10px;overflow:hidden">
<div style="background:#C8102E;color:#fff;padding:16px 24px;font-size:20px;font-weight:700">LYN Mart</div>
<div style="padding:24px">
<h2 style="margin:0 0 8px;font-size:20px">${htmlEncode(title)}</h2>
<p>Xin chào ${htmlEncode(order.tenKH)},</p>
<div style="background:#F8F9FA;border:1px solid #E6E8EB;border-radius:8px;padding:14px;line-height:1.8">
<div><strong>Mã đơn hàng:</strong> ${code}</div>
<div><strong>Trạng thái:</strong> <span style="color:${STATUS_COLORS[order.trangThai] ?? '#374151'};font-weight:700">${htmlEncode(order.trangThai)}</span></div>
<div><strong>Hình thức thanh toán:</strong> ${htmlEncode(order.loaiThanhToan)}</div>
${delivery ? `<div><strong>Khung giờ giao:</strong> ${htmlEncode(delivery)}</div>` : ''}
<div><strong>Địa chỉ giao:</strong> ${htmlEncode(order.diaChi)}</div>
${note ? `<div><strong>Ghi chú:</strong> ${htmlEncode(note)}</div>` : ''}
</div>
${order.lyDoHuy ? block('#FEF3F2', '#FECDCA', `<strong>Lý do hủy:</strong> ${htmlEncode(order.lyDoHuy)}`) : ''}
${order.maCode ? block('#F2F7F5', '#C9DED6', `<strong>Mã giảm giá:</strong> ${htmlEncode(order.maCode)}`) : ''}
${qrHint}
<table style="width:100%;border-collapse:collapse;margin-top:16px"><thead><tr>
<th style="text-align:left;padding:10px;border-bottom:2px solid #E6E8EB">Ảnh</th>
<th style="text-align:left;padding:10px;border-bottom:2px solid #E6E8EB">Sản phẩm</th>
<th style="text-align:center;padding:10px;border-bottom:2px solid #E6E8EB">SL</th>
<th style="text-align:right;padding:10px;border-bottom:2px solid #E6E8EB">Đơn giá</th></tr></thead><tbody>${rows}</tbody></table>
<p style="margin-top:16px;font-size:18px;font-weight:700;color:#C8102E">Tổng tiền: ${formatVnd(order.tongTien)}</p>
</div></div></body></html>`;
  const lines = [
    `LYN Mart - ${title}`,
    `Mã đơn hàng: ${code}`,
    `Trạng thái: ${order.trangThai}`,
    `Hình thức thanh toán: ${order.loaiThanhToan}`,
    delivery ? `Khung giờ giao: ${delivery}` : '',
    `Địa chỉ giao: ${order.diaChi}`,
    note ? `Ghi chú: ${note}` : '',
    order.lyDoHuy ? `Lý do hủy: ${order.lyDoHuy}` : '',
    order.maCode ? `Mã giảm giá: ${order.maCode}` : '',
    '',
    'Sản phẩm:',
    ...order.items.map((i) => `- ${i.tenSP}: ${i.soLuong} x ${formatVnd(i.donGia)}`),
    `Tổng tiền: ${formatVnd(order.tongTien)}`,
  ].filter((line, index, all) => line !== '' || all[index - 1] !== '');
  return { subject: `${title} - ${code} - LYN Mart`, html, text: lines.join('\n') };
}

export function buildAccountLockEmail(name: string, locked: boolean, reason: string, atIso: string) {
  const title = locked ? 'Tài khoản của bạn đã bị khóa' : 'Tài khoản của bạn đã được mở khóa';
  const body = locked
    ? `Tài khoản LYN Mart của bạn đã bị khóa lúc ${formatVnDateTime(atIso)}.`
    : `Tài khoản LYN Mart của bạn đã được mở khóa lúc ${formatVnDateTime(atIso)}. Bạn có thể đăng nhập và mua sắm bình thường.`;
  const reasonHtml = locked
    ? `<p style="background:#FEF3F2;border:1px solid #FECDCA;border-radius:8px;padding:12px"><strong>Lý do khóa:</strong> ${htmlEncode(reason)}</p>`
    : '';
  const html = `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><title>${htmlEncode(title)}</title></head>
<body style="margin:0;background:#F5F6F7;font-family:Arial,Helvetica,sans-serif;color:#1D2430">
<div style="max-width:620px;margin:24px auto;background:#fff;border:1px solid #E6E8EB;border-radius:10px;overflow:hidden">
<div style="background:#C8102E;color:#fff;padding:16px 24px;font-size:20px;font-weight:700">LYN Mart</div>
<div style="padding:24px;line-height:1.7"><h2 style="margin:0 0 8px;font-size:20px">${htmlEncode(title)}</h2>
<p>Xin chào ${htmlEncode(name)},</p><p>${htmlEncode(body)}</p>${reasonHtml}
<p>Nếu cần hỗ trợ, vui lòng phản hồi email này hoặc liên hệ cửa hàng.</p></div></div></body></html>`;
  const text = [title, `Xin chào ${name},`, body, locked ? `Lý do khóa: ${reason}` : ''].filter(Boolean).join('\n');
  return { subject: `[LYN Mart] ${locked ? 'Thông báo khóa tài khoản' : 'Thông báo mở khóa tài khoản'}`, html, text };
}

export function buildPasswordResetEmail(name: string, code: string) {
  const text = `Xin chào ${name},\nMã đặt lại mật khẩu LYN Mart của bạn là: ${code}\nMã có hiệu lực trong 10 phút và chỉ dùng được một lần. Nếu bạn không yêu cầu, hãy bỏ qua email này.`;
  const html = `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><title>Mã đặt lại mật khẩu</title></head>
<body style="font-family:Arial,Helvetica,sans-serif;color:#1D2430;background:#F5F6F7;margin:0">
<div style="max-width:560px;margin:24px auto;background:#fff;border:1px solid #E6E8EB;border-radius:10px;padding:24px;line-height:1.7">
<p>Xin chào ${htmlEncode(name)},</p><p>Mã đặt lại mật khẩu LYN Mart của bạn:</p>
<p style="font-size:28px;font-weight:700;letter-spacing:6px">${code}</p>
<p>Mã có hiệu lực trong 10 phút và chỉ dùng được một lần. Nếu bạn không yêu cầu, hãy bỏ qua email này.</p></div></body></html>`;
  return { subject: '[LYN Mart] Mã đặt lại mật khẩu', html, text };
}
