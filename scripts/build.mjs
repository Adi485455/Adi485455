// Refreshes data.json, prominent GitSkins-style aurora SVG cards (assets/*.svg),
// and README.md from live GitHub GraphQL data. Runs in GitHub Actions (Node 20+, zero deps).
//
// Local test:  GH_TOKEN=<token> GH_USER=Adi485455 node scripts/build.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const LOGIN = process.env.GH_USER || process.env.GITHUB_REPOSITORY_OWNER || 'Adi485455';
const TOKEN = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
const FIXTURE = process.env.GH_FIXTURE;
const TAGLINE = "404: bio not found. Try curl -s aditya/skills. | Backend + AI systems | CSE '27";
const PAGES_URL = `https://${LOGIN.toLowerCase()}.github.io/${LOGIN}/`;
const COLS = 36, ROWS = 7, MAX_PROJECTS = 4;

const QUERY = `
query($login: String!) {
  user(login: $login) {
    login name bio avatarUrl(size: 240)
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
    pinnedItems(first: 6, types: REPOSITORY) {
      nodes {
        ... on Repository {
          name url description stargazerCount pushedAt
          primaryLanguage { name color }
          languages(first: 5, orderBy: { field: SIZE, direction: DESC }) {
            totalSize
            edges { size node { name color } }
          }
        }
      }
    }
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
    headers: { Authorization: `bearer ${TOKEN}`, 'Content-Type': 'application/json', 'User-Agent': 'aurora-profile-builder' },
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
  const seen = new Set();
  for (const p of u.pinnedItems.nodes.slice(0, MAX_PROJECTS)) {
    const r = (p && p.url ? p : (p && byName.get(p.name)));
    if (r && !seen.has(r.name)) { picked.push(r); seen.add(r.name); }
  }
  for (const r of nodes) {
    if (picked.length >= MAX_PROJECTS) break;
    if (!seen.has(r.name)) { picked.push(r); seen.add(r.name); }
  }
  const repos = picked.map(r => {
    const top = r.languages.edges[0];
    const total = r.languages.totalSize || 0;
    return {
      name: r.name, url: r.url, description: r.description || '',
      language: r.primaryLanguage?.name ?? top?.node.name ?? null,
      color: r.primaryLanguage?.color ?? top?.node.color ?? '#4a90e2',
      share: top && total ? Math.round((top.size / total) * 100) : 100,
      stars: r.stargazerCount, pushedAt: r.pushedAt,
    };
  });

  const bytes = new Map();
  for (const r of nodes) for (const e of r.languages.edges) bytes.set(e.node.name, (bytes.get(e.node.name) || 0) + e.size);
  const languages = [...bytes].sort((a, b) => b[1] - a[1]).slice(0, 4).map(x => x[0]);

  return {
    user: {
      login: u.login, name: u.name || u.login, bio: u.bio || TAGLINE,
      avatarUrl: u.avatarUrl || `https://github.com/${u.login}.png?size=240`,
      followers: u.followers.totalCount, repos: u.publicRepos.totalCount,
      stars: nodes.reduce((s, r) => s + r.stargazerCount, 0),
      contributions: cal.totalContributions,
    },
    languages, repos, weeks,
  };
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const trunc = (s, n) => { const t = String(s || ''); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
function ago(iso) {
  if (!iso) return 'recently';
  const d = Math.floor((Date.now() - new Date(iso)) / 864e5);
  if (d < 1) return 'today';
  if (d < 30) return d + 'd ago';
  if (d < 365) return Math.floor(d / 30) + 'mo ago';
  return Math.floor(d / 365) + 'y ago';
}

function auroraDefs(idPrefix) {
  return `<defs>
  <radialGradient id="${idPrefix}b" cx="16%" cy="0%" r="58%"><stop offset="0" stop-color="#3880ff" stop-opacity=".46"/><stop offset="1" stop-color="#3880ff" stop-opacity="0"/></radialGradient>
  <radialGradient id="${idPrefix}g" cx="85%" cy="35%" r="50%"><stop offset="0" stop-color="#22d388" stop-opacity=".26"/><stop offset="1" stop-color="#22d388" stop-opacity="0"/></radialGradient>
  <radialGradient id="${idPrefix}v" cx="55%" cy="105%" r="56%"><stop offset="0" stop-color="#9a58ff" stop-opacity=".38"/><stop offset="1" stop-color="#9a58ff" stop-opacity="0"/></radialGradient>
  <linearGradient id="${idPrefix}edge" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#70b2ff" stop-opacity=".85"/><stop offset=".5" stop-color="#3a63a8" stop-opacity=".45"/><stop offset="1" stop-color="#9a58ff" stop-opacity=".75"/></linearGradient>
  <filter id="${idPrefix}glow"><feGaussianBlur stdDeviation="2.5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
</defs>
<style>
  .mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
  .sans{font-family:"Segoe UI",system-ui,-apple-system,Helvetica,Arial,sans-serif}
</style>`;
}

function auroraFrame(W, H, p) {
  return `
  <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="26" fill="#080e18" stroke="url(#${p}edge)" stroke-width="1.5"/>
  <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="26" fill="url(#${p}b)"/>
  <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="26" fill="url(#${p}g)"/>
  <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="26" fill="url(#${p}v)"/>
  <rect x="18" y="18" width="${W - 36}" height="${H - 36}" rx="18" fill="#060a12" fill-opacity=".84" stroke="#4a80d4" stroke-opacity=".38"/>`;
}

const DOMAINS = ['Agentic AI', 'Machine Learning', 'iOS Development', 'Front-End'];

function heroSvg(d) {
  const W = 900, H = 240, u = d.user;
  let cx = 196;
  const pills = DOMAINS.map(label => {
    const pw = Math.max(92, label.length * 7.8 + 26);
    const svg = `<rect x="${cx}" y="164" width="${pw}" height="32" rx="16" fill="#0a111d" stroke="#3d6cb8"/><text x="${cx + pw / 2}" y="184" class="sans" font-size="12.5" font-weight="700" fill="#f1f5f9" text-anchor="middle">${esc(label)}</text>`;
    cx += pw + 9;
    return svg;
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(u.name)} profile">
${auroraDefs('h')}
${auroraFrame(W, H, 'h')}
  <defs><clipPath id="avc"><circle cx="108" cy="120" r="51"/></clipPath></defs>
  <circle cx="108" cy="120" r="56" fill="#0b111c" stroke="#5ba4ff" stroke-width="3" filter="url(#hglow)"/>
  ${u.avatarDataUri
    ? `<image href="${u.avatarDataUri}" x="57" y="69" width="102" height="102" preserveAspectRatio="xMidYMid slice" clip-path="url(#avc)"/>`
    : `<g clip-path="url(#avc)"><g transform="translate(57,69) scale(1.46)"><rect width="70" height="70" fill="#f6f4ee"/><g fill="#d4a95a"><rect x="10" y="12" width="12" height="12"/><rect x="48" y="12" width="12" height="12"/><rect x="22" y="24" width="12" height="12"/><rect x="34" y="24" width="14" height="12"/><rect x="10" y="36" width="12" height="12"/><rect x="28" y="36" width="14" height="14"/><rect x="48" y="36" width="12" height="12"/><rect x="22" y="48" width="12" height="12"/><rect x="42" y="50" width="18" height="10"/></g></g></g>`}
  <text x="196" y="68" class="mono" font-size="12" font-weight="700" letter-spacing="4" fill="#8ba2c2">@${esc(u.login.toLowerCase())}</text>
  <path d="M325 65 Q400 50 475 68" fill="none" stroke="#5ba4ff" stroke-opacity=".5" stroke-width="1.5"/>
  <text x="196" y="114" class="sans" font-size="40" font-weight="700" letter-spacing="-1.2" fill="#ffffff">${esc(u.name)}</text>
  <text x="196" y="142" class="sans" font-size="14" fill="#c4d1e3">${esc(trunc(u.bio, 72))}</text>
  ${pills}
  <rect x="706" y="66" width="150" height="108" rx="18" fill="#091a16" fill-opacity=".85" stroke="#4ade80" stroke-opacity=".45"/>
  <circle cx="732" cy="96" r="4" fill="#4ade80" filter="url(#hglow)"/>
  <text x="744" y="100" class="mono" font-size="10.5" font-weight="700" letter-spacing="1.6" fill="#4ade80">OPEN TO ROLES</text>
  <text x="781" y="132" class="sans" font-size="24" font-weight="700" fill="#ffffff" text-anchor="middle">SWE · AI</text>
  <text x="781" y="154" class="mono" font-size="11" fill="#9db0ca" text-anchor="middle">CSE '27 · Pune</text>
</svg>`;
}

function projectsSvg(d) {
  const W = 900, H = 430;
  const cards = d.repos.slice(0, 4).map((r, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = 42 + col * 416, y = 96 + row * 154, cw = 400, ch = 138;
    const pct = Math.max(0, Math.min(100, r.share ?? 100));
    const dash = 175.93, off = (dash * (1 - pct / 100)).toFixed(1);
    const ringCol = r.color || '#4a90e2';
    return `<g transform="translate(${x},${y})">
      <rect width="${cw}" height="${ch}" rx="14" fill="#080d16" stroke="#3a66ab" stroke-opacity=".6"/>
      <rect width="${cw}" height="30" rx="14" fill="#0d1626"/>
      <rect y="16" width="${cw}" height="14" fill="#0d1626"/>
      <line x1="0" y1="30" x2="${cw}" y2="30" stroke="#3a66ab" stroke-opacity=".35"/>
      <text x="14" y="19" class="mono" font-size="11" fill="#9eb3cf">• ${esc(trunc(r.name, 34))}</text>
      <circle cx="${cw - 16}" cy="15" r="4.5" fill="#5a6678"/>
      <text x="16" y="58" class="mono" font-size="15" font-weight="700" fill="#ffffff">${esc(trunc(r.name, 25))}<tspan fill="#5ba4ff">_</tspan></text>
      <text x="16" y="78" class="mono" font-size="11.5" fill="#9fb0c6">${esc(trunc(r.description || 'No description yet.', 40))}</text>
      <rect x="16" y="92" width="${Math.max(60, (r.language || 'Code').length * 7.5 + 22)}" height="22" rx="11" fill="#11223d" stroke="#3b6ab5"/>
      <text x="27" y="107" class="mono" font-size="11" fill="#84b8ff">${esc(r.language || 'Code')}</text>
      <text x="16" y="128" class="mono" font-size="11" fill="#8294ad"><tspan fill="#ff7a45">★</tspan> ${r.stars}  updated ${esc(ago(r.pushedAt))}</text>
      <g transform="translate(${cw - 52},82)">
        <circle r="28" fill="none" stroke="#1e2d45" stroke-width="7"/>
        <circle r="28" fill="none" stroke="${esc(ringCol)}" stroke-width="7" stroke-dasharray="${dash}" stroke-dashoffset="${off}" transform="rotate(-90)" filter="url(#pglow)"/>
        <text y="5" class="mono" font-size="12" font-weight="700" fill="#ffffff" text-anchor="middle">${pct}%</text>
      </g>
    </g>`;
  }).join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Featured Projects">
${auroraDefs('p')}
${auroraFrame(W, H, 'p')}
  <text x="42" y="60" class="mono" font-size="15" font-weight="700" letter-spacing="3" fill="#5ba4ff" filter="url(#pglow)">PINNED.PROJECTS</text>
  <text x="220" y="60" class="mono" font-size="13" fill="#7c8ea8">./projects.sh --pinned</text>
  <text x="858" y="60" class="mono" font-size="13" fill="#9db0ca" text-anchor="end">${d.repos.length} pinned</text>
  <line x1="42" y1="74" x2="858" y2="74" stroke="#5ba4ff" stroke-opacity=".45" stroke-width="1.5"/>
  ${cards}
</svg>`;
}

function gameBannerSvg(d) {
  const W = 900, H = 360, P = 22.5, S = 17, X0 = 45, Y0 = 76, DUR = 16;
  const RX0 = 78, RX1 = 822, RY = 286, NOSE = RY - 22, DD = 0.032;
  const COLORS = ['#111822', '#17492b', '#267c40', '#3ec45a', '#7cf288'];
  const weeks = d.weeks.slice(-COLS), pad = COLS - weeks.length;
  const lvl = (c, k) => weeks[c - pad]?.[k]?.l ?? 0;
  const tri = f => (f <= 0.5 ? 2 * f : 2 - 2 * f);
  let seed = 485455;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;

  const shots = [], used = new Set(), N = 16;
  for (let i = 0; i < N; i++) {
    const f = 0.03 + i * (0.86 / (N - 1));
    const x = RX0 + (RX1 - RX0) * tri(f);
    const c = Math.max(0, Math.min(COLS - 1, Math.round((x - X0 - S / 2) / P)));
    let hit = null;
    for (let k = ROWS - 1; k >= 0; k--) {
      if (lvl(c, k) && !used.has(c + ',' + k)) { hit = k; used.add(c + ',' + k); break; }
    }
    shots.push({ f, x, c, hit });
  }
  const hitMap = new Map(shots.filter(s => s.hit !== null).map(s => [s.c + ',' + s.hit, s]));

  const o = [];
  o.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Interactive Contribution Arcade. Click to play.">`);
  o.push(auroraDefs('a'));
  o.push(`<defs><linearGradient id="rbody" x1="0" x2="1"><stop offset="0" stop-color="#7cc0ff"/><stop offset="1" stop-color="#2563eb"/></linearGradient></defs>`);
  o.push(auroraFrame(W, H, 'a'));
  o.push(`<text x="45" y="54" class="mono" font-size="14" font-weight="700" letter-spacing="3" fill="#5ba4ff" filter="url(#aglow)">CONTRIBUTIONS.ARCADE</text>`);
  o.push(`<text x="295" y="54" class="mono" font-size="12" fill="#7c8ea8">./fly.sh --arcade</text>`);
  o.push(`<rect x="650" y="34" width="206" height="28" rx="14" fill="#16356b" stroke="#70b2ff"/><text x="753" y="52" class="mono" font-size="11.5" font-weight="700" fill="#ffffff" text-anchor="middle">PLAY INTERACTIVE GAME →</text>`);

  for (let i = 0; i < 45; i++) {
    const x = 28 + rnd() * 844, y = 72 + rnd() * 250, b = (1 + rnd() * 1.1).toFixed(1), dur = (2 + rnd() * 2.5).toFixed(1);
    o.push(`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${b}" height="${b}" fill="#a8cbff"><animate attributeName="opacity" values=".15;.65;.15" dur="${dur}s" repeatCount="indefinite"/></rect>`);
  }

  for (let c = 0; c < COLS; c++) for (let k = 0; k < ROWS; k++) {
    const x = X0 + c * P, y = Y0 + k * P, l = lvl(c, k);
    const base = `<rect x="${x.toFixed(1)}" y="${y}" width="${S}" height="${S}" rx="4" fill="${COLORS[l]}"`;
    const s = hitMap.get(c + ',' + k);
    if (s) {
      const h = s.f + DD;
      const kt = [0, h, h + 0.002, h + 0.1, h + 0.13, 1].map(v => +Math.min(1, v).toFixed(4)).join(';');
      o.push(`${base}><animate attributeName="opacity" values="1;1;0;0;1;1" keyTimes="${kt}" dur="${DUR}s" repeatCount="indefinite"/></rect>`);
    } else o.push(base + '/>');
    if (l >= 3) o.push(`<rect x="${(x + S / 2 - 1.5).toFixed(1)}" y="${(y + S / 2 - 1.5).toFixed(1)}" width="3" height="3" fill="#e6ffeb" opacity=".75"/>`);
  }

  let rings = 0;
  for (let c = 0; c < COLS && rings < 8; c++) for (let k = 0; k < ROWS && rings < 8; k++) {
    if (lvl(c, k) === 4) {
      rings++;
      o.push(`<circle cx="${(X0 + c * P + S / 2).toFixed(1)}" cy="${(Y0 + k * P + S / 2).toFixed(1)}" r="13" fill="none" stroke="#4ade80" stroke-width="1.8" filter="url(#aglow)"><animate attributeName="opacity" values=".3;.85;.3" dur="${(1.8 + (c % 3) * 0.5).toFixed(1)}s" repeatCount="indefinite"/></circle>`);
    }
  }

  for (const s of shots) {
    const yEnd = s.hit !== null ? Y0 + s.hit * P + S : Y0 - 6;
    const top0 = NOSE - 14, D = top0 - yEnd, h = Math.min(0.99, s.f + DD);
    const kt = [0, s.f, h, 1].map(v => +v.toFixed(4)).join(';');
    const ok = [0, s.f, Math.min(0.995, s.f + 0.001), h, Math.min(0.999, h + 0.001), 1].map(v => +v.toFixed(4)).join(';');
    o.push(`<rect x="${(s.x - 1.6).toFixed(1)}" y="${top0}" width="3.2" height="16" rx="1.6" fill="#7cf2ff" filter="url(#aglow)" opacity="0"><animateTransform attributeName="transform" type="translate" values="0 0;0 0;0 ${(-D).toFixed(1)};0 ${(-D).toFixed(1)}" keyTimes="${kt}" dur="${DUR}s" repeatCount="indefinite"/><animate attributeName="opacity" values="0;0;1;1;0;0" keyTimes="${ok}" dur="${DUR}s" repeatCount="indefinite"/></rect>`);
  }

  o.push(`<g><animateTransform attributeName="transform" type="translate" values="${RX0} 0;${RX1} 0;${RX0} 0" keyTimes="0;.5;1" dur="${DUR}s" repeatCount="indefinite"/>`);
  o.push(`<polygon fill="#ff6b35" points="-5,${RY + 15} 0,${RY + 34} 5,${RY + 15}"><animate attributeName="points" values="-5,${RY + 15} 0,${RY + 34} 5,${RY + 15};-5,${RY + 15} 0,${RY + 25} 5,${RY + 15};-5,${RY + 15} 0,${RY + 34} 5,${RY + 15}" dur=".22s" repeatCount="indefinite"/></polygon>`);
  o.push(`<polygon fill="#3b82f6" points="-7,${RY} -17,${RY + 17} -5,${RY + 14}"/><polygon fill="#3b82f6" points="7,${RY} 17,${RY + 17} 5,${RY + 14}"/>`);
  o.push(`<path fill="url(#rbody)" d="M0 ${RY - 22} C9 ${RY - 12} 8 ${RY + 4} 6 ${RY + 16} L-6 ${RY + 16} C-8 ${RY + 4} -9 ${RY - 12} 0 ${RY - 22}Z" filter="url(#aglow)"/>`);
  o.push(`<circle cx="0" cy="${RY - 5}" r="3.4" fill="#e8f3ff"/></g>`);
  o.push('</svg>');
  return o.join('\n');
}

function statsSvg(d) {
  const W = 900, H = 320, u = d.user;
  const items = [
    { kicker: 'INDUSTRY EXPERIENCE', badge: '2026 · Pune', title: 'SWE Intern · BrewApps LLC', desc: 'Real-time ingestion, 3rd-party APIs &amp; AI workflows', col: '#5ba4ff' },
    { kicker: 'CORE SPECIALTY', badge: 'Agentic AI', title: 'LLM Infrastructure &amp; Agents', desc: 'Cognitive memory, FastAPI gateways &amp; Graph RAG', col: '#38e2f8' },
    { kicker: 'MOBILE &amp; VISION', badge: '~60 FPS CoreML', title: 'iOS &amp; Edge Machine Learning', desc: 'YOLOv8 + ARKit obstacle detection &amp; PyTorch models', col: '#b17aff' },
    { kicker: 'ENGINEERING SIGNAL', badge: `${u.contributions}+ Commits`, title: '150+ LeetCode &amp; Full-Stack', desc: `Systems fundamentals, Front-End &amp; ${u.repos} public repos`, col: '#4ade80' },
  ];
  const cards = items.map((it, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = 42 + col * 416, y = 98 + row * 102, cw = 400, ch = 88;
    return `<g transform="translate(${x},${y})">
      <rect width="${cw}" height="${ch}" rx="14" fill="#080d16" stroke="${it.col}" stroke-opacity=".45"/>
      <text x="18" y="25" class="mono" font-size="10.5" font-weight="700" letter-spacing="1.8" fill="${it.col}">${it.kicker}</text>
      <text x="${cw - 18}" y="25" class="mono" font-size="10.5" fill="#9db0ca" text-anchor="end">${it.badge}</text>
      <text x="18" y="51" class="sans" font-size="16.5" font-weight="700" fill="#ffffff">${it.title}</text>
      <text x="18" y="72" class="mono" font-size="11.5" fill="#a8b8ce">${it.desc}</text>
    </g>`;
  }).join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Engineering Snapshot for Recruiters">
${auroraDefs('s')}
${auroraFrame(W, H, 's')}
  <text x="42" y="58" class="mono" font-size="14" font-weight="700" letter-spacing="3" fill="#5ba4ff" filter="url(#sglow)">RECRUITER.BRIEF</text>
  <text x="235" y="58" class="mono" font-size="12" fill="#7c8ea8">./impact.sh --highlights</text>
  <text x="858" y="58" class="mono" font-size="12" fill="#4ade80" text-anchor="end">Portfolio · Email · GitHub</text>
  <line x1="42" y1="74" x2="858" y2="74" stroke="#5ba4ff" stroke-opacity=".45" stroke-width="1.5"/>
  ${cards}
</svg>`;
}

function buildReadme(d) {
  return `<div align="center">

<a href="${PAGES_URL}">
  <img src="./assets/hero-card.svg" alt="${esc(d.user.name)} GitHub Profile" width="100%">
</a>

<br/>

<a href="${PAGES_URL}">
  <img src="./assets/projects-card.svg" alt="Featured Projects" width="100%">
</a>

<br/>

<!-- GitHub blocks JavaScript inside README.md, so this animated SVG previews the arcade and clicks straight into the playable game -->
<a href="${PAGES_URL}">
  <img src="./assets/game-banner.svg" alt="Click to play the interactive Commit Invaders game" width="100%">
</a>

<br/>

<a href="https://aditya-portfolio-swart.vercel.app">
  <img src="./assets/stats-card.svg" alt="Engineering Snapshot — Open Portfolio" width="100%">
</a>

</div>
`;
}

async function fetchAvatarDataUri(url) {
  if (!url || FIXTURE) return null;
  try {
    const r = await fetch(url, { headers: { 'User-Agent': 'aurora-profile-builder' } });
    if (!r.ok) return null;
    const mime = (r.headers.get('content-type') || 'image/png').split(';')[0];
    const b64 = Buffer.from(await r.arrayBuffer()).toString('base64');
    return `data:${mime};base64,${b64}`;
  } catch { return null; }
}

mkdirSync('assets', { recursive: true });
const data = normalize(await load());
data.user.avatarDataUri = await fetchAvatarDataUri(data.user.avatarUrl);
writeFileSync('data.json', JSON.stringify(data));
writeFileSync('assets/hero-card.svg', heroSvg(data));
writeFileSync('assets/projects-card.svg', projectsSvg(data));
writeFileSync('assets/game-banner.svg', gameBannerSvg(data));
writeFileSync('assets/stats-card.svg', statsSvg(data));
writeFileSync('README.md', buildReadme(data));
console.log(`Updated Aurora profile for ${data.user.login}: ${data.user.contributions} contributions, ${data.repos.length} projects`);
