#!/usr/bin/env python3
"""Make pathway_structure.json: the proteins that carry the HER2 signal inside the cell,
as measured backbone coordinates.

Nothing here is about the patient. These are public experimental structures of the proteins
themselves, downloaded from the RCSB Protein Data Bank, so the file lives in the repo rather
than in local/. The cell sim's "inside the cell" view draws from it.

What is measured here, and what is not:

  measured, and measured TOGETHER (one experiment holds both partners, so the contact
  between them is a measurement, not an arrangement of ours):
      1XD2  SOS1 (chain C) gripping RAS (chain A)      - how RAS is reloaded
      4MNE  BRAF kinase (chain A) holding MEK1 (chain B) - the first handover of the cascade
      4OVU  PI3K p110-alpha (chain A) with its p85 brake (chain B)
      4JSV  mTOR (chain A) with mLST8 (chain C)

      6VJJ  RAS (chain A) held by RAF1's RAS-binding domain (chain B) - the step from the
            switch to the relay, measured with both partners

  measured on their own (one chain each):
      1GRI  GRB2, the adaptor that docks on the switched-on receptor
      5P21  HRAS carrying GTP, the switch in its ON position
      4QTA  ERK2, the kinase at the end of the cascade that goes into the nucleus
      3O96  AKT1, the kinase at the end of the other branch
      1D5R  PTEN, the brake on that branch
      3LMG  HER3's kinase domain. HER3 is the partner that carries the PI3K branch: the
            evidence for HER2 reaching PI3K directly is thin, and HER3 to p85 is not.
      4XWX  SHC1's docking domain, the adaptor the receptor usually calls before GRB2
      3WF7  S6K's kinase domain, the hub of the feedback that turns this branch down
      5U1M  IRS1's docking domain, what that feedback actually switches off

      2L4K  GRB7 (chain A) holding a ten-residue piece of the HER2 tail (chain B) around
            phosphotyrosine 1139 - the one contact here that is the receptor's own tail.
            An NMR ensemble: only the first model is read (see backbone()).

  NOT measured: where any of these sits in the cell, how far apart they are, which way up
  they face, and every movement on screen. A structure is one still picture of one molecule.
  The sizes ARE comparable: every chain is written in angstroms in its own experiment's
  frame, so a molecule drawn twice the width of another really is about twice as wide.
  The distances between molecules are not: a cell is thousands of times bigger than these,
  and at true spacing they would be invisible specks.

  Left out: the receptor itself (her2_structure.json already has it), the membrane, the
  nucleus, GTP/ATP and the phosphate groups, which are drawn in the view rather than taken
  from these files.

Run:  python3 -I build_pathway_structure.py          (writes pathway_structure.json here)
      python3 -I build_pathway_structure.py --keep   (also keeps the downloaded .cif files)

Then run make_lab_view.py, which inlines the file into the page.
"""
import json
import math
import os
import sys
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "pathway_structure.json")
URL = "https://files.rcsb.org/download/%s.cif"
MAXPTS = 150          # points drawn per chain; enough for a recognisable shape

