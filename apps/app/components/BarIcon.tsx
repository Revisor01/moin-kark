// Symbole für Knöpfe, weil Schriftzeichen wie ♡ auf jedem Gerät anders aussehen; im Browser ersetzt BarIcon.web.tsx die Symbolschrift durch eingebettete Grafiken.
import { Ionicons } from "@expo/vector-icons";

export type BarIconName = "search" | "star" | "navigate" | "heart" | "heart-outline" | "close" | "share-social-outline";

export interface BarIconProps {
  name: BarIconName;
  size: number;
  color: string;
}

export default function BarIcon({ name, size, color }: BarIconProps) {
  return <Ionicons name={name} size={size} color={color} />;
}
