// Einführung beim ersten Start, auf der echten Oberfläche zum Mitmachen.
import { useCallback, useEffect, useState, type RefObject } from "react";
import { Platform, Pressable, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { REMINDER_CHOICES, type ReminderPref } from "../lib/reminderChoices";
import { canShare } from "../lib/share";
import type { EventTourRefs } from "./EventSheet";
import { EVENT_STEPS, TRY_STEPS, cardPlacement, handleRect, mapHole, onSheet, scrollToReveal, tourSteps, type Rect, type TourStep, type ViewRef } from "../lib/tour";
import { colors, overlays, radius, shadow, sizes, spacing, text } from "../lib/theme";

interface Props {
  wide: boolean;
  hasEvents: boolean;
  mapAreaHeight: number;
  /** Verdeckter Teil des Listen-Blatts, daraus folgt die Lage des Griffs. */
  sheetHiddenPx: number;
  handleRef: RefObject<ViewRef | null>;
  heartRef: RefObject<ViewRef | null>;
  profileRef: RefObject<ViewRef | null>;
  mapRef: RefObject<ViewRef | null>;
  filterRef: RefObject<ViewRef | null>;
  tipsRef: RefObject<ViewRef | null>;
  /** Zurück auf die Übersicht, sonst fehlen nach dem Ausprobieren womöglich die Termine. */
  onMapDone: () => void;
  eventRefs: EventTourRefs;
  hasAbo: boolean;
  /** Ob der Beispieltermin gerade offen ist; `onEventOpen` öffnet und schließt ihn. */
  eventOpen: boolean;
  onEventOpen: (open: boolean) => void;
  /** Wechselt, wenn sich die erste Karte ändert. */
  firstEventId?: number;
  /** Zählt, wie oft die Liste selbst größer gezogen wurde. */
  raisedCount: number;
  savedSize: number;
  onRaise: () => void;
  reminderPref: ReminderPref;
  /** `pref` nur, wenn der Erinnerungs-Schritt bestätigt wurde. */
  onDone: (pref: ReminderPref | null) => void;
}

const WEB = Platform.OS === "web";
const HOLE_PADDING = spacing.xs;

const TEXTS: Record<TourStep, { title: string; body: string }> = {
  karte: {
    title: "Das ist deine Karte",
    body: "Verschieb und zoome sie, ganz Dithmarschen ist drauf. Die Liste zeigt, was du gerade siehst. Mit Standort siehst du dich als Punkt, der Pfeil oben rechts bringt dich zurück.",
  },
  filter: {
    title: "Such dir was aus",
    body: "Mit der Lupe suchst du nach Titel oder Ort und filterst nach Zeitraum, Kirchspiel, Gemeinde und Art.",
  },
  tipps: {
    title: "Unsere Tipps",
    body: "Der Stern zeigt besondere Termine aus ganz Dithmarschen, auch die der nächsten Wochen. Noch einmal antippen, und du siehst wieder alle.",
  },
  liste: {
    title: "Zieh die Liste hoch",
    body: "Wisch den Griff nach oben, dann siehst du mehr Termine. Nach unten ist wieder mehr Platz für die Karte.",
  },
  herz: {
    title: "Merk dir einen Termin",
    body: WEB
      ? "Tippe auf das Herz, dann steht er auf deiner Merkliste."
      : "Tippe auf das Herz. An gemerkte Termine kann die App dich erinnern.",
  },
  teilen: {
    title: "Schick ihn weiter",
    body: "Mit dem Pfeil teilst du den Termin, zum Beispiel mit Freunden oder in eurer Gruppe.",
  },
  kalender: {
    title: "In deinen Kalender",
    body: "Hier trägst du den Termin in deinen eigenen Kalender ein.",
  },
  abo: {
    title: "Alles aus deiner Gemeinde",
    body: "Abonniere alle Termine einer Gemeinde. Neue stehen dann von selbst in deinem Kalender.",
  },
  erinnerung: {
    title: "Wann sollen wir dich erinnern?",
    body: "Das gilt für alle gemerkten Termine. Ändern kannst du es jederzeit hier oben beim Herz. Dort findest du auch diesen Rundgang wieder.",
  },
  merkliste: {
    title: "Hier findest du sie wieder",
    body: "Das Herz oben rechts öffnet deine Merkliste.",
  },
};

function measure(ref: RefObject<ViewRef | null>): Promise<Rect | null> {
  return new Promise((resolve) => {
    if (!ref.current) return resolve(null);
    ref.current.measureInWindow((x, y, width, height) => resolve(width > 0 ? { x, y, width, height } : null));
  });
}

/** Abo-Link im Termin; auf kleinen Bildschirmen erst in den sichtbaren Teil scrollen. */
async function measureAbo(refs: EventTourRefs): Promise<Rect | null> {
  const [link, footer] = await Promise.all([measure(refs.abo), measure(refs.calendar)]);
  if (!link || !footer) return null;
  const footerTop = footer.y - spacing.lg;
  const by = scrollToReveal(link, footerTop);
  if (by === 0) return link;
  refs.scroll.current?.scrollTo({ y: by, animated: false });
  await new Promise((r) => setTimeout(r, 80));
  const moved = await measure(refs.abo);
  return moved && scrollToReveal(moved, footerTop) < 1 ? moved : null;
}

export default function Tour(props: Props) {
  const { wide, hasEvents, mapAreaHeight, sheetHiddenPx, handleRef, heartRef, profileRef, firstEventId } = props;
  const { mapRef, filterRef, tipsRef, onMapDone } = props;
  const insets = useSafeAreaInsets();
  const { eventRefs, hasAbo, eventOpen, onEventOpen } = props;
  const { raisedCount, savedSize, onRaise, reminderPref, onDone } = props;
  // Einmal festgelegt, damit „1 von 9“ unterwegs nicht springt.
  const [steps] = useState(() => tourSteps({ wide, web: WEB, hasEvents, canShare: canShare(), hasAbo }));
  const [index, setIndex] = useState(0);
  const [pref, setPref] = useState(reminderPref);
  const [root, setRoot] = useState<Rect | null>(null);
  const [hole, setHole] = useState<Rect | null>(null);
  const [rootRef] = useState<RefObject<ViewRef | null>>(() => ({ current: null }));
  const step = steps[index];
  const last = index === steps.length - 1;

  const next = useCallback(() => setIndex((i) => Math.min(i + 1, steps.length - 1)), [steps.length]);
  const skip = useCallback(() => onDone(null), [onDone]);

  const inEvent = EVENT_STEPS.includes(step);
  useEffect(() => onEventOpen(inEvent), [inEvent, onEventOpen]);

  useEffect(() => {
    if (!root || inEvent !== eventOpen) return;
    let alive = true;
    const size = { width: root.width, height: root.height };
    const handle = handleRect(size, mapAreaHeight, sheetHiddenPx);
    const locate = async (): Promise<Rect | null> => {
      if (step === "liste") return handle;
      const findTarget = () => {
        if (step === "karte") return measure(mapRef);
        if (step === "filter") return measure(filterRef);
        if (step === "tipps") return measure(tipsRef);
        if (step === "abo") return measureAbo(eventRefs);
        if (step === "teilen") return measure(eventRefs.share);
        if (step === "kalender") return measure(eventRefs.calendar);
        return measure(step === "herz" ? heartRef : profileRef);
      };
      const [base, target] = await Promise.all([measure(rootRef), findTarget()]);
      if (!base || !target) return null;
      const local = { ...target, x: target.x - base.x, y: target.y - base.y };
      if (step === "karte" && !wide) {
        const bar = await measure(filterRef);
        return bar ? mapHole(local, bar.y - base.y + bar.height + spacing.sm, handle.y) : null;
      }
      if (step !== "herz" || wide) return local;
      const grip = await measure(handleRef);
      return grip ? onSheet(local, { ...grip, y: grip.y - base.y }, handle) : null;
    };
    locate().then((r) => {
      if (alive) setHole(r);
    });
    return () => {
      alive = false;
    };
  }, [step, root, mapAreaHeight, sheetHiddenPx, firstEventId, wide, inEvent, eventOpen, eventRefs, mapRef, filterRef, tipsRef, rootRef, handleRef, heartRef, profileRef]);

  // Wer es selbst ausprobiert, kommt ohne „Weiter“ zum nächsten Schritt.
  const [raisedAtStart] = useState(raisedCount);
  const [savedAtStart] = useState(savedSize);
  const done = (step === "liste" && raisedCount > raisedAtStart) || (step === "herz" && savedSize > savedAtStart);
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(next, 700);
    return () => clearTimeout(t);
  }, [done, next]);

  // Im Browser schließt Escape wie bei jedem Dialog.
  useEffect(() => {
    if (!WEB || typeof window === "undefined") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") skip();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [skip]);

  const advance = () => {
    if (last) return onDone(step === "erinnerung" ? pref : null);
    if (step === "karte") onMapDone();
    if (step === "liste") onRaise();
    next();
  };

  const pad = step === "liste" || step === "karte" ? 0 : HOLE_PADDING;
  const h = hole && {
    x: hole.x - pad,
    y: hole.y - pad,
    width: hole.width + 2 * pad,
    height: hole.height + 2 * pad,
  };
  const cardWidth = root ? Math.min(440, root.width - 2 * spacing.lg) : 0;
  const t = TEXTS[step];
  const place = () => {
    if (!root || !h) return { left: spacing.lg, top: (root?.height ?? 0) / 3 };
    const beside = cardPlacement(h, root, cardWidth, step === "liste" ? 48 : spacing.md);
    // Die Karte füllt fast den Bildschirm, daneben ist kein Platz.
    return step === "karte" ? { left: beside.left, bottom: spacing.lg + insets.bottom } : beside;
  };

  return (
    <View
      ref={(v) => {
        rootRef.current = v;
      }}
      style={styles.root}
      pointerEvents="box-none"
      collapsable={false}
      onLayout={(e) => setRoot(e.nativeEvent.layout)}
      accessibilityViewIsModal
      {...({ role: "dialog", "aria-label": "Einführung" } as object)}
    >
      {h && root ? (
        <>
          <Shade style={{ top: 0, left: 0, right: 0, height: Math.max(0, h.y) }} />
          <Shade style={{ top: h.y + h.height, left: 0, right: 0, bottom: 0 }} />
          <Shade style={{ top: h.y, left: 0, width: Math.max(0, h.x), height: h.height }} />
          <Shade style={{ top: h.y, left: h.x + h.width, right: 0, height: h.height }} />
          {!TRY_STEPS.includes(step) ? <View style={[styles.block, { top: h.y, left: h.x, width: h.width, height: h.height }]} onStartShouldSetResponder={() => true} /> : null}
          <View
            pointerEvents="none"
            style={[styles.ring, { top: h.y, left: h.x, width: h.width, height: h.height }]}
          />
          {step === "liste" ? <UpArrow top={h.y - 30} /> : null}
        </>
      ) : (
        <Shade style={styles.fill} />
      )}

      {root ? (
        <View
          style={[
            styles.card,
            { width: cardWidth },
            place(),
          ]}
        >
          <Text style={styles.kicker}>{`So geht’s · ${index + 1} von ${steps.length}`}</Text>
          <Text style={styles.title} accessibilityRole="header" accessibilityLiveRegion="polite">
            {t.title}
          </Text>
          <Text style={styles.body}>{t.body}</Text>

          {step === "erinnerung" ? (
            <>
              <View style={styles.choices}>
                {REMINDER_CHOICES.map(([val, label]) => (
                  <TouchableOpacity
                    key={val}
                    style={[styles.choice, pref === val && styles.choiceActive]}
                    onPress={() => setPref(val)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: pref === val }}
                  >
                    <Text style={[styles.choiceText, pref === val && styles.choiceTextActive]}>{label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              {pref === "off" ? null : (
                <Text style={styles.note}>Erlaube danach die Mitteilungen, sonst kommt keine Erinnerung an.</Text>
              )}
            </>
          ) : null}

          <View style={styles.actions}>
            {last ? (
              <View />
            ) : (
              <Pressable onPress={skip} accessibilityRole="button" hitSlop={12} style={styles.skip}>
                <Text style={styles.skipText}>Überspringen</Text>
              </Pressable>
            )}
            <Pressable onPress={advance} accessibilityRole="button" style={styles.cta}>
              <Text style={styles.ctaText}>{last ? "Los geht’s" : "Weiter"}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** Abgedunkelte Fläche, die Berührungen schluckt. */
function Shade({ style }: { style: object }) {
  return <View style={[styles.shade, style]} onStartShouldSetResponder={() => true} />;
}

/** Wippender Pfeil über dem Griff; steht still, wenn Bewegung reduziert ist. */
function UpArrow({ top }: { top: number }) {
  const still = useReducedMotion();
  const y = useSharedValue(0);
  useEffect(() => {
    if (!still) y.value = withRepeat(withTiming(-10, { duration: 600 }), -1, true);
  }, [still, y]);
  const anim = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return (
    <Animated.View pointerEvents="none" style={[styles.arrowBox, { top }, anim]}>
      <View style={styles.arrow} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 1100 },
  fill: { top: 0, left: 0, right: 0, bottom: 0 },
  shade: { position: "absolute", backgroundColor: overlays.backdrop },
  block: { position: "absolute" },
  ring: { position: "absolute", borderWidth: 2, borderColor: colors.accent },
  arrowBox: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  arrow: {
    width: 16,
    height: 16,
    marginTop: spacing.sm,
    borderTopWidth: 3,
    borderLeftWidth: 3,
    borderColor: colors.onColor,
    transform: [{ rotate: "45deg" }],
  },
  card: {
    position: "absolute",
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    ...shadow.sheet,
  },
  kicker: { ...text.eyebrow, color: colors.primary },
  title: { ...text.heading, color: colors.ink, marginTop: spacing.xxs },
  body: { ...text.body, color: colors.muted, marginTop: spacing.xs },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.md },
  choice: {
    flexGrow: 1,
    flexBasis: "40%",
    minHeight: sizes.sheetButton,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  choiceActive: { backgroundColor: colors.surfaceMuted, borderColor: colors.primary, borderWidth: 2 },
  choiceText: { ...text.bodyMedium, color: colors.muted },
  choiceTextActive: { color: colors.ink },
  note: { ...text.label, color: colors.muted, marginTop: spacing.sm },
  actions: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: spacing.lg },
  skip: { paddingVertical: spacing.sm },
  skipText: { ...text.bodyMedium, color: colors.muted },
  cta: {
    backgroundColor: colors.primary,
    minHeight: sizes.sheetButton,
    justifyContent: "center",
    paddingHorizontal: spacing.xl,
    borderRadius: radius.md,
  },
  ctaText: { ...text.bodyStrong, color: colors.onColor },
});
