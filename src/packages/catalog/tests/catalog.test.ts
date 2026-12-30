import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createCatalog,
  type CuratedCollectionId,
  type FetchLike,
} from '../catalog';
import {
  buildArtworkImageSource,
  getCollections,
  getCuratedHighlights,
  getNativeArtworkImageHeaders,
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

test('fetchGalleryPage derives hasMore for Cleveland info.total, Met remaining IDs, Met lookahead tail, empty AIC data, and omitted-metadata fallbacks', async () => {
  // 1. Cleveland info.total pagination: page 1 hasMore true, page 2 hasMore false
  const clevelandFetch: FetchLike = async (url) => {
    const skip = Number(new URL(url).searchParams.get('skip') ?? '0');
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          info: { total: 20 },
          data:
            skip === 0
              ? Array.from({ length: 18 }, (_, idx) => ({
                  id: 1000 + idx,
                  title: `Cleveland Work ${idx}`,
                  creators: [{ description: 'Claude Monet' }],
                  images: { web: { url: `https://cma.example/${idx}.jpg` } },
                }))
              : [
                  {
                    id: 1018,
                    title: 'Cleveland Work 18',
                    creators: [{ description: 'Claude Monet' }],
                    images: { web: { url: 'https://cma.example/18.jpg' } },
                  },
                  {
                    id: 1019,
                    title: 'Cleveland Work 19',
                    creators: [{ description: 'Claude Monet' }],
                    images: { web: { url: 'https://cma.example/19.jpg' } },
                  },
                ],
        };
      },
    };
  };
  const clevelandCatalog = createCatalog({ fetch: clevelandFetch });
  const cmaPage1 = await clevelandCatalog.fetchGalleryPage({ query: 'Monet', source: 'cleveland', page: 1 });
  assert.equal(cmaPage1.hasMore, true);
  const cmaPage2 = await clevelandCatalog.fetchGalleryPage({ query: 'Monet', source: 'cleveland', page: 2 });
  assert.equal(cmaPage2.hasMore, false);

  // 2. The Met remaining IDs pagination (page 1 true -> page 2 false) & tail lookahead false-positive regression
  const metMultiPageFetch: FetchLike = async (url) => {
    if (url.includes('/public/collection/v1.1/search')) {
      return {
        ok: true,
        status: 200,
        async json() {
          // 15 IDs with single-source Met limit=10 -> page 1 hasMore true, page 2 hasMore false
          return { total: 15, objectIDs: Array.from({ length: 15 }, (_, idx) => 700 + idx) };
        },
      };
    }
    const id = Number(url.split('/').pop());
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          objectID: id,
          isPublicDomain: true,
          primaryImage: `https://met.example/${id}.jpg`,
          title: `Met Painting ${id}`,
          artistDisplayName: 'Edgar Degas',
        };
      },
    };
  };
  const metCatalog = createCatalog({ fetch: metMultiPageFetch });
  const metPage1 = await metCatalog.fetchGalleryPage({ query: 'Degas', source: 'met', page: 1 });
  assert.equal(metPage1.artworks.length, 10);
  assert.equal(metPage1.hasMore, true);
  const metPage2 = await metCatalog.fetchGalleryPage({ query: 'Degas', source: 'met', page: 2 });
  assert.equal(metPage2.artworks.length, 5);
  assert.equal(metPage2.hasMore, false);

  // Tail lookahead: 12 IDs total (<= limit + 4), 2 are restricted so all 10 valid works are returned on page 1 -> hasMore must be false
  const metLookaheadTailFetch: FetchLike = async (url) => {
    if (url.includes('/public/collection/v1.1/search')) {
      return {
        ok: true,
        status: 200,
        async json() {
          return { total: 12, objectIDs: Array.from({ length: 12 }, (_, idx) => 800 + idx) };
        },
      };
    }
    const id = Number(url.split('/').pop());
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          objectID: id,
          isPublicDomain: id < 810,
          primaryImage: `https://met.example/${id}.jpg`,
          title: `Met Tail ${id}`,
          artistDisplayName: 'Camille Pissarro',
        };
      },
    };
  };
  const metTailCatalog = createCatalog({ fetch: metLookaheadTailFetch });
  const metTailPage1 = await metTailCatalog.fetchGalleryPage({ query: 'Pissarro', source: 'met', page: 1 });
  assert.equal(metTailPage1.artworks.length, 10);
  assert.equal(metTailPage1.hasMore, false);

  // 3. Omitted pagination metadata falls back to rawRecords.length >= limit, and empty AIC data forces hasMore false
  const fallbackMetaFetch: FetchLike = async (url) => {
    if (url.startsWith('https://api.artic.edu/')) {
      const page = Number(new URL(url).searchParams.get('page') ?? '1');
      return {
        ok: true,
        status: 200,
        async json() {
          if (page === 2) {
            return { pagination: { current_page: 2, total_pages: 5 }, data: [] };
          }
          return {
            data: Array.from({ length: 18 }, (_, idx) => ({
              id: 900 + idx,
              title: `AIC Omitted ${idx}`,
              artist_title: 'Georges Seurat',
              image_id: `img-${idx}`,
              is_public_domain: true,
            })),
          };
        },
      };
    }
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          data: Array.from({ length: 18 }, (_, idx) => ({
            id: 950 + idx,
            title: `CMA Omitted ${idx}`,
            creators: [{ description: 'Georges Seurat' }],
            images: { web: { url: `https://cma.example/omitted-${idx}.jpg` } },
          })),
        };
      },
    };
  };
  const fallbackCatalog = createCatalog({ fetch: fallbackMetaFetch });
  assert.equal(
    (await fallbackCatalog.fetchGalleryPage({ query: 'Seurat', source: 'aic', page: 1 })).hasMore,
    true
  );
  assert.equal(
    (await fallbackCatalog.fetchGalleryPage({ query: 'Seurat', source: 'aic', page: 2 })).hasMore,
    false
  );
  assert.equal(
    (await fallbackCatalog.fetchGalleryPage({ query: 'Seurat', source: 'cleveland', page: 1 })).hasMore,
    true
  );
});

