"""docs/images/readme/hero-{dark,light}.svg: the README's banner (animated).

The entry page's first screen, drawn small: a hairline head with the index,
the statement and the way in on the left, Saarthi (the app's own avatar
artwork, see apps/web/src/mascot/SaarthiMascot.tsx) on its holo-platform on
the right, and the giant headline rising into place along the bottom, in the
app's colours (green brand, Saarthi's cyan) over a soft glow.
"""
from svgkit import MONO, PALETTES, SANS, svg_doc, t

W, H = 1280, 420

AVATAR = """
<defs>
  <radialGradient id="shell" cx="34%" cy="24%" r="85%"><stop offset="0" stop-color="#ffffff"/><stop offset="0.55" stop-color="#f1f6f3"/><stop offset="1" stop-color="#c9d7cf"/></radialGradient>
  <linearGradient id="visor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d2b23"/><stop offset="0.5" stop-color="#0a130e"/><stop offset="1" stop-color="#040806"/></linearGradient>
  <radialGradient id="pglow"><stop offset="0" stop-color="#22c55e" stop-opacity="0.55"/><stop offset="1" stop-color="#22c55e" stop-opacity="0"/></radialGradient>
  <linearGradient id="beam" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#22c55e" stop-opacity="0.28"/><stop offset="1" stop-color="#22c55e" stop-opacity="0"/></linearGradient>
  <filter id="blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.2"/></filter>
</defs>
<g class="glow"><ellipse cx="60" cy="107" rx="36" ry="9" fill="url(#pglow)"/></g>
<path d="M45 107 L51 86 L69 86 L75 107 Z" fill="url(#beam)"/>
<ellipse cx="60" cy="107" rx="25" ry="5.2" fill="none" stroke="#22c55e" stroke-width="1.6"/>
<ellipse cx="60" cy="107" rx="33" ry="7.2" fill="none" stroke="#22c55e" stroke-opacity="0.45" stroke-dasharray="2 3.5"/>
<ellipse cx="60" cy="107" rx="13" ry="2.6" fill="#22c55e" fill-opacity="0.35"/>
<g class="bob">
  <path d="M45 72 C48 86 54 94 60 96 C66 94 72 86 75 72 Z" fill="url(#shell)" stroke="#aebfb5"/>
  <rect x="57.6" y="80" width="4.8" height="6" rx="2.4" fill="#22c55e"/>
  <ellipse cx="29" cy="80" rx="6.8" ry="7.4" fill="url(#shell)" stroke="#aebfb5"/>
  <g class="wave"><ellipse cx="91" cy="80" rx="6.8" ry="7.4" fill="url(#shell)" stroke="#aebfb5"/></g>
  <line x1="60" y1="19" x2="60" y2="11" stroke="#9fb3a8" stroke-width="2.2" stroke-linecap="round"/>
  <circle cx="60" cy="9.5" r="5" fill="#22c55e" opacity="0.35" filter="url(#blur)"/>
  <circle cx="60" cy="9.5" r="3.1" fill="#22c55e"/>
  <rect x="17.5" y="40" width="9" height="20" rx="4.5" fill="#e4ece7" stroke="#aebfb5"/>
  <rect x="20.3" y="44.5" width="3.4" height="11" rx="1.7" fill="#22c55e"/>
  <rect x="93.5" y="40" width="9" height="20" rx="4.5" fill="#e4ece7" stroke="#aebfb5"/>
  <rect x="96.3" y="44.5" width="3.4" height="11" rx="1.7" fill="#22c55e"/>
  <path d="M60 18 C84 18 97 29 97 49 C97 69 84 79 60 79 C36 79 23 69 23 49 C23 29 36 18 60 18 Z" fill="url(#shell)" stroke="#aebfb5" stroke-width="1.2"/>
  <ellipse cx="43" cy="27.5" rx="11" ry="4.2" fill="#fff" opacity="0.9" transform="rotate(-17 43 27.5)"/>
  <path d="M60 33 C79 33 89 38 89 50 C89 62 79 67 60 67 C41 67 31 62 31 50 C31 38 41 33 60 33 Z" fill="url(#visor)"/>
  <path d="M38 39.5 Q60 33.5 82 39.5" stroke="#fff" stroke-opacity="0.16" stroke-width="2" fill="none" stroke-linecap="round"/>
  <g class="eyes">
    <g filter="url(#blur)" opacity="0.75"><rect x="42" y="43" width="10" height="13" rx="5" fill="#4ade80"/><rect x="68" y="43" width="10" height="13" rx="5" fill="#4ade80"/></g>
    <rect x="42" y="43" width="10" height="13" rx="5" fill="#4ade80"/><rect x="68" y="43" width="10" height="13" rx="5" fill="#4ade80"/>
    <rect x="44.2" y="45" width="3" height="3.4" rx="1.5" fill="#eafff1" opacity="0.9"/><rect x="70.2" y="45" width="3" height="3.4" rx="1.5" fill="#eafff1" opacity="0.9"/>
  </g>
  <path d="M54.5 59.5 Q60 63.5 65.5 59.5" stroke="#4ade80" stroke-width="2" fill="none" stroke-linecap="round"/>
</g>"""