# key: (pdb, chain, display name, what it does, assembly key or None)
# Chains sharing an assembly key are centred together, so their measured contact is kept.
CHAINS = [
    ("grb2",  "1GRI", "A", "GRB2",
     "the adaptor: docks on the switched-on receptor tail and brings SOS1", None),
    ("sos1",  "1XD2", "C", "SOS1",
     "reloads RAS with GTP, which is what switches RAS on", "sosras"),
    ("sosras", "1XD2", "A", "RAS (held by SOS1)",
     "RAS in the grip of SOS1, being reloaded", "sosras"),
    ("ras",   "5P21", "A", "RAS",
     "the switch: ON while it holds GTP, off once it lets go", None),
    ("braf",  "4MNE", "A", "BRAF kinase",
     "switched on by RAS; the first kinase of the cascade", "brafmek"),
    ("mek1",  "4MNE", "B", "MEK1",
     "switched on by BRAF, in the grip the experiment caught it in", "brafmek"),
    ("erk2",  "4QTA", "A", "ERK2",
     "the end of the cascade; goes into the nucleus and turns genes on", None),
    ("pi3k",  "4OVU", "A", "PI3K (p110\u03b1)",
     "the other branch: makes the lipid message AKT needs", "pi3k"),
    ("p85",   "4OVU", "B", "p85, its brake",
     "holds PI3K quiet until the receptor calls it", "pi3k"),
    ("akt1",  "3O96", "A", "AKT1",
     "switched on at the membrane; drives growth and survival", None),
    ("mtor",  "4JSV", "A", "mTOR",
     "the growth controller at the end of that branch", "mtor"),
    ("mlst8", "4JSV", "C", "mLST8",
     "part of the same complex, in the measured position", "mtor"),
    ("pten",  "1D5R", "A", "PTEN",
     "the brake: undoes the lipid message PI3K made", None),
    ("erbb3", "3LMG", "A", "HER3's kinase part",
     "the partner that actually carries the PI3K branch; its own kinase is the dead one of the family", None),
    ("shc1",  "4XWX", "A", "SHC1",
     "the adaptor the receptor usually calls first; GRB2 then binds SHC1", None),
    ("rasraf", "6VJJ", "A", "RAS (held by RAF1)",
     "RAS in the grip of RAF1's RAS-grabbing end", "rasraf"),
    ("raf1",  "6VJJ", "B", "RAF1's RAS-grabbing end",
     "how a RAF reaches RAS: the one contact of that step solved with both partners", "rasraf"),
    ("s6k",   "3WF7", "A", "S6K",
     "switched on by mTOR, and the hub that turns the branch back down", None),
    ("irs1",  "5U1M", "A", "IRS1 (its docking end)",
     "the docking protein S6K and mTOR shut down; the real target of that brake", None),
    ("grb7",  "2L4K", "A", "GRB7",
     "a second adaptor that docks on the same receptor tail; its gene sits beside the receptor's",
     "grb7tail"),
    ("her2tail", "2L4K", "B", "the receptor's own tail (measured)",
     "ten residues of the HER2 tail around phosphotyrosine 1139, caught in GRB7's grip",
     "grb7tail"),
]

# Chains that are short on purpose: a peptide held by its partner, not a whole domain.
SHORT = {"her2tail"}

TOGETHER = {
    "sosras": "1XD2 holds SOS1 and RAS in one crystal, so this grip is measured.",
    "brafmek": "4MNE holds BRAF and MEK1 in one crystal, so this handover is measured.",
    "pi3k": "4OVU holds p110\u03b1 and the p85 fragment together, so the brake's position is measured.",
    "mtor": "4JSV holds mTOR and mLST8 together, so their fit is measured.",
    "rasraf": ("6VJJ holds RAS and RAF1's RAS-binding end in one crystal, so the step from the switch "
               "to the relay is measured too."),
    "grb7tail": ("2L4K holds the GRB7 SH2 domain and a ten-residue piece of the HER2 tail "
                 "around phosphotyrosine 1139 in one experiment, so this docking is measured, "
                 "and it is the receptor's own tail, not a stand-in."),
}


def fetch(pdb_id):
    path = os.path.join(HERE, pdb_id + ".cif")
    if not os.path.exists(path):
        sys.stderr.write("downloading %s\n" % pdb_id)
        with urllib.request.urlopen(URL % pdb_id, timeout=180) as r, open(path, "wb") as f:
            f.write(r.read())
    return path, open(path, errors="ignore").read()


def atom_rows(text):
    """The atom_site loop of an mmCIF file, one dict per atom."""
    hdr, rows, inloop = [], [], False
    for line in text.splitlines():
        if line.startswith("_atom_site."):
            hdr.append(line.strip().split(".")[1])
            inloop = True
            continue
        if inloop:
            if line.startswith("#"):
                break
            p = line.split()
            if len(p) < len(hdr):
                continue
            rows.append(dict(zip(hdr, p)))
    if not rows:
        raise SystemExit("no atoms found; the file may be truncated")
    return rows


def backbone(rows, chain):
    """One point per residue: the alpha carbon, in residue order.

    NMR entries hold an ensemble of models of the same molecule. Taking them all would
    stack every model's atoms on one chain and scramble the trace, so only the first
    model is read. Crystal structures carry a single model and are unaffected.
    """
    out = []
    for a in rows:
        # HETATM too: a modified residue in the middle of a chain is written that way, and
        # phosphotyrosine (PTR) is exactly that. type_symbol guards against a calcium ion,
        # whose atom name is also "CA" but whose element is CA, not C.
        if (a.get("group_PDB") in ("ATOM", "HETATM") and a.get("label_atom_id") == "CA"
                and a.get("type_symbol") == "C"
                and a.get("auth_asym_id") == chain
                and a.get("pdbx_PDB_model_num", "1") == "1"):
            out.append((int(a["auth_seq_id"]),
                        float(a["Cartn_x"]), float(a["Cartn_y"]), float(a["Cartn_z"])))
    out.sort()
    return out


