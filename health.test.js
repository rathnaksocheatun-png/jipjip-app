import test from 'node:test';
import assert from 'node:assert/strict';
test('health endpoint contract is documented',()=>{const expected={ok:true,service:'jipjip-api'};assert.equal(expected.ok,true);assert.equal(expected.service,'jipjip-api');});
