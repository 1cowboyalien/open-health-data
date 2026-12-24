"""Liver questions page ("Coach"), served at /liver by serve_viewer.py; this Mac and the home network/VPN only.

Erica hears one question at a time in an ElevenLabs voice, answers out loud (or types), and the answer is saved.
Everything about her lives in private local/liver/ (LIVER_DIR overrides it, for tests):
    questions.json     sections, questions and the coach's spoken lines (never in this repo)
    settings.json      {"voice": "George"}
    voice/<voice>/     spoken lines, made once by ElevenLabs and kept (mp3)
    voice_samples/     one sample per voice, for choosing
    takes/             her recordings (WAV)
    answers.json       {question id: [{at, by, text, how, audio}], ...} plus skips
    answers.md         the same, readable, rewritten on every save
Speech to text is Whisper on this Mac (the calls pipeline's whisper-server on :8866), else the story page's on-device transcriber. ElevenLabs key: the family's key file.
"""
import hashlib
import json
import os
import re
import threading
import time
import urllib.request

import story

HERE = os.path.dirname(os.path.abspath(__file__))
BASE = os.environ.get("LIVER_DIR") or os.path.join(HERE, "local", "liver")
KEY = os.path.expanduser("~/Library/Application Support/ericarecords/elevenlabs.key")
MODEL = "eleven_multilingual_v2"
# ElevenLabs' own stock voices (this key may not browse the voice library, so only these known ids)
VOICES = {
    "George": {"id": "JBFqnCBsd6RMkjVDRZzb", "about": "warm, British, middle-aged"},
    "Daniel": {"id": "onwK4e9ZLuTAKqWW03F9", "about": "British, steady, like a match commentator"},
    "Charlie": {"id": "IKne3meq5aSn9XLyUdCD", "about": "casual and chatty (Australian)"},
    "Harry": {"id": "SOYHLrjzK2X1ezoPC6cr", "about": "younger, energetic"},
}
SETTINGS = {"stability": 0.4, "similarity_boost": 0.8, "style": 0.45, "use_speaker_boost": True}
QID = re.compile(r"[A-Za-z0-9]{1,8}$")
lock = threading.Lock()


def p(*parts):
    return os.path.join(BASE, *parts)


def questions():
    return json.load(open(p("questions.json")))


def available():
    return os.path.isfile(p("questions.json"))


def settings():
    try:
        s = json.load(open(p("settings.json")))
    except (OSError, ValueError):
        s = {}
    if s.get("voice") not in VOICES:
        s["voice"] = ""
    return s


def set_voice(b):
    v = b.get("voice")
    if v not in VOICES:
        raise ValueError("unknown voice")
    with lock:
        s = settings(); s["voice"] = v
        json.dump(s, open(p("settings.json"), "w"), indent=1)
    return s


def answers():
    try:
        return json.load(open(p("answers.json")))
    except (OSError, ValueError):
        return {"answers": {}, "skipped": {}}


def state():
    return {"questions": questions(), "settings": settings(), "answers": answers(),
            "voices": [{"name": k, "about": v["about"], "sample": os.path.isfile(p("voice_samples", "sample_%s.mp3" % k))} for k, v in VOICES.items()]}


# ---------------- the coach's voice ----------------
def line_file(voice, text):
    h = hashlib.sha1((MODEL + json.dumps(SETTINGS, sort_keys=True) + text).encode()).hexdigest()[:16]
    return p("voice", voice, h + ".mp3")


def speak(voice, text):
    """The mp3 for one line in one voice, made by ElevenLabs the first time and kept."""
    if voice not in VOICES:
        raise ValueError("pick a voice first")
    text = str(text or "").strip()[:1200]
    if not text:
        raise ValueError("nothing to say")
    f = line_file(voice, text)
    if os.path.isfile(f) and os.path.getsize(f) > 1000:
        return f
    os.makedirs(os.path.dirname(f), exist_ok=True)
    body = json.dumps({"text": text, "model_id": MODEL, "voice_settings": SETTINGS}).encode()
    req = urllib.request.Request("https://api.elevenlabs.io/v1/text-to-speech/%s?output_format=mp3_44100_128" % VOICES[voice]["id"], body,
                                 {"xi-api-key": open(KEY).read().strip(), "Content-Type": "application/json"})
    data = urllib.request.urlopen(req, timeout=60).read()
    tmp = f + ".part"
    open(tmp, "wb").write(data)
    os.replace(tmp, f)
    return f


def all_lines(q):
    """Every fixed line the page can say, so a voice can be made ready ahead of time."""
    L = q["lines"]
    out = [L["welcome"], L["finish"]] + L["react"] + L["skip"] + L["react_gentle"] + L["skip_gentle"]
    for s in q["sections"]:
        out += [s["intro"], s["end"]] + [x["say"] for x in s["questions"]]
    return out