def title_of(text):
    want, got = False, []
    for ln in text.splitlines():
        if ln.startswith("_struct.title"):
            rest = ln.split("_struct.title", 1)[1].strip()
            if rest:
                return rest.strip("'\";")
            want = True
            continue
        if want:
            if ln.startswith(";"):
                ln = ln[1:]
            if ln.strip() in ("", ";"):
                if got:
                    break
                continue
            got.append(ln.strip())
            if len(got) > 3:
                break
    return " ".join(got).strip("'\";")


def thin(pts, cap):
    """Every n-th residue, so a long chain costs no more to draw than a short one."""
    step = max(1, int(math.ceil(len(pts) / float(cap))))
    return pts[::step], step


def extent(pts):
    """Longest distance across the chain, in angstroms: its real size, for the key."""
    if len(pts) < 2:
        return 0.0
    best = 0.0
    for i in range(0, len(pts), 3):
        for j in range(i + 1, len(pts), 3):
            d = math.dist(pts[i][1:], pts[j][1:])
            if d > best:
                best = d
    return best


def main():
    keep = "--keep" in sys.argv
    files, out, got = {}, {}, {}
    sources, used = [], []
    for key, pdb, chain, name, does, asm in CHAINS:
        if pdb not in files:
            files[pdb] = fetch(pdb)
            used.append(files[pdb][0])
            sources.append({"pdb": pdb, "title": title_of(files[pdb][1])})
        rows = atom_rows(files[pdb][1])
        pts = backbone(rows, chain)
        floor = 6 if key in SHORT else 40
        if len(pts) < floor:
            raise SystemExit("%s chain %s: only %d residues" % (pdb, chain, len(pts)))
        got[key] = (pts, pdb, chain, name, does, asm)

    # Centre each assembly as a whole, so a measured contact keeps its measured geometry.
    groups = {}
    for key, (pts, pdb, chain, name, does, asm) in got.items():
        groups.setdefault(asm or ("solo:" + key), []).append(key)
    centres = {}
    for gk, keys in groups.items():
        allp = [p for k in keys for p in got[k][0]]
        n = len(allp)
        centres[gk] = [sum(p[i + 1] for p in allp) / n for i in range(3)]

    for key, (pts, pdb, chain, name, does, asm) in got.items():
        gk = asm or ("solo:" + key)
        c = centres[gk]
        kept, step = thin(pts, MAXPTS)
        out[key] = {
            "name": name, "does": does, "pdb": pdb, "chain": chain,
            "n": len(pts), "step": step, "size": round(extent(pts), 1),
            "asm": asm,
            "pts": [[round(p[1] - c[0], 1), round(p[2] - c[1], 1), round(p[3] - c[2], 1)]
                    for p in kept],
        }

    doc = {
        "what": "Measured backbone coordinates of the proteins that carry the HER2 signal "
                "inside the cell. Public Protein Data Bank structures of the proteins "
                "themselves; nothing here is about any patient.",
        "made_by": "build_pathway_structure.py",
        "units": "angstroms",
        "sizes_are_comparable": "Every chain is written in angstroms, so one molecule drawn "
                                "twice the width of another really is about twice as wide. "
                                "The distances between molecules in the view are not measured.",
        "measured_together": TOGETHER,
        "not_measured": "Where any of these sits in the cell, how far apart they are, which "
                        "way up they face, and every movement on screen. A structure is one "
                        "still picture of one molecule.",
        "sources": sources,
        "mols": out,
    }
    with open(OUT, "w") as f:
        json.dump(doc, f, separators=(",", ":"))
    if not keep:
        for p in used:
            try:
                os.remove(p)
            except OSError:
                pass
    print("wrote %s  %.1f KB  %d chains from %d entries"
          % (os.path.basename(OUT), os.path.getsize(OUT) / 1024.0, len(out), len(files)))
    for k, v in sorted(out.items(), key=lambda kv: -kv[1]["size"]):
        print("   %-7s %-22s %s chain %s  %4d res  %5.0f A across  %s"
              % (k, v["name"], v["pdb"], v["chain"], v["n"], v["size"],
                 ("with " + v["asm"]) if v["asm"] else "alone"))


if __name__ == "__main__":
    main()
