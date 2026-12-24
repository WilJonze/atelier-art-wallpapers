import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createCatalog,
  type CuratedCollectionId,
  type FetchLike,
} from '../catalog';
import { getCollections, getCuratedHighlights } from '../index';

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

test('catalog exposes only the 7 museum-backed Curated Collections and never includes favorites', () => {
  const catalog = createCatalog({
    fetch: async () => {
      throw new Error('should not fetch');
    },
  });

  const ids = catalog.getCollections().map((collection) => collection.id);
  const expectedIds: CuratedCollectionId[] = [
    'masterpieces',
    'impressionism',
    'ukiyoe',
    'renaissance',
    'landscapes',
    'portraits',
    'modern',
  ];

  assert.deepEqual(ids, expectedIds);
  assert.ok(!ids.includes('favorites' as unknown as CuratedCollectionId));
  for (const id of expectedIds) {
    assert.equal(catalog.getCollectionById(id).id, id);
  }
});

test('catalog resolves bundled Curated Highlights by ID before any network fetch and rejects blank or unknown IDs', () => {
  const catalog = createCatalog({
    fetch: async () => {
      throw new Error('should not fetch');
    },
  });

  const highlight = getCuratedHighlights()[0];
  assert.equal(catalog.getArtworkById(highlight.id)?.title, highlight.title);
  assert.equal(catalog.getArtworkById(''), undefined);
  assert.equal(catalog.getArtworkById('   '), undefined);
  assert.equal(catalog.getArtworkById('aic-does-not-exist'), undefined);
});

test('catalog remembers fetched Artworks across queries, promotes recent lookups via LRU, and never evicts Curated Highlights', async () => {
  const catalog = createCatalog({
    fetch: createFakeMuseumFetch(),
    maxRememberedArtworks: 2,
  });

  const highlight = getCuratedHighlights()[0];
  const firstFetch = await catalog.fetchArtworks({
    query: 'Monet',
    source: 'all',
    page: 1,
  });

  // 3 Artworks fetched ['aic-101', 'cma-202', 'met-301'] with maxRememberedArtworks: 2
  // Oldest ('aic-101') is evicted, newest two remain, and Curated Highlight stays available.
  assert.deepEqual(
    firstFetch.map((artwork) => artwork.id),
    ['aic-101', 'cma-202', 'met-301']
  );
  assert.equal(catalog.getArtworkById('aic-101'), undefined);
  assert.equal(catalog.getArtworkById('  cma-202  ')?.title, 'Water Lilies (Agapanthus)');
  assert.equal(catalog.getArtworkById(highlight.id)?.id, highlight.id);

  // Accessing 'cma-202' above promoted it ahead of 'met-301'. Fetching 'aic-101' alone in a
  // second query must evict the untouched 'met-301' while keeping 'cma-202' and 'aic-101'.
  await catalog.fetchArtworks({
    query: 'Monet',
    source: 'aic',
    page: 1,
  });

  assert.equal(catalog.getArtworkById('aic-101')?.title, 'Impression, Sunrise Study');
  assert.equal(catalog.getArtworkById('cma-202')?.title, 'Water Lilies (Agapanthus)');
  assert.equal(catalog.getArtworkById('met-301'), undefined);
  assert.equal(catalog.getArtworkById(highlight.id)?.id, highlight.id);
});

test('catalog handles zero and non-finite session cache bounds safely', async () => {
  const highlight = getCuratedHighlights()[0];

  const zeroBoundCatalog = createCatalog({
    fetch: createFakeMuseumFetch(),
    maxRememberedArtworks: 0,
  });
  await zeroBoundCatalog.fetchArtworks({ query: 'Monet', source: 'aic', page: 1 });
  assert.equal(zeroBoundCatalog.getArtworkById('aic-101'), undefined);
  assert.equal(zeroBoundCatalog.getArtworkById(highlight.id)?.id, highlight.id);

  const nanBoundCatalog = createCatalog({
    fetch: createFakeMuseumFetch(),
    maxRememberedArtworks: Number.NaN,
  });
  await nanBoundCatalog.fetchArtworks({ query: 'Monet', source: 'aic', page: 1 });
  assert.equal(nanBoundCatalog.getArtworkById('aic-101')?.id, 'aic-101');
});

