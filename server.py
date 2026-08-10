#!/usr/bin/env python3
"""
SimChennai server — serves the game AND fetches live Chennai disaster news.

Why this exists: a browser is not allowed to fetch a news feed from another
website directly (a security rule called CORS). So this tiny server fetches
the news for the page and hands it over from the same address. Nothing to
install — it uses only what ships with Python.

Run:   python server.py
Then:  http://localhost:8778
"""

import http.server
import socketserver
import json
import re
import ssl
import sys
import urllib.request
import urllib.parse
import time
import os
from html import unescape

# Windows consoles default to cp1252 and crash on any non-ASCII character.
# Force UTF-8 so headlines with curly quotes or Tamil text never kill the server.
try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

# Use the port the launcher hands us (PORT env var), else 8778 by default.
# The page only ever calls "/api/news" relatively, so any port works.
PORT = int(os.environ.get("PORT") or 8778)
APP_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "app")

# Chennai only, disasters only. Each query is deliberately narrow so the feed
# never drifts into politics/cricket/traffic.
QUERIES = [
    'Chennai flood OR flooding OR inundation',
    'Chennai heavy rain OR downpour OR waterlogging',
    'Chennai cyclone OR depression OR "red alert" OR IMD warning',
    'Chennai heatwave OR "heat wave" OR temperature record',
    'Chennai lake OR wetland OR Pallikaranai OR encroachment',
    'Chennai stormwater drain OR desilting',
]

# What the government SAYS it is doing. Tracked separately so the app can put
# promises next to measurements — announcement on one side, satellite on the other.
GOVT_QUERIES = [
    'Tamil Nadu Chief Minister Stalin Chennai flood OR rain OR lake OR drain',
    'Greater Chennai Corporation flood OR desilting OR stormwater project',
    'Tamil Nadu government Chennai lake restoration OR wetland OR eri',
    'Chennai flood mitigation project sanctioned OR crore OR tender',
    'Water Resources Department Chennai flood OR reservoir OR canal',
]
FEED = ("https://news.google.com/rss/search?q={q}+when:60d"
        "&hl=en-IN&gl=IN&ceid=IN:en")

# Only keep stories that are really about Chennai AND really about a hazard.
# NOTE: test the HEADLINE only, never the publisher — outlets called
# "Chennaionline"/"Chennai Patrika" publish Assam and Kerala flood stories, and
# matching on the publisher name let those through.
CHENNAI_WORDS = ("chennai", "madras", "tamil nadu", "tamilnadu", "pallikaranai",
                 "velachery", "adyar", "cooum", "marina", "tambaram", "ennore",
                 "perungudi", "korattur", "porur", "guindy", "mylapore", "t nagar")
HAZARD_WORDS = ("flood", "rain", "cyclone", "storm", "inundat", "waterlog",
                "heat", "drain", "lake", "wetland", "monsoon", "drought",
                "encroach", "imd", "alert", "warning", "downpour", "desilt")
# other places that share our publishers — reject outright
ELSEWHERE = ("kerala", "assam", "bihar", "mumbai", "delhi", "bengaluru",
             "bangalore", "hyderabad", "gujarat", "odisha", "punjab", "himachal",
             "uttarakhand", "kolkata", "pune", "goa", "sikkim", "manipur", "nepal")

_cache = {"at": 0, "items": []}
CACHE_SECONDS = 900          # refresh at most every 15 minutes


def _fetch(url, timeout=12):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (SimChennai)"})
    ctx = ssl.create_default_context()
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=ctx) as r:
            return r.read().decode("utf-8", "replace")
    except Exception:
        # some networks have broken certificate chains — retry unverified
        ctx = ssl._create_unverified_context()
        with urllib.request.urlopen(req, timeout=timeout, context=ctx) as r:
            return r.read().decode("utf-8", "replace")


def _tag(block, name):
    m = re.search(r"<%s>(.*?)</%s>" % (name, name), block, re.S)
    if not m:
        return ""
    v = m.group(1).strip()
    v = re.sub(r"^<!\[CDATA\[|\]\]>$", "", v).strip()
    return unescape(v)


def _relevant(headline):
    """headline = the story text WITHOUT the ' - Publisher' suffix."""
    t = headline.lower()
    if any(x in t for x in ELSEWHERE):
        return False
    return any(c in t for c in CHENNAI_WORDS) and any(h in t for h in HAZARD_WORDS)


def _classify(title):
    t = title.lower()
    if any(w in t for w in ("cyclone", "depression", "red alert")):      return "CYCLONE"
    if any(w in t for w in ("heat", "temperature", "hot")):              return "HEAT"
    if any(w in t for w in ("drain", "desilt", "sewer")):                return "DRAINS"
    if any(w in t for w in ("lake", "wetland", "encroach", "marsh")):    return "WETLAND"
    return "FLOOD"


