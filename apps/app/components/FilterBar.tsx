import type { RefObject } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import BarIcon from "./BarIcon";
import { colors, radius, shadow, sizes, spacing, text } from "../lib/theme";
import type { ViewRef } from "../lib/tour";

interface Props {
  onOpenFilters: () => void;
  /** Anzahl aktiver Filter (für das Badge). 0 = kein Badge. */
  activeCount: number;
  /** „Zu meinem Standort“ — undefined wenn kein Standort verfügbar/erlaubt. */
  onJumpToLocation?: () => void;
  /** „Tipps“-Modus aktiv? (nur Highlights, alle Zeiten) */
  highlightsOnly: boolean;
  /** Tipps-Modus umschalten. */
  onToggleHighlights: () => void;
  /** Ziele der Einführung. */
  filterRef: RefObject<ViewRef | null>;
  tipsRef: RefObject<ViewRef | null>;
}


/** Schwebende Steuerleiste über der Karte. */
export default function FilterBar({
  onOpenFilters,
  activeCount,
  onJumpToLocation,
  highlightsOnly,
  onToggleHighlights,
  filterRef,
  tipsRef,
}: Props) {
  return (
    <View style={styles.bar} pointerEvents="box-none">
      <TouchableOpacity
        ref={filterRef}
        style={styles.iconBtn}
        onPress={onOpenFilters}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel={
          activeCount > 0 ? `Suchen und filtern (${activeCount} aktiv)` : "Suchen und filtern"
        }
      >
        <BarIcon name="search" size={sizes.icon.md} color={colors.primary} />
        {activeCount > 0 ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{activeCount}</Text>
          </View>
        ) : null}
      </TouchableOpacity>

      {/* Tipps-Toggle: nur Highlight-Events (★), über alle Zeiten */}
      <TouchableOpacity
        ref={tipsRef}
        style={[styles.iconBtn, styles.tipBtn, highlightsOnly && styles.tipBtnActive]}
        onPress={onToggleHighlights}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityState={{ selected: highlightsOnly }}
        accessibilityLabel={highlightsOnly ? "Nur Tipps – aktiv" : "Nur Tipps anzeigen"}
      >
        <BarIcon
          name="star"
          size={sizes.icon.md}
          color={highlightsOnly ? colors.onColor : colors.accent}
        />
      </TouchableOpacity>

      <View style={styles.spacer} pointerEvents="none" />

      {onJumpToLocation ? (
        <TouchableOpacity
          style={styles.iconBtn}
          onPress={onJumpToLocation}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Zu meinem Standort"
        >
          <BarIcon name="navigate" size={sizes.icon.md} color={colors.primary} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  // Wie das Herz-Icon: weißer Kreis, feine Umrandung, kräftiger Schatten zur Karte.
  iconBtn: {
    width: sizes.iconButton,
    height: sizes.iconButton,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: "center",
    justifyContent: "center",
    ...shadow.card,
  },
  tipBtn: { marginLeft: spacing.sm },
  tipBtnActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  badge: {
    position: "absolute",
    top: -spacing.xxs,
    right: -spacing.xxs,
    minWidth: sizes.badge,
    height: sizes.badge,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xs,
    borderWidth: 2,
    borderColor: colors.surface,
  },
  badgeText: { ...text.captionStrong, color: colors.onColor },
  spacer: { flex: 1 },
});