test('fetchGalleryPage reports per-archive health and accurate hasMore from museum pagination metadata', async () => {
  const paginatedFetch: FetchLike = async (url) => {
    if (url.startsWith('https://api.artic.edu/')) {
      const page = Number(new URL(url).searchParams.get('page') ?? '1');
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            pagination: { current_page: page, total_pages: 2 },
            config: { iiif_url: 'https://www.artic.edu/iiif/2' },
            data: [
              {
                id: 100 + page,
                title: `AIC Study ${page}`,
                artist_title: 'Claude Monet',
                image_id: `img-aic-${page}`,
                is_public_domain: true,
              },
            ],
          };
        },
      };
    }

    if (url.startsWith('https://openaccess-api.clevelandart.org/')) {
      const skip = Number(new URL(url).searchParams.get('skip') ?? '0');
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            info: { total: 1 },
            data:
              skip === 0
                ? [
                    {
                      id: 201,
                      title: 'Cleveland Harbor',
                      creators: [{ description: 'J. M. W. Turner' }],
                      images: { web: { url: 'https://cma.example/201.jpg', width: 800, height: 600 } },
                    },
                  ]
                : [],
          };
        },
      };
    }

    if (url.includes('/public/collection/v1.1/search')) {
      return {
        ok: true,
        status: 200,
        async json() {
          return { total: 1, objectIDs: [301] };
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
            primaryImage: 'https://met.example/301.jpg',
            title: 'Met Nocturne',
            artistDisplayName: 'James McNeill Whistler',
          };
        },
      };
    }

    return { ok: false, status: 404, async json() { return {}; } };
  };

  const catalog = createCatalog({ fetch: paginatedFetch });

  const page1 = await catalog.fetchGalleryPage({ query: 'Nocturne', source: 'all', page: 1 });
  assert.equal(page1.page, 1);
  assert.equal(page1.usedHighlightsFallback, false);
  assert.equal(page1.hasMore, true);
  assert.deepEqual(
    page1.archives.map((archive) => ({ source: archive.source, status: archive.status })),
    [
      { source: 'aic', status: 'ok' },
      { source: 'cleveland', status: 'ok' },
      { source: 'met', status: 'ok' },
    ]
  );

  const page2 = await catalog.fetchGalleryPage({ query: 'Nocturne', source: 'all', page: 2 });
  assert.equal(page2.page, 2);
  assert.equal(page2.hasMore, false);
  assert.deepEqual(
    page2.artworks.map((artwork) => artwork.id),
    ['aic-102']
  );
});

test('fetchGalleryPage reports partial Museum Archive outages without losing healthy artworks', async () => {
  const baseFetch = createFakeMuseumFetch();
  const partialOutageFetch: FetchLike = async (url, init) => {
    if (url.includes('collectionapi.metmuseum.org')) {
      return { ok: false, status: 503, async json() { return {}; } };
    }
    return baseFetch(url, init);
  };

  const catalog = createCatalog({ fetch: partialOutageFetch });
  const page = await catalog.fetchGalleryPage({ query: 'Monet', source: 'all', page: 1 });

  assert.equal(page.usedHighlightsFallback, false);
  assert.deepEqual(
    page.artworks.map((artwork) => artwork.id),
    ['aic-101', 'cma-202']
  );
  assert.deepEqual(
    page.archives.map((archive) => ({
      source: archive.source,
      sourceName: archive.sourceName,
      status: archive.status,
    })),
    [
      { source: 'aic', sourceName: 'Art Institute of Chicago', status: 'ok' },
      { source: 'cleveland', sourceName: 'Cleveland Museum of Art', status: 'ok' },
      { source: 'met', sourceName: 'The Metropolitan Museum of Art', status: 'error' },
    ]
  );
  assert.match(page.archives[2].error ?? '', /503/);
});

test('fetchGalleryPage falls back to source-matched Curated Highlights only on page-1 browse and never leaks foreign museums', async () => {
  const offlineFetch: FetchLike = async () => {
    throw new Error('Network offline');
  };
  const catalog = createCatalog({ fetch: offlineFetch });

  // All museums offline on page-1 browse → all bundled Curated Highlights + hasMore: false
  const allOffline = await catalog.fetchGalleryPage({
    collection: 'impressionism',
    source: 'all',
    page: 1,
  });
  assert.equal(allOffline.usedHighlightsFallback, true);
  assert.equal(allOffline.hasMore, false);
  assert.equal(allOffline.artworks.length, getCuratedHighlights().length);
  assert.ok(allOffline.archives.every((archive) => archive.status === 'error'));

  // AIC-only offline on page-1 browse → only AIC Curated Highlights
  const aicOffline = await catalog.fetchGalleryPage({
    collection: 'masterpieces',
    source: 'aic',
    page: 1,
  });
  assert.equal(aicOffline.usedHighlightsFallback, true);
  assert.equal(aicOffline.hasMore, false);
  assert.ok(aicOffline.artworks.length > 0);
  assert.ok(aicOffline.artworks.every((artwork) => artwork.source === 'aic'));

  // Met-only offline on page-1 browse → no bundled Met highlights, so honest empty + error
  const metOffline = await catalog.fetchGalleryPage({
    collection: 'masterpieces',
    source: 'met',
    page: 1,
  });
  assert.equal(metOffline.usedHighlightsFallback, false);
  assert.equal(metOffline.hasMore, false);
  assert.deepEqual(metOffline.artworks, []);
  assert.deepEqual(
    metOffline.archives.map((archive) => ({ source: archive.source, status: archive.status })),
    [{ source: 'met', status: 'error' }]
  );

  // Search query offline → no fallback highlights
  const searchOffline = await catalog.fetchGalleryPage({
    query: 'Monet',
    source: 'all',
    page: 1,
  });
  assert.equal(searchOffline.usedHighlightsFallback, false);
  assert.deepEqual(searchOffline.artworks, []);

  // Page 2+ offline → no fallback highlights
  const pageTwoOffline = await catalog.fetchGalleryPage({
    collection: 'masterpieces',
    source: 'all',
    page: 2,
  });
  assert.equal(pageTwoOffline.usedHighlightsFallback, false);
  assert.deepEqual(pageTwoOffline.artworks, []);
});