test('fetchGalleryPage handles 2-archive outages, mixed Met skipped+error batches, and un-aborted single-archive transport aborts', async () => {
  const baseFetch = createFakeMuseumFetch();

  // 2 archives failing (AIC + Met) while Cleveland succeeds
  const twoFailedFetch: FetchLike = async (url, init) => {
    if (url.startsWith('https://api.artic.edu/')) {
      throw new Error('AIC timeout');
    }
    if (url.includes('collectionapi.metmuseum.org')) {
      return { ok: false, status: 503, async json() { return {}; } };
    }
    return baseFetch(url, init);
  };
  const twoFailedCatalog = createCatalog({ fetch: twoFailedFetch });
  const twoFailedPage = await twoFailedCatalog.fetchGalleryPage({ query: 'Monet', source: 'all', page: 1 });
  assert.equal(twoFailedPage.usedHighlightsFallback, false);
  assert.deepEqual(
    twoFailedPage.artworks.map((artwork) => artwork.id),
    ['cma-202', 'cma-203']
  );
  assert.deepEqual(
    twoFailedPage.archives.map((archive) => ({ source: archive.source, status: archive.status })),
    [
      { source: 'aic', status: 'error' },
      { source: 'cleveland', status: 'ok' },
      { source: 'met', status: 'error' },
    ]
  );

  // Mixed Met skipped (404) + error (502) with zero valid artworks must report Met as errored
  const mixedMetFetch: FetchLike = async (url) => {
    if (url.includes('/public/collection/v1.1/search')) {
      return { ok: true, status: 200, async json() { return { total: 2, objectIDs: [601, 602] }; } };
    }
    if (url.endsWith('/objects/601')) {
      return { ok: false, status: 404, async json() { return {}; } };
    }
    return { ok: false, status: 502, async json() { return {}; } };
  };
  const mixedMetCatalog = createCatalog({ fetch: mixedMetFetch });
  const mixedMetPage = await mixedMetCatalog.fetchGalleryPage({ query: 'Monet', source: 'met' });
  assert.equal(mixedMetPage.archives[0].status, 'error');
  assert.deepEqual(mixedMetPage.artworks, []);

  // Un-aborted single-archive transport AbortError degrades cleanly without failing healthy archives
  const singleArchiveTimeoutFetch: FetchLike = async (url, init) => {
    if (url.includes('collectionapi.metmuseum.org')) {
      const transportAbort = new Error('Socket timeout');
      transportAbort.name = 'AbortError';
      throw transportAbort;
    }
    return baseFetch(url, init);
  };
  const activeCallerController = new AbortController();
  const resilientCatalog = createCatalog({ fetch: singleArchiveTimeoutFetch });
  const resilientPage = await resilientCatalog.fetchGalleryPage({
    query: 'Monet',
    source: 'all',
    signal: activeCallerController.signal,
  });
  assert.deepEqual(
    resilientPage.artworks.map((artwork) => artwork.id),
    ['aic-101', 'cma-202']
  );
  assert.deepEqual(
    resilientPage.archives.map((archive) => ({ source: archive.source, status: archive.status })),
    [
      { source: 'aic', status: 'ok' },
      { source: 'cleveland', status: 'ok' },
      { source: 'met', status: 'error' },
    ]
  );
});

