# n8n-nodes-papermill

Experimental native n8n community node adapted from [Papermill](https://github.com/DASPRiD/papermill), upstream commit `a6ef8f04df88a0ab6b74adc659991aa3390baf8d`. BSD-2-Clause; see LICENSE. No CLI, Docker socket or Linux keyring required.

## Status

Development preview, not production-ready or published to npm. Both upstream sources (o2 Germany mobile and Vodafone Germany) have separate adapters. Portal APIs are unofficial and may change. DSL, business accounts and other providers are not verified. o2 interactive SMS/challenge stages stop deliberately rather than automating verification; trusted device token is optional and is never returned. Vodafone requires an authorized portal client API key and OAuth state validation; live compatibility is not verified. No personal credentials, raw portal payloads or real invoices belong in GitHub or CI.

## Operations

- Test Connection: authenticate and discover accounts; no invoice download or downstream writes.
- List Invoices: metadata only; limit defaults to one newest invoice.
- Download Invoices: original PDF, SHA-256 and metadata in JSON; binary field data. Select exact ID from List Invoices or restrict date and limit.
- Test Processing (Offline): synthetic blank PDF; no credential lookup or network access.
- Validate Input PDF (Offline): check binary PDF signature, EOF and size, compute hash; not full PDF validation.

Offline test output has test=true. Never connect test output to production upload nodes. No persistent cross-execution deduplication: implement durable state and unique keys in the downstream workflow before any Paperless or Lexoffice writes.

## Development

Node.js 22, npm install --ignore-scripts, npm test, npm pack --dry-run. Review dependencies and generate/commit a lockfile before release. Install only a reviewed package in an isolated n8n instance, then run offline operations before configuring real credentials. Live portal testing is not done in CI. Use n8n credential storage only; never put tokens in expressions or workflow JSON. Disable saving execution data where appropriate: downloaded invoices and account identifiers are sensitive.

## Acceptance

Build, offline unit tests, mocked provider flows, isolated n8n integration, live connection/list/download for each provider, manual review of authentication challenges and dependency lockfile, then controlled downstream test. No release or production deployment until reviewed.

## Host security boundary

The package uses n8n-workflow only as a compile-time development dependency. It does not load or install another copy at runtime. The production dependency audit remains mandatory. The n8n host itself still owns its dependency graph: GHSA-mrhx-c7xc-m3w5 affects the Zod 3 dependency in the examined n8n-workflow 3.5.3 graph. This change does not patch the host or make the development dependency graph vulnerability-free. Keep n8n updated; check host advisories independently. The unverified beta is not a verified community node and still requires an isolated runtime test.
