# ELO Alpha
## Chạy trên localhost
    npm install
    npm test
    npm run dev      # http://localhost:5173
## Cloud sync (tùy chọn)
Worker chỉ làm đăng nhập OAuth; file .elo đi thẳng từ trình duyệt lên cloud.
1. `cd worker && npx wrangler deploy`
2. Google Cloud Console: bật Drive API, tạo OAuth client "Web application", redirect URI `https://<worker>/google/callback`.
3. Dropbox App Console: tạo app "App folder", bật files.metadata.read, files.content.read, files.content.write; redirect URI `https://<worker>/dropbox/callback`.
4. `npx wrangler secret put` lần lượt: GOOGLE_ID, GOOGLE_SECRET, DROPBOX_ID, DROPBOX_SECRET.

Token chỉ nằm trong RAM; hết hạn thì kết nối lại.
Chưa có: OneDrive, QR có mật khẩu.

## Đưa lên web tĩnh
Cloudflare Pages (kết nối Git, không cần build trên máy):
- Build command: `npm run build`, output: `dist`
- Biến môi trường (tùy chọn): VITE_WORKER_URL = URL Worker

Hoặc tự chạy `npm install && npm run build` rồi upload thư mục `dist`.

Sau đó sửa ORIGIN trong worker/wrangler.toml thành địa chỉ web (vd https://elo.pages.dev, không có đường dẫn) và `npx wrangler deploy`.
