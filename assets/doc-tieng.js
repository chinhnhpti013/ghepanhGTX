/* =============================================================================
   doc-tieng.js — Đọc câu trả lời thành tiếng (Web Speech API, giọng vi-VN)
   Dùng chung cho trang /chatbot và widget trợ lý nổi trên trang GTX.

   Bày ra window.DocTieng:
     DocTieng.ho_tro()                → trình duyệt có đọc được không
     DocTieng.giong()                 → danh sách giọng (ưu tiên vi-VN)
     DocTieng.doc(text, {on_xong})    → đọc, trả về true nếu bắt đầu đọc
     DocTieng.dung()                  → dừng ngay
     DocTieng.dang_doc()              → đang đọc hay không
     DocTieng.chuyen(text)            → văn bản đã làm sạch để đọc (xem trước/kiểm thử)
     DocTieng.cai_dat                 → {voice_uri, rate, pitch, tu_doc} (lưu localStorage)
     DocTieng.luu()                   → ghi cài đặt xuống localStorage
     DocTieng.khi_doi(fn)             → gọi fn khi trạng thái đọc thay đổi

   Vì sao phải làm sạch văn bản trước khi đọc: câu trả lời trong kho viết cho
   người ĐỌC BẰNG MẮT — có **in đậm**, mã mục [GD-045], bảng kẻ |…|, và dày đặc
   viết tắt nghiệp vụ (VCX, TNDS, HSBT…). Đọc thô sẽ thành "hai dấu sao", "ngoặc
   vuông GD gạch không bốn năm", còn viết tắt thì đọc rời từng chữ cái, nghe
   không hiểu. Hàm chuyen() xử lý những chỗ đó trước khi phát.
   ========================================================================== */
