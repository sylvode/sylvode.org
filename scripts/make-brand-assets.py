#!/usr/bin/env python3
"""Regenerate every brand asset from the two mark sources.

The mark is two growth rings (the outer one broken by a gap at the upper
right) around a small tree. Two sources hold the artwork and nothing else
does:

  scripts/brand/mark.svg        full mark, 64-unit grid, for 24 px and up
  scripts/brand/mark-small.svg  small cut, 16-unit grid, for below 24 px

Each has an ink path (even-odd rings) and a tree path. The outlined wordmark
lives in scripts/brand/lockup.svg and is kept as is.

    python3 scripts/make-brand-assets.py [--export DIR]

Writes public/favicon.svg (small cut, switches colours by
prefers-color-scheme), scripts/brand/lockup.svg (full mark plus wordmark,
light) and the rasters favicon-16.png, favicon-32.png, favicon.ico (16 + 32,
PNG-embedded; from the small cut), apple-touch-icon.png (180), icon-192.png,
icon-512.png (full mark) and og.png (1200 x 630, lockup). With --export DIR it
also writes the set for use outside the site (marks, lockups, avatars, two
512 px avatar PNGs); that set is not shipped in dist.
Renderer: headless Google Chrome (no Python packages needed).
"""
import os, re, struct, subprocess, sys, tempfile, pathlib

CHROME = os.environ.get('CHROME', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
ROOT = pathlib.Path(__file__).resolve().parent.parent
PUB = ROOT / 'public'
BRAND = ROOT / 'scripts/brand'
INK, INK_DARK = '#161616', '#ebebeb'
GREEN, GREEN_DARK = '#1f6b45', '#6fbf8e'
PAGE, PAGE_DARK = '#fcfbf9', '#0d0d0c'


def paths(name):
    """(ink d, tree d) from a source mark."""
    ds = re.findall(r'<path\b[^>]* d="([^"]+)"', (BRAND / name).read_text())
    assert len(ds) == 2, name
    return ds[0], ds[1]


def mark_body(which, ink, acc, cls=False):
    ink_d, tree_d = paths(which)
    a = ('class="i"', 'class="a"') if cls else (f'fill="{ink}"', f'fill="{acc}"')
    return f'<path {a[0]} fill-rule="evenodd" d="{ink_d}"/><path {a[1]} d="{tree_d}"/>'


def mark_svg(dark=False, mono=False, small=False):
    ink, acc = (INK_DARK, GREEN_DARK) if dark else (INK, GREEN)
    vb = 16 if small else 64
    which = 'mark-small.svg' if small else 'mark.svg'
    if mono:
        ink_d, tree_d = paths(which)
        body = f'<path fill="currentColor" fill-rule="evenodd" d="{ink_d}{tree_d}"/>'
    else:
        body = mark_body(which, ink, acc)
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {vb} {vb}"><title>Sylvode</title>{body}</svg>\n'


def favicon_svg():
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><title>Sylvode</title>'
            f'<style>.i{{fill:{INK}}}.a{{fill:{GREEN}}}@media (prefers-color-scheme:dark){{.i{{fill:{INK_DARK}}}.a{{fill:{GREEN_DARK}}}}}</style>'
            + mark_body('mark-small.svg', INK, GREEN, cls=True) + '</svg>\n')


def lockup_svg(dark=False):
    """Full mark plus the outlined wordmark; the wordmark paths are kept from the current scripts/brand/lockup.svg."""
    src = (BRAND / 'lockup.svg').read_text()
    word = ''.join(re.findall(r'<path\b[^>]*/>', src)[2:])
    ink, acc = (INK_DARK, GREEN_DARK) if dark else (INK, GREEN)
    word = re.sub(r'fill="#[0-9a-fA-F]{6}"', f'fill="{ink}"', word)
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 230 64"><title>Sylvode</title>'
            + mark_body('mark.svg', ink, acc) + word + '</svg>\n')


def avatar_svg(dark=False):
    """Full mark on a filled square, 300 of 512 wide, so the outer ring stays well inside a circular crop."""
    ink, acc = (INK_DARK, GREEN_DARK) if dark else (INK, GREEN)
    bg = PAGE_DARK if dark else PAGE
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><title>Sylvode</title>'
            f'<rect width="512" height="512" fill="{bg}"/><g transform="translate(106 106) scale(4.6875)">'
            + mark_body('mark.svg', ink, acc) + '</g></svg>\n')


