# -*- coding: utf-8 -*-
"""
Chatbot tra cứu nghiệp vụ Giám định — Bồi thường bảo hiểm xe cơ giới (PTI).

Nguồn dữ liệu: thư mục ``data/`` — kho hỏi đáp dạng CSV/XLSX với các cột
    Mã · Câu hỏi · Trả lời · Căn cứ / nguồn · Mảng · Nghiệp vụ · Chủ đề ·
    Loại nội dung · Đối tượng · Mức độ · Cập nhật

Hai lớp trả lời:
  1. LỚP NỘI BỘ (luôn chạy, không cần internet / API key)
     Máy tìm kiếm BM25F có xử lý riêng cho tiếng Việt: bỏ dấu, từ đồng nghĩa
     nghiệp vụ (VCX ↔ vật chất xe, TNDS, GPLX...), n-gram và điểm cộng cho
     cụm từ khớp nguyên văn. Trả lời = trích nguyên văn câu trả lời trong kho
     kèm mã câu và căn cứ pháp lý, nên không bao giờ "bịa".
  2. LỚP AI (tuỳ chọn, chỉ khi có ANTHROPIC_API_KEY)
     Dùng chính các kết quả của lớp 1 làm ngữ cảnh (RAG) để Claude diễn đạt
     lại thành câu trả lời liền mạch, có trích mã nguồn.
"""
from __future__ import annotations

import csv
import math
import os
import re
import threading
import unicodedata

BASE = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(BASE, "data")

# Mô hình dùng cho lớp AI — đổi bằng biến môi trường CHAT_MODEL nếu cần.
DEFAULT_MODEL = os.environ.get("CHAT_MODEL", "claude-opus-5-5")

# ---------------------------------------------------------------------------
# 1. CHUẨN HOÁ TIẾNG VIỆT
# ---------------------------------------------------------------------------

def strip_tone(text):
    """Bỏ dấu tiếng Việt: 'bồi thường' → 'boi thuong'."""
    text = unicodedata.normalize("NFD", text or "")
    text = "".join(c for c in text if unicodedata.category(c) != "Mn")
    text = text.replace("đ", "d").replace("Đ", "D")
    return unicodedata.normalize("NFC", text)


