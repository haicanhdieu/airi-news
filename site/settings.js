import { issueBody, issueUrl, makeId, steps } from './change.js';

const data = JSON.parse(document.getElementById('data').textContent);
const app = document.getElementById('app');
const HOURS = { '06:00': ['03:47', '05:47'], '07:00': ['04:47', '06:47'], '08:00': ['05:47', '07:47'] };
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const copy = (x) => JSON.parse(JSON.stringify(x));
const base = { topics: data.topics, sources: data.sources, site: data.site, hidden: data.hidden };
let now = copy(base);
const ui = { tab: location.hash.slice(1) || 'topics', lang: data.ui, editing: null, sent: null, tried: false, note: null, feed: { url: '', res: '', agreed: false, name: '', lang: 'en' }, pulls: null, runs: null, found: null, copied: false };

const W = {
  settings: ['Cài đặt', 'Settings'], access: ['Ai cũng xem được trang này. Chỉ thay đổi từ tài khoản GitHub của chủ trang mới được nhận.', 'Anyone can view this page. Only changes from the owner’s GitHub account are accepted.'],
  toSite: ['Về trang đọc', 'Back to the site'], discard: ['Bỏ thay đổi', 'Discard'], create: ['Tạo pull request', 'Create pull request'], back: ['Quay lại sửa', 'Go back and edit'],
  nextT: ['Bước tiếp theo ở GitHub', 'The next step is on GitHub'], nextB: ['GitHub mở một issue đã điền sẵn thay đổi này. Bạn bấm nút gửi ở đó, rồi script kiểm tra và mở pull request.', 'GitHub opens an issue with this change already filled in. You press submit there, then a script checks it and opens the pull request.'],
  openIssue: ['Mở issue trên GitHub', 'Open the issue on GitHub'], longB: ['Thay đổi này quá dài để điền sẵn. Hãy chép nội dung, mở issue rồi dán vào.', 'This change is too long to fill in. Copy the text, open the issue and paste it there.'], copyText: ['Chép nội dung', 'Copy the text'], copied: ['Đã chép', 'Copied'],
  checkPr: ['Xem đã có pull request chưa', 'Check for the pull request'], notYet: ['Chưa thấy pull request. Script thường cần một hai phút sau khi bạn gửi issue.', 'No pull request yet. The script usually needs a minute or two after you submit the issue.'],
  waitB: ['Script đã kiểm tra và không thấy lỗi. Thay đổi chỉ có hiệu lực sau khi bạn merge.', 'The script checked it and found no mistakes. Nothing changes until you merge it.'], openPr: ['Mở pull request', 'Open pull request'],
  badT: ['Chưa mở được pull request', 'No pull request was opened'], badB: ['Lý do nằm trong issue. Hãy sửa rồi gửi lại.', 'The reason is on the issue. Fix it, then send it again.'], openThe: ['Xem lý do', 'See the reason'],
  openPulls: ['Pull request đang chờ', 'Pull requests waiting'], noPulls: ['Không có pull request nào đang chờ.', 'No pull requests are waiting.'], noGh: ['Chưa đọc được từ GitHub.', 'GitHub couldn’t be read just now.'], onGh: ['Xem trên GitHub', 'See it on GitHub'],
  noRepo: ['Bản này được tạo ngoài GitHub, nên chưa gửi được thay đổi.', 'This copy was built outside GitHub, so it can’t send changes.'],
  topics: ['Chủ đề', 'Topics'], topicsSub: ['Chủ đề ở trên được ưu tiên hơn.', 'Topics higher up get priority.'], addTopic: ['Thêm chủ đề', 'Add topic'], noTopics: ['Chưa có chủ đề nào', 'No topics yet'], noTopicsB: ['Thêm ít nhất một chủ đề để có bản tin.', 'Add at least one topic to get a bulletin.'],
  up: ['Đưa lên', 'Move up'], edit: ['Sửa', 'Edit'], close: ['Đóng', 'Close'], fName: ['Tên chủ đề', 'Topic name'], fMax: ['Số tin tối đa mỗi ngày', 'Most stories a day'], fDesc: ['Bạn muốn đọc gì trong chủ đề này?', 'What do you want to read here?'], fInc: ['Từ nên có, cách nhau bằng dấu phẩy', 'Words to include, separated by commas'], fExc: ['Từ cần bỏ, cách nhau bằng dấu phẩy', 'Words to exclude, separated by commas'], delTopic: ['Xóa chủ đề', 'Delete topic'], newTopic: ['Chủ đề mới', 'New topic'],
  languages: ['Ngôn ngữ', 'Languages'], mainLang: ['Ngôn ngữ chính', 'Main language'], extraLang: ['Ngôn ngữ thêm', 'Extra languages'], extraB: ['Mỗi ngôn ngữ thêm là một lần AI viết và kiểm tra lại mọi tin.', 'For each extra language, the AI writes and checks every story again.'],
  tone: ['Giọng văn', 'Tone'], keep: ['Giữ nguyên tên riêng nước ngoài', 'Keep foreign names in their original spelling'], neutral: ['Trung tính', 'Neutral'], simple: ['Dễ hiểu', 'Simple'], brief: ['Thật ngắn', 'Very short'],
  neutralE: ['Cảng Velmar bắt đầu thử hai cần cẩu chạy hydro.', 'Velmar port has begun testing two hydrogen cranes.'], simpleE: ['Cảng Velmar thử hai cần cẩu không dùng dầu diesel.', 'Velmar port is trying two cranes that need no diesel.'], briefE: ['Velmar thử cần cẩu hydro.', 'Velmar tests hydrogen cranes.'],
  sources: ['Nguồn tin', 'Sources'], sourcesSub: ['Trang công khai chỉ dùng nguồn đã xác nhận điều khoản.', 'The public site uses only sources whose terms are cleared.'], addSource: ['Thêm nguồn', 'Add a source'], feedUrl: ['Địa chỉ RSS', 'RSS address'], go: ['Tiếp tục', 'Continue'], srcName: ['Tên nguồn', 'Source name'], srcLang: ['Ngôn ngữ của nguồn', 'The source’s language'],
  okT: ['Địa chỉ hợp lệ', 'The address looks right'], okB: ['Script sẽ đọc thử nguồn này trước khi mở pull request. Hãy đọc điều khoản của nguồn trước khi bật.', 'A script tries to read this feed before it opens the pull request. Read the source’s terms before turning it on.'], agree: ['Tôi đã đọc, và điều khoản cho phép tóm tắt kèm liên kết', 'I’ve read them, and they allow a summary with a link'],
  addOn: ['Thêm và bật', 'Add and turn on'], addOff: ['Thêm nhưng để tắt', 'Add, but keep off'], badAT: ['Địa chỉ này chưa đúng', 'This address isn’t right'], badAB: ['Địa chỉ phải bắt đầu bằng https:// và là liên kết RSS trên trang của nguồn.', 'It has to start with https:// and be an RSS link from the source’s site.'], dupT: ['Nguồn này đã có trong danh sách', 'This source is already in the list'],
  vnT: ['Trang này không dùng được báo chí Việt Nam', 'This site can’t use Vietnamese press'], vnB: ['Trang cá nhân công khai đăng lại tin của báo chí Việt Nam cần có giấy phép. Trang trên GitHub Pages luôn công khai.', 'A public personal site that carries Vietnamese press news needs a licence, and a site on GitHub Pages is always public.'],
  cleared: ['Đã xác nhận', 'Cleared'], unchecked: ['Chưa đọc điều khoản', 'Terms not checked'],
  bulletin: ['Bản tin', 'Bulletin'], schedule: ['Giờ chạy', 'Schedule'], ready: ['Có bản tin trước (giờ Việt Nam)', 'Ready by (Vietnam time)'], runDays: ['Ngày chạy', 'Days'], repoT: ['Trang và kho mã', 'Site and repository'], repoB: ['Trang luôn công khai. Nếu kho mã công khai thì chủ đề, cài đặt và lịch sử thay đổi cũng vậy.', 'The site is always public. If the repository is public, so are the topics, settings and change history.'], openRepo: ['Mở kho mã', 'Open the repository'],
  runs: ['Các lần chạy gần đây', 'Recent runs'], rerun: ['Chạy lại trên GitHub', 'Run again on GitHub'], noRuns: ['Chưa có lần chạy nào.', 'Nothing has run yet.'], done: ['Xong', 'Done'], failed: ['Lỗi', 'Failed'], running: ['Đang chạy', 'Running'],
  stories: ['Tin mới nhất', 'Latest stories'], hideB: ['Ẩn tin cũng qua pull request. Tin rời khỏi trang vài phút sau khi bạn merge, nhưng vẫn còn trong lịch sử kho mã.', 'Hiding also goes through a pull request. The story leaves the site a few minutes after you merge, but stays in the repository’s history.'], hide: ['Ẩn', 'Hide'], show: ['Hiện lại', 'Show again'], noStories: ['Chưa có tin nào.', 'No stories yet.'],
  on: ['Đang bật', 'On'], off: ['Đang tắt', 'Off'], none: ['không có', 'none'], order: ['Thứ tự', 'Order'], newSource: ['Nguồn mới', 'New source'], hidden: ['Đang ẩn', 'Hidden'], shown: ['Đang hiện', 'Shown'],
  need: ['Hãy sửa những điểm này trước', 'Fix these first'], needName: ['Chủ đề nào cũng cần có tên.', 'Every topic needs a name.'], needTopic: ['Cần ít nhất một chủ đề đang bật.', 'At least one topic has to be on.'], needSource: ['Cần ít nhất một nguồn đang bật.', 'At least one source has to be on.'], needDay: ['Cần chọn ít nhất một ngày.', 'Choose at least one day.'],
};
const en = () => ui.lang === 'en', t = (k) => W[k][en() ? 1 : 0];

