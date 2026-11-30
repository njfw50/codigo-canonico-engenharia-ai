/* SPDX-License-Identifier: Apache-2.0
 * COE — Class C prototype; Canon I, II, XIV, XVII, XIX, XX.
 * No provider credentials or external dependencies. */
'use strict';
const { createHash } = require('crypto');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

class OperationalEngine {
  constructor({ authorize, acquire, ttlMs = 60000, maxCalls = 10,
    windowMs = 60000, maxBytes = 1048576, now = Date.now }) {
    if (typeof authorize !== 'function' || typeof acquire !== 'function' ||
        ![ttlMs, maxCalls, windowMs, maxBytes].every(n => Number.isSafeInteger(n) && n > 0))
      throw new TypeError('Invalid engine configuration');
    Object.assign(this, { authorize, acquire, ttlMs, maxCalls, windowMs, maxBytes, now });
    this.cache = new Map(); this.pending = new Map();
    this.calls = []; this.blockedUntil = 0;
    this.generation = 0; this.usedBytes = 0;
  }
  // Authorization precedes cache access; the provider/account/object tuple
  // must be bound by the caller to a trusted authenticated identity.
  async read(actor, ref) {
    const { provider, account, id } = ref;
    if (![provider, account, id].every(x => typeof x === 'string' && x.length))
      throw new TypeError('Invalid reference');
    const target = Object.freeze({ provider, account, id });
    const key = JSON.stringify([provider, account, id]);
    if (!(await this.authorize(actor, target))) throw new Error('Forbidden');
    const generation = this.generation;
    let item = this.cache.get(key);
    if (item && (item.expires <= this.now() || digest(item.bytes) !== item.sha256)) {
      this.usedBytes -= item.bytes.length; this.cache.delete(key); item = null;
    }
    if (!item) {
      let work = this.pending.get(key);
      if (!work) {
        const t = this.now();
        this.calls = this.calls.filter(x => x > t - this.windowMs);
        if (t < this.blockedUntil || this.calls.length >= this.maxCalls)
          throw new Error('Request budget exhausted or provider blocked');
        this.calls.push(t);
        // No automatic retry: an external failure must not amplify traffic.
        work = Promise.resolve().then(() => this.acquire(target)).then(raw => {
          if (generation !== this.generation) throw new Error('Memory invalidated');
          if (!Buffer.isBuffer(raw.bytes) || typeof raw.version !== 'string' || !raw.version)
            throw new TypeError('Expected original bytes and source version');
          if (raw.bytes.length > this.maxBytes) throw new Error('Object exceeds memory budget');
          const bytes = Buffer.from(raw.bytes);
          const value = { bytes, version: raw.version, sha256: digest(bytes),
            expires: this.now() + this.ttlMs };
          while (this.usedBytes + bytes.length > this.maxBytes && this.cache.size) {
            const oldest = this.cache.keys().next().value;
            this.usedBytes -= this.cache.get(oldest).bytes.length;
            this.cache.delete(oldest);
          }
          this.cache.set(key, value); this.usedBytes += bytes.length;
          return value;
        }).catch(err => {
          if (err && (err.status === 429 || err.status === 503)) {
            const delay = Number.isSafeInteger(err.retryAfterMs) && err.retryAfterMs >= 0
              ? Math.max(err.retryAfterMs, this.windowMs) : this.windowMs;
            this.blockedUntil = Math.max(this.blockedUntil, this.now() + delay);
          }
          throw err;
        }).finally(() => { if (this.pending.get(key) === work) this.pending.delete(key); });
        this.pending.set(key, work);
      }
      item = await work;
    }
    // A revoked actor may not receive results from an in-flight acquisition.
    if (!(await this.authorize(actor, target)) || generation !== this.generation)
      throw new Error('Forbidden or invalidated');
    return { bytes: Buffer.from(item.bytes), sha256: item.sha256, version: item.version,
      expires: item.expires };
  }
  // Conservative invalidation: old in-flight data cannot repopulate memory.
  clear() {
    this.generation++; this.cache.clear(); this.pending.clear(); this.usedBytes = 0;
  }
  // Context budget is measured in UTF-8 bytes, not model-specific tokens.
  // Reject rather than silently truncate or misrepresent source evidence.
  static selectContext(chunks, maxBytes) {
    if (!Number.isSafeInteger(maxBytes) || maxBytes < 0 ||
        !Array.isArray(chunks) || !chunks.every(x => typeof x === 'string'))
      throw new TypeError('Invalid context budget');
    const selected = []; let used = 0;
    for (const chunk of chunks) {
      const size = Buffer.byteLength(chunk, 'utf8');
      if (used + size <= maxBytes) { selected.push(chunk); used += size; }
    }
    return { selected, usedBytes: used, omitted: chunks.length - selected.length };
  }
}
module.exports = { OperationalEngine };
