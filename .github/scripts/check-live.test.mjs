import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {verifyLive} from './check-live.mjs';

const current = Buffer.from('current encrypted bytes');
const sha = crypto.createHash('sha256').update(current).digest('hex');
const expected = ['index.html', 'offline-list.json', 'sw.js', 'f/image.bin'].map(rel => ({rel, sha}));

test('stale homepage stops before downloading images', async () => {
  const requested = [];
  await assert.rejects(verifyLive(expected, {
    fetchFile: async url => { requested.push(url); return new Response('old deployment'); },
    probeTimeout: 0, log() {},
  }), /New deployment visibility failed/);
  assert.equal(requested.length, 3);
  assert.ok(requested.every(url => !url.includes('image.bin')));
});

test('after probes match, only failed ciphertext is retried', async () => {
  const counts = new Map();
  const imageUrls = new Set();
  const result = await verifyLive(expected, {
    fetchFile: async url => {
      const file = new URL(url).pathname;
      const count = (counts.get(file) || 0) + 1;
      counts.set(file, count);
      if (file.endsWith('image.bin')) imageUrls.add(url);
      return new Response(url.includes('image.bin') && count === 1 ? 'old bytes' : current);
    },
    wait: async () => {}, log() {},
  });
  assert.equal(result.files, 4);
  assert.equal(result.bytes, current.length * 4);
  assert.equal(imageUrls.size, 2);
  for (const [url, count] of counts) assert.equal(count, url.includes('image.bin') ? 2 : 1);
});

test('verified unchanged image is not downloaded on later deployments', async () => {
  const requested=[];
  const result=await verifyLive(expected, {
    previousFiles:Object.fromEntries(expected.map(item=>[item.rel,item.sha])),
    fetchFile:async url=>{requested.push(url);return new Response(current);}, log() {},
  });
  assert.equal(result.files,3);
  assert.equal(result.reusedFiles,1);
  assert.ok(requested.every(url=>!url.includes('image.bin')));
});
