"""listings.json -> what the page shows: only reviewed homes, in plain words. Only reads.

"?" means nobody has said: the page shows it as "ask". "no" only when the ad or the landlord says so."""
import datetime as dt
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

def say(s):
    """'walk ~20 min (-0.5)' -> [plain words, points]"""
    m = re.match(r"(.*) \(([+-][\d.]+)\)$", s, re.S)
    t, pts = (m[1], float(m[2])) if m else (s, None)
    if t.startswith("way home: "):
        words = say(t[10:])[0].replace("on the way to work", "on the way home").replace("to work", "home")
        return [words[0].upper() + words[1:], pts]
    money = lambda n: f"{int(n):,} kr"
    for pat, rep in [
        (r"walk ~(\d+) min", r"\1 min of walking on the way to work"),
        (r"room usable as study", "a second room to work in"),
        (r"move-in ASAP \(negotiate (\S+)\)", lambda m: f"free now, you need it from {nice(m[1])}"),
        (r"move-in (\S+) before .*", lambda m: f"starts {nice(m[1])}, before you need it"),
        (r"washer and dryer in flat", "washer and dryer in the flat"),
        (r"condition good", "kitchen and bathroom in good shape"),
        (r"condition new", "new kitchen and bathroom"),
        (r"worn condition", "dated kitchen or bathroom"),
        (r"trip every ≤(\d+) min", r"a trip to work every \1 min or less"),
        (r"commute gaps up to (\d+) min", r"up to \1 min between trips to work"),
        (r"commute up to (\d+) min", r"up to \1 min to work"),
        (r"1 change needed", "one change on the way to work"),
        (r"(\d+) changes needed", r"\1 changes on the way to work"),
        (r"balcony/patio", "open balcony or patio"),
        (r"balcony: listed but not checked in photos", "balcony not seen in the photos"),
        (r"dishwasher: .*", "dishwasher: you have to ask"),
        (r"electricity not included.*", "electricity not included"),
        (r"electricity not stated.*", "electricity: not clear if it's included"),
        (r"~\d+ SEK/mo with est.*", "some costs on top of the rent"),
        (r"(\d+) SEK/mo, over (\d+)", lambda m: f"rent {money(int(m[1]) - int(m[2]))} over your target"),
        (r"shower is over a bathtub", "shower over a bathtub"),
        (r"storage \(in_unit\)", "storage in the flat"),
        (r"storage \(cellar\)", "storage in the cellar"),
        (r"storage \(both\)", "storage in the flat and the cellar"),
        (r"only partially furnished", "only partly furnished"),
        (r"unfurnished, but flexible", "listed as unfurnished, but flexible"),
        (r"fixed-term sublet", "temporary, according to the text"),
        (r"until further notice, good reason: (.*)", r"no end date (\1)"),
        (r"small, (\S+) m²", r"small: \1 m²"),
        (r"fixed end (\S+), ~(\d+) months for you", lambda m: f"ends {nice(m[1])}, about {m[2]} months for you"),
        (r"emergencies only: fixed end (\S+), ~(\d+) months for you", lambda m: f"too short: ends {nice(m[1])}, about {m[2]} months for you"),
        (r"for sale while rented.*", "it's for sale: buyers would come to see it, and you might have to move out"),
        (r"RED FLAG: (.*?)(: .*)?", r"possible scam: \1"),
        (r"commute: SL finds.*", "SL finds no trip to work"), (r"commute: error", "the trip to work couldn't be checked"),
        (r"no photos", "no photos in the ad"),
        (r"status=rented_out.*", "rented out"), (r"status=.*", "no longer listed"),
    ]:
        t, n = re.subn("^" + pat + "$", rep, t, flags=re.S)
        if n:
            break
    return [t[0].upper() + t[1:], pts]