def line_allowed(text):
    return text in all_lines(questions())


PREP = {}


def prepare(b):
    """Make every line in the chosen voice in the background (about 5,000 characters the first time)."""
    voice = b.get("voice") or settings()["voice"]
    if voice not in VOICES:
        raise ValueError("pick a voice first")
    st = PREP.get(voice)
    if st and st.get("running"):
        return st
    lines = all_lines(questions())
    st = PREP[voice] = {"running": True, "done": 0, "total": len(lines), "error": ""}

    def run():
        for t in lines:
            try:
                speak(voice, t)
            except Exception as e:  # noqa: BLE001
                st["error"] = str(e)[:200]
            st["done"] += 1
        st["running"] = False
    threading.Thread(target=run, daemon=True).start()
    return st


def prepared(voice):
    if voice not in VOICES:
        return {"done": 0, "total": 0}
    lines = all_lines(questions())
    done = sum(1 for t in lines if os.path.isfile(line_file(voice, t)))
    st = PREP.get(voice) or {}
    return {"done": done, "total": len(lines), "running": bool(st.get("running")), "error": st.get("error", "")}


# ---------------- her answers ----------------
def take(qid, data, rate):
    if not QID.match(qid or ""):
        raise ValueError("bad question id")
    if len(data) < 2000:
        raise ValueError("recording too short")
    os.makedirs(p("takes"), exist_ok=True)
    name = "q%s-%s.wav" % (qid, time.strftime("%Y%m%d-%H%M%S"))
    open(p("takes", name), "wb").write(data)
    r = whisper(p("takes", name))
    if r.get("error") or not r.get("text"):   # the Whisper server is down or heard nothing: the Mac's own speech to text
        r2 = story.transcribe(p("takes", name))
        if r2.get("text"):
            r = r2
    return {"audio": name, "text": r.get("text", ""), "error": r.get("error", "")}


WHISPER = os.environ.get("LIVER_WHISPER", "http://127.0.0.1:8866/inference")   # the calls pipeline's local whisper-server
# A short hint of names and words to expect is the private questions file's "whisper_prompt" (never written here).


def whisper(wav):
    """Speech to text on this Mac with Whisper (large-v3-turbo, kept running by the calls pipeline); {"text"} or {"error"}."""
    import uuid
    b = "----liver" + uuid.uuid4().hex
    parts = []
    for k, v in (("response_format", "json"), ("temperature", "0"), ("prompt", questions().get("whisper_prompt", ""))):
        parts.append(('--%s\r\nContent-Disposition: form-data; name="%s"\r\n\r\n%s\r\n' % (b, k, v)).encode())
    parts.append(('--%s\r\nContent-Disposition: form-data; name="file"; filename="a.wav"\r\nContent-Type: audio/wav\r\n\r\n' % b).encode()
                 + open(wav, "rb").read() + b"\r\n")
    parts.append(("--%s--\r\n" % b).encode())
    try:
        req = urllib.request.Request(WHISPER, b"".join(parts), {"Content-Type": "multipart/form-data; boundary=" + b})
        t = json.loads(urllib.request.urlopen(req, timeout=90).read()).get("text", "")
        return {"text": " ".join(x.strip() for x in t.splitlines() if x.strip())}
    except Exception as e:  # noqa: BLE001
        return {"error": "whisper: %s" % e}


def save_answer(b):
    qid = str(b.get("q", ""))
    if not QID.match(qid):
        raise ValueError("bad question id")
    text = str(b.get("text", "")).strip()[:8000]
    audio = str(b.get("audio") or "")
    if audio and not re.match(r"q[A-Za-z0-9]+-\d{8}-\d{6}\.wav$", audio):
        audio = ""
    who = str(b.get("by") or "Erica")[:40]
    with lock:
        a = answers()
        if b.get("skip"):
            a["skipped"][qid] = {"at": time.strftime("%Y-%m-%d %H:%M"), "by": who}
        else:
            if not text:
                raise ValueError("empty answer")
            a["answers"].setdefault(qid, []).append({"at": time.strftime("%Y-%m-%d %H:%M"), "by": who, "text": text,
                                                    "how": "voice" if audio else "typed", "audio": audio})
            a["skipped"].pop(qid, None)
        tmp = p("answers.json.part")
        json.dump(a, open(tmp, "w"), indent=1)
        os.replace(tmp, p("answers.json"))
        write_md(a)
    return a


def delete_answer(b):
    qid, i = str(b.get("q", "")), int(b.get("index", -1))
    with lock:
        a = answers()
        rows = a["answers"].get(qid) or []
        if not 0 <= i < len(rows):
            raise ValueError("no such answer")
        gone = rows.pop(i)
        if not rows:
            a["answers"].pop(qid, None)
        with open(p("deleted.jsonl"), "a") as f:   # kept, never lost
            f.write(json.dumps(dict(gone, q=qid, deleted=time.strftime("%Y-%m-%d %H:%M"))) + "\n")
        json.dump(a, open(p("answers.json"), "w"), indent=1)
        write_md(a)
    return a


