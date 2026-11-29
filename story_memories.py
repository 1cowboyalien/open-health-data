"""Private memory clues for the story page ("Beyond the gallery" switch in story_view.html).

When a storyteller turns the switch on, Claude's follow-up questions may draw on the family's private archives
around a photo's date: texts, the whole photo and video library (with the descriptions and video transcripts
made on this Mac), recordings of visits and calls, and email. Everything here only reads those archives.

Where they are, and who is who, comes from the private local/story/memories.json (never in git):
    {"texts": ["/path/messages.jsonl", ...],        messages.jsonl files (one JSON message per line)
     "photos": "/path/Photos",                       items.jsonl, looks/, looks_deep/, transcripts/, originals/
     "calls": "/path/Calls/items",                   one folder per recording (notes.json, when.json, status.json)
     "email": ["/path/messages.jsonl", ...],
     "erica": ["+1..."],                             Erica's handles: her chats are put first
     "cache": "/path/outside/the/Cancer/folder"}     where screen-size copies of library photos are made
The words of the archives are never written into this folder: a session keeps only a clue's id
(t:<message id>, p:<photo uuid>, c:<recording>, e:<email id>). The never-use list (local/story/memories_never.json)
holds ids only.
"""
import datetime
import glob
import json
import os
import re
import subprocess
import threading

HERE = os.path.dirname(os.path.abspath(__file__))
BASE = os.path.join(HERE, "local", "story")
CONF = os.path.join(BASE, "memories.json")
NEVER = os.path.join(BASE, "memories_never.json")
SUGGEST = os.path.join(BASE, "gallery_suggestions.jsonl")
PILLOW = os.path.join(HERE, "..", "imaging", ".venv", "bin", "python")
SOURCES = ("texts", "photos", "calls", "email")
UUID = re.compile(r"[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$")
_lock = threading.Lock()
_cache = {}   # name -> (mtime key, data)
BULK = re.compile(r"no-?reply|newsletter|notification|marketing|mailer|donotreply|news@|info@|updates?@|promo|deals", re.I)
CARE = re.compile(r"erica|hospital|doctor|dr\.|scan|mri|pet|chemo|infusion|radiation|surgery|biopsy|oncolog|nurse|clinic|"
                  r"anderson|ucla|providence|prisma|signatera|enhertu|tumor|cancer|results?|appointment|love|scared|pain", re.I)


def conf():
    try:
        c = json.load(open(CONF))
    except (OSError, ValueError):
        return None
    c["texts"] = [c["texts"]] if isinstance(c.get("texts"), str) else c.get("texts") or []
    c["email"] = [c["email"]] if isinstance(c.get("email"), str) else c.get("email") or []
    c["erica"] = c.get("erica") or []
    return c


def available():
    """Which sources exist on this Mac (for the start screen and the ready check)."""
    c = conf()
    if not c:
        return {}
    return {"texts": any(os.path.isfile(f) for f in c["texts"]),
            "photos": os.path.isfile(os.path.join(c.get("photos") or "", "items.jsonl")),
            "calls": os.path.isdir(c.get("calls") or ""),
            "email": any(os.path.isfile(f) for f in c["email"])}


def _cached(name, key, build):
    with _lock:
        hit = _cache.get(name)
        if hit and hit[0] == key:
            return hit[1]
    data = build()
    with _lock:
        _cache[name] = (key, data)
    return data


def _mkey(files):
    return tuple((f, os.path.getmtime(f)) for f in files if os.path.exists(f))


def _days(frm, to):
    a, b = datetime.date.fromisoformat(frm), datetime.date.fromisoformat(to)
    return [(a + datetime.timedelta(d)).isoformat() for d in range((b - a).days + 1)]


def never():
    try:
        return set(json.load(open(NEVER)).get("ids") or [])
    except (OSError, ValueError):
        return set()


def never_add(b):
    cid = str(b.get("cid") or "")
    if not re.fullmatch(r"[tpce]:[A-Za-z0-9_.:@+\-]{1,160}", cid):
        raise ValueError("not a clue id")
    ids = never() | {cid}
    os.makedirs(BASE, exist_ok=True)
    json.dump({"ids": sorted(ids)}, open(NEVER, "w"), indent=1)
    return {"never": len(ids)}


