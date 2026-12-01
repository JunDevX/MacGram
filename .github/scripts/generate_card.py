import os
import math
import urllib.request
import json
from datetime import datetime

REPO = os.getenv("GITHUB_REPOSITORY", "JunDevX/MacGram")
TOKEN = os.getenv("GITHUB_TOKEN", "")

def fetch_repo_data(repo):
    url = f"https://api.github.com/repos/{repo}"
    req = urllib.request.Request(url)
    req.add_header("User-Agent", "CS2-Repo-Card-Generator")
    if TOKEN:
        req.add_header("Authorization", f"Bearer {TOKEN}")
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            return json.loads(resp.read().decode())
    except Exception:
        # Фолбэк, если запуск локальный без сети
        return {
            "full_name": repo,
            "description": "MacGram — Telegram client & utilities",
            "stargazers_count": 42,
            "forks_count": 7,
            "open_issues_count": 2,
            "size": 1450,
            "language": "Swift",
            "license": {"spdx_id": "MIT"},
            "created_at": "2025-05-10T12:00:00Z",
            "pushed_at": datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ"),
            "html_url": f"https://github.com/{repo}"
        }

def format_num(n):
    if n >= 1000:
        return f"{n/1000:.1f}k"
    return str(n)

def calc_radar_points(cx, cy, r, values):
    # 6 осей: Stars, Activity, Forks, Stability (Low Issues), Size, Trust
    angles = [-90, -30, 30, 90, 150, 210]
    pts = []
    for angle, val in zip(angles, values):
        rad = math.radians(angle)
        dist = r * max(0.18, min(1.0, val))
        x = cx + dist * math.cos(rad)
        y = cy + dist * math.sin(rad)
        pts.append(f"{x:.1f},{y:.1f}")
    return " ".join(pts)