test('fetchGalleryPage single-museum Iconic Masterpieces browse mixes only matching Curated Highlights', async () => {
  const catalog = createCatalog({ fetch: createFakeMuseumFetch() });

  const aicPage = await catalog.fetchGalleryPage({
    collection: 'masterpieces',
    source: 'aic',
    page: 1,
  });
  assert.ok(aicPage.artworks.length > 1);
  assert.ok(aicPage.artworks.every((artwork) => artwork.source === 'aic'));

  const metPage = await catalog.fetchGalleryPage({
    collection: 'masterpieces',
    source: 'met',
    page: 1,
  });
  assert.deepEqual(
    metPage.artworks.map((artwork) => artwork.id),
    ['met-301']
  );
});

test('The Met skips individual 404 objects but reports an archive error when every object fetch fails', async () => {
  const partial404Fetch: FetchLike = async (url) => {
    if (url.includes('/public/collection/v1.1/search')) {
      return {
        ok: true,
        status: 200,
        async json() {
          return { total: 2, objectIDs: [401, 402] };
        },
      };
    }
    if (url.endsWith('/objects/401')) {
      return { ok: false, status: 404, async json() { return {}; } };
    }
    if (url.endsWith('/objects/402')) {
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            objectID: 402,
            isPublicDomain: true,
            primaryImage: 'https://met.example/402.jpg',
            title: 'Bridge over a Pond of Water Lilies',
            artistDisplayName: 'Claude Monet',
          };
        },
      };
    }
    return { ok: false, status: 404, async json() { return {}; } };
  };

  const healthyCatalog = createCatalog({ fetch: partial404Fetch });
  const partialResult = await healthyCatalog.fetchGalleryPage({ query: 'Monet', source: 'met' });
  assert.equal(partialResult.archives[0].status, 'ok');
  assert.deepEqual(
    partialResult.artworks.map((artwork) => artwork.id),
    ['met-402']
  );

  const failingObjectsFetch: FetchLike = async (url) => {
    if (url.includes('/public/collection/v1.1/search')) {
      return {
        ok: true,
        status: 200,
        async json() {
          return { total: 2, objectIDs: [501, 502] };
        },
      };
    }
    return { ok: false, status: 502, async json() { return {}; } };
  };

  const brokenCatalog = createCatalog({ fetch: failingObjectsFetch });
  const failedResult = await brokenCatalog.fetchGalleryPage({ query: 'Monet', source: 'met' });
  assert.equal(failedResult.archives[0].status, 'error');
  assert.deepEqual(failedResult.artworks, []);
});

test('fetchGalleryPage propagates AbortSignal immediately across all archives including Met object fetches without polluting session memory', async () => {
  let fetchCalled = false;
  const neverCalledCatalog = createCatalog({
    fetch: async () => {
      fetchCalled = true;
      return { ok: true, status: 200, async json() { return {}; } };
    },
  });

  const preAborted = new AbortController();
  preAborted.abort();
  await assert.rejects(
    () => neverCalledCatalog.fetchGalleryPage({ query: 'Monet', signal: preAborted.signal }),
    (error: unknown) => error instanceof Error && error.name === 'AbortError'
  );
  assert.equal(fetchCalled, false);

  // Abort mid-flight during The Met's per-object fetch loop
  const midFlightController = new AbortController();
  const baseFetch = createFakeMuseumFetch();
  const abortingMetFetch: FetchLike = async (url, init) => {
    if (url.includes('/objects/')) {
      midFlightController.abort();
      const abortErr = new Error('Request aborted');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    return baseFetch(url, init);
  };

  const catalog = createCatalog({ fetch: abortingMetFetch });
  await assert.rejects(
    () =>
      catalog.fetchGalleryPage({
        query: 'Monet',
        source: 'all',
        signal: midFlightController.signal,
      }),
    (error: unknown) => error instanceof Error && error.name === 'AbortError'
  );

  // Session artwork memory must not retain artworks from the aborted request
  assert.equal(catalog.getArtworkById('aic-101'), undefined);
  assert.equal(catalog.getArtworkById('cma-202'), undefined);
});
