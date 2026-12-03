/* =============================================================================
   nghe-tieng.js — Hỏi bằng giọng nói (Web Speech API, vi-VN)
   Dùng chung cho trang /chatbot và widget trợ lý nổi.

   Bày ra window.NgheTieng:
     NgheTieng.ho_tro()      → trình duyệt có nhận giọng nói không
     NgheTieng.bat(cb)       → bắt đầu nghe; cb({text, loi, tam}) theo từng bước
     NgheTieng.tat()         → ngừng nghe nhưng vẫn lấy kết quả đã nói
     NgheTieng.huy()         → ngừng và bỏ kết quả
     NgheTieng.dang_nghe()   → trạng thái

   Chrome/Edge/Safari có; Firefox không → trang gọi ho_tro() rồi ẩn nút micro.
   Chrome/Edge gửi âm thanh lên máy chủ nhận dạng của trình duyệt, nên cần
   Internet; phần tra cứu câu trả lời vẫn chạy như khi gõ phím.
   ========================================================================== */
(function () {
  'use strict';

  var SR = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  var rec = null, dang = false, text = '', loi = '', cb = null;

  var LOI = {
    'not-allowed': 'Trình duyệt chưa được phép dùng micro. Hãy bật quyền micro cho trang này.',
    'service-not-allowed': 'Trình duyệt chưa được phép dùng micro.',
    'no-speech': 'Không nghe thấy gì. Hãy bấm micro rồi nói lại.',
    'audio-capture': 'Không tìm thấy micro trên thiết bị.',
    'network': 'Mất kết nối tới máy chủ nhận dạng giọng nói.'
  };

  /** "mười bốn A một hai ba chấm bốn năm" dạng số → "14A123.45" cho dễ tra cứu. */
  function chuan(s) {
    s = String(s || '').replace(/\s+chấm\s+/gi, '.').replace(/\s+gạch\s+/gi, '-').trim();
    s = s.replace(/\b(\d{2})\s*[-.]?\s*([A-Za-z]{1,2})\s*[-.]?\s*(\d)?\s*[-.]?\s*(\d{3})\s*[.\s]?\s*(\d{2})\b/g,
      function (m, a, b, c, d, e) { return a + b.toUpperCase() + (c || '') + '-' + d + '.' + e; });
    return s;
  }

  function goi(obj) { if (cb) { try { cb(obj); } catch (e) {} } }

  function tat() { if (rec && dang) { try { rec.stop(); } catch (e) {} } }
  function huy() {
    if (rec && dang) { loi = 'aborted'; try { rec.abort(); } catch (e) {} }
  }

  function bat(ham) {
    if (!SR) return false;
    if (dang) { tat(); return false; }
    cb = ham || null;
    text = ''; loi = '';
    try {
      rec = new SR();
    } catch (e) { goi({ loi: 'Không khởi tạo được nhận dạng giọng nói.' }); return false; }
    rec.lang = 'vi-VN';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;

    rec.onstart = function () { dang = true; goi({ bat_dau: true }); };
    rec.onresult = function (ev) {
      var cuoi = '', tam = '';
      for (var i = ev.resultIndex; i < ev.results.length; i++) {
        var t = ev.results[i][0].transcript;
        if (ev.results[i].isFinal) cuoi += t; else tam += t;
      }
      if (cuoi) text += cuoi;
      goi({ tam: chuan(text + tam) });
    };
    rec.onerror = function (ev) { loi = ev.error || 'unknown'; };
    rec.onend = function () {
      dang = false;
      if (loi === 'aborted') { goi({ huy: true }); return; }
      if (loi) { goi({ loi: LOI[loi] || 'Không nhận được giọng nói (' + loi + ').' }); return; }
      var ra = chuan(text).trim();
      if (!ra) { goi({ loi: LOI['no-speech'] }); return; }
      goi({ text: ra });
    };

    try { rec.start(); } catch (e) {
      dang = false;
      goi({ loi: 'Không bật được micro: ' + e.message });
      return false;
    }
    return true;
  }

  window.NgheTieng = {
    ho_tro: function () { return !!SR; },
    bat: bat,
    tat: tat,
    huy: huy,
    dang_nghe: function () { return dang; },
    chuan: chuan
  };
})();