test('fetchGalleryPage forwards AbortSignal to every archive, normalizes teardown errors, prevents aborted browse fallback, and normalizes invalid pages', async () => {
  const seenSignals: Array<AbortSignal | null | undefined> = [];
  const baseFetch = createFakeMuseumFetch();
  const signalTrackingFetch: FetchLike = async (url, init) => {
    seenSignals.push(init?.signal);
    return baseFetch(url, init);
  };
  const trackingController = new AbortController();
  const trackingCatalog = createCatalog({ fetch: signalTrackingFetch });
  await trackingCatalog.fetchGalleryPage({
    query: 'Monet',
    source: 'all',
    signal: trackingController.signal,
  });
  assert.ok(seenSignals.length >= 4);
  assert.ok(seenSignals.every((sig) => sig === trackingController.signal));

  // Mid-flight AIC abort with raw TypeError teardown on page-1 browse must reject with AbortError (never fallback to Curated Highlights)
  const aicAbortController = new AbortController();
  const aicAbortCatalog = createCatalog({
    fetch: async (url) => {
      if (url.startsWith('https://api.artic.edu/')) {
        aicAbortController.abort();
        throw new TypeError('Network request failed');
      }
      return baseFetch(url);
    },
  });
  await assert.rejects(
    () =>
      aicAbortCatalog.fetchGalleryPage({
        collection: 'masterpieces',
        source: 'all',
        page: 1,
        signal: aicAbortController.signal,
      }),
    (error: unknown) => error instanceof Error && error.name === 'AbortError'
  );

  // Mid-flight Cleveland abort rejects cleanly with AbortError
  const cmaAbortController = new AbortController();
  const cmaAbortCatalog = createCatalog({
    fetch: async (url) => {
      if (url.startsWith('https://openaccess-api.clevelandart.org/')) {
        cmaAbortController.abort();
        throw new TypeError('Connection reset');
      }
      return baseFetch(url);
    },
  });
  await assert.rejects(
    () =>
      cmaAbortCatalog.fetchGalleryPage({
        query: 'Monet',
        source: 'cleveland',
        signal: cmaAbortController.signal,
      }),
    (error: unknown) => error instanceof Error && error.name === 'AbortError'
  );

  // Page normalization clamps invalid and fractional page numbers
  const normCatalog = createCatalog({ fetch: baseFetch });
  assert.equal((await normCatalog.fetchGalleryPage({ query: 'Monet', source: 'aic', page: 0 })).page, 1);
  assert.equal((await normCatalog.fetchGalleryPage({ query: 'Monet', source: 'aic', page: -3 })).page, 1);
  assert.equal((await normCatalog.fetchGalleryPage({ query: 'Monet', source: 'aic', page: Number.NaN })).page, 1);
  assert.equal((await normCatalog.fetchGalleryPage({ query: 'Monet', source: 'aic', page: 2.7 })).page, 2);
});

