#!/usr/bin/env python3
"""Check the viewer's claims about the patient against the fact cards made from the records.

Why this exists
---------------
The viewer asserts things. A lesion measured so many millimetres on a
date; a course gave so many treatments; a scan showed an increase. Each of those is a claim, and until now a claim
that had been checked against the records and a claim nobody had ever looked at twice
appeared on the page in exactly the same type. This script makes "never checked" a
state you can see.

It does not judge whether a claim is right. It reports whether the same number can be
found in the records, and where. A claim it cannot find is a claim for a person to look
at, not a claim that is wrong.

Three kinds of claim, three authorities
---------------------------------------
  hers     a dose, a date, a measurement about the patient.
           Authority: deep_read/products/facts.tsv - fact cards drawn from the
           record text, each with the file and the lines it came from. This script
           checks this kind, and only this kind.
  general  general science: breaks per gray, pathway arrows, alpha/beta values.
           Authority: an outside database or a DOI/PMID that resolves.
           See build_pathway_evidence.py, which does this for the pathway arrows.
  ours     our own models: lesion volumes, the dose grid, the growth backcast.
           No outside authority exists. These need a stated internal cross-check,
           way the imaging dose notes already name the printed plan sum they were
           checked against, and the file holding that check.

Honest limits
-------------
  - A measurement that is not found is usually one of three things, in this order:
    the records give the figure under a later report date than the scan it describes;
    the records give it as "10 x 6 mm" and we store the long axis; or we turned a word
    into a number. Only after those three are ruled out is it worth a second look.
  - Rows whose kind is punctate, words, nonenhancing or resolved carry a number that
    the records never printed: a word in the report becomes a stand-in figure by our own
    convention. These are reported as ours-by-convention, not as misses. They are not errors. The
    reader of the viewer is simply not told, and that is worth fixing in the page.
  - A match is a string match on a fact card from a candidate date. The figure being in
    the records does not by itself mean it belongs to the lesion the row names: a
    spot check caught a size claim about one lesion matching a card about a different
    one, because both sit in the same report and measured alike. So each match is
    also tested against the lesion's own anatomical name, and the verdict says whether
    the site agreed. "figure found, site not confirmed" is the weaker of the two and
    still needs a person reading the quoted card.
  - Nothing here reaches the records themselves. facts.tsv is the only authority used,
    so anything the deep read did not cover is invisible to this script.

Run:  python3 -I verify/check_hers.py
      python3 -I verify/check_hers.py --facts <path> --data <path> --out <dir>

Writes a TSV of every claim and a short summary. Both go under local/ (never committed:
they quote the records). Nothing is written into the data files.
"""
import argparse
import collections
import csv
import datetime
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
PROJECT = os.path.dirname(REPO)
DEFAULT_FACTS = os.path.join(PROJECT, "deep_read", "products", "facts.tsv")


def live_local():
    """Where the private data actually sits.

    local/ is never committed, so a git worktree of this repo has none. Fall back to
    the main checkout's copy, which is the one the site serves.
    """
    here = os.path.join(REPO, "local")
    if os.path.isdir(here):
        return here
    main = os.path.join(PROJECT, "open-health-data", "local")
    return main if os.path.isdir(main) else here


DEFAULT_DATA = os.path.join(live_local(), "imaging", "imaging.json")
DEFAULT_OUT = os.path.join(live_local(), "verify")

# Words in a lesion name that say nothing about where it is.
NAME_NOISE = {"the", "and", "of", "lesion", "cluster", "pair", "focus", "area", "lobe",
              "lobule", "region", "part", "piece", "upper", "lower", "small", "tiny"}

# Rows whose stored number came from a word in the report, not a printed measurement.
WORD_KINDS = {"punctate", "words", "nonenhancing", "resolved"}

# "8 mm", "0.8 cm", "10 x 6 mm", "1.3 x 0.8 cm", "2.1 x 1.4 x 1.9 cm"
MEASURE = re.compile(r"((?:\d+(?:\.\d+)?\s*(?:[x\u00d7]\s*)?)+?)\s*(mm|cm)\b", re.I)
DATE_IN_TEXT = re.compile(r"\b(\d{1,2})/(\d{1,2})/(\d{2,4})\b")
UP = ("increas", "enlarg", "larger", "progress", "growth", "grew", "new ")
DOWN = ("decreas", "smaller", "shrunk", "shrank", "improv", "regress", "resolv")
FLAT = ("stable", "unchanged", "no change", "similar")