# ---------- texts ----------
DAYRE = re.compile(rb'"local": "(\d{4}-\d\d-\d\d)')


def _text_index(files):
    """day -> [(file, offset)] for every message file; built once per change (a few seconds for 700K messages)."""
    def build():
        idx = {}
        for f in files:
            with open(f, "rb") as fh:
                off = 0
                for line in fh:
                    m = DAYRE.search(line, 0, 400)
                    if m:
                        idx.setdefault(m.group(1).decode(), []).append((f, off))
                    off += len(line)
        return idx
    return _cached("texts", _mkey(files), build)


def texts(frm, to, c, cap=30):
    files = [f for f in c["texts"] if os.path.isfile(f)]
    if not files:
        return []
    idx, erica, seen, rows = _text_index(files), set(c["erica"]), set(), []
    for d in _days(frm, to):
        for f, off in idx.get(d, []):
            with open(f, "rb") as fh:
                fh.seek(off)
                try:
                    m = json.loads(fh.readline())
                except ValueError:
                    continue
            t = (m.get("text") or "").strip()
            if not t or m.get("id") in seen or re.fullmatch(r"\d{3,6}", str(m.get("chat") or "")):
                continue
            seen.add(m.get("id"))
            rank = 0 if (m.get("chat") in erica or m.get("from") in erica) else 1 if CARE.search(t) or m.get("chat_name") else 2
            rows.append((rank, m))
    if len(rows) > cap:
        rows.sort(key=lambda r: (r[0], r[1].get("utc") or ""))
        rows = rows[:cap]
    rows.sort(key=lambda r: r[1].get("utc") or "")
    out = []
    for _, m in rows:
        who = m.get("from_name") or m.get("from") or "?"
        to_ = m.get("chat_name") or ("" if m.get("from") != "me" else _name_of(m.get("chat"), c))
        out.append({"id": "t:" + str(m.get("id")), "kind": "text", "when": m.get("local") or "",
                    "title": "Text from %s%s" % (who, (" to " + to_) if to_ else ""),
                    "text": (m.get("text") or "")[:300], "attachments": len(m.get("attachments") or [])})
    return out


def _name_of(chat, c):
    return (c.get("names") or {}).get(chat, "Erica" if chat in c["erica"] else "")


# ---------- photo and video library ----------
def _stem(s):
    s = os.path.splitext(os.path.basename(str(s or "")))[0].upper()
    s = re.sub(r"[ _]\d$", "", s)
    return re.sub(r"[^A-Z0-9]", "", s)


def _gallery_stems():
    try:
        d = json.load(open(os.path.join(HERE, "local", "photos", "photos.json")))
        return {_stem(i.get("file")) for i in d.get("items", [])}
    except (OSError, ValueError):
        return set()


def _library(root):
    f = os.path.join(root, "items.jsonl")
    def build():
        by = {}
        for line in open(f, encoding="utf-8"):
            try:
                i = json.loads(line)
            except ValueError:
                continue
            if i.get("hidden") or (i.get("taken_utc") or "").startswith("1970") or not i.get("taken_local"):
                continue
            by.setdefault(i["taken_local"][:10], []).append(i)
        return by
    return _cached("photos", _mkey([f]), build)


def _look(root, uuid):
    for sub in ("looks_deep", "looks"):
        try:
            return json.load(open(os.path.join(root, sub, uuid + ".json"))).get("look") or {}
        except (OSError, ValueError):
            pass
    return {}


def _transcript(root, uuid, cap=500):
    try:
        lines = [l.strip() for l in open(os.path.join(root, "transcripts", uuid, "transcript.txt"), encoding="utf-8")
                 if l.strip() and not l.startswith("#")]
    except OSError:
        return ""
    t = " ".join(re.sub(r"^\[[\d:]+\]\s*", "", l) for l in lines)
    return t if len(re.sub(r"[^A-Za-z]", "", t)) > 12 else ""