/** Makes an element. Text always goes in as text, never as HTML. */
function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat(9).filter((x) => x !== null && x !== undefined && x !== false));
  return e;
}
const btn = (cls, text, onclick, more = {}) => h('button', { type: 'button', class: cls, onclick, ...more }, text);
const out = (cls, text, href) => h('a', { class: cls, href, target: '_blank', rel: 'noopener noreferrer' }, text);
const gh = (p) => `https://github.com/${data.repo}/${p}`;
const langName = (l) => { const n = new Intl.DisplayNames([ui.lang], { type: 'language' }).of(l); return n[0].toUpperCase() + n.slice(1); };
const dayName = (d) => new Intl.DateTimeFormat(ui.lang, { weekday: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, 11, 21 + DAYS.indexOf(d))));
const edited = (f) => { f(now); ui.sent = null; ui.tried = false; ui.found = null; };
const change = (f) => { edited(f); draw(); };
// While someone types, only the summary of changes is redrawn, so the field and the next click are left alone.
const typed = (f) => { edited(f); drawPanel(); };
const tidy = (x) => x.replace(/\s+/g, ' ').trim();
/** The settings as they are sent: tidy text, and an id for each new topic. */
function final() {
  const f = copy(now), taken = f.topics.filter((x) => !x.fresh).map((x) => x.id).concat(base.topics.map((x) => x.id));
  for (const x of f.topics) {
    x.name = tidy(x.name); x.about = tidy(x.about);
    if (x.fresh) { x.id = makeId(x.name, taken); taken.push(x.id); delete x.fresh; }
  }
  return f;
}
const commas = (s) => [...new Set(s.split(',').map((x) => x.trim()).filter(Boolean))];
const toggle = (on, onclick, name) => btn('chip', on ? t('on') : t('off'), onclick, { 'aria-pressed': String(on), 'aria-label': `${name}: ${on ? t('on') : t('off')}` });