def build_svg(data):
    full_name = data.get("full_name", REPO)
    owner, name = full_name.split("/") if "/" in full_name else ("JunDevX", "MacGram")
    desc = (data.get("description") or "Tactical Repository Telemetry // CS2 Edition")[:56]
    stars = data.get("stargazers_count", 0)
    forks = data.get("forks_count", 0)
    issues = data.get("open_issues_count", 0)
    size_kb = data.get("size", 500)
    lang = data.get("language") or "Code"
    lic = (data.get("license") or {}).get("spdx_id") or "NO LICENSE"
    created = (data.get("created_at") or "2026-01-01")[:10]

    # Расчёт метрик для CS2 Radar (от 0.0 до 1.0)
    s_stars = min(1.0, math.log10(stars + 1) / 3.0 + 0.35)
    s_activity = 0.88
    s_forks = min(1.0, math.log10(forks + 1) / 2.5 + 0.30)
    s_stability = max(0.35, 1.0 - (issues / 50.0))
    s_size = min(1.0, math.log10(size_kb + 1) / 4.5 + 0.30)
    s_trust = 0.82 if lic != "NO LICENSE" else 0.60

    # Условный Premier Rating на основе активности и звёзд
    cs_rating = 12450 + stars * 115 + forks * 240
    rating_str = f"{cs_rating:,}".replace(",", " ")

    cx, cy, r = 135, 152, 74
    poly_main = calc_radar_points(cx, cy, r, [s_stars, s_activity, s_forks, s_stability, s_size, s_trust])
    poly_grid_100 = calc_radar_points(cx, cy, r, [1]*6)
    poly_grid_66 = calc_radar_points(cx, cy, r * 0.66, [1]*6)
    poly_grid_33 = calc_radar_points(cx, cy, r * 0.33, [1]*6)

    svg = f'''<svg width="720" height="290" viewBox="0 0 720 290" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <!-- Градиент фона в стиле CS2 Panorama UI -->
    <linearGradient id="bgGrad" x1="0" y1="0" x2="720" y2="290" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#14181E"/>
      <stop offset="55%" stop-color="#0E1116"/>
      <stop offset="100%" stop-color="#191410"/>
    </linearGradient>

    <!-- Фирменный оранжевый градиент CS2 -->
    <linearGradient id="csOrange" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#FF8C24"/>
      <stop offset="100%" stop-color="#D95B12"/>
    </linearGradient>

    <!-- Заливка радара -->
    <linearGradient id="radarFill" x1="60" y1="75" x2="210" y2="225" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#FF8C24" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="#DE6B1C" stop-opacity="0.12"/>
    </linearGradient>

    <!-- Свечение -->
    <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="3" result="blur"/>
      <feComposite in="SourceGraphic" in2="blur" operator="over"/>
    </filter>

    <!-- Сетка на фоне -->
    <pattern id="tacticalGrid" width="24" height="24" patternUnits="userSpaceOnUse">
      <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#FFFFFF" stroke-opacity="0.025" stroke-width="1"/>
    </pattern>

    <style>
      .font-title {{ font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, Helvetica, Arial, sans-serif; font-weight: 800; letter-spacing: 0.5px; }}
      .font-mono {{ font-family: 'Consolas', 'SFMono-Regular', Menlo, Monaco, monospace; font-weight: 700; }}
      .font-ui {{ font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, Helvetica, Arial, sans-serif; font-weight: 600; }}
      .radar-label {{ font-family: 'Consolas', monospace; font-size: 10px; fill: #8E98A8; font-weight: 700; letter-spacing: 0.6px; }}

      @keyframes fadeSlideIn {{
        0% {{ opacity: 0; transform: translateY(10px); }}
        100% {{ opacity: 1; transform: translateY(0); }}
      }}
      @keyframes radarPop {{
        0% {{ opacity: 0; transform: scale(0.2); }}
        70% {{ opacity: 1; transform: scale(1.06); }}
        100% {{ opacity: 1; transform: scale(1); }}
      }}
      @keyframes sweepRotate {{
        0% {{ transform: rotate(0deg); }}
        100% {{ transform: rotate(360deg); }}
      }}
      @keyframes pulseDot {{
        0%, 100% {{ opacity: 1; }}
        50% {{ opacity: 0.35; }}
      }}

      .anim-1 {{ animation: fadeSlideIn 0.55s cubic-bezier(0.16, 1, 0.3, 1) forwards; }}
      .anim-2 {{ opacity: 0; animation: fadeSlideIn 0.55s cubic-bezier(0.16, 1, 0.3, 1) 0.12s forwards; }}
      .anim-3 {{ opacity: 0; animation: fadeSlideIn 0.55s cubic-bezier(0.16, 1, 0.3, 1) 0.24s forwards; }}
      .anim-4 {{ opacity: 0; animation: fadeSlideIn 0.55s cubic-bezier(0.16, 1, 0.3, 1) 0.36s forwards; }}
      .radar-poly {{
        transform-origin: {cx}px {cy}px;
        animation: radarPop 0.85s cubic-bezier(0.22, 1, 0.36, 1) 0.2s backwards;
      }}
      .radar-sweep {{
        transform-origin: {cx}px {cy}px;
        animation: sweepRotate 7s linear infinite;
      }}
      .live-dot {{
        animation: pulseDot 1.8s ease-in-out infinite;
      }}
    </style>
  </defs>

  <!-- Основная подложка со скошенными углами CS2 -->
  <rect x="2" y="2" width="716" height="286" rx="10" fill="url(#bgGrad)" stroke="#2A313D" stroke-width="1.5"/>
  <rect x="2" y="2" width="716" height="286" rx="10" fill="url(#tacticalGrid)"/>

  <!-- Верхняя оранжевая тактическая полоса CS2 -->
  <path d="M 12 2 L 240 2 L 226 7 L 12 7 Z" fill="url(#csOrange)"/>
  <path d="M 620 2 L 708 2 L 708 7 L 634 7 Z" fill="#DE6B1C" opacity="0.6"/>

  <!-- Угловые тактические засечки -->
  <path d="M 14 26 L 14 14 L 26 14" stroke="#DE6B1C" stroke-width="2" fill="none"/>
  <path d="M 706 264 L 706 276 L 694 276" stroke="#DE6B1C" stroke-width="2" fill="none"/>

  <!-- ================= ЛЕВАЯ ЗОНА: ТАКТИЧЕСКИЙ РАДАР CS2 ================= -->
  <g class="anim-1">
    <!-- Заголовок секции радара -->
    <circle cx="32" cy="28" r="4" fill="#DE6B1C" class="live-dot"/>
    <text x="43" y="32" class="font-mono" font-size="11" fill="#DE6B1C" letter-spacing="1.2">RADAR // TELEMETRY</text>

    <!-- Внешний круг радара -->
    <circle cx="{cx}" cy="{cy}" r="{r + 12}" fill="#0B0E12" stroke="#262E3A" stroke-width="1.5"/>
    <circle cx="{cx}" cy="{cy}" r="{r + 16}" fill="none" stroke="#DE6B1C" stroke-opacity="0.25" stroke-width="1" stroke-dasharray="4 4"/>

    <!-- Гексагональная сетка -->
    <polygon points="{poly_grid_100}" fill="none" stroke="#2C3545" stroke-width="1"/>
    <polygon points="{poly_grid_66}" fill="none" stroke="#242C38" stroke-width="1" stroke-dasharray="2 2"/>
    <polygon points="{poly_grid_33}" fill="none" stroke="#242C38" stroke-width="1"/>

    <!-- Оси радара -->
    <line x1="{cx}" y1="{cy - r}" x2="{cx}" y2="{cy + r}" stroke="#262E3A" stroke-width="1"/>
    <line x1="{cx - r*0.866:.1f}" y1="{cy - r*0.5:.1f}" x2="{cx + r*0.866:.1f}" y2="{cy + r*0.5:.1f}" stroke="#262E3A" stroke-width="1"/>
    <line x1="{cx - r*0.866:.1f}" y1="{cy + r*0.5:.1f}" x2="{cx + r*0.866:.1f}" y2="{cy - r*0.5:.1f}" stroke="#262E3A" stroke-width="1"/>

    <!-- Вращающийся луч сканера -->
    <g class="radar-sweep">
      <path d="M {cx} {cy} L {cx} {cy - r} A {r} {r} 0 0 1 {cx + r*0.5:.1f} {cy - r*0.866:.1f} Z" fill="#DE6B1C" fill-opacity="0.14"/>
      <line x1="{cx}" y1="{cy}" x2="{cx}" y2="{cy - r}" stroke="#FF8C24" stroke-width="1.2" stroke-opacity="0.7"/>
    </g>

    <!-- Полигон показателей репозитория -->
    <polygon class="radar-poly" points="{poly_main}" fill="url(#radarFill)" stroke="#FF8C24" stroke-width="2.2" filter="url(#glow)"/>

    <!-- Подписи осей радара -->
    <text x="{cx}" y="{cy - r - 19}" text-anchor="middle" class="radar-label">STARS</text>
    <text x="{cx + r + 16}" y="{cy - 34}" text-anchor="start" class="radar-label">ACTIVE</text>
    <text x="{cx + r + 16}" y="{cy + 42}" text-anchor="start" class="radar-label">FORKS</text>
    <text x="{cx}" y="{cy + r + 26}" text-anchor="middle" class="radar-label">STABILITY</text>
    <text x="{cx - r - 16}" y="{cy + 42}" text-anchor="end" class="radar-label">SIZE</text>
    <text x="{cx - r - 16}" y="{cy - 34}" text-anchor="end" class="radar-label">TRUST</text>
  </g>

  <!-- Вертикальный разделитель -->
  <line x1="275" y1="24" x2="275" y2="266" stroke="#232A35" stroke-width="1.5"/>

  <!-- ================= ПРАВАЯ ЗОНА: ИНФО И СТАТИСТИКА ================= -->
  <!-- Иконка / Бейдж проекта + Название + CS2 Premier Rating -->
  <g class="anim-2">
    <!-- Логотип-шеврон в стиле CS2 -->
    <rect x="296" y="28" width="54" height="54" rx="8" fill="#181D26" stroke="#DE6B1C" stroke-width="1.5"/>
    <path d="M313 64 L323 44 L333 64 L323 58 Z" fill="url(#csOrange)"/>
    <circle cx="323" cy="40" r="3" fill="#FFB347"/>

    <!-- Владелец и название репозитория -->
    <text x="364" y="47" class="font-mono" font-size="13" fill="#8E98A8">{owner} /</text>
    <text x="364" y="75" class="font-title" font-size="27" fill="#FFFFFF">{name}</text>

    <!-- Бейдж CS2 Premier Rating (вместо обычного кубка) -->
    <g transform="translate(548, 28)">
      <!-- Скошенная плашка рейтинга CS2 -->
      <polygon points="10,0 148,0 142,36 4,36" fill="#231911" stroke="#DE6B1C" stroke-width="1.5"/>
      <polygon points="10,0 24,0 18,36 4,36" fill="url(#csOrange)"/>
      <line x1="28" y1="4" x2="23" y2="32" stroke="#DE6B1C" stroke-width="1.5"/>
      <text x="86" y="24" text-anchor="middle" class="font-mono" font-size="17" fill="#FF9E3D" letter-spacing="0.5">{rating_str}</text>
      <text x="76" y="51" text-anchor="middle" class="font-mono" font-size="10" fill="#7D8796" letter-spacing="1">CS2 REPO RATING</text>
    </g>
  </g>

  <!-- Описание и теги (Язык + Лицензия) -->
  <g class="anim-3">
    <text x="296" y="108" class="font-ui" font-size="13.5" fill="#B8C2D1">{desc}</text>

    <!-- Плашка языка -->
    <rect x="296" y="122" width="112" height="24" rx="4" fill="#191F29" stroke="#2D3646" stroke-width="1"/>
    <circle cx="310" cy="134" r="4.5" fill="#DE6B1C"/>
    <text x="322" y="138" class="font-mono" font-size="12" fill="#E2E8F0">{lang}</text>

    <!-- Плашка лицензии -->
    <rect x="418" y="122" width="112" height="24" rx="4" fill="#191F29" stroke="#2D3646" stroke-width="1"/>
    <text x="474" y="138" text-anchor="middle" class="font-mono" font-size="12" fill="#9AA5B4">⚖ {lic}</text>

    <!-- Статус верификации -->
    <rect x="540" y="122" width="156" height="24" rx="4" fill="#16221B" stroke="#274E37" stroke-width="1"/>
    <text x="618" y="138" text-anchor="middle" class="font-mono" font-size="11" fill="#4ADE80">● PRIME VERIFIED</text>
  </g>

  <!-- Нижняя сетка из 4 тактических карточек статистики (2x2) -->
  <g class="anim-4">
    <!-- Карточка 1: STARS -->
    <rect x="296" y="162" width="192" height="48" rx="6" fill="#151A22" stroke="#262E3B" stroke-width="1"/>
    <rect x="296" y="162" width="4" height="48" rx="2" fill="#DE6B1C"/>
    <text x="312" y="183" class="font-mono" font-size="17" fill="#FFFFFF">{format_num(stars)}</text>
    <text x="312" y="200" class="font-mono" font-size="10.5" fill="#8E98A8">★ STARS // COMMENDATIONS</text>

    <!-- Карточка 2: FORKS -->
    <rect x="502" y="162" width="194" height="48" rx="6" fill="#151A22" stroke="#262E3B" stroke-width="1"/>
    <rect x="502" y="162" width="4" height="48" rx="2" fill="#38BDF8"/>
    <text x="518" y="183" class="font-mono" font-size="17" fill="#FFFFFF">{format_num(forks)}</text>
    <text x="518" y="200" class="font-mono" font-size="10.5" fill="#8E98A8">⑂ FORKS // CLONES</text>

    <!-- Карточка 3: OPEN ISSUES -->
    <rect x="296" y="220" width="192" height="48" rx="6" fill="#151A22" stroke="#262E3B" stroke-width="1"/>
    <rect x="296" y="220" width="4" height="48" rx="2" fill="#FACC15"/>
    <text x="312" y="241" class="font-mono" font-size="17" fill="#FFFFFF">{format_num(issues)}</text>
    <text x="312" y="258" class="font-mono" font-size="10.5" fill="#8E98A8">⚠ OPEN ISSUES // REPORTS</text>

    <!-- Карточка 4: CREATED -->
    <rect x="502" y="220" width="194" height="48" rx="6" fill="#151A22" stroke="#262E3B" stroke-width="1"/>
    <rect x="502" y="220" width="4" height="48" rx="2" fill="#A855F7"/>
    <text x="518" y="241" class="font-mono" font-size="16" fill="#FFFFFF">{created}</text>
    <text x="518" y="258" class="font-mono" font-size="10.5" fill="#8E98A8">◷ DEPLOYED // CREATED</text>
  </g>
</svg>'''

    os.makedirs("assets", exist_ok=True)
    with open("assets/cs2-repo-card.svg", "w", encoding="utf-8") as f:
        f.write(svg)

if __name__ == "__main__":
    repo_data = fetch_repo_data(REPO)
    build_svg(repo_data)
