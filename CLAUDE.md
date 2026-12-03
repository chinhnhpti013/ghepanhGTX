# CLAUDE.md — Ghép ảnh Giám định Giấy Tờ Xe (GTX) PTI

## Mục đích

Tạo bộ ảnh giám định giấy tờ xe ô tô PTI chuẩn định dạng từ ảnh giấy tờ, xuất file PDF.
Danh mục giấy tờ được **định nghĩa sẵn trong dự án** (file `doc_types.json`) — không cần
file Excel GTX nữa. Danh mục **bổ sung được**: sửa file JSON, hoặc thêm ngay trên giao diện web.

**Kích hoạt khi người dùng:**
- Upload ảnh giấy tờ xe và gõ "tạo ảnh GTX"
- Yêu cầu "ghép ảnh GTX", "tạo bản ảnh giấy tờ xe", "tạo ảnh giám định giấy tờ"
- Có các ảnh đặt tên theo tiền tố `1.1`, `1.2`, `2.1`, `3.1`, `4`, `5`… và yêu cầu tạo ảnh
- Đề cập đến "bản ảnh GTX", "ảnh giấy tờ xe PTI", "ghép ảnh GTX"

---

## Đầu vào

### 1. File ảnh / PDF — đặt tên theo tiền tố danh mục

Tên file bắt đầu bằng **tiền tố** khớp bảng danh mục: `{tiền tố}.jpg` / `{tiền tố}.pdf`
Ví dụ: `1.1.jpg`, `1.2.jpg`, `2.1.jpg`, `4.pdf`

File PDF tự động chuyển sang ảnh bằng PyMuPDF (`pip install PyMuPDF`), mỗi trang PDF thành 1 ảnh.

### 2. Thông tin giám định (nhập trực tiếp)

| Thông tin | Nguồn | Bắt buộc | Dùng cho |
|-----------|-------|----------|----------|
| Biển số xe (BKS) | Ô "Biển số xe" trên web, hoặc tham số `bks=` khi chạy script | ✅ | Bộ ảnh + Biên bản |
| Giám định viên | Ô "Giám định viên", hoặc `gdv=` | — | Bộ ảnh + Biên bản |
| Ngày giám định | Ô "Ngày giám định", hoặc `ngay=` | — | Bộ ảnh + Biên bản |
| **Ngày tổn thất** | Ô "Ngày tổn thất" (date picker) | — | Biên bản |
| **Địa điểm tổn thất** | Ô "Địa điểm tổn thất" | — | Biên bản |
| **Tên lái / chủ xe** | Ô "Tên lái / chủ xe" | — | Biên bản |
| **SĐT lái / chủ xe** | Ô "SĐT lái / chủ xe" | — | Biên bản |

BKS được chuẩn hoá bằng `normalize_bks()` (regex `\d{2}[A-Z]{1,2}-?\d{3,5}\.?\d*`),
dùng cho tiêu đề mỗi trang và tên file output `GiamDinh_GiayToXe_{BKS}.pdf`.

### 3. Thông tin thêm cho Biên bản giám định (khối gập trên web, đều không bắt buộc)

Số GPLX · SĐT giám định viên · Số hồ sơ ·
Gara / Địa điểm giám định · Phòng / Khu vực giám định · Ý kiến của các bên.

> Các trường này chỉ dùng cho **Biên bản giám định** (mục riêng bên dưới), không
> ảnh hưởng bộ ảnh giấy tờ.

---

## Danh mục tiền tố

Caption lấy từ danh mục này. Có **3 lớp**, lớp sau ghi đè lớp trước khi trùng tiền tố:

| # | Nguồn | Phạm vi | Dùng khi |
|---|-------|---------|----------|
| 1 | `BUILTIN_DOC_TYPES` trong `gtx_gen.py` | Dự phòng | Chỉ dùng khi thiếu `doc_types.json` |
| 2 | **`doc_types.json`** | Toàn dự án, mọi người dùng | Bổ sung hạng mục chính thức, lâu dài |
| 3 | Ô **"Thêm hạng mục"** trên web | Riêng trình duyệt đang dùng | Hạng mục phát sinh, không cần deploy lại |

### Cách 1 — sửa `doc_types.json` (khuyến nghị cho hạng mục cố định)

```json
{
  "items": {
    "9": "Biên bản hiện trường",
    "3.7": "Xác minh bằng lái bổ sung"
  }
}
```

Thêm dòng vào mục `items`, lưu file, khởi động lại server (hoặc commit + push để Render
deploy lại). Khóa bắt đầu bằng `_` chỉ là ghi chú, chương trình bỏ qua.

### Cách 2 — thêm trên giao diện web (nhanh, không cần deploy)

Trong khối **"Danh mục tiền tố"**, nhập Tiền tố + Tên hạng mục rồi bấm **"+ Thêm hạng mục"**.
Hạng mục mới gắn nhãn *tự thêm*, có nút `×` để bỏ, được lưu trong `localStorage` của
trình duyệt đó và tự gửi kèm mỗi lần tạo PDF.

