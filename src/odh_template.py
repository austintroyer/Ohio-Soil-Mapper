"""Turn ODH's official RES-SSEVALForm.pdf into odh-form.json: the raw PDF objects for page 1 (front, shown landscape)
and page 2 (reference/back), so field.js can copy them into the soil evaluation PDF and print values on top.
Run after replacing odh-form.pdf:  python3 src/odh_template.py"""
import os, json, base64, io
from pypdf import PdfReader
from pypdf.generic import (DictionaryObject, ArrayObject, IndirectObject, StreamObject, NameObject, NumberObject,
                           FloatObject, BooleanObject, NullObject)
HERE = os.path.dirname(os.path.abspath(__file__))
r = PdfReader(os.path.join(HERE, "odh-form.pdf"))
ids, objs = {}, []
def ser(o):
    if isinstance(o, IndirectObject):
        key = (o.idnum, o.generation)
        if key not in ids:
            ids[key] = len(ids) + 1; objs.append(None); i = ids[key] - 1
            objs[i] = obj(o.get_object())
        return f"@@{ids[key]}@@ 0 R"
    if isinstance(o, StreamObject):
        raise ValueError("direct stream")
    if isinstance(o, DictionaryObject):
        return "<<" + " ".join(f"{NameObject(k).replace('','') if False else k} {ser(v)}" for k, v in o.items()) + ">>"
    if isinstance(o, ArrayObject): return "[" + " ".join(ser(v) for v in o) + "]"
    b = io.BytesIO(); o.write_to_stream(b); return b.getvalue().decode("latin-1")
def obj(o):
    if isinstance(o, StreamObject):
        raw = o._data if hasattr(o, "_data") else o.get_data()
        d = {k: v for k, v in o.items() if k != "/Length"}
        head = "<<" + " ".join(f"{k} {ser(v)}" for k, v in d.items()) + f" /Length {len(raw)}>>"
        return {"head": head, "stream": base64.b64encode(raw).decode()}
    return {"head": ser(o)}
pages = []
for p in r.pages:
    res = p["/Resources"]
    fonts = res.get("/Font", {})
    assert not {"/OF1", "/OF2"} & set(fonts.keys())
    others = " ".join(f"{k} {ser(v)}" for k, v in res.items() if k != "/Font")
    fontstr = " ".join(f"{k} {ser(v)}" for k, v in fonts.get_object().items())
    c = p.raw_get("/Contents"); contents = [ser(x) for x in c.get_object()] if isinstance(c.get_object(), ArrayObject) else [ser(c)]
    mb = [float(x) for x in p.mediabox]
    pages.append({"fonts": fontstr, "res": others, "contents": contents, "mediabox": mb, "rotate": int(p.get("/Rotate", 0))})
out = {"objs": objs, "pages": pages}
json.dump(out, open(os.path.join(HERE, "odh-form.json"), "w"), separators=(",", ":"))
print(len(objs), "objects", [ (p["rotate"], p["contents"]) for p in pages ], os.path.getsize(os.path.join(HERE, "odh-form.json")), "bytes")