def write_md(a):
    q = questions()
    out = ["# Erica's answers to the liver questions", "",
           "Family-reported facts, from the /liver page. Questions: %s." % q.get("source", ""),
           "Log new answers in Cancer/INTAKE.md and add them to the liver note.", ""]
    for s in q["sections"]:
        out += ["## %s. %s" % (s["id"], s["title"]), ""]
        for x in s["questions"]:
            out.append("**%s. %s**" % (x["id"], x["text"]))
            rows = a["answers"].get(x["id"]) or []
            for r in rows:
                out.append("- %s (%s, %s%s): %s" % (r["by"], r["at"], r["how"], ", " + r["audio"] if r.get("audio") else "", r["text"]))
            if not rows:
                out.append("- skipped" if x["id"] in a["skipped"] else "- not answered yet")
            out.append("")
    open(p("answers.md"), "w").write("\n".join(out))


def audio_file(rel):
    """voice/<voice>/<hash>.mp3, voice_samples/sample_<voice>.mp3 or takes/<name>.wav, else None."""
    m = re.match(r"(voice/[A-Za-z]+/[0-9a-f]{16}\.mp3|voice_samples/sample_[A-Za-z]+\.mp3|takes/q[A-Za-z0-9]+-\d{8}-\d{6}\.wav)$", rel or "")
    f = p(m.group(1)) if m else None
    return f if f and os.path.isfile(f) else None


def picture_file(name):
    pics = questions().get("pictures") or {}
    f = pics.get(name)
    return f if f and os.path.isfile(f) else None


# ---------------- private links, for use away from home (gitmed.com) ----------------
# A link is <publicBase>/liver#k=<key>. The page sends the key once (POST /liver/api/unlock) and gets a cookie; only the
# key's fingerprint is kept in local/liver/links.json, so a link is shown once and never written down here.
import hashlib as _hl
import secrets as _sec

PUBLIC_BASE = "https://gitmed.com"
FAILS = {}   # address -> [times of wrong keys], to slow guessing


def _fp(key):
    return _hl.sha256(("liver:" + str(key)).encode()).hexdigest()


def links():
    try:
        return json.load(open(p("links.json")))
    except (OSError, ValueError):
        return []


def key_ok(key):
    if not key or len(key) > 100:
        return False
    fp, today = _fp(key), time.strftime("%Y-%m-%d")
    return any(r["fp"] == fp and not r.get("off") and r.get("until", "9999") >= today for r in links())


def unlock_allowed(addr):
    now = time.time()
    t = [x for x in FAILS.get(addr, []) if now - x < 3600]
    FAILS[addr] = t
    return len(t) < 20


def unlock_failed(addr):
    FAILS.setdefault(addr, []).append(time.time())


def link_main(argv):
    import argparse
    ap = argparse.ArgumentParser(prog="liver.py link", description="Private links to the liver questions page")
    sub = ap.add_subparsers(dest="cmd", required=True)
    n = sub.add_parser("new"); n.add_argument("--name", default=""); n.add_argument("--days", type=int, default=60)
    sub.add_parser("list")
    o = sub.add_parser("off"); o.add_argument("id", type=int)
    o2 = sub.add_parser("on"); o2.add_argument("id", type=int)
    a = ap.parse_args(argv)
    rows = links()
    if a.cmd == "new":
        key = _sec.token_urlsafe(24)
        row = {"id": max([r["id"] for r in rows] or [0]) + 1, "name": a.name, "fp": _fp(key), "made": time.strftime("%Y-%m-%d"),
               "until": time.strftime("%Y-%m-%d", time.localtime(time.time() + a.days * 86400))}
        rows.append(row)
        json.dump(rows, open(p("links.json"), "w"), indent=1)
        print("%s/liver#k=%s" % (PUBLIC_BASE, key))
        print("Link %d (%s) works until %s. This is the only time it is shown. Switch off: python3 liver.py link off %d"
              % (row["id"], a.name or "no name", row["until"], row["id"]))
    elif a.cmd == "list":
        for r in rows:
            print("%d  %-12s made %s  until %s  %s" % (r["id"], r.get("name") or "-", r["made"], r["until"], "OFF" if r.get("off") else "on"))
        if not rows:
            print("no links")
    else:
        for r in rows:
            if r["id"] == a.id:
                r["off"] = a.cmd == "off"
        json.dump(rows, open(p("links.json"), "w"), indent=1)
        print("Link %d is %s." % (a.id, "off" if a.cmd == "off" else "on"))


if __name__ == "__main__":
    import sys
    if sys.argv[1:2] == ["link"]:
        link_main(sys.argv[2:])
    else:
        print("usage: python3 liver.py link new|list|off N|on N")