def norm(text):
    """Chuẩn hoá để đối chiếu: chữ thường, bỏ dấu, giữ số và ký tự văn bản luật."""
    text = strip_tone((text or "").lower())
    # giữ / . - % để nhận diện "67/2023/nd-cp", "0.5%", "điều 4.2"
    text = re.sub(r"[^a-z0-9/.\-% ]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()


# Từ chức năng — bỏ khỏi truy vấn để không loãng điểm.
#
# CẢNH BÁO khi sửa danh sách này: sau khi bỏ dấu, nhiều từ chức năng trùng với
# âm tiết của thuật ngữ nghiệp vụ. Chỉ đưa vào đây âm tiết mà MỌI biến thể dấu
# của nó đều là từ chức năng. Các âm tiết KHÔNG được coi là từ chức năng:
#   boi (bồi thường) · tai (tai nạn) · co (cơ giới) · va (va chạm) ·
#   cua (cửa xe) · cau (yêu cầu) · tra (chi trả) · can (căn cứ) ·
#   dang (đăng kiểm) · tu (tự gây) · moi (thay mới) · dap (va đập) ·
#   minh (chứng minh) · chi (chi phí) · anh (ảnh hiện trường) ·
#   ban (bán, bản) · cho (chở quá tải) · ma (mã hồ sơ) · bao (bảo hiểm) ·
#   nguoi (người thứ ba) · truong/hop (trường hợp, hiện trường) · do (mức độ) ·
#   toi/da (tối đa) — "tôi", "đã" rất phổ biến nên xếp vào WEAK thay vì bỏ hẳn
STOPWORDS = set("""
la thi nhu nay nhung cac mot nao gi sao neu hoac em vay se duoc khi
voi ve trong o ra vao len xuong di phai ai muon biet giup vui long xin
cam on oke ok nhi nhe a the hay bi de khong con nen hon nhieu hoi
""".split())

# Những âm tiết rất phổ biến trong kho nhưng vẫn mang nghĩa — giữ lại, hạ điểm.
WEAK = {"bao", "hiem", "xe", "quy", "dinh", "truong", "hop", "co", "nguoi",
        "toi", "da"}

# Nhóm từ đồng nghĩa / viết tắt nghiệp vụ. Mỗi nhóm là các cách gọi cùng một
# khái niệm; truy vấn chứa 1 cách gọi sẽ được mở rộng sang các cách còn lại.
SYNONYM_GROUPS = [
    ["vcx", "vat chat xe", "vat chat xe o to", "thiet hai vat chat"],
    ["tnds", "trach nhiem dan su", "trach nhiem dan su chu xe"],
    ["gdv", "giam dinh vien", "can bo giam dinh"],
    ["bks", "bien so", "bien kiem soat", "bien so xe"],
    ["gplx", "giay phep lai xe", "bang lai", "bang lai xe"],
    ["dnbh", "doanh nghiep bao hiem", "cong ty bao hiem", "nha bao hiem"],
    ["xcg", "xe co gioi"],
    ["cccd", "can cuc cong dan", "can cuoc cong dan", "chung minh nhan dan", "cmnd"],
    ["dkx", "dang ky xe", "cavet", "cà vet"],
    ["dang kiem", "kiem dinh", "giay chung nhan kiem dinh"],
    ["blds", "bo luat dan su", "luat dan su"],
    ["hdbh", "hop dong bao hiem", "don bao hiem"],
    ["stbh", "so tien bao hiem", "gia tri bao hiem"],
    # Kho dùng "mức khấu trừ"; giám định viên quen gọi "miễn thường"
    ["mien thuong", "khau tru", "muc khau tru", "muc mien thuong", "deductible"],
    ["muc trach nhiem", "gioi han trach nhiem", "han muc trach nhiem",
     "boi thuong toi da", "muc toi da", "so tien toi da"],
    ["thu tuc", "ho so", "chung tu", "giay to", "tai lieu"],
    ["ngap nuoc", "thuy kich", "xe ngap", "ngap"],
    ["pham vi bao hiem", "thuoc pham vi", "co duoc boi thuong"],
    ["quy trinh", "cac buoc", "trinh tu"],
    ["khau hao", "khau tru khau hao", "tinh khau hao"],
    ["ttt", "ton that toan bo", "ton that toan bo uoc tinh", "total loss"],
    ["gara", "garage", "xuong sua chua", "don vi sua chua"],
    ["xe may", "mo to", "xe mo to", "xe gan may"],
    ["boi thuong", "chi tra boi thuong", "giai quyet boi thuong"],
    ["truc loi", "gian lan", "truc loi bao hiem", "gian lan bao hiem"],
    ["loai tru", "diem loai tru", "khong thuoc pham vi", "tu choi boi thuong"],
    ["phi bao hiem", "muc phi", "tinh phi"],
    ["hien truong", "giam dinh hien truong", "kham nghiem hien truong"],
    ["cuu ho", "keo xe", "cuu ho cuu keo"],
    ["thay the", "thay moi", "thay phu tung"],
    ["sua chua", "khac phuc", "phuc hoi"],
    ["nguoi thu ba", "ben thu ba", "thu ba"],
    # Kho ghi "thế quyền / chuyển quyền yêu cầu bồi hoàn"; thực tế hay nói "đòi lại"
    ["the quyen", "chuyen quyen yeu cau boi hoan", "doi boi hoan", "truy doi",
     "doi lai", "doi nguoi gay tai nan", "doi ben gay tai nan"],
    ["tai nan", "va cham", "su co", "ton that"],
    ["ho so", "bo ho so", "chung tu"],
    ["nd", "nghi dinh"],
    ["tt", "thong tu"],
    ["qd", "quyet dinh"],
]

_EXPAND = {}
for _grp in SYNONYM_GROUPS:
    for _k in _grp:
        _EXPAND.setdefault(norm(_k), set()).update(norm(x) for x in _grp)
for _k in list(_EXPAND):
    _EXPAND[_k].discard(_k)


# Âm tiết mở đầu cho thấy đây là câu hỏi tiếp nối ("còn nếu…", "vậy khi…"),
# khi đó phải nối ngữ cảnh câu hỏi trước mới tra đúng mục.
FOLLOWUP_CUES = {"con", "vay", "the", "neu", "nhung", "ngoai", "no", "vi",
                 "truong", "vu", "ca", "tiep", "sao", "thêm", "them"}


def is_followup(text):
    toks = norm(text).split()
    return bool(toks) and toks[0] in FOLLOWUP_CUES


def last_user(history):
    """Nội dung lượt hỏi gần nhất của người dùng (bỏ qua lượt trả lời của bot)."""
    for turn in reversed(history or []):
        if turn.get("role") == "user" and (turn.get("content") or "").strip():
            return turn["content"]
    return None


def analyze(text):
    """Phân tích văn bản → (âm tiết nội dung, cụm 2 âm tiết).

    Cụm 2 âm tiết CHỈ được ghép từ hai âm tiết liền kề nhau trong văn bản gốc.
    Nếu ghép sau khi đã loại từ chức năng sẽ sinh ra cụm giả: "xe không có đăng
    kiểm thì được bồi thường" → "kiem_boi" (vô nghĩa). Giữ đúng vị trí gốc nên
    chỉ còn "dang_kiem" và "boi_thuong".
    """
    seq = []     # (âm tiết, có phải từ chức năng)
    parts = []   # mảnh của số hiệu văn bản, không tham gia ghép cụm
    for tok in norm(text).split():
        tok = tok.strip(".-/")
        if not tok:
            continue
        seq.append((tok, tok in STOPWORDS))
        # "67/2023/nd-cp" → thêm "67", "2023", "nd", "cp" để khớp linh hoạt
        if "/" in tok or "-" in tok:
            for part in re.split(r"[/\-]", tok):
                if part and len(part) > 1 and part not in STOPWORDS:
                    parts.append(part)
    uni = [t for t, is_stop in seq if not is_stop] + parts
    bi = []
    for i in range(len(seq) - 1):
        (a, sa), (b, sb) = seq[i], seq[i + 1]
        if not sa and not sb:
            bi.append("%s_%s" % (a, b))
    return uni, bi


def tokenize(text):
    """Chỉ lấy các âm tiết nội dung (dùng cho tra mã, đo độ phủ dự phòng)."""
    return analyze(text)[0]


def expand_query(text):
    """Mở rộng truy vấn bằng từ đồng nghĩa nghiệp vụ.

    Trả về (âm tiết gốc, cụm gốc, âm tiết mở rộng, cụm mở rộng). Phần mở rộng
    được tính điểm thấp hơn để không lấn át ý người hỏi.
    """
    nq = " %s " % norm(text)
    extra_uni, extra_bi = [], []
    for key, alts in _EXPAND.items():
        if (" %s " % key) in nq:
            for alt in alts:
                u, b = analyze(alt)
                extra_uni.extend(u)
                extra_bi.extend(b)
    uni, bi = analyze(text)
    return uni, bi, extra_uni, extra_bi


# ---------------------------------------------------------------------------
# 2. NẠP KHO HỎI ĐÁP
# ---------------------------------------------------------------------------
# Tên cột trong file → tên trường nội bộ (so sánh sau khi bỏ dấu).
COLMAP = {
    "ma": "ma",
    "cau hoi": "cau_hoi",
    "tra loi": "tra_loi",
    "can cu / nguon": "can_cu",
    "can cu nguon": "can_cu",
    "can cu": "can_cu",
    "mang": "mang",
    "nghiep vu": "nghiep_vu",
    "chu de": "chu_de",
    "loai noi dung": "loai_nd",
    "doi tuong": "doi_tuong",
    "muc do": "muc_do",
    "cap nhat": "cap_nhat",
}
FIELDS = ("ma", "cau_hoi", "tra_loi", "can_cu", "mang", "nghiep_vu",
          "chu_de", "loai_nd", "doi_tuong", "muc_do", "cap_nhat")


def _map_row(raw):
    row = {k: "" for k in FIELDS}
    for key, val in raw.items():
        slot = COLMAP.get(norm(key))
        if slot:
            row[slot] = (val or "").strip()
    return row


def find_data_file(data_dir=DATA_DIR):
    """Chọn file kho hỏi đáp: ưu tiên CSV lớn nhất, sau đó XLSX."""
    if not os.path.isdir(data_dir):
        return None
    cands = []
    for name in os.listdir(data_dir):
        ext = os.path.splitext(name)[1].lower()
        if ext in (".csv", ".xlsx"):
            path = os.path.join(data_dir, name)
            # CSV ưu tiên hơn XLSX (đọc bằng thư viện chuẩn, không cần openpyxl)
            cands.append((0 if ext == ".csv" else 1, -os.path.getsize(path), path))
    if not cands:
        return None
    cands.sort()
    return cands[0][2]


def load_rows(path=None):
    """Đọc kho hỏi đáp → danh sách dict. Bỏ dòng thiếu câu hỏi hoặc câu trả lời."""
    path = path or find_data_file()
    if not path:
        return [], None

    raws = []
    if path.lower().endswith(".csv"):
        with open(path, encoding="utf-8-sig", newline="") as fh:
            raws = list(csv.DictReader(fh))
    else:
        from openpyxl import load_workbook  # chỉ cần khi không có CSV
        wb = load_workbook(path, read_only=True, data_only=True)
        ws = wb[wb.sheetnames[0]]
        it = ws.iter_rows(values_only=True)
        header = [str(c or "") for c in next(it)]
        for vals in it:
            raws.append({header[i]: ("" if v is None else str(v))
                         for i, v in enumerate(vals) if i < len(header)})
        wb.close()

    rows = []
    for raw in raws:
        row = _map_row(raw)
        if row["cau_hoi"] and row["tra_loi"]:
            row["id"] = len(rows)
            rows.append(row)
    return rows, path


# ---------------------------------------------------------------------------
# 3. CHỈ MỤC TÌM KIẾM (BM25F)
# ---------------------------------------------------------------------------
# Trọng số từng trường: câu hỏi quan trọng nhất, rồi chủ đề, rồi nội dung.
FIELD_WEIGHT = {
    "ma": 4.0,
    "cau_hoi": 4.5,     # khớp ở câu hỏi là tín hiệu mạnh nhất
    "chu_de": 2.4,
    "can_cu": 1.2,
    "nghiep_vu": 1.1,
    "tra_loi": 0.85,    # câu trả lời dài nên dễ khớp ngẫu nhiên → hạ trọng số
    "mang": 0.7,
    "loai_nd": 0.3,
    "doi_tuong": 0.3,
}
# Tiếng Việt cấu tạo từ chủ yếu bằng 2 âm tiết ("miễn thường", "khấu hao",
# "đăng kiểm"), nên âm tiết đơn rất nhập nhằng sau khi bỏ dấu ("miễn" ~ "miền",
# "kiểm" trong "đăng kiểm" ~ "kiểm tra"). Vì vậy cụm 2 âm tiết (bigram) được
# lập chỉ mục cho MỌI trường và là tín hiệu chính; âm tiết đơn chỉ hỗ trợ.
BIGRAM_BOOST = 2.2          # hệ số cho bigram so với trọng số trường
UNIGRAM_SCALE = 0.5         # hạ ảnh hưởng của âm tiết đơn
K1, B = 1.4, 0.72


class Kho:
    """Kho hỏi đáp đã lập chỉ mục, phục vụ tìm kiếm và lọc theo phân loại."""

    def __init__(self, rows, source=None):
        self.rows = rows
        self.source = source
        self.postings = {}      # token → {doc_id: tần suất có trọng số}
        self.doc_len = [0.0] * len(rows)
        self.doc_tokens = []    # tập token của từng dòng, dùng tính độ phủ
        self.doc_norm = []      # toàn văn đã bỏ dấu, dùng khớp cụm nguyên văn
        self.doc_head = []      # chỉ câu hỏi + chủ đề, khớp ở đây đáng tin hơn
        self._build()

    def _build(self):
        for row in self.rows:
            did = row["id"]
            bag = {}
            parts = []
            for field, weight in FIELD_WEIGHT.items():
                uni, bi = analyze(row.get(field, ""))
                parts.append(norm(row.get(field, "")))
                for tok in uni:
                    w = weight * UNIGRAM_SCALE * (0.45 if tok in WEAK else 1.0)
                    bag[tok] = bag.get(tok, 0.0) + w
                for bg in bi:
                    bag[bg] = bag.get(bg, 0.0) + weight * BIGRAM_BOOST
            self.doc_tokens.append({t for t in bag if "_" not in t})
            self.doc_norm.append(" ".join(parts))
            self.doc_head.append("%s %s" % (norm(row.get("cau_hoi", "")),
                                            norm(row.get("chu_de", ""))))
            self.doc_len[did] = sum(bag.values())
            for tok, tf in bag.items():
                self.postings.setdefault(tok, {})[did] = tf

        n = max(len(self.rows), 1)
        self.avg_len = (sum(self.doc_len) / n) or 1.0
        self.idf = {}
        for tok, posting in self.postings.items():
            df = len(posting)
            self.idf[tok] = math.log(1.0 + (n - df + 0.5) / (df + 0.5))

    # -- phân loại -------------------------------------------------------
    def facets(self):
        def count(field, split=False):
            acc = {}
            for row in self.rows:
                val = row.get(field, "").strip()
                vals = [v.strip() for v in val.split(",")] if split else [val]
                for v in vals:
                    if v:
                        acc[v] = acc.get(v, 0) + 1
            return [{"value": k, "count": v}
                    for k, v in sorted(acc.items(), key=lambda x: -x[1])]
        return {
            "mang": count("mang"),
            "nghiep_vu": count("nghiep_vu"),
            "doi_tuong": count("doi_tuong", split=True),
            "muc_do": count("muc_do"),
            "loai_nd": count("loai_nd"),
        }

    # -- tìm kiếm --------------------------------------------------------
    def search(self, query, limit=6, filters=None, context=None):
        """Xếp hạng các dòng theo mức liên quan tới ``query``.

        filters: {"mang": .., "nghiep_vu": .., "doi_tuong": .., "muc_do": ..}
        context: truy vấn trước đó — dùng khi câu hỏi hiện tại quá ngắn
                 ("còn nếu xe không đăng kiểm?") để giữ mạch hội thoại.
        """
        query = (query or "").strip()
        if not query or not self.rows:
            return [], {"coverage": 0.0, "tokens": []}

        base, q_bigrams, extra, extra_bi = expand_query(query)
        terms = {}
        for tok in base:
            terms[tok] = terms.get(tok, 0.0) + 1.0
        for bg in q_bigrams:
            terms[bg] = terms.get(bg, 0.0) + 2.6
        for tok in extra:
            terms[tok] = terms.get(tok, 0.0) + 0.5
        for bg in extra_bi:
            terms[bg] = terms.get(bg, 0.0) + 1.3

        # Câu hỏi ngắn hoặc mang dấu hiệu tiếp nối → nối ngữ cảnh câu trước
        # với trọng số thấp, đủ để kéo đúng chủ đề mà không lấn át câu hiện tại.
        if context and (len(base) <= 6 or is_followup(query)):
            c_uni, c_bi, c_extra, c_extra_bi = expand_query(context)
            # Mức 0.35 / 1.0 là kết quả đo thử: đủ để "vậy TNDS thì sao" kéo được
            # đúng mục về điều kiện đang bàn, mà câu hỏi đổi hẳn chủ đề vẫn không lệch.
            for tok in c_uni + c_extra:
                terms[tok] = terms.get(tok, 0.0) + 0.35
            for bg in c_bi + c_extra_bi:
                terms[bg] = terms.get(bg, 0.0) + 1.0

        scores = {}
        for tok, qw in terms.items():
            posting = self.postings.get(tok)
            if not posting:
                continue
            idf = self.idf.get(tok, 0.0)
            for did, tf in posting.items():
                denom = tf + K1 * (1 - B + B * self.doc_len[did] / self.avg_len)
                scores[did] = scores.get(did, 0.0) + qw * idf * (tf * (K1 + 1)) / denom

        if not scores:
            return [], {"coverage": 0.0, "tokens": base}

        # Cộng điểm theo số cụm từ của người hỏi xuất hiện NGUYÊN VĂN trong mục.
        # Đây là chốt chặn cuối chống nhập nhằng âm tiết: "miễn thường" chỉ được
        # cộng điểm ở mục thật sự có cụm "mien thuong", không phải "miền Bắc".
        nq = norm(query)
        phrases = [bg.replace("_", " ") for bg in q_bigrams]
        full = " ".join(base)
        for did in list(scores):
            doc = self.doc_norm[did]
            head = self.doc_head[did]
            n_hit = sum(1 for ph in phrases if ph in doc)
            if n_hit:
                scores[did] *= 1.0 + min(0.20 * n_hit, 1.0)
            # Khớp ngay trong câu hỏi của mục: tín hiệu mạnh nhất, cộng riêng
            n_head = sum(1 for ph in phrases if ph in head)
            if n_head:
                scores[did] *= 1.0 + min(0.30 * n_head, 1.2)
            if len(full) >= 10 and full in doc:
                scores[did] *= 1.4
            elif len(nq) >= 12 and nq in doc:
                scores[did] *= 1.3

        # Tra cứu trực tiếp theo mã câu (VD "GD-045", "bt 12")
        m = re.search(r"\b([a-z]{2,4})\s*-\s*(\d{1,4})\b", nq)
        if m:
            want = "%s-%s" % (m.group(1), m.group(2).zfill(3))
            for row in self.rows:
                if norm(row["ma"]) == want:
                    scores[row["id"]] = scores.get(row["id"], 0.0) + 100.0

        ranked = sorted(scores.items(), key=lambda x: -x[1])

        # Lọc theo phân loại (sau khi xếp hạng, để vẫn biết có bao nhiêu kết quả)
        filters = {k: v for k, v in (filters or {}).items() if v}
        if filters:
            keep = []
            for did, sc in ranked:
                row = self.rows[did]
                ok = True
                for field, want in filters.items():
                    val = row.get(field, "")
                    if field == "doi_tuong":
                        ok = ok and (want in val)
                    else:
                        ok = ok and (val == want)
                if ok:
                    keep.append((did, sc))
            ranked = keep

        top = ranked[:limit]
        if not top:
            return [], {"coverage": 0.0, "tokens": base}

        # Độ phủ của kết quả đầu: ưu tiên đếm cụm 2 âm tiết xuất hiện nguyên văn
        # (đáng tin hơn âm tiết đơn), chỉ lùi về âm tiết đơn khi câu hỏi 1 từ.
        best_doc = self.doc_norm[top[0][0]]
        if phrases:
            def frac(items):
                items = set(items)
                if not items:
                    return 0.0
                return sum(1 for ph in items if ph in best_doc) / float(len(items))
            # Mục khớp qua từ đồng nghĩa ("miễn thường" → "mức khấu trừ") vẫn
            # phải được coi là đáng tin, nên lấy mức phủ cao hơn của hai cách đo.
            syn = [bg.replace("_", " ") for bg in extra_bi]
            coverage = max(frac(phrases), frac(list(phrases) + syn))
        else:
            content = [t for t in set(base) if t not in WEAK] or list(set(base))
            best_toks = self.doc_tokens[top[0][0]]
            covered = sum(1 for t in content if t in best_toks)
            coverage = covered / float(len(content)) if content else 0.0

        best = top[0][1]
        hits = []
        for did, sc in top:
            row = dict(self.rows[did])
            row["score"] = round(sc, 3)
            row["rel"] = round(sc / best, 3) if best else 0.0
            hits.append(row)
        return hits, {"coverage": round(coverage, 3), "tokens": base}

    def related(self, row, limit=4):
        """Câu hỏi khác cùng chủ đề — gợi ý người dùng đọc tiếp."""
        out = []
        for other in self.rows:
            if other["id"] == row["id"]:
                continue
            if other["chu_de"] and other["chu_de"] == row["chu_de"]:
                out.append({"ma": other["ma"], "cau_hoi": other["cau_hoi"]})
            if len(out) >= limit:
                break
        if len(out) < limit:
            for other in self.rows:
                if other["id"] == row["id"] or any(o["ma"] == other["ma"] for o in out):
                    continue
                if other["nghiep_vu"] == row["nghiep_vu"] and other["mang"] == row["mang"]:
                    out.append({"ma": other["ma"], "cau_hoi": other["cau_hoi"]})
                if len(out) >= limit:
                    break
        return out


# ---------------------------------------------------------------------------
# 4. KHO DÙNG CHUNG (nạp một lần, dùng cho mọi request)
# ---------------------------------------------------------------------------
_KHO = None
_LOCK = threading.Lock()


def get_kho(reload=False):
    global _KHO
    with _LOCK:
        if _KHO is None or reload:
            rows, src = load_rows()
            _KHO = Kho(rows, src)
        return _KHO


# ---------------------------------------------------------------------------
# 5. TRẢ LỜI — LỚP NỘI BỘ
# ---------------------------------------------------------------------------
# Ngưỡng độ phủ: dưới mức này coi là kho chưa có câu trả lời đúng ý.
COV_HIGH, COV_LOW = 0.62, 0.3


def confidence(coverage, hits):
    if not hits:
        return "khong"
    if coverage >= COV_HIGH:
        return "cao"
    if coverage >= COV_LOW:
        return "trung_binh"
    return "thap"


def answer_local(question, filters=None, context=None, limit=6):
    """Trả lời bằng cách trích nguyên văn kho hỏi đáp (không dùng AI)."""
    kho = get_kho()
    hits, meta = kho.search(question, limit=limit, filters=filters, context=context)
    conf = confidence(meta["coverage"], hits)
    out = {
        "mode": "kho",
        "model": None,
        "confidence": conf,
        "coverage": meta["coverage"],
        "hits": hits,
        "related": kho.related(hits[0]) if hits else [],
        "total": len(kho.rows),
    }
    if not hits:
        out["answer"] = (
            "Chưa tìm thấy nội dung nào khớp trong kho hỏi đáp. "
            "Thử diễn đạt lại bằng từ khoá nghiệp vụ (VD: *miễn thường*, "
            "*khấu hao*, *tổn thất toàn bộ*, *TNDS bắt buộc*)."
        )
        return out

    best = hits[0]
    out["answer"] = best["tra_loi"]
    out["source"] = best
    return out


# ---------------------------------------------------------------------------
# 6. TRẢ LỜI — LỚP AI (RAG, tuỳ chọn)
# ---------------------------------------------------------------------------
SYSTEM_PROMPT = """Bạn là trợ lý nghiệp vụ cho giám định viên và cán bộ bồi thường \
bảo hiểm xe cơ giới của PTI (Tổng công ty cổ phần Bảo hiểm Bưu điện).

Bạn chỉ được trả lời dựa trên các mục trong KHO HỎI ĐÁP được cung cấp ở mỗi câu hỏi.

Quy tắc:
- Trả lời bằng tiếng Việt, đủ dấu, văn phong nghiệp vụ, ngắn gọn và đi thẳng vào việc.
- Chỉ dùng thông tin trong kho. Tuyệt đối không bổ sung số liệu, mức phí, điều khoản \
hay căn cứ pháp lý không có trong kho.
- Luôn ghi mã mục đã dùng trong ngoặc vuông ở cuối ý, VD: [GD-045]. Dùng nhiều mục thì \
ghi nhiều mã.
- Nêu lại căn cứ pháp lý đúng như kho ghi (số nghị định, thông tư, điều luật).
- Nếu kho không có hoặc chỉ có một phần câu trả lời, nói rõ phần nào chưa có và khuyên \
tra cứu quy tắc bảo hiểm của doanh nghiệp hoặc hỏi cấp quản lý. Không suy đoán.
- Nếu câu hỏi là tình huống cụ thể, trả lời theo trình tự: kết luận → căn cứ → lưu ý \
khi giám định/bồi thường.
- Không dùng tiêu đề markdown lớn. Chỉ dùng gạch đầu dòng và **in đậm** khi cần."""


def ai_available():
    """Lớp AI dùng được hay không (có thư viện + có thông tin xác thực)."""
    try:
        import anthropic  # noqa: F401
    except Exception:
        return False, "Chưa cài thư viện anthropic (pip install anthropic)."
    if os.environ.get("ANTHROPIC_API_KEY") or os.environ.get("ANTHROPIC_AUTH_TOKEN"):
        return True, ""
    prof = os.path.join(os.path.expanduser("~"), ".config", "anthropic")
    if os.path.isdir(prof):
        return True, ""
    return False, "Chưa có ANTHROPIC_API_KEY trong biến môi trường."


def _context_block(hits):
    parts = []
    for h in hits:
        parts.append(
            "[{ma}] Chủ đề: {chu_de} · Nghiệp vụ: {nghiep_vu}\n"
            "Hỏi: {cau_hoi}\n"
            "Đáp: {tra_loi}\n"
            "Căn cứ: {can_cu}".format(**h)
        )
    return "\n\n---\n\n".join(parts)


def answer_ai(question, filters=None, history=None, limit=8, model=None):
    """Trả lời bằng Claude, lấy ngữ cảnh từ kết quả tìm kiếm nội bộ (RAG).

    Luôn trả về cả ``hits`` để giao diện hiển thị nguồn. Lỗi gọi API được nâng
    thành RuntimeError kèm thông điệp tiếng Việt để tầng web hạ cấp về lớp kho.
    """
    import anthropic

    history = history or []
    local = answer_local(question, filters=filters,
                         context=last_user(history), limit=limit)
    hits = local["hits"]
    if not hits:
        local["note"] = "Không có mục nào trong kho để AI dựa vào, nên trả lời bằng lớp kho."
        return local

    model = model or DEFAULT_MODEL
    msgs = []
    for turn in history[-6:]:
        role = turn.get("role")
        content = (turn.get("content") or "").strip()
        if role in ("user", "assistant") and content:
            msgs.append({"role": role, "content": content[:4000]})
    msgs.append({
        "role": "user",
        "content": "KHO HỎI ĐÁP (các mục liên quan nhất):\n\n%s\n\n"
                   "=== CÂU HỎI ===\n%s" % (_context_block(hits), question),
    })
    if msgs[0]["role"] != "user":
        msgs.insert(0, {"role": "user", "content": question})

    client = anthropic.Anthropic()
    kwargs = dict(
        model=model,
        max_tokens=2048,          # câu trả lời nghiệp vụ ngắn, có chủ ý giới hạn
        system=SYSTEM_PROMPT,
        messages=msgs,
    )
    try:
        try:
            resp = client.messages.create(output_config={"effort": "low"}, **kwargs)
        except TypeError:
            # SDK cũ chưa có output_config — gọi lại không kèm tham số này
            resp = client.messages.create(**kwargs)
    except anthropic.AuthenticationError:
        raise RuntimeError("API key không hợp lệ hoặc đã hết hiệu lực.")
    except anthropic.RateLimitError:
        raise RuntimeError("Đã vượt giới hạn gọi API, thử lại sau ít phút.")
    except anthropic.APIConnectionError:
        raise RuntimeError("Không kết nối được tới API (kiểm tra mạng).")
    except anthropic.APIStatusError as e:
        raise RuntimeError("API trả lỗi %s: %s" % (e.status_code, e.message))

    if getattr(resp, "stop_reason", None) == "refusal":
        raise RuntimeError("Mô hình từ chối trả lời câu hỏi này.")

    text = "\n".join(b.text for b in resp.content if b.type == "text").strip()
    if not text:
        raise RuntimeError("Mô hình không trả về nội dung.")

    local["mode"] = "ai"
    local["model"] = model
    local["answer"] = text
    usage = getattr(resp, "usage", None)
    if usage is not None:
        local["usage"] = {
            "input": getattr(usage, "input_tokens", None),
            "output": getattr(usage, "output_tokens", None),
        }
    return local


# ---------------------------------------------------------------------------
# 7. CHẠY THỬ TỪ DÒNG LỆNH
# ---------------------------------------------------------------------------
if __name__ == "__main__":
    import sys

    kho = get_kho()
    print("Kho: %d mục — %s" % (len(kho.rows), kho.source))
    q = " ".join(sys.argv[1:])
    if not q:
        print("Dùng: python chatbot.py <câu hỏi>")
        sys.exit(0)
    res = answer_local(q)
    print("\nĐộ tin cậy: %s (phủ %.0f%%)\n" % (res["confidence"], res["coverage"] * 100))
    print(res["answer"])
    print("\n--- Nguồn ---")
    for h in res["hits"]:
        print("  [%s] %.2f · %s" % (h["ma"], h["score"], h["cau_hoi"][:90]))
