# Canonical Operational Engine (COE) — 0.1.0 experimental
**Class C · Operational implementation · Not a canon · Not homologated**

Executive authority: [DE-COE-2026-11-30](../../docs/book_of_life/DE-COE-2026-11-30.md).

## Operational protocol
1. Establish authenticated identity and scope of each request.
2. Resolve the authorized provider/account/object reference.
3. Reuse verified, unexpired original bytes; deduplicate concurrent acquisitions of the same reference.
4. On a miss, enforce a request budget and respect provider backoff. No automatic retry.
5. Preserve the source version, SHA-256 and expiry. Hash proves local consistency, not authenticity of the remote provider.
6. Select only relevant complete chunks for model context within the configured budget; do not discard original evidence.
7. Invalidate on revocation or source change; never represent an unverified snapshot as current.
8. Record significant events without sensitive payloads.

## Prototype
Node.js >=14, CommonJS, no package dependencies. Run:
```sh
node operations/coe/test.js
```
The adapter must supply trusted authorization and an acquisition function returning original bytes and a version identifier. One shared instance is needed for the participating agents. The in-memory cache and request budget are process-local, not distributed. The prototype enforces a byte budget, not actual tokenizer accounting, and uses TTL rather than provider change notifications. SHA-256 is not a signature. No persistent storage or live provider access is included.

## Required before real data or production
Encrypted persistent storage with independently managed keys, per-object retention and deletion, robust authorization and revocation, authenticated source metadata, full attachment/MIME ingestion, differential synchronization with deletion handling, provider-specific quota accounting (including weighted requests and in-flight concurrency), retry policy and telemetry, actual model-token counting, and documented threat model. All external provider terms and access scopes must be respected. Demonstrate measured savings and freshness against a baseline; 100% critical checks and proposed >=95% overall acceptance, with human reconstructive review. Never weaken existing audits.

The code and tests are an initial isolated implementation, not a completed Gmail connector or validated production system.
