# Inspection Desk · Can job 1842 ship?

[Try the job](https://danieldemissie.com/showcase/inspection-desk/?scenario=inspection) · [Download an offline copy](https://danieldemissie.com/showcase/inspection-desk/inspection-offline.zip) · [Review the checks](tests/release.test.js)

A shop has a repeat order for 36 impellers. The drawing changed, the shift ended and a required inspection photo is missing. I built a small workspace to help someone find the record behind a decision.

![Inspection Desk with a question, answer and the supporting inspection rows](docs/preview.jpg)

## Follow the evidence

Select a different inspection record at the top. Each choice loads a real CSV from [the fictional job folder](dist/shop-files/). Click the row citations and compare the source files with the answer.

| Inspection CSV | Decision |
| --- | --- |
| [Missing photo](dist/shop-files/inspection-1842.csv) | Hold for the photo and final review. |
| [Photo attached](dist/shop-files/inspection-photo.csv) | Wait for the quality desk. |
| [Quality signed](dist/shop-files/inspection-signed.csv) | Inspection cleared. Dispatch remains a separate decision. |
| [Records conflict](dist/shop-files/inspection-conflict.csv) | A signature conflicts with the missing photo. Reconcile the records. |
| [Missing record](dist/shop-files/inspection-incomplete.csv) | The final row is absent. No decision is available. |

Try “What changed between B and C?” or “What would 36 pieces cost at the last rate?” The prior $148 price gives a $5,328 comparison. Open the worksheet to change the quantity. A historical rate is not a new approved quote.

## Design

- [CSV validation and state rules](dist/release.js) read a controlled eight-column checklist. They check the part, revision, operations, evidence and owner against the prepared job. The latest inspection snapshot supersedes the earlier traveler and handoff for the final check.
- [Passage search](dist/studio-search.js) ranks indexed passages by terms and shop vocabulary. [Answer rules](dist/studio-chat.js) handle supported questions, follow-ups, calculations and citations. The graph uses hand-curated file links. This demo uses no live language model.
- [The workspace](dist/studio.js) opens a cited passage, switches evidence and runs the worksheet. PDF and spreadsheet passages are prepared in [records.json](dist/shop-files/records.json). Browser notes cannot authorize release. Conversations and imported text can persist in local storage, so use sample text only.

The example is a personal experiment with fictional records. It is limited to this job and a narrow CSV format. It does not connect to a factory system, authenticate signatures, approve shipments or interpret arbitrary production files.

## Run from source

Use Node.js 22, npm and Python 3. The offline build packages the same logic, five snapshots, source documents and fonts in one HTML file.

```sh
npm ci
npm test
npm run offline
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

Open [the local job](http://127.0.0.1:8080/?scenario=inspection). Tests include nine evidence and failure cases, 23 conversation checks, local-note retrieval and 11 passage-ranking checks. Changing a signed record, changing its revision or substituting the missing-photo CSV must prevent approval.

[Font notices](dist/assets/licenses/) are included. AI coding assistance was used for the sample workspace, implementation, testing and documentation.