> Lưu ý: hạng mục thêm kiểu này **chỉ có trên máy/trình duyệt đó**, không chia sẻ cho
> đồng nghiệp và sẽ mất nếu xóa dữ liệu duyệt web. Muốn dùng chung thì đưa vào `doc_types.json`.

### Cách 3 — tham số `--them` khi chạy script

```powershell
python gtx_gen.py --bks "14K-240.48" --them "9=Biên bản hiện trường" --them "3.7=Xác minh bằng lái"
```

### Quy tắc tiền tố

- Dạng số: `9` hoặc `3.7` (tối đa 3 chữ số mỗi phần)
- Chữ số đầu = nhóm, quyết định layout (xem bảng Layout bên dưới)
- Tiền tố mới thuộc nhóm có sẵn thì theo layout của nhóm đó; nhóm từ 4 trở lên luôn 1 ảnh/trang

### Bảng danh mục hiện tại

| Tiền tố | Tên hạng mục | Layout |
|---------|--------------|--------|
| `1.1` | Đăng ký xe mặt trước | 4 ảnh/trang · A4 ngang |
| `1.2` | Đăng ký xe mặt sau | 4 ảnh/trang · A4 ngang |
| `1.3` | Bằng lái mặt trước | 4 ảnh/trang · A4 ngang |
| `1.4` | Bằng lái mặt sau | 4 ảnh/trang · A4 ngang |
| `1.5` | Căn cước công dân lái xe | 4 ảnh/trang · A4 ngang |
| `1.6` | Căn cước công dân lái xe | 4 ảnh/trang · A4 ngang |
| `2.1` | Giấy chứng nhận đăng kiểm A5 mặt trước | 2 ảnh/trang · A4 dọc |
| `2.2` | Giấy chứng nhận đăng kiểm A5 mặt sau | 2 ảnh/trang · A4 dọc |
| `2.3` | Giấy chứng nhận bảo hiểm A5 mặt trước | 2 ảnh/trang · A4 dọc |
| `2.4` | Giấy chứng nhận bảo hiểm A5 mặt sau | 2 ảnh/trang · A4 dọc |
| `3.1` | Xác minh bằng lái | 4 ảnh/trang · A4 dọc |
| `3.2` | Xác minh bằng lái | 4 ảnh/trang · A4 dọc |
| `3.3` | Xác minh bằng lái | 4 ảnh/trang · A4 dọc |
| `3.4` | Xác minh bằng lái | 4 ảnh/trang · A4 dọc |
| `3.5` | Xác minh bằng lái | 4 ảnh/trang · A4 dọc |
| `3.6` | Xác minh bằng lái | 4 ảnh/trang · A4 dọc |
| `4` | Giấy chứng nhận bảo hiểm A4 | 1 ảnh/trang · A4 dọc |
| `5` | Xác minh thanh toán phí bảo hiểm | 1 ảnh/trang · A4 dọc |
| `6` | Giấy chứng nhận kiểm định XCG A4 | 1 ảnh/trang · A4 dọc |
| `7` | Biên bản bàn giao xe mới | 1 ảnh/trang · A4 dọc |
| `8` | Giấy xác nhận quyền thụ hưởng Ngân hàng | 1 ảnh/trang · A4 dọc |

Caption in trên ảnh = `{tiền tố}. {tên hạng mục}` — ví dụ `1.1. Đăng ký xe mặt trước`.

> **Tiền tố ngoài danh mục** (ví dụ `9.1.jpg` khi chưa khai báo): code lấy tên của mục gần
> nhất phía trước trong cùng nhóm; nếu không có thì fallback `"Hạng mục 9.1"`. Giao diện web
> đánh dấu đỏ "tiền tố không có trong danh mục" ngay khi chọn file.
> → Cách xử lý: bổ sung tiền tố theo một trong 3 cách ở trên.

---

## Layout tự động theo nhóm (số nguyên đầu của tiền tố)

| Nhóm | Layout | Số ảnh/trang | Ghi chú |
|------|--------|--------------|---------|
| **1** | A4 NGANG | 4 ảnh (2 cột × 2 hàng) | Tất cả ảnh nhóm 1.x ghép vào 1 trang ngang |
| **2** | A4 DỌC | 2 ảnh (1 cột × 2 hàng) | Tất cả ảnh nhóm 2.x ghép vào 1 trang dọc |
| **3** | A4 DỌC | 4 ảnh (2 cột × 2 hàng) | Tất cả ảnh nhóm 3.x ghép vào 1 trang dọc |
| **≥ 4 (4, 5, 6, 7, 8…)** | A4 DỌC | 1 ảnh/trang | Mỗi ảnh/trang riêng biệt |

