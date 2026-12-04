# The extrude pack's type: the outlines of three display typefaces (OFL),
# extracted once so the pack draws words in 3D without reading a font
# (docs/packs-roadmap.md, decision 4: paths only). For each face: the advance,
# the bounds and the outline of each glyph of Latin-1 and the usual
# punctuation, and the kerning between them, written as SVG path data for
# scripts/packs/extrude.ts to convert through the SVG reader. Run before it:
#
#   python scripts/packs/extrude_glyphs.py <folder holding the .ttf files>
#
# The faces come from github.com/google/fonts (ofl/archivoblack,
# ofl/dmserifdisplay, ofl/bebasneue); their licences ship beside the tables.
import json, os, sys
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.boundsPen import BoundsPen

FACES = {
    'archivo-black': ('ArchivoBlack-Regular.ttf', 'Archivo Black'),
    'dm-serif-display': ('DMSerifDisplay-Regular.ttf', 'DM Serif Display'),
    'bebas-neue': ('BebasNeue-Regular.ttf', 'Bebas Neue'),
}
SRC = sys.argv[1] if len(sys.argv) > 1 else '.'
OUT = os.path.join(os.path.dirname(__file__), 'extrude-glyphs-raw.json')

chars = [chr(c) for c in range(0x20, 0x7F)] + [chr(c) for c in range(0xA1, 0x100)]
chars += ['€', '‘', '’', '“', '”', '–', '—', '…', '•', 'Œ', 'œ', 'Ÿ']


def kerning(font, names):
    """pair kerning between the glyphs kept, from GPOS (pair adjustment, formats 1 and 2), else the old kern table"""
    pairs = {}
    wanted = set(names.values())
    by_name = {v: k for k, v in names.items()}
    if 'GPOS' in font:
        gpos = font['GPOS'].table
        for lookup in gpos.LookupList.Lookup:
            subs = lookup.SubTable
            if lookup.LookupType == 9:
                subs = [s.ExtSubTable for s in subs]
            elif lookup.LookupType != 2:
                continue
            for st in subs:
                if getattr(st, 'LookupType', 2) != 2:
                    continue
                cov = st.Coverage.glyphs
                if st.Format == 1:
                    for i, first in enumerate(cov):
                        if first not in wanted:
                            continue
                        for rec in st.PairSet[i].PairValueRecord:
                            v = getattr(rec.Value1, 'XAdvance', 0) if rec.Value1 else 0
                            if v and rec.SecondGlyph in wanted:
                                pairs.setdefault(by_name[first] + by_name[rec.SecondGlyph], v)
                elif st.Format == 2:
                    c1 = st.ClassDef1.classDefs if st.ClassDef1 else {}
                    c2 = st.ClassDef2.classDefs if st.ClassDef2 else {}
                    for first in cov:
                        if first not in wanted:
                            continue
                        row = st.Class1Record[c1.get(first, 0)]
                        for second in wanted:
                            rec = row.Class2Record[c2.get(second, 0)]
                            v = getattr(rec.Value1, 'XAdvance', 0) if rec.Value1 else 0
                            if v:
                                pairs.setdefault(by_name[first] + by_name[second], v)
    elif 'kern' in font:
        for table in font['kern'].kernTables:
            for (a, b), v in table.kernTable.items():
                if a in wanted and b in wanted and v:
                    pairs.setdefault(by_name[a] + by_name[b], v)
    return pairs


out = {}
for key, (file, name) in FACES.items():
    font = TTFont(os.path.join(SRC, file))
    upem = font['head'].unitsPerEm
    cmap = font.getBestCmap()
    glyph_set = font.getGlyphSet()
    hmtx = font['hmtx']
    face = {'name': name, 'upem': upem, 'ascent': font['hhea'].ascent, 'descent': font['hhea'].descent, 'glyphs': {}}
    names, missing = {}, []
    for ch in chars:
        gname = cmap.get(ord(ch))
        if not gname:
            missing.append(ch)
            continue
        names[ch] = gname
        pen = SVGPathPen(glyph_set)
        glyph_set[gname].draw(pen)
        bp = BoundsPen(glyph_set)
        glyph_set[gname].draw(bp)
        x0, y0, x1, y1 = bp.bounds if bp.bounds else (0, 0, 0, 0)
        # the bounds flipped to y down, as the composition draws; the outline stays in the font's units, y up (the pack flips it as it lays the words)
        face['glyphs'][ch] = {'adv': hmtx[gname][0], 'd': pen.getCommands(), 'bounds': [x0, -y1, x1, -y0]}
    face['kern'] = kerning(font, names)
    out[key] = face
    print(f"{name}: {len(face['glyphs'])} glyphs, {len(face['kern'])} kerning pairs, missing: {''.join(missing) or 'none'}")

json.dump(out, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False)
