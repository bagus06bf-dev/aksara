import test from 'node:test';
import assert from 'node:assert/strict';
import {buildWranglerDevArgs} from './dev.mjs';

test('defaults to port 3000, ip 0.0.0.0, and local compatibility date when no flags are provided',()=>{
 assert.deepEqual(
  buildWranglerDevArgs([]),
  ['dev','--port','3000','--ip','0.0.0.0','--compatibility-date','2026-05-15']
 );
});

test('maps --host to --ip while preserving --port',()=>{
 assert.deepEqual(
  buildWranglerDevArgs(['--port','3000','--host','0.0.0.0']),
  ['dev','--port','3000','--ip','0.0.0.0','--compatibility-date','2026-05-15']
 );
});

test('maps --host= form to --ip and preserves extra wrangler flags',()=>{
 assert.deepEqual(
  buildWranglerDevArgs(['--host=127.0.0.1','--port=3000','--local']),
  ['dev','--ip','127.0.0.1','--port=3000','--local','--compatibility-date','2026-05-15']
 );
});

test('does not duplicate --ip or --compatibility-date if already passed',()=>{
 assert.deepEqual(
  buildWranglerDevArgs(['--ip','0.0.0.0','--host','0.0.0.0','--port','3000','--compatibility-date','2026-05-22']),
  ['dev','--ip','0.0.0.0','--port','3000','--compatibility-date','2026-05-22']
 );
});
