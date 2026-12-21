#!/usr/bin/env python3
"""Make her2_structure.json: one HER2 (ERBB2) receptor as measured backbone coordinates.

Nothing here is about the patient. These are public experimental structures of the HER2
protein itself, downloaded from the RCSB Protein Data Bank, so the file lives in the repo
rather than in local/. The cell sim's receptor close-up draws from it.

What is measured, and what is not:
  measured   6OGE chain A  - the whole outside part of HER2 (residues 23-644), cryo-EM.
                             Also carries the sugars: every ASN with an N-acetylglucosamine
                             actually modelled on it is listed in "glyco".
  measured   3PP0 chain A  - the kinase, the part inside the cell (residues 706-993), X-ray.
  NOT measured             - the helix that crosses the membrane (653-675). No experiment has
                             it together with the rest, so it is drawn as a plain helix here.
  NOT measured             - how the outside part and the kinase sit relative to each other.
                             No one structure holds both. They are placed either side of the
                             membrane at a plausible spacing.
  left out                 - the tail after residue 993, which has no fixed shape.

Numbering is UniProt P04626 (the precursor, signal peptide included), which is what both
entries use. The two chains are therefore directly comparable.

Run:  python3 -I build_her2_structure.py          (writes her2_structure.json here)
      python3 -I build_her2_structure.py --keep   (also keeps the downloaded .cif files)

Then run make_lab_view.py, which inlines the file into the page.
"""
import json
import math
import os
import sys
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "her2_structure.json")
URL = "https://files.rcsb.org/download/%s.cif"

# UniProt P04626 numbering. Domain limits follow the usual description of the
# receptor's four outside domains; II is the arm HER2 holds permanently out.
DOMAINS = [
    [23, 217, "I"],
    [218, 341, "II"],
    [342, 510, "III"],
    [511, 652, "IV"],
]
TM_FROM, TM_TO = 653, 675          # the membrane-crossing helix, modelled
ECD_ID, ECD_CHAIN = "6OGE", "A"
KIN_ID, KIN_CHAIN = "3PP0", "A"
# 6OGE holds both antibodies bound to that same HER2, so their positions come out of the same
# experiment and need no guesswork. Which Fab is which was read off the file's own entity names
# and confirmed by contact: pertuzumab touches HER2 150-337 (domain II, the arm), trastuzumab
# touches 579-627 (domain IV, by the membrane).
FABS = {"pertuzumab": ("B", "C", "the arm HER2 pairs with (domain II)"),
        "trastuzumab": ("D", "E", "domain IV, close to the membrane")}
# 7MN5 is a HER2 ECD paired with HER3 and the growth signal that brings them together.
PAIR_ID = "7MN5"
PAIR_HER2, PAIR_HER3, PAIR_NRG = "B", "A", "H"


def fetch(pdb_id, keep):
    path = os.path.join(HERE, pdb_id + ".cif")
    if not os.path.exists(path):
        sys.stderr.write("downloading %s\n" % pdb_id)
        with urllib.request.urlopen(URL % pdb_id, timeout=120) as r, open(path, "wb") as f:
            f.write(r.read())
    text = open(path, errors="ignore").read()
    if not keep and not os.environ.get("HER2_KEEP"):
        pass  # removed by the caller once both are read
    return path, text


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
    """One point per residue: the alpha carbon, in residue order."""
    out = []
    for a in rows:
        if (a.get("group_PDB") == "ATOM" and a.get("label_atom_id") == "CA"
                and a.get("auth_asym_id") == chain):
            out.append((int(a["auth_seq_id"]),
                        float(a["Cartn_x"]), float(a["Cartn_y"]), float(a["Cartn_z"])))
    out.sort()
    return out


def sugar_sites(rows, chain):
    """Every ASN of this chain with an N-acetylglucosamine actually modelled on it."""
    nag = [a for a in rows if a.get("group_PDB") == "HETATM"
           and a.get("label_comp_id") == "NAG" and a.get("label_atom_id") == "C1"
           and a.get("auth_asym_id") == chain]
    nd2 = [a for a in rows if a.get("group_PDB") == "ATOM"
           and a.get("label_comp_id") == "ASN" and a.get("label_atom_id") == "ND2"
           and a.get("auth_asym_id") == chain]
    sites = set()
    for g in nag:
        gp = (float(g["Cartn_x"]), float(g["Cartn_y"]), float(g["Cartn_z"]))
        best = None
        for n in nd2:
            d = math.dist(gp, (float(n["Cartn_x"]), float(n["Cartn_y"]), float(n["Cartn_z"])))
            if best is None or d < best[0]:
                best = (d, int(n["auth_seq_id"]))
        if best and best[0] < 2.0:     # a real covalent link, not a neighbour
            sites.add(best[1])
    return sorted(sites)


