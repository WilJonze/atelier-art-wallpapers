import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createCatalog,
  getCollections,
  getCuratedHighlights,
  type FetchLike,
} from '../index';

function createFakeMuseumFetch(): FetchLike {
  return async (url: string) => {
    if (url.startsWith('https://api.artic.edu/')) {
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            config: { iiif_url: 'https://www.artic.edu/iiif/2' },
            data: [
              {
                id: 101,
                title: 'Impression, Sunrise Study',
                artist_title: 'Claude Monet',
                date_display: '1872',
                medium_display: 'Oil on canvas',
                short_description: '<p>Luminous <em>harbor</em> dawn.</p>',
                image_id: 'img-aic-101',
                is_public_domain: true,
                thumbnail: { width: 800, height: 1000 },
                color: { h: 210, s: 50, l: 35 },
              },
              {
                id: 102,
                title: 'Restricted Modern Work',
                image_id: 'img-restricted',
                is_public_domain: false,
              },
            ],
          };
        },
      };
    }

    if (url.startsWith('https://openaccess-api.clevelandart.org/')) {
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            data: [
              {
                id: 202,
                title: 'Water Lilies (Agapanthus)',
                creators: [{ description: 'Claude Monet (French, 1840-1926)' }],
                creation_date: 'c. 1915–26',
                technique: 'Oil on canvas',
                images: {
                  web: { url: 'https://cma.example/web.jpg', width: 900, height: 600 },
                  print: { url: 'https://cma.example/print.jpg', width: 3400, height: 2266 },
                },
              },
              // Duplicate title+artist of AIC 101 to verify deduplication
              {
                id: 203,
                title: 'Impression, Sunrise Study',
                creators: [{ description: 'Claude Monet (French, 1840-1926)' }],
                images: {
                  web: { url: 'https://cma.example/dup.jpg', width: 900, height: 600 },
                },
              },
            ],
          };
        },
      };
    }

    if (url.includes('/public/collection/v1.1/search')) {
      return {
        ok: true,
        status: 200,
        async json() {
          return { total: 2, objectIDs: [301, 302] };
        },
      };
    }

    if (url.endsWith('/objects/301')) {
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            objectID: 301,
            isPublicDomain: true,
            primaryImage: 'https://met.example/301-full.jpg',
            primaryImageSmall: 'https://met.example/301-small.jpg',
            title: 'Wheat Field with Cypresses',
            artistDisplayName: 'Vincent van Gogh',
            objectDate: '1889',
          };
        },
      };
    }

    if (url.endsWith('/objects/302')) {
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            objectID: 302,
            isPublicDomain: false,
            primaryImage: 'https://met.example/302-restricted.jpg',
            title: 'Copyrighted Canvas',
          };
        },
      };
    }

    return { ok: false, status: 404, async json() { return {}; } };
  };
}

test('catalog merges public-domain artworks across all three museums and drops restricted or duplicate works', async () => {
  const catalog = createCatalog({ fetch: createFakeMuseumFetch() });

  const results = await catalog.fetchArtworks({
    query: 'Monet',
    source: 'all',
    page: 1,
  });

  assert.equal(results.length, 3);
  assert.deepEqual(
    results.map((r) => r.id),
    ['aic-101', 'cma-202', 'met-301']
  );

  // AIC record cleaned HTML and derived aspectRatio + hex color
  assert.equal(results[0].description, 'Luminous harbor dawn.');
  assert.equal(results[0].aspectRatio, 0.8);
  assert.match(results[0].dominantColor, /^#[0-9a-f]{6}$/i);

  // Cleveland record stripped lifespan suffix and preferred print URL
  assert.equal(results[1].artist, 'Claude Monet');
  assert.equal(results[1].imageUrl, 'https://cma.example/print.jpg');
});

test('catalog sorts portrait artworks first when preferPortrait is enabled', async () => {
  const catalog = createCatalog({ fetch: createFakeMuseumFetch() });

  const results = await catalog.fetchArtworks({
    query: 'Monet',
    preferPortrait: true,
  });

  assert.equal(results[0].id, 'aic-101');
  assert.ok((results[0].aspectRatio ?? 2) <= 1.05);
});

test('catalog falls back to bundled Curated Highlights when museums are unreachable', async () => {
  const offlineFetch: FetchLike = async () => {
    throw new Error('Network offline');
  };
  const catalog = createCatalog({ fetch: offlineFetch });

  const results = await catalog.fetchArtworks({
    collection: 'impressionism',
    page: 1,
  });

  assert.equal(results.length, getCuratedHighlights().length);
  assert.ok(getCollections().length >= 7);
});
