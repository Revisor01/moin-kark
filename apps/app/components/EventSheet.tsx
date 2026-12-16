import { useEffect, useRef } from "react";
import {
  Image,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
// LegacyScrollView, weil nur sie als Ref für simultaneousWithExternalGesture taugt.
import { Gesture, GestureDetector, LegacyScrollView as ScrollView } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { displayTitle, eventParishes, parishesLabel, type EventFeature } from "@moinkark/shared";
import { addToCalendarUrl, googleCalendarUrl, subscribeUrl, usesGoogleCalendar, type CalendarPlatform } from "../lib/calendar";
import { addEventNatively } from "../lib/nativeCalendar";
import { descriptionSegments, type DescriptionSegment } from "../lib/description";
import { formatEventTime } from "../lib/filters";
import { openInMaps } from "../lib/maps";
import { canShare, shareEvent } from "../lib/share";
import { placeholderFor } from "../lib/placeholders";
import { useAbend } from "../lib/abend";
import { imageCreditLine } from "../lib/imageCredit";
import type { MapsApp } from "../lib/store";
import { badgeColorForCategory, colors, glyph, overlays, radius, shadow, sizes, spacing, text } from "../lib/theme";
import { track } from "../lib/analytics";

interface Props {
  feature: EventFeature | null;
  onClose: () => void;
  mapsApp: MapsApp;
  isSaved: boolean;
  onToggleSave: (id: number) => void;
}

/** Hängt „€“ nur an nackte Zahlen. */
function formatPrice(raw?: string): string {
  const v = raw?.trim();
  if (!v) return "";
  // Reine Zahl (ggf. mit Dezimalkomma/-punkt) → Euro anhängen.
  if (/^\d+([.,]\d{1,2})?$/.test(v)) return `${v} €`;
  return v;
}

const IS_WEB = Platform.OS === "web";
const CAL_PLATFORM = Platform.OS as CalendarPlatform;
const USER_AGENT = IS_WEB && typeof navigator !== "undefined" ? navigator.userAgent : undefined;

/** Kalenderdatei und webcal im selben Tab, damit der Browser sie dem Kalender übergibt; Google in neuem Tab. */
function openCalendar(url: string, google: boolean) {
  if (IS_WEB && typeof window !== "undefined") {
    if (google) window.open(url, "_blank");
    else window.location.href = url;
    return;
  }
  Linking.openURL(url).catch(() => {});
}

// Grobe Maße zur Entscheidung „fixer Kopf“ oder „alles scrollt“.
const HERO_HEIGHT = sizes.heroHeight; // styles.hero
const HEAD_BASE = 130; // Padding + Zeit + Titel + Badges + Trenner
const META_ROW = 24; // eine Meta-Zeile inkl. Abstand
const CREDIT_ROW = 23; // Bildnachweis unter dem Bild
const FOOTER_BASE = 86; // Maps-Button + Padding (ohne Safe Area)
// Unter etwa 6 Zeilen scrollt besser das ganze Sheet.
const DESC_MIN_HEIGHT = 132;

export default function EventSheet({ feature, onClose, mapsApp, isSaved, onToggleSave }: Props) {
  const insets = useSafeAreaInsets();
  const { height: winH } = useWindowDimensions();
  const abend = useAbend();
  // Feste Höhe, nur so scrollt die ScrollView zuverlässig bis zum Maps-Button.
  const sheetHeight = Math.min(winH * 0.88, winH - insets.top - spacing.xl);

  // Swipe zum Schließen simultan zur ScrollView, aber nur ganz oben.
  const translateY = useSharedValue(0);
  const scrollRef = useRef<ScrollView>(null);
  // Shared Value, weil der Gesture-Callback auf dem UI-Thread läuft.
  const atTop = useSharedValue(true);
  // Im close nicht zurücksetzen, sonst blitzt das Sheet einen Frame auf.
  const swipeDown = Gesture.Pan()
    .simultaneousWithExternalGesture(scrollRef)
    // Erst bei klarer Vertikalbewegung, damit Tipps nicht als Swipe gelten.
    .activeOffsetY(12)
    .failOffsetY(-12)
    .onUpdate((e) => {
      // Nur mitziehen, wenn oben angekommen UND nach unten gewischt wird.
      if (!atTop.value || e.translationY <= 0) return;
      translateY.value = e.translationY;
    })
    .onEnd((e) => {
      if (atTop.value && (e.translationY > 120 || e.velocityY > 800)) {
        translateY.value = withTiming(sheetHeight, { duration: 180 }, () => runOnJS(onClose)());
      } else {
        translateY.value = withTiming(0, { duration: 150 });
      }
    });

  // Hält atTop aktuell — bei beiden Scroll-Varianten (scrollAll / nur Beschreibung).
  const onScroll = (e: any) => {
    atTop.value = e.nativeEvent.contentOffset.y <= 0;
  };
  const sheetAnim = useAnimatedStyle(() => ({ transform: [{ translateY: translateY.value }] }));

  // An der ID statt am Objekt, sonst wirkt nach einem Refetch jedes Event neu und der Text springt.
  const featureId = feature?.properties.id ?? null;
  useEffect(() => {
    if (featureId !== null) {
      translateY.value = 0;
      atTop.value = true;
      // Auch die ScrollView zurücksetzen, sonst beginnt ein direkt gewähltes Event mittendrin.
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    }
  }, [featureId, translateY, atTop]);

  if (!feature) return null;
  const p = feature.properties;
  const cat = p.categories[0]?.title;
  const badgeColor = badgeColorForCategory(cat);
  const time = formatEventTime(p.startUtc, p.endUtc, p.allDay, p.showEndtime);
  const descParts = descriptionSegments(p.summary, p.descriptionHtml);
  const desc = descParts.map((part) => part.text).join("");
  const address = [p.address, [p.zipcode, p.city].filter(Boolean).join(" ")]
    .filter(Boolean)
    .join(", ");
  const [lng, lat] = feature.geometry.coordinates;
  const price = formatPrice(p.price);
  // Nur zum Bild der Gemeinde; die Ersatzmotive stehen in den Bildnachweisen der App.
  const credit = p.image?.url ? imageCreditLine(p.image.copyright) : null;

  // Alle Gemeinden ausschreiben, „Kirchspiel“ allein kennen viele nicht.
  const parishes = eventParishes(p);
  const multiParish = parishes.length > 1;
  const gemeindeValue = parishesLabel(p);
  const title = displayTitle(p);
  // Abo nur bei einer Gemeinde; die API findet sie auch über den Anzeige-Namen.
  const aboGemeinde = multiParish ? undefined : (p.parishLabel ?? p.parish);
  const googleKalender = usesGoogleCalendar(CAL_PLATFORM, USER_AGENT);

  // Höhe des fixen Kopfes grob schätzen.
  const metaCount =
    (multiParish ? 2 : (p.parish ? 1 : 0) + 1) + (p.locationName ? 1 : 0) + (address ? 1 : 0) +
    (p.contributor ? 1 : 0) + (price ? 1 : 0) + (aboGemeinde ? 1 : 0);
  const headerEstimate = HERO_HEIGHT + HEAD_BASE + metaCount * META_ROW + (credit ? CREDIT_ROW : 0);
  const footerHeight = FOOTER_BASE + insets.bottom;
  const descSpace = sheetHeight - headerEstimate - footerHeight;
  // Zu wenig Raum: alles scrollen, sonst sind die letzten Zeilen unerreichbar.
  const scrollAll = !!desc && descSpace < DESC_MIN_HEIGHT;

  // Kopfbereich (Bild + Grabber + Kopfsektion).
  const headerArea = (
    <View>
      {/* Kein Event-Bild → wechselndes Dithmarschen-Motiv, stabil pro Event. */}
      <Image
        source={
          p.image?.url ? { uri: p.image.url } : placeholderFor(p.id, p.parish, p.city, "wide", abend)
        }
        style={styles.hero}
        resizeMode="cover"
      />
      <View style={styles.grabber} pointerEvents="none" />
      {credit ? <Text style={styles.credit} numberOfLines={1}>{credit}</Text> : null}

      {/* Kopfsektion (Titel, Badges, Meta). */}
      <View style={styles.content}>
          <Text style={styles.time}>{time}</Text>
          <Text style={styles.title} numberOfLines={2}>
            {title}
          </Text>

          <View style={styles.badges}>
            {p.highlight ? (
              <View style={styles.highlightBadge}>
                <Text style={styles.highlightBadgeText}>★ Tipp</Text>
              </View>
            ) : null}
            {cat ? (
              <View style={[styles.badge, { backgroundColor: badgeColor }]}>
                <Text style={styles.badgeText}>{cat}</Text>
              </View>
            ) : null}
            <View style={styles.badgeOutline}>
              <Text style={styles.badgeOutlineText}>{p.kirchspiel}</Text>
            </View>
          </View>

          <View style={styles.divider} />

          <View style={styles.metaBlock}>
            {gemeindeValue ? (
              <Meta
                label={multiParish ? "Kirchengemeinden" : "Kirchengemeinde"}
                value={gemeindeValue}
              />
            ) : null}
            {/* Bei Mehrfachzuordnung steckt das Kirchspiel schon in der Gemeindezeile. */}
            {multiParish ? null : <Meta label="Kirchspiel" value={p.kirchspiel} />}
            {p.locationName ? <Meta label="Ort" value={p.locationName} /> : null}
            {address ? <Meta label="Adresse" value={address} /> : null}
            {p.contributor ? <Meta label="Mitwirkung" value={p.contributor} /> : null}
          {price ? <Meta label="Eintritt" value={price} highlight /> : null}
        </View>

        {aboGemeinde ? (
          <TouchableOpacity
            style={styles.aboLink}
            onPress={() => {
              openCalendar(subscribeUrl(aboGemeinde, CAL_PLATFORM, USER_AGENT), googleKalender);
              track("kalender", { art: "abo" });
            }}
            accessibilityRole="link"
            accessibilityHint={googleKalender ? "Öffnet Google Kalender" : "Öffnet deinen Kalender"}
          >
            <Text style={styles.aboLinkText}>Alle Termine aus {aboGemeinde} abonnieren</Text>
          </TouchableOpacity>
        ) : null}

        {/* Im Web merkt das Herz nur lokal — es gibt dort keine Erinnerung
            (expo-notifications kann im Browser nicht planen). Der Hinweis
            erscheint erst nach dem Merken, damit er nicht ungefragt stört. */}
        {IS_WEB && isSaved ? (
          <View style={styles.savedNote}>
            <Text style={styles.savedNoteText}>
              Auf diesem Gerät gemerkt. Erinnerungen gibt es in der App.
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );

  return (
    <Pressable style={styles.backdrop} onPress={onClose}>
      <Animated.View style={[styles.sheet, { height: sheetHeight }, sheetAnim]}>
        {/* Tap auf das Sheet schließt NICHT (stopPropagation), Swipe-down am Kopf schließt. */}
        <Pressable onPress={(e) => e.stopPropagation()} style={styles.flex}>
          {/* Merken (Herz) */}
          {/* Herz und Schließen sind 36 pt groß; 6 pt Zuschlag rundum → 48 pt Tippziel. */}
          <TouchableOpacity
            style={styles.heart}
            onPress={() => onToggleSave(p.id)}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={isSaved ? "Nicht mehr merken" : "Merken"}
          >
            <Text style={[styles.heartIcon, isSaved && styles.heartActive]}>
              {isSaved ? "♥" : "♡"}
            </Text>
          </TouchableOpacity>

          {/* Teilen: links neben dem Herz. Auch im Browser — dort nutzt
              react-native-web `navigator.share` (alle mobilen Browser und
              Safari können das) und fällt sonst auf die Zwischenablage zurück.
              Der Knopf war hier anfangs pauschal ausgeblendet; das war falsch,
              denn gerade auf dem Handy im Browser will man teilen. */}
          {!canShare() ? null : (
            <TouchableOpacity
              style={styles.share}
              onPress={() =>
                shareEvent(
                  { id: p.id, title, parish: p.parish, locationName: p.locationName },
                  time
                ).then((weg) => { if (weg) track("geteilt", { weg }); })
              }
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Termin teilen"
            >
              <Text style={styles.shareIcon}>↗</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={styles.close}
            onPress={onClose}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Schließen"
          >
            <Text style={styles.closeText}>×</Text>
          </TouchableOpacity>

          {/* Kopfbereich fix, NUR die Beschreibung scrollt.
              Wichtig: descArea bekommt eine Mindesthöhe (DESC_MIN_HEIGHT). Ohne die
              blieb auf kleinen Geräten fast kein Platz für den Text übrig (iPhone SE:
              ~37pt = keine zwei Zeilen), weil Bild + Meta-Block den Kopf sehr hoch
              machen. Reicht die Höhe nicht, scrollt stattdessen das ganze Sheet —
              so bleibt der Text immer erreichbar. */}
          <GestureDetector gesture={swipeDown}>
            {scrollAll ? (
              <ScrollView
                ref={scrollRef}
                onScroll={onScroll}
                scrollEventThrottle={16}
                style={styles.descScroll}
                showsVerticalScrollIndicator
                contentContainerStyle={styles.descScrollInner}
              >
                {headerArea}
                {desc ? (
                  <>
                    <View style={styles.descDivider} />
                    <Description parts={descParts} />
                  </>
                ) : null}
              </ScrollView>
            ) : (
              <View style={styles.flex}>
                {headerArea}
                <View style={styles.descArea}>
                  {desc ? (
                    <>
                      <View style={styles.descDivider} />
                      <ScrollView
                        ref={scrollRef}
                        onScroll={onScroll}
                        scrollEventThrottle={16}
                        style={styles.descScroll}
                        showsVerticalScrollIndicator
                        contentContainerStyle={styles.descOnlyInner}
                      >
                        <Description parts={descParts} />
                      </ScrollView>
                    </>
                  ) : null}
                </View>
              </View>
            )}
          </GestureDetector>

          {/* Kalender und Karte, fix unten. */}
          <View style={[styles.footer, { paddingBottom: spacing.lg + insets.bottom }]}>
            <TouchableOpacity
              style={[styles.mapButton, styles.calendarButton]}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityHint={
                IS_WEB
                  ? googleKalender
                    ? "Öffnet Google Kalender"
                    : "Lädt den Termin als Kalenderdatei"
                  : "Öffnet den Kalender zum Anlegen des Termins"
              }
              onPress={() => {
                track("kalender", { art: "termin" });
                if (IS_WEB) {
                  openCalendar(addToCalendarUrl(p, CAL_PLATFORM, USER_AGENT), googleKalender);
                  return;
                }
                // Nativ nie die .ics-URL öffnen: iOS macht daraus ein Abo.
                addEventNatively(p).then((ok) => {
                  if (!ok && Platform.OS === "android") openCalendar(googleCalendarUrl(p), true);
                });
              }}
            >
              <Text style={[styles.mapButtonText, styles.calendarButtonText]}>In den Kalender</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.mapButton}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={`In ${mapsApp === "google" ? "Google Maps" : "Apple Karten"} öffnen`}
              onPress={() => openInMaps(mapsApp, lat, lng, p.locationName ?? title)}
            >
              <Text style={styles.mapButtonText}>
                {mapsApp === "google" ? "Google Maps" : "Apple Karten"}
              </Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Animated.View>
    </Pressable>
  );
}

/** Adressen im Browser in neuem Tab, Mail und Telefon über das System. */
function openLink(url: string) {
  if (IS_WEB && typeof window !== "undefined" && /^https?:/i.test(url)) {
    window.open(url, "_blank", "noopener");
    return;
  }
  Linking.openURL(url).catch(() => {});
}

function Description({ parts }: { parts: DescriptionSegment[] }) {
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

function Meta({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <View style={styles.metaRow}>
      <Text style={styles.metaLabel}>{label}</Text>
      <Text style={[styles.metaValue, highlight && styles.metaValueHighlight]}>{value}</Text>
    </View>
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
    zIndex: 1000, // über Karten-Controls (Attribution etc.)
  },
  flex: { flex: 1 },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    width: "100%",
    maxWidth: sizes.sheetMaxWidth,
    overflow: "hidden", // clippt das Hero-Bild auf die obere Rundung (kein weißer Strich)
  },
  grabber: {
    position: "absolute",
    top: spacing.sm,
    alignSelf: "center",
    ...sizes.grabber,
    borderRadius: radius.pill,
    backgroundColor: overlays.onImage,
    zIndex: 2,
  },
  descScroll: { flex: 1 },
  // minHeight:0, sonst bläht sich die ScrollView auf statt zu scrollen.
  descArea: { flex: 1, minHeight: 0 },
  descOnlyInner: { paddingBottom: spacing.md },
  // Web-Hinweis unter den Meta-Angaben, sobald das Event gemerkt ist.
  savedNote: {
    marginTop: spacing.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceMuted,
  },
  savedNoteText: { ...text.label, color: colors.muted },
  descScrollInner: { paddingBottom: spacing.xl },
  descDivider: {
    height: 1,
    backgroundColor: colors.border,
    marginHorizontal: spacing.xl,
    marginBottom: spacing.md,
  },
  footer: {
    flexDirection: "row",
    gap: spacing.md,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  hero: {
    width: "100%",
    height: sizes.heroHeight,
    flexShrink: 0, // im Scroll-Container nicht zusammendrücken lassen
    // Bild selbst auf die obere Sheet-Rundung clippen (Web-Subpixel-Glitch vermeiden)
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
  },
  credit: {
    ...text.caption,
    color: colors.faint,
    textAlign: "right",
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.sm,
  },
  content: { flexShrink: 0, paddingHorizontal: spacing.xl, paddingTop: spacing.xl, paddingBottom: spacing.md, gap: spacing.xs },
  time: { ...text.labelStrong, color: colors.primary },
  title: {
    ...text.display,
    color: colors.ink,
    marginBottom: spacing.xs,
  },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  highlightBadge: {
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    backgroundColor: colors.accentDark,
  },
  highlightBadgeText: { ...text.captionStrong, color: colors.onColor },
  badge: { borderRadius: radius.sm, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  badgeText: { ...text.captionMedium, color: colors.onColor },
  badgeOutline: {
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  badgeOutlineText: { ...text.captionMedium, color: colors.muted },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: spacing.md,
  },
  metaBlock: { gap: spacing.sm },
  metaRow: { flexDirection: "row", justifyContent: "space-between", gap: spacing.lg },
  metaLabel: { ...text.labelMedium, color: colors.faint },
  metaValue: {
    ...text.labelMedium,
    color: colors.ink,
    flexShrink: 1,
    textAlign: "right",
  },
  metaValueHighlight: { ...text.labelStrong, color: colors.primary },
  desc: {
    ...text.body,
    color: colors.ink,
    paddingHorizontal: spacing.xl, // kam vorher vom Container (descScrollInner)
  },
  descLink: { color: colors.primary, textDecorationLine: "underline" },
  mapButton: {
    flex: 1,
    marginTop: spacing.lg,
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: spacing.md,
    alignItems: "center",
  },
  mapButtonText: { ...text.bodyStrong, color: colors.onColor },
  calendarButton: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  calendarButtonText: { color: colors.primary },
  aboLink: { marginTop: spacing.md, minHeight: 44, justifyContent: "center" },
  aboLinkText: { ...text.labelMedium, color: colors.primary, textDecorationLine: "underline" },
  close: {
    position: "absolute",
    zIndex: 6, // über der Inhalts-ScrollView
    top: spacing.md,
    right: spacing.md,
    width: sizes.sheetButton,
    height: sizes.sheetButton,
    borderRadius: radius.pill,
    backgroundColor: overlays.onImage,
    alignItems: "center",
    justifyContent: "center",
    ...shadow.card,
  },
  closeText: { ...glyph.md, color: colors.ink, marginTop: -spacing.xxs },
  heart: {
    position: "absolute",
    zIndex: 6, // über der Inhalts-ScrollView
    top: spacing.md,
    // links neben dem Schließen-Button, mit einer Lücke sm
    right: spacing.md + sizes.sheetButton + spacing.sm,
    width: sizes.sheetButton,
    height: sizes.sheetButton,
    borderRadius: radius.pill,
    backgroundColor: overlays.onImage,
    alignItems: "center",
    justifyContent: "center",
    ...shadow.card,
  },
  heartIcon: { ...glyph.md, color: colors.muted },
  heartActive: { color: colors.accent },
  share: {
    position: "absolute",
    zIndex: 6, // über der Inhalts-ScrollView
    top: spacing.md,
    // eine Button-Breite weiter links als das Herz
    right: spacing.md + (sizes.sheetButton + spacing.sm) * 2,
    width: sizes.sheetButton,
    height: sizes.sheetButton,
    borderRadius: radius.pill,
    backgroundColor: overlays.onImage,
    alignItems: "center",
    justifyContent: "center",
    ...shadow.card,
  },
  shareIcon: { ...glyph.md, color: colors.muted },
});
