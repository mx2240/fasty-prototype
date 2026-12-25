import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CURATED_SECTIONS } from '../src/config/storefront.js';

function byIds(products, ids) {
  const map = new Map();
  for (const product of products) {
    map.set(product.id, product);
    if (product.slug) map.set(product.slug, product);
  }
  return ids.map((id) => map.get(id)).filter(Boolean);
}

const catalogueResponse = [
  { id: 'mongo-1', slug: 'ripe-plantain', name: 'Ripe Plantain' },
  { id: 'mongo-2', slug: 'fresh-tomatoes', name: 'Fresh Tomatoes' },
  { id: 'mongo-3', slug: 'farm-eggs', name: 'Farm Fresh Eggs' },
  { id: 'mongo-4', slug: 'long-grain-rice', name: 'Long Grain Rice' },
  { id: 'mongo-5', slug: 'pure-palm-oil', name: 'Pure Palm Oil' },
  { id: 'mongo-6', slug: 'milo-drink', name: 'Milo Chocolate Drink' }
];

describe('homepage curated sections', () => {
  it('uses stable slugs for the four requested Popular picks', () => {
    assert.deepEqual(CURATED_SECTIONS.popular, [
      'ripe-plantain',
      'fresh-tomatoes',
      'farm-eggs',
      'long-grain-rice'
    ]);
    assert.equal(
      byIds(catalogueResponse, CURATED_SECTIONS.popular).length,
      4
    );
  });

  it('uses stable slugs for the four requested Special offers', () => {
    assert.deepEqual(CURATED_SECTIONS.offers, [
      'long-grain-rice',
      'pure-palm-oil',
      'farm-eggs',
      'milo-drink'
    ]);
    assert.equal(
      byIds(catalogueResponse, CURATED_SECTIONS.offers).length,
      4
    );
  });

  it('sources curated products from the catalogue and ignores missing slugs', () => {
    const selected = byIds(catalogueResponse, [
      ...CURATED_SECTIONS.popular,
      'missing-product'
    ]);

    assert.equal(selected.length, 4);
    assert.deepEqual(
      selected.map((product) => product.name),
      ['Ripe Plantain', 'Fresh Tomatoes', 'Farm Fresh Eggs', 'Long Grain Rice']
    );
  });
});
