import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  ActivityIndicator,
  BackHandler,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useURL } from "expo-linking";
import { useLocalSearchParams } from "expo-router";
import { KIRCHSPIELE, displayTitle, eventParishes } from "@moinkark/shared";
import BarIcon from "../components/BarIcon";
import EventMap from "../components/EventMap";
import EventList from "../components/EventList";
import EventSheet, { type EventTourRefs } from "../components/EventSheet";
import { subscribableParish } from "../lib/calendar";
import FilterBar from "../components/FilterBar";
import FilterChips from "../components/FilterChips";
import FilterSheet from "../components/FilterSheet";
import ProfileSheet from "../components/ProfileSheet";
import DraggableListSheet from "../components/DraggableListSheet";
import Tour from "../components/Tour";
import { useCategories, useEvents } from "../lib/hooks/useEvents";
import { useLocation } from "../lib/hooks/useLocation";
import { useSavedSync } from "../lib/hooks/useSavedSync";
import { useMapsApp, useReminderPref, useSavedEvents } from "../lib/store";
import { eventIdFromUrl } from "../lib/share";
import { addressFor, pageTitleFor } from "../lib/webAddress";
import { shouldShowOnboarding } from "../lib/onboardingGate";
import { useReviewAsk } from "../lib/reviewAsk";
import { track, trackScreen, trackTermin } from "../lib/analytics";
import { staleNoticeText } from "../lib/staleNotice";
import { DITHMARSCHEN } from "../lib/mapStyle";
import { CHIP_ROW_HEIGHT, sheetSnapPx } from "../lib/listLayout";
import { filterUsage, openEventUsage, savedEventUsage, searchUsage, type OpenSource } from "../lib/usage";
import {
  cancelForEvent,
  clearLastNotificationTap,
  ensurePermission,
  rescheduleAll,
  scheduleForEvent,
  useLastNotificationTap,
  type ReminderPref,
} from "../lib/reminders";
import { resolveBackPress } from "../lib/backNavigation";
import {
  DEFAULT_FILTERS,
  activeFilters,
  applyFilters,
  categoryTitles,
  areaFocus,
  isInDithmarschen,
  isPast,
  sortByStart,
  type Bounds,
  type Filters,
} from "../lib/filters";
import type { ViewRef } from "../lib/tour";
import { colors, mapColors, radius, sizes, spacing, text } from "../lib/theme";

const WIDE_BREAKPOINT = 900;

const [WEST, SOUTH, EAST, NORTH] = DITHMARSCHEN.bounds;
const MAP_BOUNDS: Bounds = { west: WEST, south: SOUTH, east: EAST, north: NORTH };

/** Erinnerungs-Stufe → Messwert als Tabelle, damit der Typecheck neue Stufen meldet. */
const VORLAUF: Record<ReminderPref, string> = {
  off: "aus",
  evening: "vorabend",
  "2h": "zwei-stunden",
  both: "beides",
};