# ---------- geometry: stand the receptor up, domain I at the top ----------

def centre(pts):
    n = len(pts)
    return [sum(p[i + 1] for p in pts) / n for i in range(3)]


def long_axis(pts):
    """The direction the chain is most stretched along (power iteration on the covariance)."""
    m = [[0.0] * 3 for _ in range(3)]
    for p in pts:
        v = p[1:]
        for i in range(3):
            for j in range(3):
                m[i][j] += v[i] * v[j]
    v = [1.0, 0.3, 0.2]
    for _ in range(200):
        w = [sum(m[i][j] * v[j] for j in range(3)) for i in range(3)]
        n = math.sqrt(sum(c * c for c in w)) or 1.0
        v = [c / n for c in w]
    return v


def turn_to_y(pts, axis):
    """Rotate so that axis points straight up (Rodrigues)."""
    up = [0.0, 1.0, 0.0]
    k = [axis[1] * up[2] - axis[2] * up[1],
         axis[2] * up[0] - axis[0] * up[2],
         axis[0] * up[1] - axis[1] * up[0]]
    s = math.sqrt(sum(c * c for c in k))
    c = sum(axis[i] * up[i] for i in range(3))
    if s < 1e-9:
        return [list(p) for p in pts]
    k = [x / s for x in k]
    th = math.atan2(s, c)
    cs, sn = math.cos(th), math.sin(th)
    out = []
    for p in pts:
        v = p[1:]
        cross = [k[1] * v[2] - k[2] * v[1], k[2] * v[0] - k[0] * v[2], k[0] * v[1] - k[1] * v[0]]
        dot = sum(k[i] * v[i] for i in range(3))
        out.append([p[0]] + [v[i] * cs + cross[i] * sn + k[i] * dot * (1 - cs) for i in range(3)])
    return out


def stand_up(pts, head_first=True, others=()):
    """Centre, stand on the long axis, and make sure the chain starts at the top.

    Anything in `others` is carried through exactly the same move, so chains solved in one
    experiment (the two antibody Fabs, the partner receptor) keep their measured positions
    relative to this one.
    """
    c = centre(pts)
    shift = lambda q: [[p[0], p[1] - c[0], p[2] - c[1], p[3] - c[2]] for p in q]
    pts, others = shift(pts), [shift(o) for o in others]
    axis = long_axis(pts)
    pts, others = turn_to_y(pts, axis), [turn_to_y(o, axis) for o in others]
    if head_first and pts[0][2] < pts[-1][2]:      # flip: first residue must be the high one
        flip = lambda q: [[p[0], -p[1], -p[2], p[3]] for p in q]
        pts, others = flip(pts), [flip(o) for o in others]
    return (pts, others) if others else pts


def kabsch(P, Q):
    """The rotation and shift that best lays point set P onto Q (both lists of 3-tuples)."""
    n = len(P)
    cp = [sum(p[i] for p in P) / n for i in range(3)]
    cq = [sum(q[i] for q in Q) / n for i in range(3)]
    h = [[0.0] * 3 for _ in range(3)]
    for p, q in zip(P, Q):
        a = [p[i] - cp[i] for i in range(3)]
        b = [q[i] - cq[i] for i in range(3)]
        for i in range(3):
            for j in range(3):
                h[i][j] += a[i] * b[j]
    r = _svd_rot(h)
    return r, cp, cq