ASK = [
    (r"folkbokföring: .*", "Can the address be registered (folkbokföring)?"),
    (r"move-in: can it start (\S+)\?", lambda m: f"Can the lease start on {nice(m[1])}?"),
    (r"dishwasher: only the amenity list.*", "Is there a dishwasher? It's only on Qasa's list, not in the photos."),
    (r"dishwasher: not mentioned.*", "Is there a dishwasher? Nobody mentions one, maybe they forgot."),
    (r"bathroom: shower or bathtub\?.*", "Shower or bathtub? The photos don't show it."),
    (r"electricity: included\? not stated", "Is electricity included?"),
    (r"balcony: listed but not visible.*", "Is the balcony glazed? There's no photo of it."),
    (r"laundry: .*", "Is there a washer and dryer, or a shared laundry room?"),
    (r"furniture: .*", "It's listed as unfurnished but flexible: would they rent it furnished?"),
    (r"study room:.*", "Is there a room to work in?"),
]


def ask(s):
    call = bool(re.match(r"CALL: |on the call", s))
    s = re.sub(r"^(CALL: |on the call(, before signing)?: )", "", s)
    for pat, rep in ASK:
        if re.match("^" + pat + "$", s, re.S):
            s = re.sub("^" + pat + "$", rep, s, flags=re.S)
            break
    return {"t": s[0].upper() + s[1:], "call": call}


def nice(d):
    d = dt.date.fromisoformat(d[:10])
    return f"{d.day} {d:%b}" + (f" {d.year}" if d.year != dt.date.today().year else "")


def swedish(t):
    return len(re.findall(r"\b(och|är|med|för|som|till|uthyres|finns|kvm|kök|badrummet|lägenhet)\b", t or "", re.I)) >= 3


ROUTE = {"Buss": "Bus", "Tåg": "Train", "Tunnelbana": "Metro", "Spårvagn": "Tram"}


def text(x):
    f = x["facts"]
    og, en = (f["description"] or "").strip(), (f["description_en"] or "").strip()
    og, en = (re.sub(r"\n\s*\n\s*(\n\s*)+", "\n\n", t) for t in (og, en))
    mine = x["review"].get("translation")
    if not swedish(og):
        return {"en": og}
    return {"en": mine or en, "og": og, "by": "Claude" if mine else "Qasa"} if (mine or en) else {"og": og}


_hashes = {}


def photos_of(x, L):
    """Each photo with its room (the user's correction first, then the inventory) and how well it shows it."""
    i, r = x["qasa_id"], x["review"]
    fixed, merged = x.get("photo_rooms") or {}, (r.get("inventory") or {}).get("rooms") or {}
    try:
        seen = {p["photo"]: p for p in json.loads((ROOT / f"data/inventory/{i}.json").read_text())["photos"]}
    except (OSError, ValueError, KeyError, TypeError):
        seen = {}       # none, or being written right now
    out = []
    for k in range(1, len(x["facts"]["photos"]) + 1):
        n = f"{k:02d}"
        p = ROOT / f"data/photos/{i}/{n}.jpg"
        if not p.exists():
            continue
        at = p.stat().st_mtime_ns
        if _hashes.get(p, (None,))[0] != at:
            _hashes[p] = (at, L.photo_hash(p))
        sha = _hashes[p][1]
        e = seen.get(n)
        if e and e.get("sha") not in (None, sha):
            e = {}      # about a picture that isn't here any more: better no label than a wrong one
        room = fixed.get(sha) or (e.get("room") if e is not None else merged.get(n))
        out.append({"f": n, "room": room, "v": int(p.stat().st_mtime), "sha": sha,
                    "shows": (e or {}).get("shows"), "overlay": (e or {}).get("overlay") is True})
    return out


def route(c):
    """The typical route as steps: {kind: walk | bus | train | metro | tram, line, min, stops}."""
    rides, out = iter(c.get("typical_rides") or []), []
    for part in filter(None, (c.get("typical_route") or "").split(" → ")):
        m = re.match(r"walk (\d+)'$", part)
        if m:
            out.append({"kind": "walk", "min": int(m[1])})
        else:
            kind, _, line = part.partition(" ")
            out.append({"kind": ROUTE.get(kind, kind).lower(), "line": line, "min": None, "stops": None, **next(rides, {})})
    return out