def mm_values(text):
    """Every measurement in a piece of record text, in millimetres."""
    out = set()
    for num_part, unit in MEASURE.findall(text or ""):
        factor = 10.0 if unit.lower() == "cm" else 1.0
        for n in re.findall(r"\d+(?:\.\d+)?", num_part):
            out.add(round(float(n) * factor, 1))
    return out


def candidate_dates(row):
    """Dates a claim's figure could be filed under in the records.

    The row's own date, any date written into its site label (several rows carry a
    figure that a later report gives while looking back at an earlier scan), and a
    few days either side of both.
    """
    seeds = []
    if row.get("date"):
        seeds.append(row["date"])
    for d, m, y in DATE_IN_TEXT.findall((row.get("site") or "") + " " + (row.get("text") or "")):
        y = int(y) + (2000 if int(y) < 100 else 0)
        try:
            seeds.append(datetime.date(y, int(d), int(m)).isoformat())
        except ValueError:
            pass
    exact, near = [], []
    for s in seeds:
        try:
            base = datetime.date.fromisoformat(s)
        except ValueError:
            continue
        exact.append(s)
        for off in (-3, -2, -1, 1, 2, 3):
            near.append((base + datetime.timedelta(days=off)).isoformat())
    return exact, [d for d in near if d not in exact]


def load_facts(path):
    by_date = collections.defaultdict(list)
    with open(path, newline="") as f:
        for r in csv.DictReader(f, delimiter="\t"):
            by_date[r["date"]].append(r)
    return by_date


def name_tokens(name):
    """The words in a lesion's name that say where it is."""
    words = re.findall(r"[a-z]+", (name or "").lower())
    return {w for w in words if len(w) > 3 and w not in NAME_NOISE}


def site_agreement(card, tokens):
    """Whether the card's text puts the figure in the same place the row names.

    Two of the lesion's distinctive words, or one where the name has only one. Not a
    strict test: the records and the viewer word anatomy differently ("right occipital
    lobe" / "right occipital"), so this says agrees or not confirmed, never disagrees.
    """
    if not card or not tokens:
        return "no name to check"
    t = (card["what"] + " " + card["value"]).lower()
    hit = sum(1 for w in tokens if w in t)
    need = 1 if len(tokens) < 2 else 2
    return "agrees" if hit >= need else "not confirmed"


def best_card(cards, want_mm, tokens):
    """A card from this date whose text holds the figure.

    One that also names the lesion's own site wins over one that merely carries the
    number, so a figure belonging to a neighbouring lesion is not quietly accepted.
    """
    hits = [c for c in cards if want_mm in mm_values(c["what"] + " " + c["value"])]
    if not hits:
        return None, ""
    scored = [(site_agreement(c, tokens) == "agrees", len(c["what"]), c) for c in hits]
    scored.sort(key=lambda x: (x[0], x[1]), reverse=True)
    best = scored[0][2]
    return best, site_agreement(best, tokens)


def trend_in(card, trend):
    """Whether the card's wording agrees with the trend the row stores. '' = not checked."""
    if not trend or not card:
        return ""
    t = (card["what"] + " " + card["value"]).lower()
    said = {"up": any(w in t for w in UP), "new": any(w in t for w in UP),
            "down": any(w in t for w in DOWN), "stable": any(w in t for w in FLAT)}.get(trend)
    if said is None:
        return "not checked"
    other = any(w in t for w in (DOWN if trend in ("up", "new") else UP if trend == "down" else UP + DOWN))
    if said and not other:
        return "agrees"
    if said:
        return "agrees, other wording too"
    return "not said on this card"


def claims_from_imaging(data):
    """Every claim in imaging.json that names a date and a figure from the records."""
    out = []
    ls = data.get("lesion_series", {})
    for i, r in enumerate(ls.get("reports", [])):
        if not r.get("date") or not r.get("mm"):
            continue
        out.append({
            "path": f"lesion_series.reports[{i}]",
            "subject": r.get("lesion", ""),
            "date": r["date"],
            "site": r.get("site", ""),
            "kind": r.get("kind", ""),
            "value_mm": float(r["mm"]),
            "trend": r.get("trend", ""),
            "text": r.get("text", ""),
            "ambiguous": bool(r.get("ambiguous")),
        })
    return out