def _svd_rot(h):
    """Rotation from the covariance matrix, by Jacobi eigen-decomposition of h^T h (no numpy)."""
    hth = [[sum(h[k][i] * h[k][j] for k in range(3)) for j in range(3)] for i in range(3)]
    v = [[1.0 if i == j else 0.0 for j in range(3)] for i in range(3)]
    a = [row[:] for row in hth]
    for _ in range(100):
        p, q, big = 0, 1, 0.0
        for i in range(3):
            for j in range(i + 1, 3):
                if abs(a[i][j]) > big:
                    big, p, q = abs(a[i][j]), i, j
        if big < 1e-12:
            break
        th = 0.5 * math.atan2(2 * a[p][q], a[p][p] - a[q][q])
        c, sn = math.cos(th), math.sin(th)
        for k in range(3):
            akp, akq = a[k][p], a[k][q]
            a[k][p], a[k][q] = c * akp + sn * akq, -sn * akp + c * akq
        for k in range(3):
            apk, aqk = a[p][k], a[q][k]
            a[p][k], a[q][k] = c * apk + sn * aqk, -sn * apk + c * aqk
        for k in range(3):
            vkp, vkq = v[k][p], v[k][q]
            v[k][p], v[k][q] = c * vkp + sn * vkq, -sn * vkp + c * vkq
    ev = [a[i][i] for i in range(3)]
    order = sorted(range(3), key=lambda i: -ev[i])
    vv = [[v[i][o] for o in order] for i in range(3)]
    sig = [math.sqrt(max(ev[o], 1e-12)) for o in order]
    u = [[0.0] * 3 for _ in range(3)]
    for j in range(2):
        col = [sum(h[i][k] * vv[k][j] for k in range(3)) / sig[j] for i in range(3)]
        for i in range(3):
            u[i][j] = col[i]
    u[0][2] = u[1][0] * u[2][1] - u[2][0] * u[1][1]
    u[1][2] = u[2][0] * u[0][1] - u[0][0] * u[2][1]
    u[2][2] = u[0][0] * u[1][1] - u[1][0] * u[0][1]
    # R = V * U^T, with the third column of V flipped if that would mirror rather than rotate
    r = [[sum(vv[i][k] * u[j][k] for k in range(3)) for j in range(3)] for i in range(3)]
    det = (r[0][0] * (r[1][1] * r[2][2] - r[1][2] * r[2][1])
           - r[0][1] * (r[1][0] * r[2][2] - r[1][2] * r[2][0])
           + r[0][2] * (r[1][0] * r[2][1] - r[1][1] * r[2][0]))
    if det < 0:
        for i in range(3):
            vv[i][2] = -vv[i][2]
        r = [[sum(vv[i][k] * u[j][k] for k in range(3)) for j in range(3)] for i in range(3)]
    return r


def apply_fit(pts, r, cp, cq):
    """Move points that live in P's frame into Q's frame."""
    out = []
    for p in pts:
        v = [p[1] - cp[0], p[2] - cp[1], p[3] - cp[2]]
        out.append([p[0]] + [sum(r[i][k] * v[k] for k in range(3)) + cq[i] for i in range(3)])
    return out


def rmsd(P, Q):
    return math.sqrt(sum(math.dist(p, q) ** 2 for p, q in zip(P, Q)) / len(P))


def tm_helix(top, bottom):
    """A plain alpha helix from the foot of the outside part down to the kinase.

    Not measured. An alpha helix rises about 1.5 A per residue and turns 100 degrees,
    which is what is drawn; where it sits relative to the rest is a guess.
    """
    n = TM_TO - TM_FROM + 1
    out = []
    for i in range(n):
        t = i / (n - 1)
        ang = math.radians(100 * i)
        out.append([TM_FROM + i,
                    top[0] * (1 - t) + bottom[0] * t + 2.3 * math.cos(ang),
                    top[1] * (1 - t) + bottom[1] * t,
                    top[2] * (1 - t) + bottom[2] * t + 2.3 * math.sin(ang)])
    return out


