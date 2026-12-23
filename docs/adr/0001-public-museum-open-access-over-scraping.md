# Use public-domain Museum Open Access APIs instead of scraping Google Arts & Culture

Atelier sources all **Artworks** exclusively from official public-domain **Museum Archives** (Art Institute of Chicago IIIF, Cleveland Museum of Art Open Access, and The Metropolitan Museum of Art Open Access) rather than scraping Google Arts & Culture. Google Arts & Culture has no public API, prohibits automated scraping, and carries mixed copyright licenses; the three museum Open Access APIs provide CC0 / Public Domain ultra-high-resolution scans legally, reliably, and with zero API keys.

## Considered Options

- **Scrape Google Arts & Culture**: rejected due to terms-of-service violations, brittle HTML/anti-bot breakage, and copyrighted works mixed with public-domain works.
- **Self-hosted curated CDN**: rejected for v1 because it adds server hosting cost and manual curation overhead when official museum IIIF/CDN servers already serve print-resolution files globally.

## Consequences

- Every museum adapter must enforce public-domain flags (`is_public_domain`, `cc0=1`, `isPublicDomain`) before exposing an **Artwork**.
- Museum API versions can change independently (e.g., The Met retired `v1/search` in favor of `v1.1/search`), so each **Museum Archive** stays isolated behind the `catalog` deep module and degrades gracefully if one museum is unreachable.
