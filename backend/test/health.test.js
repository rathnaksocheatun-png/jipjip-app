import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

test('API exposes health and readiness endpoints', async (t) => {
  const port = 4100 + Math.floor(Math.random() * 1000);
  const child = spawn(process.execPath, ['dist/server.js'], {
    env: {
      ...process.env,
      NODE_ENV: 'test',
      PORT: String(port),
      APP_ORIGIN: 'http://localhost:5500'
    },
    stdio: 'ignore'
  });

  t.after(() => {
    child.kill('SIGTERM');
  });

  let response;
  let lastError;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      response = await fetch(`http://127.0.0.1:${port}/healthz`);
      break;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }

  assert.ok(response, `API did not start: ${String(lastError)}`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, service: 'jipjip-api' });

  const readiness = await fetch(`http://127.0.0.1:${port}/readyz`);
  assert.equal(readiness.status, 503);
  assert.deepEqual(await readiness.json(), {
    ready: false,
    dependencies: { supabase: false }
  });
});