(function () {
  'use strict';

  var KEY = 'gtx_tts_v1';
  var SS = window.speechSynthesis || null;

  /* ---- Viết tắt nghiệp vụ → cách đọc cho người nghe ----------------------
     Chỉ mở rộng viết tắt viết HOA và đứng tách biệt, để không phá chữ thường.
     Thiếu viết tắt nào thì bổ sung vào đây. */
  var VIET_TAT = {
    'VCX': 'vật chất xe',
    'TNDS': 'trách nhiệm dân sự',
    'TNDSBB': 'trách nhiệm dân sự bắt buộc',
    'HSBT': 'hồ sơ bồi thường',
    'GĐV': 'giám định viên',
    'GDV': 'giám định viên',
    'GPLX': 'giấy phép lái xe',
    'BKS': 'biển kiểm soát',
    'XCG': 'xe cơ giới',
    'GTX': 'giấy tờ xe',
    'CCCD': 'căn cước công dân',
    'CMND': 'chứng minh nhân dân',
    'KH': 'khách hàng',
    'DNBH': 'doanh nghiệp bảo hiểm',
    'PTI': 'P T I',
    'NĐ': 'Nghị định',
    'TT': 'Thông tư',
    'QĐ': 'Quyết định',
    'BTC': 'Bộ Tài chính',
    'BCA': 'Bộ Công an',
    'NT3': 'người thứ ba',
    'SLBB': 'số lượng bồi thường',
    'PA': 'phương án',
    'QT': 'quy trình',
    'BM': 'biểu mẫu',
    'BH': 'bảo hiểm',
    'STBH': 'số tiền bảo hiểm',
    'STBT': 'số tiền bồi thường',
    'MKT': 'mức khấu trừ',
    'SOS': 'S O S'
  };

  /** Mã mục "GD-045" → "mã GD 045" (đọc liền "GD gạch nối 045" rất khó nghe). */
  function doc_ma(ma) {
    var p = String(ma).split('-');
    return 'mã ' + p[0].split('').join(' ') + ' ' + (p[1] || '');
  }

  /**
   * Làm sạch văn bản cho máy đọc: bỏ dấu định dạng, mở rộng viết tắt,
   * tách câu bằng dấu chấm để giọng đọc ngắt nghỉ đúng chỗ.
   */
  function chuyen(text) {
    var s = String(text == null ? '' : text);

    s = s.replace(/\r/g, '');
    // Mã mục [GD-045] hoặc GD-045 đứng rời
    s = s.replace(/\[([A-ZĐ]{2,5})-(\d{1,4})\]/g, function (m, a, b) { return doc_ma(a + '-' + b); });
    s = s.replace(/\b([A-ZĐ]{2,5})-(\d{2,4})\b/g, function (m, a, b) { return doc_ma(a + '-' + b); });
    // Dấu định dạng markdown
    s = s.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/[*_`#>]/g, ' ');
    // Bảng kẻ: mỗi ô thành một mệnh đề ngắn
    s = s.replace(/^\s*\|(.+)\|\s*$/gm, function (m, row) {
      return row.split('|').map(function (c) { return c.trim(); }).filter(Boolean).join(', ') + '.';
    });
    s = s.replace(/^\s*[-•–]\s+/gm, '');          // gạch đầu dòng
    s = s.replace(/\.{2,}/g, '.');                 // dòng kẻ chấm
    s = s.replace(/https?:\/\/\S+/g, 'đường dẫn kèm theo');

    // Viết tắt nghiệp vụ (chỉ khi đứng tách biệt, chữ HOA)
    Object.keys(VIET_TAT).forEach(function (k) {
      var re = new RegExp('(^|[^\\p{L}\\p{N}])' + k + '(?![\\p{L}\\p{N}])', 'gu');
      s = s.replace(re, function (m, pre) { return pre + VIET_TAT[k]; });
    });

    // Đơn vị, ký hiệu thường gặp
    s = s.replace(/(\d)\s*%/g, '$1 phần trăm');
    s = s.replace(/≥/g, ' lớn hơn hoặc bằng ').replace(/≤/g, ' nhỏ hơn hoặc bằng ');
    s = s.replace(/(\d)\s*-\s*(\d)/g, '$1 đến $2');
    s = s.replace(/\bvnđ\b/gi, 'đồng').replace(/\bVND\b/g, 'đồng');

    // Mỗi dòng là một câu: thêm dấu chấm để ngắt nghỉ
    s = s.split('\n').map(function (l) {
      l = l.trim();
      if (!l) return '';
      return /[.!?:;]$/.test(l) ? l : l + '.';
    }).filter(Boolean).join(' ');

    return s.replace(/\s{2,}/g, ' ').trim();
  }

  /* ---- Cắt thành đoạn ngắn ------------------------------------------------
     Chrome/Edge dùng giọng trên máy chủ, câu quá dài hay bị cắt giữa chừng
     (khoảng 15 giây hoặc ~300 ký tự). Cắt theo câu, mỗi lần đọc một đoạn rồi
     nối tiếp, nên câu trả lời dài vẫn đọc trọn. */
  var MAX = 180;
  function cat_doan(s) {
    var cau = s.match(/[^.!?;]+[.!?;]*\s*/g) || [s];
    var ra = [], cur = '';
    cau.forEach(function (c) {
      c = c.trim();
      if (!c) return;
      while (c.length > MAX) {                   // câu đơn lẻ quá dài: cắt ở dấu phẩy/khoảng trắng
        var cut = c.lastIndexOf(',', MAX);
        if (cut < 60) cut = c.lastIndexOf(' ', MAX);
        if (cut < 60) cut = MAX;
        if (cur) { ra.push(cur); cur = ''; }
        ra.push(c.slice(0, cut + 1).trim());
        c = c.slice(cut + 1).trim();
      }
      if ((cur + ' ' + c).trim().length <= MAX) cur = (cur ? cur + ' ' : '') + c;
      else { if (cur) ra.push(cur); cur = c; }
    });
    if (cur) ra.push(cur);
    return ra;
  }

  /* ---- Cài đặt ----------------------------------------------------------- */
  var cai_dat = { voice_uri: '', rate: 1, pitch: 1, tu_doc: false };
  try {
    var st = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (st && typeof st === 'object') {
      if (typeof st.voice_uri === 'string') cai_dat.voice_uri = st.voice_uri;
      if (+st.rate >= 0.5 && +st.rate <= 2) cai_dat.rate = +st.rate;
      if (+st.pitch >= 0.5 && +st.pitch <= 2) cai_dat.pitch = +st.pitch;
      cai_dat.tu_doc = !!st.tu_doc;
    }
  } catch (e) { /* localStorage bị khoá — dùng mặc định */ }

  function luu() {
    try { localStorage.setItem(KEY, JSON.stringify(cai_dat)); } catch (e) {}
  }

  /* ---- Danh sách giọng --------------------------------------------------- */
  var cache_giong = [];
  function nap_giong() {
    if (!SS) return [];
    var all = SS.getVoices() || [];
    var vi = all.filter(function (v) { return /^vi/i.test(v.lang || ''); });
    var khac = all.filter(function (v) { return !/^vi/i.test(v.lang || ''); });
    cache_giong = vi.concat(khac);                 // giọng Việt lên đầu
    return cache_giong;
  }
  if (SS) {
    nap_giong();
    if (typeof SS.addEventListener === 'function') {
      SS.addEventListener('voiceschanged', function () { nap_giong(); bao_doi(); });
    } else {
      SS.onvoiceschanged = function () { nap_giong(); bao_doi(); };
    }
  }

  function giong() { return cache_giong.length ? cache_giong : nap_giong(); }
  function co_giong_viet() {
    return giong().some(function (v) { return /^vi/i.test(v.lang || ''); });
  }
  function chon_giong() {
    var ds = giong();
    if (!ds.length) return null;
    if (cai_dat.voice_uri) {
      var v = ds.find(function (x) { return x.voiceURI === cai_dat.voice_uri; });
      if (v) return v;
    }
    return ds.find(function (x) { return /^vi/i.test(x.lang || ''); }) || null;
  }

  /* ---- Phát ------------------------------------------------------------- */
  var dang = false, hang = [], vi_tri = 0, xong_cb = null, tem = 0;
  var nguoi_nghe = [];
  function khi_doi(fn) { if (typeof fn === 'function') nguoi_nghe.push(fn); }
  function bao_doi() {
    nguoi_nghe.forEach(function (fn) { try { fn(dang); } catch (e) {} });
  }

  function dung() {
    tem++;                                        // vô hiệu hoá các callback cũ
    hang = []; vi_tri = 0;
    var cb = xong_cb; xong_cb = null;
    if (SS) { try { SS.cancel(); } catch (e) {} }
    if (dang) { dang = false; bao_doi(); }
    if (cb) { try { cb(); } catch (e) {} }
  }

  function phat(cua_tem) {
    if (cua_tem !== tem) return;
    if (vi_tri >= hang.length) {
      dang = false; bao_doi();
      var cb = xong_cb; xong_cb = null;
      if (cb) { try { cb(); } catch (e) {} }
      return;
    }
    var u = new SpeechSynthesisUtterance(hang[vi_tri++]);
    var v = chon_giong();
    if (v) { u.voice = v; u.lang = v.lang; } else { u.lang = 'vi-VN'; }
    u.rate = cai_dat.rate;
    u.pitch = cai_dat.pitch;
    var da_qua = false, da_start = false;
    var tiep = function () {
      if (da_qua || cua_tem !== tem) return;
      da_qua = true;
      phat(cua_tem);
    };
    u.onstart = function () { da_start = true; };
    u.onend = tiep;
    u.onerror = tiep;                             // một đoạn lỗi thì đọc tiếp đoạn sau
    try { SS.speak(u); } catch (e) { tiep(); return; }
    // Máy không có giọng nào, hoặc nền tảng chặn phát ngầm: speak() không báo lỗi
    // mà cũng không phát, nên onend/onerror không bao giờ bắn và nút "Đọc" kẹt mãi
    // ở trạng thái đang phát. Chỉ bỏ qua khi đoạn này CHƯA từng bắt đầu đọc — giọng
    // tải từ máy chủ của trình duyệt có thể chậm vài giây, bỏ qua sớm sẽ đọc chồng.
    setTimeout(function () {
      if (!da_qua && !da_start && !SS.speaking && !SS.pending) tiep();
    }, 5000);
  }

  /**
   * Đọc văn bản. tuy_chon.on_xong gọi khi đọc hết hoặc bị dừng.
   * Trả về false nếu trình duyệt không đọc được hoặc không có gì để đọc.
   */
  function doc(text, tuy_chon) {
    if (!SS) return false;
    var s = chuyen(text);
    if (!s) return false;
    dung();
    hang = cat_doan(s);
    vi_tri = 0;
    xong_cb = (tuy_chon && tuy_chon.on_xong) || null;
    dang = true;
    bao_doi();
    phat(tem);
    return true;
  }

  // Tab bị đóng/ẩn: dừng đọc để không có tiếng nói vọng ra từ tab không nhìn thấy
  window.addEventListener('pagehide', dung);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) dung();
  });

  window.DocTieng = {
    ho_tro: function () { return !!SS; },
    co_giong_viet: co_giong_viet,
    giong: giong,
    doc: doc,
    dung: dung,
    dang_doc: function () { return dang; },
    chuyen: chuyen,
    cai_dat: cai_dat,
    luu: luu,
    khi_doi: khi_doi
  };
})();