test('AIC search avoids browser CORS preflight headers, retains AIC-User-Agent outside browsers, and chooses 843px for narrow scans', async () => {
  const capturedInits: Array<RequestInit | undefined> = [];
  const aicFetch: FetchLike = async (_url, init) => {
    capturedInits.push(init);
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          config: { iiif_url: 'https://www.artic.edu/iiif/2' },
          data: [
            {
              id: 501,
              title: 'Narrow Scan Study',
              artist_title: 'Claude Monet',
              image_id: 'img-narrow',
              is_public_domain: true,
              thumbnail: { width: 1200, height: 1500 },
            },
            {
              id: 502,
              title: 'High-Res Canvas',
              artist_title: 'Georges Seurat',
              image_id: 'img-wide',
              is_public_domain: true,
              thumbnail: { width: 3200, height: 2400 },
            },
            {
              id: 503,
              title: 'Exact Threshold Canvas',
              artist_title: 'Mary Cassatt',
              image_id: 'img-exact',
              is_public_domain: true,
              thumbnail: { width: 1686, height: 1200 },
            },
            {
              id: 504,
              title: 'Unknown Width Canvas',
              artist_title: 'Berthe Morisot',
              image_id: 'img-unknown',
              is_public_domain: true,
            },
          ],
        };
      },
    };
  };

  const catalog = createCatalog({ fetch: aicFetch });

  // Non-browser runtime (Node): sends AIC-User-Agent
  const nonBrowserResults = await catalog.fetchArtworks({
    query: 'Monet',
    source: 'aic',
    page: 1,
  });
  const nonBrowserHeaders = (capturedInits[0]?.headers ?? {}) as Record<string, string>;
  assert.equal(nonBrowserHeaders['AIC-User-Agent'], 'AtelierArtWallpapers/1.0 (mobile-app)');
  assert.equal(nonBrowserHeaders.Accept, 'application/json');

  assert.equal(
    nonBrowserResults[0].imageUrl,
    'https://www.artic.edu/iiif/2/img-narrow/full/843,/0/default.jpg'
  );
  assert.equal(
    nonBrowserResults[1].imageUrl,
    'https://www.artic.edu/iiif/2/img-wide/full/1686,/0/default.jpg'
  );
  assert.equal(
    nonBrowserResults[2].imageUrl,
    'https://www.artic.edu/iiif/2/img-exact/full/1686,/0/default.jpg'
  );
  assert.equal(
    nonBrowserResults[3].imageUrl,
    'https://www.artic.edu/iiif/2/img-unknown/full/1686,/0/default.jpg'
  );

  const globalRecord = globalThis as Record<string, unknown>;
  const hadWindow = 'window' in globalRecord;
  const hadDocument = 'document' in globalRecord;
  const prevWindow = globalRecord.window;
  const prevDocument = globalRecord.document;
  try {
    // React Native-like runtime (`window` defined, `document` absent): retains AIC-User-Agent
    globalRecord.window = {};
    delete globalRecord.document;
    await catalog.fetchArtworks({
      query: 'Monet',
      source: 'aic',
      page: 1,
    });

    // Browser DOM runtime (`window` + `document`): omits AIC-User-Agent and sets no-referrer
    globalRecord.document = {};
    await catalog.fetchArtworks({
      query: 'Monet',
      source: 'aic',
      page: 1,
    });
  } finally {
    if (hadWindow) globalRecord.window = prevWindow;
    else delete globalRecord.window;
    if (hadDocument) globalRecord.document = prevDocument;
    else delete globalRecord.document;
  }

  const nativeLikeHeaders = (capturedInits[1]?.headers ?? {}) as Record<string, string>;
  assert.equal(nativeLikeHeaders['AIC-User-Agent'], 'AtelierArtWallpapers/1.0 (mobile-app)');
  assert.equal(capturedInits[1]?.referrerPolicy, undefined);

  const browserHeaders = (capturedInits[2]?.headers ?? {}) as Record<string, string>;
  assert.equal(browserHeaders['AIC-User-Agent'], undefined);
  assert.equal(browserHeaders.Accept, 'application/json');
  assert.equal(capturedInits[2]?.referrerPolicy, 'no-referrer');
});

