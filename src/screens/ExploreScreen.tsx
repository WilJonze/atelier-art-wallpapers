import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArtworkCard } from '../components/ArtworkCard';
import { useAtelier } from '../context/AtelierContext';
import {
  fetchGalleryPage,
  getCollections,
  getCuratedHighlights,
  type ArchiveHealth,
  type Artwork,
  type CuratedCollectionId,
  type MuseumSource,
} from '../packages/catalog';
import { colors, radii, spacing } from '../theme/tokens';

interface ExploreScreenProps {
  onSelectArtwork: (artwork: Artwork) => void;
}

interface ArchiveStatusBanner {
  tone: 'warning' | 'error';
  message: string;
  retryPage: number;
  retryAppend: boolean;
}

const MUSEUM_FILTERS: Array<{ id: MuseumSource | 'all'; label: string }> = [
  { id: 'all', label: 'All Museums' },
  { id: 'aic', label: 'Art Institute' },
  { id: 'cleveland', label: 'Cleveland' },
  { id: 'met', label: 'The Met' },
];

function formatArchiveList(archives: ArchiveHealth[]): string {
  const names = archives.map((archive) => archive.sourceName);
  if (names.length === 0) return 'Museum archives';
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`;
}

function isAbortLikeError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { name?: unknown; code?: unknown };
  return candidate.name === 'AbortError' || candidate.code === 'ABORT_ERR';
}

export function ExploreScreen({ onSelectArtwork }: ExploreScreenProps) {
  const insets = useSafeAreaInsets();
  const { isFavorite, toggleFavorite, schedule } = useAtelier();

  const [collection, setCollection] = useState<CuratedCollectionId>('masterpieces');
  const [source, setSource] = useState<MuseumSource | 'all'>('all');
  const [queryInput, setQueryInput] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const collections = getCollections();
  const [artworks, setArtworks] = useState<Artwork[]>(() => getCuratedHighlights());
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [usingHighlightsFallback, setUsingHighlightsFallback] = useState(false);
  const [failedSearch, setFailedSearch] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [statusBanner, setStatusBanner] = useState<ArchiveStatusBanner | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const loadGallery = useCallback(
    async (targetPage: number, append: boolean) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
        setHasMore(false);
        setFailedSearch(false);
      }
      setStatusBanner(null);

      try {
        const result = await fetchGalleryPage({
          collection,
          source,
          query: submittedQuery || undefined,
          page: targetPage,
          preferPortrait: schedule.preferPortrait,
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        const failedArchives = result.archives.filter(
          (archive) => archive.status === 'error'
        );
        const succeededArchives = result.archives.filter(
          (archive) => archive.status === 'ok'
        );
        const allFailed = failedArchives.length > 0 && succeededArchives.length === 0;

        if (append && allFailed) {
          const subject =
            failedArchives.length === 1
              ? `${failedArchives[0].sourceName} is`
              : 'Museum archives are';
          setStatusBanner({
            tone: 'error',
            message: `${subject} unreachable — could not load more artworks.`,
            retryPage: targetPage,
            retryAppend: true,
          });
          return;
        }

        if (!append && allFailed) {
          if (result.usedHighlightsFallback) {
            const subject =
              failedArchives.length === 1
                ? `${failedArchives[0].sourceName} is`
                : 'Museum archives are';
            setArtworks(result.artworks);
            setPage(1);
            setHasMore(false);
            setUsingHighlightsFallback(true);
            setFailedSearch(false);
            setStatusBanner({
              tone: 'warning',
              message: `${subject} unreachable — showing bundled Curated Highlights.`,
              retryPage: 1,
              retryAppend: false,
            });
          } else {
            const subject =
              failedArchives.length === 1
                ? `${failedArchives[0].sourceName} is`
                : 'Museum archives are';
            setArtworks([]);
            setPage(1);
            setHasMore(false);
            setUsingHighlightsFallback(false);
            setFailedSearch(true);
            setStatusBanner({
              tone: 'error',
              message: `${subject} unreachable. Check your connection and try again.`,
              retryPage: 1,
              retryAppend: false,
            });
          }
          return;
        }

        setArtworks((prev) => {
          if (!append) return result.artworks;
          const seen = new Set(prev.map((existing) => existing.id));
          return [
            ...prev,
            ...result.artworks.filter((incoming) => !seen.has(incoming.id)),
          ];
        });
        setPage(result.page);
        setHasMore(result.hasMore);
        setUsingHighlightsFallback(result.usedHighlightsFallback);
        setFailedSearch(false);

        if (failedArchives.length > 0) {
          const verb = failedArchives.length === 1 ? 'is' : 'are';
          setStatusBanner({
            tone: 'warning',
            message: `${formatArchiveList(failedArchives)} ${verb} temporarily unavailable — showing available archives.`,
            retryPage: targetPage,
            retryAppend: append,
          });
        } else {
          setStatusBanner(null);
        }
      } catch (err) {
        if (controller.signal.aborted || isAbortLikeError(err)) {
          return;
        }
        if (!append) {
          setHasMore(false);
          setUsingHighlightsFallback(false);
          setFailedSearch(true);
        }
        setStatusBanner({
          tone: 'error',
          message:
            err instanceof Error
              ? err.message
              : 'Could not reach museum archives. Check your connection and try again.',
          retryPage: targetPage,
          retryAppend: append,
        });
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [collection, schedule.preferPortrait, source, submittedQuery]
  );

  useEffect(() => {
    loadGallery(1, false);
    return () => {
      abortRef.current?.abort();
    };
  }, [loadGallery]);

  const handleSubmitSearch = () => {
    setSubmittedQuery(queryInput.trim());
  };

  const handleClearSearch = () => {
    setQueryInput('');
    setSubmittedQuery('');
  };

  const handleRetryBanner = () => {
    if (!statusBanner || loading || loadingMore) return;
    loadGallery(statusBanner.retryPage, statusBanner.retryAppend);
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      <View style={styles.header}>
        <Text style={styles.screenTitle}>Explore Museums</Text>
        <Text style={styles.screenSubtitle}>
          Public-domain masterworks in ultra-high resolution
        </Text>

        {/* Search Input */}
        <View style={styles.searchBox}>
          <Ionicons name="search" size={18} color={colors.textMuted} />
          <TextInput
            value={queryInput}
            onChangeText={setQueryInput}
            onSubmitEditing={handleSubmitSearch}
            placeholder="Search Van Gogh, Monet, Hokusai, Venice…"
            placeholderTextColor={colors.textMuted}
            returnKeyType="search"
            style={styles.searchInput}
          />
          {queryInput.length > 0 && (
            <Pressable onPress={handleClearSearch} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={colors.textSecondary} />
            </Pressable>
          )}
        </View>
      </View>

      {/* Collection Chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipsScroll}
        style={styles.chipsRow}
      >
        {collections.map((item) => {
          const active = collection === item.id && !submittedQuery;
          return (
            <Pressable
              key={item.id}
              onPress={() => {
                setQueryInput('');
                setSubmittedQuery('');
                setCollection(item.id);
              }}
              style={[styles.chip, active && styles.chipActive]}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Source Museum Filter */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.sourceScroll}
        style={styles.sourceRow}
      >
        {MUSEUM_FILTERS.map((m) => {
          const active = source === m.id;
          return (
            <Pressable
              key={m.id}
              onPress={() => setSource(m.id)}
              style={[styles.sourceChip, active && styles.sourceChipActive]}
            >
              <Text style={[styles.sourceChipText, active && styles.sourceChipTextActive]}>
                {m.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {statusBanner && (
        <View
          style={[
            styles.statusBanner,
            statusBanner.tone === 'warning'
              ? styles.warningBanner
              : styles.errorBanner,
          ]}
        >
          <Ionicons
            name={
              statusBanner.tone === 'warning'
                ? 'alert-circle-outline'
                : 'cloud-offline-outline'
            }
            size={16}
            color={
              statusBanner.tone === 'warning' ? colors.accent : colors.danger
            }
          />
          <Text style={styles.statusBannerText}>{statusBanner.message}</Text>
          <Pressable
            onPress={handleRetryBanner}
            disabled={loading || loadingMore}
            hitSlop={8}
            style={styles.retryPill}
          >
            <Text style={styles.retryPillText}>Retry</Text>
          </Pressable>
        </View>
      )}

      {/* 2-Column Gallery Grid */}
      <FlatList
        data={artworks}
        keyExtractor={(item) => item.id}
        numColumns={2}
        columnWrapperStyle={styles.gridRow}
        contentContainerStyle={styles.gridContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={loading && artworks.length > 0}
            onRefresh={() => loadGallery(1, false)}
            tintColor={colors.accent}
          />
        }
        renderItem={({ item }) => (
          <ArtworkCard
            artwork={item}
            isFavorite={isFavorite(item.id)}
            onPress={() => onSelectArtwork(item)}
            onToggleFavorite={() => toggleFavorite(item)}
          />
        )}
        ListEmptyComponent={
          loading ? (
            <View style={styles.emptyState}>
              <ActivityIndicator color={colors.accent} size="large" />
              <Text style={styles.emptyText}>Curating museum gallery…</Text>
            </View>
          ) : failedSearch ? (
            <View style={styles.emptyState}>
              <Ionicons
                name="cloud-offline-outline"
                size={38}
                color={colors.danger}
              />
              <Text style={styles.emptyTitle}>Museum archives unavailable</Text>
              <Text style={styles.emptyText}>
                Check your connection or try another Museum Archive.
              </Text>
              <Pressable
                onPress={() => loadGallery(1, false)}
                disabled={loading}
                style={styles.loadMoreBtn}
              >
                <Ionicons name="refresh" size={15} color={colors.accent} />
                <Text style={styles.loadMoreText}>Retry</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.emptyState}>
              <Ionicons name="images-outline" size={38} color={colors.textMuted} />
              <Text style={styles.emptyTitle}>No artworks found</Text>
              <Text style={styles.emptyText}>
                Try another artist, movement, or switch to All Museums.
              </Text>
            </View>
          )
        }
        ListFooterComponent={
          artworks.length === 0 ? undefined : hasMore ? (
            <Pressable
              onPress={() => loadGallery(page + 1, true)}
              disabled={loading || loadingMore}
              style={styles.loadMoreBtn}
            >
              {loadingMore ? (
                <ActivityIndicator color={colors.accent} size="small" />
              ) : (
                <>
                  <Text style={styles.loadMoreText}>Load More Artworks</Text>
                  <Ionicons name="arrow-down" size={15} color={colors.accent} />
                </>
              )}
            </Pressable>
          ) : !loading ? (
            <View style={styles.endFooter}>
              <Text style={styles.endFooterText}>
                {usingHighlightsFallback
                  ? 'Showing bundled Curated Highlights'
                  : 'End of gallery'}
              </Text>
            </View>
          ) : undefined
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  header: {
    paddingHorizontal: spacing.lg,
    gap: 6,
  },
  screenTitle: {
    color: colors.textPrimary,
    fontSize: 26,
    fontWeight: '600',
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia' }),
  },
  screenSubtitle: {
    color: colors.textSecondary,
    fontSize: 13,
  },
  searchBox: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: 13,
    height: 44,
  },
  searchInput: {
    flex: 1,
    color: colors.textPrimary,
    fontSize: 14,
  },
  chipsRow: {
    maxHeight: 46,
    marginTop: 12,
  },
  chipsScroll: {
    paddingHorizontal: spacing.lg,
    gap: 8,
    alignItems: 'center',
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  chipText: {
    color: colors.textSecondary,
    fontSize: 12.5,
    fontWeight: '600',
  },
  chipTextActive: {
    color: colors.accentText,
  },
  sourceRow: {
    maxHeight: 38,
    marginTop: 6,
  },
  sourceScroll: {
    paddingHorizontal: spacing.lg,
    gap: 8,
    alignItems: 'center',
  },
  sourceChip: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  sourceChipActive: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.borderStrong,
  },
  sourceChipText: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  sourceChipTextActive: {
    color: colors.accent,
  },
  statusBanner: {
    marginHorizontal: spacing.lg,
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radii.sm,
    borderWidth: 1,
  },
  warningBanner: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.borderStrong,
  },
  errorBanner: {
    backgroundColor: colors.dangerSoft,
    borderColor: 'rgba(229, 115, 115, 0.35)',
  },
  statusBannerText: {
    color: colors.textPrimary,
    fontSize: 12,
    lineHeight: 17,
    flex: 1,
  },
  retryPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  retryPillText: {
    color: colors.accent,
    fontSize: 11.5,
    fontWeight: '700',
  },
  gridContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: 12,
    paddingBottom: 28,
    gap: 12,
  },
  gridRow: {
    gap: 12,
  },
  emptyState: {
    paddingVertical: 64,
    alignItems: 'center',
    gap: 10,
  },
  emptyTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '600',
  },
  emptyText: {
    color: colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    maxWidth: 260,
  },
  loadMoreBtn: {
    marginTop: 8,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.accentSoft,
  },
  loadMoreText: {
    color: colors.accent,
    fontSize: 13,
    fontWeight: '600',
  },
  endFooter: {
    paddingVertical: 14,
    alignItems: 'center',
  },
  endFooterText: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '500',
  },
});
