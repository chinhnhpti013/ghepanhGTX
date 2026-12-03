/* =============================================================================
   tro-ly.js — Trợ lý nghiệp vụ dạng cửa sổ nổi, nhúng được vào trang bất kỳ.

   Cách dùng: đặt một dòng trước </body>
       <script src="/assets/tro-ly.js" defer></script>
   Script tự chèn assets/tro-ly.css, tự dựng nút nổi + panel chat, và gọi API
   của chatbot trên cùng máy chủ: /api/chat/meta, /api/chat/ask, /api/chat/doc/<mã>.

   Trả lời luôn trích từ kho hỏi đáp nội bộ (chatbot.py), kèm mã mục và căn cứ.
   Hai tiện ích giọng nói, đều tuỳ chọn và tự ẩn khi trình duyệt không hỗ trợ:
     - Đọc câu trả lời thành tiếng   → assets/doc-tieng.js  (window.DocTieng)
     - Hỏi bằng giọng nói            → assets/nghe-tieng.js (window.NgheTieng)
   ========================================================================== */
(function () {
  'use strict';

  var KEY = 'gtx_troly_v1', LOG_MAX = 30;
  var META = null, LOG = [], busy = false, san_sang = false, dang_doc_el = null;

  /* ---- Nạp CSS và hai module giọng nói theo đường dẫn của chính script này ---- */
  var me = document.currentScript || (function () {
    var s = document.getElementsByTagName('script');
    return s[s.length - 1];
  })();
  var BASE = (me && me.src ? me.src.replace(/\/[^/]*$/, '') : '/assets');

  function them_css(href) {
    if (document.querySelector('link[data-tl-css]')) return;
    var l = document.createElement('link');
    l.rel = 'stylesheet'; l.href = href; l.setAttribute('data-tl-css', '1');
    document.head.appendChild(l);
  }
  function them_js(src, xong) {
    var s = document.createElement('script');
    s.src = src; s.onload = xong; s.onerror = xong;
    document.head.appendChild(s);
  }
  them_css(BASE + '/tro-ly.css');

  var esc = function (s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  };
  var el = function (id) { return document.getElementById(id); };

  var CONF = { cao: 'Khớp tốt', trung_binh: 'Khớp một phần', thap: 'Khớp yếu', khong: 'Không có trong kho' };

  /* ---- Dựng khung HTML --------------------------------------------------- */
  var BOT_SVG = '<svg class="tl-bot" viewBox="0 0 64 64" aria-hidden="true">' +
    '<defs>' +
    '<linearGradient id="tlBotHead" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#dbeafe"/></linearGradient>' +
    '<linearGradient id="tlBotBody" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4aa3e0"/><stop offset="1" stop-color="#0070c0"/></linearGradient>' +
    '</defs>' +
    '<line x1="32" y1="13" x2="32" y2="6" stroke="#475569" stroke-width="2.6" stroke-linecap="round"/>' +
    '<circle cx="32" cy="5.5" r="4" fill="#fbbf24"/>' +
    '<rect x="4" y="25" width="7" height="14" rx="3.5" fill="#0070c0"/>' +
    '<rect x="53" y="25" width="7" height="14" rx="3.5" fill="#0070c0"/>' +
    '<rect x="22" y="49" width="20" height="13" rx="6" fill="url(#tlBotBody)"/>' +
    '<circle cx="32" cy="55.5" r="2.6" fill="#fbbf24"/>' +
    '<rect x="9" y="12" width="46" height="39" rx="15" fill="url(#tlBotHead)" stroke="#0070c0" stroke-width="2.4"/>' +
    '<rect x="15" y="19" width="34" height="24" rx="10" fill="#0a1929"/>' +
    '<g fill="#22d3ee"><ellipse cx="25" cy="29" rx="4" ry="4.6"/><ellipse cx="39" cy="29" rx="4" ry="4.6"/></g>' +
    '<circle cx="26.4" cy="27.4" r="1.3" fill="#fff"/><circle cx="40.4" cy="27.4" r="1.3" fill="#fff"/>' +
    '<path d="M25.5 35.5 Q32 41.5 38.5 35.5" fill="none" stroke="#22d3ee" stroke-width="2.4" stroke-linecap="round"/>' +
    '<circle cx="19.5" cy="37" r="2.4" fill="#fb7185" opacity=".85"/><circle cx="44.5" cy="37" r="2.4" fill="#fb7185" opacity=".85"/>' +
    '</svg>';

  var MIC_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true">' +
    '<rect x="9" y="3" width="6" height="12" rx="3" fill="currentColor"/>' +
    '<path d="M6 11a6 6 0 0 0 12 0M12 17v4M9 21h6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

  function dung_khung() {
    var box = document.createElement('div');
    box.innerHTML =
      '<button type="button" id="tl-fab" class="tl-fab" aria-controls="tl-panel" aria-expanded="false" ' +
      'title="Trợ lý nghiệp vụ giám định — bồi thường">' +
      '<span class="tl-fab-ico">' + BOT_SVG + '</span><span class="tl-fab-txt">Trợ lý GĐV</span></button>' +

      '<section id="tl-panel" class="tl-panel" role="dialog" aria-label="Trợ lý nghiệp vụ PTI" hidden>' +
      '<header class="tl-head">' +
      '<div class="tl-head-ico">' + BOT_SVG + '</div>' +
      '<div class="tl-head-txt"><div class="tl-title">Trợ lý nghiệp vụ PTI</div>' +
      '<div class="tl-sub" id="tl-sub">Đang nạp kho hỏi đáp…</div></div>' +
      '<button type="button" class="tl-hbtn" id="tl-btn-voice" data-tl-act="voice" title="Giọng đọc" aria-label="Giọng đọc" hidden>🔊</button>' +
      '<button type="button" class="tl-hbtn" data-tl-act="home" title="Về màn hình chủ đề" aria-label="Chủ đề">⌂</button>' +
      '<button type="button" class="tl-hbtn" data-tl-act="clear" title="Xoá hội thoại" aria-label="Xoá hội thoại">⟲</button>' +
      '<button type="button" class="tl-hbtn" data-tl-act="close" title="Đóng (Esc)" aria-label="Đóng">✕</button>' +
      '</header>' +

      '<div class="tl-voice" id="tl-voice" hidden>' +
      '<label><input type="checkbox" id="tl-tudoc"> Tự đọc câu trả lời</label>' +
      '<select id="tl-giong" aria-label="Chọn giọng đọc"></select>' +
      '<label title="Tốc độ đọc">Tốc độ <input type="range" id="tl-toc" min="0.6" max="1.6" step="0.1"></label>' +
      '<span id="tl-toc-so">1.0×</span>' +
      '<button type="button" class="tl-ibtn" data-tl-act="stopread">Dừng đọc</button>' +
      '<span class="tl-vwarn" id="tl-vwarn" hidden></span>' +
      '</div>' +

      '<div id="tl-log" class="tl-log" aria-live="polite"></div>' +
      '<form class="tl-form" id="tl-form">' +
      '<input id="tl-input" type="text" autocomplete="off" maxlength="300" ' +
      'placeholder="Hỏi nghiệp vụ giám định — bồi thường…" aria-label="Câu hỏi cho trợ lý"/>' +
      '<button type="button" id="tl-mic" class="tl-mic" data-tl-act="mic" title="Hỏi bằng giọng nói" ' +
      'aria-label="Hỏi bằng giọng nói" aria-pressed="false" hidden>' + MIC_SVG + '</button>' +
      '<button type="submit" class="tl-send" id="tl-send" title="Gửi" aria-label="Gửi">➤</button>' +
      '</form></section>';
    while (box.firstChild) document.body.appendChild(box.firstChild);
  }

  /* ---- Dựng HTML câu trả lời -------------------------------------------- */
  /** Văn bản kho → HTML: **đậm**, gạch đầu dòng, mã mục [GD-045] bấm được. */
  function fmt(text) {
    var lines = esc(text).split(/\r?\n/), html = '', inList = false;
    var inline = function (s) {
      s = s.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
      return s.replace(/\[([A-Z]{2,4}-\d{1,4})\]/g, function (m, ma) {
        return '<button type="button" class="tl-ma" data-tl-act="doc-ma" data-ma="' + ma + '">' + ma + '</button>';
      });
    };
    lines.forEach(function (raw) {
      var l = raw.trim();
      if (!l) { if (inList) { html += '</ul>'; inList = false; } return; }
      var b = l.match(/^[-*•]\s+(.*)$/);
      if (b) {
        if (!inList) { html += '<ul>'; inList = true; }
        html += '<li>' + inline(b[1]) + '</li>';
      } else {
        if (inList) { html += '</ul>'; inList = false; }
        html += '<p>' + inline(l) + '</p>';
      }
    });
    if (inList) html += '</ul>';
    return html;
  }

  function html_tra_loi(res) {
    if (res.error) return '<p class="tl-err">' + esc(res.error) + '</p>';

    var src = res.source, conf = res.confidence || 'khong';
    var h = '<div class="tl-bhead">' +
      (res.mode === 'ai' ? '<span class="tl-badge tl-b-ai">AI tổng hợp</span>'
        : '<span class="tl-badge tl-b-kho">Trích kho</span>') +
      '<span class="tl-badge tl-b-' + conf + '">' + esc(CONF[conf] || conf) + '</span>' +
      (res.mode !== 'ai' && src ? '<button type="button" class="tl-ma" data-tl-act="doc-ma" data-ma="' +
        esc(src.ma) + '">' + esc(src.ma) + '</button>' : '') +
      '<span class="tl-sp"></span>' +
      (window.DocTieng && DocTieng.ho_tro()
        ? '<button type="button" class="tl-ibtn" data-tl-act="doc">🔊 Đọc</button>' : '') +
      '<button type="button" class="tl-ibtn" data-tl-act="copy">Sao chép</button>' +
      '</div>';

    if (res.mode !== 'ai' && src) {
      h += '<p class="tl-muted" style="margin:-2px 0 7px">Mục khớp nhất: <b style="color:#1a2733">' +
        esc(src.cau_hoi) + '</b></p>';
    }
    h += '<div class="tl-answer">' + fmt(res.answer) + '</div>';

    if (res.mode !== 'ai' && src && src.can_cu) {
      h += '<div class="tl-cancu"><b>Căn cứ:</b> ' + esc(src.can_cu) + '</div>';
    }
    if (conf === 'thap' || conf === 'khong') {
      h += '<div class="tl-warn">Kho chưa có mục nào khớp rõ câu hỏi này. Hãy đọc kỹ các nguồn bên dưới ' +
        'hoặc đối chiếu quy tắc bảo hiểm của PTI trước khi kết luận.</div>';
    }
    if (res.fallback) h += '<div class="tl-warn">' + esc(res.fallback) + '</div>';

    var hits = res.hits || [];
    if (hits.length) {
      h += '<details class="tl-src"><summary>Nguồn đã dùng (' + hits.length + ' mục)</summary>';
      hits.forEach(function (x) {
        h += '<div class="tl-src-item"><div class="q"><span class="tl-ma">' + esc(x.ma) + '</span> · ' +
          esc(x.cau_hoi) + '</div><div class="a">' + esc(x.tra_loi) + '</div><div class="m">' +
          '<span>' + esc(x.mang) + '</span><span>' + esc(x.nghiep_vu) + '</span>' +
          (x.can_cu ? '<span>' + esc(x.can_cu) + '</span>' : '') + '</div></div>';
      });
      h += '</details>';
    }
    if ((res.related || []).length) {
      h += '<div class="tl-chips">' + res.related.map(function (r) {
        return '<button type="button" class="tl-chip q" data-tl-act="ask" data-q="' + esc(r.cau_hoi) + '">' +
          esc(r.cau_hoi) + '</button>';
      }).join('') + '</div>';
    }
    return h;
  }

  /** Văn bản thuần của một câu trả lời, dùng cho nút Đọc và nút Sao chép. */
  function text_tra_loi(res) {
    if (res.error) return res.error;
    var p = [];
    if (res.mode !== 'ai' && res.source) p.push('Mục ' + res.source.ma + '. ' + res.source.cau_hoi);
    p.push(res.answer || '');
    if (res.mode !== 'ai' && res.source && res.source.can_cu) p.push('Căn cứ: ' + res.source.can_cu);
    return p.join('\n');
  }

  /* ---- Vẽ tin nhắn ------------------------------------------------------- */
  function push(role, html, text, luu) {
    var log = el('tl-log'), d = document.createElement('div');
    d.className = 'tl-msg ' + (role === 'u' ? 'user' : 'bot');
    d.innerHTML = html;
    if (text) d.setAttribute('data-text', text);
    log.appendChild(d);
    // Câu trả lời dài: cuộn tới ĐẦU câu trả lời, không nhảy xuống cuối
    log.scrollTop += d.getBoundingClientRect().top - log.getBoundingClientRect().top - 8;
    if (luu !== false) {
      LOG.push({ r: role, h: html, t: text || '' });
      if (LOG.length > LOG_MAX) LOG = LOG.slice(-LOG_MAX);
      ghi();
    }
    return d;
  }

  function ghi() {
    try { localStorage.setItem(KEY, JSON.stringify({ log: LOG.slice(-LOG_MAX) })); } catch (e) {}
  }

  function khoi_phuc() {
    var st = null;
    try { st = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
    LOG = (st && Array.isArray(st.log) ? st.log : []).filter(function (m) { return m && typeof m.h === 'string'; });
    if (!LOG.length) { home(); return; }
    LOG.forEach(function (m) { push(m.r, m.h, m.t, false); });
  }

  function xoa() {
    LOG = [];
    try { localStorage.removeItem(KEY); } catch (e) {}
    el('tl-log').innerHTML = '';
    if (window.DocTieng) DocTieng.dung();
    home();
  }

  /* ---- Màn hình chủ đề --------------------------------------------------- */
  function chips_hoi(list, cls) {
    return '<div class="tl-chips">' + list.map(function (q) {
      return '<button type="button" class="tl-chip' + (cls ? ' ' + cls : '') + '" data-tl-act="ask" data-q="' +
        esc(q) + '">' + esc(q) + '</button>';
    }).join('') + '</div>';
  }

  function home() {
    var h = '<h4>Xin chào! Tôi tra cứu nghiệp vụ giám định — bồi thường xe cơ giới.</h4>';
    if (META) {
      h += '<p class="tl-muted">Kho hỏi đáp nội bộ ' + META.total + ' mục. Mọi câu trả lời đều kèm ' +
        'mã mục và căn cứ pháp lý để bạn tự kiểm chứng.</p>';
      var mang = (META.facets && META.facets.mang || []).slice(0, 6).map(function (m) { return m.value; });
      if (mang.length) {
        h += '<p style="margin-top:8px"><b>Mảng nghiệp vụ:</b></p>' + chips_hoi(mang);
      }
      var mau = (META.samples || []).slice(0, 6).map(function (s) { return s.cau_hoi; });
      if (mau.length) h += '<p style="margin-top:8px"><b>Hoặc thử hỏi:</b></p>' + chips_hoi(mau, 'q');
    } else {
      h += '<div class="tl-warn">Chưa nối được kho hỏi đáp trên máy chủ. Hãy tải lại trang, ' +
        'hoặc mở trang trợ lý đầy đủ tại <b>/chatbot</b>.</div>';
    }
    if (window.DocTieng && DocTieng.ho_tro()) {
      h += '<p class="tl-muted" style="margin-top:8px">Mỗi câu trả lời có nút <b>🔊 Đọc</b> để nghe. ' +
        'Nút 🔊 trên thanh tiêu đề để chọn giọng, tốc độ và bật tự đọc.</p>';
    }
    if (window.NgheTieng && NgheTieng.ho_tro()) {
      h += '<p class="tl-muted">Bấm nút micro cạnh ô nhập để hỏi bằng giọng nói.</p>';
    }
    push('b', h, '', false);
  }

  /* ---- Hỏi -------------------------------------------------------------- */
  function dang_nhap_chu() {
    var d = document.createElement('div');
    d.className = 'tl-msg bot'; d.id = 'tl-typing';
    d.innerHTML = '<div class="tl-typing"><i></i><i></i><i></i></div>';
    el('tl-log').appendChild(d);
    el('tl-log').scrollTop = el('tl-log').scrollHeight;
    return d;
  }

  function hoi(q) {
    q = String(q || '').trim();
    if (!q || busy) return;
    busy = true;
    el('tl-send').disabled = true;
    push('u', esc(q), q);
    var cho = dang_nhap_chu();

    fetch('/api/chat/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ q: q, filters: {}, history: lich_su(), ai: false })
    }).then(function (r) { return r.json(); })
      .catch(function (e) { return { error: 'Mất kết nối tới máy chủ: ' + e.message }; })
      .then(function (res) {
        cho.remove();
        var d = push('b', html_tra_loi(res), text_tra_loi(res));
        busy = false;
        el('tl-send').disabled = false;
        if (!res.error && window.DocTieng && DocTieng.ho_tro() && DocTieng.cai_dat.tu_doc) doc_bong(d);
      });
  }

  /** Ngữ cảnh hội thoại gửi lên server: 4 lượt gần nhất. */
  function lich_su() {
    var h = [];
    LOG.slice(-8).forEach(function (m) {
      if (!m.t) return;
      h.push({ role: m.r === 'u' ? 'user' : 'assistant', content: m.t });
    });
    return h;
  }

  function mo_ma(ma) {
    fetch('/api/chat/doc/' + encodeURIComponent(ma))
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (d.error) { push('b', '<p class="tl-err">' + esc(d.error) + '</p>', '', false); return; }
        var res = { mode: 'kho', confidence: 'cao', answer: d.tra_loi, source: d, hits: [d], related: d.related || [] };
        push('b', html_tra_loi(res), text_tra_loi(res));
      })
      .catch(function () { push('b', '<p class="tl-err">Không mở được mục ' + esc(ma) + '.</p>', '', false); });
  }

  /* ---- Đọc thành tiếng --------------------------------------------------- */
  function dat_nut_doc(d, dang) {
    var b = d && d.querySelector('[data-tl-act="doc"]');
    if (b) { b.classList.toggle('on', !!dang); b.textContent = dang ? '⏹ Dừng' : '🔊 Đọc'; }
    if (d) d.classList.toggle('tl-reading', !!dang);
  }

  function doc_bong(d) {
    if (!window.DocTieng || !DocTieng.ho_tro() || !d) return;
    var dang_la_no = (dang_doc_el === d);
    if (DocTieng.dang_doc()) {
      DocTieng.dung();
      if (dang_la_no) return;                       // bấm lần hai trên cùng câu → chỉ dừng
    }
    var txt = d.getAttribute('data-text') || d.innerText;
    dang_doc_el = d;
    dat_nut_doc(d, true);
    var ok = DocTieng.doc(txt, {
      on_xong: function () {
        dat_nut_doc(d, false);
        if (dang_doc_el === d) dang_doc_el = null;
      }
    });
    if (!ok) { dat_nut_doc(d, false); dang_doc_el = null; }
  }

  function dung_doc() {
    if (window.DocTieng) DocTieng.dung();
    if (dang_doc_el) { dat_nut_doc(dang_doc_el, false); dang_doc_el = null; }
  }

  function dung_thanh_giong() {
    if (!window.DocTieng || !DocTieng.ho_tro()) return;
    el('tl-btn-voice').hidden = false;

    var sel = el('tl-giong'), toc = el('tl-toc'), so = el('tl-toc-so'), tu = el('tl-tudoc');
    function nap() {
      var ds = DocTieng.giong();
      sel.innerHTML = ds.length
        ? ds.map(function (v) {
          return '<option value="' + esc(v.voiceURI) + '">' + esc(v.name) + ' (' + esc(v.lang) + ')</option>';
        }).join('')
        : '<option value="">(trình duyệt chưa nạp giọng)</option>';
      if (DocTieng.cai_dat.voice_uri) sel.value = DocTieng.cai_dat.voice_uri;
      else {
        var vi = ds.find(function (v) { return /^vi/i.test(v.lang || ''); });
        if (vi) sel.value = vi.voiceURI;
      }
      var w = el('tl-vwarn');
      if (ds.length && !DocTieng.co_giong_viet()) {
        w.hidden = false;
        w.textContent = 'Máy chưa có giọng tiếng Việt — vẫn đọc được nhưng phát âm sẽ sai. ' +
          'Windows: Cài đặt → Thời gian & ngôn ngữ → Giọng nói → Thêm giọng tiếng Việt.';
      } else w.hidden = true;
    }
    nap();
    DocTieng.khi_doi(function (dang) { if (!dang && dang_doc_el) { dat_nut_doc(dang_doc_el, false); dang_doc_el = null; } });
    if (window.speechSynthesis) {
      window.speechSynthesis.addEventListener && window.speechSynthesis.addEventListener('voiceschanged', nap);
    }

    toc.value = DocTieng.cai_dat.rate;
    so.textContent = (+DocTieng.cai_dat.rate).toFixed(1) + '×';
    tu.checked = !!DocTieng.cai_dat.tu_doc;

    sel.addEventListener('change', function () { DocTieng.cai_dat.voice_uri = sel.value; DocTieng.luu(); });
    toc.addEventListener('input', function () {
      DocTieng.cai_dat.rate = +toc.value;
      so.textContent = (+toc.value).toFixed(1) + '×';
      DocTieng.luu();
    });
    tu.addEventListener('change', function () { DocTieng.cai_dat.tu_doc = tu.checked; DocTieng.luu(); });
  }

  /* ---- Hỏi bằng giọng nói ------------------------------------------------ */
  function dung_mic() {
    if (!window.NgheTieng || !NgheTieng.ho_tro()) return;
    el('tl-mic').hidden = false;
  }

  function mic_ui(on) {
    var b = el('tl-mic'), inp = el('tl-input');
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
    b.title = on ? 'Đang nghe — bấm để dừng' : 'Hỏi bằng giọng nói';
    inp.classList.toggle('tl-listening', on);
    if (on) inp.placeholder = 'Đang nghe… hãy nói câu hỏi';
    else inp.placeholder = 'Hỏi nghiệp vụ giám định — bồi thường…';
  }

  function mic_bam() {
    if (!window.NgheTieng || !NgheTieng.ho_tro()) return;
    if (NgheTieng.dang_nghe()) { NgheTieng.tat(); return; }
    dung_doc();                                     // đang đọc thì im để micro không thu tiếng máy
    NgheTieng.bat(function (ev) {
      if (ev.bat_dau) { mic_ui(true); return; }
      if (ev.tam != null) { el('tl-input').value = ev.tam; return; }
      mic_ui(false);
      if (ev.huy) { el('tl-input').value = ''; return; }
      if (ev.loi) {
        push('b', '<div class="tl-warn">' + esc(ev.loi) + '</div>', '', false);
        return;
      }
      if (ev.text) { el('tl-input').value = ''; hoi(ev.text); }
    });
  }

  /* ---- Mở / đóng --------------------------------------------------------- */
  var MOBILE = window.matchMedia('(max-width:600px)');

  function fit_viewport() {
    if (!MOBILE.matches) return;
    var vv = window.visualViewport;
    var p = el('tl-panel');
    if (!vv) { p.style.removeProperty('--tl-vh'); return; }
    p.style.setProperty('--tl-vh', vv.height + 'px');
    p.style.setProperty('--tl-top', vv.offsetTop + 'px');
  }

  function toggle(open) {
    var p = el('tl-panel'), fab = el('tl-fab');
    var show = (open === undefined) ? p.hidden : !!open;
    p.hidden = !show;
    fab.setAttribute('aria-expanded', String(show));
    if (MOBILE.matches) fab.hidden = show;          // điện thoại: panel full màn, ẩn nút nổi
    if (show) {
      fit_viewport();
      if (!san_sang) { san_sang = true; khoi_phuc(); }
      if (!MOBILE.matches) setTimeout(function () { el('tl-input').focus(); }, 30);
    } else {
      if (window.NgheTieng) NgheTieng.huy();
      dung_doc();
      fab.focus();
    }
  }

  /* ---- Sự kiện ----------------------------------------------------------- */
  function gan_su_kien() {
    el('tl-fab').addEventListener('click', function () { toggle(); });
    el('tl-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var inp = el('tl-input'), q = inp.value.trim();
      if (!q) return;
      inp.value = '';
      hoi(q);
    });

    document.addEventListener('click', function (ev) {
      var t = ev.target.closest('[data-tl-act]');
      if (!t) return;
      var act = t.getAttribute('data-tl-act');
      if (act === 'close') return toggle(false);
      if (act === 'home') { if (window.DocTieng) dung_doc(); return home(); }
      if (act === 'clear') return xoa();
      if (act === 'voice') {
        var v = el('tl-voice');
        v.hidden = !v.hidden;
        t.classList.toggle('on', !v.hidden);
        return;
      }
      if (act === 'stopread') return dung_doc();
      if (act === 'mic') return mic_bam();
      if (act === 'ask') return hoi(t.getAttribute('data-q'));
      if (act === 'doc-ma') return mo_ma(t.getAttribute('data-ma'));
      if (act === 'doc') return doc_bong(t.closest('.tl-msg'));
      if (act === 'copy') {
        var d = t.closest('.tl-msg');
        var txt = d.getAttribute('data-text') || d.innerText;
        navigator.clipboard.writeText(txt).then(function () {
          t.textContent = 'Đã sao chép';
          setTimeout(function () { t.textContent = 'Sao chép'; }, 1600);
        }).catch(function () { t.textContent = 'Không sao chép được'; });
      }
    });

    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && !el('tl-panel').hidden) toggle(false);
    });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', fit_viewport);
      window.visualViewport.addEventListener('scroll', fit_viewport);
    }
  }

  /* ---- Khởi động -------------------------------------------------------- */
  function nap_meta() {
    fetch('/api/chat/meta').then(function (r) { return r.json(); }).then(function (m) {
      META = m;
      el('tl-sub').textContent = 'Kho hỏi đáp ' + m.total + ' mục · trích nguyên văn kèm mã mục';
    }).catch(function () {
      el('tl-sub').textContent = 'Chưa nối được kho hỏi đáp';
    });
  }

  function khoi_dong() {
    if (el('tl-fab')) return;                       // đã dựng rồi (script nhúng hai lần)
    dung_khung();
    gan_su_kien();
    nap_meta();
    var con = 2;
    var xong = function () { if (--con === 0) { dung_thanh_giong(); dung_mic(); } };
    if (window.DocTieng) xong(); else them_js(BASE + '/doc-tieng.js', xong);
    if (window.NgheTieng) xong(); else them_js(BASE + '/nghe-tieng.js', xong);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', khoi_dong);
  else khoi_dong();

  window.TroLy = { mo: function () { toggle(true); }, dong: function () { toggle(false); }, hoi: hoi };
})();
