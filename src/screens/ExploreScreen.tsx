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
  fetchArtworks,
  getCollections,
  getCuratedHighlights,
  type Artwork,
  type CuratedCollectionId,
  type MuseumSource,
} from '../packages/catalog';
import { colors, radii, spacing } from '../theme/tokens';

interface ExploreScreenProps {
  onSelectArtwork: (artwork: Artwork) => void;
}

const MUSEUM_FILTERS: Array<{ id: MuseumSource | 'all'; label: string }> = [
  { id: 'all', label: 'All Museums' },
  { id: 'aic', label: 'Art Institute' },
  { id: 'cleveland', label: 'Cleveland' },
  { id: 'met', label: 'The Met' },
];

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
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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
      }
      setErrorMsg(null);

      try {
        const items = await fetchArtworks({
          collection,
          source,
          query: submittedQuery || undefined,
          page: targetPage,
          preferPortrait: schedule.preferPortrait,
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        setArtworks((prev) => {
          if (!append) return items;
          const seen = new Set(prev.map((p) => p.id));
          return [...prev, ...items.filter((i) => !seen.has(i.id))];
        });
        setPage(targetPage);
      } catch (err) {
        if (!controller.signal.aborted) {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : 'Could not reach museum archives. Showing cached highlights.'
          );
        }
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

      {errorMsg && (
        <View style={styles.errorBanner}>
          <Ionicons name="cloud-offline-outline" size={15} color={colors.danger} />
          <Text style={styles.errorText}>{errorMsg}</Text>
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
          artworks.length > 0 ? (
            <Pressable
              onPress={() => loadGallery(page + 1, true)}
              disabled={loadingMore}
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
  errorBanner: {
    marginHorizontal: spacing.lg,
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.dangerSoft,
    padding: 10,
    borderRadius: radii.sm,
  },
  errorText: {
    color: colors.textPrimary,
    fontSize: 12,
    flex: 1,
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
});