def verdict_for(c, by_date, lesion_names):
    exact, near = candidate_dates(c)
    want = round(c["value_mm"], 1)
    tokens = name_tokens(lesion_names.get(c["subject"], ""))

    def look(dates):
        """Best match over these dates: one whose site agrees, else any with the figure."""
        fallback = None
        for d in dates:
            card, agree = best_card(by_date.get(d, []), want, tokens)
            if card and agree == "agrees":
                return card, agree, d
            if card and fallback is None:
                fallback = (card, agree, d)
        return fallback if fallback else (None, "", "")

    if c["kind"] in WORD_KINDS:
        # The records printed a word, not a number. Check anyway: sometimes a figure
        # does exist elsewhere and the word was the one the viewer chose to show.
        for dates, label in ((exact, "ours-by-convention, figure also in records"),
                             (near, "ours-by-convention, figure nearby")):
            card, agree, d = look(dates)
            if card:
                return label, d, card, agree
        return "ours-by-convention", "", None, ""

    for dates, near_label in ((exact, ""), (near, " on a nearby date")):
        card, agree, d = look(dates)
        if card:
            v = ("confirmed, figure and site" if agree == "agrees"
                 else "figure found, site not confirmed")
            return v + near_label, d, card, agree
    return "not found", "", None, ""


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--facts", default=DEFAULT_FACTS)
    ap.add_argument("--data", default=DEFAULT_DATA)
    ap.add_argument("--out", default=DEFAULT_OUT)
    ap.add_argument("--dry", action="store_true", help="print the summary, write nothing")
    a = ap.parse_args()

    for p in (a.facts, a.data):
        if not os.path.exists(p):
            sys.exit("not found: " + p)

    by_date = load_facts(a.facts)
    data = json.load(open(a.data))
    claims = claims_from_imaging(data)
    lesion_names = {l["id"]: l.get("name", "")
                    for l in data.get("lesion_series", {}).get("lesions", [])}

    rows, tally = [], collections.Counter()
    for c in claims:
        verdict, found_on, card, site = verdict_for(c, by_date, lesion_names)
        tally[verdict] += 1
        rows.append({
            "claim": c["path"],
            "subject": c["subject"],
            "date": c["date"],
            "site": c["site"],
            "row_kind": c["kind"],
            "value_mm": c["value_mm"],
            "trend": c["trend"],
            "authority": "hers (facts.tsv)",
            "verdict": verdict,
            "found_on": found_on,
            "site_check": site,
            "trend_check": trend_in(card, c["trend"]),
            "fact_id": card["fid"] if card else "",
            "record_file": card["file"] if card else "",
            "record_lines": (card["line_start"] + "-" + card["line_end"]) if card else "",
            "record_quote": (card["what"] if card else ""),
            "viewer_text": c["text"],
            "ambiguous_in_viewer": c["ambiguous"],
        })

    checked = sum(v for k, v in tally.items() if k.startswith("confirmed"))
    weak = sum(v for k, v in tally.items() if k.startswith("figure found"))
    ours = sum(v for k, v in tally.items() if k.startswith("ours-by-convention"))
    lines = [
        "# Claim check: " + os.path.relpath(a.data, PROJECT),
        "",
        "Run " + datetime.date.today().isoformat() + " by verify/check_hers.py.",
        "Authority: " + os.path.relpath(os.path.abspath(a.facts), PROJECT)
        + " (" + f"{sum(len(v) for v in by_date.values()):,}" + " fact cards).",
        "",
        "Claims of the **hers** kind found in this file: " + str(len(claims)) + ".",
        "",
        "| verdict | claims |",
        "|---|---|",
    ]
    for k, v in tally.most_common():
        lines.append(f"| {k} | {v} |")
    lines += [
        "",
        f"Figure and site both found in the records: **{checked}**. "
        f"Figure found but the site not confirmed: **{weak}**. "
        f"Carrying a number we assigned from a word in the report: **{ours}**. "
        f"Needing a person to look: **{tally['not found']}**.",
        "",
        "A 'not found' is not an error, and neither is 'site not confirmed'. Read the "
        "row's own text against the quoted card before calling either anything: the "
        "usual causes are a figure the records file under a later report date, a figure "
        "printed as two dimensions where we store the long axis, and a lesion the two "
        "places word differently.",
    ]
    summary = "\n".join(lines) + "\n"

    print(summary)
    if a.dry:
        return
    os.makedirs(a.out, exist_ok=True)
    stem = os.path.splitext(os.path.basename(a.data))[0]
    tsv = os.path.join(a.out, "claims_" + stem + ".tsv")
    with open(tsv, "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()), delimiter="\t")
        w.writeheader()
        w.writerows(rows)
    with open(os.path.join(a.out, "summary_" + stem + ".md"), "w") as f:
        f.write(summary)
    print("wrote", tsv, "-", len(rows), "claims")


if __name__ == "__main__":
    main()