/** What will change, for people: file, what, before, after. */
function rows(now = final()) {
  const r = [], add = (file, what, from, to) => r.push({ file: `config/${file}.yml`, what, from, to }), many = (a) => a.join(', ') || t('none'), state = (x) => (x ? t('on') : t('off'));
  for (const x of now.topics) {
    const o = base.topics.find((y) => y.id === x.id), n = x.name || t('newTopic');
    if (!o) { add('topics', t('newTopic'), '', [n, x.about, `${t('fMax').toLowerCase()}: ${x.max_stories}`, state(x.active)].filter(Boolean).join(' · ')); continue; }
    if (o.name !== x.name) add('topics', t('fName'), o.name, n);
    if (o.max_stories !== x.max_stories) add('topics', `${n}: ${t('fMax').toLowerCase()}`, String(o.max_stories), String(x.max_stories));
    if (o.active !== x.active) add('topics', n, state(o.active), state(x.active));
    if (o.about !== x.about) add('topics', `${n}: ${t('fDesc')}`, o.about || t('none'), x.about || t('none'));
    for (const [k, l] of [['include', 'fInc'], ['exclude', 'fExc']]) if (many(o[k]) !== many(x[k])) add('topics', `${n}: ${t(l).split(',')[0]}`, many(o[k]), many(x[k]));
  }
  for (const o of base.topics) if (!now.topics.some((x) => x.id === o.id)) add('topics', t('delTopic'), o.name, '');
  if (steps(base, now).some((s) => s.do === 'topic.order')) add('topics', t('order'), many(base.topics.map((x) => x.name)), many(now.topics.map((x) => x.name || t('newTopic'))));
  for (const x of now.sources) { const o = base.sources.find((y) => y.id === x.id); if (!o) add('sources', t('newSource'), '', `${x.name} · ${x.feed} · ${state(x.active)}`); else if (o.active !== x.active) add('sources', `${x.name} (${x.id})`, state(o.active), state(x.active)); }
  const a = base.site, b = now.site;
  if (a.languages[0] !== b.languages[0]) add('site', t('mainLang'), langName(a.languages[0]), langName(b.languages[0]));
  if (many(a.languages.slice(1)) !== many(b.languages.slice(1))) add('site', t('extraLang'), many(a.languages.slice(1).map(langName)), many(b.languages.slice(1).map(langName)));
  if (a.tone !== b.tone) add('site', t('tone'), t(a.tone), t(b.tone));
  if (a.keep_names !== b.keep_names) add('site', t('keep'), state(a.keep_names), state(b.keep_names));
  if (a.ready_by !== b.ready_by) add('site', t('ready'), a.ready_by, b.ready_by);
  if (many(a.days) !== many(b.days)) add('site', t('runDays'), many(a.days.map(dayName)), many(b.days.map(dayName)));
  for (const s of data.stories) { const p = base.hidden.includes(s.id), q = now.hidden.includes(s.id); if (p !== q) add('hidden', s.headline, p ? t('hidden') : t('shown'), q ? t('hidden') : t('shown')); }
  return r;
}
const problems = () => [
  now.topics.some((x) => !x.name.trim()) && t('needName'), !now.topics.some((x) => x.active) && t('needTopic'),
  !now.sources.some((x) => x.active && x.terms === 'cleared') && t('needSource'), !now.site.days.length && t('needDay'),
].filter(Boolean);

