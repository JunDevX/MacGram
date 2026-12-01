import fs from 'node:fs';

const OWNER = 'JunDevX';
const REPO = 'MacGram';
const TOKEN = process.env.GITHUB_TOKEN;

const headers = {
  'User-Agent': 'CS2-Repo-Card',
  'Accept': 'application/vnd.github+json',
  ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
};

async function fetchJson(url) {
  const res = await fetch(url, { headers });
  if (!res.ok) return null;
  return res.json();
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function formatNum(n) {
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

async function main() {
  const repo = await fetchJson(`https://github.com{OWNER}/${REPO}`);
  if (!repo) throw new Error('Не удалось получить данные репозитория');

  const releases = await fetchJson(`https://github.com{OWNER}/${REPO}/releases/latest`);
  const tags = await fetchJson(`https://github.com{OWNER}/${REPO}/tags`);

  const stars = repo.stargazers_count ?? 0;
  const forks = repo.forks_count ?? 0;
  const issues = repo.open_issues_count ?? 0;
  const sizeKb = repo.size ?? 0;
  const license = repo.license?.spdx_id || 'MIT';
  const description = (repo.description || 'Lightweight Native Telegram Client for macOS')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  const version =
    releases?.tag_name ||
    (Array.isArray(tags) && tags[0]?.name) ||
    'DEV BUILD';

  const pushedDate = repo.pushed_at ? repo.pushed_at.slice(0, 10) : 'LIVE';

  // Расчёт координат радара (от 18 до 78 px от центра)
  const rStars = clamp(24 + Math.log10(stars + 1) * 26, 22, 78);
  const rActivity = 74; // обновляется при пуше -> высокая активность
  const rForks = clamp(22 + Math.log10(forks + 1) * 30, 20, 78);
  const rIssues = clamp(72 - issues * 4, 22, 76);
  const rSize = clamp(25 + Math.log10(sizeKb + 10) * 14, 24, 78);
  const rTrust = repo.has_issues && repo.license ? 72 : 55;

  // Углы для 6 осей: -90°, -30°, 30°, 90°, 150°, 210°
  const angles = [-90, -30, 30, 90, 150, 210].map((deg) => (deg * Math.PI) / 180);
  const radii = [rStars, rActivity, rForks, rIssues, rSize, rTrust];

  const points = radii.map((r, i) => ({
    x: +(Math.cos(angles[i]) * r).toFixed(1),
    y: +(Math.sin(angles[i]) * r).toFixed(1),
  }));

  const polygonStr = points.map((p) => `${p.x},${p.y}`).join(' ');

  const svg = `<svg width="680" height="320" viewBox="0 0 680 320" fill="none" xmlns="http://w3.org">
  <style>
    @keyframes fadeSlideUp {
      0% { opacity: 0; transform: translateY(10px); }
      100% { opacity: 1; transform: translateY(0); }
    }
    @keyframes radarExpand {
      0% { opacity: 0; transform: scale(0.15); }
      70% { opacity: 1; transform: scale(1.04); }
      100% { opacity: 1; transform: scale(1); }
    }
    @keyframes pulseDot {
      0%, 100% { opacity: 1; r: 3.5; }
      50% { opacity: 0.55; r: 5; }
    }
    @keyframes scanLine {
      0% { transform: translateY(-90px); opacity: 0; }
      20% { opacity: 0.7; }
      80% { opacity: 0.7; }
      100% { transform: translateY(90px); opacity: 0; }
    }
    @keyframes liveBlink {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.25; }
    }

    .radar-poly {
      transform-origin: 0px 0px;
      animation: radarExpand 0.95s cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }
    .radar-dot {
      animation: pulseDot 2.4s ease-in-out infinite;
    }
    .scanner {
      animation: scanLine 3.6s linear infinite;
    }
    .live-indicator {
      animation: liveBlink 1.6s ease-in-out infinite;
    }
    .stagger-1 { opacity: 0; animation: fadeSlideUp 0.5s ease-out 0.1s forwards; }
    .stagger-2 { opacity: 0; animation: fadeSlideUp 0.5s ease-out 0.22s forwards; }
    .stagger-3 { opacity: 0; animation: fadeSlideUp 0.5s ease-out 0.34s forwards; }
    .stagger-4 { opacity: 0; animation: fadeSlideUp 0.5s ease-out 0.46s forwards; }
    .stagger-5 { opacity: 0; animation: fadeSlideUp 0.5s ease-out 0.58s forwards; }
  </style>

  <defs>
    <linearGradient id="cs2Bg" x1="0" y1="0" x2="680" y2="320" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#121821"/>
      <stop offset="55%" stop-color="#1A2330"/>
      <stop offset="100%" stop-color="#0E131A"/>
    </linearGradient>

    <linearGradient id="radarFill" x1="0" y1="-80" x2="0" y2="80" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#DE9B35" stop-opacity="0.5"/>
      <stop offset="100%" stop-color="#DE9B35" stop-opacity="0.12"/>
    </linearGradient>

    <linearGradient id="scanGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#DE9B35" stop-opacity="0"/>
      <stop offset="50%" stop-color="#DE9B35" stop-opacity="0.65"/>
      <stop offset="100%" stop-color="#DE9B35" stop-opacity="0"/>
    </linearGradient>

    <pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse">
      <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#FFFFFF" stroke-opacity="0.03" stroke-width="1"/>
    </pattern>

    <clipPath id="radarClip">
      <polygon points="0,-82 71,-41 71,41 0,82 -71,41 -71,-41"/>
    </clipPath>

    <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="2.5" result="blur"/>
      <feComposite in="SourceGraphic" in2="blur" operator="over"/>
    </filter>
  </defs>

  <!-- Корпус карточки CS2 -->
  <path d="M 12 0 H 668 L 680 12 V 308 L 668 320 H 12 L 0 308 V 12 Z" fill="url(#cs2Bg)"/>
  <path d="M 12 0 H 668 L 680 12 V 308 L 668 320 H 12 L 0 308 V 12 Z" fill="url(#grid)"/>
  <path d="M 12 0.5 H 667.8 L 679.5 12.2 V 307.8 L 667.8 319.5 H 12.2 L 0.5 307.8 V 12.2 Z" stroke="#2D3848" stroke-width="1"/>

  <!-- Верхняя акцентная полоса -->
  <rect x="24" y="0" width="140" height="3" fill="#DE9B35"/>
  <rect x="170" y="0" width="28" height="3" fill="#DE9B35" fill-opacity="0.4"/>

  <!-- Уголки HUD -->
  <path d="M 14 24 V 14 H 24" stroke="#DE9B35" stroke-width="1.5"/>
  <path d="M 666 24 V 14 H 656" stroke="#DE9B35" stroke-width="1.5"/>
  <path d="M 14 296 V 306 H 24" stroke="#5D6B7E" stroke-width="1.5"/>
  <path d="M 666 296 V 306 H 656" stroke="#5D6B7E" stroke-width="1.5"/>

  <!-- ЛЕВАЯ ЧАСТЬ: ЖИВОЙ РАДАР -->
  <g transform="translate(155, 165)">
    <polygon points="0,-82 71,-41 71,41 0,82 -71,41 -71,-41" fill="#0D1219" fill-opacity="0.65" stroke="#364356" stroke-width="1.2"/>
    <polygon points="0,-54 47,-27 47,27 0,54 -47,27 -47,-27" fill="none" stroke="#2A3545" stroke-width="1" stroke-dasharray="3 3"/>
    <polygon points="0,-27 23,-13.5 23,13.5 0,27 -23,13.5 -23,-13.5" fill="none" stroke="#2A3545" stroke-width="1"/>

    <line x1="0" y1="-82" x2="0" y2="82" stroke="#2A3545" stroke-width="1"/>
    <line x1="-71" y1="-41" x2="71" y2="41" stroke="#2A3545" stroke-width="1"/>
    <line x1="-71" y1="41" x2="71" y2="-41" stroke="#2A3545" stroke-width="1"/>

    <!-- Сканирующий луч внутри радара -->
    <g clip-path="url(#radarClip)">
      <rect class="scanner" x="-80" y="-2" width="160" height="3" fill="url(#scanGrad)"/>
    </g>

    <!-- Анимированный полигон данных -->
    <g class="radar-poly">
      <polygon points="${polygonStr}" fill="url(#radarFill)" stroke="#DE9B35" stroke-width="2.2"/>
      ${points.map((p) => `<circle class="radar-dot" cx="${p.x}" cy="${p.y}" r="3.5" fill="#DE9B35"/>`).join('\n      ')}
    </g>

    <!-- Подписи осей -->
    <text x="0" y="-92" text-anchor="middle" fill="#AEB9C8" font-family="'Segoe UI', Roboto, Arial, sans-serif" font-size="10" font-weight="700" letter-spacing="0.8">STARS</text>
    <text x="80" y="-42" text-anchor="start" fill="#AEB9C8" font-family="'Segoe UI', Roboto, Arial, sans-serif" font-size="10" font-weight="700" letter-spacing="0.8">PUSH</text>
    <text x="80" y="47" text-anchor="start" fill="#AEB9C8" font-family="'Segoe UI', Roboto, Arial, sans-serif" font-size="10" font-weight="700" letter-spacing="0.8">FORKS</text>
    <text x="0" y="99" text-anchor="middle" fill="#AEB9C8" font-family="'Segoe UI', Roboto, Arial, sans-serif" font-size="10" font-weight="700" letter-spacing="0.8">STABILITY</text>
    <text x="-80" y="47" text-anchor="end" fill="#AEB9C8" font-family="'Segoe UI', Roboto, Arial, sans-serif" font-size="10" font-weight="700" letter-spacing="0.8">SIZE</text>
    <text x="-80" y="-42" text-anchor="end" fill="#AEB9C8" font-family="'Segoe UI', Roboto, Arial, sans-serif" font-size="10" font-weight="700" letter-spacing="0.8">TRUST</text>
  </g>

  <line x1="312" y1="32" x2="312" y2="288" stroke="#283342" stroke-width="1"/>

  <!-- ПРАВАЯ ЧАСТЬ: ДИНАМИЧЕСКИЕ ДАННЫЕ -->
  <g transform="translate(334, 34)">
    <!-- Статус LIVE -->
    <g class="stagger-1">
      <rect x="0" y="0" width="144" height="20" rx="2" fill="#DE9B35" fill-opacity="0.16" stroke="#DE9B35" stroke-opacity="0.5" stroke-width="1"/>
      <circle class="live-indicator" cx="12" cy="10" r="3.5" fill="#4ADE80"/>
      <text x="22" y="13.5" fill="#DE9B35" font-family="'Segoe UI', Roboto, Arial, sans-serif" font-size="10" font-weight="800" letter-spacing="1.1">LIVE // TAURI 2</text>

      <!-- Актуальная версия релиза -->
      <g transform="translate(216, -2)">
        <rect x="0" y="0" width="106" height="24" rx="2" fill="#232D3B" stroke="#3B495E" stroke-width="1"/>
        <polygon points="0,0 10,0 4,24 0,24" fill="#DE9B35"/>
        <text x="57" y="16" text-anchor="middle" fill="#FFFFFF" font-family="'Segoe UI', Roboto, Arial, sans-serif" font-size="11.5" font-weight="800" letter-spacing="0.4">${version}</text>
      </g>
    </g>

    <!-- Логотип + Имя -->
    <g class="stagger-2" transform="translate(0, 34)">
      <rect x="0" y="0" width="54" height="54" rx="4" fill="#10161F" stroke="#DE9B35" stroke-width="1.5"/>
      <path d="M13 27L41 15L34 40L26 31L13 27Z" fill="#DE9B35"/>
      <path d="M26 31L41 15L22 29L26 31Z" fill="#FFF3D6"/>
      `;
fs.writeFileSync('cs2-stats-card.svg', svg, 'utf8');
console.log('cs2-stats-card.svg успешно обновлён');
}
main();


---

### Шаг 2. Создай GitHub Action `.github/workflows/update-cs2-card.yml`

Этот workflow автоматически запускается при каждом пуше, выходе нового релиза, получении новой звезды (`watch`) или каждые 6 часов, перегенерирует карточку и пушит её в корень репозитория:

```yaml
name: Update CS2 Stats Card

on:
  push:
    branches: [main, master]
    paths-ignore:
      - 'cs2-stats-card.svg'
  release:
    types: [published, edited]
  watch:
    types: [started]
  schedule:
    - cron: '0 */6 * * *'
  workflow_dispatch:

permissions:
  contents: write

jobs:
  build-card:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '20'

      - name: Generate live CS2 SVG card
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
        run: node .github/scripts/update-cs2-card.mjs

      - name: Commit updated SVG
        run: |
          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
          git add cs2-stats-card.svg
          git diff --staged --quiet || git commit -m "chore: update live CS2 stats card"
          git push