def render(html, w, h, out, transparent=False):
    with tempfile.TemporaryDirectory() as d:
        f = pathlib.Path(d) / 'p.html'
        f.write_text(html)
        args = [CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
                f'--window-size={w},{h}', f'--screenshot={out}']
        if transparent:
            args.append('--default-background-color=00000000')
        args.append(f.as_uri())
        subprocess.run(args, check=True, capture_output=True)


def tile(size, mark, bg, pad, transparent=False):
    inner = size - 2 * pad
    bgcss = 'transparent' if transparent else bg
    svg = mark.replace('<svg ', f'<svg width="{inner}" height="{inner}" ', 1)
    html = (f'<!doctype html><meta charset="utf-8"><body style="margin:0;background:{bgcss}">'
            f'<div style="width:{size}px;height:{size}px;padding:{pad}px;box-sizing:border-box;background:{bgcss}">'
            f'<div style="display:block;line-height:0">{svg}</div></div>')
    return html


def png_size(p):
    with open(p, 'rb') as f:
        return struct.unpack('>II', f.read(24)[16:24])


def make_ico(out, pngs):
    data = [open(p, 'rb').read() for p in pngs]
    head = struct.pack('<HHH', 0, 1, len(data))
    off = 6 + 16 * len(data)
    ents = b''
    for p, d in zip(pngs, data):
        w, h = png_size(p)
        ents += struct.pack('<BBBBHHII', w % 256, h % 256, 0, 0, 1, 32, len(d), off)
        off += len(d)
    with open(out, 'wb') as f:
        f.write(head + ents + b''.join(data))


def main():
    (PUB / 'favicon.svg').write_text(favicon_svg())
    (BRAND / 'lockup.svg').write_text(lockup_svg())
    light, small = mark_svg(), mark_svg(small=True)
    render(tile(32, small, PAGE, 0, True), 32, 32, PUB / 'favicon-32.png', True)
    render(tile(16, small, PAGE, 0, True), 16, 16, PUB / 'favicon-16.png', True)
    make_ico(PUB / 'favicon.ico', [PUB / 'favicon-16.png', PUB / 'favicon-32.png'])
    render(tile(180, light, PAGE, 36), 180, 180, PUB / 'apple-touch-icon.png')
    render(tile(192, light, PAGE, 40), 192, 192, PUB / 'icon-192.png')
    render(tile(512, light, PAGE, 108), 512, 512, PUB / 'icon-512.png')

    lock = (BRAND / 'lockup.svg').read_text().replace('<svg ', '<svg width="560" height="156" ', 1)
    font = (PUB / 'fonts/hanken-grotesk-latin-wght.woff2').as_uri()
    og = (f'<!doctype html><meta charset="utf-8"><style>@font-face{{font-family:H;src:url({font});font-weight:100 900}}'
          f'body{{margin:0;width:1200px;height:630px;background:{PAGE};display:flex;flex-direction:column;justify-content:center;padding-left:104px;box-sizing:border-box}}'
          f'p{{margin:44px 0 0 6px;font:700 44px/1.2 H,sans-serif;letter-spacing:-.02em;color:{INK};max-width:980px}}svg{{display:block}}</style>'
          f'<body>{lock}<p>Infrastructure a team runs, reads and controls.</p>')
    render(og, 1200, 630, PUB / 'og.png')

    if '--export' in sys.argv:
        out = pathlib.Path(sys.argv[sys.argv.index('--export') + 1])
        out.mkdir(parents=True, exist_ok=True)
        files = {'mark.svg': mark_svg(), 'mark-dark.svg': mark_svg(True), 'mark-mono.svg': mark_svg(mono=True),
                 'mark-small.svg': mark_svg(small=True), 'mark-small-dark.svg': mark_svg(True, small=True), 'favicon.svg': favicon_svg(),
                 'lockup.svg': lockup_svg(), 'lockup-dark.svg': lockup_svg(True),
                 'avatar.svg': avatar_svg(), 'avatar-dark.svg': avatar_svg(True)}
        for name, text in files.items():
            (out / name).write_text(text)
        for name in ['avatar', 'avatar-dark']:
            svg = (out / f'{name}.svg').read_text().replace('<svg ', '<svg width="512" height="512" ', 1)
            render(f'<!doctype html><body style="margin:0">{svg}', 512, 512, out / f'{name}-512.png')


if __name__ == '__main__':
    main()
