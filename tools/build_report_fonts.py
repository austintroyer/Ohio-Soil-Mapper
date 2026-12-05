# Builds the Report Font choices (Settings → Preferences → Report Font): a Latin-1 subset of each font, static regular weight, into
# public/fonts/report/<id>.ttf, plus src/rfonts.js with each font's name, widths (per 1000, characters 32–255) and PDF metrics.
# All fonts are open-licensed (SIL OFL 1.1, Apache 2.0, or the Bitstream Vera licence); each subset keeps its licence in its name table.
import json, os, subprocess, sys
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONTS = [  # id, family to find, name shown, note shown, kind
  ("times", "Liberation Serif", "Liberation Serif", "looks like Times New Roman", "serif"),
  ("arial", "Liberation Sans", "Liberation Sans", "looks like Arial", "sans"),
  ("courier", "Liberation Mono", "Liberation Mono", "looks like Courier New", "mono"),
  ("calibri", "Carlito", "Carlito", "looks like Calibri", "sans"),
  ("cambria", "Caladea", "Caladea", "looks like Cambria", "serif"),
  ("georgia", "Gelasio", "Gelasio", "looks like Georgia", "serif"),
  ("verdana", "DejaVu Sans", "DejaVu Sans", "looks like Verdana", "sans"),
  ("roboto", "Roboto", "Roboto", "", "sans"),
  ("opensans", "Open Sans", "Open Sans", "", "sans"),
  ("montserrat", "Montserrat", "Montserrat", "", "sans"),
  ("firasans", "Fira Sans", "Fira Sans", "", "sans"),
  ("poppins", "Poppins", "Poppins", "", "sans"),
  ("lora", "Lora", "Lora", "", "serif"),
  ("crimson", "Crimson Text", "Crimson Text", "", "serif"),
  ("bitter", "Bitter", "Bitter", "", "serif"),
  ("comic", "Comic Relief", "Comic Relief", "looks like Comic Sans", "sans"),
]
UNI = list(range(32, 127)) + list(range(160, 256))
out_meta = []
for fid, fam, name, note, kind in FONTS:
  src = subprocess.run(["fc-match", "-f", "%{file}", fam + ":style=Regular"], capture_output=True, text=True).stdout
  f = TTFont(src)
  if "fvar" in f:
    axes = {a.axisTag: (400 if a.axisTag == "wght" else 100 if a.axisTag == "wdth" else a.defaultValue) for a in f["fvar"].axes}
    f = instancer.instantiateVariableFont(f, axes)
  o = subset.Options(); o.layout_features = []; o.name_IDs = ["*"]; o.notdef_outline = True; o.hinting = False; o.glyph_names = True; o.legacy_kern = False
  s = subset.Subsetter(o); s.populate(unicodes=UNI); s.subset(f)
  for t in ["GSUB", "GPOS", "GDEF", "FFTM", "kern", "DSIG", "STAT", "MVAR", "HVAR", "avar", "fvar", "gvar"]:
    if t in f: del f[t]
  path = os.path.join(ROOT, "public/fonts/report", fid + ".ttf"); f.save(path)
  f = TTFont(path); upm = f["head"].unitsPerEm; cm = f.getBestCmap(); hm = f["hmtx"]; os2 = f["OS/2"]
  W = [round(hm[cm[c]][0]*1000/upm) if c in cm else (round(hm[cm[32]][0]*1000/upm) if c == 160 and 32 in cm else 500) for c in range(32, 256)]
  sc = lambda v: round(v*1000/upm)
  asc, desc = (os2.sTypoAscender, os2.sTypoDescender) if os2.fsSelection & (1 << 7) else (f["hhea"].ascent, f["hhea"].descent)
  ps = "".join(ch for ch in (f["name"].getDebugName(6) or name.replace(" ", "")) if ch.isalnum() or ch == "-")
  flags = 32 | (2 if kind == "serif" else 0) | (1 if kind == "mono" else 0)
  out_meta.append({"id": fid, "name": name, "note": note, "kind": kind, "ps": ps, "w": W, "bbox": [sc(f["head"].xMin), sc(f["head"].yMin), sc(f["head"].xMax), sc(f["head"].yMax)],
                   "asc": sc(asc), "desc": sc(desc), "cap": sc(getattr(os2, "sCapHeight", 0) or 700), "flags": flags, "lic": (f["name"].getDebugName(13) or "").split("\n")[0][:80]})
  print(fid, os.path.getsize(path), out_meta[-1]["lic"][:50])
with open(os.path.join(ROOT, "src/rfonts.js"), "w") as fh:
  fh.write("/* Report fonts — made by tools/build_report_fonts.py (don't edit by hand) */\nconst RFONTS = " + json.dumps(out_meta, separators=(",", ":")) + ";\n")
