/* ==========================================================================
   교육노트 — 숙제 제출·검사 + 과목별 테스트 점수 + 학부모 열람
   데이터: Supabase (무료 플랜) · RPC 로만 읽고 씀 · 실시간 갱신
   ========================================================================== */
(function () {
  'use strict';

  var CFG = {
    url: 'https://xyqwfnfssvnwqskguafi.supabase.co',
    key: 'sb_publishable_ZDI-3ybHHGZzLzDoyCGKvw_y9LJsNUX',
    bucket: 'homework-photos',
    site: 'https://soulcompany10.github.io/kyoyuk-note/'
  };

  var sb = window.supabase.createClient(CFG.url, CFG.key);

  var WEEK = ['일', '월', '화', '수', '목', '금', '토'];
  var SUBJECTS = ['국어', '문학', '독서', '화법과 작문', '영어', '수학', '과학', '사회', '한국사', '기타'];
  var AV = ['#2F55F0', '#7C4DFF', '#0E9F6E', '#E2860B', '#E2557B', '#0EA5C6', '#8B5CF6', '#EF6C3B'];

  var LS = 'kyoyuk-note:v5';               // 탭 공통: 반·탭 기억
  var SS_ROLE = 'kyoyuk-note:role';         // 탭마다 따로: 역할
  var SS_ME = 'kyoyuk-note:me';             // 탭마다 따로: 선택한 학생
  var SS_PIN = 'kyoyuk-note:pin';           // 탭마다 따로: 선생님 PIN
  var SS_TCODE = 'kyoyuk-note:tcode';       // 탭마다 따로: 로그인한 선생님 코드
  var LS_TCODE = 'kyoyuk-note:lastTeacherCode';   // 기기 기억: 마지막 선생님 코드
  var LS_SCODE = 'kyoyuk-note:studentTeacherCode';  // 기기 기억: 학생이 입력한 선생님 코드

  var S = {
    role: null,          // teacher | student | parent
    screen: 'login',     // teacher 화면: login | signup
    tCode: null,         // 로그인한 선생님 코드 (예: DAHYEON)
    tInfo: null,         // { teacher_code, name, subject }
    pin: null,
    stCode: null,        // 학생이 쓰는 선생님 코드
    newTeacher: null,    // 방금 만든 코드 (환영 카드)
    me: null,            // student id
    parentCode: null,
    tab: 'homework',     // teacher tab: homework | scores | manage
    cls: null,           // teacher: class filter
    hw: null,            // teacher: assignment id
    filter: 'all',
    roster: null,
    data: null,
    loading: false,
    error: null,
    connected: false,
    connecting: false,
    updatedAt: null
  };

  var sheetData = null;
  var closeTimer = null;
  var toastTimer = null;
  var refreshTimer = null;
  var channel = null;

  /* ---------------------------------------------------------------- 도우미 */

  var els = {
    app: document.getElementById('app'),
    screen: document.getElementById('screen'),
    roleBtn: document.getElementById('roleBtn'),
    backdrop: document.getElementById('backdrop'),
    sheet: document.getElementById('sheet'),
    toast: document.getElementById('toast'),
    fileCamera: document.getElementById('fileCamera'),
    fileAlbum: document.getElementById('fileAlbum'),
    live: document.getElementById('live'),
    liveText: document.getElementById('liveText')
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
  }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function fmtDate(d) {
    d = new Date(d);
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + WEEK[d.getDay()] + ')';
  }
  function fmtTime(d) {
    d = new Date(d);
    var h = d.getHours(), ap = h < 12 ? '오전' : '오후';
    h = h % 12 || 12;
    return ap + ' ' + h + ':' + pad(d.getMinutes());
  }
  function fmtDateTime(d) { return fmtDate(d) + ' ' + fmtTime(d); }
  function fmtDay(ymd) {
    if (!ymd) return '';
    var p = String(ymd).slice(0, 10).split('-');
    return Number(p[1]) + '월 ' + Number(p[2]) + '일';
  }
  function sameDay(a, b) {
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }
  function relTime(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d)) return '';
    return sameDay(d, new Date()) ? fmtTime(d) : (d.getMonth() + 1) + '/' + d.getDate() + ' ' + fmtTime(d);
  }
  function dday(due) {
    if (!due) return { text: '마감 없음', cls: '' };
    var t = new Date(); t.setHours(0, 0, 0, 0);
    var d = new Date(due); d.setHours(0, 0, 0, 0);
    var n = Math.round((d - t) / 864e5);
    if (n < 0) return { text: '마감 지남', cls: 'is-over' };
    if (n === 0) return { text: '오늘 마감', cls: 'is-today' };
    if (n === 1) return { text: '내일 마감', cls: 'is-soon' };
    return { text: 'D-' + n, cls: '' };
  }
  function avColor(name) {
    var h = 0;
    for (var i = 0; i < String(name).length; i++) h = (h * 31 + String(name).codePointAt(i)) >>> 0;
    return AV[h % AV.length];
  }
  function num(v) { var n = Number(v); return isFinite(n) ? n : null; }
  function pctOf(sc) {
    var s = num(sc.score), t = num(sc.total);
    if (s == null || !t) return null;
    return Math.round((s / t) * 100);
  }
  function avgPct(list) {
    var arr = list.map(pctOf).filter(function (v) { return v != null; });
    if (!arr.length) return null;
    return Math.round(arr.reduce(function (a, b) { return a + b; }, 0) / arr.length);
  }
  function localDT(d) {
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function todayYMD() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function subjClass(subject) {
    var s = String(subject || '');
    if (s.indexOf('국어') >= 0 || s.indexOf('문학') >= 0 || s.indexOf('독서') >= 0 || s.indexOf('화법') >= 0) return '';
    if (s.indexOf('영어') >= 0) return 'eng';
    if (s.indexOf('수학') >= 0) return 'math';
    return 'sci';
  }
  function unique(arr) {
    var out = [];
    arr.forEach(function (v) { if (v && out.indexOf(v) < 0) out.push(v); });
    return out;
  }

  var ICON_CLOCK = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
    '<circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.8"/>' +
    '<path d="M12 7.8V12l3 1.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
  var ICON_CAM = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
    '<path d="M4 8.5h2.2l1.2-2h9.2l1.2 2H20a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 20 19.5H4A1.5 1.5 0 0 1 2.5 18v-8A1.5 1.5 0 0 1 4 8.5Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' +
    '<circle cx="12" cy="13.4" r="3.4" stroke="currentColor" stroke-width="1.7"/></svg>';
  var ICON_ALBUM = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
    '<rect x="3" y="4.5" width="18" height="15" rx="3" stroke="currentColor" stroke-width="1.7"/>' +
    '<circle cx="8.6" cy="9.8" r="1.6" stroke="currentColor" stroke-width="1.7"/>' +
    '<path d="M3.6 17.2l4.6-4.2 3.3 3 3.1-2.7 5.8 5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function markSVG(s) {
    return '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
      '<rect x="4" y="3" width="16" height="18" rx="4" fill="#fff" opacity=".95"/>' +
      '<path d="M8 8h8M8 12h6" stroke="#3C5EFF" stroke-width="2" stroke-linecap="round"/>' +
      '<path d="M9 16.4l2 2 4-4.2" stroke="#11B981" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }

  /* ---------------------------------------------------------------- API */

  function rpc(name, args) {
    return sb.rpc(name, args || {}).then(function (res) {
      if (res.error) throw new Error(res.error.message || 'rpc-failed');
      return res.data;
    });
  }

  function normCode(v) {
    return String(v == null ? '' : v).replace(/\s+/g, '').toUpperCase();
  }

  function refresh() {
    if (S.role === 'teacher' && (!S.pin || !S.tCode)) return Promise.resolve();
    if (S.role === 'student' && !S.me) return Promise.resolve();
    if (S.role === 'parent' && !S.parentCode) return Promise.resolve();

    var p;
    if (S.role === 'teacher') {
      p = rpc('teacher_data', { p_code: S.tCode, p_pin: S.pin }).then(function (d) {
        if (!d || d.ok !== true) { S.pin = null; sessionStorage.removeItem(SS_PIN); throw new Error('pin'); }
        S.data = d;
        S.tInfo = d.teacher;
      });
    } else if (S.role === 'student') {
      p = rpc('student_board', { p_student: S.me }).then(function (d) {
        if (!d || d.ok !== true) throw new Error('not_found');
        S.data = d;
      });
    } else {
      p = rpc('parent_view', { p_code: S.parentCode }).then(function (d) {
        S.data = d;
      });
    }

    return p.then(function () {
      S.error = null;
      S.updatedAt = new Date();
      render();
    }).catch(function (e) {
      if (e.message === 'pin') { render(); toast('선생님 코드나 PIN 이 바뀌었어요. 다시 입력해 주세요.'); return; }
      if (e.message === 'not_found' && S.role === 'student') {
        S.me = null; S.data = null;
        savePrefs();
        loadRoster();
        toast('선생님이 학생 정보를 바꿨어요. 이름을 다시 선택해 주세요.');
        return;
      }
      S.error = e.message;
      render();
    });
  }

  function scheduleRefresh() {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(function () { refresh(); }, 450);
  }

  function loadRoster() {
    if (!S.stCode) { S.roster = null; render(); return Promise.resolve(); }
    return rpc('student_roster', { p_code: S.stCode }).then(function (d) {
      if (!d || d.ok !== true) {
        S.stCode = null; S.roster = null;
        try { localStorage.removeItem(LS_SCODE); } catch (e) {}
        toast('선생님 코드를 확인해 주세요.');
        render();
        return;
      }
      S.tInfo = d.teacher;
      S.roster = d.students || [];
      render();
    }).catch(function () { S.roster = []; render(); });
  }

  var retryCount = 0;
  var retryTimer = null;

  function startRealtime() {
    if (!sb || channel) return;
    S.connecting = true;
    paintLive();

    var ch = sb.channel('kyoyuk-note');
    channel = ch;

    ch.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'events' }, function () {
      if (channel !== ch) return;
      scheduleRefresh();
    }).subscribe(function (status) {
      if (channel !== ch) return;   // 지난 채널이 늦게 보내는 신호는 무시
      S.connected = status === 'SUBSCRIBED';
      S.connecting = !S.connected;
      paintLive();
      if (S.connected) { retryCount = 0; refresh(); return; }
      if ((status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') && retryCount < 6) {
        retryCount++;
        clearTimeout(retryTimer);
        retryTimer = setTimeout(function () {
          var dead = channel;
          channel = null;
          if (dead) { try { sb.removeChannel(dead); } catch (e) {} }
          startRealtime();
        }, 3000 * retryCount);
      }
    });
  }

  function paintLive() {
    if (!els.live) return;
    if (!S.role || S.role === 'parent' && !S.parentCode) { els.live.hidden = true; return; }
    els.live.hidden = false;
    els.live.className = 'live' + (S.connected ? ' is-on' : '');
    els.liveText.textContent = S.connected ? '실시간 연결' : (S.connecting ? '연결 중' : '연결 안 됨');
  }

  /* ---------------------------------------------------------------- 사진 */

  function shrink(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var max = 1200;
        var w = img.naturalWidth, h = img.naturalHeight;
        var sc = Math.min(1, max / Math.max(w, h));
        w = Math.max(1, Math.round(w * sc));
        h = Math.max(1, Math.round(h * sc));
        var c = document.createElement('canvas');
        c.width = w; c.height = h;
        var ctx = c.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        c.toBlob(function (blob) { blob ? resolve(blob) : reject(new Error('blob')); }, 'image/jpeg', 0.82);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('image-load')); };
      img.src = url;
    });
  }

  function uploadBlob(blob, path) {
    return sb.storage.from(CFG.bucket).upload(path, blob, { contentType: 'image/jpeg', upsert: false, cacheControl: '3600' })
      .then(function (res) {
        if (res.error) throw res.error;
        return sb.storage.from(CFG.bucket).getPublicUrl(path).data.publicUrl;
      });
  }

  function uploadPhoto(blob, sid, aid) {
    return uploadBlob(blob, sid + '/' + aid + '-' + Date.now() + '.jpg');
  }

  /* ---------------------------------------------------------------- 렌더 */

  function render() {
    var y = els.screen.scrollTop;
    els.app.classList.toggle('is-gate', !S.role);

    var html = '';
    if (!S.role) {
      els.roleBtn.hidden = true;
      html = gateHTML();
    } else if (S.role === 'teacher') {
      els.roleBtn.hidden = false;
      els.roleBtn.textContent = '나가기';
      html = S.pin && S.tCode ? teacherHTML() : (S.screen === 'signup' ? teacherSignupHTML() : teacherAuthHTML());
    } else if (S.role === 'student') {
      els.roleBtn.hidden = false;
      els.roleBtn.textContent = '학생 바꾸기';
      html = S.me ? studentHTML() : studentPickerHTML();
    } else {
      els.roleBtn.hidden = false;
      els.roleBtn.textContent = '나가기';
      html = parentHTML();
    }

    els.screen.innerHTML = html;
    els.screen.scrollTop = y;
    paintLive();
  }

  /* ---------- 시작 화면 ---------- */

  function gateHTML() {
    return '' +
      '<section class="gate">' +
      '<div class="gate-mark">' + markSVG(46) + '</div>' +
      '<h1 class="gate-title">교육노트</h1>' +
      '<p class="gate-sub">숙제 제출·검사부터<br>과목별 시험 점수까지 한 곳에서.</p>' +
      '<div class="gate-actions">' +
      '<button class="btn btn-primary btn-lg" data-action="role" data-role="student">학생으로 시작</button>' +
      '<button class="btn btn-ghost btn-lg" data-action="role" data-role="teacher">선생님으로 시작</button>' +
      '<button class="btn btn-ghost btn-lg" data-action="role" data-role="parent">학부모로 시작 <span class="muted-sm">(자녀 코드)</span></button>' +
      '</div>' +
      '<p class="gate-note">학생은 선생님 코드로, 선생님은 자기 코드 + PIN 으로 들어옵니다.<br>실시간 저장 · Supabase</p>' +
      '</section>';
  }

  function lastTeacherCode() {
    try { return localStorage.getItem(LS_TCODE) || ''; } catch (e) { return ''; }
  }

  /* ---------- 선생님 로그인 / 새 코드 ---------- */

  function teacherAuthHTML() {
    return '' +
      '<section class="gate">' +
      '<div class="gate-mark">' + markSVG(46) + '</div>' +
      '<h1 class="gate-title">선생님 로그인</h1>' +
      '<p class="gate-sub">선생님 코드와 PIN 을 입력해 주세요.</p>' +
      '<form class="pin-box" data-form="teacher">' +
      '<input type="text" class="code-input" id="tCodeInput" placeholder="선생님 코드" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="선생님 코드" value="' + esc(S.tCode || lastTeacherCode()) + '">' +
      '<input type="password" inputmode="numeric" autocomplete="off" id="pinInput" placeholder="PIN" maxlength="24" aria-label="선생님 PIN">' +
      '<button class="btn btn-primary btn-block" type="submit">들어가기</button>' +
      '</form>' +
      '<button class="link-btn" data-action="go-signup">처음이신가요? <b>새 선생님 무료 코드 만들기</b></button>' +
      '<p class="gate-note">코드마다 학생·과제·점수가 따로 보관됩니다.<br>다른 선생님의 기록은 보이지 않아요.</p>' +
      '</section>';
  }

  function teacherSignupHTML() {
    return '' +
      '<div class="hero">' +
      '<p class="eyebrow">무료 · 1분</p>' +
      '<div class="hero-row"><h1>새 선생님 코드 만들기</h1></div>' +
      '<p class="hero-note">코드가 만들어지자마자 학생에게 보낼 초대 링크가 나옵니다.</p>' +
      '</div>' +
      '<form class="form-grid" data-form="signup">' +
      '<label class="field"><span>선생님 이름</span>' +
      '<input id="suName" placeholder="예: 김선생" maxlength="40" autocomplete="name"></label>' +
      '<label class="field"><span>대표 과목</span>' +
      '<input id="suSubject" list="suSubjList" value="국어" placeholder="예: 수학">' +
      '<datalist id="suSubjList">' + SUBJECTS.map(function (s) { return '<option value="' + esc(s) + '">'; }).join('') + '</datalist></label>' +
      '<label class="field"><span>PIN <em>(4자 이상 · 나중에 변경 가능)</em></span>' +
      '<input id="suPin" type="password" inputmode="numeric" autocomplete="new-password" placeholder="••••" maxlength="24"></label>' +
      '<button class="btn btn-primary btn-block" type="submit">무료 코드 발급</button>' +
      '<button class="btn btn-ghost btn-block" type="button" data-action="go-login">로그인으로 돌아가기</button>' +
      '</form>' +
      '<p class="hint">이름·과목·PIN 만 넣으면 바로 쓸 수 있습니다. 학생과 학부모는 선생님 코드를 몰라도 링크로 들어옵니다.</p>';
  }

  /* ---------- 학생: 선생님 코드 입력 ---------- */

  function studentCodeHTML() {
    return '' +
      '<section class="gate">' +
      '<div class="gate-mark">' + markSVG(46) + '</div>' +
      '<h1 class="gate-title">선생님 코드 입력</h1>' +
      '<p class="gate-sub">선생님께 받은 코드를 넣으면<br>그 선생님의 반·숙제만 보입니다.</p>' +
      '<form class="pin-box" data-form="stcode">' +
      '<input type="text" class="code-input" id="stCodeInput" placeholder="예: DAHYEON" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="선생님 코드">' +
      '<button class="btn btn-primary btn-block" type="submit">들어가기</button>' +
      '</form>' +
      '<p class="gate-note">한 번 넣으면 이 폰에 기억됩니다.<br>선생님이 보낸 링크(<b>?t=코드</b>)로 들어오면 자동으로 채워집니다.</p>' +
      '</section>';
  }

  /* ---------- 선생님 ---------- */

  function teacherHTML() {
    var d = S.data;
    if (!d) return loadingHTML('선생님 데이터를 불러오는 중…');

    var classes = teacherClasses(d);
    if (!S.cls || classes.indexOf(S.cls) < 0) S.cls = classes[0] || '';

    var tabs = [
      ['homework', '숙제 검사'],
      ['scores', '시험 점수'],
      ['notices', '반 공지'],
      ['manage', '관리']
    ];

    return '' +
      welcomeCardHTML() +
      '<div class="hero">' +
      '<p class="eyebrow">' + esc(fmtDate(new Date())) + ' · ' + esc(d.teacher.name) + ' 선생님 · ' + esc(d.teacher.subject) + '</p>' +
      '<div class="hero-row"><h1>숙제 검사</h1>' +
      '<span class="hero-btns">' +
      '<button class="who" data-action="open-invite">코드·초대</button>' +
      '<button class="who" data-action="change-pin">PIN</button></span></div>' +
      '</div>' +
      '<div class="chips-scroll">' +
      classes.map(function (c) {
        return '<button class="cchip ' + (c === S.cls ? 'on' : '') + '" data-action="set-class" data-id="' + esc(c) + '">' + esc(c) + '</button>';
      }).join('') +
      '</div>' +
      '<div class="seg">' +
      tabs.map(function (t) {
        return '<button class="seg-btn ' + (S.tab === t[0] ? 'on' : '') + '" data-action="set-tab" data-id="' + t[0] + '">' + t[1] + '</button>';
      }).join('') +
      '</div>' +
      (S.tab === 'homework' ? teacherHomeworkHTML(d) :
        S.tab === 'scores' ? teacherScoresHTML(d) :
        S.tab === 'notices' ? teacherNoticesHTML(d) : teacherManageHTML(d)) +
      footHTML();
  }

  function teacherClasses(d) {
    var out = [];
    (d.classes || []).forEach(function (c) { out.push(c.name); });
    (d.students || []).forEach(function (s) { out.push(s.class_name); });
    (d.assignments || []).forEach(function (a) { out.push(a.class_name); });
    (d.notices || []).forEach(function (n) { out.push(n.class_name); });
    return unique(out);
  }

  function studentLinkFor(code) { return CFG.site + '?t=' + encodeURIComponent(code || ''); }

  function welcomeCardHTML() {
    if (!S.newTeacher) return '';
    var code = S.newTeacher.teacher_code;
    return '<section class="card welcome">' +
      '<p class="eyebrow">코드가 만들어졌어요</p>' +
      '<div class="codebox"><span class="cb-label">내 선생님 코드</span><code class="code big">' + esc(code) + '</code></div>' +
      '<p class="hint" style="margin-top:8px">학생에게는 아래 초대 링크를 보내면 됩니다. 링크를 열면 선생님 코드가 자동으로 기억됩니다.</p>' +
      '<div class="btn-row">' +
      '<button class="icon-btn2" data-action="copy-student-link">학생 초대 링크 복사</button>' +
      '<button class="icon-btn2" data-action="copy-teacher-code">코드 복사</button>' +
      '</div>' +
      '<button class="btn btn-soft btn-block" data-action="dismiss-welcome" style="margin-top:10px">확인했어요</button>' +
      '</section>';
  }

  function teacherHomeworkHTML(d) {
    var cls = S.cls;
    var hws = d.assignments.filter(function (a) { return a.class_name === cls; });
    if (!hws.length) {
      return emptyBox('📓', '이 반에는 아직 과제가 없어요.<br><b>과제·학생 관리</b>에서 새 과제를 추가해 주세요.');
    }
    var hwId = S.hw && hws.some(function (h) { return h.id === S.hw; }) ? S.hw : hws[0].id;
    S.hw = hwId;
    var hw = hws.filter(function (h) { return h.id === hwId; })[0];

    var students = d.students.filter(function (s) { return s.class_name === cls; });
    var subsByStudent = {};
    d.submissions.filter(function (x) { return x.assignment_id === hw.id; }).forEach(function (x) {
      subsByStudent[x.student_id] = x;
    });

    var rows = students.map(function (s) { return { sid: s.id, name: s.name, sub: subsByStudent[s.id] || null }; });
    var total = rows.length;
    var subCount = rows.filter(function (r) { return !!r.sub; }).length;
    var checked = rows.filter(function (r) { return r.sub && r.sub.check_status === 'checked'; }).length;
    var missing = total - subCount;
    var pct = total ? Math.round((subCount / total) * 100) : 0;

    var shown = rows.filter(function (r) {
      if (S.filter === 'submitted') return !!r.sub;
      if (S.filter === 'missing') return !r.sub;
      if (S.filter === 'checked') return r.sub && r.sub.check_status !== 'pending';
      return true;
    });

    var dd = dday(hw.due_at);

    return '' +
      (hws.length > 1 ? '<div class="hw-pills">' + hws.map(function (h) {
        return '<button class="pill ' + (h.id === hw.id ? 'on' : '') + '" data-action="set-hw" data-id="' + h.id + '">' +
          esc(h.short || h.title) + '</button>';
      }).join('') + '</div>' : '') +

      '<section class="card assign">' +
      '<div class="assign-top">' +
      '<span class="subj ' + subjClass(hw.subject) + '">' + esc(hw.subject) + '</span>' +
      '<span class="classname">' + esc(hw.school || '') + (hw.school ? ' · ' : '') + esc(hw.class_name) + '</span>' +
      '<span class="dday ' + dd.cls + '" style="margin-left:auto">' + dd.text + '</span>' +
      '</div>' +
      '<h2>' + esc(hw.title) + '</h2>' +
      (hw.range_text ? '<p class="range">' + esc(hw.range_text) + '</p>' : '') +
      '<div class="assign-meta">' + ICON_CLOCK + '마감 ' + esc(hw.due_at ? fmtDateTime(hw.due_at) : '없음') + '</div>' +
      '<div class="progress"><span style="width:' + pct + '%"></span></div>' +
      '<p class="progress-cap">' + total + '명 중 ' + subCount + '명 제출 · ' + checked + '명 검사 완료</p>' +
      '</section>' +

      '<div class="tiles">' +
      tileHTML('all', total, '전체', '') +
      tileHTML('submitted', subCount, '제출', 't-sub') +
      tileHTML('missing', missing, '미제출', 't-miss') +
      tileHTML('checked', checked, '검사 완료', 't-done') +
      '</div>' +

      '<div class="list-head"><h2>학생별 현황</h2><span>' + shown.length + '명</span></div>' +
      '<div class="rows">' + (shown.length ? shown.map(function (r) { return studentRow(hw, r); }).join('') :
        emptyBox('🔍', '해당하는 학생이 없어요.')) + '</div>';
  }

  function tileHTML(f, n, label, cls) {
    return '<button class="tile ' + cls + ' ' + (S.filter === f ? 'on' : '') + '" data-action="filter" data-f="' + f + '">' +
      '<b>' + n + '</b><span>' + label + '</span></button>';
  }

  function studentRow(hw, r) {
    var sub = r.sub, badge, subText;
    if (!sub) {
      badge = '<span class="badge badge-todo">미제출</span>';
      subText = '아직 제출 전';
    } else if (sub.check_status === 'checked') {
      badge = '<span class="badge badge-done">검사 완료</span>';
      subText = relTime(sub.submitted_at) + ' 제출';
    } else if (sub.check_status === 'redo') {
      badge = '<span class="badge badge-redo">보완 필요</span>';
      subText = relTime(sub.submitted_at) + ' 제출';
    } else {
      badge = '<span class="badge badge-sub">검사 대기</span>';
      subText = relTime(sub.submitted_at) + ' 제출';
    }

    return '<button class="row" data-action="open-check" data-sid="' + r.sid + '">' +
      '<span class="avatar" style="--av:' + avColor(r.name) + '">' + esc(r.name.charAt(0)) + '</span>' +
      '<span class="row-main"><span class="row-name">' + esc(r.name) + '</span>' +
      '<span class="row-sub">' + esc(subText) + '</span></span>' + badge + '</button>';
  }

  function teacherScoresHTML(d) {
    var cls = S.cls;
    var students = d.students.filter(function (s) { return s.class_name === cls; });
    if (!students.length) return emptyBox('👥', '이 반에는 아직 학생이 없어요.<br><b>과제·학생 관리</b>에서 학생을 추가해 주세요.');

    var byStudent = {};
    d.scores.forEach(function (sc) { (byStudent[sc.student_id] = byStudent[sc.student_id] || []).push(sc); });

    var rows = students.map(function (s) {
      var list = byStudent[s.id] || [];
      return '' +
        '<button class="row" data-action="open-scores" data-sid="' + s.id + '">' +
        '<span class="avatar" style="--av:' + avColor(s.name) + '">' + esc(s.name.charAt(0)) + '</span>' +
        '<span class="row-main">' +
        '<span class="row-name">' + esc(s.name) + '</span>' +
        '<span class="row-sub">' + (list.length ? list.length + '회 응시 · 평균 ' + avgPct(list) + '점' : '기록 없음') + '</span>' +
        '</span>' +
        '<span class="badge badge-soft">' + (list.length ? (list[0].subject + ' ' + (num(list[0].score) == null ? '-' : num(list[0].score))) : '점수 추가') + '</span>' +
        '</button>';
    }).join('');

    return '<div class="list-head"><h2>학생별 시험 점수</h2><span>' + students.length + '명</span></div>' +
      '<div class="rows">' + rows + '</div>';
  }

  function noticeCardHTML(n, canDelete) {
    return '<article class="card notice">' +
      '<div class="notice-top"><span class="notice-when">' + esc(fmtDateTime(n.created_at)) + '</span>' +
      (canDelete ? '<button class="icon-btn2 danger" data-action="del-notice" data-id="' + n.id + '">삭제</button>' : '') +
      '</div>' +
      (n.image_url ? '<img class="notice-img" src="' + esc(n.image_url) + '" alt="공지 사진">' : '') +
      '<p class="notice-body">' + esc(n.body).replace(/\n/g, '<br>') + '</p>' +
      '</article>';
  }

  function noticesHTML(notices, title) {
    if (!notices || !notices.length) return '';
    return '<div class="list-head"><h2>' + esc(title) + '</h2><span>' + notices.length + '개</span></div>' +
      '<div class="notices">' + notices.map(function (n) { return noticeCardHTML(n, false); }).join('') + '</div>';
  }

  function teacherNoticesHTML(d) {
    var cls = S.cls;
    if (!cls) return emptyBox('📣', '먼저 <b>관리</b> 탭에서 반을 만들어 주세요.');
    var list = (d.notices || []).filter(function (n) { return n.class_name === cls; });
    var students = d.students.filter(function (s) { return s.class_name === cls; }).length;

    return '<section class="card assign">' +
      '<div class="assign-top"><span class="classname">' + esc(cls) + '</span>' +
      '<span class="badge badge-soft" style="margin-left:auto">공지 ' + list.length + ' · 학생 ' + students + '명</span></div>' +
      '<h2>' + esc(cls) + ' 공지 피드</h2>' +
      '<p class="range">여기에 올린 글이 이 반 학생 전원과 이 반 학부모 화면에 바로 보입니다.</p>' +
      '<button class="btn btn-primary btn-block" data-action="open-notice" data-cls="' + esc(cls) + '" style="margin-top:12px">+ 공지 · 공통 숙제 올리기</button>' +
      '</section>' +
      '<div class="list-head"><h2>올린 공지</h2><span>' + list.length + '개</span></div>' +
      '<div class="notices">' +
      (list.length ? list.map(function (n) { return noticeCardHTML(n, true); }).join('')
        : emptyBox('📣', '아직 공지가 없어요.<br>첫 공지를 올리면 학생·학부모 화면에 바로 나타납니다.')) +
      '</div>';
  }

  function teacherManageHTML(d) {
    var classes = teacherClasses(d);
    var byClass = {};
    d.students.forEach(function (s) { (byClass[s.class_name] = byClass[s.class_name] || []).push(s); });
    var noticeCount = {};
    (d.notices || []).forEach(function (n) { noticeCount[n.class_name] = (noticeCount[n.class_name] || 0) + 1; });

    return '' +
      '<div class="grid2">' +
      '<button class="btn btn-primary" data-action="open-assign-form">+ 새 과제</button>' +
      '<button class="btn btn-soft" data-action="open-student-form">+ 학생 추가</button>' +
      '</div>' +

      '<div class="list-head"><h2>내 반</h2><span>' + classes.length + '개</span></div>' +
      '<div class="card manage-card">' +
      (classes.length ? classes.map(function (c) {
        return '<div class="linkrow">' +
          '<span class="linkrow-name">' + esc(c) + ' <em class="muted-sm">' + (byClass[c] || []).length + '명 · 공지 ' + (noticeCount[c] || 0) + '</em></span>' +
          '<button class="icon-btn2" data-action="open-notice" data-cls="' + esc(c) + '">공지 쓰기</button>' +
          '<button class="icon-btn2 danger" data-action="del-class" data-cls="' + esc(c) + '">반 삭제</button>' +
          '</div>';
      }).join('') : '<p class="hint" style="margin:2px 0">아직 반이 없어요. 아래에서 반을 먼저 만들어 주세요.</p>') +
      '<button class="icon-btn2" data-action="open-class-form" style="margin-top:8px">+ 새 반 만들기</button>' +
      '</div>' +

      '<div class="list-head"><h2>내 선생님 코드</h2><span>' + esc(d.teacher.teacher_code) + '</span></div>' +
      '<div class="card manage-card">' +
      '<div class="linkrow"><span class="linkrow-name">학생 초대 링크 <em class="muted-sm">(?t=코드)</em></span>' +
      '<button class="icon-btn2" data-action="copy-student-link">링크 복사</button>' +
      '<button class="icon-btn2" data-action="copy-teacher-code">코드 복사</button></div>' +
      '<p class="hint" style="margin:8px 0 0">학생은 이 링크로 들어오면 <b>' + esc(d.teacher.subject) + '</b> 선생님 반만 보입니다. 학부모님은 학생별 링크만 있으면 되고 선생님 코드는 필요 없습니다.</p>' +
      '</div>' +

      '<div class="list-head"><h2>학부모 열람 링크</h2><span>' + d.students.length + '명</span></div>' +
      '<p class="hint" style="margin:-4px 2px 10px">학부모님께 링크를 보내면 자녀의 제출·검사·점수만 보입니다. 다른 학생은 보이지 않아요.</p>' +
      classes.map(function (c) {
        return '<div class="card manage-card">' +
          '<div class="assign-top"><span class="classname">' + esc(c) + ' · ' + (byClass[c] || []).length + '명</span></div>' +
          ((byClass[c] || []).length ? (byClass[c] || []).map(function (s) {
            return '<div class="linkrow">' +
              '<span class="linkrow-name">' + esc(s.name) + '</span>' +
              '<code class="code">' + esc(s.parent_code) + '</code>' +
              '<button class="icon-btn2" data-action="copy-parent" data-code="' + esc(s.parent_code) + '">링크 복사</button>' +
              '</div>';
          }).join('') : '<p class="hint" style="margin:8px 0 0">아직 학생이 없어요. 위에서 학생을 추가하면 링크가 생깁니다.</p>') +
          '</div>';
      }).join('') +

      '<div class="list-head"><h2>과제</h2><span>' + d.assignments.length + '개</span></div>' +
      '<div class="rows">' + (d.assignments.length ? d.assignments.map(function (a) {
        return '<div class="row row-static">' +
          '<span class="row-main"><span class="row-name">' + esc(a.title) + '</span>' +
          '<span class="row-sub">' + esc(a.class_name) + ' · 마감 ' + esc(a.due_at ? fmtDateTime(a.due_at) : '없음') + '</span></span>' +
          '<button class="icon-btn2 danger" data-action="del-assign" data-id="' + a.id + '">삭제</button>' +
          '</div>';
      }).join('') : emptyBox('📓', '등록된 과제가 없어요.')) + '</div>' +
      '<p class="hint" style="margin:10px 2px">반은 위에서 직접 만들고, 학생·과제·공지는 반별로 따로 관리됩니다. 학생을 지우면 그 학생의 제출·점수도 함께 지워져요.</p>';
  }

  /* ---------- 학생 ---------- */

  function teacherLabel() {
    var t = S.tInfo || {};
    return (t.subject ? t.subject + ' · ' : '') + (t.name ? t.name + ' 선생님' : '') + (t.teacher_code ? ' (' + t.teacher_code + ')' : '');
  }

  function studentPickerHTML() {
    if (!S.stCode) return studentCodeHTML();
    if (!S.roster) return loadingHTML('학생 목록을 불러오는 중…');
    if (!S.roster.length) {
      return '<div class="hero"><p class="eyebrow">' + esc(teacherLabel()) + '</p>' +
        '<div class="hero-row"><h1>내 이름 선택</h1>' +
        '<button class="who" data-action="change-stcode">코드 변경</button></div></div>' +
        emptyBox('👥', '이 선생님 반에 등록된 학생이 아직 없어요.<br>선생님께 학생 등록을 요청해 주세요.');
    }

    var classes = unique(S.roster.map(function (s) { return s.class_name; }));
    if (!S.cls || classes.indexOf(S.cls) < 0) S.cls = classes[0];

    var list = S.roster.filter(function (s) { return s.class_name === S.cls; });

    return '' +
      '<div class="hero"><p class="eyebrow">' + esc(teacherLabel()) + '</p>' +
      '<div class="hero-row"><h1>내 이름 선택</h1>' +
      '<button class="who" data-action="change-stcode">코드 변경</button></div>' +
      '<p class="hero-note">같은 반 이름을 눌러 주세요.</p></div>' +
      '<div class="chips-scroll">' + classes.map(function (c) {
        return '<button class="cchip ' + (c === S.cls ? 'on' : '') + '" data-action="set-pick-class" data-id="' + esc(c) + '">' + esc(c) + '</button>';
      }).join('') + '</div>' +
      '<div class="pick-list">' + list.map(function (s) {
        return '<button class="pick" data-action="pick-me" data-id="' + s.id + '">' +
          '<span class="avatar" style="--av:' + avColor(s.name) + '">' + esc(s.name.charAt(0)) + '</span>' +
          '<span class="pick-main"><span class="pick-name">' + esc(s.name) + '</span>' +
          '<span class="pick-sub">' + esc(s.school || '') + (s.school ? ' · ' : '') + esc(s.class_name) + '</span></span>' +
          '</button>';
      }).join('') + '</div>';
  }

  function studentHTML() {
    var d = S.data;
    if (!d) return loadingHTML('내 숙제를 불러오는 중…');
    var st = d.student;
    var items = d.assignments || [];
    var byAssign = {};
    (d.submissions || []).forEach(function (x) { byAssign[x.assignment_id] = x; });

    var subbed = items.filter(function (a) { return !!byAssign[a.id]; });
    var checked = items.filter(function (a) { return byAssign[a.id] && byAssign[a.id].check_status !== 'pending'; });
    var scores = d.scores || [];
    var avg = avgPct(scores);

    return '' +
      '<div class="hero">' +
      '<p class="eyebrow">' + esc(st.class_name) + (st.teacher_name ? ' · ' + esc(st.teacher_name) + ' 선생님' : '') + '</p>' +
      '<div class="hero-row"><h1>' + esc(st.name) + '</h1>' +
      '<span class="hero-btns">' +
      '<button class="who" data-action="change-stcode">선생님</button>' +
      '<button class="who" data-action="change-me"><span class="avatar sm" style="--av:' + avColor(st.name) + '">' + esc(st.name.charAt(0)) + '</span>변경</button></span></div>' +
      '<div class="stats3">' +
      '<div class="st"><b>' + items.length + '</b><span>내 숙제</span></div>' +
      '<div class="st"><b>' + subbed.length + '</b><span>제출</span></div>' +
      '<div class="st"><b>' + (avg == null ? '-' : avg) + '</b><span>점수 평균</span></div>' +
      '</div></div>' +

      noticesHTML(d.notices, '반 공지') +

      (items.length ? items.map(function (a) { return studentCard(a, byAssign[a.id]); }).join('') :
        emptyBox('🌤', '지금은 숙제가 없어요.')) +

      scoreSectionHTML(scores, '내 시험 점수') +
      footHTML();
  }

  function studentCard(hw, sub) {
    var dd = dday(hw.due_at);
    var cs = !sub ? 'is-todo' : sub.check_status === 'checked' ? 'is-done' : sub.check_status === 'redo' ? 'is-redo' : '';

    var foot;
    if (!sub) {
      foot = '<span class="badge badge-todo">미제출</span>' +
        '<button class="btn btn-primary btn-sm" data-action="open-submit" data-id="' + hw.id + '">숙제 제출하기</button>';
    } else if (sub.check_status === 'checked') {
      foot = '<span class="badge badge-done">검사 완료</span>' +
        '<button class="btn btn-soft btn-sm" data-action="open-submit" data-id="' + hw.id + '">다시 제출</button>';
    } else if (sub.check_status === 'redo') {
      foot = '<span class="badge badge-redo">보완 필요</span>' +
        '<button class="btn btn-warn btn-sm" data-action="open-submit" data-id="' + hw.id + '">다시 제출</button>';
    } else {
      foot = '<span class="badge badge-sub"><span class="dot"></span>제출 완료</span>' +
        '<button class="btn btn-soft btn-sm" data-action="open-submit" data-id="' + hw.id + '">다시 제출</button>';
    }

    var fb = '';
    if (sub && sub.check_status !== 'pending' && sub.feedback) {
      fb = '<div class="fb ' + (sub.check_status === 'checked' ? 'fb-done' : 'fb-redo') + '">' +
        '<span class="fb-label">선생님 피드백</span><p>' + esc(sub.feedback) + '</p></div>';
    }

    return '' +
      '<article class="card hw ' + cs + '">' +
      '<div class="hw-top">' +
      '<span class="subj ' + subjClass(hw.subject) + '">' + esc(hw.subject) + '</span>' +
      '<span class="classname">' + esc(hw.class_name) + '</span>' +
      '<span class="dday ' + dd.cls + '">' + dd.text + '</span>' +
      '</div>' +
      '<h2 class="hw-title">' + esc(hw.title) + '</h2>' +
      (hw.range_text ? '<p class="hw-range">' + esc(hw.range_text) + '</p>' : '') +
      '<div class="hw-due">' +
      '<span class="due-left">' + ICON_CLOCK + '마감 ' + esc(hw.due_at ? fmtDateTime(hw.due_at) : '없음') + '</span>' +
      (sub ? '<span class="due-right">' + esc(relTime(sub.submitted_at)) + ' 제출</span>' : '') +
      '</div>' +
      '<div class="hw-foot">' + foot + '</div>' + fb +
      '</article>';
  }

  function scoreSectionHTML(scores, title) {
    if (!scores || !scores.length) {
      return '<div class="list-head"><h2>' + esc(title) + '</h2></div>' +
        emptyBox('📊', '아직 등록된 시험 점수가 없어요.');
    }
    var avg = avgPct(scores);
    return '<div class="list-head"><h2>' + esc(title) + '</h2><span>' + (avg == null ? '' : '평균 ' + avg + '점') + '</span></div>' +
      '<div class="card score-list">' + scores.map(function (s) {
        var p = pctOf(s);
        var tone = p == null ? '' : p >= 90 ? 'is-high' : p >= 75 ? 'is-mid' : 'is-low';
        return '<div class="score-row">' +
          '<div class="score-top">' +
          '<span class="subj ' + subjClass(s.subject) + '">' + esc(s.subject) + '</span>' +
          '<span class="score-name">' + esc(s.exam_name) + '</span>' +
          '<span class="score-val ' + tone + '">' +
          (num(s.score) == null ? '-' : num(s.score)) +
          '<i>/' + (num(s.total) == null ? 100 : num(s.total)) + '</i></span>' +
          '</div>' +
          '<div class="score-bar ' + tone + '"><span style="width:' + (p == null ? 0 : Math.max(2, p)) + '%"></span></div>' +
          '<div class="score-meta"><span>' + esc(fmtDay(s.exam_date)) + '</span>' +
          (p == null ? '' : '<span>' + p + '점</span>') + '</div>' +
          (s.comment ? '<p class="score-comment">' + esc(s.comment) + '</p>' : '') +
          '</div>';
      }).join('') + '</div>';
  }

  /* ---------- 학부모 ---------- */

  function parentHTML() {
    if (!S.parentCode) {
      return '' +
        '<section class="gate">' +
        '<div class="gate-mark">' + markSVG(46) + '</div>' +
        '<h1 class="gate-title">학부모 열람</h1>' +
        '<p class="gate-sub">자녀의 열람 코드를 입력해 주세요.<br>선생님이 보내 드린 링크로 들어오시면 바로 열립니다.</p>' +
        '<form class="pin-box" data-form="parent">' +
        '<input type="text" id="parentInput" placeholder="예: ABCD-2345" autocomplete="off" autocapitalize="characters" aria-label="자녀 열람 코드">' +
        '<button class="btn btn-primary btn-block" type="submit">열람하기</button>' +
        '</form>' +
        '<p class="gate-note">다른 학생의 정보는 보이지 않습니다.</p>' +
        '</section>';
    }

    var d = S.data;
    if (!d) return loadingHTML(S.error ? '코드를 확인하지 못했어요.' : '자녀 정보를 불러오는 중…');

    if (d.ok !== true) {
      return '' +
        '<section class="gate">' +
        '<div class="gate-mark">' + markSVG(46) + '</div>' +
        '<h1 class="gate-title">코드를 확인해 주세요</h1>' +
        '<p class="gate-sub">일치하는 학생이 없어요.<br>선생님께 받은 링크나 코드를 다시 확인해 주세요.</p>' +
        '<button class="btn btn-ghost btn-block" data-action="reset-parent">코드 다시 입력</button>' +
        '</section>';
    }

    var st = d.student;
    var items = d.assignments || [];
    var subs = {};
    (d.submissions || []).forEach(function (x) { subs[x.assignment_id] = x; });
    var scores = d.scores || [];

    var submitted = items.filter(function (a) { return !!subs[a.id]; }).length;
    var checked = items.filter(function (a) { return subs[a.id] && subs[a.id].check_status !== 'pending'; }).length;
    var avg = avgPct(scores);

    var rows = items.map(function (a) {
      var sub = subs[a.id];
      var badge, detail = '';
      if (!sub) {
        badge = '<span class="badge badge-todo">미제출</span>';
      } else if (sub.check_status === 'checked') {
        badge = '<span class="badge badge-done">검사 완료</span>';
        detail = '<div class="p-detail">' + esc(fmtDateTime(sub.submitted_at)) + ' 제출 · 검사 ' + esc(relTime(sub.checked_at)) + '</div>' +
          (sub.feedback ? '<div class="fb fb-done"><span class="fb-label">선생님 피드백</span><p>' + esc(sub.feedback) + '</p></div>' : '');
      } else if (sub.check_status === 'redo') {
        badge = '<span class="badge badge-redo">보완 필요</span>';
        detail = '<div class="p-detail">' + esc(fmtDateTime(sub.submitted_at)) + ' 제출</div>' +
          (sub.feedback ? '<div class="fb fb-redo"><span class="fb-label">선생님 피드백</span><p>' + esc(sub.feedback) + '</p></div>' : '');
      } else {
        badge = '<span class="badge badge-sub">검사 대기</span>';
        detail = '<div class="p-detail">' + esc(fmtDateTime(sub.submitted_at)) + ' 제출</div>';
      }

      return '<div class="p-row">' +
        '<div class="p-head"><span class="p-title">' + esc(a.title) + '</span>' + badge + '</div>' +
        '<div class="p-meta">마감 ' + esc(a.due_at ? fmtDateTime(a.due_at) : '없음') + '</div>' +
        detail + '</div>';
    }).join('');

    return '' +
      '<div class="hero">' +
      '<p class="eyebrow">' + esc(st.school || '') + (st.school ? ' · ' : '') + esc(st.class_name) +
      (st.teacher_name ? ' · ' + esc(st.teacher_name) + ' 선생님' : '') + '</p>' +
      '<div class="hero-row"><h1>' + esc(st.name) + ' 학부모님</h1></div>' +
      '<div class="stats3">' +
      '<div class="st"><b>' + submitted + '/' + items.length + '</b><span>제출</span></div>' +
      '<div class="st"><b>' + checked + '</b><span>검사 완료</span></div>' +
      '<div class="st"><b>' + (avg == null ? '-' : avg) + '</b><span>점수 평균</span></div>' +
      '</div></div>' +

      noticesHTML(d.notices, '반 공지') +

      '<div class="list-head"><h2>숙제 제출·검사</h2></div>' +
      (items.length ? '<div class="card p-list">' + rows + '</div>' : emptyBox('🌤', '등록된 숙제가 없어요.')) +

      scoreSectionHTML(scores, '시험 점수') +

      '<p class="hint" style="margin:14px 2px 0">읽기 전용 화면입니다. 제출·수정은 학생 또는 선생님 화면에서 합니다.</p>';
  }

  /* ---------------------------------------------------------------- 공용 조각 */

  function emptyBox(ico, text) {
    return '<div class="empty"><div class="empty-ico">' + ico + '</div><p>' + text + '</p></div>';
  }
  function loadingHTML(msg) {
    return '<div class="loading"><span class="spin"></span><p>' + esc(msg) + '</p></div>';
  }
  function footHTML() {
    return '<div class="foot">' +
      '<p class="foot-note">' + (S.updatedAt ? '마지막 갱신 ' + esc(fmtTime(S.updatedAt)) : '') + ' · Supabase 실시간</p>' +
      '</div>';
  }

  /* ---------------------------------------------------------------- 시트 */

  function openSheet(data) {
    if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
    sheetData = data;
    drawSheet();
    els.backdrop.hidden = false;
    els.sheet.hidden = false;
    requestAnimationFrame(function () {
      els.backdrop.classList.add('open');
      els.sheet.classList.add('open');
    });
  }
  function closeSheet() {
    if (!sheetData) return;
    sheetData = null;
    els.backdrop.classList.remove('open');
    els.sheet.classList.remove('open');
    closeTimer = setTimeout(function () {
      els.backdrop.hidden = true;
      els.sheet.hidden = true;
      els.sheet.innerHTML = '';
      closeTimer = null;
    }, 300);
  }
  function drawSheet() {
    if (!sheetData) return;
    var html = '';
    if (sheetData.kind === 'submit') html = submitSheetHTML();
    else if (sheetData.kind === 'check') html = checkSheetHTML();
    else if (sheetData.kind === 'scores') html = scoresSheetHTML();
    else if (sheetData.kind === 'assign-form') html = assignFormHTML();
    else if (sheetData.kind === 'student-form') html = studentFormHTML();
    else if (sheetData.kind === 'pin') html = pinSheetHTML();
    else if (sheetData.kind === 'invite') html = inviteSheetHTML();
    else if (sheetData.kind === 'class-form') html = classFormHTML();
    else if (sheetData.kind === 'notice-form') html = noticeFormHTML();
    els.sheet.innerHTML = html;
  }
  function grab() { return '<div class="sheet-grab"></div>'; }
  function closeBtn() {
    return '<button class="icon-btn" data-action="close-sheet" aria-label="닫기">' +
      '<svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button>';
  }
  function findAssign(id) {
    var list = (S.data && S.data.assignments) || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function findStudent(id) {
    var list = (S.data && S.data.students) || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function submitSheetHTML() {
    var hw = findAssign(sheetData.hwId);
    if (!hw) return grab() + '<div class="sheet-body">' + emptyBox('❓', '과제를 찾지 못했어요.') + '</div>';
    var sub = null;
    ((S.data && S.data.submissions) || []).forEach(function (x) { if (x.assignment_id === hw.id) sub = x; });

    var upload;
    if (sheetData.photo) {
      upload = '<div class="shot"><img src="' + esc(sheetData.photo) + '" alt="첨부한 숙제 사진">' +
        '<button class="shot-change" data-action="pick-photo" data-mode="album">사진 바꾸기</button>' +
        '<button class="shot-x" data-action="clear-photo" aria-label="사진 삭제">' +
        '<svg width="12" height="12" viewBox="0 0 24 24" fill="none"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></button></div>';
    } else if (sheetData.existingPhoto) {
      upload = '<div class="shot"><img src="' + esc(sheetData.existingPhoto) + '" alt="지난번에 낸 숙제 사진">' +
        '<span class="shot-tag">지난 사진</span>' +
        '<button class="shot-change" data-action="pick-photo" data-mode="album">사진 바꾸기</button></div>';
    } else {
      upload = '<div class="up-grid">' +
        '<button class="up-btn" data-action="pick-photo" data-mode="camera">' + ICON_CAM + '사진 찍기</button>' +
        '<button class="up-btn" data-action="pick-photo" data-mode="album">' + ICON_ALBUM + '앨범에서 선택</button>' +
        '</div>';
    }

    return grab() +
      '<div class="sheet-head"><div>' +
      '<p class="eyebrow">' + esc(hw.class_name) + ' · ' + esc(hw.subject) + '</p>' +
      '<h2 id="sheetTitle">' + esc(hw.title) + '</h2></div>' + closeBtn() + '</div>' +
      '<div class="sheet-body">' +
      '<div class="mini-assign"><p class="mini-range">' + esc(hw.range_text || '') + '</p>' +
      '<p class="mini-due">마감 ' + esc(hw.due_at ? fmtDateTime(hw.due_at) : '없음') + ' · ' + dday(hw.due_at).text + '</p></div>' +
      '<div class="upload-area">' + upload + '</div>' +
      '<label class="field"><span>완료 메모 <em>(선택)</em></span>' +
      '<textarea id="memo" placeholder="어디까지 했는지 간단히 적어 주세요.">' + esc(sheetData.memo || '') + '</textarea></label>' +
      '<p class="hint">사진이나 완료 메모 중 하나는 있어야 제출할 수 있어요.</p>' +
      '</div>' +
      '<div class="sheet-foot"><button class="btn btn-primary btn-block" data-action="do-submit">' +
      (sub ? '다시 제출하기' : '숙제 제출하기') + '</button></div>';
  }

  function checkSheetHTML() {
    var sid = sheetData.sid;
    var name = (findStudent(sid) || {}).name || '';
    var hw = findAssign(S.hw || '');
    var sub = null;
    ((S.data && S.data.submissions) || []).forEach(function (x) {
      if (x.student_id === sid && x.assignment_id === (hw && hw.id)) sub = x;
    });
    if (!sub) {
      return grab() +
        '<div class="sheet-head"><div><p class="eyebrow">' + esc(hw ? hw.short || hw.title : '') + '</p>' +
        '<h2 id="sheetTitle">' + esc(name) + '</h2></div>' + closeBtn() + '</div>' +
        '<div class="sheet-body"><div class="empty" style="background:#F7F8FC;box-shadow:none">' +
        '<div class="empty-ico">📭</div><p>아직 제출하지 않았어요.<br>학생이 사진을 올리면 여기에서 확인하고 검사할 수 있어요.</p></div></div>' +
        '<div class="sheet-foot"><button class="btn btn-ghost btn-block" data-action="close-sheet">닫기</button></div>';
    }

    var stamp = sheetData.stamp;
    var label = sub.check_status === 'checked' ? '검사 완료' : sub.check_status === 'redo' ? '보완 필요' : '검사 대기';

    return grab() +
      '<div class="sheet-head"><div>' +
      '<p class="eyebrow">' + esc(hw ? hw.title : '') + '</p>' +
      '<h2 id="sheetTitle">' + esc(name) + ' <span style="font-size:14px;font-weight:700;color:#8B92A8">' + label + '</span></h2></div>' + closeBtn() + '</div>' +
      '<div class="sheet-body">' +
      '<div class="sub-meta">' + ICON_CLOCK + esc(fmtDateTime(sub.submitted_at)) + ' 제출</div>' +
      (sub.photo_url ? '<img class="photo" src="' + esc(sub.photo_url) + '" alt="' + esc(name) + ' 학생이 제출한 숙제 사진">' : '') +
      (sub.memo ? '<div class="memo-box"><b>학생이 남긴 메모</b><p>' + esc(sub.memo) + '</p></div>' : '<div style="height:8px"></div>') +
      '<p class="stamp-label">검사 도장</p>' +
      '<div class="stamp-row">' +
      '<button class="stamp ok ' + (stamp === 'checked' ? 'is-on' : '') + '" data-action="stamp" data-v="checked">검사 완료</button>' +
      '<button class="stamp warn ' + (stamp === 'redo' ? 'is-on' : '') + '" data-action="stamp" data-v="redo">보완 필요</button>' +
      '</div>' +
      '<label class="field"><span>피드백 <em>(선택)</em></span>' +
      '<textarea id="fb" placeholder="학생·학부모에게 전할 한마디를 적어 주세요.">' + esc(sheetData.feedback || '') + '</textarea></label>' +
      '</div>' +
      '<div class="sheet-foot"><button class="btn btn-primary btn-block" data-action="save-check">검사 결과 저장</button></div>';
  }

  function scoreRowHTML(sc) {
    var p = pctOf(sc);
    var tone = p == null ? '' : p >= 90 ? 'is-high' : p >= 75 ? 'is-mid' : 'is-low';
    return '<div class="score-row">' +
      '<div class="score-top">' +
      '<span class="subj ' + subjClass(sc.subject) + '">' + esc(sc.subject) + '</span>' +
      '<span class="score-name">' + esc(sc.exam_name) + '</span>' +
      '<span class="score-val ' + tone + '">' + (num(sc.score) == null ? '-' : num(sc.score)) +
      '<i>/' + (num(sc.total) == null ? 100 : num(sc.total)) + '</i></span>' +
      '</div>' +
      '<div class="score-bar ' + tone + '"><span style="width:' + (p == null ? 0 : Math.max(2, p)) + '%"></span></div>' +
      '<div class="score-meta"><span>' + esc(fmtDay(sc.exam_date)) + '</span><span>' + (p == null ? '' : p + '점') + '</span>' +
      '<button class="icon-btn2 danger" data-action="del-score" data-id="' + sc.id + '">삭제</button></div>' +
      (sc.comment ? '<p class="score-comment">' + esc(sc.comment) + '</p>' : '') +
      '</div>';
  }

  function scoresSheetHTML() {
    var st = findStudent(sheetData.sid);
    if (!st) return grab() + '<div class="sheet-body">' + emptyBox('❓', '학생을 찾지 못했어요.') + '</div>';
    var list = ((S.data && S.data.scores) || []).filter(function (s) { return s.student_id === st.id; });

    return grab() +
      '<div class="sheet-head"><div><p class="eyebrow">' + esc(st.class_name) + '</p>' +
      '<h2 id="sheetTitle">' + esc(st.name) + ' 점수</h2></div>' + closeBtn() + '</div>' +
      '<div class="sheet-body">' +
      (list.length ? '<div class="card score-list" style="box-shadow:none;background:#F7F8FC">' + list.map(scoreRowHTML).join('') + '</div>'
        : '<p class="hint">아직 기록이 없어요. 아래에서 추가해 주세요.</p>') +
      '<p class="stamp-label">점수 추가</p>' +
      '<div class="form-grid">' +
      '<label class="field"><span>과목</span><select id="scSubject">' +
      SUBJECTS.map(function (s) { return '<option value="' + esc(s) + '">' + esc(s) + '</option>'; }).join('') +
      '</select></label>' +
      '<label class="field"><span>시험명</span><input id="scName" placeholder="예: 2학기 중간고사"></label>' +
      '<label class="field"><span>날짜</span><input id="scDate" type="date" value="' + todayYMD() + '"></label>' +
      '<div class="two"><label class="field"><span>점수</span><input id="scScore" inputmode="numeric" placeholder="92"></label>' +
      '<label class="field"><span>만점</span><input id="scTotal" inputmode="numeric" value="100"></label></div>' +
      '<label class="field"><span>코멘트 <em>(선택)</em></span><input id="scComment" placeholder="한 줄 코멘트"></label>' +
      '</div>' +
      '</div>' +
      '<div class="sheet-foot"><button class="btn btn-primary btn-block" data-action="save-score" data-sid="' + st.id + '">점수 저장</button></div>';
  }

  function assignFormHTML() {
    var classes = unique(((S.data && S.data.students) || []).map(function (s) { return s.class_name; }));
    var tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(22, 0, 0, 0);

    return grab() +
      '<div class="sheet-head"><div><p class="eyebrow">과제·학생 관리</p><h2 id="sheetTitle">새 과제 추가</h2></div>' + closeBtn() + '</div>' +
      '<div class="sheet-body"><div class="form-grid">' +
      '<label class="field"><span>반</span><input id="asClass" list="classList" value="' + esc(S.cls || '') + '" placeholder="예: 국어 A반">' +
      '<datalist id="classList">' + classes.map(function (c) { return '<option value="' + esc(c) + '">'; }).join('') + '</datalist></label>' +
      '<label class="field"><span>학교 <em>(선택)</em></span><input id="asSchool" placeholder="예: 광동고"></label>' +
      '<label class="field"><span>과목</span><input id="asSubject" list="subjList" value="국어">' +
      '<datalist id="subjList">' + SUBJECTS.map(function (s) { return '<option value="' + esc(s) + '">'; }).join('') + '</datalist></label>' +
      '<label class="field"><span>제목</span><input id="asTitle" placeholder="예: 현대시 3편 감상문 쓰기"></label>' +
      '<label class="field"><span>범위 <em>(선택)</em></span><input id="asRange" placeholder="예: 교재 p.42~57"></label>' +
      '<label class="field"><span>안내 메모 <em>(선택)</em></span><textarea id="asMemo" placeholder="학생에게 전할 안내"></textarea></label>' +
      '<label class="field"><span>마감</span><input id="asDue" type="datetime-local" value="' + localDT(tomorrow) + '"></label>' +
      '</div></div>' +
      '<div class="sheet-foot"><button class="btn btn-primary btn-block" data-action="save-assign">과제 추가</button></div>';
  }

  function studentFormHTML() {
    var classes = unique(((S.data && S.data.students) || []).map(function (s) { return s.class_name; }));
    return grab() +
      '<div class="sheet-head"><div><p class="eyebrow">과제·학생 관리</p><h2 id="sheetTitle">학생 추가</h2></div>' + closeBtn() + '</div>' +
      '<div class="sheet-body"><div class="form-grid">' +
      '<label class="field"><span>이름</span><input id="stName" placeholder="예: 김하늘"></label>' +
      '<label class="field"><span>반</span><input id="stClass" list="classList2" value="' + esc(S.cls || '') + '" placeholder="예: 국어 A반">' +
      '<datalist id="classList2">' + classes.map(function (c) { return '<option value="' + esc(c) + '">'; }).join('') + '</datalist></label>' +
      '<label class="field"><span>학교 <em>(선택)</em></span><input id="stSchool" placeholder="예: 광동고"></label>' +
      '</div><p class="hint">저장하면 학부모 열람 코드가 자동으로 만들어집니다.</p></div>' +
      '<div class="sheet-foot"><button class="btn btn-primary btn-block" data-action="save-student">학생 추가</button></div>';
  }

  function classFormHTML() {
    return grab() +
      '<div class="sheet-head"><div><p class="eyebrow">과제·학생 관리</p><h2 id="sheetTitle">새 반 만들기</h2></div>' + closeBtn() + '</div>' +
      '<div class="sheet-body"><div class="form-grid">' +
      '<label class="field"><span>반 이름</span><input id="clName" placeholder="예: 광동고 1학년"></label>' +
      '<label class="field"><span>학교 <em>(선택)</em></span><input id="clSchool" placeholder="예: 광동고"></label>' +
      '</div><p class="hint">반을 만들면 그 반만 보는 공지 피드와 과제·점수판이 생깁니다.</p></div>' +
      '<div class="sheet-foot"><button class="btn btn-primary btn-block" data-action="save-class">반 만들기</button></div>';
  }

  function noticeFormHTML() {
    var cls = sheetData.cls || S.cls || '';
    var upload;
    if (sheetData.photo) {
      upload = '<div class="shot"><img src="' + esc(sheetData.photo) + '" alt="공지에 올릴 사진">' +
        '<button class="shot-x" data-action="clear-photo" aria-label="사진 삭제">' +
        '<svg width="12" height="12" viewBox="0 0 24 24" fill="none"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></button></div>';
    } else {
      upload = '<div class="up-grid">' +
        '<button class="up-btn" data-action="pick-photo" data-mode="camera">' + ICON_CAM + '사진 찍기</button>' +
        '<button class="up-btn" data-action="pick-photo" data-mode="album">' + ICON_ALBUM + '앨범에서 선택</button>' +
        '</div>';
    }

    return grab() +
      '<div class="sheet-head"><div><p class="eyebrow">' + esc(cls) + '</p><h2 id="sheetTitle">공지 · 공통 숙제</h2></div>' + closeBtn() + '</div>' +
      '<div class="sheet-body">' +
      '<div class="upload-area">' + upload + '</div>' +
      '<label class="field"><span>내용</span>' +
      '<textarea id="memo" placeholder="예: 내일 수업은 3교시 시작입니다. 문법 30제 꼭 풀어 오세요.">' + esc(sheetData.memo || '') + '</textarea></label>' +
      '<p class="hint">올리면 ' + esc(cls) + ' 학생 전원과 이 반 학부모 화면에 바로 보입니다.</p>' +
      '</div>' +
      '<div class="sheet-foot"><button class="btn btn-primary btn-block" data-action="save-notice" data-cls="' + esc(cls) + '">공지 올리기</button></div>';
  }

  function inviteSheetHTML() {
    var code = S.tCode || '';
    var link = studentLinkFor(code);
    return grab() +
      '<div class="sheet-head"><div><p class="eyebrow">' + esc(teacherLabel()) + '</p>' +
      '<h2 id="sheetTitle">내 코드 · 초대 링크</h2></div>' + closeBtn() + '</div>' +
      '<div class="sheet-body">' +
      '<div class="codebox"><span class="cb-label">선생님 코드</span><code class="code big">' + esc(code) + '</code></div>' +
      '<p class="stamp-label">학생 초대 링크</p>' +
      '<div class="linkrow"><span class="linkrow-name mono-url">' + esc(link) + '</span>' +
      '<button class="icon-btn2" data-action="copy-student-link">복사</button></div>' +
      '<p class="hint">학생은 이 링크를 열면 선생님 코드가 자동으로 기억되고, 이 반의 숙제만 보입니다.</p>' +
      '<p class="stamp-label">학부모 열람 링크</p>' +
      '<p class="hint" style="margin-top:0">과제·학생 관리 탭에서 학생별 <b>링크 복사</b>를 누르면 됩니다. 학부모님은 선생님 코드를 몰라도 그 링크만으로 자녀 기록을 볼 수 있습니다.</p>' +
      '</div>' +
      '<div class="sheet-foot"><button class="btn btn-ghost btn-block" data-action="close-sheet">닫기</button></div>';
  }

  function pinSheetHTML() {
    return grab() +
      '<div class="sheet-head"><div><h2 id="sheetTitle">선생님 PIN 변경</h2></div>' + closeBtn() + '</div>' +
      '<div class="sheet-body"><div class="form-grid">' +
      '<label class="field"><span>새 PIN <em>(4자 이상)</em></span><input id="newPin" type="password" inputmode="numeric" autocomplete="new-password" placeholder="새 PIN"></label>' +
      '</div></div>' +
      '<div class="sheet-foot"><button class="btn btn-primary btn-block" data-action="save-pin">PIN 변경</button></div>';
  }

  /* ---------------------------------------------------------------- 동작 */

  function setRole(role) {
    S.role = role;
    S.data = null; S.error = null;
    if (role === 'teacher' && !(S.pin && S.tCode)) S.screen = 'login';
    savePrefs();
    render();
    if (role === 'teacher' && S.pin && S.tCode) refresh();
    if (role === 'teacher' && !S.pin) startRealtime();
    if (role === 'student') {
      if (!S.stCode) { render(); return; }
      if (!S.roster) loadRoster();
      else render();
      if (S.me) { startRealtime(); refresh(); }
    }
    if (role === 'parent') {
      if (S.parentCode) { startRealtime(); refresh(); }
    }
  }

  function savePrefs() {
    try {
      localStorage.setItem(LS, JSON.stringify({ cls: S.cls, tab: S.tab }));
      sessionStorage.setItem(SS_ROLE, S.role || '');
      sessionStorage.setItem(SS_ME, S.me || '');
      sessionStorage.setItem(SS_TCODE, S.tCode || '');
    } catch (e) { /* 저장 못 해도 동작 */ }
  }

  function rememberTeacher(code) {
    try { localStorage.setItem(LS_TCODE, code); } catch (e) {}
  }

  function enterTeacher(code, pin) {
    var c = normCode(code);
    if (!c) { toast('선생님 코드를 입력해 주세요.'); return; }
    if (!String(pin || '').trim()) { toast('PIN 을 입력해 주세요.'); return; }
    rpc('teacher_login', { p_code: c, p_pin: String(pin).trim() }).then(function (d) {
      if (!d || d.ok !== true) { toast('선생님 코드나 PIN 이 맞지 않아요.'); return; }
      S.tCode = d.teacher.teacher_code;
      S.tInfo = d.teacher;
      S.pin = String(pin).trim();
      S.role = 'teacher';
      S.screen = 'login';
      S.newTeacher = null;
      S.data = null;
      try { sessionStorage.setItem(SS_PIN, S.pin); } catch (e) {}
      rememberTeacher(S.tCode);
      savePrefs();
      startRealtime();
      return refresh();
    }).catch(function () { toast('연결에 실패했어요. 잠시 후 다시 시도해 주세요.'); });
  }

  function doSignup() {
    var nameEl = document.getElementById('suName');
    var subjEl = document.getElementById('suSubject');
    var pinEl = document.getElementById('suPin');
    var name = nameEl ? nameEl.value.trim() : '';
    var subject = subjEl ? subjEl.value.trim() : '';
    var pin = pinEl ? pinEl.value.trim() : '';

    if (!name) { toast('선생님 이름을 적어 주세요.'); return; }
    if (pin.length < 4) { toast('PIN 은 4자 이상으로 정해 주세요.'); return; }

    var btn = document.querySelector('[data-form="signup"] button[type="submit"]');
    if (btn) { btn.disabled = true; btn.textContent = '코드 만드는 중…'; }

    rpc('teacher_signup', { p_name: name, p_subject: subject || '기타', p_pin: pin }).then(function (d) {
      if (!d || d.ok !== true) throw new Error((d && d.error) || 'fail');
      S.tCode = d.teacher_code;
      S.tInfo = d;
      S.pin = pin;
      S.role = 'teacher';
      S.screen = 'login';
      S.newTeacher = { teacher_code: d.teacher_code };
      S.data = null;
      S.tab = 'manage';
      S.cls = null;
      try { sessionStorage.setItem(SS_PIN, pin); } catch (e) {}
      rememberTeacher(d.teacher_code);
      savePrefs();
      startRealtime();
      return refresh();
    }).then(function () {
      toast('선생님 코드 ' + S.tCode + ' 가 만들어졌어요.');
    }).catch(function (e) {
      if (btn) { btn.disabled = false; btn.textContent = '무료 코드 발급'; }
      toast('코드 발급 실패: ' + (e.message || '다시 시도해 주세요.'));
    });
  }

  function enterStudentCode(code) {
    var c = normCode(code);
    if (!c) { toast('선생님 코드를 입력해 주세요.'); return; }
    S.stCode = c;
    S.roster = null;
    S.me = null;
    S.data = null;
    S.cls = null;
    S.role = 'student';
    try { localStorage.setItem(LS_SCODE, c); sessionStorage.removeItem(SS_ME); } catch (e) {}
    savePrefs();
    loadRoster();
    render();
  }

  function enterParent(code) {
    var c = String(code || '').trim().toUpperCase();
    if (!c) { toast('코드를 입력해 주세요.'); return; }
    S.parentCode = c;
    S.data = null;
    rpc('parent_view', { p_code: c }).then(function (d) {
      S.data = d;
      if (d && d.ok === true) { startRealtime(); }
      render();
    }).catch(function () { toast('연결에 실패했어요.'); });
  }

  function toast(msg) {
    els.toast.textContent = msg;
    els.toast.hidden = false;
    requestAnimationFrame(function () { els.toast.classList.add('show'); });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      els.toast.classList.remove('show');
      setTimeout(function () { els.toast.hidden = true; }, 220);
    }, 2800);
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { toast('복사했어요.'); })
        .catch(function () { fallbackCopy(text); });
    }
    fallbackCopy(text);
  }
  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); toast('복사했어요.'); } catch (e) { toast('복사에 실패했어요. 길게 눌러 복사해 주세요.'); }
    document.body.removeChild(ta);
  }

  function doSubmit() {
    var memoEl = document.getElementById('memo');
    var memo = memoEl ? memoEl.value.trim() : '';
    if (!sheetData) return;
    var hwId = sheetData.hwId;
    var blob = sheetData.blob || null;

    if (!blob && !memo) { toast('숙제 사진이나 완료 메모 중 하나는 필요해요.'); return; }
    if (!S.me) { toast('학생을 먼저 선택해 주세요.'); return; }

    var btn = document.querySelector('[data-action="do-submit"]');
    if (btn) { btn.disabled = true; btn.textContent = '올리는 중…'; }

    var p = blob ? uploadPhoto(blob, S.me, hwId) : Promise.resolve('');
    p.then(function (url) {
      return rpc('student_submit', { p_student: S.me, p_assignment: hwId, p_memo: memo, p_photo: url });
    }).then(function (d) {
      if (!d || d.ok !== true) throw new Error((d && d.error) || 'fail');
      closeSheet();
      return refresh();
    }).then(function () {
      toast('숙제를 제출했어요. 선생님이 확인하면 여기에 표시됩니다.');
    }).catch(function (e) {
      if (btn) { btn.disabled = false; btn.textContent = '숙제 제출하기'; }
      toast('제출에 실패했어요: ' + (e.message || '다시 시도해 주세요.'));
    });
  }

  function saveCheck() {
    if (!sheetData) return;
    if (!sheetData.stamp) { toast('검사 완료 또는 보완 필요 중 하나를 선택해 주세요.'); return; }
    var fbEl = document.getElementById('fb');
    var feedback = fbEl ? fbEl.value.trim() : '';
    var sid = sheetData.sid;
    var hw = findAssign(S.hw || '');
    var sub = null;
    ((S.data && S.data.submissions) || []).forEach(function (x) {
      if (x.student_id === sid && x.assignment_id === (hw && hw.id)) sub = x;
    });
    if (!sub) { toast('제출물을 찾지 못했어요.'); return; }

    var stamp = sheetData.stamp;
    rpc('teacher_check', {
      p_code: S.tCode, p_pin: S.pin, p_submission: sub.id, p_check_status: stamp, p_feedback: feedback
    }).then(function (d) {
      if (!d || d.ok !== true) throw new Error((d && d.error) || 'fail');
      closeSheet();
      return refresh();
    }).then(function () {
      toast(stamp === 'redo' ? '보완이 필요한 부분을 남겼어요.' : '검사 완료로 저장했어요.');
    }).catch(function (e) { toast('저장 실패: ' + (e.message || '다시 시도해 주세요.')); });
  }

  function saveScore(sid) {
    var subject = (document.getElementById('scSubject') || {}).value || '';
    var name = (document.getElementById('scName') || {}).value || '';
    var date = (document.getElementById('scDate') || {}).value || todayYMD();
    var score = (document.getElementById('scScore') || {}).value || '';
    var total = (document.getElementById('scTotal') || {}).value || '100';
    var comment = (document.getElementById('scComment') || {}).value || '';

    if (!name.trim()) { toast('시험명을 적어 주세요.'); return; }

    rpc('teacher_add_score', {
      p_code: S.tCode, p_pin: S.pin, p_student: sid, p_subject: subject, p_exam_name: name.trim(),
      p_exam_date: date, p_score: score === '' ? null : Number(score),
      p_total: total === '' ? 100 : Number(total), p_comment: comment.trim()
    }).then(function (d) {
      if (!d || d.ok !== true) throw new Error((d && d.error) || 'fail');
      return refresh();
    }).then(function () {
      drawSheet();
      toast('점수를 저장했어요.');
    }).catch(function (e) { toast('저장 실패: ' + (e.message || '')); });
  }

  function saveAssign() {
    var cls = (document.getElementById('asClass') || {}).value || '';
    var school = (document.getElementById('asSchool') || {}).value || '';
    var subject = (document.getElementById('asSubject') || {}).value || '국어';
    var title = (document.getElementById('asTitle') || {}).value || '';
    var range = (document.getElementById('asRange') || {}).value || '';
    var memo = (document.getElementById('asMemo') || {}).value || '';
    var due = (document.getElementById('asDue') || {}).value || '';

    if (!title.trim() || !cls.trim()) { toast('반과 제목은 꼭 필요해요.'); return; }

    rpc('teacher_add_assignment', {
      p_code: S.tCode, p_pin: S.pin, p_class: cls.trim(), p_school: school.trim(), p_subject: subject.trim(),
      p_title: title.trim(), p_short: '', p_range: range.trim(), p_memo: memo.trim(),
      p_due: due ? new Date(due).toISOString() : null
    }).then(function (d) {
      if (!d || d.ok !== true) throw new Error((d && d.error) || 'fail');
      S.cls = cls.trim();
      S.hw = d.id;
      closeSheet();
      return refresh();
    }).then(function () { toast('과제를 추가했어요.'); })
      .catch(function (e) { toast('추가 실패: ' + (e.message || '')); });
  }

  function saveStudent() {
    var name = (document.getElementById('stName') || {}).value || '';
    var cls = (document.getElementById('stClass') || {}).value || '';
    var school = (document.getElementById('stSchool') || {}).value || '';
    if (!name.trim() || !cls.trim()) { toast('이름과 반은 꼭 필요해요.'); return; }

    rpc('teacher_add_student', { p_code: S.tCode, p_pin: S.pin, p_name: name.trim(), p_class: cls.trim(), p_school: school.trim() })
      .then(function (d) {
        if (!d || d.ok !== true) throw new Error((d && d.error) || 'fail');
        closeSheet();
        return refresh().then(function () {
          toast(name.trim() + ' 학생 추가 · 코드 ' + d.parent_code);
          if (navigator.clipboard) navigator.clipboard.writeText(CFG.site + '?parent=' + d.parent_code).catch(function () {});
        });
      }).catch(function (e) { toast('추가 실패: ' + (e.message || '')); });
  }

  function savePin() {
    var np = (document.getElementById('newPin') || {}).value || '';
    if (np.trim().length < 4) { toast('PIN 은 4자 이상으로 정해 주세요.'); return; }
    rpc('teacher_set_pin', { p_code: S.tCode, p_pin: S.pin, p_new_pin: np.trim() }).then(function (d) {
      if (!d || d.ok !== true) throw new Error((d && d.error) || 'fail');
      S.pin = np.trim();
      try { sessionStorage.setItem(SS_PIN, S.pin); } catch (e) {}
      closeSheet();
      toast('PIN 을 바꿨어요.');
    }).catch(function (e) { toast('변경 실패: ' + (e.message || '')); });
  }

  function saveClass() {
    var name = (document.getElementById('clName') || {}).value || '';
    var school = (document.getElementById('clSchool') || {}).value || '';
    if (!name.trim()) { toast('반 이름을 적어 주세요.'); return; }

    rpc('teacher_add_class', { p_code: S.tCode, p_pin: S.pin, p_name: name.trim(), p_school: school.trim() })
      .then(function (d) {
        if (!d || d.ok !== true) throw new Error((d && d.error) || 'fail');
        closeSheet();
        S.cls = d.name || name.trim();
        return refresh();
      }).then(function () { toast('반을 만들었어요.'); })
      .catch(function (e) {
        toast(e.message === 'dup' ? '같은 이름의 반이 이미 있어요.' : ('반 만들기 실패: ' + (e.message || '')));
      });
  }

  function delClass(cls) {
    if (!window.confirm('"' + cls + '" 반을 지울까요?\n학생·과제·공지가 남아 있으면 지울 수 없어요.')) return;
    rpc('teacher_delete_class', { p_code: S.tCode, p_pin: S.pin, p_name: cls })
      .then(function (d) {
        if (!d || d.ok !== true) throw new Error((d && d.error) || 'fail');
        if (S.cls === cls) S.cls = null;
        return refresh();
      }).then(function () { toast('반을 지웠어요.'); })
      .catch(function (e) {
        toast(e.message === 'in_use' ? '학생·과제·공지가 남아 있어 지울 수 없어요.' : '반을 지우지 못했어요.');
      });
  }

  function saveNotice(cls) {
    if (!sheetData) return;
    var memoEl = document.getElementById('memo');
    var body = memoEl ? memoEl.value.trim() : (sheetData.memo || '');
    var blob = sheetData.blob || null;
    if (!body && !blob) { toast('공지 내용이나 사진 중 하나는 필요해요.'); return; }

    var btn = document.querySelector('[data-action="save-notice"]');
    if (btn) { btn.disabled = true; btn.textContent = '올리는 중…'; }

    var p = blob ? uploadBlob(blob, 'notice/' + S.tCode + '/' + Date.now() + '.jpg') : Promise.resolve('');
    p.then(function (url) {
      return rpc('teacher_add_notice', {
        p_code: S.tCode, p_pin: S.pin, p_class: cls, p_body: body, p_image: url
      });
    }).then(function (d) {
      if (!d || d.ok !== true) throw new Error((d && d.error) || 'fail');
      closeSheet();
      S.cls = cls;
      S.tab = 'notices';
      return refresh();
    }).then(function () { toast('공지를 올렸어요.'); })
      .catch(function (e) {
        if (btn) { btn.disabled = false; btn.textContent = '공지 올리기'; }
        toast('공지 올리기 실패: ' + (e.message || '다시 시도해 주세요.'));
      });
  }

  function delNotice(id) {
    if (!window.confirm('이 공지를 지울까요? 학생·학부모 화면에서도 사라집니다.')) return;
    rpc('teacher_delete_notice', { p_code: S.tCode, p_pin: S.pin, p_id: id })
      .then(function (d) {
        if (!d || d.ok !== true) throw new Error((d && d.error) || 'fail');
        return refresh();
      }).then(function () { toast('공지를 지웠어요.'); })
      .catch(function () { toast('삭제에 실패했어요.'); });
  }

  function delScore(id) {
    if (!window.confirm('이 점수 기록을 지울까요?')) return;
    rpc('teacher_delete_score', { p_code: S.tCode, p_pin: S.pin, p_id: id }).then(function () {
      return refresh();
    }).then(function () { if (sheetData) drawSheet(); toast('지웠어요.'); })
      .catch(function () { toast('삭제에 실패했어요.'); });
  }

  function delAssign(id) {
    if (!window.confirm('과제를 지울까요? 이 과제의 제출물도 함께 지워집니다.')) return;
    rpc('teacher_delete_assignment', { p_code: S.tCode, p_pin: S.pin, p_id: id }).then(function () { return refresh(); })
      .then(function () { toast('과제를 지웠어요.'); })
      .catch(function () { toast('삭제에 실패했어요.'); });
  }

  /* ---------------------------------------------------------------- 이벤트 */

  els.roleBtn.addEventListener('click', function () {
    if (S.role === 'teacher') {
      var lastCode = S.tCode;
      S.role = null; S.data = null; S.pin = null; S.tCode = null; S.tInfo = null;
      S.screen = 'login'; S.newTeacher = null;
      try { sessionStorage.removeItem(SS_PIN); sessionStorage.removeItem(SS_TCODE); } catch (e) {}
      if (lastCode) rememberTeacher(lastCode);
      savePrefs(); render();
    } else if (S.role === 'parent') {
      S.role = null; S.data = null;
      savePrefs(); render();
    } else if (S.role === 'student') {
      S.role = null; S.me = null; S.data = null;
      savePrefs(); render();
    }
  });

  els.backdrop.addEventListener('click', closeSheet);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && sheetData) closeSheet();
  });

  els.fileCamera.addEventListener('change', onFile);
  els.fileAlbum.addEventListener('change', onFile);

  function onFile(e) {
    var input = e.target;
    var file = input.files && input.files[0];
    input.value = '';
    if (!file || !sheetData) return;
    shrink(file).then(function (blob) {
      if (!sheetData) return;
      sheetData.blob = blob;
      var memoEl = document.getElementById('memo');
      if (memoEl) sheetData.memo = memoEl.value;
      sheetData.photo = URL.createObjectURL(blob);
      drawSheet();
    }).catch(function () {
      toast('사진을 불러오지 못했어요. 다른 사진으로 시도해 주세요.');
    });
  }

  document.addEventListener('submit', function (e) {
    var f = e.target;
    if (!f || !f.getAttribute) return;
    var kind = f.getAttribute('data-form');
    if (!kind) return;
    e.preventDefault();
    if (kind === 'teacher') {
      var tcode = (document.getElementById('tCodeInput') || {}).value || '';
      var pin = (document.getElementById('pinInput') || {}).value || '';
      enterTeacher(tcode, pin);
    } else if (kind === 'signup') {
      doSignup();
    } else if (kind === 'stcode') {
      enterStudentCode((document.getElementById('stCodeInput') || {}).value);
    } else if (kind === 'parent') {
      enterParent((document.getElementById('parentInput') || {}).value);
    }
  });

  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-action]');
    if (!el) return;
    var a = el.getAttribute('data-action');

    switch (a) {
      case 'role':
        if (el.getAttribute('data-role') === 'parent') {
          S.role = 'parent';
          S.data = S.parentCode ? S.data : null;
          savePrefs();
          render();
          if (S.parentCode) { startRealtime(); refresh(); }
        } else {
          setRole(el.getAttribute('data-role'));
        }
        break;

      case 'set-tab':
        S.tab = el.getAttribute('data-id');
        S.filter = 'all';
        savePrefs();
        render();
        break;

      case 'set-class':
        S.cls = el.getAttribute('data-id');
        S.hw = null;
        S.filter = 'all';
        savePrefs();
        render();
        break;

      case 'set-hw':
        S.hw = el.getAttribute('data-id');
        S.filter = 'all';
        render();
        break;

      case 'filter':
        S.filter = el.getAttribute('data-f');
        render();
        break;

      case 'open-check':
        openSheet({ kind: 'check', sid: el.getAttribute('data-sid'), stamp: '' });
        break;

      case 'stamp':
        if (!sheetData) break;
        sheetData.stamp = el.getAttribute('data-v');
        Array.prototype.forEach.call(els.sheet.querySelectorAll('.stamp'), function (b) {
          b.classList.toggle('is-on', b.getAttribute('data-v') === sheetData.stamp);
        });
        break;

      case 'save-check':
        saveCheck();
        break;

      case 'open-scores':
        openSheet({ kind: 'scores', sid: el.getAttribute('data-sid') });
        break;

      case 'save-score':
        saveScore(el.getAttribute('data-sid'));
        break;

      case 'del-score':
        delScore(el.getAttribute('data-id'));
        break;

      case 'del-assign':
        delAssign(el.getAttribute('data-id'));
        break;

      case 'open-assign-form':
        openSheet({ kind: 'assign-form' });
        break;

      case 'open-student-form':
        openSheet({ kind: 'student-form' });
        break;

      case 'save-assign':
        saveAssign();
        break;

      case 'save-student':
        saveStudent();
        break;

      case 'change-pin':
        openSheet({ kind: 'pin' });
        break;

      case 'save-pin':
        savePin();
        break;

      case 'open-invite':
        openSheet({ kind: 'invite' });
        break;

      case 'open-class-form':
        openSheet({ kind: 'class-form' });
        break;

      case 'save-class':
        saveClass();
        break;

      case 'del-class':
        delClass(el.getAttribute('data-cls'));
        break;

      case 'open-notice':
        openSheet({ kind: 'notice-form', cls: el.getAttribute('data-cls') || S.cls, memo: '', photo: '' });
        break;

      case 'save-notice':
        saveNotice(el.getAttribute('data-cls') || S.cls);
        break;

      case 'del-notice':
        delNotice(el.getAttribute('data-id'));
        break;

      case 'copy-parent':
        copyText(CFG.site + '?parent=' + el.getAttribute('data-code'));
        break;

      case 'copy-teacher-code':
        copyText((S.tCode || (S.newTeacher && S.newTeacher.teacher_code) || ''));
        break;

      case 'copy-student-link':
        copyText(studentLinkFor(S.tCode || (S.newTeacher && S.newTeacher.teacher_code) || ''));
        break;

      case 'dismiss-welcome':
        S.newTeacher = null;
        render();
        break;

      case 'go-signup':
        S.role = 'teacher';
        S.screen = 'signup';
        savePrefs();
        render();
        break;

      case 'go-login':
        S.screen = 'login';
        render();
        break;

      case 'change-stcode':
        S.stCode = null;
        S.roster = null;
        S.me = null;
        S.data = null;
        S.cls = null;
        try { localStorage.removeItem(LS_SCODE); sessionStorage.removeItem(SS_ME); } catch (e) {}
        savePrefs();
        render();
        break;

      case 'open-submit': {
        var id = el.getAttribute('data-id');
        var prev = null;
        ((S.data && S.data.submissions) || []).forEach(function (x) { if (x.assignment_id === id) prev = x; });
        openSheet({
          kind: 'submit', hwId: id, memo: '', photo: '',
          existingPhoto: prev && prev.photo_url ? prev.photo_url : ''
        });
        break;
      }

      case 'pick-photo':
        if (el.getAttribute('data-mode') === 'camera') els.fileCamera.click();
        else els.fileAlbum.click();
        break;

      case 'clear-photo':
        if (sheetData) { sheetData.photo = ''; sheetData.blob = null; drawSheet(); }
        break;

      case 'do-submit':
        doSubmit();
        break;

      case 'close-sheet':
        closeSheet();
        break;

      case 'set-pick-class':
        S.cls = el.getAttribute('data-id');
        render();
        break;

      case 'pick-me':
        S.me = el.getAttribute('data-id');
        S.role = 'student';
        savePrefs();
        startRealtime();
        refresh();
        break;

      case 'change-me':
        S.me = null;
        S.data = null;
        savePrefs();
        render();
        break;

      case 'reset-parent':
        S.parentCode = null;
        S.data = null;
        render();
        break;
    }
  });

  /* ---------------------------------------------------------------- 시작 */

  (function boot() {
    var qs = new URLSearchParams(location.search);
    var pcode = qs.get('parent');
    var tcode = qs.get('t') || qs.get('teacher');
    var prefs = {};
    try { prefs = JSON.parse(localStorage.getItem(LS) || '{}') || {}; } catch (e) {}
    try {
      S.pin = sessionStorage.getItem(SS_PIN) || null;
      S.tCode = sessionStorage.getItem(SS_TCODE) || null;
      S.stCode = localStorage.getItem(LS_SCODE) || null;
      S.cls = prefs.cls || null;
      S.tab = prefs.tab || 'homework';
      var savedRole = sessionStorage.getItem(SS_ROLE) || '';
      var savedMe = sessionStorage.getItem(SS_ME) || null;
      if (savedRole && ['teacher', 'student', 'parent'].indexOf(savedRole) >= 0) {
        S.role = savedRole;
        S.me = savedRole === 'student' ? savedMe : null;
      }
    } catch (e) {}

    if (pcode) {
      S.role = 'parent';
      S.parentCode = String(pcode).trim().toUpperCase();
      render();
      enterParent(S.parentCode);
      return;
    }

    // 선생님이 보낸 학생 초대 링크 (?t=코드)
    if (tcode) {
      var c = normCode(tcode);
      var isTeacherTab = S.role === 'teacher' && S.pin;
      if (isTeacherTab) {
        // 같은 탭이 이미 선생님 화면이면 화면을 바꾸지 않고 코드만 기억
        try { localStorage.setItem(LS_SCODE, c); } catch (e) {}
        render();
        startRealtime();
        refresh();
        return;
      }
      S.role = 'student';
      S.stCode = c;
      S.me = null;
      S.roster = null;
      S.data = null;
      S.cls = null;
      try { localStorage.setItem(LS_SCODE, c); sessionStorage.removeItem(SS_ME); } catch (e) {}
      savePrefs();
      render();
      loadRoster();
      return;
    }

    // 저장된 선생님 코드만 있고 PIN 은 없는 탭
    if (S.role === 'teacher' && !S.pin && !S.tCode) S.tCode = lastTeacherCode() || null;

    render();

    if (S.role === 'teacher' && S.pin && S.tCode) { startRealtime(); refresh(); }
    else if (S.role === 'student') { loadRoster(); if (S.me) { startRealtime(); refresh(); } }
    else if (S.role === 'parent') { render(); }

    // 실시간이 막힌 환경(프록시 등)을 위한 안전망: 20초마다 한 번만 다시 읽기
    setInterval(function () {
      if (!S.connected) refresh();
    }, 20000);
  })();
})();
