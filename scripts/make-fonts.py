#!/usr/bin/env python3
"""Produce the two self-hosted font files in public/fonts/.

Usage:
  python3 scripts/make-fonts.py --hanken PATH --jetbrains PATH

  --hanken     hanken-grotesk-latin-wght-normal.woff2 from @fontsource-variable/hanken-grotesk 5.3.0
  --jetbrains  jetbrains-mono-latin-wght-normal.woff2 from @fontsource-variable/jetbrains-mono 5.3.0

Requires fontTools and brotli (pip install fonttools brotli). The outputs are committed;
this script only documents and reproduces how they were made.
  Hanken Grotesk: variable, wght 400:700, Latin subset
  JetBrains Mono: static instance at wght 500, Latin subset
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
OUT = Path(__file__).resolve().parent.parent / 'public' / 'fonts'


def reload(font):
    buf = io.BytesIO()
    font.flavor = None
    font.save(buf)
    buf.seek(0)
    return TTFont(buf)


def subset(font, out_name):
    font = reload(font)
    opts = Options()
    opts.flavor = 'woff2'
    opts.layout_features = ['*']
    opts.notdef_outline = True
    opts.name_IDs = ['*']
    sub = Subsetter(opts)
    sub.populate(unicodes=LATIN)
    sub.subset(font)
    font.flavor = 'woff2'
    font.save(OUT / out_name)
    print(f'{out_name}: {(OUT / out_name).stat().st_size} bytes')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--hanken', required=True)
    ap.add_argument('--jetbrains', required=True)
    a = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)

    hanken = TTFont(a.hanken)
    hanken = instantiateVariableFont(hanken, {'wght': (400, 700)})
    subset(hanken, 'hanken-grotesk-latin-wght.woff2')

    jb = TTFont(a.jetbrains)
    jb = instantiateVariableFont(jb, {'wght': 500})
    subset(jb, 'jetbrains-mono-latin-500.woff2')


if __name__ == '__main__':
    main()
