// Beschreibungstext mit antippbaren Adressen.
import { Linking, Platform, StyleSheet, Text } from "react-native";
import type { DescriptionSegment } from "../lib/description";
import { colors, text } from "../lib/theme";

/** Adressen im Browser in neuem Tab, Mail und Telefon über das System. */
function openLink(url: string) {
  if (Platform.OS === "web" && typeof window !== "undefined" && /^https?:/i.test(url)) {
    window.open(url, "_blank", "noopener");
    return;
  }
  Linking.openURL(url).catch(() => {});
}

export default function Description({ parts }: { parts: DescriptionSegment[] }) {
  return (
    <Text style={styles.desc}>
      {parts.map((part, i) =>
        part.url ? (
          <Text
            key={i}
            style={styles.descLink}
            accessibilityRole="link"
            onPress={() => openLink(part.url as string)}
          >
            {part.text}
          </Text>
        ) : (
          part.text
        )
      )}
    </Text>
  );
}

const styles = StyleSheet.create({
  desc: { ...text.body, color: colors.ink },
  descLink: { color: colors.primary, textDecorationLine: "underline" },
});
