// Geltende Filter über der Terminliste, je Chip mit einem Tipp aufzuheben.
import { ScrollView, StyleSheet, Text, TouchableOpacity } from "react-native";
import BarIcon from "./BarIcon";
import type { ActiveFilter, Filters } from "../lib/filters";
import { CARD_MAX_FONT_SCALE, CHIP_ROW_HEIGHT } from "../lib/listLayout";
import { colors, radius, sizes, spacing, text } from "../lib/theme";

interface Props {
  active: ActiveFilter[];
  onClear: (patch: Partial<Filters>) => void;
}

export default function FilterChips({ active, onClear }: Props) {
  if (active.length === 0) return null;
  return (
    // Eine wischbare Zeile statt Umbruch: Die Listenstufen rechnen mit fester Höhe.
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.row} contentContainerStyle={styles.content}>
      {active.map((f) => (
        <TouchableOpacity
          key={f.key}
          style={styles.chip}
          onPress={() => onClear(f.clear)}
          activeOpacity={0.7}
          hitSlop={{ top: 4, bottom: 4 }}
          accessibilityRole="button"
          accessibilityLabel={`Filter ${f.label} entfernen`}
        >
          <Text style={styles.label} maxFontSizeMultiplier={CARD_MAX_FONT_SCALE} numberOfLines={1}>
            {f.label}
          </Text>
          <BarIcon name="close" size={sizes.icon.sm} color={colors.primary} />
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { flexGrow: 0, flexShrink: 0, height: CHIP_ROW_HEIGHT },
  content: { paddingHorizontal: spacing.lg, gap: spacing.sm, alignItems: "flex-start" },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    minHeight: sizes.chipMinHeight,
    paddingLeft: spacing.md,
    paddingRight: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.surface,
  },
  label: { ...text.labelMedium, color: colors.primary },
});