export default function Home() {
  const { width, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // Vom Listen-Blatt in Ruhestellung verdeckte Höhe der Karte.
  const sheetCover = sheetSnapPx(fontScale, CHIP_ROW_HEIGHT).mid + insets.bottom;
  const isWide = width >= WIDE_BREAKPOINT;

  const { data, dataUpdatedAt, isLoading, isError, refetch, isFetching, staleAt } = useEvents();
  const { data: categories } = useCategories();
  const { location, status: locStatus, request: requestLocation } = useLocation();
  const { mapsApp, setMapsApp } = useMapsApp();
  const { isSaved, toggle: rawToggleSave, saved, removeMany, loaded: savedLoaded } = useSavedEvents();
  const { pref: reminderPref, setPref: setReminderPref, loaded: reminderLoaded } = useReminderPref();

  // Erst nach dem Onboarding fragen, sonst schiebt sich der Systemdialog vor die Erklärung.

  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [bounds, setBounds] = useState<Bounds | null>(null);
  const [flyToken, setFlyToken] = useState(0);
  const [overviewToken, setOverviewToken] = useState(0);
  const [focusBounds, setFocusBounds] = useState<Bounds | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [licensesOpen, setLicensesOpen] = useState(false);
  const [mapAreaHeight, setMapAreaHeight] = useState(0);
  // Unter der Kante geparkter Sheet-Anteil, die Liste braucht ihn als Endabstand.
  const [sheetHiddenPx, setSheetHiddenPx] = useState(0);
  const [didInitialZoom, setDidInitialZoom] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [raisedCount, setRaisedCount] = useState(0);
  const [raiseToken, setRaiseToken] = useState(0);
  // Zählt Wiederholungen aus dem Profil; als key setzt er Liste und Griff auf Anfang.
  const [tourRun, setTourRun] = useState(0);
  const handleRef = useRef<ViewRef>(null);
  const heartRef = useRef<ViewRef>(null);
  const profileRef = useRef<ViewRef>(null);
  const mapRef = useRef<ViewRef>(null);
  const filterRef = useRef<ViewRef>(null);
  const tipsRef = useRef<ViewRef>(null);
  const shareRef = useRef<ViewRef>(null);
  const calendarRef = useRef<ViewRef>(null);
  const aboRef = useRef<ViewRef>(null);
  const eventBottomRef = useRef<ViewRef>(null);
  const eventScrollRef: EventTourRefs["scroll"] = useRef(null);
  const eventTourRefs = useMemo<EventTourRefs>(
    () => ({ share: shareRef, calendar: calendarRef, abo: aboRef, bottom: eventBottomRef, scroll: eventScrollRef }),
    []
  );
  // Getrennt von `selectedId`, damit die Einführung weder Adresse noch Zählung berührt.
  const [tourEventOpen, setTourEventOpen] = useState(false);
  const [onboardingChecked, setOnboardingChecked] = useState(false);

  // Vor dem Effekt der Einführung, weil er den Link kennen muss.
  const incomingUrl = useURL();
  const { event: eventParam } = useLocalSearchParams<{ event?: string }>();
  const hasDeepLink =
    (incomingUrl != null && eventIdFromUrl(incomingUrl) !== null) ||
    (typeof eventParam === "string" && /^\d+$/.test(eventParam));

  // Eigener Merker, damit auch Nutzer der alten Begrüßung die Einführung einmal sehen.
  const ONBOARDING_KEY = "kkd:rundgangGesehen";
  useEffect(() => {
    AsyncStorage.getItem(ONBOARDING_KEY)
      .then((v) => {
        if (shouldShowOnboarding({ seen: !!v, hasDeepLink })) setShowOnboarding(true);
        else requestLocation(); // Kein Onboarding → direkt fragen wie bisher.
      })
      .catch(() => {})
      .finally(() => setOnboardingChecked(true));
  }, [requestLocation, hasDeepLink]);

  // Ohne Seitenaufruf zählt Umami keine Besucher.
  useEffect(() => {
    trackScreen("start");
  }, []);

  const allFeatures = data?.features ?? [];

  // Eine Stelle fürs Öffnen, damit jede Quelle zählt und ein Tipp neben einen Pin nicht.
  const openEvent = useCallback((id: number | null, quelle: OpenSource) => {
    setSelectedId(id);
    const usage = openEventUsage(id, quelle);
    if (usage) track("termin-geoeffnet", usage);
  }, []);
  // Stabil, sonst rendern alle Karten der Liste bei jedem Render neu.
  const openFromList = useCallback((id: number) => openEvent(id, "liste"), [openEvent]);

  // Eine Stelle für jede Filteränderung, damit keine ungezählt bleibt.
  const changeFilters = (patch: Partial<Filters>, reset = false) => {
    const next = { ...filters, ...patch };
    for (const filter of filterUsage(filters, next, reset)) track("filter-genutzt", { filter });
    setFilters(next);
    const focus = areaFocus(allFeatures, filters, next, MAP_BOUNDS);
    if (focus === "overview") setOverviewToken((t) => t + 1);
    else if (focus) setFocusBounds(focus);
  };
  const clearFilters = () =>
    changeFilters({ ...DEFAULT_FILTERS, rangeFrom: undefined, rangeTo: undefined, query: undefined }, true);
  const queryAtOpen = useRef("");
  const openFilters = () => {
    queryAtOpen.current = filters.query ?? "";
    setFiltersOpen(true);
    track("bereich-geoeffnet", { bereich: "filter" });
  };
  const closeFilters = () => {
    if (searchUsage(queryAtOpen.current, filters.query ?? "")) track("filter-genutzt", { filter: "suche" });
    setFiltersOpen(false);
  };

  // useCallback, sonst rendern alle Karten bei jeder Positionsmeldung neu.
  const toggleSave = useCallback(
    async (id: number) => {
      const wasSaved = isSaved(id);
      rawToggleSave(id);
      track("termin-gemerkt", { aktion: wasSaved ? "entfernt" : "gemerkt" });
      const f = allFeatures.find((x) => x.properties.id === id);
      // Das Herz in der Einführung ist eine Übung und träfe immer den ersten Termin der Liste.
      if (!wasSaved && !showOnboarding && f) trackTermin("termin-gemerkt", savedEventUsage(f.properties));
      if (wasSaved) {
        cancelForEvent(id).catch(() => {});
      } else if (reminderPref !== "off" && !showOnboarding) {
        // In der Einführung kommt die Frage nach Mitteilungen erst beim Erinnerungs-Schritt.
        if (f && (await ensurePermission())) scheduleForEvent(f, reminderPref).catch(() => {});
      }
    },
    [isSaved, rawToggleSave, reminderPref, allFeatures, showOnboarding]
  );

  // Erinnerungs-Präferenz ändern → alle gemerkten Events neu planen.
  const onReminderPref = async (p: ReminderPref) => {
    setReminderPref(p);
    track("erinnerung-gesetzt", { vorlauf: VORLAUF[p] });
    if (p !== "off") await ensurePermission();
    rescheduleAll(savedFeatures, p).catch(() => {});
  };

  const tourOpen =
    showOnboarding && savedLoaded && reminderLoaded && !isLoading && !isError && selectedId === null && !filtersOpen && !profileOpen;
  const endTour = async (chosen: ReminderPref | null) => {
    setShowOnboarding(false);
    setTourEventOpen(false);
    AsyncStorage.setItem(ONBOARDING_KEY, "1").catch(() => {});
    // Beim ersten Mal übersprungen, aber schon etwas gemerkt: die Voreinstellung soll trotzdem erinnern.
    const pref = chosen ?? (tourRun === 0 && Platform.OS !== "web" && saved.size > 0 && reminderPref !== "off" ? reminderPref : null);
    if (pref) await onReminderPref(pref).catch(() => {});
    // Erst jetzt nach dem Standort fragen, zwei Systemdialoge zugleich gehen nicht.
    requestLocation();
  };

  // Wie beim ersten Start: ohne Filter, ganze Karte, Liste auf halber Höhe.
  const restartTour = () => {
    setProfileOpen(false);
    clearFilters();
    setOverviewToken((t) => t + 1);
    setRaiseToken(0);
    setTourRun((n) => n + 1);
    setShowOnboarding(true);
  };

  // Außerhalb Dithmarschens auf die Übersicht, sonst filtert der Ausschnitt die Liste auf 0.
  const onJumpToLocation = async () => {
    const loc = location ?? (await requestLocation());
    if (!loc) return;
    if (isInDithmarschen(loc)) setFlyToken((t) => t + 1);
    else setOverviewToken((t) => t + 1);
  };

  // Einmal zum Standort zoomen, nur innerhalb Dithmarschens.
  useEffect(() => {
    if (didInitialZoom || !location) return;
    if (isInDithmarschen(location)) setFlyToken((t) => t + 1);
    setDidInitialZoom(true);
  }, [location, didInitialZoom]);

  // Gemerkte Events gegen frische Daten abgleichen und Erinnerungen nachziehen.
  useSavedSync({
    features: allFeatures,
    meta: data?.meta,
    dataUpdatedAt,
    saved,
    savedLoaded,
    removeMany,
    reminderPref,
    reminderLoaded,
  });

  // useLastNotificationResponse, weil ein Listener die Antwort beim Kaltstart verpasst.
  const lastNotificationResponse = useLastNotificationTap();
  useEffect(() => {
    if (!lastNotificationResponse) return;
    const id = lastNotificationResponse.notification.request.content.data?.eventId;
    if (typeof id === "number") openEvent(id, "mitteilung");
    // Verbraucht, sonst öffnet ein späterer Mount das Event erneut.
    clearLastNotificationTap();
  }, [lastNotificationResponse, openEvent]);

  // ID erst setzen, wenn der Feed den Termin kennt.
  const [pendingEventId, setPendingEventId] = useState<number | null>(null);
  useEffect(() => {
    if (!incomingUrl) return;
    const id = eventIdFromUrl(incomingUrl);
    if (id !== null) setPendingEventId(id);
  }, [incomingUrl]);
  // Universal Links kommen als /event/<id>, da greift useURL nicht.
  useEffect(() => {
    if (typeof eventParam !== "string" || !/^\d+$/.test(eventParam)) return;
    setPendingEventId(Number(eventParam));
  }, [eventParam]);
  useEffect(() => {
    if (pendingEventId === null || allFeatures.length === 0) return;
    const known = allFeatures.some((f) => f.properties.id === pendingEventId);
    // Unbekannte ID still verwerfen.
    if (known) openEvent(pendingEventId, "link");
    setPendingEventId(null);
  }, [pendingEventId, allFeatures, openEvent]);

  // Nur fragen, wenn Karte und Liste frei sichtbar sind; sonst wartet die Bitte.
  useReviewAsk(
    !isLoading &&
      !isError &&
      onboardingChecked &&
      !showOnboarding &&
      selectedId === null &&
      pendingEventId === null &&
      !filtersOpen &&
      !profileOpen
  );

  // Effekt auf allen Plattformen, damit die Hook-Reihenfolge gleich bleibt; nur Android hat die Taste.
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      const target = resolveBackPress({
        tourOpen,
        eventOpen: selectedId !== null,
        filtersOpen,
        profileOpen,
        licensesOpen,
      });
      if (target === "tour") endTour(null);
      else if (target === "event") setSelectedId(null);
      else if (target === "filters") closeFilters();
      else if (target === "licenses") setLicensesOpen(false);
      else if (target === "profile") setProfileOpen(false);
      return target !== null;
    });
    return () => sub.remove();
  }, [selectedId, filtersOpen, profileOpen, licensesOpen, tourOpen, endTour]);

  // Die Liste folgt nur dem sichtbaren Teil über dem Sheet (etwa 0.28 der Höhe).
  const visibleBounds = useMemo<Bounds | null>(() => {
    if (!bounds || isWide) return bounds;
    const span = bounds.north - bounds.south;
    const frac = mapAreaHeight > 0 ? Math.min(0.5, sheetCover / mapAreaHeight) : 0.28;
    return { ...bounds, south: bounds.south + span * frac };
  }, [bounds, isWide, mapAreaHeight, sheetCover]);

  // Minutentakt, sonst zeigte eine lange offene App abgelaufene Termine.
  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    const iv = setInterval(() => setNowTick(Date.now()), 60_000);
    return () => clearInterval(iv);
  }, []);

  // Ohne `location`, sonst filterte jeder GPS-Schritt neu.
  const filtered = useMemo(
    () => sortByStart(applyFilters(allFeatures, filters, { now: new Date(nowTick), bounds: visibleBounds })),
    [allFeatures, filters, visibleBounds, nowTick]
  );

  // Gemerkte Events als Feature-Liste (fürs Profil) — vergangene fliegen sofort raus.
  const savedFeatures = useMemo(
    () =>
      sortByStart(
        allFeatures.filter((f) => saved.has(f.properties.id) && !isPast(f))
      ),
    [allFeatures, saved]
  );

  // Bis die Daten da sind, die rohe Set-Größe.
  const savedCount = allFeatures.length > 0 ? savedFeatures.length : saved.size;


  // Pins folgen nicht dem Ausschnitt, sonst verschwinden sie beim Zoomen.
  const mapFeatures = useMemo(
    () => applyFilters(allFeatures, filters, { now: new Date(nowTick) }),
    [allFeatures, filters, nowTick]
  );

  const categoryOptions = useMemo(() => categoryTitles(categories, allFeatures), [categories, allFeatures]);

  // Nur Kirchspiele zeigen, die auch Events haben.
  const kirchspielOptions = useMemo(() => {
    const present = new Set(allFeatures.map((f) => f.properties.kirchspiel));
    return KIRCHSPIELE.filter((k) => present.has(k));
  }, [allFeatures]);

  // Mehrfach zugeordnete Events bringen alle ihre Gemeinden mit.
  const gemeindeOptions = useMemo(() => {
    if (!filters.kirchspiel) return [];
    const set = new Set<string>();
    for (const f of allFeatures) {
      if (f.properties.kirchspiel === filters.kirchspiel) {
        for (const g of eventParishes(f.properties)) set.add(g);
      }
    }
    return [...set].sort((a, b) => a.localeCompare(b, "de"));
  }, [allFeatures, filters.kirchspiel]);

  const selectedFeature = useMemo(
    () => allFeatures.find((f) => f.properties.id === selectedId) ?? null,
    [allFeatures, selectedId]
  );

  // Möglichst ein Termin mit Abo, damit die Einführung auch das zeigen kann.
  const tourEvent = filtered.find((f) => subscribableParish(f.properties)) ?? filtered[0] ?? null;
  const sheetFeature = tourOpen && tourEventOpen ? tourEvent : selectedFeature;

  // Nur im Browser: replaceState, damit Zurück nicht durch jeden geöffneten Termin führt.
  const selectedTitle = selectedFeature ? displayTitle(selectedFeature.properties) : null;
  // Erst nach der ersten Auswahl, sonst löscht der Start einen geteilten ?event=-Link vor dem Öffnen.
  const addressTouched = useRef(false);
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    if (selectedId !== null) addressTouched.current = true;
    if (!addressTouched.current || (selectedId !== null && !selectedTitle)) return;
    const next = addressFor(window.location.search, selectedId);
    if (next !== window.location.pathname + window.location.search) window.history.replaceState(null, "", next);
    document.title = pageTitleFor(selectedTitle);
  }, [selectedId, selectedTitle]);

  const count = `${filtered.length} ${filtered.length === 1 ? "Veranstaltung" : "Veranstaltungen"}`;
  const active = useMemo(() => activeFilters(filters, categoryOptions), [filters, categoryOptions]);

  const header = (
    <>
    <View style={styles.header}>
      <View style={styles.headerText}>
        <Text style={styles.kicker}>Evangelische Kirche Dithmarschen</Text>
        <Text style={styles.h1}>Kirche. In deiner Nähe.</Text>
        <Text style={styles.sub} numberOfLines={1}>
          {count}
        </Text>
      </View>
      <TouchableOpacity
        ref={profileRef}
        style={styles.profileBtn}
        onPress={() => { setProfileOpen(true); track("bereich-geoeffnet", { bereich: "profil" }); }}
        accessibilityRole="button"
        accessibilityLabel="Profil"
      >
        <BarIcon name="heart" size={sizes.icon.md} color={colors.accent} />
        {savedCount > 0 ? (
          <View style={styles.profileBadge}>
            <Text style={styles.profileBadgeText}>{savedCount}</Text>
          </View>
        ) : null}
      </TouchableOpacity>
    </View>
    {staleAt !== null ? (
      <View style={styles.stale} accessibilityLiveRegion="polite">
        <Text style={styles.staleText}>{staleNoticeText(staleAt, nowTick)}</Text>
      </View>
    ) : null}
    </>
  );

  const profileSheet = (
    <ProfileSheet
      visible={profileOpen}
      licensesOpen={licensesOpen}
      onLicensesOpen={setLicensesOpen}
      onClose={() => setProfileOpen(false)}
      mapsApp={mapsApp}
      onMapsApp={setMapsApp}
      reminderPref={reminderPref}
      onReminderPref={onReminderPref}
      savedFeatures={savedFeatures}
      onSelectEvent={(id) => openEvent(id, "gemerkt")}
      onRestartTour={restartTour}
      onToggleSave={toggleSave}
    />
  );

  const tour = tourOpen && (isWide || mapAreaHeight > 0) ? (
    <Tour
      wide={isWide}
      hasEvents={filtered.length > 0}
      mapAreaHeight={mapAreaHeight}
      sheetHiddenPx={sheetHiddenPx}
      handleRef={handleRef}
      heartRef={heartRef}
      profileRef={profileRef}
      mapRef={mapRef}
      filterRef={filterRef}
      tipsRef={tipsRef}
      onMapDone={() => setOverviewToken((t) => t + 1)}
      eventRefs={eventTourRefs}
      hasAbo={!!tourEvent && !!subscribableParish(tourEvent.properties)}
      eventOpen={tourEventOpen}
      onEventOpen={setTourEventOpen}
      firstEventId={filtered[0]?.properties.id}
      raisedCount={raisedCount}
      savedSize={saved.size}
      onRaise={() => setRaiseToken((t) => t + 1)}
      reminderPref={reminderPref}
      onDone={endTour}
    />
  ) : null;

  if (isLoading) {
    return (
      <View style={[styles.center, { paddingTop: insets.top }]}>
        <ActivityIndicator color={colors.primary} size="large" />
        <Text style={styles.loadingText}>Veranstaltungen werden geladen …</Text>
      </View>
    );
  }

  if (isError) {
    return (
      <View style={[styles.center, { paddingTop: insets.top }]}>
        <Text style={styles.h1}>Nanu …</Text>
        <Text style={styles.errorText}>Die Veranstaltungen konnten nicht geladen werden.</Text>
        <TouchableOpacity style={styles.retry} onPress={() => refetch()} activeOpacity={0.85}>
          <Text style={styles.retryText}>Erneut versuchen</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // Der Standard und „Alle“ schränken nichts weiter ein, deshalb kein Badge dafür.
  const activeCount =
    (filters.date !== DEFAULT_FILTERS.date && filters.date !== "all" ? 1 : 0) +
    (filters.kirchspiel ? 1 : 0) +
    (filters.parish ? 1 : 0) +
    (filters.category ? 1 : 0) +
    (filters.query?.trim() ? 1 : 0);

  const filterBar = (
    <FilterBar
      onOpenFilters={openFilters}
      activeCount={activeCount}
      onJumpToLocation={locStatus !== "denied" ? onJumpToLocation : undefined}
      filterRef={filterRef}
      tipsRef={tipsRef}
      highlightsOnly={filters.highlightsOnly}
      onToggleHighlights={() => changeFilters({ highlightsOnly: !filters.highlightsOnly })}
    />
  );

  const filterChips = <FilterChips active={active} onClear={changeFilters} />;

  const filterSheet = (
    <FilterSheet
      visible={filtersOpen}
      onClose={closeFilters}
      date={filters.date}
      onDate={(d) => changeFilters({ date: d })}
      rangeFrom={filters.rangeFrom}
      rangeTo={filters.rangeTo}
      onRange={(von, bis) => changeFilters({ rangeFrom: von, rangeTo: bis })}
      kirchspiele={kirchspielOptions}
      activeKirchspiel={filters.kirchspiel}
      onKirchspiel={(k) => changeFilters({ kirchspiel: k, parish: null })}
      gemeinden={gemeindeOptions}
      activeGemeinde={filters.parish}
      onGemeinde={(g) => changeFilters({ parish: g })}
      categories={categoryOptions}
      activeCategory={filters.category}
      onCategory={(c) => changeFilters({ category: c })}
      onReset={clearFilters}
      resultCount={filtered.length}
      query={filters.query ?? ""}
      onQuery={(q) => changeFilters({ query: q })}
    />
  );

  const map = (
    <EventMap
      features={mapFeatures}
      // In der Einführung ist die Karte frei, ein Pin würde sie aber abbrechen.
      onSelect={(id) => { if (!tourOpen) openEvent(id, "karte"); }}
      userLocation={location}
      onBoundsChange={setBounds}
      flyToUserToken={flyToken}
      flyToOverviewToken={overviewToken}
      focusBounds={focusBounds}
      coveredBottom={isWide ? 0 : Math.min(sheetCover, mapAreaHeight / 2)}
    />
  );

  if (isWide) {
    return (
      <View style={[styles.root, { paddingTop: insets.top }]}>
        {header}
        {/* Liste links, Karte rechts — die Liste ist der Einstieg, die Karte der
            große Anzeigebereich daneben. */}
        <View style={styles.wideRow}>
          {/* Eigene Ebene aus demselben Grund wie der Kartenbereich unten: Die
              Filterknöpfe tragen Schatten und fingen sonst Touches ab, die
              einem offenen Sheet gelten. */}
          <View style={styles.listPane} collapsable={false}>
            {filterBar}
            {filterChips}
            <EventList key={tourRun} features={filtered} now={nowTick} selectedId={selectedId} onSelect={openFromList} isSaved={isSaved} onToggleSave={toggleSave} bottomInset={insets.bottom} firstHeartRef={heartRef} onRefresh={refetch} refreshing={isFetching} />
          </View>
          <View ref={mapRef} style={styles.mapPane} collapsable={false}>{map}</View>
        </View>
        {filterSheet}
        {profileSheet}
        <EventSheet
          feature={sheetFeature}
          onClose={() => setSelectedId(null)}
          mapsApp={mapsApp}
          isSaved={sheetFeature ? isSaved(sheetFeature.properties.id) : false}
          onToggleSave={toggleSave}
          tourRefs={eventTourRefs}
        />
        {tour}
      </View>
    );
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {header}
      {/* collapsable={false}: Der Kartenbereich bildet eine eigene Ebene. Ohne
          sie hängt React Native seine Kinder nativ an einen Vorfahren weiter
          oben, und das Listen-Sheet lag neben den Sheets für Profil, Filter
          und Termin. Android gibt Touches dort zuerst dem Element mit Schatten
          (elevation), egal was oben gezeichnet ist — wo das Listen-Sheet
          verdeckt darunter lag, ließen sich Profil und Filter nicht scrollen. */}
      <View
        ref={mapRef}
        style={styles.mapArea}
        collapsable={false}
        onLayout={(e) => setMapAreaHeight(e.nativeEvent.layout.height)}
      >
        {map}
        {/* Schwebende Steuerleiste ÜBER der Karte (kein eigener Hintergrund) */}
        <View style={styles.floatingBar} pointerEvents="box-none">
          {filterBar}
        </View>
        {mapAreaHeight > 0 ? (
          <DraggableListSheet
            key={tourRun}
            availableHeight={mapAreaHeight}
            bottomInset={insets.bottom}
            onHiddenBottomChange={setSheetHiddenPx}
            onRaised={() => setRaisedCount((n) => n + 1)}
            raiseToken={raiseToken}
            handleRef={handleRef}
            above={active.length > 0 ? CHIP_ROW_HEIGHT : 0}
          >
            {filterChips}
            {/* Endabstand = Safe Area + verdeckter Sheet-Anteil: als Scroll-Inhalt,
                nicht als Container-Padding — sonst sind die letzten Einträge
                nicht erreichbar. */}
            <EventList features={filtered} now={nowTick} selectedId={selectedId} onSelect={openFromList} isSaved={isSaved} onToggleSave={toggleSave} bottomInset={insets.bottom + sheetHiddenPx} firstHeartRef={heartRef} inSheet />
          </DraggableListSheet>
        ) : null}
      </View>
      {filterSheet}
      {profileSheet}
      <EventSheet
        feature={sheetFeature}
        onClose={() => setSelectedId(null)}
        mapsApp={mapsApp}
        isSaved={sheetFeature ? isSaved(sheetFeature.properties.id) : false}
        onToggleSave={toggleSave}
        tourRefs={eventTourRefs}
      />
      {tour}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  wideRow: { flex: 1, flexDirection: "row" },
  mapPane: { flex: 1.4, backgroundColor: mapColors.water },
  listPane: {
    flex: 1,
    maxWidth: 460,
    // Trennlinie rechts — die Liste steht links, die Karte daneben.
    borderRightWidth: 1,
    borderRightColor: colors.border,
    backgroundColor: colors.background,
  },
  mapArea: { flex: 1, backgroundColor: mapColors.water },
  floatingBar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
  },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
    backgroundColor: colors.background,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerText: { flex: 1 },
  stale: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surfaceMuted,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  staleText: { ...text.label, color: colors.muted },
  profileBtn: {
    width: 42,
    height: 42,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
    marginTop: spacing.xxs,
  },
  profileBadge: {
    position: "absolute",
    top: -spacing.xs,
    right: -spacing.xs,
    minWidth: sizes.badge,
    height: sizes.badge,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xs,
    borderWidth: 2,
    borderColor: colors.background,
  },
  profileBadgeText: { ...text.captionStrong, color: colors.onColor },
  kicker: { ...text.eyebrow, color: colors.primary },
  h1: { ...text.display, color: colors.ink, marginTop: spacing.xxs },
  sub: { ...text.label, color: colors.muted, marginTop: spacing.xxs },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
    backgroundColor: colors.background,
    padding: spacing.xl,
  },
  loadingText: { ...text.body, color: colors.muted },
  errorText: {
    ...text.body,
    color: colors.muted,
    textAlign: "center",
    maxWidth: 300,
  },
  retry: {
    marginTop: spacing.sm,
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
  },
  retryText: { ...text.bodyStrong, color: colors.onColor },
});
