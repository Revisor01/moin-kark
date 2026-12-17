// Volle Beschreibung eines Termins in einem eigenen Fenster.
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { DescriptionSegment } from "../lib/description";
import { colors, overlays, radius, shadow, sizes, spacing, text } from "../lib/theme";
import BarIcon from "./BarIcon";
import Description from "./Description";

interface Props {
  title: string;
  parts: DescriptionSegment[];
  onClose: () => void;
}

export default function DescriptionModal({ title, parts, onClose }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View style={[styles.root, { paddingTop: insets.top + spacing.xl, paddingBottom: insets.bottom + spacing.xl }]}>
        {/* Geschwister statt Hülle: Ein Pressable um die ScrollView kann auf Android das Scrollen abfangen. */}
        <Pressable style={styles.backdrop} onPress={onClose} accessible={false} importantForAccessibility="no" />
        <View style={styles.card} accessibilityViewIsModal>
          <View style={styles.headerRow}>
            <Text style={styles.heading} accessibilityRole="header" numberOfLines={3}>{title}</Text>
            <TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel="Beschreibung schließen" hitSlop={12}>
              <BarIcon name="close" size={sizes.icon.md} color={colors.muted} />
            </TouchableOpacity>
          </View>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.content} persistentScrollbar={Platform.OS === "android"}>
            <Description parts={parts} />
          </ScrollView>
          <TouchableOpacity style={styles.button} activeOpacity={0.85} onPress={onClose} accessibilityRole="button">
            <Text style={styles.buttonText}>Zurück zum Termin</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "center", alignItems: "center", paddingHorizontal: spacing.xl },
  backdrop: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: overlays.backdrop },
  card: {
    width: "100%",
    maxWidth: sizes.sheetMaxWidth,
    maxHeight: "100%",
    flexShrink: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.xl,
    gap: spacing.lg,
    ...shadow.sheet,
  },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: spacing.md },
  heading: { ...text.heading, color: colors.ink, flex: 1 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { paddingRight: spacing.sm },
  button: { backgroundColor: colors.primary, borderRadius: radius.md, paddingVertical: spacing.md, alignItems: "center" },
  buttonText: { ...text.bodyStrong, color: colors.onColor },
});