def photos(frm, to, c, cap=16):
    root = c.get("photos") or ""
    if not os.path.isfile(os.path.join(root, "items.jsonl")):
        return []
    lib, gal, out = _library(root), _gallery_stems(), []
    for d in _days(frm, to):
        for i in lib.get(d, []):
            if _stem(i.get("name")) in gal or _stem(i.get("uuid")) in gal:
                continue   # already in her gallery
            out.append(i)
    out.sort(key=lambda i: (not i.get("people"), not i.get("favorite"), bool(i.get("screenshot")), i.get("taken_local")))
    rows = []
    for i in out[:cap]:
        lk = _look(root, i["uuid"])
        tr = _transcript(root, i["uuid"]) if i.get("kind") == "video" else ""
        bits = [lk.get("summary") or ""]
        if tr:
            bits.append("What's said in it: " + tr)
        rows.append({"id": "p:" + i["uuid"], "kind": i.get("kind") or "photo", "when": i["taken_local"][:16].replace("T", " "),
                     "title": ("Video" if i.get("kind") == "video" else "Screenshot" if i.get("screenshot") else "Photo") +
                              (", %d s" % i["seconds"] if i.get("seconds") else "") + (" · " + i["place"].split(",")[0] if i.get("place") else ""),
                     "people": i.get("people") or [], "text": " ".join(b for b in bits if b)[:700],
                     "medical": bool(lk.get("medical_setting")), "described": bool(lk)})
    rows.sort(key=lambda r: r["when"])
    return rows


def image(uuid, size="thumb"):
    """A screen copy of a library photo (or a video's first frame), metadata dropped; made once, outside this folder."""
    c = conf()
    if not c or not UUID.match(uuid or ""):
        raise KeyError("no such photo")
    px = 360 if size == "thumb" else 1400
    cache = os.path.join(c.get("cache") or os.path.join(c["photos"], "storycache"), "thumb" if px == 360 else "web")
    out = os.path.join(cache, uuid + ".jpg")
    if os.path.isfile(out):
        return out
    src = next((f for f in glob.glob(os.path.join(c["photos"], "originals", uuid[0], uuid + ".*"))), None)
    if not src:
        raise KeyError("this one isn't downloaded yet")
    os.makedirs(cache, exist_ok=True)
    tmp = out + ".tmp.jpg"
    if os.path.splitext(src)[1].lower() in (".mov", ".mp4", ".m4v"):
        d = os.path.join(cache, ".ql")
        os.makedirs(d, exist_ok=True)
        subprocess.run(["qlmanage", "-t", "-s", str(px), "-o", d, src], capture_output=True, timeout=60)
        png = os.path.join(d, os.path.basename(src) + ".png")
        if not os.path.isfile(png):
            raise KeyError("no picture for this video")
        subprocess.run(["sips", "-s", "format", "jpeg", png, "--out", tmp], capture_output=True, timeout=60)
        os.remove(png)
    else:
        subprocess.run(["sips", "-s", "format", "jpeg", "-Z", str(px), src, "--out", tmp], capture_output=True, timeout=60)
    if not os.path.isfile(tmp):
        raise KeyError("couldn't make a picture")
    # re-save without EXIF (place, camera) when Pillow is there; sips keeps the rotation already applied
    if os.path.isfile(PILLOW):
        r = subprocess.run([PILLOW, "-I", "-c", "import sys\nfrom PIL import Image, ImageOps\nim=ImageOps.exif_transpose(Image.open(sys.argv[1])).convert('RGB')\n"
                            "im.save(sys.argv[2],'JPEG',quality=85)", tmp, out], capture_output=True, timeout=60)
        if r.returncode == 0:
            os.remove(tmp)
            return out
    os.replace(tmp, out)
    return out


def suggest(b, teller, sid):
    uuid = str(b.get("uuid") or "")
    if not UUID.match(uuid):
        raise ValueError("not a library photo")
    with open(SUGGEST, "a", encoding="utf-8") as f:
        f.write(json.dumps({"uuid": uuid, "at": datetime.datetime.now().isoformat(timespec="seconds"),
                            "teller": teller, "session": sid, "photo_on_screen": b.get("photo")}) + "\n")
    return {"ok": True}


