// Refreshes data.json, readme-banner.svg and the projects table in README.md
// from your live GitHub data. Runs in GitHub Actions (Node 20+, no dependencies).
//
// Local test:  GH_TOKEN=<token> GH_USER=Adi485455 node scripts/build.mjs
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const LOGIN = process.env.GH_USER || process.env.GITHUB_REPOSITORY_OWNER || 'Adi485455';
const TOKEN = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
const FIXTURE = process.env.GH_FIXTURE; // path to a saved API response, for offline testing
const TAGLINE = "Backend + AI systems | CSE '27"; // shown when your GitHub bio is empty
const COLS = 36, ROWS = 7, MAX_PROJECTS = 4;

const QUERY = `
query($login: String!) {
  user(login: $login) {
    login name bio
    followers { totalCount }
    publicRepos: repositories(privacy: PUBLIC) { totalCount }
    repos: repositories(privacy: PUBLIC, ownerAffiliations: OWNER, isFork: false, first: 100,
                        orderBy: { field: PUSHED_AT, direction: DESC }) {
      nodes {
        name url description stargazerCount pushedAt
        primaryLanguage { name color }
        languages(first: 5, orderBy: { field: SIZE, direction: DESC }) {
          totalSize
          edges { size node { name color } }
        }
      }
    }
    pinnedItems(first: 6, types: REPOSITORY) { nodes { ... on Repository { name } } }
    contributionsCollection {
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount contributionLevel } }
      }
    }
  }
}`;