test('bundled Curated Highlights use active verified AIC image URLs including Van Gogh Self-Portrait', () => {
  const selfPortrait = getCuratedHighlights().find((art) => art.id === 'aic-80607');
  assert.ok(selfPortrait, 'Expected aic-80607 in Curated Highlights');
  assert.equal(
    selfPortrait.imageUrl,
    'https://www.artic.edu/iiif/2/47c5bcb8-62ef-e5d7-55e7-f5121f409a30/full/1686,/0/default.jpg'
  );
  assert.equal(
    selfPortrait.thumbnailUrl,
    'https://www.artic.edu/iiif/2/47c5bcb8-62ef-e5d7-55e7-f5121f409a30/full/843,/0/default.jpg'
  );
});

test('The Met falls back to non-highlight search when highlight results are sparse while deduplicating IDs and forwarding AbortSignal', async () => {
  const seenSearchUrls: string[] = [];
  const seenSignals: Array<AbortSignal | null | undefined> = [];

  const sparseMetFetch: FetchLike = async (url, init) => {
    seenSignals.push(init?.signal);
    if (url.includes('/public/collection/v1.1/search')) {
      seenSearchUrls.push(url);
      const isHighlight = new URL(url).searchParams.get('isHighlight') === 'true';
      return {
        ok: true,
        status: 200,
        async json() {
          return isHighlight
            ? { total: 2, objectIDs: [901, 902] }
            : { total: 5, objectIDs: [902, 903, 904, 905, 906] };
        },
      };
    }

    const id = Number(url.split('/').pop());
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          objectID: id,
          isPublicDomain: id !== 901,
          primaryImage: id !== 901 ? `https://met.example/${id}.jpg` : '',
          title: `Met Woodblock ${id}`,
          artistDisplayName: 'Katsushika Hokusai',
        };
      },
    };
  };

  const controller = new AbortController();
  const catalog = createCatalog({ fetch: sparseMetFetch });
  const page = await catalog.fetchGalleryPage({
    query: 'Hokusai',
    source: 'met',
    page: 1,
    signal: controller.signal,
  });

  assert.equal(seenSearchUrls.length, 2);
  assert.equal(new URL(seenSearchUrls[0]).searchParams.get('isHighlight'), 'true');
  assert.equal(new URL(seenSearchUrls[1]).searchParams.get('isHighlight'), null);
  assert.ok(seenSignals.every((sig) => sig === controller.signal));

  // Highlight 902 stays first, duplicate 902 from broader search is skipped, restricted 901 is filtered out
  assert.deepEqual(
    page.artworks.map((art) => art.id),
    ['met-902', 'met-903', 'met-904', 'met-905', 'met-906']
  );
  assert.equal(page.hasMore, false);
});

