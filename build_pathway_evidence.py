#!/usr/bin/env python3
"""Make pathway_evidence.json: how well attested each arrow in the inside-the-cell view is.

Nothing here is about the patient. It asks OmniPath (omnipathdb.org, the Saez-Rodriguez group's
meta-database, which merges about a hundred curated resources) for the interactions the view
draws, and records for each one: whether the database has it as directed, whether it is signed
as a push or a brake, how many papers are cited for it, and how many source databases carry it.

Why bother: the view draws arrows, and an arrow is a claim. This file lets the panel say how
much is behind each claim instead of asking the reader to take it on trust. It also catches our
own mistakes - it is how we found that the mTOR brake had been drawn onto the wrong protein.

Two honest limits, both written into the file so the page can repeat them:

  - A missing edge does not mean the step is wrong. PI3K to AKT and PTEN to PI3K are both absent
    here, because both act through a LIPID rather than on each other as proteins, and OmniPath's
    graph is protein to protein. The view draws the lipid, so on those two it is the more faithful
    picture.
  - A sign can be contested. ERK to SOS1 comes back recorded both ways, as a push and as a brake,
    by different sources. We draw it as a brake, which is the usual reading, and say so.

Run:  python3 -I build_pathway_evidence.py        (writes pathway_evidence.json here)
      python3 -I build_pathway_evidence.py --dry  (prints, writes nothing)

Then run make_lab_view.py, which inlines the file into the page.
"""
import csv
import datetime
import io
import json
import os
import sys
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "pathway_evidence.json")
API = "https://omnipathdb.org/interactions"

# The arrows the view actually draws, as gene symbols, in the order a reader meets them.
# label is what the panel calls that step; key matches the scene it belongs to.
EDGES = [
    ("ERBB2", "SHC1", "the receptor calls SHC1", "dock"),
    ("SHC1", "GRB2", "SHC1 brings GRB2", "dock"),
    ("ERBB2", "GRB2", "GRB2 can also dock straight on the tail", "dock"),
    ("GRB7", "ERBB2", "GRB7 docks on the same kind of handle", "grb7"),
    ("GRB2", "SOS1", "GRB2 is holding SOS1", "ras"),
    ("SOS1", "HRAS", "SOS1 reloads RAS", "ras"),
    ("HRAS", "RAF1", "RAS wakes a RAF", "relay"),
    ("HRAS", "BRAF", "RAS wakes BRAF", "relay"),
    ("BRAF", "MAP2K1", "BRAF switches MEK1 on", "relay"),
    ("MAP2K1", "MAPK1", "MEK1 switches ERK2 on", "relay"),
    ("ERBB2", "PIK3CA", "the receptor calls PI3K", "akt"),
    ("AKT1", "MTOR", "AKT drives mTOR", "akt"),
    ("PDPK1", "AKT1", "PDK1 is needed to switch AKT on", "akt"),
    ("MTOR", "AKT1", "mTOR also switches AKT on, from the other complex", "akt"),
    ("MTOR", "RPS6KB1", "mTOR switches S6K on", "brakes"),
    ("RPS6KB1", "IRS1", "S6K shuts the docking protein down", "brakes"),
    ("MTOR", "IRS1", "mTOR shuts it down too", "brakes"),
    ("RPS6KB1", "MTOR", "S6K turns mTOR itself down", "brakes"),
    ("MAPK1", "SOS1", "ERK2 turns SOS1 down", "brakes"),
    ("AKT1", "RAF1", "the survival branch brakes the growth branch", "brakes"),
    ("AKT1", "BRAF", "the same brake, on BRAF", "brakes"),
    ("PTEN", "AKT1", "PTEN, by wiping the lipid message", "brakes"),
]

NOT_IN_GRAPH = {
    "PIK3CA->AKT1": ("PI3K does not touch AKT: it makes a lipid in the membrane, and AKT binds "
                     "the lipid. The view draws that, so here it is the fuller picture."),
    "PTEN->PIK3CA": ("PTEN does not touch PI3K either: it wipes the same lipid off again. "
                     "Drawn in the view, absent from a protein-to-protein graph."),
}


def ask(genes):
    url = API + "?" + urllib.parse.urlencode({
        "genesymbols": "1",
        "fields": "sources,references,curation_effort",
        "partners": ",".join(sorted(genes)),
        "datasets": "omnipath",
    })
    with urllib.request.urlopen(url, timeout=120) as r:
        return list(csv.DictReader(io.StringIO(r.read().decode()), delimiter="\t"))


def truthy(v):
    return str(v).strip().lower() in ("1", "true", "yes")


def main():
    genes = sorted({g for e in EDGES for g in e[:2]})
    rows = ask(genes)
    by = {}
    for r in rows:
        by.setdefault((r["source_genesymbol"], r["target_genesymbol"]), r)

    out, missing = [], []
    for a, b, label, scene in EDGES:
        r = by.get((a, b))
        if not r:
            missing.append(a + "->" + b)
            out.append({"from": a, "to": b, "label": label, "scene": scene, "in_omnipath": False})
            continue
        refs = [x for x in (r.get("references") or "").split(";") if x]
        srcs = [x for x in (r.get("sources") or "").split(";") if x]
        rev = by.get((b, a))
        out.append({
            "from": a, "to": b, "label": label, "scene": scene, "in_omnipath": True,
            "directed": truthy(r.get("is_directed")),
            "sign": ("brake" if truthy(r.get("is_inhibition"))
                     else "push" if truthy(r.get("is_stimulation")) else "unsigned"),
            "also_recorded_the_other_way": bool(rev and truthy(rev.get("is_inhibition"))
                                                != truthy(r.get("is_inhibition"))),
            "papers": len(set(refs)), "databases": len(set(srcs)),
            "curation_effort": int(r.get("curation_effort") or 0),
        })

    doc = {
        "what": ("How well attested each arrow in the inside-the-cell view is, asked of OmniPath "
                 "(omnipathdb.org), which merges about a hundred curated signalling resources. "
                 "Nothing here is about the patient."),
        "asked_on": datetime.date.today().isoformat(),
        "source": "OmniPath, dataset 'omnipath', https://omnipathdb.org/interactions",
        "how_to_read": ("papers = distinct publications cited for that step; databases = how many "
                        "of the merged resources carry it. A step with hundreds of papers is "
                        "textbook; a step with two is thinly attested and should be read that way."),
        "absent_is_not_wrong": NOT_IN_GRAPH,
        "contested": ("Where a step comes back recorded both ways by different sources, "
                      "also_recorded_the_other_way is true. We draw the usual reading and say so."),
        "edges": out,
    }
    if "--dry" in sys.argv:
        print(json.dumps(doc, indent=1)[:4000])
    else:
        with open(OUT, "w") as f:
            json.dump(doc, f, indent=1)
        print("wrote", OUT, "-", len(out), "edges,", len([e for e in out if e.get("in_omnipath")]),
              "found", ("| missing: " + ", ".join(missing)) if missing else "")
    for e in out:
        if e.get("in_omnipath"):
            print(f'  {e["from"]:8s} -> {e["to"]:8s} {e["sign"]:9s} papers={e["papers"]:4d} '
                  f'databases={e["databases"]:3d}' + ('  (also recorded the other way)'
                                                      if e["also_recorded_the_other_way"] else ''))
        else:
            print(f'  {e["from"]:8s} -> {e["to"]:8s} not in the graph')


if __name__ == "__main__":
    main()