# ---------- recordings ----------
def _calls(root):
    dirs = sorted(glob.glob(os.path.join(root, "*", "notes.json")))
    def build():
        out = []
        for nf in dirs:
            d = os.path.dirname(nf)
            try:
                n = json.load(open(nf))
            except (OSError, ValueError):
                continue
            try:
                w = json.load(open(os.path.join(d, "when.json")))
            except (OSError, ValueError):
                w = {}
            con = w.get("conclusion") or {}
            day = con.get("date_local") or (w.get("file_time") or os.path.basename(d))[:10]
            out.append({"id": "c:" + os.path.basename(d), "day": day, "sure": con.get("confidence") or "unsure",
                        "title": n.get("title") or "", "summary": n.get("summary") or ""})
        return out
    return _cached("calls", tuple(_mkey(dirs)), build)


def calls(frm, to, c, pad=3, cap=6):
    root = c.get("calls") or ""
    if not os.path.isdir(root):
        return []
    a = (datetime.date.fromisoformat(frm) - datetime.timedelta(pad)).isoformat()
    b = (datetime.date.fromisoformat(to) + datetime.timedelta(pad)).isoformat()
    rows = [x for x in _calls(root) if a <= x["day"] <= b]
    return [{"id": x["id"], "kind": "recording", "when": x["day"], "title": "Recording: " + x["title"] + ("" if x["sure"] in ("high", "confirmed") else " (date %s)" % x["sure"]),
             "text": x["summary"][:700]} for x in rows[:cap]]


# ---------- email ----------
def _email(files):
    def build():
        by = {}
        for f in files:
            for line in open(f, encoding="utf-8"):
                try:
                    m = json.loads(line)
                except ValueError:
                    continue
                by.setdefault((m.get("date") or "")[:10], []).append(m)
        return by
    return _cached("email", _mkey(files), build)


def email(frm, to, c, cap=8):
    files = [f for f in c["email"] if os.path.isfile(f)]
    if not files:
        return []
    by, out = _email(files), []
    for d in _days(frm, to):
        for m in by.get(d, []):
            fr = (m.get("from") or [{}])[0]
            addr = fr.get("email") or ""
            if BULK.search(addr) or "unsubscribe" in (m.get("snippet") or "").lower():
                continue
            out.append({"id": "e:" + str(m.get("id")), "kind": "email", "when": (m.get("date") or "")[:16].replace("T", " "),
                        "title": "Email from %s: %s" % (fr.get("name") or addr, m.get("subject") or "(no subject)"),
                        "text": (m.get("snippet") or "")[:300]})
    return out[:cap]


# ---------- all together ----------
def clues(frm, to, sources):
    """Every clue for a date range from the sources ticked, minus the never-use list."""
    c = conf()
    if not c:
        return []
    no, out = never(), []
    for s, fn in (("texts", texts), ("photos", photos), ("calls", calls), ("email", email)):
        if s in sources:
            try:
                out += [x for x in fn(frm, to, c) if x["id"] not in no]
            except (OSError, ValueError) as e:
                out.append({"id": "", "kind": "error", "title": "%s couldn't be read: %s" % (s, e), "text": ""})
    return [x for x in out if x["id"]]


def prompt_block(rows):
    """The clues as Claude sees them, each with a short handle (M1, M2...) to name in "why"."""
    lines = ["[Private memory clues: the storyteller turned on 'Beyond the gallery', so you may use these. They come from the family's "
             "own texts, photo and video library (descriptions made by a computer, not by the family), recordings and email around this "
             "photo's date. You may build ONE question on ONE clue when it helps them remember: say what it is plainly ('That night you "
             "texted Nina...'), quote at most a short phrase, and put its handle in \"why\". A hard or painful clue is fine, like any "
             "tough question: give a short heads-up first. Never guess who is in a library photo; use only the names given. If no clue "
             "helps, leave \"why\" empty and ask as usual.]"]
    for n, r in enumerate(rows, 1):
        lines.append("M%d · %s · %s%s: %s" % (n, r["when"], r["title"], (" · people: " + ", ".join(r["people"])) if r.get("people") else "",
                                              r.get("text") or ""))
    return "\n".join(lines)
