import { useEffect, useState, type RefObject } from "react";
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
import { GestureDetector, LegacyScrollView as ScrollView } from "react-native-gesture-handler";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { displayTitle, eventParishes, parishesLabel, type EventFeature, imageCreditLine } from "@moinkark/shared";
import { addToCalendarUrl, googleCalendarUrl, subscribableParish, subscribeUrl, usesGoogleCalendar, type CalendarPlatform } from "../lib/calendar";
import { addEventNatively } from "../lib/nativeCalendar";
import { descriptionSegments, needsFullView, withoutTitleLine } from "../lib/description";
import { formatEventTime } from "../lib/filters";
import { openInMaps } from "../lib/maps";
import { canShare, shareEvent } from "../lib/share";
import { placeholderFor } from "../lib/placeholders";
import { useAbend } from "../lib/abend";
import type { MapsApp } from "../lib/store";
import { useSwipeClose } from "../lib/swipeClose";
import BarIcon from "./BarIcon";
import Description from "./Description";
import DescriptionModal from "./DescriptionModal";
import { badgeColorForCategory, colors, overlays, radius, shadow, sizes, spacing, text } from "../lib/theme";
import { track, trackTermin } from "../lib/analytics";
import type { ViewRef } from "../lib/tour";

/** Ziele der Einführung im Termin. */
export interface EventTourRefs {
  share: RefObject<ViewRef | null>;
  calendar: RefObject<ViewRef | null>;
  abo: RefObject<ViewRef | null>;
  /** Beginn des festen unteren Teils, darüber scrollt der Termin. */
  bottom: RefObject<ViewRef | null>;
  scroll: RefObject<{ scrollTo: (o: { y: number; animated: boolean }) => void } | null>;
}

