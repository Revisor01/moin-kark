import { useCallback, useMemo, type RefObject } from "react";
import { FlatList, RefreshControl, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import type { EventFeature } from "@moinkark/shared";
import EventCard from "./EventCard";
import { CARD_GAP, CARD_MAX_FONT_SCALE, LIST_PADDING_TOP, dayHeaderHeight } from "../lib/listLayout";
import { buildRows, rowLayouts, type ListRow } from "../lib/listRows";
import { colors, spacing, text } from "../lib/theme";
import type { ViewRef } from "../lib/tour";

/** Kleine Atempause unter dem letzten Eintrag; die Liste endet exakt an der Sheet-Kante. */
const TAIL_SPACE = spacing.xl;

interface Props {
  features: EventFeature[];
  /** Jetzt in Millisekunden, für „Heute“ und „Morgen“ in den Tages-Überschriften. */
  now: number;
  selectedId?: number | null;
  onSelect: (id: number) => void;
  isSaved?: (id: number) => boolean;
  onToggleSave?: (id: number) => void;
  /** Reserve am Listenende im Scroll-Inhalt, als Container-Padding wären die letzten Einträge unerreichbar. */
  bottomInset?: number;
  /** Runterziehen erzwingt frische Daten — für die Redaktion, die gerade etwas geändert hat. */
  onRefresh?: () => void;
  refreshing?: boolean;
  /** Liste steckt im ziehbaren Sheet → kein RefreshControl (blockiert dort das Scrollen). */
  inSheet?: boolean;
  /** Geht an das Herz der ersten Karte. */
  firstHeartRef?: RefObject<ViewRef | null>;
}

export default function EventList({
  features,
  now,
  selectedId,
  onSelect,
  isSaved,
  onToggleSave,
  bottomInset = 0,
  onRefresh,
  refreshing = false,
  inSheet = false,
  firstHeartRef,
}: Props) {
  const { fontScale } = useWindowDimensions();

  const rows = useMemo(() => buildRows(features, new Date(now)), [features, now]);
  const firstId = features[0]?.properties.id;
  const layouts = useMemo(() => rowLayouts(rows, fontScale), [rows, fontScale]);

  // Handler direkt durchreichen, eine Hülle mit eigenen Funktionen hebelte das memo der Karte aus.
  const renderItem = useCallback(
    ({ item }: { item: ListRow }) =>
      item.kind === "day" ? (
        <Text
          style={[styles.day, { height: dayHeaderHeight(fontScale) }]}
          accessibilityRole="header"
          maxFontSizeMultiplier={CARD_MAX_FONT_SCALE}
          numberOfLines={1}
        >
          {item.label}
        </Text>
      ) : (
        <View style={styles.eventRow}>
          <EventCard
            feature={item.feature}
            active={item.feature.properties.id === selectedId}
            onPress={onSelect}
            saved={isSaved?.(item.feature.properties.id)}
            onToggleSave={onToggleSave}
            heartRef={item.feature.properties.id === firstId ? firstHeartRef : undefined}
          />
        </View>
      ),
    [selectedId, onSelect, isSaved, onToggleSave, fontScale, firstId, firstHeartRef]
  );

  // Feste Höhen je Zeilenart, damit FlatList rechnet statt misst.
  const getItemLayout = useCallback(
    (_: ArrayLike<ListRow> | null | undefined, index: number) => ({
      ...(layouts[index] ?? { length: 0, offset: 0 }),
      index,
    }),
    [layouts]
  );

  return (
    <FlatList
      data={rows}
      keyExtractor={(row) => row.key}
      // Kein extraData, ein Objekt-Literal wäre bei jedem Render neu.
      renderItem={renderItem}
      getItemLayout={getItemLayout}
      // Reserve als Scroll-Inhalt, sonst bleibt der letzte Eintrag unter der Kante.
      contentContainerStyle={[styles.content, { paddingBottom: TAIL_SPACE + bottomInset }]}
      ListEmptyComponent={
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>Nichts gefunden</Text>
          <Text style={styles.emptyText}>
            Für die gewählten Filter sind gerade keine Veranstaltungen eingetragen.
          </Text>
        </View>
      }
      initialNumToRender={12}
      windowSize={11}
      showsVerticalScrollIndicator
      // Kein RefreshControl im Sheet, er fängt auf iOS die Geste am oberen Rand ab.
      refreshControl={
        onRefresh && !inSheet ? (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        ) : undefined
      }
    />
  );
}

const styles = StyleSheet.create({
  // paddingTop = LIST_PADDING_TOP: derselbe Wert steckt in getItemLayout.
  content: { paddingHorizontal: spacing.lg, paddingTop: LIST_PADDING_TOP },
  // Der Abstand zur nächsten Zeile steckt in der Zeile, damit getItemLayout ohne Trenner rechnet.
  eventRow: { paddingBottom: CARD_GAP },
  day: { ...text.labelStrong, color: colors.muted, paddingTop: spacing.sm },
  empty: { alignItems: "center", paddingVertical: spacing.xxl, gap: spacing.sm },
  emptyTitle: { ...text.title, color: colors.ink },
  emptyText: {
    ...text.body,
    color: colors.muted,
    textAlign: "center",
    maxWidth: 280,
  },
});
