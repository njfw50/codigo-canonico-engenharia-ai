/* SPDX-License-Identifier: Apache-2.0 */
'use strict';
const assert = require('assert');
const { OperationalEngine } = require('./index');
(async () => {
  let time = 1000, calls = 0, allowed = true;
  const ref = {provider:'mock',account:'a',id:'email'};
  const engine = new OperationalEngine({
    authorize: async (actor, target) => allowed && actor === target.account,
    acquire: async () => { calls++; return {bytes:Buffer.from('original'),version:'1'}; },
    ttlMs: 100, maxCalls: 3, windowMs: 1000, now: () => time
  });
  const [a,b] = await Promise.all([engine.read('a',ref),engine.read('a',ref)]);
  assert.strictEqual(calls,1); assert.deepStrictEqual(a,b);
  a.bytes.fill(0);
  assert.strictEqual((await engine.read('a',ref)).bytes.toString(),'original');
  assert.strictEqual(calls,1);
  await assert.rejects(engine.read('b',ref),/Forbidden/);
  allowed=false; await assert.rejects(engine.read('a',ref),/Forbidden/); allowed=true;
  time+=101; await engine.read('a',ref); assert.strictEqual(calls,2);
  await engine.read('b',{...ref,account:'b'}); assert.strictEqual(calls,3);
  await assert.rejects(engine.read('a',{...ref,id:'new'}),/budget/);
  engine.clear(); await assert.rejects(engine.read('a',ref),/budget/);
  time+=1001; await engine.read('a',ref); assert.strictEqual(calls,4);
  assert.deepStrictEqual(OperationalEngine.selectContext(['é','abc','x'],3),
    {selected:['é','x'],usedBytes:3,omitted:1});
  let retries=0;
  const limited = new OperationalEngine({
    authorize:async()=>true, acquire:async()=>{retries++;throw Object.assign(new Error('rate'),{status:429,retryAfterMs:2000});},
    now:()=>time,windowMs:1000
  });
  await assert.rejects(limited.read('a',ref),/rate/);
  await assert.rejects(limited.read('a',{...ref,id:'2'}),/blocked/);
  assert.strictEqual(retries,1);
  let release, started;
  const ready = new Promise(r=>{started=r;});
  const racing = new OperationalEngine({authorize:async()=>true, acquire:()=>new Promise(r=>{release=r;started();})});
  const pending = racing.read('a',ref); await ready; racing.clear();
  release({bytes:Buffer.from('old'),version:'1'});
  await assert.rejects(pending,/invalidated/);
  console.log('COE synthetic checks passed');
})().catch(e=>{ console.error(e); process.exitCode=1; });