def contact(x):
    """What to call a landlord in the phone, and their number; None without a number."""
    wa = x["tracking"].get("wa")
    if not wa:
        return None
    r, street = x["review"], x["facts"]["title"].partition(",")[0].strip()
    name = (x.get("ours") or {}).get("name") or r.get("nickname")
    return {"name": f"{x['facts']['landlord']}, {name} ({street})" if name else f"{x['facts']['landlord']}, {street}", "phone": wa["phone"]}


def vcard(c):
    """A contact file that phones open with "add contact"."""
    name = re.sub(r"([\\,;])", r"\\\1", " ".join(c["name"].split()))
    return "\r\n".join(["BEGIN:VCARD", "VERSION:3.0", f"N:;{name};;;", f"FN:{name}", f"TEL;TYPE=CELL:{c['phone']}", "END:VCARD", ""])


def trip(c):
    """One way of the trip to work, or None if there's nothing to show."""
    if not c or c.get("minutes_max") is None:
        return None
    return {"mid": round(c["minutes_median"]), "max": c["minutes_max"], "changes": c.get("changes_needed"), "changesMax": c.get("changes_max"),
            "gap": c.get("gap_max_min"), "walk": round(c["walk_median_min"]), "route": route(c)}


def whole(n):
    return None if n is None else round(n)


def home(x, L):
    f, c, r, e, t = x["facts"], x.get("commute") or {}, x["review"], x["eval"], x["tracking"]
    i, am, inc = x["qasa_id"], set(f["amenities"]), r.get("included") or {}
    street, _, area = f["title"].partition(",")
    photos = photos_of(x, L)
    rank = ["living", "kitchen", "dining", "bedroom", "study", "balcony"]
    cover = min(photos, key=lambda p: (rank.index(p["room"]) if p["room"] in rank else 9), default=None)
    dw = r.get("dishwasher")
    la = r.get("laundry")
    if la not in ("washer_dryer", "shared_room", "washer_only", "none") and "shared_washing_area" in am:
        la = "shared_room"
    st = r.get("study_room")
    if st in (None, "unknown") and (f.get("bedrooms") or 0) >= 2:
        st = True
    incl = lambda k: {"inc": "included", "ext": "extra"}.get(str(inc.get(k))[:3], "?")
    yn = lambda v: "yes" if v is True else "no" if v is False else "?"
    ends = None if f["until_further_notice"] else f["end_date"]
    asks, seen = [], set()
    for a in map(ask, e["to_check"]):
        if a["t"] not in seen:
            seen.add(a["t"])
            asks.append(a)
    now, moves = L.lane_of(x), [h for h in x["lane"]["history"] if not h.get("undone")]
    log = t.get("history") or []
    gone = None
    if now == "gone":
        last = next((h["event"] for h in reversed(log) if h["event"] in ("gone", "declined")), None)
        gone = "They said no" if last == "declined" else next((say(s)[0] for s in e["hard_fail"] if s.startswith("status=")), "No longer listed")
    onCall = " ".join(a["t"].lower() for a in asks if a["call"])
    asks = [a for a in asks if a["call"] or not any(w in a["t"].lower() and w in onCall for w in ("dishwasher", "folkbokföring"))]
    return {
        "id": i, "url": x["url"], "name": (x.get("ours") or {}).get("name") or r.get("nickname") or street.strip(),
        "nick": r.get("nickname") or street.strip(), "note": (x.get("ours") or {}).get("note") or "", "street": street.strip(), "area": f["location"]["area"] or "",
        "type": f["type"], "lane": now if now in L.LANES else next(iter(L.LANES)), "prio": x["lane"]["prio"], "score": e["score"],
        "arrived": next((h["at"] for h in reversed(moves) if h["to"] == "decide" and h["by"] == "claude"), None),
        "fails": [say(s)[0] for s in e["hard_fail"] if not s.startswith("status=")],
        "gone": gone,
        "flags": r.get("red_flags") or [], "plus": [say(s) for s in e["plus"]], "minus": [say(s) for s in e["minus"]],
        "photos": photos, "cover": cover,
        "rent": f["monthly_total"], "rentOnly": f["rent"], "fee": f["service_fee"], "deposit": f["deposit"],
        "extra": r.get("extra_costs_est"), "elNote": (f["additional_costs"] or {}).get("Electricity fee"),
        "m2": f["m2"], "rooms": f["rooms"], "beds": f["bedrooms"], "floor": f["floor"], "built": f["build_year"],
        "trip": c.get("minutes_max"), "tripMid": whole(c.get("minutes_median")), "changes": c.get("changes_needed"),
        "gap": c.get("gap_max_min"), "walk": whole(c.get("walk_median_min")),
        "there": trip(c), "back": trip(c.get("back")),
        "start": f["start_date"], "ends": ends, "tempText": r.get("lease_outlook") == "fixed" and not ends,
        "reg": "yes" if r.get("registration") is True else "no" if r.get("registration") is False else "?",
        "dish": "?" if dw in (None, "amenity_only") else yn(dw),
        "laundry": {"washer_dryer": "in the flat", "shared_room": "shared room", "washer_only": "washer only", "none": "none"}.get(la, "?"),
        "balcony": {"none": "none", "glazed": "glazed", "open": "open", "patio": "patio"}.get(r.get("balcony"), "?"),
        "bath": {"shower": "shower", "shower_over_tub": "shower over tub", "bathtub": "bathtub"}.get(r.get("bathroom"), "?"),
        "study": yn(st), "storage": {"in_unit": "in the flat", "cellar": "cellar", "both": "flat + cellar", "none": "none"}.get(r.get("storage"), "?"),
        "cond": {None: "?", "unknown": "?"}.get(r.get("condition"), r.get("condition")),
        "furn": {"yes": "yes", "partial": "partly", "ask": "?", "no": "no"}.get(f["furnished"], "?"),
        "el": incl("electricity"), "heat": incl("heating"), "water": incl("water"), "net": incl("internet"),
        "plan": yn(r.get("floorplan")), "reason": r.get("landlord_reason") or None, "forSale": r.get("for_sale") is True,
        "landlord": f["landlord"], "applicants": f["insights"]["applicants"], "similar": f["insights"]["similar_rent"],
        "published": f["published"], "checked": x["fetched_at"][:10], "lat": f["location"]["lat"], "lon": f["location"]["lon"],
        "notes": r.get("notes"), "asks": asks, "text": text(x),
        "msgs": sorted((t.get("messages") or []) + (t.get("whatsapp") or []), key=lambda m: m["date"]),
        "draft": t.get("draft"), "wa": t.get("wa"), "calls": t.get("calls") or [], "contact": contact(x), "conv": t.get("conversation"),
        "next": t.get("next_action"), "due": t.get("next_action_due"),
        "moves": [{k: h[k] for k in ("at", "to", "by", "why")} for h in moves],
    }