GOVT_WORDS = ("chief minister", "stalin", "government", "corporation", "gcc",
              "minister", "sanction", "crore", "tender", "project", "scheme",
              "announce", "inaugurat", "allocat", "wrd", "department", "budget")


def _is_govt(headline):
    return any(w in headline.lower() for w in GOVT_WORDS)


def collect_news(queries=None, govt=False):
    """Fetch every query, keep only Chennai + hazard stories, newest first."""
    if queries is None:
        queries = QUERIES
    if not govt and time.time() - _cache["at"] < CACHE_SECONDS and _cache["items"]:
        return _cache["items"]

    seen, items = set(), []
    for q in queries:
        try:
            xml = _fetch(FEED.format(q=urllib.parse.quote(q)))
        except Exception:
            continue
        for block in re.findall(r"<item>(.*?)</item>", xml, re.S):
            title = _tag(block, "title")
            if not title:
                continue
            # Google News titles end with " - Publisher": strip it BEFORE testing
            source = _tag(block, "source") or (title.rsplit(" - ", 1)[-1] if " - " in title else "")
            headline = title.rsplit(" - ", 1)[0] if " - " in title else title
            # government tracking has its own test: it must be an official
            # announcement about Chennai, not a general hazard story
            if govt:
                h = headline.lower()
                if any(x in h for x in ELSEWHERE):
                    continue
                if not (_is_govt(headline) and
                        any(c in h for c in CHENNAI_WORDS) and
                        any(w in h for w in HAZARD_WORDS)):
                    continue
            elif not _relevant(headline):
                continue
            key = headline.lower()[:70]
            if key in seen:
                continue
            seen.add(key)
            items.append({
                "title":  headline,
                "source": source,
                "link":   _tag(block, "link"),
                "date":   _tag(block, "pubDate"),
                "tag":    "GOVT" if govt else _classify(headline),
                "topic":  _classify(headline),
                # a search that always resolves to real footage of this event
                "video":  "https://www.youtube.com/results?search_query=" +
                          urllib.parse.quote(headline[:90] + " Chennai news"),
            })

    def when(it):
        try:
            return time.mktime(time.strptime(it["date"][:25], "%a, %d %b %Y %H:%M:%S"))
        except Exception:
            return 0
    items.sort(key=when, reverse=True)
    items = items[:40]
    if govt:
        return items
    if items:
        _cache.update(at=time.time(), items=items)
    return items or _cache["items"]


_govt_cache = {"at": 0, "items": []}


def collect_govt():
    """What the CM / Corporation / WRD say they are doing about it."""
    if time.time() - _govt_cache["at"] < CACHE_SECONDS and _govt_cache["items"]:
        return _govt_cache["items"]
    items = collect_news(GOVT_QUERIES, govt=True)
    if items:
        _govt_cache.update(at=time.time(), items=items)
    return items or _govt_cache["items"]


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=APP_DIR, **kw)

    def do_GET(self):
        # browsers always ask for this; answer quietly instead of erroring
        if self.path.startswith("/favicon.ico"):
            self.send_response(204)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        if self.path.startswith("/api/news"):
            try:
                payload = {"ok": True, "items": collect_news(),
                           "govt": collect_govt(),
                           "fetched": time.strftime("%H:%M")}
            except Exception as e:
                payload = {"ok": False, "error": str(e), "items": []}
            body = json.dumps(payload).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()

    def end_headers(self):
        # Always serve the newest code — no stale-cache surprises on demo day.
        # Strip the ?query first: "/index.html?v=18" does not end with ".html".
        path = self.path.split("?", 1)[0].split("#", 1)[0]
        if path.endswith((".js", ".css", ".html")) or path.endswith("/"):
            self.send_header("Cache-Control", "no-store, no-cache, must-revalidate")
            self.send_header("Pragma", "no-cache")
            self.send_header("Expires", "0")
        super().end_headers()

    def log_message(self, fmt, *args):
        # args[0] is a string for normal requests but an HTTPStatus for errors,
        # so coerce before testing — otherwise error responses crash the handler.
        first = str(args[0]) if args else ""
        if "/api/news" in first:
            print("  [news] request served")


class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


if __name__ == "__main__":
    print("SimChennai  ->  http://localhost:%d" % PORT)
    print("Live Chennai disaster news  ->  /api/news")
    print("Press Ctrl+C to stop.")
    with Server(("", PORT), Handler) as httpd:
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nstopped.")
