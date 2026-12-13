# Open Health Data

Open-source software that a patient or family runs on their own computer to gather the patient's medical records from every hospital and lab, keep the originals untouched, and see everything on one timeline. The project is also known as GitMed.

It was built by a family, for a real patient with a complex cancer treated at several hospitals, and it is in daily use for her care.

## Why

Medical records are scattered across hospitals, clinics and labs, each with its own portal, test names, units and file formats. The patient is the only person entitled to all of it, and usually the last to see it in one place. This project lets the patient hold the most complete copy and decide who else sees it.

## How it works

1. **Patient-authorized access.** The patient signs in through their health system's own patient portal (for example Epic MyChart) and approves access using the standard SMART on FHIR flow. The software never sees or stores the portal password.
2. **Download.** It reads the patient's records through FHIR R4 APIs: labs, vitals, medications, conditions, procedures, visits, doctors' notes and report text. Access is **read-only**; nothing in the medical record is ever changed.
3. **Keep the originals.** Every response is saved unchanged on the patient's own computer before any processing, so everything else can be rebuilt from it.
4. **Standardize.** Labs are mapped to LOINC codes and standard units (UCUM), and the same test from different hospitals is joined into one series.
5. **View.** A local web viewer puts everything on one shared time axis.
6. **Share (optional, by the patient).** The patient chooses what to show and to whom.

## What is built

All of this runs today for one patient.

**Records on one timeline**
- Lab results from several health systems, joined test by test, with reference ranges
- Medications as a timeline, with drug classes and half-life curves from US drug labels
- Vitals
- Procedures, surgeries, hospital stays and visits
- Circulating tumor DNA tests (Signatera and Northstar Response)
- Milestones and treatment decisions

**Imaging**
- A slice viewer for brain MRI, with lesion outlines, volumes over time and lesion trends
- CT, PET, bone scan, heart scan (MUGA), X-ray and ultrasound panels
- Radiation treatment plans, including a room view and a beam's-eye view

**Pathology and genomics**
- Microscope slide photos with labels and teaching layers
- Tumor and normal DNA findings, with pictures of the sequencing reads

**For other people**
- A review page where an outside pathologist can outline areas and leave notes, through a private link
- A slides-only page for sending to a lab
- A consent page that issues a recipient copy of the patient's consent to share
- A phone layout

**For the family**
- Written lessons that explain what each view shows, with sources
- A cost panel
- Hooks for an "Ask" assistant that answers questions about the record and cites the source page. The assistant's server lives outside this repository for now.

## What is not here yet

- An installer or setup guide for a second family
- Sample data, so the viewer can be tried without real records
- Health systems that do not use Epic
- Access controls set by the patient for each viewer
- A clean split between this patient's setup and the general code. Some scripts and notes still assume this one patient's files.

Help with any of these is welcome.

## Running the viewer

```
python3 serve_viewer.py
```

This serves the viewer on port 8766 on this computer only. It needs the patient's own data in the private `local/` folder, which is never committed. See `CLAUDE.md` and `HANDOFF.md` for the working notes on pulls, rebuilding and each panel.

## Data format

Lab results are stored one row per result, including:

- collection date and time
- test name (standardized and as originally reported)
- LOINC code
- value, unit and any qualifier (such as "<" or ">")
- reference range (standardized and as reported by the lab)
- abnormal flag
- source health system

The format is compatible with existing open patient datasets, so data from different contributors can be combined.

## Privacy and consent

- Each person's data is downloaded only with that person's own authorization through their patient portal.
- Data is stored on the patient's own computer. Nothing is sent anywhere unless the patient chooses to share it.
- Raw downloads, databases and everything in `local/` are excluded from this repository.
- Access tokens are kept in the computer's secure keychain and are never published.
- Anyone contributing data does so voluntarily and decides what to share.

## How it is built

The code is written by a family member who is a film and live-event technician, not a trained software engineer, working with AI coding tools and checking each result against the original record. It is plain Python and JavaScript with no build step.

## Terms of use

This software is provided "as is", without warranty of any kind. It is not a medical device and does not provide medical advice. Lab results and any charts or analyses produced by this project are for informational and research purposes only. Always consult a qualified healthcare professional about medical decisions.

Users are responsible for the data they choose to download and publish. Do not use this software to access records you are not authorized to access. See [TERMS.md](TERMS.md).

## License

MIT. See [LICENSE](LICENSE).

## Contact

Questions or issues: open an issue in this repository.