# The wordmark, the same geometry as the app's (layout/Logo.tsx): KA|RO with a green caret for the I.
WORDMARK = """
<g stroke="{fg}" stroke-width="3.2" fill="none" stroke-linecap="square" stroke-linejoin="miter">
  <path d="M1.6 0 V20"/><path d="M15 0 L5 10 L15 20"/><path d="M22 20 L30.5 0 L39 20"/>
  <path d="M58.6 20 V1.6 H66 A4.9 4.9 0 0 1 66 11.4 H58.6 M65 11.4 L72 20"/><rect x="80.6" y="1.6" width="16.2" height="16.8" rx="5.6"/>
</g>
<rect x="46.6" y="-1" width="3.6" height="22" fill="{brand}"/>"""

MARK = """
<rect x="0.75" y="0.75" width="38.5" height="38.5" rx="10" fill="#0b120e" stroke="#22c55e" stroke-width="1.5"/>
<path d="M6 9.5 V6 H9.5 M30.5 6 H34 V9.5 M34 30.5 V34 H30.5 M9.5 34 H6 V30.5" stroke="#22c55e" stroke-opacity="0.45" stroke-width="1.1" fill="none"/>
<path d="M13 10.5 V29.5" stroke="#f2f7f3" stroke-width="3.6"/>
<path d="M26.5 10.5 L17 20 L26.5 29.5" stroke="#22c55e" stroke-width="3.6" fill="none"/>
<rect class="caret" x="28.5" y="26.2" width="4.6" height="3.3" fill="#4ade80"/>"""


