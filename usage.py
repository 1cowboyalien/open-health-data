"""Usage statistics and a health meter for serve_viewer.py (Python standard library only).

What is kept (in local/usage.sqlite, git-ignored, private):
- hits:   one row per request: UTC time, IP, visitor ID, method, path, status, bytes, response ms,
          user agent, referer. Paths of scan/slide files are shortened to their folder
          (/imaging/..., /pathology/...), and query strings are dropped.
- events: what the page itself reports (usage.js): page open/close, a once-a-minute "still open"
          mark while the tab is showing, seconds on the page, which
          controls and panels were used (only their code names, e.g. "click:txHide",
          "show:mrd"), screen size. Never health values, test names, or Ask-chat text.
The visitor ID is a random cookie (ohd_vid) the server gives each browser, so the same browser
is recognised on later visits. Clearing cookies or a private window looks like a new browser.
Names the family gives to browsers and addresses on /stats are kept in local/usage_names.json.

Rows older than KEEP_DAYS are deleted, and the table is capped at MAX_ROWS.
"""
import ipaddress
import json
import os
import queue
import re
import secrets
import shutil
import socket
import sqlite3
import subprocess
import threading
import time

KEEP_DAYS = 400
MAX_ROWS = 1_000_000
PAGE_PATHS = ("/", "/labs.html")
STARTED = time.time()
EV_OK = re.compile(r"^[A-Za-z0-9_:.\-+]{0,48}$")
EV_TYPES = {"open", "close", "click", "show", "toggle", "hidden", "alive"}
NOW_SECS = 300            # "watching now" = the page reported or asked for something this recently
NAME_KEY = re.compile(r"^(b:[A-Za-z0-9_\-]{6,10}|ip:[0-9A-Fa-f:.]{3,45})$")
NAME_LOCK = threading.Lock()
PAGE_NAMES = {"/pathology-slides": "slides", "/pathology-review": "review", "/story": "story",
              "/consent": "consent", "/ask/api/chat": "Ask", "/protein-music": "music"}


def norm_path(p):
    p = p.split("?")[0].split("#")[0]
    for pre in ("/imaging/", "/pathology/"):
        if p.startswith(pre):
            return pre + "…"
    return p[:80]


def client_ip(h):
    """The visitor's address. A forwarding header is trusted only from this Mac (a local tunnel or
    proxy); then the visitor counts as outside. Returns (ip, came_through_proxy)."""
    peer = h.client_address[0]
    if peer.startswith("::ffff:"):
        peer = peer[7:]
    try:
        loop = ipaddress.ip_address(peer).is_loopback
    except ValueError:
        loop = False
    if loop:
        for k in ("Cf-Connecting-Ip", "X-Real-Ip", "X-Forwarded-For"):
            v = h.headers.get(k)
            if v:
                return v.split(",")[0].strip()[:64], True
    return peer, False


REFRESH_UA = "ericarecords-views-refresher"


def from_this_mac(h):
    """True when the request was made on this Mac itself and not passed on by a tunnel or proxy."""
    ip, proxied = client_ip(h)
    try:
        return not proxied and ipaddress.ip_address(ip).is_loopback
    except ValueError:
        return False


def is_refresher(h):
    """The private views site (another server on this Mac) fetches the page every 3 minutes to keep
    its own copy fresh. That is not a visit, so it is not logged. Older copies of that server send
    no name: a cookie-less GET / with no user agent from this Mac is the same thing."""
    if not from_this_mac(h) or h.command != "GET" or h.path.split("?")[0] != "/":
        return False
    ua = h.headers.get("User-Agent") or ""
    return ua == REFRESH_UA or (not ua and not h.headers.get("Cookie"))


def log_ip(h):
    """The address to write in the log. The private views site passes its visitor's address in
    X-Views-Client; it is used for the log only (never for deciding who is at home), and only
    when the request really comes from this Mac."""
    ip, _ = client_ip(h)
    v = (h.headers.get("X-Views-Client") or "").strip()
    if v and from_this_mac(h):
        try:
            return str(ipaddress.ip_address(v))
        except ValueError:
            pass
    return ip


def via(h):
    """'views' when the private views site passed this request on (it adds X-Views-Client), else ''."""
    return "views" if h.headers.get("X-Views-Client") and from_this_mac(h) else ""