test('The Met fallback handles pagination across highlight-to-broader seam, restricted-highlight yield, fallback errors, and mid-flight abort', async () => {
  // 1. Pagination across highlight-to-broader seam (3 highlights + 12 broader = 15 unique -> page 1 = 10 hasMore:true, page 2 = 5 hasMore:false)
  const paginatedMetFetch: FetchLike = async (url) => {
    if (url.includes('/public/collection/v1.1/search')) {
      const isHighlight = new URL(url).searchParams.get('isHighlight') === 'true';
      return {
        ok: true,
        status: 200,
        async json() {
          return isHighlight
            ? { total: 3, objectIDs: [1001, 1002, 1003] }
            : {
                total: 14,
                objectIDs: [
                  1002, 1003, 1004, 1005, 1006, 1007, 1008, 1009, 1010, 1011, 1012,
                  1013, 1014, 1015,
                ],
              };
        },
      };
    }
    const id = Number(url.split('/').pop());
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          objectID: id,
          isPublicDomain: true,
          primaryImage: `https://met.example/${id}.jpg`,
          title: `Met Paginated ${id}`,
          artistDisplayName: 'Katsushika Hokusai',
        };
      },
    };
  };
  const paginatedCatalog = createCatalog({ fetch: paginatedMetFetch });
  const p1 = await paginatedCatalog.fetchGalleryPage({ query: 'Hokusai', source: 'met', page: 1 });
  const p2 = await paginatedCatalog.fetchGalleryPage({ query: 'Hokusai', source: 'met', page: 2 });
  assert.equal(p1.artworks.length, 10);
  assert.equal(p1.hasMore, true);
  assert.equal(p2.artworks.length, 5);
  assert.equal(p2.hasMore, false);
  assert.deepEqual(
    [...p1.artworks, ...p2.artworks].map((a) => a.id),
    Array.from({ length: 15 }, (_, idx) => `met-${1001 + idx}`)
  );

  // 2. Dense highlights (>= 14 IDs) that are mostly restricted still trigger broader fallback to fill limit
  const restrictedHighlightsFetch: FetchLike = async (url) => {
    if (url.includes('/public/collection/v1.1/search')) {
      const isHighlight = new URL(url).searchParams.get('isHighlight') === 'true';
      return {
        ok: true,
        status: 200,
        async json() {
          return isHighlight
            ? { total: 15, objectIDs: Array.from({ length: 15 }, (_, i) => 2000 + i) }
            : { total: 12, objectIDs: Array.from({ length: 12 }, (_, i) => 2100 + i) };
        },
      };
    }
    const id = Number(url.split('/').pop());
    const isOpen = id === 2000 || id >= 2100;
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          objectID: id,
          isPublicDomain: isOpen,
          primaryImage: isOpen ? `https://met.example/${id}.jpg` : '',
          title: `Met Yield ${id}`,
          artistDisplayName: 'Claude Monet',
        };
      },
    };
  };
  const yieldCatalog = createCatalog({ fetch: restrictedHighlightsFetch });
  const yieldPage = await yieldCatalog.fetchGalleryPage({ query: 'Monet', source: 'met', page: 1 });
  assert.equal(yieldPage.artworks.length, 10);
  assert.equal(yieldPage.artworks[0].id, 'met-2000');
  assert.equal(yieldPage.artworks[1].id, 'met-2100');

  // 3. Skipping broader search when >= 14 highlights already yield full public-domain limit
  let searchCallCount = 0;
  const fullHighlightsFetch: FetchLike = async (url) => {
    if (url.includes('/public/collection/v1.1/search')) {
      searchCallCount += 1;
      return {
        ok: true,
        status: 200,
        async json() {
          return { total: 16, objectIDs: Array.from({ length: 16 }, (_, i) => 3000 + i) };
        },
      };
    }
    const id = Number(url.split('/').pop());
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          objectID: id,
          isPublicDomain: true,
          primaryImage: `https://met.example/${id}.jpg`,
          title: `Met Full ${id}`,
          artistDisplayName: 'Rembrandt',
        };
      },
    };
  };
  const fullCatalog = createCatalog({ fetch: fullHighlightsFetch });
  const fullPage = await fullCatalog.fetchGalleryPage({ query: 'Rembrandt', source: 'met', page: 1 });
  assert.equal(fullPage.artworks.length, 10);
  assert.equal(searchCallCount, 1);

  // 4. Broader search failing: page 1 with non-empty highlights degrades to ok; page 2 beyond highlights or empty highlights reports error
  const broaderErrorFetch = (highlightIds: number[]): FetchLike => async (url) => {
    if (url.includes('/public/collection/v1.1/search')) {
      const isHighlight = new URL(url).searchParams.get('isHighlight') === 'true';
      if (!isHighlight) {
        return { ok: false, status: 503, async json() { return {}; } };
      }
      return { ok: true, status: 200, async json() { return { total: highlightIds.length, objectIDs: highlightIds }; } };
    }
    const id = Number(url.split('/').pop());
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          objectID: id,
          isPublicDomain: true,
          primaryImage: `https://met.example/${id}.jpg`,
          title: `Met Resilient ${id}`,
          artistDisplayName: 'Monet',
        };
      },
    };
  };
  const page1Fallback = await createCatalog({ fetch: broaderErrorFetch([4001, 4002]) }).fetchGalleryPage({
    query: 'Monet',
    source: 'met',
    page: 1,
  });
  assert.equal(page1Fallback.archives[0].status, 'ok');
  assert.deepEqual(page1Fallback.artworks.map((a) => a.id), ['met-4001', 'met-4002']);

  const page2Error = await createCatalog({ fetch: broaderErrorFetch([4001, 4002]) }).fetchGalleryPage({
    query: 'Monet',
    source: 'met',
    page: 2,
  });
  assert.equal(page2Error.archives[0].status, 'error');
  assert.deepEqual(page2Error.artworks, []);

  const emptyHighlightsError = await createCatalog({ fetch: broaderErrorFetch([]) }).fetchGalleryPage({
    query: 'Monet',
    source: 'met',
    page: 1,
  });
  assert.equal(emptyHighlightsError.archives[0].status, 'error');

  // 5. Mid-flight caller abort during broader search rejects with AbortError instead of degrading to highlights
  const abortController = new AbortController();
  const abortingBroaderFetch: FetchLike = async (url) => {
    if (url.includes('/public/collection/v1.1/search')) {
      const isHighlight = new URL(url).searchParams.get('isHighlight') === 'true';
      if (!isHighlight) {
        abortController.abort();
        throw new TypeError('Aborted during broader search');
      }
      return { ok: true, status: 200, async json() { return { total: 2, objectIDs: [5001, 5002] }; } };
    }
    return { ok: false, status: 404, async json() { return {}; } };
  };
  await assert.rejects(
    () =>
      createCatalog({ fetch: abortingBroaderFetch }).fetchGalleryPage({
        query: 'Hokusai',
        source: 'met',
        page: 1,
        signal: abortController.signal,
      }),
    (error: unknown) => error instanceof Error && error.name === 'AbortError'
  );
});