function send() {
  if (problems().length) { ui.tried = true; return draw(); }
  const request = Array.from(crypto.getRandomValues(new Uint8Array(6)), (x) => x.toString(16).padStart(2, '0')).join('');
  const body = issueBody(steps(base, final()), rows().map((r) => `${r.file} · ${r.what}: ${[r.from, r.to].filter(Boolean).join(' → ')}`), request);
  ui.sent = { request, body, url: issueUrl(data.repo, body) }; ui.editing = null; ui.found = null; ui.copied = false; draw();
}

async function api(p) {
  const r = await fetch(`https://api.github.com/repos/${data.repo}/${p}`, { headers: { accept: 'application/vnd.github+json' } });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}
let last = 0;
async function look(force) {
  if (!data.repo || (!force && Date.now() - last < 20000)) return;
  last = Date.now();
  try { ui.pulls = (await api('pulls?state=open&per_page=30')).filter((p) => p.head.repo?.full_name === data.repo && /^(news|settings)\//.test(p.head.ref)).map((p) => ({ number: p.number, title: p.title, body: p.body ?? '' })); } catch { ui.pulls = 'bad'; }
  if (ui.sent) {
    const mine = Array.isArray(ui.pulls) && ui.pulls.find((p) => p.body.includes(`request ${ui.sent.request}`));
    if (mine) ui.found = { pull: mine.number };
    else try { const i = (await api('issues?state=closed&per_page=10')).find((x) => !x.pull_request && (x.body ?? '').includes(ui.sent.request)); ui.found = i ? { issue: i.number } : 'none'; } catch { ui.found = 'none'; }
  }
  draw();
}
async function lookRuns() {
  if (!data.repo || ui.runs) return;
  ui.runs = [];
  try { ui.runs = (await api('actions/workflows/morning.yml/runs?per_page=5')).workflow_runs.map((r) => ({ at: r.run_started_at, status: r.status, ok: r.conclusion === 'success', number: r.id })); } catch { ui.runs = 'bad'; }
  if (ui.tab === 'bulletin') draw();
}

function panel() {
  const r = rows();
  if (!r.length) return null;
  const diff = r.map((d) => h('div', { class: 'line col8' }, h('p', { class: 'muted' }, h('code', {}, d.file)), h('p', { class: 'label' }, d.what), d.from && h('p', { class: 'del' }, `− ${d.from}`), d.to && h('p', { class: 'add' }, `+ ${d.to}`)));
  const s = ui.sent, bad = ui.tried ? problems() : [];
  let top, actions;
  if (!s) {
    top = h('h2', { class: 'h3' }, en() ? `${r.length === 1 ? '1 change' : `${r.length} changes`}, not sent to GitHub yet` : `${r.length} thay đổi, chưa gửi lên GitHub`);
    actions = [btn('btn', t('create'), send, { disabled: !data.repo }), btn('btn2', t('discard'), () => { now = copy(base); ui.sent = null; ui.editing = null; ui.tried = false; draw(); })];
  } else if (ui.found?.pull) {
    top = h('div', { class: 'col8' }, h('h2', { class: 'h3' }, en() ? `Pull request #${ui.found.pull} is waiting for you to merge` : `Pull request #${ui.found.pull} đang chờ bạn merge`), h('p', {}, t('waitB')));
    actions = [out('btn', t('openPr'), gh(`pull/${ui.found.pull}`))];
  } else if (ui.found?.issue) {
    top = h('div', { class: 'err' }, h('strong', {}, t('badT')), h('span', {}, t('badB')));
    actions = [out('btn', t('openThe'), gh(`issues/${ui.found.issue}`)), btn('btn2', t('back'), () => { ui.sent = null; draw(); })];
  } else {
    top = h('div', { class: 'col8' }, h('h2', { class: 'h3' }, t('nextT')), h('p', {}, s.url ? t('nextB') : t('longB')), ui.found === 'none' && h('p', { class: 'muted' }, t('notYet')));
    actions = [
      !s.url && btn('btn', ui.copied ? t('copied') : t('copyText'), async () => { await navigator.clipboard.writeText(s.body); ui.copied = true; draw(); }),
      out(s.url ? 'btn' : 'btn2', t('openIssue'), s.url ?? gh('issues/new?title=Settings%20change')), btn('btn2', t('checkPr'), () => look(true)), btn('btn2', t('back'), () => { ui.sent = null; draw(); })];
  }
  return h('section', { class: 'card live' }, top, bad.length ? h('div', { class: 'err', role: 'alert' }, h('strong', {}, t('need')), bad.map((x) => h('span', {}, x))) : null, !data.repo && h('p', { class: 'muted' }, t('noRepo')), diff, h('div', { class: 'row' }, actions));
}

const field = (id, label, input) => { input.id = id; return h('div', { class: 'col8' }, h('label', { for: id, class: 'label' }, label), input); };
const pick = (options, value, onchange) => h('select', { class: 'input', onchange: (e) => onchange(e.target.value) }, options.map(([v, l]) => { const o = h('option', { value: v }, l); o.selected = v === String(value); return o; }));

const tabs = {
  topics() {
    const add = () => change((s) => { const id = `new-${s.topics.length + 1}-${Date.now().toString(36)}`; s.topics.push({ id, fresh: true, name: '', about: '', include: [], exclude: [], max_stories: 2, active: true }); ui.editing = id; ui.focus = `n-${id}`; });
    return h('main', { class: 'col', id: 'main' },
      h('div', { class: 'rowb' }, h('div', {}, h('h1', { class: 'small' }, t('topics')), h('p', { class: 'muted' }, t('topicsSub'))), btn('btn', t('addTopic'), add)),
      !now.topics.length && h('div', { class: 'card' }, h('h2', {}, t('noTopics')), h('p', {}, t('noTopicsB'))),
      now.topics.map((x, n) => {
        const name = x.name || t('newTopic'), open = ui.editing === x.id, set = (f) => change((s) => f(s.topics[n])), put = (f) => typed((s) => f(s.topics[n])), title = h('h2', { class: 'h3' }, `${n + 1}. ${name}`);
        return h('section', { class: 'card' },
          h('div', { class: 'rowb' },
            h('div', { class: 'grow' }, title, h('p', { class: 'muted' }, (en() ? `Up to ${x.max_stories} a day` : `Tối đa ${x.max_stories} tin mỗi ngày`) + (x.about ? ` · ${x.about}` : ''))),
            h('div', { class: 'row' }, toggle(x.active, () => set((y) => { y.active = !y.active; }), name),
              btn('btn2', t('up'), () => change((s) => { s.topics.splice(n - 1, 0, s.topics.splice(n, 1)[0]); }), { 'aria-label': `${t('up')}: ${name}`, disabled: n === 0 }),
              btn('btn2', open ? t('close') : t('edit'), () => { ui.editing = open ? null : x.id; draw(); }, { 'aria-expanded': String(open), 'aria-label': `${open ? t('close') : t('edit')}: ${name}` }))),
          open && [
            h('div', { class: 'grid2' },
              field(`n-${x.id}`, t('fName'), h('input', { class: 'input', value: x.name, maxlength: 80, oninput: (e) => { put((y) => { y.name = e.target.value; }); title.textContent = `${n + 1}. ${e.target.value || t('newTopic')}`; } })),
              field(`m-${x.id}`, t('fMax'), pick([1, 2, 3, 4, 5].concat(x.max_stories > 5 ? [x.max_stories] : []).map((v) => [String(v), String(v)]), x.max_stories, (v) => set((y) => { y.max_stories = Number(v); })))),
            field(`d-${x.id}`, t('fDesc'), h('textarea', { class: 'input', rows: 3, maxlength: 400, value: x.about, oninput: (e) => put((y) => { y.about = e.target.value; }) })),
            h('div', { class: 'grid2' },
              field(`i-${x.id}`, t('fInc'), h('input', { class: 'input', value: x.include.join(', '), oninput: (e) => put((y) => { y.include = commas(e.target.value); }) })),
              field(`e-${x.id}`, t('fExc'), h('input', { class: 'input', value: x.exclude.join(', '), oninput: (e) => put((y) => { y.exclude = commas(e.target.value); }) }))),
            h('div', {}, btn('danger', t('delTopic'), () => change((s) => { s.topics.splice(n, 1); ui.editing = null; }), { 'aria-label': `${t('delTopic')}: ${name}` }))]);
      }));
  },
  languages() {
    const all = Object.keys(data.languages), L = now.site.languages;
    const opt = (type, group, on, label, onchange) => h('label', { class: 'opt' }, h('input', { type, name: group, checked: on, onchange }), h('span', {}, label));
    return h('main', { class: 'col', id: 'main' }, h('h1', { class: 'small' }, t('languages')),
      h('div', { class: 'grid fit' },
        h('fieldset', { class: 'card' }, h('legend', {}, t('mainLang')), all.map((l) => opt('radio', 'main', L[0] === l, langName(l), () => change((s) => { s.site.languages = [l, ...L.slice(1).filter((x) => x !== l)]; })))),
        h('fieldset', { class: 'card' }, h('legend', {}, t('extraLang')), all.filter((l) => l !== L[0]).map((l) => opt('checkbox', 'extra', L.includes(l), langName(l), () => change((s) => { s.site.languages = L.includes(l) ? L.filter((x) => x !== l) : [...L, l]; }))), h('p', { class: 'muted' }, t('extraB')))),
      h('fieldset', { class: 'card' }, h('legend', {}, t('tone')),
        h('div', { class: 'grid2' }, ['neutral', 'simple', 'brief'].map((k) => opt('radio', 'tone', now.site.tone === k, [h('strong', {}, t(k)), h('br'), t(`${k}E`)], () => change((s) => { s.site.tone = k; })))),
        opt('checkbox', 'keep', now.site.keep_names, t('keep'), () => change((s) => { s.site.keep_names = !s.site.keep_names; }))));
  },
  sources() {
    const f = ui.feed;
    const test = () => {
      let u = null; try { u = new URL(f.url.trim()); } catch { /* shown below */ }
      f.res = u && /\.vn$/i.test(u.hostname) ? 'vn' : !u || u.protocol !== 'https:' || !u.hostname.includes('.') || u.href.length > 500 ? 'bad' : now.sources.some((s) => s.feed === u.href) ? 'dup' : 'ok';
      f.agreed = false; if (f.res === 'ok') { f.url = u.href; f.name = u.hostname.replace(/^(www|rss|feeds?)\./, ''); } draw();
    };
    const add = () => change((s) => { const name = f.name.trim() || new URL(f.url).hostname; s.sources.push({ id: makeId(name, s.sources.map((x) => x.id)), name, feed: f.url, lang: f.lang, terms: f.agreed ? 'cleared' : 'unchecked', active: f.agreed }); ui.feed = { url: '', res: '', agreed: false, name: '', lang: 'en' }; });
    const msg = { bad: ['err', 'badAT', 'badAB'], vn: ['warn', 'vnT', 'vnB'], dup: ['warn', 'dupT'] }[f.res];
    return h('main', { class: 'col', id: 'main' }, h('div', {}, h('h1', { class: 'small' }, t('sources')), h('p', { class: 'muted' }, t('sourcesSub'))),
      h('section', { class: 'card' }, h('h2', { class: 'h3' }, t('addSource')),
        h('div', { class: 'row end' }, h('div', { class: 'grow' }, field('feed', t('feedUrl'), h('input', { class: 'input', type: 'url', value: f.url, oninput: (e) => { f.url = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') test(); } }))), btn('btn', t('go'), test)),
        msg && h('div', { class: msg[0], role: 'alert' }, h('strong', {}, t(msg[1])), msg[2] && h('span', {}, t(msg[2]))),
        f.res === 'ok' && h('div', { class: 'ok' }, h('strong', { role: 'status' }, t('okT')), h('span', {}, t('okB')),
          h('div', { class: 'grid2' }, field('feed-name', t('srcName'), h('input', { class: 'input', value: f.name, maxlength: 80, oninput: (e) => { f.name = e.target.value; } })), field('feed-lang', t('srcLang'), pick(Object.keys(data.languages).filter((l) => l !== 'vi').map((l) => [l, langName(l)]), f.lang, (v) => { f.lang = v; }))),
          h('label', { class: 'opt' }, h('input', { type: 'checkbox', checked: f.agreed, onchange: () => { f.agreed = !f.agreed; draw(); } }), h('span', {}, t('agree'))),
          h('div', {}, btn('btn', f.agreed ? t('addOn') : t('addOff'), add)))),
      now.sources.map((x, n) => h('div', { class: 'card tight' },
        h('div', { class: 'rowb' }, h('div', { class: 'grow' }, h('h2', { class: 'h3' }, x.name), h('p', { class: 'muted' }, `${langName(x.lang)} · ${x.feed}`)),
          h('div', { class: 'row' }, h('span', { class: `badge ${x.terms === 'cleared' ? 'good' : 'amber'}` }, t(x.terms)), toggle(x.active, () => { if (x.terms !== 'cleared' && !x.active) { ui.note = x.id; return draw(); } change((s) => { s.sources[n].active = !x.active; }); }, `${x.name} (${x.id})`))),
        ui.note === x.id && h('label', { class: 'opt' }, h('input', { type: 'checkbox', onchange: () => { ui.note = null; change((s) => { s.sources[n].terms = 'cleared'; s.sources[n].active = true; }); } }), h('span', {}, t('agree'))))));
  },
  bulletin() {
    const s = now.site, when = (iso) => new Intl.DateTimeFormat(ui.lang, { timeZone: data.zone, weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
    lookRuns();
    return h('main', { class: 'col', id: 'main' }, h('h1', { class: 'small' }, t('bulletin')),
      h('div', { class: 'grid fit' },
        h('section', { class: 'card' }, h('h2', { class: 'h3' }, t('schedule')),
          field('ready', t('ready'), pick(Object.keys(HOURS).map((x) => [x, x]), s.ready_by, (v) => change((y) => { y.site.ready_by = v; }))),
          h('p', { class: 'muted' }, en() ? `Starts at ${HOURS[s.ready_by][0]} and tries again until ${HOURS[s.ready_by][1]} if needed. GitHub can start a run late, so this is a target.` : `Bắt đầu lúc ${HOURS[s.ready_by][0]}, thử lại đến ${HOURS[s.ready_by][1]} nếu cần. GitHub có thể chạy trễ, nên đây là giờ mục tiêu.`),
          h('div', { class: 'row', role: 'group', 'aria-label': t('runDays') }, DAYS.map((d) => btn('chip', dayName(d), () => change((y) => { y.site.days = DAYS.filter((x) => (x === d ? !s.days.includes(d) : s.days.includes(x))); }), { 'aria-pressed': String(s.days.includes(d)) })))),
        h('section', { class: 'card' }, h('h2', { class: 'h3' }, t('repoT')), h('p', {}, t('repoB')), data.repo && h('div', {}, out('btn2', t('openRepo'), gh(''))))),
      data.repo && h('section', { class: 'card' }, h('h2', { class: 'h3' }, t('openPulls')),
        ui.pulls === 'bad' ? h('p', {}, `${t('noGh')} `, out('', t('onGh'), gh('pulls'))) : ui.pulls && !ui.pulls.length ? h('p', {}, t('noPulls')) : (ui.pulls ?? []).map((p) => h('div', { class: 'rowb line' }, h('p', { class: 'grow' }, `#${p.number} ${p.title}`), out('btn2', t('openPr'), gh(`pull/${p.number}`))))),
      data.repo && h('section', { class: 'card' }, h('div', { class: 'rowb' }, h('h2', { class: 'h3' }, t('runs')), out('btn2', t('rerun'), gh('actions/workflows/morning.yml'))),
        ui.runs === 'bad' ? h('p', {}, t('noGh')) : ui.runs && !ui.runs.length ? h('p', {}, t('noRuns')) : (ui.runs ?? []).map((r) => h('div', { class: 'rowb line' }, h('a', { class: 'grow', href: gh(`actions/runs/${r.number}`), target: '_blank', rel: 'noopener noreferrer' }, when(r.at)), h('span', { class: `badge ${r.status !== 'completed' ? '' : r.ok ? 'good' : 'bad'}` }, r.status !== 'completed' ? t('running') : r.ok ? t('done') : t('failed'))))),
      h('section', { class: 'card' }, h('h2', { class: 'h3' }, t('stories')), h('p', { class: 'muted' }, data.stories.length ? t('hideB') : t('noStories')),
        data.stories.map((x) => { const hid = now.hidden.includes(x.id); return h('div', { class: 'rowb line' }, h('p', { class: 'grow' }, x.headline), btn('chip', hid ? t('show') : t('hide'), () => change((y) => { y.hidden = hid ? y.hidden.filter((i) => i !== x.id) : [...y.hidden, x.id]; }), { 'aria-pressed': String(hid), 'aria-label': `${hid ? t('show') : t('hide')}: ${x.headline}` })); })));
  },
};

const said = h('p', { class: 'skip', role: 'status' });
app.after(said);
function drawPanel() {
  const p = panel(), text = p?.querySelector('h2,strong')?.textContent ?? '';
  const at = document.getElementById('change'); at.replaceChildren(...(p ? [p] : [])); at.hidden = !p;
  if (said.textContent !== text) said.textContent = text;
}

function draw() {
  if (!tabs[ui.tab]) ui.tab = 'topics';
  // Redrawing replaces the control in use, so its place on the page is remembered.
  const all = () => [...app.querySelectorAll('button,input,select,textarea,a')], key = (e) => e.id || e.getAttribute('aria-label') || `${e.name ?? ''}|${e.textContent || e.parentElement.textContent}`;
  const was = app.contains(document.activeElement) ? document.activeElement : null, k = was && key(was), at = was ? all().indexOf(was) : -1;
  document.documentElement.lang = ui.lang;
  app.replaceChildren(
    h('header', { class: 'head' }, h('div', {}, h('p', { class: 'brand' }, t('settings')), h('p', { class: 'muted max640' }, t('access'))),
      h('div', { class: 'row' }, ['vi', 'en'].map((l) => btn('chip lang', l.toUpperCase(), () => { ui.lang = l; draw(); }, { 'aria-current': ui.lang === l ? 'true' : null, 'aria-label': l === 'vi' ? 'Tiếng Việt' : 'English' })), h('a', { class: 'link', href: '../' }, t('toSite')))),
    h('nav', { class: 'row', 'aria-label': t('settings') }, Object.keys(tabs).map((x) => btn('chip', t(x), () => { ui.tab = x; history.replaceState(null, '', `#${x}`); draw(); }, { 'aria-current': ui.tab === x ? 'page' : null }))),
    h('div', { id: 'change' }), tabs[ui.tab]());
  drawPanel();
  const next = ui.focus ? document.getElementById(ui.focus) : k && (all().find((e) => key(e) === k) ?? all()[Math.min(at, all().length - 1)]);
  ui.focus = null; next?.focus({ preventScroll: Boolean(k) });
}

draw();
look(true);
addEventListener('focus', () => { if (ui.sent && !ui.found?.pull) look(false); });
