/* فحص سلامة الموقع قبل النشر:  node tools/check.js
   يفحص كل كلية مفعّلة: كل قاعة لها طريق من كل مدخل وكل درج ومصعد، والمسارات سليمة،
   والملفات موجودة، ورقم النسخة متطابق. يخرج بخطأ إذا وُجدت مشكلة. */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const errors = [], notes = [];
const check = (ok, msg) => { if(!ok) errors.push(msg); };

/* ملفات الموقع تكتب على window: نشغّلها على كائن فارغ */
function load(file){
  const window = {};
  new Function('window', read(file))(window);
  return window;
}

/* ---- رقم النسخة ---- */
const html = read('index.html');
const version = (read('js/script.js').match(/ASSET_VERSION\s*=\s*'([\d.]+)'/) || [])[1];
const used = new Set([...html.matchAll(/\?v=([\d.]+)/g)].map(m => m[1]));
check(version, 'ما لقيت ASSET_VERSION في js/script.js');
used.forEach(v => check(v === version, `index.html فيه ?v=${v} والنسخة ${version}`));
check(html.includes(`الإصدار ${version}`), `رقم الإصدار المكتوب للطلاب لا يطابق ${version}`);

/* ---- الملفات التي تطلبها الصفحة ---- */
for(const m of html.matchAll(/(?:src|href)="([^"#?]+)[^"]*"/g)){
  if(!/^(https?:|data:|mailto:|tel:)/.test(m[1])) check(fs.existsSync(path.join(ROOT, m[1])), `ملف ناقص: ${m[1]}`);
}

/* ---- بيانات كل كلية مفعّلة ---- */
const marksFile = 'tools/map-marks.json';
const datasets = load('js/dataset.registry.js').datasetRegistry.filter(d => d.enabled);
check(datasets.length, 'ما فيه أي كلية مفعّلة');

for(const d of datasets){
  const files = Object.values(d.files || {}).concat(Object.values(d.maps || {})).filter(Boolean);
  const missing = files.filter(f => !fs.existsSync(path.join(ROOT, f)));
  missing.forEach(f => errors.push(`${d.key}: ملف ناقص ${f}`));
  if(missing.length) continue;

  const rooms = load(d.files.rooms).roomCoordinates;
  const names = Object.keys(rooms);
  const written = [...read(d.files.rooms).matchAll(/^\s*['"]([^'"]+)['"]\s*:\s*\{/gm)].map(m => m[1]);
  written.filter((k, i) => written.indexOf(k) !== i).forEach(k => errors.push(`${d.key}: «${k}» مكررة في rooms.js`));

  const noPlace = [...new Set(load(d.files.doctors).doctorsData.map(x => String(x.office)).filter(o => !rooms[o]))];
  if(noPlace.length) notes.push(`${d.key}: مكاتب بلا مكان على الخريطة: ${noPlace.join('، ')}`);

  if(!d.files.routes){ notes.push(`${d.key}: يستعمل paths.rel.js (مدخل واحد)، لم تُفحص مساراته`); continue; }
  const R = load(d.files.routes).routesData;
  const on = fl => names.filter(k => rooms[k].floor === fl);
  const links = R.links.map(l => '@' + l.id);
  const marks = fs.existsSync(path.join(ROOT, marksFile)) ? JSON.parse(read(marksFile)) : {};
  let count = 0;

  const group = (fl, sources, targets) => {
    const stairs = ((marks[fl] || {}).icons || []).filter(i => /^stairs/.test(i.type)).map(i => {
      const [w, h] = i.type === 'stairs' ? [12, 6] : [6, 12];
      return [i.x - w, i.y - h, i.x + w, i.y + h];
    });
    check(Object.keys(R['f' + fl]).sort().join() === [...sources].sort().join(), `${d.key}: نقاط بداية الدور ${fl} لا تطابق القائمة`);
    for(const s of sources){
      const set = R['f' + fl][s] || {};
      targets.filter(k => !set[k]).forEach(k => errors.push(`${d.key}: «${k}» بلا طريق من ${s}`));
      Object.keys(set).filter(k => !targets.includes(k)).forEach(k => errors.push(`${d.key}: طريق من ${s} لمكان غير معروف «${k}»`));
      let start = null;
      for(const k in set){
        const p = set[k], where = `${d.key}: ${s} ← «${k}»`;
        count++;
        if(p.length < 4 || p.length % 2 || !p.every(Number.isFinite)){ errors.push(`${where}: نقاط غير صالحة`); continue; }
        start = start || p;
        check(Math.hypot(p[0] - start[0], p[1] - start[1]) < 20, `${where}: يبدأ بعيداً عن نقطته`);
        for(let i = 0; i < p.length; i += 2) check(p[i] >= 0 && p[i] <= d.imageSize.width && p[i+1] >= 0 && p[i+1] <= d.imageSize.height, `${where}: يخرج من المخطط`);
        for(let i = 2; i < p.length; i += 2){
          check(p[i] === p[i-2] || p[i+1] === p[i-1], `${where}: خط مائل`);
          const x0 = Math.min(p[i], p[i-2]), x1 = Math.max(p[i], p[i-2]), y0 = Math.min(p[i+1], p[i-1]), y1 = Math.max(p[i+1], p[i-1]);
          check(!stairs.some(b => x1 > b[0] && x0 < b[2] && y1 > b[1] && y0 < b[3]), `${where}: يمر فوق درج`);
        }
      }
    }
  };
  group(1, R.entrances.map(e => e.id), on(1).concat(links));
  group(2, R.links.map(l => l.id), on(2));
  console.log(`${d.key}: ${names.length} قاعة ومكان، ${count} مسار، ${R.entrances.length} مداخل، ${R.links.length} درجات ومصاعد`);
}

notes.forEach(n => console.log('تنبيه —', n));
if(errors.length){
  console.error(`\n${errors.length} مشكلة:\n` + [...new Set(errors)].slice(0, 40).join('\n'));
  process.exit(1);
}
console.log(`سليم — النسخة ${version}`);
