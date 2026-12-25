// Draws assets/activity.svg from public GitHub data. Runs daily from .github/workflows/activity.yml.
import fs from 'node:fs';

const LOGIN = 'Eyadzein32';
const TEAM_REPOS = [['KiritoBloom', 'dashzone-milestone-3']];      // team projects hosted on another account
const SKIP = { 'computer-graphics-project': ['C', 'CMake', 'NSIS'] }; // bundled libraries and packaging files
const DAYS = 60;

const glyphs = JSON.parse(fs.readFileSync(new URL('./glyphs.json', import.meta.url)));
const width = (font, s, size) => [...s].reduce((a, c) => a + (glyphs[font][c]?.[1] ?? 500) * size / 1000, 0);
function text(font, s, x, y, size, fill, end = false) {
  if (end) x -= width(font, s, size);
  let out = '';
  for (const c of s) {
    const [d, adv] = glyphs[font][c] ?? ['', 500];
    if (d) out += `<path transform="translate(${x.toFixed(1)} ${y}) scale(${size / 1000})" d="${d}"/>`;
    x += adv * size / 1000;
  }
  return `<g fill="${fill}">${out}</g>`;
}

async function load() {
  if (process.env.SAMPLE) return JSON.parse(fs.readFileSync(process.env.SAMPLE));
  const lang = 'name isFork languages(first: 20) { edges { size node { name } } }';
  const query = `query { user(login: "${LOGIN}") {
      contributionsCollection { contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } } }
      repositories(first: 100, ownerAffiliations: OWNER, privacy: PUBLIC) { nodes { ${lang} } } }
    ${TEAM_REPOS.map(([o, n], i) => `t${i}: repository(owner: "${o}", name: "${n}") { ${lang} }`).join('\n')} }`;
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  const { data, errors } = await res.json();
  if (!data?.user) throw new Error(JSON.stringify(errors ?? res.status));
  const cal = data.user.contributionsCollection.contributionCalendar;
  return {
    total: cal.totalContributions,
    days: cal.weeks.flatMap(w => w.contributionDays.map(d => [d.date, d.contributionCount])),
    repos: [...data.user.repositories.nodes.filter(r => !r.isFork), ...TEAM_REPOS.map((_, i) => data[`t${i}`]).filter(Boolean)]
      .map(r => [r.name, r.languages.edges.map(e => [e.node.name, e.size])]),
  };
}

const { total, days, repos } = await load();
const recent = days.slice(-DAYS);
const max = Math.max(1, ...recent.map(d => d[1]));

// Every repository counts equally, so one large project can't drown out the rest.
const share = {};
let counted = 0;
for (const [name, langs] of repos) {
  const kept = langs.filter(([l]) => !(SKIP[name] ?? []).includes(l));
  const sum = kept.reduce((a, [, s]) => a + s, 0);
  if (!sum) continue;
  counted++;
  for (const [l, s] of kept) share[l] = (share[l] ?? 0) + s / sum;
}
const top = Object.entries(share).map(([l, v]) => [l, v / counted]).sort((a, b) => b[1] - a[1]).slice(0, 6);
const topSum = top.reduce((a, [, v]) => a + v, 0) || 1;

const W = 1200, H = 330, X0 = 32, X1 = W - 32, MID = 128, step = (X1 - X0) / DAYS;
const shades = ['#3B6BFF', '#9CC0FF', '#6E95FF', '#2A4BB8', '#C3D5FF', '#53648F'];
const nice = d => new Date(d + 'T00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

let out = text('body', `${total} contributions in the last year`, X0, 46, 22, '#EEF2FA')
  + text('body', `Last ${DAYS} days`, X1, 46, 18, '#8C97B2', true);
recent.forEach(([, n], i) => {
  const h = n ? 14 + 86 * Math.sqrt(n / max) : 4;
  out += `<rect x="${(X0 + i * step + 4).toFixed(1)}" y="${(MID - h / 2).toFixed(1)}" width="${(step - 8).toFixed(1)}" height="${h.toFixed(1)}" rx="${n ? 5 : 2}" fill="${n ? '#3B6BFF' : '#22305A'}"/>`;
});
out += text('body', nice(recent[0][0]), X0, 204, 16, '#8C97B2') + text('body', nice(recent.at(-1)[0]), X1, 204, 16, '#8C97B2', true);

let x = X0, lx = X0;
top.forEach(([l, v], i) => {
  const w = v / topSum * (X1 - X0);
  out += `<rect x="${x.toFixed(1)}" y="232" width="${Math.max(3, w - 4).toFixed(1)}" height="20" rx="4" fill="${shades[i]}"/>`;
  x += w;
  const label = `${l} ${Math.round(v / topSum * 100)}%`;
  out += `<circle cx="${(lx + 6).toFixed(1)}" cy="287" r="6" fill="${shades[i]}"/>` + text('body', label, lx + 20, 293, 18, '#EEF2FA');
  lx += width('body', label, 18) + 52;
});

const alt = `${total} contributions in the last year. Languages: ${top.map(([l, v]) => `${l} ${Math.round(v / topSum * 100)}%`).join(', ')}`;
fs.writeFileSync(new URL('../assets/activity.svg', import.meta.url),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${alt}"><rect width="${W}" height="${H}" rx="18" fill="#0B1224"/>${out}</svg>\n`);
