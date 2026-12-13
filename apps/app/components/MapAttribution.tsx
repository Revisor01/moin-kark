import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { colors, overlays, radius, sizes, spacing, text } from "../lib/theme";

interface Props {
  /** `belowBar` unter der schwebenden Leiste (schmal), `corner` unten rechts (breit). */
  placement: "belowBar" | "corner";
}

const LICENSE_URL = "https://www.openstreetmap.org/copyright";

/** Nachweis der Kartendaten an der Karte selbst; die Lizenz von OpenStreetMap verlangt ihn dort, nicht nur im Profil. */
export default function MapAttribution({ placement }: Props) {
  return (
    <View
      style={[styles.wrap, placement === "corner" ? styles.corner : styles.belowBar]}
      pointerEvents="box-none"
    >
      <Pressable
        style={styles.pill}
        hitSlop={12}
        accessibilityRole="link"
        accessibilityLabel="Kartendaten von OpenStreetMap, Lizenz öffnen"
        onPress={() => Linking.openURL(LICENSE_URL).catch(() => {})}
      >
        <Text style={styles.text}>© OpenStreetMap</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute" },
  belowBar: { top: sizes.iconButton + spacing.sm * 2 + spacing.xs, left: spacing.lg },
  corner: { right: spacing.sm, bottom: spacing.sm },
  pill: {
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
    backgroundColor: overlays.onImage,
  },
  text: { ...text.caption, color: colors.muted },
});
