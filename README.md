# Tôm Sú Kim Cương – Phạm Quyền (Cloudflare Pages + Functions + D1)

- FE: `public/` (HTML/CSS/JS thuần)
- BE: `functions/api/` (Pages Functions): `GET /api/products`, `GET /api/config`, `POST /api/orders`, `GET/PATCH /api/orders` (admin)
- DB: Cloudflare D1: `schema.sql` (cấu trúc, chạy lại an toàn) và `seed.sql` (sản phẩm + giá)

## Triển khai
```bash
npm i -g wrangler && wrangler login
wrangler d1 create tomsu-db          # copy database_id vào wrangler.toml
wrangler d1 execute tomsu-db --remote --file=schema.sql
wrangler d1 execute tomsu-db --remote --file=seed.sql
wrangler pages project create tom-su-kim-cuong --production-branch main
wrangler pages secret put ADMIN_TOKEN --project-name tom-su-kim-cuong   # mật khẩu xem đơn
wrangler pages secret put HOTLINE --project-name tom-su-kim-cuong       # tuỳ chọn, các biến khác xem bảng dưới
wrangler pages deploy public --project-name tom-su-kim-cuong
```
Chạy thử local: sao chép `.dev.vars.example` thành `.dev.vars` và điền giá trị, rồi:
```bash
wrangler d1 execute tomsu-db --local --file=schema.sql
wrangler d1 execute tomsu-db --local --file=seed.sql
wrangler pages dev public
```

**Cảnh báo:** `schema.sql` chạy lại bao nhiêu lần cũng không mất đơn. `seed.sql` xoá và nạp lại sản phẩm/giá (không chạm bảng `orders`), chỉ chạy khi muốn cập nhật giá. Sửa giá trong `seed.sql` trước khi chạy.

## Biến cấu hình (tất cả tạo dạng secret)
Vì repo có `wrangler.toml`, biến plaintext trên Dashboard bị khoá, nên mọi biến đều đặt bằng secret: `wrangler pages secret put <TÊN> --project-name tom-su-kim-cuong` hoặc Dashboard > Settings > Variables and Secrets > Encrypt. Không khai báo `[vars]` trong `wrangler.toml`.

| Biến | Bắt buộc | Ví dụ | Mục đích |
|---|---|---|---|
| `ADMIN_TOKEN` | Có | `matkhau-manh` | Mật khẩu dashboard |
| `HOTLINE` | Không | `0901234567` | Số hiển thị ở header, footer, nút gọi nổi (mobile) |
| `ZALO_PHONE` | Không | `0901234567` | Số Zalo cho nút chat (`zalo.me/<số>`) |
| `SHOP_NAME` | Không | `Tôm Sú Kim Cương` | Tên ở dòng đầu tin Telegram/Zalo |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Không (cặp) | `123:ABC`, `111,-100222` | Thông báo Telegram; chat id nhiều giá trị cách nhau dấu phẩy |
| `SMS_API_KEY`, `SMS_SECRET_KEY`, `SMS_BRANDNAME`, `SMS_TO` | Không (bộ đủ 4) | `...`, `...`, `TOMSU`, `0901234567,0907654321` | SMS qua eSMS.vn (SmsType 2, Brandname phải đăng ký); mỗi số nhận một SMS không dấu tối đa 160 ký tự |
| `ZALO_OA_TOKEN`, `ZALO_USER_ID` | Không (cặp) | | Zalo OA (token có hạn, phải làm mới định kỳ) |

Thiếu biến của kênh nào thì kênh đó tự tắt, đơn vẫn được lưu. Lỗi gửi được ghi `console.error` (tên kênh + HTTP status, không ghi token); xem bằng `wrangler pages deployment tail`.

**Sửa biến sau khi đã deploy:** đổi secret trên Dashboard rồi vào Deployments > "Retry deployment" (hoặc chạy lại `wrangler pages deploy public`). Biến chỉ có hiệu lực ở deployment mới. Không phải sửa code.

## Dashboard
Mở `https://<domain>/admin.html`, nhập `ADMIN_TOKEN`. Xem đơn (giờ Việt Nam), lọc, tìm, đổi trạng thái, xuất CSV.

## Telegram
1. Chat với @BotFather, lệnh `/newbot`, lấy token. Nhắn một tin cho bot (và thêm bot vào nhóm nếu muốn gửi vào nhóm).
2. Mở `https://api.telegram.org/bot<TOKEN>/getUpdates` để lấy `chat.id`.

## Chống spam / chi phí SMS
Form chỉ có honeypot. Khi bật SMS (tính phí mỗi tin), nên tạo Rate Limiting Rule trên Cloudflare: Security > WAF > Rate limiting rules, điều kiện URI Path = `/api/orders` và Method = `POST`, ví dụ 5 request/phút/IP, hành động Block.

Dashboard `/admin.html` chỉ dùng một `ADMIN_TOKEN` nên cần chống dò mật khẩu: thêm Rate Limiting Rule riêng cho `GET`/`PATCH` `/api/orders` (ví dụ 10 request/phút/IP, Block). File `public/_headers` đã đặt CSP, X-Frame-Options, nosniff, Referrer-Policy cho trang admin; API từ chối body > 10 KB (413).
