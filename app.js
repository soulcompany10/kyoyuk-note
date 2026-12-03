/* ==========================================================================
   교육노트 — 숙제 제출·검사 (프로토타입)
   상태는 localStorage 에만 저장됩니다. (서버 없음)
   ========================================================================== */
(function () {
  'use strict';

  /* ---------------------------------------------------------------- 데이터 */

  var STORE_KEY = 'kyoyuk-note:v1';
  var WEEK = ['일', '월', '화', '수', '목', '금', '토'];

  var STUDENTS = {
    s1: '김하늘', s2: '박서준', s3: '이지민', s4: '최유진', s5: '정민준',
    s6: '한예은', s7: '오준서', s8: '서연우',
    s9: '김도윤', s10: '이서윤', s11: '박하준', s12: '최지우', s13: '정예린', s14: '강시우',
    s15: '윤지호', s16: '임채원', s17: '백승민', s18: '신아영', s19: '문태윤', s20: '장하은', s21: '조은찬'
  };

  var CLASSES = [
    {
      id: 'c1', name: '국어 A반', subject: '국어', level: '고2',
      students: ['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8']
    },
    {
      id: 'c2', name: '영어 B반', subject: '영어', level: '중3',
      students: ['s1', 's9', 's10', 's11', 's12', 's13', 's14']
    },
    {
      id: 'c3', name: '수학 C반', subject: '수학', level: '고1',
      students: ['s15', 's16', 's17', 's18', 's19', 's20', 's21']
    }
  ];

  function atDay(offset, h, m) {
    var d = new Date();
    d.setHours(h, m, 0, 0);
    d.setDate(d.getDate() + offset);
    return d.toISOString();
  }

  var HOMEWORKS = [
    {
      id: 'h1', classId: 'c1', short: '현대시 감상문',
      title: '현대시 3편 감상문 쓰기',
      range: '교재 p.42~57 · 진달래꽃 / 서시 / 자화상',
      note: '시마다 인상 깊은 구절을 하나씩 인용하고, 왜 인상적이었는지 세 줄 이상 써 오세요.',
      due: atDay(1, 22, 0)
    },
    {
      id: 'h2', classId: 'c1', short: '문법 문제 30제',
      title: '문법 단원 문제 30제 풀기',
      range: '교재 p.58~71 (1~30번)',
      note: '틀린 문제는 표시해 두고 다음 수업에서 함께 봅니다.',
      due: atDay(4, 22, 0)
    },
    {
      id: 'h3', classId: 'c2', short: 'Unit 7 워크북',
      title: 'Unit 7 워크북 + 단어 40개',
      range: 'Workbook p.36~41 · 단어 40개',
      note: '단어 40개는 다음 수업 첫 시간에 테스트합니다.',
      due: atDay(1, 21, 0)
    },
    {
      id: 'h4', classId: 'c3', short: '이차방정식 20제',
      title: '이차방정식 유형별 20제',
      range: '프린트 3-2 (1~20번)',
      note: '풀이 과정을 반드시 함께 적어 주세요.',
      due: atDay(2, 22, 0)
    }
  ];

  function mins(n) { return new Date(Date.now() - n * 60000).toISOString(); }

  function seedSubs() {
    return {
      'h1::s1': {
        status: 'done', at: mins(95),
        memo: '진달래꽃, 서시, 자화상 세 편 모두 썼고 인용한 구절에 밑줄도 그었습니다.',
        photo: 'assets/demo-note-1.svg',
        feedback: '인용한 구절과 감상을 잘 연결했어요. 문장도 깔끔합니다!',
        checkedAt: mins(30)
      },
      'h1::s2': {
        status: 'submitted', at: mins(42),
        memo: '자화상은 조금 짧게 썼어요.',
        photo: 'assets/demo-note-2.svg', feedback: '', checkedAt: null
      },
      'h1::s3': {
        status: 'redo', at: mins(185),
        memo: '시 두 편까지 썼습니다.',
        photo: 'assets/demo-note-3.svg',
        feedback: '세 편 중 「자화상」 감상이 빠졌어요. 그 부분만 보완해서 다시 올려 주세요.',
        checkedAt: mins(120)
      },
      'h1::s4': {
        status: 'done', at: mins(230),
        memo: '세 편 다 썼고 마지막에 느낀 점도 정리했어요.',
        photo: 'assets/demo-note-1.svg',
        feedback: '표현이 좋아요. 다음에는 인용 출처(연도)도 함께 적어 봐요.',
        checkedAt: mins(150)
      },
      'h1::s5': {
        status: 'submitted', at: mins(66),
        memo: '늦게 올려서 죄송합니다.',
        photo: 'assets/demo-note-2.svg', feedback: '', checkedAt: null
      },
      'h3::s1': {
        status: 'submitted', at: mins(28),
        memo: '워크북 p.36~41 다 풀었고 단어 40개도 외웠습니다.',
        photo: 'assets/demo-note-3.svg', feedback: '', checkedAt: null
      },
      'h3::s9': {
        status: 'done', at: mins(300),
        memo: '워크북 완료, 단어 테스트 준비했습니다.',
        photo: 'assets/demo-note-1.svg',
        feedback: '깔끔하게 잘 했어요!', checkedAt: mins(200)
      },
      'h3::s10': {
        status: 'submitted', at: mins(75),
        memo: 'p.40~41은 조금 헷갈려서 표시해 뒀어요.',
        photo: 'assets/demo-note-2.svg', feedback: '', checkedAt: null
      },
      'h3::s13': {
        status: 'done', at: mins(260),
        memo: '다 했습니다.',
        photo: 'assets/demo-note-3.svg',
        feedback: '완벽해요 👍 다음에도 이렇게!', checkedAt: mins(180)
      },
      'h4::s15': {
        status: 'done', at: mins(340),
        memo: '1~20번 풀이 과정까지 다 적었습니다.',
        photo: 'assets/demo-note-2.svg',
        feedback: '풀이 과정이 꼼꼼해요.', checkedAt: mins(210)
      },
      'h4::s16': {
        status: 'submitted', at: mins(52),
        memo: '18번은 모르겠어서 비워 뒀어요.',
        photo: 'assets/demo-note-3.svg', feedback: '', checkedAt: null
      },
      'h4::s17': {
        status: 'submitted', at: mins(88),
        memo: '다 풀었습니다.',
        photo: 'assets/demo-note-1.svg', feedback: '', checkedAt: null
      },
      'h4::s20': {
        status: 'done', at: mins(410),
        memo: '틀린 문제는 다시 풀어서 옆에 적었어요.',
        photo: 'assets/demo-note-2.svg',
        feedback: '틀린 문제 정리까지 최고예요 👍', checkedAt: mins(260)
      }
    };
  }

  function defaultState() {
    return {
      v: 1,
      role: null,
      me: 's1',
      cls: 'c1',
      hwByClass: { c1: 'h1', c2: 'h3', c3: 'h4' },
      subs: seedSubs()
    };
  }

  var state = loadState();
  var filter = 'all';
  var sheetData = null;
  var closeTimer = null;
  var toastTimer = null;

  function loadState() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return defaultState();
      var s = JSON.parse(raw);
      if (!s || s.v !== 1 || !s.subs) return defaultState();
      var base = defaultState();
      return {
        v: 1,
        role: s.role === 'teacher' || s.role === 'student' ? s.role : null,
        me: STUDENTS[s.me] ? s.me : base.me,
        cls: CLASSES.some(function (c) { return c.id === s.cls; }) ? s.cls : base.cls,
        hwByClass: Object.assign({}, base.hwByClass, s.hwByClass || {}),
        subs: Object.assign({}, s.subs)
      };
    } catch (e) {
      return defaultState();
    }
  }

  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
      return true;
    } catch (e) {
      toast('저장 공간이 부족해요. 사진을 더 작은 걸로 다시 시도해 주세요.');
      return false;
    }
  }

  /* ---------------------------------------------------------------- 도우미 */

  var els = {
    app: document.getElementById('app'),
    screen: document.getElementById('screen'),
    roleBtn: document.getElementById('roleBtn'),
    backdrop: document.getElementById('backdrop'),
    sheet: document.getElementById('sheet'),
    toast: document.getElementById('toast'),
    fileCamera: document.getElementById('fileCamera'),
    fileAlbum: document.getElementById('fileAlbum')
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
  }

  function key(hwId, sid) { return hwId + '::' + sid; }
  function HW(id) {
    for (var i = 0; i < HOMEWORKS.length; i++) if (HOMEWORKS[i].id === id) return HOMEWORKS[i];
    return HOMEWORKS[0];
  }
  function CLS(id) {
    for (var i = 0; i < CLASSES.length; i++) if (CLASSES[i].id === id) return CLASSES[i];
    return CLASSES[0];
  }
  function subjClass(subject) {
    return subject === '영어' ? 'eng' : subject === '수학' ? 'math' : subject === '과학' ? 'sci' : '';
  }

  var AV = ['#2F55F0', '#7C4DFF', '#0E9F6E', '#E2860B', '#E2557B', '#0EA5C6', '#8B5CF6', '#EF6C3B'];
  function avColor(name) {
    var h = 0;
    for (var i = 0; i < name.length; i++) h = (h * 31 + name.codePointAt(i)) >>> 0;
    return AV[h % AV.length];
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

  function sameDay(a, b) {
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }

  function relTime(iso) {
    var d = new Date(iso);
    return sameDay(d, new Date()) ? fmtTime(d) : (d.getMonth() + 1) + '/' + d.getDate() + ' ' + fmtTime(d);
  }

  function dday(due) {
    var t = new Date(); t.setHours(0, 0, 0, 0);
    var d = new Date(due); d.setHours(0, 0, 0, 0);
    var n = Math.round((d - t) / 864e5);
    if (n < 0) return { text: '마감 지남', cls: 'is-over' };
    if (n === 0) return { text: '오늘 마감', cls: 'is-today' };
    if (n === 1) return { text: '내일 마감', cls: 'is-soon' };
    return { text: 'D-' + n, cls: '' };
  }

  function markSVG(s) {
    return '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
      '<rect x="4" y="3" width="16" height="18" rx="4" fill="#fff" opacity=".95"/>' +
      '<path d="M8 8h8M8 12h6" stroke="#3C5EFF" stroke-width="2" stroke-linecap="round"/>' +
      '<path d="M9 16.4l2 2 4-4.2" stroke="#11B981" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>' +
      '</svg>';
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

  /* ---------------------------------------------------------------- 렌더 */

  function render(opts) {
    var keep = opts && opts.keepScroll;
    var y = els.screen.scrollTop;

    els.app.classList.toggle('is-gate', !state.role);

    if (!state.role) {
      els.roleBtn.hidden = true;
      els.screen.innerHTML = gateHTML();
    } else {
      els.roleBtn.hidden = false;
      els.roleBtn.textContent = state.role === 'teacher' ? '학생 화면' : '선생님 화면';
      els.screen.innerHTML = state.role === 'teacher' ? teacherHTML() : studentHTML();
    }

    els.screen.scrollTop = keep ? y : 0;
  }

  function gateHTML() {
    return '' +
      '<section class="gate">' +
      '<div class="gate-mark">' + markSVG(46) + '</div>' +
      '<h1 class="gate-title">교육노트</h1>' +
      '<p class="gate-sub">숙제 제출부터 검사까지,<br>한 화면에서 끝내세요.</p>' +
      '<div class="gate-actions">' +
      '<button class="btn btn-primary btn-lg" data-action="role" data-role="teacher">선생님으로 시작</button>' +
      '<button class="btn btn-ghost btn-lg" data-action="role" data-role="student">학생으로 시작</button>' +
      '</div>' +
      '<p class="gate-note">체험용 데모예요 · 입력한 내용은 이 기기에만 저장됩니다</p>' +
      '</section>';
  }

  /* ---------- 학생 화면 ---------- */

  function studentHTML() {
    var name = STUDENTS[state.me];
    var myClasses = CLASSES.filter(function (c) { return c.students.indexOf(state.me) >= 0; });
    var items = HOMEWORKS.filter(function (h) {
      return myClasses.some(function (c) { return c.id === h.classId; });
    });

    var subbed = items.filter(function (h) { return !!state.subs[key(h.id, state.me)]; });
    var checked = items.filter(function (h) {
      var s = state.subs[key(h.id, state.me)];
      return s && (s.status === 'done' || s.status === 'redo');
    });

    var cards = items.map(function (h) { return studentCard(h); }).join('');

    return '' +
      '<div class="hero">' +
      '<p class="eyebrow">' + esc(fmtDate(new Date())) + '</p>' +
      '<div class="hero-row">' +
      '<h1>오늘의 숙제</h1>' +
      '<button class="who" data-action="open-who">' +
      '<span class="avatar sm" style="--av:' + avColor(name) + '">' + esc(name.charAt(0)) + '</span>' +
      esc(name) + '<svg width="12" height="12" viewBox="0 0 24 24" fill="none"><path d="M7 10l5 5 5-5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
      '</button>' +
      '</div>' +
      '<div class="stats3">' +
      '<div class="st"><b>' + items.length + '</b><span>내 숙제</span></div>' +
      '<div class="st"><b>' + subbed.length + '</b><span>제출</span></div>' +
      '<div class="st"><b>' + checked.length + '</b><span>검사 완료</span></div>' +
      '</div>' +
      '</div>' +
      (items.length ? cards : emptyBox('🌤', '오늘은 숙제가 없어요.<br>내일 다시 확인해 주세요!')) +
      footHTML();
  }

  function studentCard(hw) {
    var cls = CLS(hw.classId);
    var sub = state.subs[key(hw.id, state.me)];
    var st = sub ? sub.status : 'none';
    var dd = dday(hw.due);

    var cardCls = st === 'done' ? 'is-done' : st === 'redo' ? 'is-redo' : st === 'none' ? 'is-todo' : '';

    var foot;
    if (st === 'none') {
      foot = '<span class="badge badge-todo">미제출</span>' +
        '<button class="btn btn-primary btn-sm" data-action="open-submit" data-hw="' + hw.id + '">숙제 제출하기</button>';
    } else if (st === 'submitted') {
      foot = '<span class="badge badge-sub"><span class="dot"></span>제출 완료</span>' +
        '<button class="btn btn-soft btn-sm" data-action="open-submit" data-hw="' + hw.id + '">다시 제출</button>';
    } else if (st === 'done') {
      foot = '<span class="badge badge-done">완료 👍</span>' +
        '<button class="btn btn-soft btn-sm" data-action="open-submit" data-hw="' + hw.id + '">다시 제출</button>';
    } else {
      foot = '<span class="badge badge-redo">보완 필요</span>' +
        '<button class="btn btn-warn btn-sm" data-action="open-submit" data-hw="' + hw.id + '">다시 제출하기</button>';
    }

    var fb = '';
    if ((st === 'done' || st === 'redo') && sub && sub.feedback) {
      fb = '<div class="fb ' + (st === 'done' ? 'fb-done' : 'fb-redo') + '">' +
        '<span class="fb-label">선생님 피드백</span><p>' + esc(sub.feedback) + '</p></div>';
    }

    return '' +
      '<article class="card hw ' + cardCls + '">' +
      '<div class="hw-top">' +
      '<span class="subj ' + subjClass(cls.subject) + '">' + esc(cls.subject) + '</span>' +
      '<span class="classname">' + esc(cls.name) + '</span>' +
      '<span class="dday ' + dd.cls + '">' + dd.text + '</span>' +
      '</div>' +
      '<h2 class="hw-title">' + esc(hw.title) + '</h2>' +
      '<p class="hw-range">' + esc(hw.range) + '</p>' +
      '<div class="hw-due">' +
      '<span class="due-left">' + ICON_CLOCK + '마감 ' + esc(fmtDateTime(hw.due)) + '</span>' +
      (sub ? '<span class="due-right">' + esc(relTime(sub.at)) + ' 제출</span>' : '') +
      '</div>' +
      '<div class="hw-foot">' + foot + '</div>' +
      fb +
      '</article>';
  }

  /* ---------- 선생님 화면 ---------- */

  function teacherHTML() {
    var cls = CLS(state.cls);
    var hws = HOMEWORKS.filter(function (h) { return h.classId === cls.id; });
    var hwId = state.hwByClass[cls.id] || (hws[0] && hws[0].id);
    var hw = null;
    for (var i = 0; i < hws.length; i++) if (hws[i].id === hwId) hw = hws[i];
    if (!hw) hw = hws[0];

    var rows = cls.students.map(function (sid) {
      return { sid: sid, name: STUDENTS[sid], sub: state.subs[key(hw.id, sid)] };
    });

    var total = rows.length;
    var subCount = rows.filter(function (r) { return !!r.sub; }).length;
    var checked = rows.filter(function (r) { return r.sub && (r.sub.status === 'done' || r.sub.status === 'redo'); }).length;
    var missing = total - subCount;
    var pct = total ? Math.round((subCount / total) * 100) : 0;

    var shown = rows.filter(function (r) {
      if (filter === 'submitted') return !!r.sub;
      if (filter === 'missing') return !r.sub;
      if (filter === 'checked') return r.sub && (r.sub.status === 'done' || r.sub.status === 'redo');
      return true;
    });

    var dd = dday(hw.due);

    var listHTML = shown.length
      ? shown.map(function (r) { return studentRow(hw, r); }).join('')
      : emptyBox(filter === 'missing' ? '🎉' : filter === 'checked' ? '🖊' : '🔍',
        filter === 'missing' ? '미제출 학생이 없어요.<br>모두 제출했습니다!' :
          filter === 'checked' ? '아직 검사한 제출물이 없어요.<br>학생을 눌러 도장을 찍어 보세요.' :
            '해당하는 학생이 없어요.');

    return '' +
      '<div class="hero">' +
      '<p class="eyebrow">' + esc(fmtDate(new Date())) + ' · 선생님</p>' +
      '<div class="hero-row"><h1>숙제 검사</h1></div>' +
      '</div>' +

      '<div class="chips-scroll">' +
      CLASSES.map(function (c) {
        return '<button class="cchip ' + (c.id === cls.id ? 'on' : '') + '" data-action="set-class" data-id="' + c.id + '">' +
          esc(c.name) + '</button>';
      }).join('') +
      '</div>' +

      (hws.length > 1
        ? '<div class="hw-pills">' + hws.map(function (h) {
          return '<button class="pill ' + (h.id === hw.id ? 'on' : '') + '" data-action="set-hw" data-id="' + h.id + '">' +
            esc(h.short) + '</button>';
        }).join('') + '</div>'
        : '') +

      '<section class="card assign">' +
      '<div class="assign-top">' +
      '<span class="subj ' + subjClass(cls.subject) + '">' + esc(cls.subject) + '</span>' +
      '<span class="classname">' + esc(cls.level) + ' · ' + esc(cls.name) + '</span>' +
      '<span class="dday ' + dd.cls + '" style="margin-left:auto">' + dd.text + '</span>' +
      '</div>' +
      '<h2>' + esc(hw.title) + '</h2>' +
      '<p class="range">' + esc(hw.range) + '</p>' +
      '<div class="assign-meta">' + ICON_CLOCK + '마감 ' + esc(fmtDateTime(hw.due)) + '</div>' +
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
      '<div class="rows">' + listHTML + '</div>' +
      footHTML();
  }

  function tileHTML(f, n, label, cls) {
    return '<button class="tile ' + cls + ' ' + (filter === f ? 'on' : '') + '" data-action="filter" data-f="' + f + '">' +
      '<b>' + n + '</b><span>' + label + '</span></button>';
  }

  function studentRow(hw, r) {
    var sub = r.sub;
    var badge, subText;
    if (!sub) {
      badge = '<span class="badge badge-todo">미제출</span>';
      subText = '아직 제출 전';
    } else if (sub.status === 'done') {
      badge = '<span class="badge badge-done">완료 👍</span>';
      subText = relTime(sub.at) + ' 제출 · 도장 완료';
    } else if (sub.status === 'redo') {
      badge = '<span class="badge badge-redo">보완 필요</span>';
      subText = relTime(sub.at) + ' 제출 · 보완 요청';
    } else {
      badge = '<span class="badge badge-sub">제출</span>';
      subText = relTime(sub.at) + ' 제출';
    }

    return '<button class="row" data-action="open-check" data-hw="' + hw.id + '" data-sid="' + r.sid + '">' +
      '<span class="avatar" style="--av:' + avColor(r.name) + '">' + esc(r.name.charAt(0)) + '</span>' +
      '<span class="row-main">' +
      '<span class="row-name">' + esc(r.name) + '</span>' +
      '<span class="row-sub">' + esc(subText) + '</span>' +
      '</span>' + badge +
      '</button>';
  }

  function emptyBox(ico, text) {
    return '<div class="empty"><div class="empty-ico">' + ico + '</div><p>' + text + '</p></div>';
  }

  function footHTML() {
    return '<div class="foot">' +
      '<button class="text-btn" data-action="reset">데모 데이터 초기화</button>' +
      '<p class="foot-note">입력한 내용은 이 기기에만 저장돼요 · 체험용 프로토타입</p>' +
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
    syncFields();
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
    var html;
    if (sheetData.kind === 'submit') html = submitSheetHTML();
    else if (sheetData.kind === 'check') html = checkSheetHTML();
    else if (sheetData.kind === 'who') html = whoSheetHTML();
    else if (sheetData.kind === 'reset') html = resetSheetHTML();
    els.sheet.innerHTML = html;
  }

  function grab() { return '<div class="sheet-grab"></div>'; }
  function closeBtn() {
    return '<button class="icon-btn" data-action="close-sheet" aria-label="닫기">' +
      '<svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>' +
      '</button>';
  }

  function submitSheetHTML() {
    var hw = HW(sheetData.hwId);
    var cls = CLS(hw.classId);
    var sub = state.subs[key(hw.id, state.me)];

    var upload;
    if (sheetData.photo) {
      upload = '<div class="shot">' +
        '<img src="' + esc(sheetData.photo) + '" alt="첨부한 숙제 사진">' +
        '<button class="shot-change" data-action="pick-photo" data-mode="album">사진 바꾸기</button>' +
        '<button class="shot-x" data-action="clear-photo" aria-label="사진 삭제">' +
        '<svg width="12" height="12" viewBox="0 0 24 24" fill="none"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>' +
        '</button></div>';
    } else {
      upload = '<div class="up-grid">' +
        '<button class="up-btn" data-action="pick-photo" data-mode="camera">' + ICON_CAM + '사진 찍기</button>' +
        '<button class="up-btn" data-action="pick-photo" data-mode="album">' + ICON_ALBUM + '앨범에서 선택</button>' +
        '</div>';
    }

    return grab() +
      '<div class="sheet-head"><div>' +
      '<p class="eyebrow">' + esc(cls.name) + ' · ' + esc(cls.subject) + '</p>' +
      '<h2 id="sheetTitle">' + esc(hw.title) + '</h2>' +
      '</div>' + closeBtn() + '</div>' +
      '<div class="sheet-body">' +
      '<div class="mini-assign"><p class="mini-range">' + esc(hw.range) + '</p>' +
      '<p class="mini-due">마감 ' + esc(fmtDateTime(hw.due)) + ' · ' + dday(hw.due).text + '</p></div>' +
      '<div class="upload-area">' + upload + '</div>' +
      '<label class="field"><span>완료 메모 <em>(선택)</em></span>' +
      '<textarea id="memo" placeholder="어디까지 했는지 간단히 적어 주세요.">' + esc(sheetData.memo || '') + '</textarea></label>' +
      '<p class="hint">사진이나 완료 메모 중 하나는 있어야 제출할 수 있어요.</p>' +
      '</div>' +
      '<div class="sheet-foot">' +
      '<button class="btn btn-primary btn-block" data-action="do-submit">' +
      (sub ? '다시 제출하기' : '숙제 제출하기') + '</button></div>';
  }

  function checkSheetHTML() {
    var hw = HW(sheetData.hwId);
    var cls = CLS(hw.classId);
    var name = STUDENTS[sheetData.sid];
    var sub = state.subs[key(hw.id, sheetData.sid)];

    if (!sub) {
      return grab() +
        '<div class="sheet-head"><div>' +
        '<p class="eyebrow">' + esc(cls.name) + ' · ' + esc(hw.short) + '</p>' +
        '<h2 id="sheetTitle">' + esc(name) + '</h2>' +
        '</div>' + closeBtn() + '</div>' +
        '<div class="sheet-body">' +
        '<div class="empty" style="background:#F7F8FC;box-shadow:none">' +
        '<div class="empty-ico">📭</div>' +
        '<p>아직 제출하지 않았어요.<br>학생이 사진을 올리면 여기에서 확인하고 검사할 수 있어요.</p>' +
        '</div></div>' +
        '<div class="sheet-foot"><button class="btn btn-ghost btn-block" data-action="close-sheet">닫기</button></div>';
    }

    var statusLine = sub.status === 'done' ? '완료 👍' : sub.status === 'redo' ? '보완 필요' : '제출 완료';
    var stamp = sheetData.stamp || '';

    return grab() +
      '<div class="sheet-head"><div>' +
      '<p class="eyebrow">' + esc(cls.name) + ' · ' + esc(hw.short) + '</p>' +
      '<h2 id="sheetTitle">' + esc(name) + ' <span style="font-size:14px;font-weight:700;color:#8B92A8">' + esc(statusLine) + '</span></h2>' +
      '</div>' + closeBtn() + '</div>' +
      '<div class="sheet-body">' +
      '<div class="sub-meta">' + ICON_CLOCK + esc(fmtDateTime(sub.at)) + ' 제출</div>' +
      (sub.photo ? '<img class="photo" src="' + esc(sub.photo) + '" alt="' + esc(name) + ' 학생이 제출한 숙제 사진">' : '') +
      (sub.memo ? '<div class="memo-box"><b>학생이 남긴 메모</b><p>' + esc(sub.memo) + '</p></div>' : '<div style="height:8px"></div>') +
      '<p class="stamp-label">검사 도장</p>' +
      '<div class="stamp-row">' +
      '<button class="stamp ok ' + (stamp === 'done' ? 'is-on' : '') + '" data-action="stamp" data-v="done">👍 완료</button>' +
      '<button class="stamp warn ' + (stamp === 'redo' ? 'is-on' : '') + '" data-action="stamp" data-v="redo">보완 필요</button>' +
      '</div>' +
      '<label class="field"><span>피드백 <em>(선택)</em></span>' +
      '<textarea id="fb" placeholder="학생에게 전할 한마디를 적어 주세요.">' + esc(sheetData.feedback || '') + '</textarea></label>' +
      '</div>' +
      '<div class="sheet-foot">' +
      '<button class="btn btn-primary btn-block" data-action="save-check">검사 결과 저장</button></div>';
  }

  function whoSheetHTML() {
    var list = Object.keys(STUDENTS).filter(function (sid) {
      return CLASSES.some(function (c) { return c.students.indexOf(sid) >= 0; });
    });

    return grab() +
      '<div class="sheet-head"><div>' +
      '<p class="eyebrow">체험용</p><h2 id="sheetTitle">학생 바꾸기</h2>' +
      '</div>' + closeBtn() + '</div>' +
      '<div class="sheet-body"><div class="pick-list">' +
      list.map(function (sid) {
        var name = STUDENTS[sid];
        var classes = CLASSES.filter(function (c) { return c.students.indexOf(sid) >= 0; })
          .map(function (c) { return c.name; }).join(' · ');
        return '<button class="pick ' + (sid === state.me ? 'on' : '') + '" data-action="pick-student" data-sid="' + sid + '">' +
          '<span class="avatar" style="--av:' + avColor(name) + '">' + esc(name.charAt(0)) + '</span>' +
          '<span class="pick-main"><span class="pick-name">' + esc(name) + '</span><span class="pick-sub">' + esc(classes) + '</span></span>' +
          '<span class="tick"><svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M5 12.5l4.2 4.2L19 7" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></span>' +
          '</button>';
      }).join('') +
      '</div></div>' +
      '<div class="sheet-foot"><button class="btn btn-ghost btn-block" data-action="close-sheet">닫기</button></div>';
  }

  function resetSheetHTML() {
    return grab() +
      '<div class="sheet-head"><div><h2 id="sheetTitle">데모 데이터 초기화</h2></div>' + closeBtn() + '</div>' +
      '<div class="sheet-body">' +
      '<p class="confirm-text">제출한 사진과 검사 도장이 모두 지워지고, 처음 데모 상태로 돌아갑니다.<br>되돌릴 수 없어요.</p>' +
      '</div>' +
      '<div class="sheet-foot" style="display:grid;gap:8px">' +
      '<button class="btn btn-danger btn-block" data-action="do-reset">모두 지우고 초기화</button>' +
      '<button class="btn btn-ghost btn-block" data-action="close-sheet">취소</button>' +
      '</div>';
  }

  function syncFields() {
    if (!sheetData) return;
    var memo = document.getElementById('memo');
    if (memo) sheetData.memo = memo.value;
    var fb = document.getElementById('fb');
    if (fb) sheetData.feedback = fb.value;
  }

  /* ---------------------------------------------------------------- 동작 */

  function setRole(role) {
    state.role = role;
    save();
    render();
    els.screen.scrollTop = 0;
  }

  function openSubmit(hwId) {
    var sub = state.subs[key(hwId, state.me)];
    openSheet({
      kind: 'submit', hwId: hwId,
      photo: (sub && sub.photo) || '',
      memo: (sub && sub.memo) || ''
    });
  }

  function openCheck(hwId, sid) {
    var sub = state.subs[key(hwId, sid)];
    openSheet({
      kind: 'check', hwId: hwId, sid: sid,
      stamp: sub && (sub.status === 'done' || sub.status === 'redo') ? sub.status : '',
      feedback: (sub && sub.feedback) || ''
    });
  }

  function submitHomework() {
    if (!sheetData) return;
    syncFields();
    var hw = HW(sheetData.hwId);
    var memo = (sheetData.memo || '').trim();
    var photo = sheetData.photo || '';

    if (!photo && !memo) {
      toast('숙제 사진이나 완료 메모 중 하나는 필요해요.');
      return;
    }

    state.subs[key(hw.id, state.me)] = {
      status: 'submitted',
      at: new Date().toISOString(),
      memo: memo,
      photo: photo,
      feedback: '',
      checkedAt: null
    };
    if (!save()) return;

    closeSheet();
    render();
    toast('숙제를 제출했어요. 선생님이 확인하면 알려 드릴게요!');
  }

  function saveCheck() {
    if (!sheetData) return;
    syncFields();
    if (!sheetData.stamp) {
      toast('완료 또는 보완 필요 중 하나를 선택해 주세요.');
      return;
    }
    var k = key(sheetData.hwId, sheetData.sid);
    var sub = state.subs[k];
    if (!sub) return;

    var stamp = sheetData.stamp;
    sub.status = stamp;
    sub.feedback = (sheetData.feedback || '').trim();
    sub.checkedAt = new Date().toISOString();
    if (!save()) return;

    closeSheet();
    render({ keepScroll: true });
    toast(stamp === 'done' ? '완료 도장을 찍었어요 👍' : '보완이 필요한 부분을 남겼어요.');
  }

  function doReset() {
    var role = state.role;
    state = defaultState();
    state.role = role || 'teacher';
    save();
    closeSheet();
    render();
    toast('데모 데이터를 처음 상태로 되돌렸어요.');
  }

  function toast(msg) {
    els.toast.textContent = msg;
    els.toast.hidden = false;
    requestAnimationFrame(function () { els.toast.classList.add('show'); });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      els.toast.classList.remove('show');
      setTimeout(function () { els.toast.hidden = true; }, 220);
    }, 2600);
  }

  /* ---------------------------------------------------------------- 사진 */

  function shrink(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var max = 1000;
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
        try { resolve(c.toDataURL('image/jpeg', 0.8)); }
        catch (e) { reject(e); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('image-load')); };
      img.src = url;
    });
  }

  function onFile(e) {
    var input = e.target;
    var file = input.files && input.files[0];
    input.value = '';
    if (!file || !sheetData) return;
    toast('사진을 불러오는 중…');
    shrink(file).then(function (dataUrl) {
      if (!sheetData) return;
      syncFields();
      sheetData.photo = dataUrl;
      drawSheet();
    }).catch(function () {
      toast('사진을 불러오지 못했어요. 다른 사진으로 시도해 주세요.');
    });
  }

  /* ---------------------------------------------------------------- 이벤트 */

  els.roleBtn.addEventListener('click', function () {
    setRole(state.role === 'teacher' ? 'student' : 'teacher');
  });

  els.backdrop.addEventListener('click', closeSheet);

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && sheetData) closeSheet();
  });

  els.fileCamera.addEventListener('change', onFile);
  els.fileAlbum.addEventListener('change', onFile);

  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-action]');
    if (!el) return;
    var a = el.getAttribute('data-action');

    switch (a) {
      case 'role':
        setRole(el.getAttribute('data-role'));
        break;

      case 'open-who':
        openSheet({ kind: 'who' });
        break;

      case 'pick-student':
        state.me = el.getAttribute('data-sid');
        save();
        closeSheet();
        render();
        toast(STUDENTS[state.me] + ' 학생으로 보는 중이에요.');
        break;

      case 'set-class':
        state.cls = el.getAttribute('data-id');
        filter = 'all';
        save();
        render();
        break;

      case 'set-hw':
        state.hwByClass[state.cls] = el.getAttribute('data-id');
        filter = 'all';
        save();
        render({ keepScroll: true });
        break;

      case 'filter':
        filter = el.getAttribute('data-f');
        render({ keepScroll: true });
        break;

      case 'open-submit':
        openSubmit(el.getAttribute('data-hw'));
        break;

      case 'open-check':
        openCheck(el.getAttribute('data-hw'), el.getAttribute('data-sid'));
        break;

      case 'pick-photo':
        if (el.getAttribute('data-mode') === 'camera') els.fileCamera.click();
        else els.fileAlbum.click();
        break;

      case 'clear-photo':
        syncFields();
        if (sheetData) { sheetData.photo = ''; drawSheet(); }
        break;

      case 'do-submit':
        submitHomework();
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

      case 'close-sheet':
        closeSheet();
        break;

      case 'reset':
        openSheet({ kind: 'reset' });
        break;

      case 'do-reset':
        doReset();
        break;
    }
  });

  /* ---------------------------------------------------------------- 시작 */

  render();

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { /* 오프라인 캐시는 없어도 동작 */ });
    });
  }
})();