async function load() {
  if (FIXTURE) return JSON.parse(readFileSync(FIXTURE, 'utf8'));
  if (!TOKEN) throw new Error('GH_TOKEN is not set');
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${TOKEN}`, 'Content-Type': 'application/json', 'User-Agent': 'profile-builder' },
    body: JSON.stringify({ query: QUERY, variables: { login: LOGIN } }),
  });
  if (!res.ok) throw new Error(`GitHub API returned ${res.status}`);
  const j = await res.json();
  if (j.errors) throw new Error(JSON.stringify(j.errors));
  return j.data;
}

const LEVEL = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };

function normalize(raw) {
  const u = raw.user;
  if (!u) throw new Error(`User ${LOGIN} not found`);
  const cal = u.contributionsCollection.contributionCalendar;
  const weeks = cal.weeks.map(w => w.contributionDays.map(d => ({ d: d.date, n: d.contributionCount, l: LEVEL[d.contributionLevel] ?? 0 })));

  const nodes = u.repos.nodes;
  const byName = new Map(nodes.map(r => [r.name, r]));
  const picked = [];
  for (const p of u.pinnedItems.nodes.slice(0, MAX_PROJECTS)) {
    const r = p && byName.get(p.name);
    if (r) picked.push(r);
  }
  for (const r of nodes) {
    if (picked.length >= MAX_PROJECTS) break;
    if (!picked.includes(r)) picked.push(r);
  }
  const repos = picked.map(r => {
    const top = r.languages.edges[0];
    const total = r.languages.totalSize || 0;
    return {
      name: r.name, url: r.url, description: r.description || '',
      language: r.primaryLanguage?.name ?? top?.node.name ?? null,
      color: r.primaryLanguage?.color ?? top?.node.color ?? null,
      share: top && total ? Math.round(top.size / total * 100) : 100,
      stars: r.stargazerCount, pushedAt: r.pushedAt,
    };
  });

  const bytes = new Map();
  for (const r of nodes) for (const e of r.languages.edges) bytes.set(e.node.name, (bytes.get(e.node.name) || 0) + e.size);
  const languages = [...bytes].sort((a, b) => b[1] - a[1]).slice(0, 4).map(x => x[0]);

  return {
    user: {
      login: u.login, name: u.name || '', bio: u.bio || '',
      followers: u.followers.totalCount, repos: u.publicRepos.totalCount,
      stars: nodes.reduce((s, r) => s + r.stargazerCount, 0),
      contributions: cal.totalContributions,
    },
    languages, repos, weeks,
  };
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function banner(d) {
  const W = 900, H = 430, P = 22.5, S = 17, X0 = 45, Y0 = 150, DUR = 18;
  const RX0 = 60, RX1 = 840, RY = 372, NOSE = RY - 22, DD = .035;
  const COLORS = ['#131a21', '#1d4a2a', '#2c7a3c', '#47b055', '#79e07e'];
  const weeks = d.weeks.slice(-COLS), pad = COLS - weeks.length;
  const lvl = (c, k) => weeks[c - pad]?.[k]?.l ?? 0;
  const tri = f => (f <= .5 ? 2 * f : 2 - 2 * f);
  let seed = 485455;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;

  const shots = [], used = new Set(), N = 14;
  for (let i = 0; i < N; i++) {
    const f = .03 + i * (.79 / (N - 1));
    const x = RX0 + (RX1 - RX0) * tri(f);
    const c = Math.max(0, Math.min(COLS - 1, Math.round((x - X0 - S / 2) / P)));
    let hit = null;
    for (let k = ROWS - 1; k >= 0; k--) {
      if (lvl(c, k) && !used.has(c + ',' + k)) { hit = k; used.add(c + ',' + k); break; }
    }
    shots.push({ f, x, c, hit });
  }
  const hitMap = new Map(shots.filter(s => s.hit !== null).map(s => [s.c + ',' + s.hit, s]));
  const u = d.user, o = [];
  o.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(u.name || u.login)}. A rocket shoots the contribution grid.">`);
  o.push(`<defs>
<radialGradient id="g1" cx="18%" cy="0%" r="60%"><stop offset="0" stop-color="#4678e6" stop-opacity=".32"/><stop offset="1" stop-color="#4678e6" stop-opacity="0"/></radialGradient>
<radialGradient id="g2" cx="85%" cy="45%" r="45%"><stop offset="0" stop-color="#3cb464" stop-opacity=".14"/><stop offset="1" stop-color="#3cb464" stop-opacity="0"/></radialGradient>
<linearGradient id="body" x1="0" x2="1"><stop offset="0" stop-color="#6aa6ff"/><stop offset="1" stop-color="#2f63c9"/></linearGradient>
<filter id="glow"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
</defs>
<style>
text{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.n{font-family:"Segoe UI",system-ui,-apple-system,Helvetica,Arial,sans-serif;font-weight:700}
</style>`);
  o.push(`<rect width="${W}" height="${H}" rx="26" fill="#0c1117" stroke="#2b4a7d"/>`);
  o.push(`<rect width="${W}" height="${H}" rx="26" fill="url(#g1)"/><rect width="${W}" height="${H}" rx="26" fill="url(#g2)"/>`);
  o.push(`<text x="40" y="46" font-size="13" font-weight="700" letter-spacing="5" fill="#5f7089">@${esc(u.login)}</text>`);
  o.push(`<text x="40" y="98" class="n" font-size="46" letter-spacing="-1.5" fill="#f1f5f9">${esc(u.name || u.login)}</text>`);
  o.push(`<text x="40" y="126" font-size="14" fill="#b4bfcd">${esc(u.bio || TAGLINE)}</text>`);
  o.push(`<text x="860" y="46" font-size="13" text-anchor="end" fill="#8a98aa">★ ${u.stars}  ·  ${u.contributions} contributions  ·  ${u.repos} repos</text>`);
  for (let i = 0; i < 40; i++) {
    const x = 20 + rnd() * 860, y = 140 + rnd() * 270, b = (.8 + rnd() * .8).toFixed(1), dur = (2.5 + rnd() * 2.5).toFixed(1);
    o.push(`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${b}" height="${b}" fill="#a0bee6"><animate attributeName="opacity" values=".15;.5;.15" dur="${dur}s" repeatCount="indefinite"/></rect>`);
  }
  for (let c = 0; c < COLS; c++) for (let k = 0; k < ROWS; k++) {
    const x = X0 + c * P, y = Y0 + k * P, l = lvl(c, k);
    const base = `<rect x="${x.toFixed(1)}" y="${y}" width="${S}" height="${S}" rx="4" fill="${COLORS[l]}"`;
    const s = hitMap.get(c + ',' + k);
    if (s) {
      const h = s.f + DD;
      const kt = [0, h, h + .002, h + .1, h + .13, 1].map(v => +v.toFixed(4)).join(';');
      o.push(`${base}><animate attributeName="opacity" values="1;1;0;0;1;1" keyTimes="${kt}" dur="${DUR}s" repeatCount="indefinite"/></rect>`);
    } else o.push(base + '/>');
    if (l >= 3) o.push(`<rect x="${(x + S / 2 - 1.5).toFixed(1)}" y="${(y + S / 2 - 1.5).toFixed(1)}" width="3" height="3" fill="#dcffe1" opacity=".55"/>`);
  }
  let rings = 0;
  for (let c = 0; c < COLS && rings < 7; c++) for (let k = 0; k < ROWS && rings < 7; k++) {
    if (lvl(c, k) === 4) {
      rings++;
      o.push(`<circle cx="${(X0 + c * P + S / 2).toFixed(1)}" cy="${(Y0 + k * P + S / 2).toFixed(1)}" r="13" fill="none" stroke="#4ade80" stroke-width="1.6"><animate attributeName="opacity" values=".2;.7;.2" dur="${(2 + (c % 3) * .6).toFixed(1)}s" repeatCount="indefinite"/></circle>`);
    }
  }
  for (const s of shots) {
    const yEnd = s.hit !== null ? Y0 + s.hit * P + S : Y0 - 6;
    const top0 = NOSE - 16, D = top0 - yEnd, h = s.f + DD;
    const kt = [0, s.f, h, 1].map(v => +v.toFixed(4)).join(';');
    const ok = [0, s.f, s.f + .001, h, h + .001, 1].map(v => +v.toFixed(4)).join(';');
    o.push(`<rect x="${(s.x - 1.5).toFixed(1)}" y="${top0}" width="3" height="16" rx="1.5" fill="#a8f1ff" filter="url(#glow)" opacity="0">` +
      `<animateTransform attributeName="transform" type="translate" values="0 0;0 0;0 ${(-D).toFixed(1)};0 ${(-D).toFixed(1)}" keyTimes="${kt}" dur="${DUR}s" repeatCount="indefinite"/>` +
      `<animate attributeName="opacity" values="0;0;1;1;0;0" keyTimes="${ok}" dur="${DUR}s" repeatCount="indefinite"/></rect>`);
  }
  o.push(`<g><animateTransform attributeName="transform" type="translate" values="${RX0} 0;${RX1} 0;${RX0} 0" keyTimes="0;.5;1" dur="${DUR}s" repeatCount="indefinite"/>`);
  o.push(`<polygon fill="#e8793a" points="-4,${RY + 16} 0,${RY + 34} 4,${RY + 16}"><animate attributeName="points" values="-4,${RY + 16} 0,${RY + 34} 4,${RY + 16};-4,${RY + 16} 0,${RY + 26} 4,${RY + 16};-4,${RY + 16} 0,${RY + 34} 4,${RY + 16}" dur=".25s" repeatCount="indefinite"/></polygon>`);
  o.push(`<polygon fill="#3b6fd6" points="-7,${RY} -16,${RY + 17} -5,${RY + 14}"/><polygon fill="#3b6fd6" points="7,${RY} 16,${RY + 17} 5,${RY + 14}"/>`);
  o.push(`<path fill="url(#body)" d="M0 ${RY - 22} C9 ${RY - 12} 8 ${RY + 4} 6 ${RY + 16} L-6 ${RY + 16} C-8 ${RY + 4} -9 ${RY - 12} 0 ${RY - 22}Z"/>`);
  o.push(`<circle cx="0" cy="${RY - 5}" r="3.3" fill="#e4efff"/></g>`);
  o.push(`<text x="450" y="${H - 14}" font-size="12" text-anchor="middle" fill="#5f7089">click to fly it yourself →</text>`);
  o.push('</svg>');
  return o.join('\n');
}

function projectsTable(d) {
  const cell = s => String(s || '').replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
  const rows = d.repos.map(r => `| [${cell(r.name)}](${r.url}) | ${cell(r.description) || '—'} | ${cell(r.language) || '—'} |`);
  return ['| Project | What it is | Stack |', '| --- | --- | --- |', ...rows].join('\n');
}

function updateReadme(d) {
  if (!existsSync('README.md')) return;
  const src = readFileSync('README.md', 'utf8');
  const re = /<!-- PROJECTS:START -->[\s\S]*?<!-- PROJECTS:END -->/;
  if (!re.test(src)) { console.log('README has no PROJECTS markers, skipped'); return; }
  writeFileSync('README.md', src.replace(re, () => `<!-- PROJECTS:START -->\n${projectsTable(d)}\n<!-- PROJECTS:END -->`));
}

const data = normalize(await load());
writeFileSync('data.json', JSON.stringify(data));
writeFileSync('readme-banner.svg', banner(data));
updateReadme(data);
console.log(`Updated for ${data.user.login}: ${data.user.contributions} contributions, ${data.repos.length} projects`);
