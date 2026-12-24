# Packages (Deep Modules)

Every folder directly under `src/packages/` is a **deep module**: substantial behaviour behind a small public interface.

## Layout

```text
src/packages/
  <name>/
    index.ts        ← public entry point (app-wired default)
    controller.ts   ← optional second entry point (pure / dependency-injected)
    lib/            ← private implementation (hidden from outside)
    tests/          ← co-located tests & fixtures (private, import entry points only)
```

Prefer exposing a few focused root entry points (e.g. `index.ts` and `controller.ts`) instead of a giant barrel file that re-exports a whole subtree.

## Enforced Boundary Rules

Checked automatically by `npm run lint:boundaries` (and included in `npm run check`):

1. **Entry-point boundary from app**: App code (`src/app/`, `src/screens/`, `src/components/`, `src/context/`) may import only a package's root entry points, never anything inside its subfolders.
2. **Entry-point boundary across packages**: A package's internal files import each other freely, but cross into other packages only through their root entry points.
3. **Tests through entry points**: Files in `src/packages/<name>/tests/` test through public entry points (`../index`, `../controller`, or another package's entry point) and their own `tests/` fixtures — never `../lib/*`.
4. **No circular dependencies**: Value-level dependency cycles are forbidden.
5. **No native modules importing packages**: Local native bindings under `modules/` must not import from `src/packages/`.

## Packages in Atelier

- **`catalog`**: Museum Open Access archives (Art Institute of Chicago, Cleveland Museum of Art, The Met), **Curated Collections**, and **Curated Highlights** (`catalog.ts` for the pure dependency-injected factory and types; `index.ts` for the app-wired default catalog).
- **`rotation`**: Deep Daily Rotation & Personal Collection engine (`schedule.ts` for pure schedule math/types, `engine.ts` for the dependency-injected engine, `index.ts` for the AsyncStorage-wired app engine) owning **Today's Masterpiece**, **Rotation Queue**, **Favorites**, **Wallpaper History**, and persistence.
- **`wallpaper`**: Deep wallpaper & media controller (`specs.ts` for canonical **Framing Style**, **Display Target**, and **Museum Matte** composition specs; `controller.ts` for dependency-injected native/Preview Mode handling, 45-work **Rotation Queue** serialization, **Daily Rotation** scheduling with resolved **Curated Collection** fallback queries, and high-resolution **Artwork** device saving; `index.ts` for the app-wired default controller).