**Quy tắc phân trang:**
- Nhóm 1: tối đa 4 ảnh/trang A4 ngang (2 cột × 2 hàng); nếu >4 ảnh thì tạo thêm trang
- Nhóm 2: tối đa 2 ảnh/trang A4 dọc (1 cột × 2 hàng); nếu >2 ảnh thì tạo thêm trang
- Nhóm 3: tối đa 4 ảnh/trang A4 dọc (2 cột × 2 hàng); nếu >4 ảnh thì tạo thêm trang
- Nhóm ≥ 4: mỗi ảnh 1 trang A4 dọc riêng biệt (kể cả từng trang của file PDF nhiều trang)

---

## Thiết kế trang

### Header
- Nền blue `(0, 112, 192)` — xanh blue tiêu chuẩn (đã đổi từ navy `(0,32,96)`)
- Logo PTI SOS góc trái (107px = 89×1.2, nền trong suốt)
- Tiêu đề: `Giám định Giấy tờ xe ô tô biển kiểm soát: {BKS}` — 16pt bold trắng, **căn giữa** vùng text
- GĐV: `Giám định viên: {tên} - Ngày: {ngày}` — 12pt trắng, **căn giữa** vùng text

### Caption
- Nền: **TRẮNG** `(255, 255, 255)`
- Chữ: **ĐEN** `(0, 0, 0)`, 11pt, căn giữa
- Đường kẻ xám `(200, 200, 200)` phân tách ảnh và caption

### Footer
- Nền trắng
- Trái: `Phòng Cứu hộ & Giám định tại khu vực Quảng Ninh` — 10pt xám
- Phải: `Trang X/Y` — 10pt italic đen, căn sát mép phải (cách MARGIN)

---

## Thông số kỹ thuật

```python
DPI = 150
PORTRAIT_W, PORTRAIT_H   = 1240, 1753   # A4 dọc
LANDSCAPE_W, LANDSCAPE_H = 1753, 1240   # A4 ngang
MARGIN    = 30
LOGO_PX   = 107          # 89 * 1.2 (tăng 20%)
HEADER_H  = 130
FOOTER_H  = 50
CAPTION_H = 38
BLUE  = (0, 112, 192)   # blue tiêu chuẩn (đổi từ navy (0,32,96))
WHITE = (255, 255, 255)
BLACK = (0, 0, 0)
GRAY  = (200, 200, 200)
FONT_DIR   = r"C:\Windows\Fonts"   # Windows — arial.ttf / arialbd.ttf / ariali.ttf
FONT_LOCAL = "fonts/"              # Be Vietnam Pro kèm repo (Linux/hosting)
```

---

## Cách dùng

### A. Giao diện web (khuyến nghị)

```powershell
cd "d:\MCP\Claude Code\anh-giay-to-xe"
pip install -r requirements.txt
python app.py
```

