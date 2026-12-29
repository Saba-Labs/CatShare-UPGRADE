// node --experimental-strip-types --test scripts/brand-policy.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { isBrandStore, brandRoute, brandPages } from '../src/urbanKid/policy.ts';

test('assignment requires the exact configured store', () => {
  assert.equal(isBrandStore('other', 'store-a'), false);
  assert.equal(isBrandStore('', ''), false);
  assert.equal(isBrandStore('store-a', 'store-a'), true);
});
for (const base of ['/', '/store/example']) {
  const prefix = base === '/' ? '' : base;
  test('brand routes on ' + base, () => {
    for (const page of brandPages) {
      assert.equal(brandRoute(prefix + '/' + page + '/', base, false), page);
    }
    for (const path of ['/products/example', '/collections/all', '/checkout/details', '/checkout/review']) {
      assert.equal(brandRoute(prefix + path, base, false), '');
      assert.equal(brandRoute(prefix + path, base, true), null);
    }
    assert.equal(brandRoute(prefix + '/unknown', base, false), '');
  });
}

import { readFile } from 'node:fs/promises';
import { openPrivatePackage, canPreview } from '../src/urbanKid/privatePreview.ts';

test('a copied slug and an unverified archive cannot open a private preview', async () => {
  assert.equal(await canPreview('urbankid'), false);
  await assert.rejects(openPrivatePackage(new Blob(['invalid'])), /Unexpected package/);
});

test('private preview resolves every page offline', { skip: !process.env.BLUSH_TEST_ZIP }, async () => {
  const render = await openPrivatePackage(new Blob([await readFile(process.env.BLUSH_TEST_ZIP)]));
  for (const page of brandPages) {
    const html = render(page.replace('/', '-') || 'home');
    assert.ok(html.includes('data:font/woff') && html.includes('data:image/'), page);
    assert.doesNotMatch(html, /\/themes\/urbankid\/|Bestsellers|class="card"|id="muslin-range"/);
    assert.ok(html.includes('<script>'), page);
  }
});
