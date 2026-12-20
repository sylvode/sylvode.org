#!/usr/bin/env python3
"""Produce the self-hosted font files in public/fonts/.

Usage:
  python3 scripts/make-fonts.py [--hanken PATH] [--jetbrains PATH] [--georgian PATH]

  --hanken     hanken-grotesk-latin-wght-normal.woff2 from @fontsource-variable/hanken-grotesk 5.3.0
  --jetbrains  jetbrains-mono-latin-wght-normal.woff2 from @fontsource-variable/jetbrains-mono 5.3.0
  --georgian   noto-sans-georgian-georgian-wght-normal.woff2 from @fontsource-variable/noto-sans-georgian 5.3.0

Each file given is processed; the others are left as they are.

Requires fontTools and brotli (pip install fonttools brotli). The outputs are committed;
this script only documents and reproduces how they were made.
  Hanken Grotesk: variable, wght 400:700, Latin subset
  JetBrains Mono: static instance at wght 500, Latin subset
  Noto Sans Georgian: variable, wght 400:700, Mkhedruli only (U+10D0-10FF); the
    @font-face in src/styles/global.css declares the same unicode-range
"""
import argparse
import io
from pathlib import Path

from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

LATIN = (
    list(range(0x0000, 0x0100))
    + [0x0131, 0x0152, 0x0153, 0x02BB, 0x02BC, 0x02C6, 0x02DA, 0x02DC]
    + list(range(0x2000, 0x2070))
    + [0x2074, 0x20AC, 0x2122, 0x2191, 0x2193, 0x2212, 0x2215, 0xFEFF, 0xFFFD]
)
MKHEDRULI = list(range(0x10D0, 0x1100))
OUT = Path(__file__).resolve().parent.parent / 'public' / 'fonts'


def reload(font):
    buf = io.BytesIO()
    font.flavor = None
    font.save(buf)
    buf.seek(0)
    return TTFont(buf)


def subset(font, out_name, unicodes=LATIN):
    font = reload(font)
    opts = Options()
    opts.flavor = 'woff2'
    opts.layout_features = ['*']
    opts.notdef_outline = True
    opts.name_IDs = ['*']
    sub = Subsetter(opts)
    sub.populate(unicodes=unicodes)
    sub.subset(font)
    font.flavor = 'woff2'
    font.save(OUT / out_name)
    print(f'{out_name}: {(OUT / out_name).stat().st_size} bytes')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--hanken')
    ap.add_argument('--jetbrains')
    ap.add_argument('--georgian')
    a = ap.parse_args()
    if not (a.hanken or a.jetbrains or a.georgian):
        ap.error('give at least one source font')
    OUT.mkdir(parents=True, exist_ok=True)

    if a.hanken:
        hanken = TTFont(a.hanken)
        hanken = instantiateVariableFont(hanken, {'wght': (400, 700)})
        subset(hanken, 'hanken-grotesk-latin-wght.woff2')

    if a.jetbrains:
        jb = TTFont(a.jetbrains)
        jb = instantiateVariableFont(jb, {'wght': 500})
        subset(jb, 'jetbrains-mono-latin-500.woff2')

    if a.georgian:
        ka = TTFont(a.georgian)
        ka = instantiateVariableFont(ka, {'wght': (400, 700)})
        subset(ka, 'noto-sans-georgian-wght.woff2', MKHEDRULI)


if __name__ == '__main__':
    main()