interface Props {
  feature: EventFeature | null;
  onClose: () => void;
  mapsApp: MapsApp;
  isSaved: boolean;
  onToggleSave: (id: number) => void;
  tourRefs: EventTourRefs;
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
const IS_ANDROID = Platform.OS === "android";
// Darunter wären die Knöpfe auf dem Bild nicht mehr ganz zu sehen.
const HERO_MIN_HEIGHT = 84;
/** Ab so vielen Zeichen steht der Titel kleiner, sonst füllt er auf kleinen Handys das halbe Blatt. */
const LONG_TITLE = 50;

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

export default function EventSheet({ feature, onClose, mapsApp, isSaved, onToggleSave, tourRefs }: Props) {
  const insets = useSafeAreaInsets();
  const { height: winH } = useWindowDimensions();
  const abend = useAbend();
  const [descFor, setDescFor] = useState<number | null>(null);
  // Feste Höhe, nur so scrollt die ScrollView zuverlässig bis zum Maps-Button.
  const sheetHeight = Math.min(winH * 0.88, winH - insets.top - spacing.xl);

  // An der ID statt am Objekt, sonst wirkt nach einem Refetch jedes Event neu und der Text springt.
  const featureId = feature?.properties.id ?? null;
  const { headGesture, bodyGesture, scrollRef, onScroll, sheetAnim } = useSwipeClose(featureId, onClose, sheetHeight);
  useEffect(() => {
    // Sonst beginnt ein direkt gewähltes Event mittendrin.
    if (featureId !== null) scrollRef.current?.scrollTo({ y: 0, animated: false });
    tourRefs.scroll.current = scrollRef.current;
  }, [featureId, scrollRef, tourRefs]);

  if (!feature) return null;
  const p = feature.properties;
  const cat = p.categories[0]?.title;
  const badgeColor = badgeColorForCategory(cat);
  const time = formatEventTime(p.startUtc, p.endUtc, p.allDay, p.showEndtime);
  const descParts = withoutTitleLine(descriptionSegments(p.summary, p.descriptionHtml), [p.title, displayTitle(p)]);
  const desc = descParts.map((part) => part.text).join("");
  const long = needsFullView(desc);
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
  const aboGemeinde = subscribableParish(p);
  const googleKalender = usesGoogleCalendar(CAL_PLATFORM, USER_AGENT);

  // Angaben zum Termin; sie haben Vorrang vor Bild und Beschreibung.
  const facts = (
    <View>
      {/* Kopfsektion (Titel, Badges, Meta). */}
      <View style={styles.content}>
          <Text style={styles.time}>{time}</Text>
          {/* Ungekürzt: Manche Gemeinden nennen den Ort nur im Titel. */}
          <Text style={[styles.title, title.length > LONG_TITLE && styles.titleLong]}>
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
            {p.locationName ? <Meta label="Ort" value={p.locationName} /> : null}
            {address ? <Meta label="Adresse" value={address} /> : null}
            {p.contributor ? <Meta label="Mitwirkung" value={p.contributor} /> : null}
          {price ? <Meta label="Eintritt" value={price} highlight /> : null}
        </View>

        {aboGemeinde ? (
          <TouchableOpacity
            ref={tourRefs.abo}
            style={styles.aboLink}
            onPress={() => {
              openCalendar(subscribeUrl(aboGemeinde, CAL_PLATFORM, USER_AGENT), googleKalender);
              track("kalender", { art: "abo" });
              trackTermin("abo-angetippt", { gemeinde: aboGemeinde });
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
    <>
    <View style={styles.backdrop}>
      {/* Geschwister statt Hülle: Ein Pressable um die ScrollView fängt auf leeren Stellen das Scrollen ab. */}
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} importantForAccessibility="no" />
      <Animated.View style={[styles.sheet, { height: sheetHeight }, sheetAnim]}>
        <View style={styles.flex}>
          {/* Merken (Herz) */}
          {/* Herz und Schließen sind 36 pt groß; 6 pt Zuschlag rundum → 48 pt Tippziel. */}
          <TouchableOpacity
            style={styles.heart}
            onPress={() => onToggleSave(p.id)}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={isSaved ? "Nicht mehr merken" : "Merken"}
          >
            <BarIcon name={isSaved ? "heart" : "heart-outline"} size={sizes.icon.md} color={isSaved ? colors.accent : colors.ink} />
          </TouchableOpacity>

          {/* Teilen: links neben dem Herz. Auch im Browser — dort nutzt
              react-native-web `navigator.share` (alle mobilen Browser und
              Safari können das) und fällt sonst auf die Zwischenablage zurück.
              Der Knopf war hier anfangs pauschal ausgeblendet; das war falsch,
              denn gerade auf dem Handy im Browser will man teilen. */}
          {!canShare() ? null : (
            <TouchableOpacity
              ref={tourRefs.share}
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
              <BarIcon name="share-social-outline" size={sizes.icon.md} color={colors.ink} />
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={styles.close}
            onPress={onClose}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Schließen"
          >
            <BarIcon name="close" size={sizes.icon.md} color={colors.ink} />
          </TouchableOpacity>

          {/* Bild außerhalb der ScrollView: Es schrumpft zuerst, damit alle Angaben zu sehen sind. */}
          <GestureDetector gesture={headGesture}>
            <View collapsable={false} style={styles.hero}>
              <Image
                source={
                  p.image?.url ? { uri: p.image.url } : placeholderFor(p.id, p.parish, p.city, "wide", abend)
                }
                style={styles.heroImage}
                resizeMode="cover"
              />
              <View style={styles.grabber} pointerEvents="none" />
            </View>
          </GestureDetector>
          {credit ? <Text style={styles.credit} numberOfLines={1}>{credit}</Text> : null}
          {/* Auf Android behinderte die Geste über dem Inhalt das Scrollen; dort schließt nur das Bild. */}
          <GestureDetector gesture={bodyGesture.enabled(!IS_ANDROID)}>
            <ScrollView
              ref={scrollRef}
              onScroll={onScroll}
              scrollEventThrottle={16}
              style={styles.scroll}
              showsVerticalScrollIndicator
            >
              {facts}
              {desc && !long ? (
                <View style={styles.descArea}>
                  <View style={styles.descDivider} />
                  <Description parts={descParts} />
                </View>
              ) : null}
            </ScrollView>
          </GestureDetector>

          {/* Kalender und Karte, fix unten. */}
          <View ref={tourRefs.bottom} collapsable={false} style={[styles.footer, { paddingBottom: spacing.lg + insets.bottom }]}>
            {long ? (
              <TouchableOpacity
                style={styles.descButton}
                activeOpacity={0.7}
                onPress={() => setDescFor(p.id)}
                accessibilityRole="button"
              >
                <Text style={styles.descButtonText}>Beschreibung lesen</Text>
              </TouchableOpacity>
            ) : null}
            <View style={styles.footerRow}>
            <TouchableOpacity
              ref={tourRefs.calendar}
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
          </View>
        </View>
      </Animated.View>
    </View>
    {descFor === p.id ? (
      <DescriptionModal title={title} parts={descParts} onClose={() => setDescFor(null)} />
    ) : null}
    </>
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
  scroll: { flexGrow: 0, flexShrink: 1 },
  descArea: { paddingHorizontal: spacing.xl, paddingBottom: spacing.md },
  descButton: {
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.md,
    paddingVertical: spacing.md,
    alignItems: "center",
  },
  descButtonText: { ...text.bodyStrong, color: colors.primary },
  // Web-Hinweis unter den Meta-Angaben, sobald das Event gemerkt ist.
  savedNote: {
    marginTop: spacing.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceMuted,
  },
  savedNoteText: { ...text.label, color: colors.muted },
  descDivider: {
    height: 1,
    backgroundColor: colors.border,
    marginBottom: spacing.md,
  },
  footer: {
    marginTop: "auto",
    gap: spacing.md,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  hero: {
    width: "100%",
    height: sizes.heroHeight,
    minHeight: HERO_MIN_HEIGHT,
    flexShrink: 1000, // gibt vor den Angaben nach
    overflow: "hidden",
    // Bild selbst auf die obere Sheet-Rundung clippen (Web-Subpixel-Glitch vermeiden)
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
  },
  heroImage: { width: "100%", height: "100%" },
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
  titleLong: { ...text.heading },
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
  footerRow: { flexDirection: "row", gap: spacing.md },
  mapButton: {
    flex: 1,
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
  aboLink: { marginTop: spacing.xs, minHeight: 44, justifyContent: "center" },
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
});