def draw(theme: str) -> str:
    p = PALETTES[theme]
    glow_a = 0.30 if theme == "dark" else 0.22
    b = [
        (
            "<defs>"
            f'<clipPath id="frame"><rect width="{W}" height="{H}" rx="24"/></clipPath>'
            f'<radialGradient id="g1" cx="0" cy="1" r="0.75">'
            f'<stop offset="0" stop-color="{p["brand"]}" stop-opacity="{glow_a}"/>'
            f'<stop offset="1" stop-color="{p["brand"]}" stop-opacity="0"/></radialGradient>'
            f'<radialGradient id="g2" cx="1" cy="0" r="0.6">'
            f'<stop offset="0" stop-color="{p["ai"]}" stop-opacity="{glow_a * 0.6:.2f}"/>'
            f'<stop offset="1" stop-color="{p["ai"]}" stop-opacity="0"/></radialGradient>'
            '<clipPath id="line1"><rect x="0" y="200" width="1280" height="104"/></clipPath>'
            '<clipPath id="line2"><rect x="0" y="294" width="1280" height="118"/></clipPath>'
            "</defs>"
        ),
        (
            f'<g clip-path="url(#frame)"><rect width="{W}" height="{H}" fill="{p["bg0"]}"/>'
            f'<rect width="{W}" height="{H}" fill="url(#g1)"/><rect width="{W}" height="{H}" fill="url(#g2)"/></g>'
        ),
        f'<rect x="0.5" y="0.5" width="{W - 1}" height="{H - 1}" rx="23.5" fill="none" stroke="{p["line_soft"]}"/>',
    ]
    # The section head: a hairline, the index and the name, a note on the right.
    b.append(f'<path d="M48 46 H1232" stroke="{p["line"]}"/>')
    b.append(t(48, 70, "(00)", 12, p["brand_fg"], 600, MONO))
    b.append(t(88, 70, "KAIRO · AI-Powered Coding. Compiling. Learning.", 13.5, p["fg"], 500))
    b.append(t(1232, 70, "B.E. final-year project · DYPCOEI Varale · 2026-27", 13.5, p["faint"], 400, SANS, "end"))

    # The statement, two-tone, and the way in.
    b.append(t(48, 118, "Real compilers for 32 languages, slips flagged while you", 20, p["fg"], 600, ls=-0.4))
    b.append(f'<text x="48" y="144" font-family="{SANS}" font-size="20" font-weight="600" letter-spacing="-0.4">'
             f'<tspan fill="{p["fg"]}">type, and Saarthi, your AI guide, </tspan>'
             f'<tspan fill="{p["faint"]}">explaining every error.</tspan></text>')
    b.append(f'<rect x="48" y="164" width="164" height="38" rx="19" fill="{p["brand"]}"/>')
    b.append('<circle cx="68" cy="183" r="3.5" fill="#03200f"/>')
    b.append(t(82, 188, "Start coding", 14.5, "#03200f", 600))
    b.append('<circle cx="192" cy="183" r="13" fill="#03200f" fill-opacity="0.14"/>')
    b.append('<path d="M186 183 H197 M193 179 L197 183 L193 187" stroke="#03200f" stroke-width="1.6" fill="none"/>')
    b.append(t(236, 188, "kairo-ai-phi.vercel.app", 14.5, p["fg"], 500))
    b.append(f'<path d="M236 200 H446" stroke="{p["fg"]}" stroke-opacity="0.7"/>')
    b.append(f'<path d="M434 184 L441 177 M435.5 177 H441 V182.5" stroke="{p["fg"]}" stroke-width="1.4" fill="none"/>')

    # The headline: each line rises into place behind its own clip.
    b.append(f'<g clip-path="url(#line1)"><g class="rise">'
             f'<text x="44" y="290" font-family="{SANS}" font-size="104" font-weight="600" letter-spacing="-5.6" '
             f'fill="{p["fg"]}">Code. Compile.</text></g></g>')
    b.append(f'<g clip-path="url(#line2)"><g class="rise rise2">'
             f'<text x="44" y="384" font-family="{SANS}" font-size="104" font-weight="600" letter-spacing="-5.6">'
             f'<tspan fill="{p["brand_fg"]}">Learn</tspan><tspan fill="{p["fg"]}"> with KAIRO</tspan>'
             f'<tspan fill="{p["brand"]}">.</tspan></text></g></g>')

    # Saarthi on the right, with its HUD rings, and the two tags under it.
    cx, cy = 1062, 214
    b.append(f'<circle cx="{cx}" cy="{cy}" r="118" fill="none" stroke="{p["line"]}" stroke-opacity="0.7"/>')
    b.append(f'<circle cx="{cx}" cy="{cy}" r="146" fill="none" stroke="{p["line"]}" stroke-opacity="0.45" stroke-dasharray="4 7"/>')
    b.append(t(cx - 172, 96, "SAARTHI · AI GUIDE", 10.5, p["faint"], 600, MONO, ls=1.8))
    b.append(f'<circle class="blinkdot" cx="{cx + 104}" cy="92" r="3.2" fill="{p["brand"]}"/>')
    b.append(t(cx + 113, 96, "ONLINE", 10.5, p["brand_fg"], 700, MONO, ls=1.8))
    scale = 2.05
    b.append(f'<g transform="translate({cx - 60 * scale},{cy - 62 * scale}) scale({scale})">{AVATAR}</g>')
    b.append(t(1232, 364, "32 real compilers · in a locked sandbox", 13, p["fg"], 500, SANS, "end"))
    b.append(f'<text x="1232" y="384" font-family="{SANS}" font-size="13" text-anchor="end">'
             f'<tspan fill="{p["ai_fg"]}" font-weight="600">Saarthi</tspan><tspan fill="{p["faint"]}"> · your AI guide</tspan></text>')

    style = """
      .rise { animation: rise 1s cubic-bezier(0.2, 0.8, 0.2, 1) both; }
      .rise2 { animation-delay: 0.14s; }
      @keyframes rise { from { transform: translateY(110px); } to { transform: none; } }
      .bob { animation: bob 3.4s ease-in-out infinite alternate; }
      @keyframes bob { from { transform: translateY(0); } to { transform: translateY(-3.5px); } }
      .glow { transform-box: fill-box; transform-origin: center; animation: glow 3.4s ease-in-out infinite alternate; }
      @keyframes glow { from { opacity: 0.55; transform: scale(0.94); } to { opacity: 1; transform: scale(1.04); } }
      .eyes { transform-box: fill-box; transform-origin: center; animation: blink 5.6s infinite; }
      @keyframes blink { 0%, 95%, 100% { transform: scaleY(1); } 97% { transform: scaleY(0.12); } }
      .caret, .blinkdot { animation: caret 1.1s steps(1) infinite; }
      @keyframes caret { 50% { opacity: 0; } }
      @media (prefers-reduced-motion: reduce) { .rise, .bob, .glow, .eyes, .caret, .blinkdot { animation: none !important; } }
    """
    return svg_doc(W, H, "\n".join(b), "KAIRO",
                   "KAIRO: Code. Compile. Learn with KAIRO. AI-powered coding, compiling and learning: real compilers "
                   "for 32 languages in locked sandboxes, a live analyzer that flags slips while you type, and Saarthi, "
                   "an AI guide whose fixes are verified by a real run. B.E. final-year project, DYPCOEI Varale, 2026-27. "
                   "Live at kairo-ai-phi.vercel.app.", style)
