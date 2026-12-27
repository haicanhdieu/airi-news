// Topic filter and the "not today's bulletin" notice. The page works without this script.
const filters = document.querySelector('[data-filters]');
if (filters) {
  filters.hidden = false;
  filters.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    for (const x of filters.querySelectorAll('button')) x.setAttribute('aria-pressed', String(x === b));
    for (const a of document.querySelectorAll('article[data-topic]')) a.hidden = Boolean(b.dataset.topic) && a.dataset.topic !== b.dataset.topic;
  });
}

const late = document.querySelector('[data-late]');
if (late) {
  const { date, zone, ready, days } = late.dataset;
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  const today = `${p.year}-${p.month}-${p.day}`;
  late.hidden = !(today > date && (`${p.hour}:${p.minute}` >= ready || today > new Date(Date.parse(date) + 864e5).toISOString().slice(0, 10)) && days.includes(p.weekday.toLowerCase().slice(0, 3)));
}