def main():
    keep = "--keep" in sys.argv
    ecd_path, ecd_text = fetch(ECD_ID, keep)
    kin_path, kin_text = fetch(KIN_ID, keep)
    pair_path, pair_text = fetch(PAIR_ID, keep)
    ecd_rows, kin_rows, pair_rows = atom_rows(ecd_text), atom_rows(kin_text), atom_rows(pair_text)

    raw_ecd = backbone(ecd_rows, ECD_CHAIN)
    glyco = sugar_sites(ecd_rows, ECD_CHAIN)

    # --- the partner receptor, laid onto this HER2 while it was still in 6OGE's own frame ---
    p_her2 = backbone(pair_rows, PAIR_HER2)
    p_her3 = backbone(pair_rows, PAIR_HER3)
    p_nrg = backbone(pair_rows, PAIR_NRG)
    by_n = {q[0]: q[1:] for q in raw_ecd}
    shared = [(q[1:], by_n[q[0]]) for q in p_her2 if q[0] in by_n]
    fit_note, partner_ok = "", len(shared) > 150
    if partner_ok:
        rot, cp, cq = kabsch([a for a, _ in shared], [b for _, b in shared])
        moved = apply_fit([[0] + list(a) for a, _ in shared], rot, cp, cq)
        err = rmsd([tuple(m[1:]) for m in moved], [b for _, b in shared])
        fit_note = ("laid onto this HER2 on %d shared residues, %.1f A apart on average"
                    % (len(shared), err))
        sys.stderr.write("partner fit: %s\n" % fit_note)
        p_her3 = apply_fit(p_her3, rot, cp, cq)
        p_nrg = apply_fit(p_nrg, rot, cp, cq)

    # --- stand the whole assembly up together ---
    carry = []
    fab_keys = []
    for name, (lc, hc, _) in FABS.items():
        for ch in (lc, hc):
            carry.append(backbone(ecd_rows, ch))
            fab_keys.append((name, ch))
    n_fab = len(carry)
    carry += [p_her3, p_nrg]
    ecd, moved = stand_up(raw_ecd, others=carry)
    fabs_moved, partner_moved, nrg_moved = moved[:n_fab], moved[n_fab], moved[n_fab + 1]
    kin = stand_up(backbone(kin_rows, KIN_CHAIN), head_first=False)

    # --- the membrane at y = 0: the outside part above it, the kinase below ---
    foot = min(p[2] for p in ecd)
    lift = lambda q: [[p[0], p[1], p[2] - foot + 2.0, p[3]] for p in q]
    ecd = lift(ecd)
    fabs_moved = [lift(f) for f in fabs_moved]
    partner_moved, nrg_moved = lift(partner_moved), lift(nrg_moved)
    kmid = sum(p[2] for p in kin) / len(kin)
    kin = [[p[0], p[1], p[2] - kmid - 42.0, p[3]] for p in kin]

    last, first = ecd[-1], kin[0]
    tm = tm_helix([last[1], last[2], last[3]], [first[1], first[2] + 6.0, first[3]])

    rnd = lambda pts: [[p[0], round(p[1], 1), round(p[2], 1), round(p[3], 1)] for p in pts]
    fabs = {}
    for (name, ch), pts in zip(fab_keys, fabs_moved):
        fabs.setdefault(name, []).append(rnd(pts))

    data = {
        "note": "One HER2 receptor, the two antibodies that bind it, and the partner it pairs with. "
                "Measured backbone coordinates from the Protein Data Bank; see 'sources'. Distances "
                "are angstroms (1 A = 0.1 nanometre). The membrane sits at y = 0, the outside of the "
                "cell above it.",
        "domains": DOMAINS,
        "tm_range": [TM_FROM, TM_TO],
        "glyco": glyco,
        "ecd": rnd(ecd),
        "tm": rnd(tm),
        "kin": rnd(kin),
        "fabs": fabs,
        "fab_where": {k: v[2] for k, v in FABS.items()},
        "partner": ({"name": "HER3", "ecd": rnd(partner_moved), "signal": rnd(nrg_moved)}
                    if partner_ok else None),
        "sources": {
            "ecd": {"pdb": ECD_ID, "chain": ECD_CHAIN, "what": "the outside part of HER2, "
                    "residues %d-%d, and its sugars" % (ecd[0][0], ecd[-1][0]),
                    "method": "cryo-electron microscopy", "measured": True},
            "kin": {"pdb": KIN_ID, "chain": KIN_CHAIN, "what": "the kinase inside the cell, "
                    "residues %d-%d" % (kin[0][0], kin[-1][0]),
                    "method": "X-ray crystallography", "measured": True},
            "fabs": {"pdb": ECD_ID, "what": "the business end of trastuzumab and of pertuzumab, "
                     "bound to that same HER2 in that same experiment, so where each sits on the "
                     "receptor is measured, not placed by us",
                     "method": "cryo-electron microscopy", "measured": True},
            "antibody_rest": {"what": "the rest of each antibody beyond the part that grips",
                              "measured": False,
                              "why": "6OGE holds only the gripping end; the stem is drawn"},
            "partner": {"pdb": PAIR_ID, "what": "HER3, the partner, and the growth signal held "
                        "between them", "method": "cryo-electron microscopy", "measured": True,
                        "placed_by": fit_note or "not placed"},
            "tm": {"what": "the helix crossing the membrane, residues %d-%d" % (TM_FROM, TM_TO),
                   "measured": False,
                   "why": "no experiment has it together with the rest of the receptor"},
            "assembly": {"what": "how the outside part and the kinase sit relative to each other",
                         "measured": False,
                         "why": "no one structure holds both; they are placed either side of "
                                "the membrane at a plausible spacing"},
            "numbering": "UniProt P04626 (precursor, signal peptide included)",
            "left_out": "the tail after residue 993, which has no fixed shape",
        },
    }
    with open(OUT, "w") as f:
        json.dump(data, f, separators=(",", ":"))
    if not keep:
        for q in (ecd_path, kin_path, pair_path):
            try:
                os.remove(q)
            except OSError:
                pass
    print("wrote %s: %d residues outside, %d in the membrane, %d inside; sugars on %s; "
          "fabs %s; partner %s"
          % (OUT, len(ecd), len(tm), len(kin), ", ".join("N%d" % n for n in glyco),
             ", ".join(fabs), fit_note or "none"))


if __name__ == "__main__":
    main()