def state(L):
    """L: the tools/listings module, which owns the lanes and the file."""
    db, cards = L.load(), (json.loads(p.read_text()) if (p := ROOT / "candidates.json").exists() else {})
    reviewed = [x for x in db if not x["eval"].get("provisional") or L.kind_of(x) == "contact"]
    hidden = [x for x in db if x not in reviewed]
    known = {x["qasa_id"] for x in db}
    steps = L.undoable(db)
    at = next(iter(steps), None)
    return {
        "config": {**{k: L.CONFIG[k] for k in ("commute", "musts", "work")}, "example": not (ROOT / "config.json").exists(),
                   "leaseFrom": L.MOVE_IN_FROM.isoformat(), "minLease": L.MIN_LEASE_MONTHS},
        "lanes": [{"key": k, **v} for k, v in L.LANES.items()],
        "homes": [home(x, L) for x in reviewed],
        "unreviewed": sum(L.lane_of(x) != "gone" for x in hidden),
        "goneUnreviewed": sum(L.lane_of(x) == "gone" for x in hidden),
        "unopened": sum(i not in known and not c.get("skipped") for i, c in cards.items()),
        "undo": at and {"at": at, "ids": [x["qasa_id"] for x in steps[at]], "to": L.lane_of(steps[at][0])},
    }
