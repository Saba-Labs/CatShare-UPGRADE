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
