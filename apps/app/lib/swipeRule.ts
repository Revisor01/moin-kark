/** Weit genug gezogen oder kräftig nach unten geworfen. */
export function closesOnRelease(translationY: number, velocityY: number): boolean {
  "worklet";
  return translationY > 120 || (translationY > 0 && velocityY > 800);
}
