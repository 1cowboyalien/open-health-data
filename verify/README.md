# Verification loop

The viewer asserts things. A lesion was some number of millimetres across on a date. A
course gave so many treatments. A pathway arrow is a brake. Until now a claim that had been checked against
a source and a claim nobody had ever looked at twice appeared on the page in exactly the
same type. **The point of this folder is to make "never checked" a state you can see.**

It is not an attempt at full automation, and not an audit of anyone's work. Most of what
it finds will be our own mistakes, because most of the claims are ours to begin with.

## Where it came from

The inside-the-cell pathway view had an arrow drawn from mTOR to PI3K as a feedback
brake. That step does not exist. No amount of re-reading the reasoning that produced it
was going to catch it; asking OmniPath caught it in about twenty minutes, and the real
route turned out to be mTOR → S6K ⊣ IRS1, with S6K ⊣ mTOR. That became
`build_pathway_evidence.py`, which now asks an outside database about every arrow the
view draws and records how many papers and how many databases carry each one. This
folder generalises that pattern to the rest of the project.

## Three kinds of claim, three authorities

Each kind needs a different authority, so each needs a different check.

| kind | example | authority | status |
|---|---|---|---|
| **hers** | a lesion's size on a given scan; a course's dose and number of treatments | `deep_read/products/facts.tsv` — 91,997 fact cards drawn from the record text, each with the file and lines it came from | `check_hers.py`, imaging only |
| **general** | breaks per gray, α/β values, which protein brakes which | an outside database, or at minimum a DOI/PMID that resolves | `build_pathway_evidence.py` (OmniPath), pathway arrows only |
| **ours** | lesion volumes, the dose grid, the growth backcast | none exists — so require a *stated internal cross-check* | not built; the pattern to copy is in `local/imaging/imaging.json` → `dose.notes`, where each dose note names the printed plan sum it was checked against and the file holding that check |

A fourth state matters as much as the three kinds: **an honest absence**. Where the
records simply do not say, the right thing is already being done in places —
"why they were boosted is not stated in the records". That is not a gap to close.

## What is built

`check_hers.py` — takes the claims in a live data file that name a date and a figure
about Erica, and looks each one up in the fact cards. It reports, per claim:

- **confirmed, figure and site** — the figure is in a card from that date, and the card
  puts it in the same place the row names
- **figure found, site not confirmed** — the figure is there but the card describes a
  different part of the brain. Needs a person. This is the check that earns its keep: on
  the first run it refused a size claim about one lesion that had matched, on the right
  date, a card describing a different lesion that happened to measure the same
- **ours-by-convention** — the records printed a word, not a number, and the viewer
  stores a stand-in figure for it by our own convention. Not an error; the reader of the
  page is simply not told which numbers these are
- **not found** — nothing on any candidate date carries the figure

Output goes to `local/verify/` (never committed: it quotes the records).

```bash
python3 -I verify/check_hers.py          # writes the TSV and a summary
python3 -I verify/check_hers.py --dry    # prints the summary, writes nothing
```

### How much to trust it

A string match on a fact card is weak evidence on its own, so the script was tested
against a negative control: shifting every claimed size by 0.3 mm turned all but two of the
confirmations into "not found". It discriminates. What it cannot do is reach the records
themselves — `facts.tsv` is the only authority it uses, so anything the deep read did not
cover is invisible to it, and a "not found" says the fact cards are silent, not that the
records are.

## What is not covered yet

Measured over the live data files in `local/` on 24 Dec 2026: 6,385 text strings of 40
characters or more, 1,223 of them carrying a number-with-unit or a date — the ones a
reader could act on. Of those, 427 carry no source on them or on any parent node.

| area | checkable claims | no source anywhere | note |
|---|---|---|---|
| `costs/costs.json` | 470 | 0 | already sourced throughout; the pattern worth copying |
| `imaging/imaging.json` | 157 | 138 | 83 now checked by `check_hers.py`; the dose notes and volumetry are **ours** and need internal cross-checks |
| `dna/dna.json` | 89 | 27 | |
| `cellsim/cellsim.json` | 62 | 17 | mostly **general**; the pathway arrows are already done |
| `pathology/reference/education_research_2026-11-18.json` | 53 | 31 | **general**; needs resolving DOIs/PMIDs |
| `decisions/decisions.json` | 40 | 1 | |
| `pathology/lessons.json` | 26 | 26 | **teaching prose, not data rows.** Agreed 24 Dec 2026: flagged as unchecked now, worked through by hand later — a machine cannot check a paragraph, and an unsourced error in teaching material costs more than elsewhere |
| `imaging/rt/srs_2025.rtplan.json` | 23 | 23 | |
| `imaging/studies.json` | 15 | 15 | |

Counts come from a heuristic, not a definition: a "claim" here is any text string of 40
characters or more carrying a number-with-unit or a date, which still catches prose that
asserts nothing. Treat the table as a map of where to look, not a defect count.

## Agreed shape, 24 Dec 2026

1. **Checker before inventory.** A list of unchecked claims is worth less than one real
   check. Imaging first, because it has both the most claims and the best authority.
2. **Internal only for now.** Nothing appears in the viewer yet. The check needs to prove
   it is not noisy before a mark goes in front of readers, clinicians included.
3. **Lessons prose in scope, but after the data rows.**
4. **Do not chase 100%.** Photo captions and panel prose need no citation. The target is
   every claim a reader could act on.
5. **The loop finds our own mistakes.** That is the use of it. Nothing here is a judgement
   on any lab, hospital or clinician, and a claim the script cannot confirm is a claim for
   a person to read, not a claim that is wrong.
