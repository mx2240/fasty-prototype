import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { after, before, describe, it } from 'node:test';

const require = createRequire(import.meta.url);
const esbuild = require('esbuild');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'node_modules', '.cache', 'fasty-product-flow');
const homeBundle = join(outDir, 'home.mjs');
const cardBundle = join(outDir, 'product-card.mjs');

let selectRecommendedProducts;
let getProductPath;

before(async () => {
  mkdirSync(outDir, { recursive: true });
  await esbuild.build({
    entryPoints: [join(root, 'src', 'pages', 'HomePage.jsx')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: homeBundle,
    external: ['react', 'react-router-dom', 'lucide-react'],
    define: { 'import.meta.env.VITE_API_BASE_URL': '"/api/v1"' }
  });
  await esbuild.build({
    entryPoints: [join(root, 'src', 'components', 'catalog', 'ProductCard.jsx')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: cardBundle,
    external: ['react', 'react-router-dom', 'lucide-react'],
    define: { 'import.meta.env.VITE_API_BASE_URL': '"/api/v1"' }
  });

  ({ selectRecommendedProducts } = await import(pathToFileURL(homeBundle).href));
  ({ getProductPath } = await import(pathToFileURL(cardBundle).href));
});

after(() => {});

const liveCatalogue = [
  { id: 'mongo-1', slug: 'red-onions', name: 'Red Onions', stock: 55, isActive: true },
  { id: 'mongo-2', slug: 'maize-flour', name: 'Maize Flour', stock: 40, isActive: true },
  { id: 'mongo-3', slug: 'fresh-cassava', name: 'Fresh Cassava', stock: 34, isActive: true },
  { id: 'mongo-4', slug: 'laundry-soap', name: 'Laundry Bar Soap', stock: 48, isActive: true },
  { id: 'mongo-5', slug: 'fresh-tomatoes', name: 'Fresh Tomatoes', stock: 60, isActive: true }
];

describe('recommendation and product-detail flow', () => {
  it('selects four recommended products from the API catalogue by stable slug', () => {
    const selected = selectRecommendedProducts(liveCatalogue);

    assert.deepEqual(
      selected.map((product) => product.name),
      ['Red Onions', 'Maize Flour', 'Fresh Cassava', 'Laundry Bar Soap']
    );
  });

  it('falls back to active in-stock catalogue products when curated products are absent', () => {
    const selected = selectRecommendedProducts([
      { id: 'mongo-1', slug: 'unknown-one', stock: 10, isActive: true },
      { id: 'mongo-2', slug: 'unknown-two', stock: 0, isActive: true },
      { id: 'mongo-3', slug: 'unknown-three', stock: 5, isActive: false },
      { id: 'mongo-4', slug: 'unknown-four', stock: 8, isActive: true },
      { id: 'mongo-5', slug: 'unknown-five', stock: 6, isActive: true },
      { id: 'mongo-6', slug: 'unknown-six', stock: 4, isActive: true },
      { id: 'mongo-7', slug: 'unknown-seven', stock: 3, isActive: true }
    ]);

    assert.deepEqual(
      selected.map((product) => product.id),
      ['mongo-1', 'mongo-4', 'mongo-5', 'mongo-6']
    );
  });

  it('uses the MongoDB product id for product-card navigation', () => {
    assert.equal(
      getProductPath({ id: '6b2d92405d49ef34eb4eff6d', slug: 'ripe-plantain' }),
      '/products/6b2d92405d49ef34eb4eff6d'
    );
    assert.equal(
      getProductPath({ slug: 'ripe-plantain' }),
      '/products/ripe-plantain'
    );
  });
});
