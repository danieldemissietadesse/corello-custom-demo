# Job handoff API

This is a local demonstration API designed by Daniel Demissie. [Corello.ai’s product overview](https://www.corello.ai/) describes operator knowledge, job-specific instructions and quoting. The [founder’s page](https://www.corello.ai/meetfounder) identifies the brand. These endpoints are my own design for a fictional job.

## What runs where

```text
Local browser   → GET handoff / POST compare → Node loopback adapter → disk
Static browser  → direct service call                              → sample files
Offline browser → direct service call                              → embedded records
                         ↓
         shared CSV checks and job identity checks
                         ↓
         inspection state → role tasks + citations → JSON
```

The [server](../server/http.js) accepts only selected fields, reads only prepared fixtures and keeps no per-user state. The [service](../dist/handoff.js) calls the same [CSV parser and inspection checks](../dist/release.js) in each mode. The role controls what to do next. It never changes the evidence. No endpoint accepts chat history, local notes, approval overrides or arbitrary paths.

Use `npm start` and open the local handoff. In **Explore the API**, local mode displays the actual request and response. Static and offline editions show the equivalent request alongside the result computed in the browser.

## Read one handoff

```sh
curl 'http://127.0.0.1:8080/api/v1/jobs/1842/handoff?evidence=original&role=estimator&quantity=36'
```

The [full 200 response](handoff.json) includes the following fields.

```json
{
  "job": "1842",
  "role": "estimator",
  "comparison": {
    "reference": "Q-118", "revision": "B", "currency": "USD",
    "unitPrice": 148, "quantity": 36, "total": 5328, "approvedQuote": false
  },
  "dispatchAuthorized": false
}
```

## Compare two inspection records

```sh
curl 'http://127.0.0.1:8080/api/v1/jobs/1842/compare' \
  -H 'Content-Type: application/json' \
  -d '{"evidence":"original","compareTo":"pending","role":"quality"}'
```

The [full 200 response](comparison.json) includes two complete handoffs. The following excerpt highlights what changed.

```json
{
  "current": { "inspection": { "state": "held", "title": "Photo required" } },
  "alternate": { "inspection": { "state": "pending", "title": "Review required" } },
  "statusChanged": true
}
```

The comparison is read-only. The operator still has to open the alternative record to switch the active evidence. [Contract tests](../tests/api.test.js) check the full JSON examples against actual HTTP responses.

## Inputs and outcomes

| Field | Accepted values | Default |
| --- | --- | --- |
| evidence | original, pending, cleared, conflict, unknown | original |
| compareTo | A different evidence key, accepted by POST only | Required for POST |
| role | operator, quality, estimator | operator |
| quantity | Whole number 1–100,000. Send a JSON number for POST. | 36 |

Quantity affects only the estimator’s historical comparison. Amounts use USD. A handoff includes the actual job lot, inspection status, role-specific tasks, and source IDs and locators for the [sample packet](../dist/shop-files/records.json). The selected CSV provides the current inspection rows. The state is held, pending, cleared, conflict or unknown. A missing final row yields an unknown state. Even a cleared inspection leaves dispatch authorization false.

The API returns a JSON error object such as `{"error":"Choose a known inspection record."}` for invalid input. HTTP 400 covers malformed JSON, unknown fields, duplicate query parameters or invalid values. Unknown operations or jobs return 404. Unsupported methods return 405, bodies over 2 KiB return 413 and non-JSON comparison requests return 415. An unavailable packet returns 503. The service is for local use only.
