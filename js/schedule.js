/* ==========================================================================
   جدولي — جدول محاضرات الطالب
   يُحفظ في جوال الطالب فقط (localStorage) ولا يُرسل لأي مكان.
   يعتمد على دوال script.js: openModal / closeModalGeneric / resolveRoomKey /
   placeLabel / locateRoom / setResultCard / roomInput / resultCard
   ========================================================================== */
(function(){
  const STORE_KEY = 'kfu.schedule.v1';
  const DAY_NAMES = ['الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];

  const modal    = document.getElementById('scheduleModal');
  const openBtn  = document.getElementById('openScheduleModal');
  const listEl   = document.getElementById('scheduleList');
  const form     = document.getElementById('scheduleForm');
  const roomEl   = document.getElementById('schRoom');
  const courseEl = document.getElementById('schCourse');
  const startEl  = document.getElementById('schStart');
  const endEl    = document.getElementById('schEnd');
  const errEl    = document.getElementById('scheduleError');
  const calBox   = document.getElementById('calendarBox');
  const untilEl  = document.getElementById('schUntil');
  const icsBtn   = document.getElementById('exportIcsBtn');
  const icsHelp  = document.getElementById('icsHelp');
  if(!modal || !form) return;

  /* ---------- التخزين ---------- */
  function load(){
    try{
      const v = JSON.parse(localStorage.getItem(STORE_KEY) || '[]');
      return Array.isArray(v) ? v.filter(x => x && x.room && x.start && x.end && x.day >= 0 && x.day <= 6) : [];
    }catch(e){ return []; }
  }
  function save(list){
    try{ localStorage.setItem(STORE_KEY, JSON.stringify(list)); return true; }
    catch(e){ return false; }
  }

  /* ---------- الوقت ---------- */
  function toMin(hhmm){ const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + (m || 0); }
  function fmtTime(min){
    const h = Math.floor(min / 60), m = min % 60;
    return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'ص' : 'م'}`;
  }
  function minutesText(n){
    if(n <= 1) return 'دقيقة';
    if(n === 2) return 'دقيقتين';
    if(n <= 10) return `${n} دقائق`;
    return `${n} دقيقة`;
  }

  /* أقرب محاضرة لم تنتهِ بعد (الجارية الحين أو اللي بعدها) */
  function nextLecture(now = new Date()){
    const list = load();
    if(!list.length) return null;
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const today = now.getDay();
    let best = null;
    list.forEach(L => {
      const s = toMin(L.start), e = toMin(L.end);
      let ahead = (L.day - today + 7) % 7;
      if(ahead === 0 && e <= nowMin) ahead = 7;
      const key = ahead * 1440 + s;
      if(!best || key < best.key) best = { L, ahead, s, e, key };
    });
    if(!best) return null;
    const { L, ahead, s, e } = best;
    let when;
    const live = ahead === 0 && s <= nowMin;
    if(live)                            when = `الحين · تنتهي ${fmtTime(e)}`;
    else if(ahead === 0 && s - nowMin <= 90) when = `تبدأ بعد ${minutesText(s - nowMin)}`;
    else if(ahead === 0)                when = `اليوم ${fmtTime(s)}`;
    else if(ahead === 1)                when = `بكرة ${fmtTime(s)}`;
    else                                when = `${DAY_NAMES[L.day]} ${fmtTime(s)}`;
    const label = live ? `محاضرتك ${when}` : `محاضرتك الجاية ${when}`;
    return { room: L.room, sub: L.course ? `${when} · ${L.course}` : label };
  }
  window.getNextLectureView = function(){ return nextLecture(); };

  /* نحدّث البطاقة كل دقيقة إذا ما فيه مسار معروض */
  function refreshIdleCard(){
    if(typeof resultCard === 'undefined' || !resultCard) return;
    if(resultCard.classList.contains('is-idle') || resultCard.classList.contains('is-next')){
      setResultCard('idle');
    }
  }
  setInterval(refreshIdleCard, 60 * 1000);
  document.addEventListener('visibilitychange', () => { if(!document.hidden) refreshIdleCard(); });

  /* ---------- القائمة ---------- */
  function render(){
    const list = load().sort((a, b) => a.day - b.day || toMin(a.start) - toMin(b.start));
    listEl.innerHTML = '';
    if(calBox) calBox.hidden = !list.length;
    if(!list.length){
      const p = document.createElement('p');
      p.className = 'schedule-empty';
      p.textContent = 'ما أضفت محاضرات بعد. ابدأ من النموذج تحت.';
      listEl.appendChild(p);
      return;
    }
    let lastDay = -1;
    list.forEach(L => {
      if(L.day !== lastDay){
        const h = document.createElement('div');
        h.className = 'schedule-day';
        h.textContent = DAY_NAMES[L.day];
        listEl.appendChild(h);
        lastDay = L.day;
      }
      const row = document.createElement('div');
      row.className = 'schedule-item';

      const info = document.createElement('div');
      info.className = 'schedule-info';
      const title = document.createElement('strong');
      title.textContent = placeLabel(L.room) + (L.course ? ` · ${L.course}` : '');
      const time = document.createElement('span');
      time.textContent = `${fmtTime(toMin(L.start))} – ${fmtTime(toMin(L.end))}`;
      info.append(title, time);

      const go = document.createElement('button');
      go.type = 'button';
      go.className = 'btn-secondary small';
      go.textContent = 'وصّلني';
      go.addEventListener('click', () => {
        closeModalGeneric(modal);
        roomInput.value = L.room;
        locateRoom();
      });

      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'icon-btn schedule-del';
      del.setAttribute('aria-label', `حذف ${placeLabel(L.room)} يوم ${DAY_NAMES[L.day]}`);
      del.innerHTML = '<svg class="ico" aria-hidden="true"><use href="#i-trash"/></svg>';
      del.addEventListener('click', () => {
        save(load().filter(x => x.id !== L.id));
        render();
        refreshIdleCard();
      });

      row.append(info, go, del);
      listEl.appendChild(row);
    });
  }

  /* ---------- تقويم الجوال (.ics) ----------
     ملف تقويم فيه كل محاضرة كموعد يتكرر كل أسبوع حتى نهاية الفصل، مع تنبيه
     قبلها بـ15 دقيقة. تطبيق التقويم هو اللي يرن، فيشتغل والموقع مسكّر
     وبدون أي سيرفر. التوقيت ثابت على الرياض (+03 بلا توقيت صيفي). */
  const ALARM_MIN = 15;
  const ICS_DAYS = ['SU','MO','TU','WE','TH','FR','SA'];
  const UNTIL_KEY = 'kfu.schedule.until';
  const pad2 = n => String(n).padStart(2, '0');
  const ymd = d => `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;
  const isoDate = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const utcStamp = d => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const icsText = t => String(t).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

  /* سطر ICS لا يتجاوز 75 بايت: نكسره بين الحروف (لا داخل حرف عربي) */
  const enc = new TextEncoder();
  function fold(line){
    if(enc.encode(line).length <= 75) return line;
    const out = []; let cur = '', bytes = 0;
    for(const ch of line){
      const b = enc.encode(ch).length;
      if(bytes + b > (out.length ? 74 : 75)){ out.push(cur); cur = ''; bytes = 0; }
      cur += ch; bytes += b;
    }
    out.push(cur);
    return out.join('\r\n ');
  }

  function defaultUntil(){
    const d = new Date(); d.setDate(d.getDate() + 16 * 7);
    return isoDate(d);
  }

  function buildIcs(list, untilStr){
    const now = new Date();
    const [uy, um, ud] = untilStr.split('-').map(Number);
    // آخر لحظة من يوم النهاية بتوقيت الرياض = 20:59:59 UTC
    const untilUtc = `${uy}${pad2(um)}${pad2(ud)}T205959Z`;
    const base = location.href.split(/[?#]/)[0];
    const lines = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//KFU Halls Map//Schedule//AR',
      'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:جدولي — خريطة القاعات',
      'BEGIN:VTIMEZONE', 'TZID:Asia/Riyadh',
      'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0300', 'TZOFFSETTO:+0300', 'TZNAME:+03', 'END:STANDARD',
      'END:VTIMEZONE'
    ];
    list.forEach(L => {
      // أول تاريخ (من اليوم فصاعداً) يطابق يوم المحاضرة
      const first = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      first.setDate(first.getDate() + ((L.day - first.getDay() + 7) % 7));
      const st = L.start.replace(':', '') + '00', en = L.end.replace(':', '') + '00';
      const place = placeLabel(L.room);
      const url = base + '?room=' + encodeURIComponent(L.room);
      lines.push(
        'BEGIN:VEVENT',
        `UID:${L.id}@map-kfu`,
        `DTSTAMP:${utcStamp(now)}`,
        `DTSTART;TZID=Asia/Riyadh:${ymd(first)}T${st}`,
        `DTEND;TZID=Asia/Riyadh:${ymd(first)}T${en}`,
        `RRULE:FREQ=WEEKLY;BYDAY=${ICS_DAYS[L.day]};UNTIL=${untilUtc}`,
        `SUMMARY:${icsText(L.course ? `${L.course} — ${place}` : `محاضرة — ${place}`)}`,
        `LOCATION:${icsText(`${place} — كلية العلوم الزراعية والأغذية`)}`,
        `DESCRIPTION:${icsText(`الطريق إلى ${place}: ${url}`)}`,
        `URL:${url}`,
        'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(`محاضرتك في ${place} بعد ${ALARM_MIN} دقيقة`)}`,
        `TRIGGER:-PT${ALARM_MIN}M`, 'END:VALARM',
        'END:VEVENT'
      );
    });
    lines.push('END:VCALENDAR');
    return lines.map(fold).join('\r\n') + '\r\n';
  }

  function exportIcs(){
    const list = load();
    if(!list.length) return;
    const todayStr = isoDate(new Date());
    let until = untilEl && untilEl.value ? untilEl.value : defaultUntil();
    if(until <= todayStr){ until = defaultUntil(); if(untilEl) untilEl.value = until; }
    try{ localStorage.setItem(UNTIL_KEY, until); }catch(e){}

    const blob = new Blob([buildIcs(list, until)], { type: 'text/calendar;charset=utf-8' });
    const href = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = href; a.download = 'kfu-schedule.ics';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 60 * 1000);
    if(icsHelp) icsHelp.hidden = false;
  }
  window.buildScheduleIcs = buildIcs; // للفحص

  if(untilEl){
    let saved = null;
    try{ saved = localStorage.getItem(UNTIL_KEY); }catch(e){}
    untilEl.value = saved || defaultUntil();
  }
  if(icsBtn) icsBtn.addEventListener('click', exportIcs);

  /* ---------- الإضافة ---------- */
  function showErr(msg){ errEl.textContent = msg; errEl.style.display = msg ? 'block' : 'none'; }

  form.addEventListener('submit', e => {
    e.preventDefault();
    const typed = roomEl.value.trim();
    const room = typed ? resolveRoomKey(typed) : null;
    const days = Array.from(form.querySelectorAll('input[name="schDay"]:checked')).map(x => Number(x.value));
    const start = startEl.value, end = endEl.value;

    if(!typed) return showErr('اكتب رقم القاعة.');
    if(!room)  return showErr('ما لقينا هذي القاعة في الخريطة. تأكد من الرقم.');
    if(!days.length) return showErr('اختر يوم واحد على الأقل.');
    if(!start || !end) return showErr('حدد وقت البداية والنهاية.');
    if(toMin(end) <= toMin(start)) return showErr('وقت النهاية لازم يكون بعد البداية.');

    const course = courseEl.value.trim().slice(0, 40);
    const list = load();
    days.forEach(day => {
      list.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), room, course, day, start, end });
    });
    if(!save(list)) return showErr('ما قدرنا نحفظ الجدول في هذا المتصفح.');

    showErr('');
    roomEl.value = '';
    courseEl.value = '';
    form.querySelectorAll('input[name="schDay"]').forEach(x => { x.checked = false; });
    if(document.activeElement && document.activeElement.blur) document.activeElement.blur();
    render();
    refreshIdleCard();
    if(typeof flashTooltip === 'function') flashTooltip('أُضيفت للجدول');
  });

  /* ---------- فتح/إغلاق ---------- */
  if(openBtn) openBtn.addEventListener('click', () => {
    closeSidebarPanel();
    showErr('');
    render();
    openModal(modal);
    // لا نفتح الكيبورد تلقائياً: الجدول أهم من النموذج
    setTimeout(() => { const a = document.activeElement; if(a && a.tagName === 'INPUT') a.blur(); }, 80);
  });
  ['scheduleBackdrop', 'closeSchedule', 'closeScheduleBtn'].forEach(id => {
    const el = document.getElementById(id);
    if(el) el.addEventListener('click', () => closeModalGeneric(modal));
  });
})();