**Màn hình 1 — nhập liệu:** mở http://127.0.0.1:5000 → (1) chọn ảnh/PDF, (2) nhập biển số
xe + GĐV + ngày giám định + ngày/địa điểm tổn thất (và khối "Thông tin thêm cho Biên bản
giám định" nếu cần), (3) bấm **Tạo PDF giám định**.

**Màn hình 2 — kết quả, 2 tab:**
- **Bản ảnh giấy tờ** — PDF bộ ảnh như trước, xem trước và tải về.
- **Biên bản giám định** — biên bản mẫu `BM.PTI.CG.02.08a`, xem trước, ký tay và tải về
  (xem mục "Biên bản giám định" bên dưới).

Biên bản được dựng sẵn ngay khi tạo xong bộ ảnh, nên bấm sang tab là thấy luôn; trang
cũng tự cuộn tới vùng xem trước. Chạm vào ảnh từng trang để mở cỡ lớn.

Góc phải dưới trang có nút **"Trợ lý GĐV"** mở cửa sổ chat tra cứu nghiệp vụ ngay
trên trang, kèm nút đọc câu trả lời thành tiếng và nút micro để hỏi bằng giọng nói
(xem mục "Trợ lý nổi trên trang GTX").

Giao diện tự nạp danh mục từ endpoint `/doc-types` (trả về `BUILTIN_DOC_TYPES` đã ghi đè
bởi `doc_types.json`), nên bảng danh mục và nhãn hạng mục trên từng file luôn khớp server.
Hạng mục tự thêm nằm ở `localStorage` và gửi kèm request qua trường `extra`.

### B. Chạy script trực tiếp

1. Cài thư viện: `pip install Pillow reportlab numpy PyMuPDF -q`
2. Đặt ảnh JPG/PNG + PDF vào thư mục `input\` (logo ở `assets\logo-ptisos.png`)
3. Chạy với tham số dòng lệnh:

```powershell
python gtx_gen.py --bks "14K-240.48" --gdv "Nguyễn Văn Hướng" --ngay "14/11/2026"
```

| Tham số | Mặc định | Ý nghĩa |
|---------|----------|---------|
| `--images` | `input\` | Thư mục ảnh JPG/PNG + PDF |
| `--logo` | `assets\logo-ptisos.png` | Logo PTI SOS |
| `--out` | `output\GiamDinh_GiayToXe.pdf` | File PDF xuất ra (tự chèn BKS vào tên) |
| `--bks` | *(trống)* | Biển số xe |
| `--gdv` | *(trống)* | Giám định viên |
| `--ngay` | *(trống)* | Ngày giám định |
| `--them` | — | Bổ sung hạng mục, lặp lại được: `--them "9=Biên bản hiện trường"` |

4. Output PDF xuất ra thư mục `output\`

---

## Biên bản giám định (mẫu `BM.PTI.CG.02.08a`)

Màn hình 2, tab **Biên bản giám định** dựng bản PDF theo đúng mẫu PTI
*Quy trình giám định bảo hiểm xe cơ giới – BM.PTI.CG.02.08a*:

```
[logo PTI] TỔNG CÔNG TY CỔ PHẦN BẢO HIỂM BƯU ĐIỆN / Số 95, Trần Thái Tông… / Tel: 1900545475
                       BIÊN BẢN GIÁM ĐỊNH THIỆT HẠI
Hôm nay, ngày {ngay} tại : {dia_diem_gd}
Chúng tôi gồm có:
  1/ {gdv}        GĐV {phong}, SĐT: {sdt_gdv}
  2 {chu_xe}      là Đại diện: Chủ xe/lái xe BKS : {bks} , SĐT {sdt_chu_xe}
Giám định thiệt hại xe ô tô BKS {bks} bị tổn thất ngày : {ngay_ton_that}
Tại : {dia_diem_ton_that}
1. Thông tin tai nạn : Theo Thông báo tai nạn và yêu cầu bồi thường
2. Hạng mục giám định : (Theo các phụ lục đính kèm)   → bảng 10 dòng để trống
3. Ý kiến của các bên tham gia giám định:  {y_kien} hoặc dòng kẻ chấm
4. Đơn vị sửa chữa: Gara {dia_diem_gd} / Đ/c … SĐT liên hệ …
        LÁI XE/CHỦ XE                GIÁM ĐỊNH VIÊN PTI     ← vị trí chèn chữ ký
[DẤU VẾT KIỂM CHỨNG CHỮ KÝ ĐIỆN TỬ]                        ← chỉ có ở bản đã ký
```

Bản chưa ký có watermark chéo **"BẢN XEM TRƯỚC — CHƯA KÝ"**; bản đã ký bỏ watermark.
Xem trước hiển thị bằng **ảnh từng trang** (không dùng `<iframe>` PDF) để chạy được cả
trên trình duyệt điện thoại — nơi biên bản thường được ký tại hiện trường.

### Ký tay (signature pad)

- Hai ô ký riêng: **Lái xe/Chủ xe** và **Giám định viên PTI**, mỗi ô có nút *Xoá / Ký lại*.
- HTML5 Canvas + Pointer Events (ngón tay, bút cảm ứng, chuột), `touch-action: none`.
- Nét ký được lưu theo toạ độ nên vẫn còn khi xoay máy / bật bàn phím ảo (canvas vẽ lại).
- Xuất **PNG nền trong suốt**, đã cắt sát nét ký, rồi chèn đúng vị trí ô ký của mẫu.
- Trước khi ký: khối **"Xác nhận thông tin trước khi ký"** hiện lại BKS, họ tên, số GPLX,
  ngày/địa điểm tổn thất… và ô tích bắt buộc *"Tôi đã đọc và đồng ý nội dung biên bản"*.

### Dấu vết kiểm chứng

In ở cuối biên bản đã ký và tải về được dưới dạng `*_kiemchung.json`:

| Mục | Nguồn |
|-----|-------|
| Mã hồ sơ | ô "Số hồ sơ" |
| Thời điểm ký (giờ VN / UTC) | đồng hồ máy chủ |
| Giờ trên thiết bị người ký | trình duyệt |
| Toạ độ GPS | `navigator.geolocation` (từ chối vẫn ký được, ghi rõ lý do) |
| Thiết bị / trình duyệt | User-Agent + nền tảng + độ phân giải |
| Địa chỉ IP phiên ký | `X-Forwarded-For` hoặc `remote_addr` |
| Mã kiểm chứng (SHA-256) | băm toàn bộ dữ liệu ký — in lên biên bản |
| Mã băm file PDF đã ký | SHA-256 của file trả về — chỉ có trong JSON/giao diện |

### Endpoint

| Endpoint | Vào | Ra |
|----------|-----|-----|
| `POST /bien-ban` | các trường biên bản | JSON `{name, pdf(base64), pages[PNG base64], file_hash}` — bản chưa ký |
| `POST /bien-ban/ky` | thêm `sig_khach`, `sig_gdv` (dataURL PNG), `dong_y=1`, `audit` (JSON) | JSON `{name, pdf, pages, audit}` — bản đã ký |

---

## Chatbot tra cứu nghiệp vụ (`/chatbot`)

Trang thứ hai của web app: trợ lý hỏi đáp cho **giám định — bồi thường bảo hiểm xe
cơ giới**, tra cứu kho hỏi đáp nội bộ đặt trong thư mục `data/`.

```powershell
cd "d:\MCP\Claude Code\anh-giay-to-xe"
python app.py
# mở http://127.0.0.1:5000/chatbot   (hoặc bấm "💬 Trợ lý nghiệp vụ" ở trang GTX)
```

### Nguồn dữ liệu

File CSV/XLSX trong `data/` — hiện dùng *Kho hỏi đáp bảo hiểm phi nhân thọ – xe cơ
giới*, **1.025 mục**. Cột bắt buộc:

| Cột | Vai trò |
|-----|---------|
| `Mã` | Mã mục (VD `GD-045`) — in kèm mọi câu trả lời để kiểm chứng, tra trực tiếp được |
| `Câu hỏi` · `Trả lời` | Nội dung; thiếu một trong hai thì dòng bị bỏ qua |
| `Căn cứ / nguồn` | Căn cứ pháp lý, hiển thị dưới câu trả lời |
| `Mảng` · `Nghiệp vụ` · `Chủ đề` | Phân loại, dùng cho bộ lọc và câu hỏi liên quan |
| `Đối tượng` · `Mức độ` · `Loại nội dung` | Phân loại phụ, dùng cho bộ lọc |

`find_data_file()` tự chọn CSV lớn nhất trong `data/`, chỉ dùng XLSX khi không có CSV
(đọc XLSX cần `openpyxl`). Thay/bổ sung kho: sửa file rồi `POST /api/chat/reload`
(hoặc khởi động lại server) — **không phải sửa code**.

### Hai lớp trả lời

| Lớp | Khi nào dùng | Đặc điểm |
|-----|--------------|----------|
| **Kho** (mặc định) | Luôn chạy | Tìm kiếm nội bộ, trích **nguyên văn** câu trả lời + mã mục + căn cứ. Không cần internet, không cần API key, không bao giờ bịa |
| **AI tổng hợp** (tuỳ chọn) | Khi bật công tắc *AI tổng hợp* trên giao diện **và** có `ANTHROPIC_API_KEY` | RAG: lấy 8 mục liên quan nhất làm ngữ cảnh rồi để Claude (`claude-opus-5-5`, đổi qua biến môi trường `CHAT_MODEL`) diễn đạt thành câu trả lời liền mạch, bắt buộc trích mã `[GD-045]` |

Không có API key thì công tắc AI bị khoá và ghi rõ lý do; lỗi gọi API (sai key, hết
hạn mức, mất mạng) tự **hạ cấp về lớp kho** kèm dòng thông báo, không bao giờ để
người dùng mất câu trả lời.

### Cách xếp hạng kết quả (`chatbot.py`)

BM25F có xử lý riêng cho tiếng Việt. Ba điểm quan trọng khi sửa code:

1. **Chấm điểm theo cụm 2 âm tiết, không theo âm tiết đơn.** Sau khi bỏ dấu, âm tiết
   đơn rất nhập nhằng ("miễn" ~ "miền", "kiểm" trong *đăng kiểm* ~ *kiểm tra*). Cụm
   2 âm tiết được lập chỉ mục cho mọi trường với trọng số `BIGRAM_BOOST`, âm tiết đơn
   bị hạ xuống `UNIGRAM_SCALE`.
2. **Cụm chỉ được ghép từ hai âm tiết liền kề trong văn bản gốc** (`analyze()`). Nếu
   ghép sau khi đã loại từ chức năng sẽ sinh cụm giả: *"xe không có đăng kiểm thì được
   bồi thường"* → `kiem_boi` (vô nghĩa).
3. **`STOPWORDS` phải cực kỳ thận trọng.** Chỉ đưa vào âm tiết mà *mọi* biến thể dấu
   đều là từ chức năng. Các âm tiết **không** được coi là từ chức năng — vì chúng là
   một nửa của thuật ngữ nghiệp vụ:
   `boi` (bồi thường) · `tai` (tai nạn) · `co` (cơ giới) · `va` (va chạm) ·
   `cua` (cửa xe) · `cau` (yêu cầu) · `tra` (chi trả) · `can` (căn cứ) ·
   `dang` (đăng kiểm) · `tu` (tự gây) · `moi` (thay mới) · `ma` (mã) · `bao` (bảo hiểm).

Ngoài ra:

- **Từ đồng nghĩa nghiệp vụ** (`SYNONYM_GROUPS`): giám định viên gọi *"miễn thường"*
  nhưng kho ghi *"mức khấu trừ"*; *"bồi thường tối đa"* ↔ *"mức trách nhiệm"*;
  VCX / TNDS / GPLX / GĐV / BKS / XCG… Thiếu nhóm nào thì bổ sung vào danh sách này.
- **Cộng điểm khớp nguyên văn**, cộng thêm nếu khớp ngay trong *câu hỏi* của mục.
- **Tra trực tiếp theo mã**: gõ `GD-045` ra đúng mục đó.
- **Ngữ cảnh hội thoại**: câu hỏi ngắn hoặc mở đầu bằng *"còn / vậy / thế / nếu…"*
  được nối thêm từ khoá của câu hỏi trước (trọng số 0.35 / 1.0 — đã đo để không kéo
  lệch khi người dùng đổi hẳn chủ đề).
- **Độ tin cậy** = độ phủ cụm từ của kết quả đầu: `cao` ≥ 62%, `trung_binh` ≥ 30%,
  dưới đó là `thap` và giao diện cảnh báo *"kho chưa có mục nào khớp rõ"*.

### Endpoint

| Endpoint | Vào | Ra |
|----------|-----|-----|
| `GET /chatbot` | — | Trang chat |
| `GET /api/chat/meta` | — | `{total, source, facets, ai:{available,reason,model}, samples}` |
| `POST /api/chat/ask` | JSON `{q, filters:{mang,nghiep_vu,doi_tuong,muc_do}, history:[{role,content}], ai:bool}` | `{mode:"kho"\|"ai", answer, confidence, coverage, source, hits[], related[], fallback?}` |
| `GET /api/chat/doc/<ma>` | mã mục | Mục đầy đủ + mục liên quan |
| `POST /api/chat/reload` | — | Nạp lại kho sau khi sửa file `data/` |

### Trợ lý nổi trên trang GTX (cửa sổ chat góc phải)

Ngoài trang `/chatbot` đầy đủ, trang ghép ảnh GTX (`/`) có **nút tròn "Trợ lý GĐV"**
góc phải dưới, mở ra cửa sổ chat ngay trên trang, không phải rời khỏi việc đang làm.
Cùng kho hỏi đáp, cùng endpoint `/api/chat/*`.

Nhúng bằng **một dòng** trước `</body>` của trang bất kỳ:

```html
<script src="/assets/tro-ly.js" defer></script>
```

Script tự nạp `assets/tro-ly.css`, `assets/doc-tieng.js`, `assets/nghe-tieng.js`;
app.py phục vụ thư mục này qua route `GET /assets/<file>`.

| File | Vai trò |
|------|---------|
| `assets/tro-ly.js` | Dựng nút nổi + panel chat, gọi API, lưu hội thoại vào `localStorage` (`gtx_troly_v1`) |
| `assets/tro-ly.css` | Giao diện widget; điện thoại (≤600px) panel chiếm toàn màn hình, ẩn nút nổi |
| `assets/doc-tieng.js` | Đọc câu trả lời thành tiếng (`window.DocTieng`) |
| `assets/nghe-tieng.js` | Hỏi bằng giọng nói (`window.NgheTieng`) |

Mở bằng mã: `TroLy.mo()` · `TroLy.dong()` · `TroLy.hoi('câu hỏi')`.

### Đọc câu trả lời thành tiếng (`assets/doc-tieng.js`)

Dùng Web Speech API ngay trong trình duyệt — **không gửi dữ liệu lên dịch vụ ngoài,
không tốn phí, chạy cả khi không có `ANTHROPIC_API_KEY`**. Có ở cả trang `/chatbot`
lẫn widget nổi:

- Mỗi câu trả lời có nút **🔊 Đọc**; bấm lần nữa (hoặc "Dừng đọc") thì im.
- Nút **🔊 Giọng đọc** mở thanh cài đặt: **tự đọc câu trả lời mới**, chọn giọng,
  tốc độ 0.6×–1.6×. Cài đặt lưu ở `localStorage` khoá `gtx_tts_v1`.
- Chuyển tab hoặc đóng panel thì dừng đọc, không để tiếng vọng từ tab đã ẩn.

`DocTieng.chuyen()` làm sạch văn bản trước khi đọc, vì câu trả lời trong kho viết cho
người đọc bằng mắt:

| Trong kho | Máy đọc thành |
|-----------|---------------|
| `**Kết luận:**` | "Kết luận:" (bỏ dấu in đậm) |
| `[GD-045]` | "mã G D 045" |
| `VCX` · `TNDS` · `GĐV` · `BKS` · `HSBT` · `NĐ` | "vật chất xe" · "trách nhiệm dân sự" · "giám định viên" · "biển kiểm soát" · "hồ sơ bồi thường" · "Nghị định" |
| `20%` · `≥` | "20 phần trăm" · "lớn hơn hoặc bằng" |
| Bảng `\| Thân vỏ \| 70% \|` | "Thân vỏ, 70 phần trăm." |

Bảng viết tắt là hằng `VIET_TAT` — thiếu từ nào thì bổ sung vào đó. Văn bản dài được
cắt thành đoạn ≤180 ký tự rồi đọc nối tiếp, vì Chrome/Edge hay cắt ngang câu quá dài.

Máy chưa cài giọng tiếng Việt thì thanh cài đặt báo rõ và chỉ cách thêm giọng; trình
duyệt không có Web Speech API (Firefox cũ) thì mọi nút đọc tự ẩn, phần tra cứu không đổi.

### Hỏi bằng giọng nói (`assets/nghe-tieng.js`)

Nút **micro** cạnh ô nhập (ẩn nếu trình duyệt không có `SpeechRecognition` — Firefox).
Nói xong trợ lý tự gửi câu hỏi. Chuỗi đọc được chuẩn hoá để nhận ra biển số:
"mười bốn A một hai ba chấm bốn năm" → `14A-123.45`. Chrome/Edge gửi âm thanh lên máy
chủ nhận dạng của trình duyệt nên cần Internet; phần tra cứu vẫn chạy nội bộ như khi gõ.

### Cấu trúc code (`chatbot.py`)

| Thành phần | Vai trò |
|-----------|---------|
| `strip_tone` / `norm` | Bỏ dấu, chuẩn hoá chuỗi (giữ `/ . - %` cho số hiệu văn bản) |
| `STOPWORDS` / `WEAK` | Từ chức năng bỏ hẳn / âm tiết phổ biến chỉ hạ điểm |
| `SYNONYM_GROUPS` · `expand_query` | Từ đồng nghĩa, viết tắt nghiệp vụ và mở rộng truy vấn |
| `analyze` / `tokenize` | Cắt thành âm tiết + cụm 2 âm tiết liền kề |
| `is_followup` / `last_user` | Nhận diện câu hỏi tiếp nối, lấy đúng lượt hỏi trước |
| `find_data_file` / `load_rows` | Tìm và đọc kho trong `data/` (CSV, hoặc XLSX qua `openpyxl`) |
| `Kho.search` | Xếp hạng BM25F + cộng điểm cụm từ + lọc phân loại + đo độ phủ |
| `Kho.facets` / `Kho.related` | Dữ liệu bộ lọc / câu hỏi cùng chủ đề |
| `answer_local` | Trả lời bằng trích nguyên văn kho (lớp mặc định) |
| `SYSTEM_PROMPT` · `answer_ai` | Lớp AI (RAG) — **sửa quy tắc trả lời của AI ở `SYSTEM_PROMPT`** |
| `ai_available` | Kiểm tra có thư viện `anthropic` + thông tin xác thực hay không |

Chạy thử nhanh không cần web: `python chatbot.py "xe hết hạn đăng kiểm có được bồi thường VCX không"`

---

## Cấu trúc code (`gtx_gen.py`)

| Thành phần | Vai trò |
|-----------|---------|
| `BUILTIN_DOC_TYPES` | Bảng tiền tố → tên hạng mục, bản dự phòng trong code |
| `load_doc_types(path)` | Nạp `doc_types.json` ghi đè lên bảng dự phòng → `DOC_TYPES` |
| `clean_doc_types(raw)` | Lọc tiền tố/tên hợp lệ, dùng cho cả JSON lẫn dữ liệu từ web |
| `sort_keys(keys)` | Sắp xếp tiền tố theo số (1.1 < 1.2 < 1.10 < 2 < 10) |
| `normalize_bks(text)` | Chuẩn hoá biển số xe người dùng nhập |
| `classify_images(paths, items=None)` | Gom ảnh theo nhóm, gán caption từ `DOC_TYPES` |
| `get_font(bold, italic, pt)` | Nạp font (có `lru_cache`), ưu tiên Arial → Be Vietnam Pro → DejaVu |
| `process_logo(path, px)` | Khử nền logo (pixel đen → alpha 0, pixel blue → trắng) |
| `draw_header` / `draw_footer` / `draw_caption` | Vẽ các thành phần cố định của trang |
| `paste_image_in_cell` | Resize (có `draft()` tăng tốc JPEG) + dán ảnh vào ô |
| `create_landscape_page` | Trang A4 ngang 2×2 (nhóm 1) |
| `create_portrait_page_2` | Trang A4 dọc 1×2 (nhóm 2) |
| `create_portrait_page_4` | Trang A4 dọc 2×2 (nhóm 3) |
| `create_portrait_page_1` | Trang A4 dọc 1 ảnh (nhóm ≥ 4) |
| `pdf_to_images` | PyMuPDF render PDF → JPG tạm ở 150 DPI |
| `main(..., extra_doc_types=None)` | Điều phối toàn bộ, xuất PDF; `extra_doc_types` là hạng mục thêm tại chỗ |

## Cấu trúc code (`bien_ban.py`)

| Thành phần | Vai trò |
|-----------|---------|
| `register_fonts()` / `styles()` | Font Times New Roman → Arial → Be Vietnam Pro → DejaVu; bộ style của biên bản |
| `clean_text` / `esc` / `ten_gara` | Làm sạch, escape chuỗi nhận từ web; tránh in "Gara Gara…" |
| `decode_signature(data_url)` | Giải mã dataURL chữ ký, chỉ nhận PNG hợp lệ ≤ 3 MB |
| `logo_png(path)` | Đổi chữ "pti" trắng của logo sang navy để dùng trên nền giấy |
| `make_page_decorator(draft)` | Footer mã biểu mẫu + watermark "BẢN XEM TRƯỚC — CHƯA KÝ" |
| `letterhead` / `body_flowables` | **Nội dung mẫu BM.PTI.CG.02.08a — sửa ở đây khi mẫu thay đổi** |
| `hang_muc_table` | Bảng "2. Hạng mục giám định" 2 tầng tiêu đề, 10 dòng |
| `signature_flowables` | Hai ô ký, chèn ảnh PNG chữ ký khi đã ký |
| `audit_flowables` / `payload_hash` | Khối dấu vết kiểm chứng và mã băm SHA-256 của dữ liệu ký |
| `build(...)` | Dựng PDF, trả `(đường dẫn, payload_hash, file_hash)` |

---

## Lưu ý quan trọng

- **Không dùng file Excel GTX nữa** — danh mục nằm trong `doc_types.json`
- **Bổ sung hạng mục**: sửa `doc_types.json` (dùng chung) hoặc ô "Thêm hạng mục" trên web (riêng máy)
- **Biển số xe là bắt buộc**, nhập thủ công (web) hoặc qua tham số `bks=` (script)
- **Caption**: Nền TRẮNG, chữ ĐEN (không dùng màu blue)
- **GĐV dòng 2**: Căn GIỮA theo vùng text (không căn trái)
- **Nhóm ≥ 4**: mỗi ảnh/trang PDF 1 trang riêng (kể cả PDF nhiều trang)
- **PDF**: Chuyển sang ảnh bằng PyMuPDF (`fitz`) trước khi xử lý
- **Logo**: Xử lý nền trong suốt (pixel đen → alpha=0) trước khi paste lên header
- **Tên file output**: `GiamDinh_GiayToXe_{BKS}.pdf`
- **Logo file**: `logo-ptisos.png` nằm trong thư mục `assets\`
- **Màu BLUE header**: `(0, 112, 192)` — KHÔNG dùng navy `(0, 32, 96)`
- **LOGO_PX**: 107 (= 89 × 1.2)

### Riêng Chatbot nghiệp vụ (`chatbot.py`)

- **Kho hỏi đáp nằm ở `data/`**, không nhúng trong code — thay file là đổi được nội dung
- **Lớp kho luôn phải chạy được** khi không có internet / không có API key
- **Chấm điểm theo cụm 2 âm tiết**, không theo âm tiết đơn (xem mục Chatbot ở trên)
- **Không thêm âm tiết nghiệp vụ vào `STOPWORDS`** — sẽ cắt mất nửa thuật ngữ
- **Mọi câu trả lời phải kèm mã mục và căn cứ** để giám định viên tự kiểm chứng
- **AI chỉ được dùng thông tin trong kho** — quy tắc này nằm ở `SYSTEM_PROMPT`
- **Lỗi API phải hạ cấp về lớp kho**, không được để người dùng mất câu trả lời

### Riêng phần giọng nói (`assets/doc-tieng.js`, `assets/nghe-tieng.js`)

- **Đọc và nghe đều chạy trong trình duyệt** — không gửi câu trả lời ra dịch vụ ngoài
- **Luôn tự ẩn khi trình duyệt không hỗ trợ**, không được chặn người dùng gõ phím
- **Phải làm sạch văn bản trước khi đọc** — bổ sung viết tắt nghiệp vụ vào `VIET_TAT`
- **Cắt câu dài ≤180 ký tự** rồi đọc nối tiếp, nếu không Chrome/Edge sẽ cắt ngang
- **Đang đọc mà bật micro thì dừng đọc**, để micro không thu lại tiếng máy

### Riêng Biên bản giám định (`bien_ban.py`)

- **Mẫu chuẩn**: `BM.PTI.CG.02.08a` — sửa nội dung ở `body_flowables()`, không sửa chỗ khác
- **Bản chưa ký** luôn có watermark "BẢN XEM TRƯỚC — CHƯA KÝ"; ký xong watermark biến mất
- **Chữ ký**: PNG nền trong suốt, đã cắt sát nét; server chỉ nhận PNG hợp lệ ≤ 3 MB
- **Bắt buộc khi ký**: đủ 2 chữ ký + ô tích "đã đọc và đồng ý", thiếu một thứ là từ chối
- **Xem trước bằng ảnh PNG** chứ không nhúng `<iframe>` PDF — để chạy trên điện thoại
- **Mã kiểm chứng in trên biên bản** = SHA-256 của dữ liệu ký; **mã băm file PDF** nằm ở
  JSON kiểm chứng (không in lên PDF vì sẽ tự thay đổi chính nó)
- **Font biên bản**: Times New Roman cho giống mẫu Word, thiếu thì lùi về Arial/Be Vietnam Pro
- **Logo trên biên bản**: đổi chữ "pti" trắng sang navy `(31, 59, 115)` để thấy trên nền giấy
