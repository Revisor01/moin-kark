// Wischgeste „nach unten schließt“ für alle Blätter der App.
import { useCallback, useEffect, useRef } from "react";
import { Gesture } from "react-native-gesture-handler";
import { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { closesOnRelease } from "./swipeRule";

/** `openKey` wechselt bei jedem Öffnen, `null` heißt geschlossen; `distance` schiebt das Blatt ganz hinaus. */
export function useSwipeClose(openKey: string | number | null, onClose: () => void, distance: number) {
  const translateY = useSharedValue(0);
  // Als any: LegacyScrollView und LegacyFlatList haben keinen gemeinsamen Ref-Typ.
  const scrollRef = useRef<any>(null);
  // Shared Values, weil die Gesten auf dem UI-Thread laufen.
  const atTop = useSharedValue(true);
  const armed = useSharedValue(true);

  const pan = (onlyAtTop: boolean) =>
    Gesture.Pan()
      // Erst bei klarer Vertikalbewegung, damit Tipps nicht als Wischen gelten.
      .activeOffsetY(12)
      .failOffsetY(-12)
      .onStart(() => {
        // Wer aus der Mitte nach oben scrollt, will nicht schließen.
        armed.value = !onlyAtTop || atTop.value;
      })
      .onUpdate((e) => {
        if (armed.value) translateY.value = Math.max(0, e.translationY);
      })
      .onEnd((e) => {
        if (armed.value && closesOnRelease(e.translationY, e.velocityY)) {
          translateY.value = withTiming(distance, { duration: 180 }, () => runOnJS(onClose)());
        } else {
          translateY.value = withTiming(0, { duration: 150 });
        }
      });

  // Erst beim nächsten Öffnen zurücksetzen, sonst blitzt das Blatt beim Schließen auf.
  useEffect(() => {
    if (openKey === null) return;
    translateY.value = 0;
    atTop.value = true;
  }, [openKey, translateY, atTop]);

  const onScroll = useCallback(
    (e: { nativeEvent: { contentOffset: { y: number } } }) => {
      atTop.value = e.nativeEvent.contentOffset.y <= 0;
    },
    [atTop]
  );

  return {
    /** Für Griff und Kopfzeile: schließt immer. */
    headGesture: pan(false),
    /** Für den scrollbaren Inhalt: schließt nur, wenn er beim Ansetzen ganz oben steht. */
    bodyGesture: pan(true).simultaneousWithExternalGesture(scrollRef),
    scrollRef,
    onScroll,
    sheetAnim: useAnimatedStyle(() => ({ transform: [{ translateY: translateY.value }] })),
  };
}
