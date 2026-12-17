import type { ReminderPref } from "./reminders";

export type { ReminderPref };

/** Auswahl im Profil und in der Einführung. */
export const REMINDER_CHOICES: [ReminderPref, string][] = [
  ["evening", "Vorabend"],
  ["2h", "2 Std vorher"],
  ["both", "Beides"],
  ["off", "Aus"],
];