test('buildArtworkImageSource attaches browser-compatible User-Agent on native and omits headers on Web', () => {
  const url = 'https://www.artic.edu/iiif/2/sample-id/full/1686,/0/default.jpg';
  const expectedNativeHeaders = {
    'User-Agent':
      'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
    Accept: 'image/jpeg,image/png,image/webp,image/*,*/*;q=0.8',
  };

  assert.deepEqual(getNativeArtworkImageHeaders(), expectedNativeHeaders);
  assert.equal(Object.isFrozen(getNativeArtworkImageHeaders()), true);

  const nativeSource = buildArtworkImageSource(url, false);
  assert.equal(nativeSource.uri, url);
  assert.deepEqual(nativeSource.headers, expectedNativeHeaders);
  assert.equal('AIC-User-Agent' in (nativeSource.headers ?? {}), false);

  const webSource = buildArtworkImageSource(url, true);
  assert.deepEqual(webSource, { uri: url });
  assert.equal('headers' in webSource, false);

  // Exercise omitted `isWeb` runtime detection across Node, RN-like, and Browser DOM
  const globalRecord = globalThis as Record<string, unknown>;
  const hadWindow = 'window' in globalRecord;
  const hadDocument = 'document' in globalRecord;
  const prevWindow = globalRecord.window;
  const prevDocument = globalRecord.document;
  try {
    // Node (neither window nor document)
    delete globalRecord.window;
    delete globalRecord.document;
    assert.deepEqual(buildArtworkImageSource(url), {
      uri: url,
      headers: expectedNativeHeaders,
    });

    // React Native-like (window defined, document absent)
    globalRecord.window = {};
    delete globalRecord.document;
    assert.deepEqual(buildArtworkImageSource(url), {
      uri: url,
      headers: expectedNativeHeaders,
    });

    // Browser DOM (window + non-null object document)
    globalRecord.document = {};
    const browserAutoSource = buildArtworkImageSource(url);
    assert.deepEqual(browserAutoSource, { uri: url });
    assert.equal('headers' in browserAutoSource, false);
  } finally {
    if (hadWindow) globalRecord.window = prevWindow;
    else delete globalRecord.window;
    if (hadDocument) globalRecord.document = prevDocument;
    else delete globalRecord.document;
  }
});