# Rows that came through the private views site. Before 2026-11-28 it passed on no header and no
# user agent, so its visitors' rows were: this Mac, no user agent, with a visitor cookie.
VIA_VIEWS_SQL = "(via = 'views' OR (ip IN ('127.0.0.1', '::1') AND ua = '' AND vid != ''))"


def is_lan(ip):
    try:
        a = ipaddress.ip_address(ip)
        return a.is_private or a.is_loopback or a.is_link_local
    except ValueError:
        return False


def is_local_request(h):
    ip, proxied = client_ip(h)
    return not proxied and is_lan(ip)


def visitor_id(h):
    m = re.search(r"(?:^|;\s*)ohd_vid=([A-Za-z0-9_\-]{8,32})", h.headers.get("Cookie") or "")
    return m.group(1) if m else ""


def new_visitor_id():
    return secrets.token_urlsafe(12)


def device(ua):
    """Rough device and browser from a user agent string."""
    u = ua or ""
    bots = [("ChatGPT", r"ChatGPT|GPTBot|OAI-SearchBot"), ("Claude", r"Claude|anthropic"),
            ("Google bot", r"Googlebot|Google-"), ("Bing bot", r"bingbot"), ("curl", r"^curl/"),
            ("Python script", r"python-|Python-urllib|aiohttp|httpx"), ("Go program", r"Go-http"),
            ("scanner", r"zgrab|masscan|Nmap|censys|Expanse|nuclei|InternetMeasurement|scan")]
    for name, rx in bots:
        if re.search(rx, u, re.I):
            return "bot", name
    if not u:
        return "bot", "no user agent"
    if re.search(r"bot|crawl|spider|fetch|preview", u, re.I):
        return "bot", re.sub(r"[/ ].*", "", u)[:30]
    os_ = ("iPhone" if "iPhone" in u else "iPad" if "iPad" in u else "Android" if "Android" in u
           else "Windows" if "Windows" in u else "Mac" if "Macintosh" in u else "Linux" if "Linux" in u
           else "other")
    br = ("Edge" if "Edg/" in u else "Firefox" if re.search(r"Firefox|FxiOS", u)
          else "Chrome" if re.search(r"Chrome|CriOS", u) else "Safari" if "Safari" in u else "other")
    return os_, br


def os_version(ua):
    """The system version a user agent states, e.g. "iOS 18.7" or "macOS 10.15" (browsers often
    freeze this number, so it is a hint, not a fact)."""
    u = ua or ""
    for name, rx in (("iOS", r"(?:iPhone )?OS (\d+[_.]\d+)"), ("Android", r"Android (\d+(?:\.\d+)?)"),
                     ("macOS", r"Mac OS X (\d+[_.]\d+)"), ("Windows", r"Windows NT (\d+\.\d+)")):
        m = re.search(rx, u)
        if m and (name != "iOS" or re.search(r"iPhone|iPad", u)):
            return name + " " + m.group(1).replace("_", ".")
    return ""


