import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from "react-native";
// Legacy, weil nur sie als Ref für simultaneousWithExternalGesture taugt.
import { GestureDetector, LegacyFlatList as FlatList } from "react-native-gesture-handler";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  DATA_CREDIT,
  IMAGE_CREDITS,
  MAP_CREDITS,
  MAP_LINKS,
  NATIVE_CREDITS,
  PAGE_TITLE,
  packageDetail,
  packageLine,
  type LicenseData,
  type LicensePackage,
} from "../lib/credits";
import BarIcon from "./BarIcon";
import { imageCreditGroups } from "../lib/imageCredit";
import type { EventFeature } from "@moinkark/shared";
import { colors, overlays, radius, sizes, spacing, text } from "../lib/theme";
import { useSwipeClose } from "../lib/swipeClose";

interface Props {
  onClose: () => void;
}

/** Seite „Bildnachweise und Lizenzen“; liegt in der App, damit sie ohne Netz lesbar ist. */
export default function LicensesSheet({ features, onClose }: { features: EventFeature[]; onClose: () => void }) {
  const eventCredits = useMemo(() => imageCreditGroups(features), [features]);
  const insets = useSafeAreaInsets();
  const { height: winH } = useWindowDimensions();
  const swipe = useSwipeClose("lizenzen", onClose, winH);
  const [data, setData] = useState<LicenseData | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  // Erst beim Öffnen laden, die Liste gehört nicht in den Start der App.
  useEffect(() => {
    let alive = true;
    import("../assets/licenses.json").then((m) => {
      if (alive) setData((m.default ?? m) as LicenseData);
    });
    return () => {
      alive = false;
    };
  }, []);

  const toggle = useCallback((key: string) => setOpen((cur) => (cur === key ? null : key)), []);

  const renderItem = useCallback(
    ({ item }: { item: LicensePackage }) => {
      const key = `${item.name}@${item.version}`;
      const expanded = open === key;
      return (
        <View style={styles.row}>
          <TouchableOpacity
            onPress={() => toggle(key)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityState={{ expanded }}
            style={styles.rowHead}
          >
            <Text style={styles.rowTitle}>{packageLine(item)}</Text>
          </TouchableOpacity>
          {expanded && data ? <Text style={styles.license}>{packageDetail(item, data.texts)}</Text> : null}
        </View>
      );
    },
    [open, toggle, data]
  );

  const header = (
    <View>
      <Text style={styles.sectionLabel}>Bilder</Text>
      {IMAGE_CREDITS.map((line) => (
        <Text key={line} style={styles.para}>{line}</Text>
      ))}
      {eventCredits.map((c) => (
        <Text key={c.name} style={styles.credit}>
          <Text style={styles.creditName}>{c.name}</Text> · {c.titles.join(", ")}
        </Text>
      ))}

      <Text style={[styles.sectionLabel, styles.sectionGap]}>Karte</Text>
      {MAP_CREDITS.map((line) => (
        <Text key={line} style={styles.para}>{line}</Text>
      ))}
      {MAP_LINKS.map((link) => (
        <Text
          key={link.url}
          style={styles.link}
          accessibilityRole="link"
          onPress={() => Linking.openURL(link.url).catch(() => {})}
        >
          {link.label}
        </Text>
      ))}

      <Text style={[styles.sectionLabel, styles.sectionGap]}>Termine</Text>
      <Text style={styles.para}>{DATA_CREDIT}</Text>

      <Text style={[styles.sectionLabel, styles.sectionGap]}>Schriften</Text>
      {data?.fonts.map((font) => (
        <View key={font.name} style={styles.row}>
          <TouchableOpacity
            onPress={() => toggle(`font:${font.name}`)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityState={{ expanded: open === `font:${font.name}` }}
            style={styles.rowHead}
          >
            <Text style={styles.rowTitle}>{font.name} · SIL Open Font License 1.1</Text>
            <Text style={styles.rowSub}>{font.copyright.join("\n")}</Text>
          </TouchableOpacity>
          {open === `font:${font.name}` && font.text ? (
            <Text style={styles.license}>{data.texts[font.text]}</Text>
          ) : null}
        </View>
      ))}

      <Text style={[styles.sectionLabel, styles.sectionGap]}>Bausteine im Gerät</Text>
      {NATIVE_CREDITS.map((item) => {
        const key = `native:${item.name}`;
        const licenseText = data?.texts[data.standard[item.license] ?? ""];
        return (
          <View key={item.name} style={styles.row}>
            <TouchableOpacity
              onPress={() => toggle(key)}
              disabled={!licenseText}
              activeOpacity={0.7}
              accessibilityRole={licenseText ? "button" : "text"}
              accessibilityState={licenseText ? { expanded: open === key } : undefined}
              style={styles.rowHead}
            >
              <Text style={styles.rowTitle}>{item.name} · {item.license}</Text>
              <Text style={styles.rowSub}>{item.holder} · {item.platform}</Text>
            </TouchableOpacity>
            {open === key && licenseText ? <Text style={styles.license}>{licenseText}</Text> : null}
          </View>
        );
      })}

      <Text style={[styles.sectionLabel, styles.sectionGap]}>Bibliotheken</Text>
      <Text style={styles.para}>
        Moin Kark ist mit freier Software gebaut. Tippe auf einen Eintrag, um Urheber und Lizenztext zu lesen.
      </Text>
      {data ? null : <ActivityIndicator color={colors.primary} style={styles.loading} />}
    </View>
  );

  return (
    <Pressable style={styles.backdrop} onPress={onClose}>
      <Animated.View style={[styles.sheet, swipe.sheetAnim]}>
      <Pressable style={[styles.inner, { paddingBottom: insets.bottom }]} onPress={(e) => e.stopPropagation()}>
        <GestureDetector gesture={swipe.headGesture}>
        <View collapsable={false}>
        <View style={styles.grabber} />
        <View style={styles.headerRow}>
          <Text style={styles.heading} accessibilityRole="header">{PAGE_TITLE}</Text>
          <TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel="Zurück zum Profil" hitSlop={12}>
            <BarIcon name="close" size={sizes.icon.md} color={colors.muted} />
          </TouchableOpacity>
        </View>
        </View>
        </GestureDetector>
        <GestureDetector gesture={swipe.bodyGesture}>
        <FlatList
          ref={swipe.scrollRef}
          onScroll={swipe.onScroll}
          scrollEventThrottle={16}
          style={styles.list}
          contentContainerStyle={styles.content}
          data={data?.packages ?? []}
          keyExtractor={(p) => `${p.name}@${p.version}`}
          renderItem={renderItem}
          ListHeaderComponent={header}
          initialNumToRender={20}
          showsVerticalScrollIndicator
        />
        </GestureDetector>
      </Pressable>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: overlays.backdrop,
    justifyContent: "flex-end",
    alignItems: "center",
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    width: "100%",
    maxWidth: sizes.sheetMaxWidth,
    height: "88%",
    borderWidth: 1,
    borderColor: colors.border,
  },
  grabber: {
    alignSelf: "center",
    ...sizes.grabber,
    borderRadius: radius.pill,
    backgroundColor: colors.borderStrong,
    marginTop: spacing.sm,
  },
  inner: { flex: 1 },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    gap: spacing.md,
  },
  heading: { ...text.heading, color: colors.ink, flex: 1 },
  list: { flex: 1 },
  content: { paddingHorizontal: spacing.xl, paddingTop: spacing.md, paddingBottom: spacing.xl },
  sectionLabel: { ...text.eyebrow, color: colors.faint, marginBottom: spacing.sm },
  sectionGap: { marginTop: spacing.xl },
  credit: { ...text.caption, color: colors.muted, marginBottom: spacing.sm },
  creditName: { ...text.captionStrong, color: colors.ink },
  para: { ...text.label, color: colors.ink, marginBottom: spacing.sm },
  link: { ...text.label, color: colors.primary, textDecorationLine: "underline", paddingVertical: spacing.xs },
  row: { borderBottomWidth: 1, borderBottomColor: colors.border },
  rowHead: { paddingVertical: spacing.md },
  rowTitle: { ...text.label, color: colors.ink },
  rowSub: { ...text.caption, color: colors.muted, marginTop: spacing.xxs },
  license: { ...text.caption, color: colors.muted, paddingBottom: spacing.md },
  loading: { marginVertical: spacing.lg },
});
