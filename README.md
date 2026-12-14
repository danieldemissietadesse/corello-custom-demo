# Corello.ai Custom Demo

[Try the shift handoff](https://danieldemissie.com/showcase/corello-custom-demo/?view=handoff&role=quality&compareTo=pending) · [Ask about the job](https://danieldemissie.com/showcase/corello-custom-demo/?scenario=inspection) · [Download the offline edition](https://danieldemissie.com/showcase/corello-custom-demo/inspection-offline.zip) · [API examples](docs/API.md)

I wanted to join Corello.ai, so I built this independent demo to explore interfaces and API architecture for a manufacturing team. The job and records are fictional. Corello.ai did not commission or endorse this project.

[Corello.ai](https://www.corello.ai/) describes helping smaller manufacturers connect operator knowledge, work instructions and historical quotes. I chose a repeat order for 36 impellers to see how those needs intersect. The drawing changed, the shift ended and the new inspection photo is missing. What should each person do next?

![Corello.ai Custom Demo showing job 1842 and the records behind a shift handoff](docs/preview.jpg)

## Work through the order

1. Open **Shift handoff** as the quality desk. Compare **Missing photo** with **Photo attached**. The photo resolves one issue, but a reviewer still has to sign.
2. Select the revision packet citation. The inspector opens page 2 of the change notice. Open the original drawing or download the checklist to verify it.
3. Change to **Estimator**. The earlier $148 unit price gives a $5,328 comparison for 36 pieces. Changing the quantity affects the estimate only. Revision C adds inspection work that needs a fresh review.
4. Open **Explore the API** to inspect the request and download its JSON response. Switch to **Operator** to see the same job from the next shift’s perspective.
5. In **Job assistant**, ask “What changed between B and C?” or “Can we ship?” Follow the citations, browse the knowledge graph or open the quote worksheet.

| Inspection record | Effect on job 1842 |
| --- | --- |
| [Missing photo](dist/shop-files/inspection-1842.csv) | Hold for the photo and final review. |
| [Photo attached](dist/shop-files/inspection-photo.csv) | Wait for the quality desk. |
| [Quality signed](dist/shop-files/inspection-signed.csv) | Inspection cleared. Dispatch remains a separate decision. |
| [Records conflict](dist/shop-files/inspection-conflict.csv) | A signature conflicts with the missing photo. Reconcile the records. |
| [Missing record](dist/shop-files/inspection-incomplete.csv) | The final row is absent. No decision is available. |

## Run it locally

Use Node.js 22. The local server uses built-in modules only.

```sh
npm test
npm start
```

Open [the local workspace](http://127.0.0.1:8080/?view=handoff). The local server binds to loopback and exposes [two HTTP endpoints](docs/API.md). Set PORT to choose another port. The hosted static edition and portable HTML call the same service directly in the browser. To regenerate the offline HTML and ZIP with Python 3 and the pinned esbuild dependency, run the following commands.

```sh
npm ci
npm run offline
```

## How the pieces fit

- [The handoff service](dist/handoff.js) takes a job packet and a checklist reader. It selects the current evidence, runs the [inspection rules](dist/release.js) and returns tasks with source locators. Comparing two snapshots leaves the order untouched.
- [The loopback server](server/http.js) validates HTTP requests and reads a fixed set of fictional files. [The handoff UI](dist/brief-view.js) uses HTTP on that server and reads bundled records elsewhere. The two modes share the same decision logic.
- [Passage search](dist/studio-search.js) ranks prepared passages by terms and shop vocabulary. [Answer rules](dist/studio-chat.js) handle supported questions, follow-ups, calculations and citations. The graph uses hand-curated links. The [document index](dist/shop-files/records.json) contains excerpts prepared from the PDFs and workbook.
- [HTTP tests](tests/api.test.js) exercise 15 role and evidence combinations, all 20 ordered snapshot comparisons, malformed requests, source locators and example responses. [Inspection tests](tests/release.test.js), [conversation checks](tests/studio-check.mjs) and [ranking checks](tests/rank-check.mjs) cover altered records, local notes and retrieval.

The demo handles one job and a controlled CSV format. The newest inspection snapshot supersedes the traveler and shift note for final review. Browser notes cannot establish approval. Conversations and imported text can persist in local storage, so use sample text only. The demo has no connection to Corello.ai systems, live AI models or factory software. It cannot authenticate signatures, dispatch orders or issue quotes.

[Font notices](dist/assets/licenses/) are included. AI coding assistance was used for implementation, testing and documentation.