class Usage:
    def __init__(self, path):
        self.path = path
        self.q = queue.Queue(maxsize=20000)
        self.dropped = 0
        db = self.connect()
        db.executescript("""
            CREATE TABLE IF NOT EXISTS hits(t REAL, ip TEXT, vid TEXT, method TEXT, path TEXT,
                status INT, bytes INT, ms REAL, ua TEXT, ref TEXT);
            CREATE INDEX IF NOT EXISTS hits_t ON hits(t);
            CREATE INDEX IF NOT EXISTS hits_vid ON hits(vid, t);
            CREATE TABLE IF NOT EXISTS events(t REAL, ip TEXT, vid TEXT, ev TEXT, detail TEXT,
                ms INT, w INT, h INT);
            CREATE INDEX IF NOT EXISTS events_t ON events(t);
        """)
        for t in ("hits", "events"):   # "views" = came through the private views site (X-Views-Client)
            if "via" not in [c[1] for c in db.execute(f"PRAGMA table_info({t})")]:
                db.execute(f"ALTER TABLE {t} ADD COLUMN via TEXT DEFAULT ''")
        db.commit()
        db.close()
        self.prune()
        threading.Thread(target=self.writer, daemon=True).start()
        self.net_last = None

    def connect(self):
        db = sqlite3.connect(self.path, timeout=10)
        db.execute("PRAGMA journal_mode=WAL")
        return db

    # ---- writing (one background thread, so requests never wait on the disk) ----
    def put(self, table, row):
        try:
            self.q.put_nowait((table, row))
        except queue.Full:
            self.dropped += 1

    def hit(self, h, status, nbytes, ms, vid):
        ip = log_ip(h)
        self.put("hits", (time.time(), ip, vid, h.command, norm_path(h.path), status, nbytes,
                          round(ms, 1), (h.headers.get("User-Agent") or "")[:300],
                          (h.headers.get("Referer") or "")[:200], via(h)))

    def events(self, h, vid, body):
        ip = log_ip(h)
        now = time.time()
        w, ht = body.get("w"), body.get("h")
        w = int(w) if isinstance(w, (int, float)) else None
        ht = int(ht) if isinstance(ht, (int, float)) else None
        n = 0
        for e in (body.get("events") or [])[:60]:
            ev, d = str(e.get("ev", "")), str(e.get("d", ""))
            if ev not in EV_TYPES or not EV_OK.match(d):
                continue
            ms = e.get("ms")
            ms = int(ms) if isinstance(ms, (int, float)) and 0 <= ms < 7 * 86400_000 else None
            self.put("events", (now, ip, vid, ev, d, ms, w, ht, via(h)))
            n += 1
        return n

    def writer(self):
        db = self.connect()
        last_prune = time.time()
        while True:
            items = [self.q.get()]
            time.sleep(0.5)
            while not self.q.empty() and len(items) < 5000:
                items.append(self.q.get_nowait())
            try:
                for table in ("hits", "events"):
                    rows = [r for t, r in items if t == table]
                    if rows:
                        db.executemany(f"INSERT INTO {table} VALUES ({','.join('?' * len(rows[0]))})", rows)
                db.commit()
            except sqlite3.Error as e:
                print("usage log write failed:", e)
            if time.time() - last_prune > 6 * 3600:
                self.prune()
                last_prune = time.time()

    def prune(self):
        db = self.connect()
        cut = time.time() - KEEP_DAYS * 86400
        for t in ("hits", "events"):
            db.execute(f"DELETE FROM {t} WHERE t < ?", (cut,))
            n = db.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
            if n > MAX_ROWS:
                db.execute(f"DELETE FROM {t} WHERE rowid IN (SELECT rowid FROM {t} ORDER BY t LIMIT ?)",
                           (n - MAX_ROWS,))
        db.commit()
        db.close()

    # ---- names the family gives to browsers and addresses (private file next to the log) ----
    def names_path(self):
        return os.path.join(os.path.dirname(self.path), "usage_names.json")

    def names(self):
        n = load_conf(self.names_path())
        return n if isinstance(n, dict) else {}

    def set_name(self, key, name):
        """key is 'b:<first 10 letters of a visitor ID>' or 'ip:<address>'; an empty name removes it."""
        key, name = str(key)[:80], " ".join(str(name).split())[:40]
        if not NAME_KEY.match(key):
            return False
        with NAME_LOCK:
            n = self.names()
            if name:
                n[key] = name
            else:
                n.pop(key, None)
            tmp = self.names_path() + ".tmp"
            with open(tmp, "w") as f:
                json.dump(n, f, indent=1, sort_keys=True)
            os.replace(tmp, self.names_path())
        return True

    # ---- report ----
    def stats(self, rng="day"):
        """Who counts as what:
        - viewer: a browser whose page script reported back at least once (usage.js ran), so a real
          browser showed the page. New = first seen ever inside the period; returning = seen before it.
          The Claude app's own browser pane is listed with a tag and left out of the counts.
        - automatic: checkers, scripts, link-preview fetchers and scanners (by user agent).
        - no script: opened the page with a browser-like user agent, but the page never reported
          (a preview fetcher posing as a browser, a blocked script, or a visit before /stats existed)."""
        span, step = {"hour": (3600, 300), "day": (86400, 3600), "week": (7 * 86400, 6 * 3600),
                      "month": (30 * 86400, 86400)}.get(rng, (86400, 3600))
        now = time.time()
        db = self.connect()
        db.row_factory = sqlite3.Row
        pv = "path IN ('/', '/labs.html') AND method = 'GET' AND status = 200"
        names = self.names()
        real = {r[0] for r in db.execute("SELECT DISTINCT vid FROM events WHERE vid != ''")}
        private = {r[0] for r in db.execute(f"SELECT DISTINCT vid FROM hits WHERE {VIA_VIEWS_SQL}")}
        private |= {r[0] for r in db.execute("SELECT DISTINCT vid FROM events WHERE via = 'views' AND vid != ''")}
        # The Claude app's own browser pane (used when Claude checks the viewer) is listed, not counted.
        claude = {r[0] for r in db.execute("SELECT DISTINCT vid FROM hits WHERE ua LIKE '%Claude/%' AND vid != ''")}
        people_ids = real - claude
        first = {r[0]: r[1] for r in db.execute(
            "SELECT vid, MIN(t) FROM hits WHERE vid != '' GROUP BY vid")}
        ip_first = {r[0]: r[1] for r in db.execute(f"SELECT ip, MIN(t) FROM hits WHERE {pv} GROUP BY ip")}
        # Whole-history figures for real viewers: page views and on how many different days they came.
        ever = {r[0]: (r[1] or 0, r[2]) for r in db.execute(f"""SELECT vid, SUM({pv}),
                COUNT(DISTINCT date(t, 'unixepoch', 'localtime')) FROM hits
                WHERE vid IN (SELECT DISTINCT vid FROM events WHERE vid != '') GROUP BY vid""")}

        def summary(since):
            r = db.execute(f"""SELECT COUNT(*) req, SUM({pv}) views, COALESCE(SUM(bytes),0) bytes,
                SUM(status >= 500) err5, SUM(status >= 400 AND status < 500) err4,
                COUNT(DISTINCT CASE WHEN {pv} THEN ip END) ips
                FROM hits WHERE t >= ?""", (since,)).fetchone()
            seen = {v[0]: v[1] for v in db.execute(
                f"SELECT vid, COUNT(*) FROM hits WHERE t >= ? AND vid != '' AND {pv} GROUP BY vid", (since,))}
            people = [v for v in seen if v in people_ids]
            new = sum(1 for v in people if first.get(v, 0) >= since)
            tp = db.execute("SELECT COALESCE(SUM(ms),0) FROM events WHERE t >= ? AND ev IN ('close','hidden')",
                            (since,)).fetchone()[0]
            pviews = sum(seen[v] for v in people)
            return {"requests": r["req"], "views": r["views"] or 0, "bytes": r["bytes"],
                    "errors5": r["err5"] or 0, "errors4": r["err4"] or 0, "ips": r["ips"],
                    "viewers": len(people), "newViewers": new, "returning": len(people) - new,
                    "cameBack": sum(1 for v in people if ever.get(v, (0, 0))[1] >= 2),
                    "privateSite": sum(1 for v in people if v in private),
                    "viewerViews": pviews, "otherViews": (r["views"] or 0) - pviews,
                    "otherBrowsers": len(seen) - len(people), "secondsOnPage": round(tp / 1000)}

        cards = {k: summary(now - s) for k, s in (("hour", 3600), ("day", 86400), ("month", 30 * 86400))}
        since = now - span
        start = since - since % step
        buckets = []
        for b0 in range(int(start), int(now) + 1, step):
            buckets.append({"t": b0, "views": 0, "viewers": 0, "newViewers": 0, "viewerViews": 0,
                            "requests": 0, "bytes": 0})
        idx = {b["t"]: b for b in buckets}
        for r in db.execute(f"""SELECT CAST(t / ? AS INT) * ? b, COUNT(*) n, SUM({pv}) v, SUM(bytes) nb
                FROM hits WHERE t >= ? GROUP BY b""", (step, step, start)):
            if r["b"] in idx:
                idx[r["b"]].update(requests=r["n"], views=r["v"] or 0, bytes=r["nb"] or 0)
        for r in db.execute(f"""SELECT CAST(t / ? AS INT) * ? b, vid, SUM({pv}) v FROM hits
                WHERE t >= ? AND vid != '' GROUP BY b, vid""", (step, step, start)):
            b = idx.get(r["b"])
            if b and r["vid"] in people_ids:
                b["viewers"] += 1
                b["viewerViews"] += r["v"] or 0
                if first.get(r["vid"], 0) >= r["b"]:
                    b["newViewers"] += 1

        feats = {}
        for r in db.execute("""SELECT ev || ':' || detail k, COUNT(*) n, COUNT(DISTINCT vid) u
                FROM events WHERE t >= ? AND ev IN ('click','show','toggle') GROUP BY k""", (since,)):
            feats[r["k"]] = [r["n"], r["u"]]
        for label, cond in (("Ask chat: questions", "path = '/ask/api/chat' AND method = 'POST'"),
                            ("MRI viewer: scan files", "path = '/imaging/…'"),
                            ("Pathology: slide photos", "path = '/pathology/…'"),
                            ("Shared edits saved", "path = '/api/edits' AND method = 'POST' AND status = 200")):
            r = db.execute(f"SELECT COUNT(*), COUNT(DISTINCT vid) FROM hits WHERE t >= ? AND {cond}",
                           (since,)).fetchone()
            if r[0]:
                feats[label] = [r[0], r[1]]
        top = sorted(feats.items(), key=lambda kv: -kv[1][0])[:30]

        screens = [list(r) for r in db.execute("""SELECT w || '×' || h s, COUNT(DISTINCT vid) FROM events
                WHERE t >= ? AND ev = 'open' AND w > 0 GROUP BY s ORDER BY 2 DESC LIMIT 8""", (since,))]

        # ---- who: one entry per browser (visitor ID), or per address when there is no ID ----
        who = {}
        for r in db.execute(f"""SELECT vid, ip, ua, MAX(t) last, SUM({pv}) views, COUNT(*) req,
                COALESCE(SUM(bytes),0) bytes FROM hits WHERE t >= ? GROUP BY vid, ip, ua""", (since,)):
            k = r["vid"] or "ip:" + r["ip"]
            w = who.setdefault(k, {"vid": r["vid"], "ips": {}, "ua": "", "uaT": 0, "last": 0, "views": 0,
                                   "req": 0, "bytes": 0, "pages": set()})
            w["ips"][r["ip"]] = max(w["ips"].get(r["ip"], 0), r["last"])
            if r["last"] > w["uaT"] and r["ua"]:
                w["ua"], w["uaT"] = r["ua"], r["last"]
            w["last"] = max(w["last"], r["last"])
            w["views"] += r["views"] or 0
            w["req"] += r["req"]
            w["bytes"] += r["bytes"]
        for r in db.execute("""SELECT DISTINCT vid, ip, path FROM hits WHERE t >= ? AND status = 200
                AND path IN ('/pathology-slides', '/pathology-review', '/story', '/consent', '/ask/api/chat', '/protein-music')""",
                            (since,)):
            w = who.get(r["vid"] or "ip:" + r["ip"])
            if w:
                w["pages"].add(PAGE_NAMES[r["path"]])
        secs, ev_last, scr = {}, {}, {}
        for r in db.execute("""SELECT vid, SUM(CASE WHEN ev IN ('close','hidden') THEN ms ELSE 0 END), MAX(t)
                FROM events WHERE t >= ? AND vid != '' GROUP BY vid""", (since,)):
            secs[r[0]], ev_last[r[0]] = (r[1] or 0) / 1000, r[2]
        for r in db.execute("""SELECT vid, detail, MAX(t) FROM events WHERE ev = 'open'
                AND detail LIKE 'screen-%' AND vid != '' GROUP BY vid"""):   # detail of the newest row
            scr[r[0]] = r[1][7:]

        def ip_list(w):
            ips = sorted(w["ips"], key=lambda i: -w["ips"][i])
            return [{"ip": i, "name": names.get("ip:" + i, ""), "lan": is_lan(i)} for i in ips[:6]], len(ips)

        viewers, noscript, auto = [], [], {}
        for k, w in who.items():
            vid = w["vid"]
            kind, br = device(w["ua"])
            last = max(w["last"], ev_last.get(vid, 0))
            if vid in real:
                ips, nips = ip_list(w)
                fst = first.get(vid)
                viewers.append({
                    "id": vid[:6], "key": "b:" + vid[:10], "name": names.get("b:" + vid[:10], ""),
                    "ips": ips, "ipCount": nips, "where": "LAN" if all(is_lan(i) for i in w["ips"]) else "internet",
                    "device": kind, "browser": br, "os": os_version(w["ua"]), "ua": w["ua"],
                    "screen": scr.get(vid, ""), "first": fst, "last": last, "viewsInRange": w["views"],
                    "viewsEver": ever.get(vid, (0, 0))[0], "daysEver": ever.get(vid, (0, 0))[1],
                    "bytes": w["bytes"], "secondsOnPage": round(secs.get(vid, 0)),
                    "newInRange": bool(fst and fst >= since), "pages": sorted(w["pages"]),
                    "privateSite": vid in private,
                    "now": now - last < NOW_SECS, "claude": vid in claude})
            elif kind == "bot":
                lan = all(is_lan(i) for i in w["ips"])
                loop = all(i in ("127.0.0.1", "::1") for i in w["ips"])
                g = auto.setdefault((br, "this Mac" if loop else "home network" if lan else "internet"),
                                    {"views": 0, "req": 0, "last": 0, "ips": set(), "ids": 0})
                g["views"] += w["views"]
                g["req"] += w["req"]
                g["last"] = max(g["last"], w["last"])
                g["ips"].update(w["ips"])
                g["ids"] += 1
            elif w["views"] or w["pages"]:
                ips, nips = ip_list(w)
                noscript.append({"id": vid[:6] if vid else "no cookie", "ips": ips, "ipCount": nips,
                                 "where": "LAN" if all(is_lan(i) for i in w["ips"]) else "internet",
                                 "device": kind, "browser": br, "os": os_version(w["ua"]), "ua": w["ua"],
                                 "first": first.get(vid) if vid else ip_first.get(k[3:]), "last": w["last"],
                                 "views": w["views"], "pages": sorted(w["pages"])})
        viewers.sort(key=lambda v: -v["last"])
        noscript.sort(key=lambda v: -v["last"])
        automatic = sorted(({"what": k[0], "from": k[1], "views": g["views"], "requests": g["req"],
                             "last": g["last"], "ids": g["ids"], "ips": sorted(g["ips"])[:4],
                             "ipCount": len(g["ips"])} for k, g in auto.items()),
                           key=lambda a: -a["requests"])

        # ---- addresses: every address a real viewer came from in the period ----
        addr = {}
        for k, w in who.items():
            if w["vid"] not in people_ids:
                continue
            label = names.get("b:" + w["vid"][:10]) or w["vid"][:6]
            for ip, t in w["ips"].items():
                a = addr.setdefault(ip, {"ip": ip, "name": names.get("ip:" + ip, ""), "lan": is_lan(ip),
                                         "last": 0, "browsers": []})
                a["last"] = max(a["last"], t)
                a["browsers"].append(label)
        addresses = sorted(addr.values(), key=lambda a: (-len(a["browsers"]), -a["last"]))[:80]
        db.close()
        return {"now": now, "range": rng, "span": span, "step": step, "cards": cards,
                "timeline": buckets, "features": top, "screens": screens,
                "viewers": viewers[:200], "viewerCount": sum(1 for v in viewers if not v["claude"]),
                "noscript": noscript[:60], "noscriptCount": len(noscript),
                "automatic": automatic[:30], "addresses": addresses, "nowSecs": NOW_SECS,
                "health": self.health()}

    # ---- health meter ----
    def health(self):
        now = time.time()
        out = {}
        cores = os.cpu_count() or 1
        l1, l5, l15 = os.getloadavg()
        out["cpu"] = {"load1": round(l1, 2), "load5": round(l5, 2), "load15": round(l15, 2), "cores": cores,
                      "pct": round(100 * l1 / cores), "level": level(l1 / cores, .7, 1.0),
                      "how": "measured: 1-minute load average ÷ CPU cores"}
        try:
            txt = subprocess.run(["memory_pressure", "-Q"], capture_output=True, text=True, timeout=5).stdout
            free = int(re.search(r"free percentage:\s*(\d+)", txt).group(1))
            total = int(subprocess.run(["sysctl", "-n", "hw.memsize"], capture_output=True, text=True,
                                       timeout=5).stdout)
            out["memory"] = {"usedPct": 100 - free, "totalGB": round(total / 2**30),
                             "level": level((100 - free) / 100, .80, .92),
                             "how": "measured: macOS memory_pressure (free percentage)"}
        except Exception:  # noqa: BLE001
            out["memory"] = {"level": "unknown"}
        disks = []
        for name, p in (("ssd70 (data)", "/Volumes/ssd70"), ("Mac disk", "/")):
            try:
                d = shutil.disk_usage(p)
                used = d.used / d.total
                disks.append({"name": name, "freeGB": round(d.free / 1e9), "totalGB": round(d.total / 1e9),
                              "usedPct": round(100 * used), "level": level(used, .85, .95)})
            except OSError:
                pass
        out["disks"] = disks
        try:
            bt = subprocess.run(["sysctl", "-n", "kern.boottime"], capture_output=True, text=True,
                                timeout=5).stdout
            boot = int(re.search(r"sec = (\d+)", bt).group(1))
        except Exception:  # noqa: BLE001
            boot = None
        out["uptime"] = {"server": round(now - STARTED), "mac": round(now - boot) if boot else None,
                         "threads": threading.active_count(), "queued": self.q.qsize(), "dropped": self.dropped}
        db = self.connect()
        rows = db.execute("SELECT ms, status, bytes, t, path FROM hits WHERE t >= ?", (now - 300,)).fetchall()
        ms = sorted(r[0] for r in rows if not r[4].startswith("/ask/"))
        n = len(rows)
        avg = sum(ms) / len(ms) if ms else 0
        p95 = ms[min(len(ms) - 1, int(.95 * len(ms)))] if ms else 0
        e5 = sum(1 for r in rows if r[1] >= 500)
        out["traffic"] = {"perMin": round(n / 5, 1), "avgMs": round(avg, 1), "p95Ms": round(p95, 1),
                          "errorPct": round(100 * e5 / n, 1) if n else 0, "bytesPerMin": sum(r[2] or 0 for r in rows) / 5,
                          "level": worst(level(p95 / 1000, .5, 2.0), level(e5 / n if n else 0, .01, .05)),
                          "how": "measured: requests in the last 5 minutes (Ask answers left out of the times)"}
        # Busiest minute of the past day = the most this connection has been seen to send.
        peak = db.execute("""SELECT MAX(s) FROM (SELECT SUM(bytes) s FROM hits WHERE t >= ?
                             GROUP BY CAST(t / 60 AS INT))""", (now - 86400,)).fetchone()[0] or 0
        db.close()
        out["connection"] = {"internetMs": tcp_ms(("1.1.1.1", 443)), "internetMs2": tcp_ms(("8.8.8.8", 53)),
                             "peakSendMbps": round(peak * 8 / 60 / 1e6, 2), **self.net_rate()}
        ims = [x for x in (out["connection"]["internetMs"], out["connection"]["internetMs2"]) if x is not None]
        im = min(ims) if ims else None
        out["connection"]["level"] = "red" if im is None else level(im / 1000, .08, .3)
        out["overall"] = worst(*(x.get("level", "green") for x in
                                 [out["cpu"], out["memory"], out["traffic"], out["connection"], *disks]))
        return out

    def net_rate(self):
        """Bytes in/out per second on the main network interface, measured between two refreshes."""
        try:
            iface = re.search(r"interface:\s*(\S+)", subprocess.run(
                ["route", "-n", "get", "default"], capture_output=True, text=True, timeout=5).stdout).group(1)
            for line in subprocess.run(["netstat", "-ibn", "-I", iface], capture_output=True, text=True,
                                       timeout=5).stdout.splitlines()[1:]:
                f = line.split()
                if len(f) >= 10 and f[2].startswith("<Link"):
                    ib, ob = int(f[6]), int(f[9])
                    break
            else:
                return {}
        except Exception:  # noqa: BLE001
            return {}
        now = time.time()
        res = {"iface": iface}
        if self.net_last and self.net_last[0] == iface and now - self.net_last[1] > 1:
            dt = now - self.net_last[1]
            res["inMbps"] = round(max(0, ib - self.net_last[2]) * 8 / dt / 1e6, 2)
            res["outMbps"] = round(max(0, ob - self.net_last[3]) * 8 / dt / 1e6, 2)
            res["overSec"] = round(dt)
        self.net_last = (iface, now, ib, ob)
        return res


def tcp_ms(addr):
    t = time.perf_counter()
    try:
        socket.create_connection(addr, timeout=2).close()
        return round((time.perf_counter() - t) * 1000, 1)
    except OSError:
        return None


def level(x, amber, red):
    return "red" if x >= red else "amber" if x >= amber else "green"


def worst(*levels):
    for lv in ("red", "amber", "green"):
        if lv in levels:
            return lv
    return "unknown"


def load_conf(path):
    try:
        return json.load(open(path))
    except (OSError, ValueError):
        return {}
