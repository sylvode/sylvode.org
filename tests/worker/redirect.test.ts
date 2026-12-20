// The Worker entry (worker/index.js): www.sylvode.org and plain http are sent
// to the canonical https://sylvode.org URL with path and query kept; canonical
// requests reach the static assets binding untouched.
// Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../../worker/index.js';
import { CANONICAL_ORIGIN, INSTALL_SCRIPT_PATH, INSTALL_SCRIPT_URL, canonicalLocation, installScriptLocation } from '../../worker/redirect.js';

interface Call {
  request: Request;
}

function fakeEnv() {
  const calls: Call[] = [];
  const env = {
    ASSETS: {
      fetch: async (request: Request) => {
        calls.push({ request });
        return new Response('asset', { status: 200, headers: { 'X-From': 'assets' } });
      }
    }
  };
  return { env, calls };
}

async function run(url: string, init?: RequestInit) {
  const { env, calls } = fakeEnv();
  const request = new Request(url, init);
  const response = await worker.fetch(request, env);
  return { request, response, calls };
}

function assertRedirect(response: Response, location: string) {
  assert.equal(response.status, 301);
  assert.equal(response.headers.get('Location'), location);
  assert.equal(response.headers.get('Strict-Transport-Security'), 'max-age=31536000');
  assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(response.headers.get('Cache-Control'), 'public, max-age=3600');
  assert.equal(response.headers.get('Set-Cookie'), null);
}

test('www is redirected to the apex with path and query kept', async () => {
  for (const [from, to] of [
    ['https://www.sylvode.org/', 'https://sylvode.org/'],
    ['https://www.sylvode.org/about/?x=1', 'https://sylvode.org/about/?x=1'],
    ['https://www.sylvode.org/zh/', 'https://sylvode.org/zh/'],
    ['https://www.sylvode.org/about', 'https://sylvode.org/about'],
    ['https://WWW.Sylvode.org/a/b?q=1&r=%20s', 'https://sylvode.org/a/b?q=1&r=%20s']
  ]) {
    const { response, calls } = await run(from);
    assertRedirect(response, to);
    assert.equal(calls.length, 0, from);
  }
});

test('a fragment is never part of the target', async () => {
  const { response } = await run('https://www.sylvode.org/about/#team');
  assertRedirect(response, 'https://sylvode.org/about/');
});

test('plain http on either host is redirected to https on the apex', async () => {
  for (const [from, to] of [
    ['http://sylvode.org/', 'https://sylvode.org/'],
    ['http://sylvode.org/zh/?x=1', 'https://sylvode.org/zh/?x=1'],
    ['http://www.sylvode.org/about/', 'https://sylvode.org/about/']
  ]) {
    const { response, calls } = await run(from);
    assertRedirect(response, to);
    assert.equal(calls.length, 0, from);
  }
});

test('apex https passes the same request to the assets binding untouched', async () => {
  for (const url of ['https://sylvode.org/', 'https://sylvode.org/about', 'https://sylvode.org/nope/?x=1', 'https://sylvode.org//evil.example/']) {
    const { request, response, calls } = await run(url, { headers: { 'Accept-Language': 'zh' } });
    assert.equal(calls.length, 1, url);
    assert.equal(calls[0].request, request, url);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('X-From'), 'assets');
    assert.equal(await response.text(), 'asset');
  }
});

test('the target origin is fixed whatever the path or headers say', async () => {
  const hostile = [
    'https://www.sylvode.org//evil.example/',
    'https://www.sylvode.org//evil.example/%2F..',
    'https://www.sylvode.org/\\evil.example/',
    'https://www.sylvode.org/@evil.example',
    'http://www.sylvode.org//evil.example/?next=https://evil.example/',
    'http://sylvode.org//evil.example'
  ];
  for (const from of hostile) {
    const { response } = await run(from, {
      headers: { 'X-Forwarded-Host': 'evil.example', 'X-Forwarded-Proto': 'http', Forwarded: 'host=evil.example' }
    });
    assert.equal(response.status, 301, from);
    const location = response.headers.get('Location')!;
    assert.ok(location.startsWith(`${CANONICAL_ORIGIN}/`), `${from} -> ${location}`);
    // Resolved as a browser would, the target stays on the canonical origin.
    assert.equal(new URL(location).origin, CANONICAL_ORIGIN, `${from} -> ${location}`);
  }
});

test('canonicalLocation returns null only for https on the apex', () => {
  assert.equal(canonicalLocation(new URL('https://sylvode.org/x?y=1')), null);
  assert.equal(canonicalLocation(new URL('https://www.sylvode.org/x?y=1')), 'https://sylvode.org/x?y=1');
  assert.equal(canonicalLocation(new URL('http://sylvode.org/x')), 'https://sylvode.org/x');
});

test('install script redirect target is pinned to an immutable 40-hex commit on raw.githubusercontent.com', () => {
  assert.equal(INSTALL_SCRIPT_PATH, '/install.sh');
  assert.match(INSTALL_SCRIPT_URL, /^https:\/\/raw\.githubusercontent\.com\/sylvode\/tensvode\/[0-9a-f]{40}\/scripts\/install\.sh$/);
});

test('exact /install.sh on canonical apex returns 302 to the pinned script without touching assets', async () => {
  for (const url of [
    'https://sylvode.org/install.sh',
    'https://sylvode.org/install.sh?foo=bar',
    'https://sylvode.org/install.sh#x'
  ]) {
    const { response, calls } = await run(url, {
      headers: { 'X-Forwarded-Host': 'evil.example', 'X-Forwarded-Proto': 'http' }
    });
    assert.equal(response.status, 302, url);
    assert.equal(response.headers.get('Location'), INSTALL_SCRIPT_URL, url);
    assert.equal(response.headers.get('Strict-Transport-Security'), 'max-age=31536000');
    assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
    assert.equal(response.headers.get('Cache-Control'), 'public, max-age=300');
    assert.equal(response.headers.get('Set-Cookie'), null);
    assert.equal(calls.length, 0, url);
  }
});

test('www and plain http /install.sh canonicalize with 301 first, then resolve to 302', async () => {
  for (const from of [
    'https://www.sylvode.org/install.sh',
    'http://sylvode.org/install.sh',
    'http://www.sylvode.org/install.sh'
  ]) {
    const hop1 = await run(from);
    assertRedirect(hop1.response, 'https://sylvode.org/install.sh');
    assert.equal(hop1.calls.length, 0, from);
    const hop2 = await run(hop1.response.headers.get('Location')!);
    assert.equal(hop2.response.status, 302, from);
    assert.equal(hop2.response.headers.get('Location'), INSTALL_SCRIPT_URL, from);
    assert.equal(hop2.calls.length, 0, from);
  }
});

test('non-exact .sh paths are never redirected by the installer rule', async () => {
  for (const url of [
    'https://sylvode.org/install.sh/',
    'https://sylvode.org/zh/install.sh',
    'https://sylvode.org/ka/install.sh',
    'https://sylvode.org/other.sh',
    'https://sylvode.org/scripts/install.sh',
    'https://sylvode.org/INSTALL.SH'
  ]) {
    assert.equal(installScriptLocation(new URL(url)), null, url);
    const { request, response, calls } = await run(url);
    assert.equal(calls.length, 1, url);
    assert.equal(calls[0].request, request, url);
    assert.equal(response.status, 200);
  }
});
