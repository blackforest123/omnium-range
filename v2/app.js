(() => {
  const Physics = window.OmniumPhysics;
  const Api = window.OmniumApi;

  const STORAGE_CFG = 'omnium_range_v2_config';
  const STORAGE_PROFILES = 'omnium_range_v2_profiles';
  const STORAGE_LOGS = 'omnium_range_v2_ridelogs';
  const STORAGE_PLACES = 'omnium_range_v2_places';
  const STORAGE_TOURS = 'omnium_range_v2_tours';
  const STORAGE_THEME = 'omnium_range_v2_theme';

  // Optional donation/support URL (e.g. 'https://ko-fi.com/...' or 'https://paypal.me/...')
  const SUPPORT_URL = '';
  // Optional Impressum (§ 5 DDG) for public/donation releases: ['Max Mustermann', 'Musterstr. 1, 12345 Ort', 'kontakt@beispiel.de']
  const IMPRINT_LINES = [];

  const DEFAULT_QUICK_TOURS = [
    {
      id: 'tour_munich',
      name: 'München → Tegernsee',
      start: { label: 'München, Marienplatz', lat: 48.1372, lon: 11.5755 },
      end: { label: 'Tegernsee, Rathausplatz', lat: 47.7099, lon: 11.7568 },
      profile: 'safety',
      roundTrip: false,
      builtin: true,
    },
    {
      id: 'tour_freiburg',
      name: 'Freiburg → Titisee',
      start: { label: 'Freiburg im Breisgau, Hauptbahnhof', lat: 47.9977, lon: 7.8419 },
      end: { label: 'Titisee-Neustadt, Titisee', lat: 47.9016, lon: 8.1544 },
      profile: 'safety',
      roundTrip: false,
      builtin: true,
    },
    {
      id: 'tour_berlin',
      name: 'Berlin → Potsdam',
      start: { label: 'Berlin, Alexanderplatz', lat: 52.5219, lon: 13.4132 },
      end: { label: 'Potsdam, Schloss Sanssouci', lat: 52.4042, lon: 13.0385 },
      profile: 'safety',
      roundTrip: false,
      builtin: true,
    },
  ];

  const PROFILE_LABELS = {
    safety: 'Radwege & Ruhig',
    trekking: 'Allround',
    gravel: 'Gravel & Wald',
    lowtraffic: 'Wenig Verkehr',
    flat: 'Flach / Fluss',
    mtb: 'MTB / Trail',
  };

  const TIRE_SHORT = {
    mtb_knobby: 'Stollen',
    cargo_allround: 'Big Ben',
    urban_fast: 'Urban',
    gravel_wet: 'Schotter',
  };

  const DEFAULT_CONFIG = {
    assistMode: 'tour',
    humanPowerW: 145,
    riderKg: 80,
    bikeKg: 26.5,
    cargoKg: 5,
    tirePreset: 'mtb_knobby',
    aeroPreset: 'empty',
    stopGoPreset: 'mixed',
    batteryWh: 720,
    dualBattery: false,
    chargerAmps: 5,
    startSocPct: 100,
    reserveSocPct: 15,
    maxControllerAmps: 14,
    cutoffKmh: 25,
    calibrationPct: 0,
    useLearnedCalibration: true,
    learnedCalibrationPct: 0,
    autoWeather: true,
    windSpeedKmh: 8,
    windDirectionDeg: 240,
    temperatureC: 15,
    routeProfile: 'safety',
    roundTrip: false,
    activeProfileId: 'omnium_alltag',
  };

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJson(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch {}
  }

  function initConfig() {
    const existingV2 = loadJson(STORAGE_CFG, null);
    const merged = existingV2
      ? { ...DEFAULT_CONFIG, ...existingV2 }
      : { ...DEFAULT_CONFIG, ...loadJson('omnium_range_config_v1', {}) };
    if (merged.routeProfile === 'fastbike') merged.routeProfile = 'lowtraffic';
    if (!PROFILE_LABELS[merged.routeProfile]) merged.routeProfile = 'safety';
    return merged;
  }

  function initQuickTours() {
    const saved = loadJson(STORAGE_TOURS, null);
    if (Array.isArray(saved)) return saved;
    return DEFAULT_QUICK_TOURS.map((t) => ({ ...t, start: { ...t.start }, end: { ...t.end } }));
  }

  const initialTours = initQuickTours();
  const firstTour = initialTours[0] || DEFAULT_QUICK_TOURS[0];

  const state = {
    config: initConfig(),
    customProfiles: loadJson(STORAGE_PROFILES, []),
    rideLogs: loadJson(STORAGE_LOGS, []),
    favoritePlaces: loadJson(STORAGE_PLACES, []),
    quickTours: initialTours,
    themeChoice: localStorage.getItem(STORAGE_THEME) || 'auto',
    learningStats: null,
    start: { ...firstTour.start },
    end: { ...firstTour.end },
    baseCoordinates: null,
    routeSurface: null,
    routeVariants: [],
    activeVariantIdx: 0,
    loadingAlts: false,
    routeSource: null,
    result: null,
    alternative: null,
    pickMode: null,
    searchExpanded: false,
    activeTab: 'map',
    showRangeRing: true,
    layerIdx: 0,
    stopPois: new Map(),
    selectedPois: new Map(),
    loadingRoute: false,
    authMode: 'login',
    cloudUser: null,
    lastSyncTime: null,
    pendingPlaceIcon: '🏠',
    pendingPlaceLoc: null,
    cockpit: {
      active: false,
      ecoMode: false,
      map: null,
      routeLayer: null,
      riderMarker: null,
      watchId: null,
      wakeLock: null,
      follow: true,
      voice: true,
      liveSocPct: 100,
      lastPos: null,
      lastSpeedKmh: 0,
      maneuvers: [],
      lastSpokenKey: null,
    },
  };

  function refreshLearning() {
    state.learningStats = Physics.computeLearningStats(state.rideLogs);
    state.config.learnedCalibrationPct = state.learningStats.learnedCalibrationPct;
  }
  refreshLearning();

  const el = {
    appViewport: document.getElementById('appViewport'),
    themeColorMeta: document.getElementById('themeColorMeta'),
    quickCargoToggle: document.getElementById('quickCargoToggle'),
    quickCargoLabel: document.getElementById('quickCargoLabel'),
    searchCard: document.getElementById('searchCard'),
    toggleSearchExpandBtn: document.getElementById('toggleSearchExpandBtn'),
    searchExpandChevron: document.getElementById('searchExpandChevron'),
    searchSummaryRoute: document.getElementById('searchSummaryRoute'),
    routeStatusBadge: document.getElementById('routeStatusBadge'),
    searchExpanded: document.getElementById('searchExpanded'),
    searchFavRow: document.getElementById('searchFavRow'),
    openAccountBtn: document.getElementById('openAccountBtn'),
    accountAvatarText: document.getElementById('accountAvatarText'),
    accountSyncDot: document.getElementById('accountSyncDot'),
    openMenuBtn: document.getElementById('openMenuBtn'),
    errorBanner: document.getElementById('errorBanner'),

    startInput: document.getElementById('startInput'),
    endInput: document.getElementById('endInput'),
    startSuggestions: document.getElementById('startSuggestions'),
    endSuggestions: document.getElementById('endSuggestions'),
    gpsBtn: document.getElementById('gpsBtn'),
    swapBtn: document.getElementById('swapBtn'),
    pickStartBtn: document.getElementById('pickStartBtn'),
    pickEndBtn: document.getElementById('pickEndBtn'),
    demoRouteSelect: document.getElementById('demoRouteSelect'),
    quickSaveTourBtn: document.getElementById('quickSaveTourBtn'),
    calcRouteBtn: document.getElementById('calcRouteBtn'),
    calcBtnText: document.getElementById('calcBtnText'),

    roundTripChip: document.getElementById('roundTripChip'),
    headerDualBtn: document.getElementById('headerDualBtn'),
    headerDualLabel: document.getElementById('headerDualLabel'),
    routeProfileSelect: document.getElementById('routeProfileSelect'),
    loadAltsChip: document.getElementById('loadAltsChip'),
    loadAltsLabel: document.getElementById('loadAltsLabel'),
    floatingFavChips: document.getElementById('floatingFavChips'),
    rampBadge: document.getElementById('rampBadge'),
    mapPickHint: document.getElementById('mapPickHint'),

    cycleLayerBtn: document.getElementById('cycleLayerBtn'),
    toggleRangeRingBtn: document.getElementById('toggleRangeRingBtn'),
    fitBoundsBtn: document.getElementById('fitBoundsBtn'),
    themeFabBtn: document.getElementById('themeFabBtn'),
    themeFabIcon: document.getElementById('themeFabIcon'),

    bottomSheet: document.getElementById('bottomSheet'),
    bsScrollBody: document.getElementById('bsScrollBody'),
    openCockpitTopBtn: document.getElementById('openCockpitTopBtn'),

    cargoImpactPill: document.getElementById('cargoImpactPill'),
    segmentedBatteryBar: document.getElementById('segmentedBatteryBar'),
    kpiRemWh: document.getElementById('kpiRemWh'),
    kpiDuration: document.getElementById('kpiDuration'),
    kpiDurationSub: document.getElementById('kpiDurationSub'),
    kpiBatteryCard: document.getElementById('kpiBatteryCard'),
    kpiSoc: document.getElementById('kpiSoc'),
    kpiSocSub: document.getElementById('kpiSocSub'),
    kpiDist: document.getElementById('kpiDist'),
    kpiElevSub: document.getElementById('kpiElevSub'),
    kpiWhKm: document.getElementById('kpiWhKm'),
    kpiPowerSub: document.getElementById('kpiPowerSub'),
    roundTripSplitBadge: document.getElementById('roundTripSplitBadge'),

    routeAltsCard: document.getElementById('routeAltsCard'),
    routeAltsProfileLabel: document.getElementById('routeAltsProfileLabel'),
    routeAltsList: document.getElementById('routeAltsList'),

    surfaceCard: document.getElementById('surfaceCard'),
    surfaceQuietBadge: document.getElementById('surfaceQuietBadge'),
    sbarPaved: document.getElementById('sbarPaved'),
    sbarCobble: document.getElementById('sbarCobble'),
    sbarGravel: document.getElementById('sbarGravel'),
    surfaceLegend: document.getElementById('surfaceLegend'),

    recommendationBanner: document.getElementById('recommendationBanner'),
    humanPowerSlider: document.getElementById('humanPowerSlider'),
    humanPowerVal: document.getElementById('humanPowerVal'),
    eqContextLabel: document.getElementById('eqContextLabel'),
    eqTotalW: document.getElementById('eqTotalW'),
    eqMotorW: document.getElementById('eqMotorW'),
    eqHumanW: document.getElementById('eqHumanW'),
    eqRouteAvg: document.getElementById('eqRouteAvg'),
    powerBarMotor: document.getElementById('powerBarMotor'),
    powerBarHuman: document.getElementById('powerBarHuman'),
    mixBreakdownNote: document.getElementById('mixBreakdownNote'),

    openLearnBtn: document.getElementById('openLearnBtn'),
    learnBtnSub: document.getElementById('learnBtnSub'),

    stopsCard: document.getElementById('stopsCard'),
    stopsList: document.getElementById('stopsList'),
    stopsCountBadge: document.getElementById('stopsCountBadge'),

    profileChart: document.getElementById('profileChart'),
    chartWrap: document.getElementById('chartWrap'),
    readoutKm: document.getElementById('readoutKm'),
    readoutElev: document.getElementById('readoutElev'),
    readoutGrade: document.getElementById('readoutGrade'),
    readoutSoc: document.getElementById('readoutSoc'),

    // Account Sheet
    accountSheet: document.getElementById('accountSheet'),
    cloudStateBadge: document.getElementById('cloudStateBadge'),
    authLoggedOutView: document.getElementById('authLoggedOutView'),
    authLoggedInView: document.getElementById('authLoggedInView'),
    authNameGroup: document.getElementById('authNameGroup'),
    authNameInput: document.getElementById('authNameInput'),
    authEmailInput: document.getElementById('authEmailInput'),
    authPassInput: document.getElementById('authPassInput'),
    authErrorBox: document.getElementById('authErrorBox'),
    authInfoBox: document.getElementById('authInfoBox'),
    authSubmitBtn: document.getElementById('authSubmitBtn'),
    authResetBtn: document.getElementById('authResetBtn'),
    authGoogleBtn: document.getElementById('authGoogleBtn'),
    accountBigAvatar: document.getElementById('accountBigAvatar'),
    accountUserName: document.getElementById('accountUserName'),
    accountUserEmail: document.getElementById('accountUserEmail'),
    cloudSyncStatusText: document.getElementById('cloudSyncStatusText'),
    syncPlacesCount: document.getElementById('syncPlacesCount'),
    syncToursCount: document.getElementById('syncToursCount'),
    syncRidesCount: document.getElementById('syncRidesCount'),
    syncNowBtn: document.getElementById('syncNowBtn'),
    authSignOutBtn: document.getElementById('authSignOutBtn'),

    // Places & Tours Pane
    placesList: document.getElementById('placesList'),
    newPlaceNameInput: document.getElementById('newPlaceNameInput'),
    newPlaceAddrInput: document.getElementById('newPlaceAddrInput'),
    newPlaceSuggestions: document.getElementById('newPlaceSuggestions'),
    placeUseGpsBtn: document.getElementById('placeUseGpsBtn'),
    placeUseDestBtn: document.getElementById('placeUseDestBtn'),
    savePlaceBtn: document.getElementById('savePlaceBtn'),
    saveTourPreview: document.getElementById('saveTourPreview'),
    newTourNameInput: document.getElementById('newTourNameInput'),
    saveCurrentTourBtn: document.getElementById('saveCurrentTourBtn'),
    resetDefaultToursBtn: document.getElementById('resetDefaultToursBtn'),
    toursList: document.getElementById('toursList'),

    // Bike & Battery inputs
    profilesRow: document.getElementById('profilesRow'),
    saveProfileBtn: document.getElementById('saveProfileBtn'),
    systemWeightBadge: document.getElementById('systemWeightBadge'),
    riderKgSlider: document.getElementById('riderKgSlider'),
    riderKgVal: document.getElementById('riderKgVal'),
    cargoKgSlider: document.getElementById('cargoKgSlider'),
    cargoKgVal: document.getElementById('cargoKgVal'),
    bikeKgSlider: document.getElementById('bikeKgSlider'),
    bikeKgVal: document.getElementById('bikeKgVal'),

    batterySummaryBadge: document.getElementById('batterySummaryBadge'),
    singleWhText: document.getElementById('singleWhText'),
    dualBatteryToggle: document.getElementById('dualBatteryToggle'),
    startSocSlider: document.getElementById('startSocSlider'),
    startSocVal: document.getElementById('startSocVal'),
    batteryWhSlider: document.getElementById('batteryWhSlider'),
    batteryWhVal: document.getElementById('batteryWhVal'),
    reserveSlider: document.getElementById('reserveSlider'),
    reserveVal: document.getElementById('reserveVal'),

    autoWeatherToggle: document.getElementById('autoWeatherToggle'),
    weatherSummaryText: document.getElementById('weatherSummaryText'),
    windSlider: document.getElementById('windSlider'),
    windVal: document.getElementById('windVal'),
    tempSlider: document.getElementById('tempSlider'),
    tempVal: document.getElementById('tempVal'),
    controllerAmpsSlider: document.getElementById('controllerAmpsSlider'),
    controllerAmpsVal: document.getElementById('controllerAmpsVal'),
    cutoffSlider: document.getElementById('cutoffSlider'),
    cutoffVal: document.getElementById('cutoffVal'),
    calibrationSlider: document.getElementById('calibrationSlider'),
    calibrationVal: document.getElementById('calibrationVal'),

    // Learning, Menu & About
    learnModal: document.getElementById('learnModal'),
    menuSheet: document.getElementById('menuSheet'),
    aboutSheet: document.getElementById('aboutSheet'),
    supportBox: document.getElementById('supportBox'),
    supportLinkBtn: document.getElementById('supportLinkBtn'),
    openAccountMenuBtn: document.getElementById('openAccountMenuBtn'),
    openLearnMenuBtn: document.getElementById('openLearnMenuBtn'),
    openAboutMenuBtn: document.getElementById('openAboutMenuBtn'),
    exportGpxBtn: document.getElementById('exportGpxBtn'),
    openExtMapsMenuBtn: document.getElementById('openExtMapsMenuBtn'),
    learnFactorVal: document.getElementById('learnFactorVal'),
    learnCountVal: document.getElementById('learnCountVal'),
    learnMaeVal: document.getElementById('learnMaeVal'),
    useLearnedToggle: document.getElementById('useLearnedToggle'),
    learnRoutePreview: document.getElementById('learnRoutePreview'),
    logStartSocInput: document.getElementById('logStartSocInput'),
    logActualEndSocInput: document.getElementById('logActualEndSocInput'),
    logNoteInput: document.getElementById('logNoteInput'),
    saveRideLogBtn: document.getElementById('saveRideLogBtn'),
    rideLogList: document.getElementById('rideLogList'),
    exportBackupBtn: document.getElementById('exportBackupBtn'),
    importBackupInput: document.getElementById('importBackupInput'),

    // Cockpit + OLED Eco-Tacho
    cockpitOverlay: document.getElementById('cockpitOverlay'),
    cockpitMapWrap: document.getElementById('cockpitMapWrap'),
    cockpitEcoView: document.getElementById('cockpitEcoView'),
    cockpitEcoBtn: document.getElementById('cockpitEcoBtn'),
    ecoShowMapBtn: document.getElementById('ecoShowMapBtn'),
    ecoSpeedBig: document.getElementById('ecoSpeedBig'),
    ecoSocHero: document.getElementById('ecoSocHero'),
    ecoGoalSocBig: document.getElementById('ecoGoalSocBig'),
    ecoRemLine: document.getElementById('ecoRemLine'),
    closeCockpitBtn: document.getElementById('closeCockpitBtn'),
    cockpitArrow: document.getElementById('cockpitArrow'),
    cockpitDistNext: document.getElementById('cockpitDistNext'),
    cockpitInstruction: document.getElementById('cockpitInstruction'),
    cockpitVoiceBtn: document.getElementById('cockpitVoiceBtn'),
    cockpitWakePill: document.getElementById('cockpitWakePill'),
    cockpitFollowBtn: document.getElementById('cockpitFollowBtn'),
    cockpitExtMapsBtn: document.getElementById('cockpitExtMapsBtn'),
    cockpitStatusToast: document.getElementById('cockpitStatusToast'),
    ckpiSpeed: document.getElementById('ckpiSpeed'),
    ckpiRemKm: document.getElementById('ckpiRemKm'),
    ckpiRemElev: document.getElementById('ckpiRemElev'),
    ckpiEta: document.getElementById('ckpiEta'),
    ckpiRemMin: document.getElementById('ckpiRemMin'),
    ckpiSocBox: document.getElementById('ckpiSocBox'),
    ckpiGoalSoc: document.getElementById('ckpiGoalSoc'),
    ckpiGoalNote: document.getElementById('ckpiGoalNote'),
    liveSocMinusBtn: document.getElementById('liveSocMinusBtn'),
    liveSocPlusBtn: document.getElementById('liveSocPlusBtn'),
    liveSocVal: document.getElementById('liveSocVal'),
    cockpitFinishLearnBtn: document.getElementById('cockpitFinishLearnBtn'),
  };

  function fmtDuration(minutes) {
    const m = Math.max(0, Math.round(minutes));
    const h = Math.floor(m / 60);
    const rem = m % 60;
    return h === 0 ? `${rem} min` : `${h} h ${String(rem).padStart(2, '0')} min`;
  }

  function fmtDe(num, digits = 1) {
    return Number(num).toLocaleString('de-DE', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
  }

  let snackTimer = null;
  function showSnackbar(msg, durationMs = 3600) {
    clearTimeout(snackTimer);
    if (!msg) {
      el.errorBanner.classList.add('hidden');
      el.errorBanner.textContent = '';
      return;
    }
    el.errorBanner.textContent = msg;
    el.errorBanner.classList.remove('hidden');
    if (durationMs > 0) {
      snackTimer = setTimeout(() => el.errorBanner.classList.add('hidden'), durationMs);
    }
  }

  // --- Expandable Floating Google Search Bar ---
  function setSearchExpanded(open) {
    state.searchExpanded = open;
    el.searchCard.classList.toggle('is-expanded', open);
    el.searchExpanded.classList.toggle('hidden', !open);
    el.toggleSearchExpandBtn.setAttribute('aria-expanded', String(open));
    if (open) {
      setTimeout(() => el.endInput.focus(), 50);
    }
  }

  el.toggleSearchExpandBtn.addEventListener('click', () => setSearchExpanded(!state.searchExpanded));
  el.searchExpandChevron.addEventListener('click', () => setSearchExpanded(!state.searchExpanded));

  // --- 4-Tab Editorial Bottom Dock Navigation ---
  function setActiveTab(tab) {
    const valid = ['map', 'battery', 'routes', 'bike'].includes(tab) ? tab : 'map';
    state.activeTab = valid;
    el.appViewport.dataset.activeTab = valid;
    document.querySelectorAll('[data-dock-tab]').forEach((b) => {
      const isAct = b.dataset.dockTab === valid;
      b.classList.toggle('active', isAct);
      if (isAct) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    if (valid === 'map') {
      setTimeout(() => map.invalidateSize(), 60);
    } else if (valid === 'routes') {
      const sShort = state.start.label.split(',')[0];
      const eShort = state.end.label.split(',')[0];
      const prof = PROFILE_LABELS[state.config.routeProfile] || '';
      el.saveTourPreview.textContent = `${sShort} ${state.config.roundTrip ? '⇄' : '→'} ${eShort} · ${prof}`;
      if (!el.newTourNameInput.value.trim()) {
        el.newTourNameInput.placeholder = `${sShort} → ${eShort}`;
      }
      el.bsScrollBody.scrollTop = 0;
    } else {
      el.bsScrollBody.scrollTop = 0;
    }
  }

  // Compatibility helper for calls that previously snapped the sheet
  function setSheetSnap(snap) {
    if (snap === 'peek') setActiveTab('map');
    else setActiveTab('battery');
  }

  document.querySelectorAll('[data-dock-tab]').forEach((btn) => {
    btn.addEventListener('click', () => setActiveTab(btn.dataset.dockTab));
  });

  // Top Bar Quick Profile Toggle: Alltag (5 kg) <-> Cargo Load (+25 kg)
  el.quickCargoToggle.addEventListener('click', () => {
    const isHeavy = state.config.cargoKg >= 15;
    if (isHeavy) {
      state.config.cargoKg = 5;
      state.config.aeroPreset = 'empty';
      state.config.activeProfileId = 'omnium_alltag';
      showSnackbar('Profil: Alltag (5 kg · Rack leer)', 2000);
    } else {
      state.config.cargoKg = 25;
      state.config.aeroPreset = 'normal';
      state.config.activeProfileId = 'omnium_einkauf';
      showSnackbar('Profil: Cargo-Last (+25 kg · Beladen)', 2000);
    }
    onConfigChange(false);
  });

  // --- Overlay Modals ---
  function openModal(id) {
    const target = document.getElementById(id);
    if (target) target.classList.remove('hidden');
  }

  function closeAllModals() {
    document.querySelectorAll('.modal-backdrop').forEach((s) => s.classList.add('hidden'));
  }

  document.querySelectorAll('[data-open-sheet]').forEach((btn) => {
    btn.addEventListener('click', () => openModal(btn.dataset.openSheet));
  });
  document.querySelectorAll('[data-close-sheet]').forEach((btn) => {
    btn.addEventListener('click', closeAllModals);
  });
  document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) backdrop.classList.add('hidden');
    });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeAllModals();
      setSearchExpanded(false);
    }
  });

  el.openMenuBtn.addEventListener('click', () => openModal('menuSheet'));
  el.openLearnMenuBtn.addEventListener('click', () => { closeAllModals(); openLearningModal(); });

  // --- Editorial Topographic Leaflet Map (OpenTopoMap / CyclOSM / OSM) ---
  const map = L.map('map', { zoomControl: false, attributionControl: true }).setView([47.92, 11.66], 10);

  const mapLayers = [
    {
      name: 'Topo (Höhenlinien)',
      layer: L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
        maxZoom: 17,
        subdomains: 'abc',
        referrerPolicy: 'no-referrer-when-downgrade',
        attribution: '&copy; OpenTopoMap · OSM',
      }),
    },
    {
      name: 'Radkarte (CyclOSM)',
      layer: L.tileLayer('https://{s}.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png', {
        maxZoom: 20,
        subdomains: 'abc',
        referrerPolicy: 'no-referrer-when-downgrade',
        attribution: '&copy; CyclOSM · OSM',
      }),
    },
    {
      name: 'Standard (OSM)',
      layer: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        referrerPolicy: 'no-referrer-when-downgrade',
        attribution: '&copy; OSM',
      }),
    },
  ];
  mapLayers[0].layer.addTo(map);

  el.cycleLayerBtn.addEventListener('click', () => {
    map.removeLayer(mapLayers[state.layerIdx].layer);
    state.layerIdx = (state.layerIdx + 1) % mapLayers.length;
    mapLayers[state.layerIdx].layer.addTo(map);
    showSnackbar(`Kartenstil: ${mapLayers[state.layerIdx].name}`, 2000);
  });

  const rangeRingGroup = L.layerGroup().addTo(map);
  const routeLayerGroup = L.layerGroup().addTo(map);
  const markersLayerGroup = L.layerGroup().addTo(map);
  const stopLayerGroup = L.layerGroup().addTo(map);
  let scrubMarker = null;

  el.toggleRangeRingBtn.addEventListener('click', () => {
    state.showRangeRing = !state.showRangeRing;
    el.toggleRangeRingBtn.classList.toggle('active', state.showRangeRing);
    el.toggleRangeRingBtn.setAttribute('aria-pressed', String(state.showRangeRing));
    renderMap(false);
    showSnackbar(state.showRangeRing ? 'Reichweitenring eingeblendet' : 'Reichweitenring ausgeblendet', 1800);
  });

  function makePinIcon(cls, text) {
    const isDot = cls === 'pin-a';
    return L.divIcon({
      className: '',
      html: `<div class="custom-pin ${cls}"><span>${text}</span></div>`,
      iconSize: isDot ? [22, 22] : [26, 26],
      iconAnchor: isDot ? [11, 11] : [13, 26],
    });
  }

  function makeChargeIcon(num) {
    return L.divIcon({
      className: '',
      html: `<div class="charge-pin" title="Ladestopp ${num}">⚡</div>`,
      iconSize: [28, 28],
      iconAnchor: [14, 14],
    });
  }

  function makePoiIcon(category) {
    const isCafe = category === 'cafe';
    return L.divIcon({
      className: '',
      html: `<div class="poi-pin ${isCafe ? 'cafe' : ''}">${isCafe ? '☕' : '🔌'}</div>`,
      iconSize: [22, 22],
      iconAnchor: [11, 11],
    });
  }

  function setScrubMarker(lat, lon) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
    if (!scrubMarker) {
      scrubMarker = L.marker([lat, lon], {
        zIndexOffset: 1000,
        icon: L.divIcon({ className: '', html: '<div class="scrub-pin"></div>', iconSize: [15, 15], iconAnchor: [8, 8] }),
      }).addTo(map);
    } else {
      scrubMarker.setLatLng([lat, lon]);
    }
  }

  function fitRouteSmart() {
    if (!state.baseCoordinates || state.baseCoordinates.length < 2) return;
    const bounds = L.latLngBounds(state.baseCoordinates.map((c) => [c[1], c[0]]));
    map.fitBounds(bounds, {
      paddingTopLeft: [26, 98],
      paddingBottomRight: [56, 62],
    });
  }

  map.on('click', async (ev) => {
    if (!state.pickMode) {
      if (state.searchExpanded) setSearchExpanded(false);
      return;
    }
    const { lat, lng } = ev.latlng;
    const mode = state.pickMode;
    setPickMode(null);

    let label = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
    try {
      const d = await Api.reverseGeocode(lat, lng);
      if (d.label) label = d.label;
    } catch {}

    if (mode === 'start') {
      state.start = { label, lat, lon: lng };
      el.startInput.value = label;
    } else {
      state.end = { label, lat, lon: lng };
      el.endInput.value = label;
    }
    setSearchExpanded(false);
    fetchAndSimulateRoute();
  });

  function setPickMode(mode) {
    state.pickMode = mode;
    el.pickStartBtn.classList.toggle('active', mode === 'start');
    el.pickEndBtn.classList.toggle('active', mode === 'end');
    if (mode) {
      setSearchExpanded(false);
      setSheetSnap('peek');
      el.mapPickHint.textContent = mode === 'start' ? 'Tippe für Start (A)' : 'Tippe für Ziel (B)';
      el.mapPickHint.classList.remove('hidden');
      map.getContainer().style.cursor = 'crosshair';
    } else {
      el.mapPickHint.classList.add('hidden');
      map.getContainer().style.cursor = '';
    }
  }

  // --- Profiles ---
  function renderProfiles() {
    const all = [...Physics.DEFAULT_PROFILES, ...state.customProfiles];
    el.profilesRow.innerHTML = '';
    for (const p of all) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `profile-chip ${state.config.activeProfileId === p.id ? 'active' : ''}`;
      chip.innerHTML = `<span>${p.name}</span>${p.builtin ? '' : '<span class="profile-del" title="Löschen">✕</span>'}`;
      chip.addEventListener('click', (e) => {
        if (e.target.classList.contains('profile-del')) {
          e.stopPropagation();
          state.customProfiles = state.customProfiles.filter((cp) => cp.id !== p.id);
          saveJson(STORAGE_PROFILES, state.customProfiles);
          if (state.config.activeProfileId === p.id) state.config.activeProfileId = null;
          renderProfiles();
          scheduleCloudSync();
          return;
        }
        state.config = { ...state.config, ...p.patch, activeProfileId: p.id };
        onConfigChange(false);
      });
      el.profilesRow.appendChild(chip);
    }
  }

  el.saveProfileBtn.addEventListener('click', () => {
    const name = window.prompt('Name für dein Bike-/Setup-Profil:');
    if (!name || !name.trim()) return;
    const id = `custom_${Date.now()}`;
    const c = state.config;
    state.customProfiles.push({
      id,
      name: name.trim().slice(0, 24),
      builtin: false,
      patch: {
        riderKg: c.riderKg, bikeKg: c.bikeKg, cargoKg: c.cargoKg,
        tirePreset: c.tirePreset, aeroPreset: c.aeroPreset, stopGoPreset: c.stopGoPreset,
        batteryWh: c.batteryWh, dualBattery: c.dualBattery, assistMode: c.assistMode,
        maxControllerAmps: c.maxControllerAmps,
      },
    });
    state.config.activeProfileId = id;
    saveJson(STORAGE_PROFILES, state.customProfiles);
    saveJson(STORAGE_CFG, state.config);
    renderProfiles();
    scheduleCloudSync();
  });

  // --- Sync UI ---
  function syncControlsUI() {
    const c = state.config;
    const modeSpec = Physics.ASSIST_MODES[c.assistMode] || Physics.ASSIST_MODES.tour;
    const totalWh = c.batteryWh * (c.dualBattery ? 2 : 1);
    const sysWeight = c.riderKg + c.bikeKg + c.cargoKg + (c.dualBattery ? Physics.BATTERY_PACK_WEIGHT_KG : 0);

    el.startInput.value = state.start.label;
    el.endInput.value = state.end.label;
    const sShort = state.start.label.split(',')[0];
    const eShort = state.end.label.split(',')[0];
    el.searchSummaryRoute.textContent = `${sShort} ${c.roundTrip ? '⇄' : '→'} ${eShort}`;

    el.roundTripChip.setAttribute('aria-pressed', String(Boolean(c.roundTrip)));
    el.routeProfileSelect.value = c.routeProfile;

    document.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('active', b.dataset.mode === c.assistMode));
    document.querySelectorAll('[data-human]').forEach((b) => b.classList.toggle('active', Number(b.dataset.human) === Number(c.humanPowerW)));
    document.querySelectorAll('[data-tire]').forEach((b) => b.classList.toggle('active', b.dataset.tire === c.tirePreset));
    document.querySelectorAll('[data-aero]').forEach((b) => b.classList.toggle('active', b.dataset.aero === c.aeroPreset));
    document.querySelectorAll('[data-stopgo]').forEach((b) => b.classList.toggle('active', b.dataset.stopgo === c.stopGoPreset));
    document.querySelectorAll('[data-charger]').forEach((b) => b.classList.toggle('active', Number(b.dataset.charger) === Number(c.chargerAmps)));

    el.humanPowerSlider.value = c.humanPowerW;
    el.humanPowerVal.textContent = `${c.humanPowerW} W`;

    // Stage power P_gesamt = P_Motor + P_Mensch
    const maxCtrlMechW = c.maxControllerAmps * 48 * 0.80;
    const estMotorW = modeSpec.isDynamic
      ? Math.round(Math.min(c.humanPowerW * Physics.ASSIST_MODES.sport_plus.factor, Physics.ASSIST_MODES.sport_plus.maxMechW, maxCtrlMechW))
      : Math.round(Math.min(c.humanPowerW * modeSpec.factor, modeSpec.maxMechW, maxCtrlMechW));
    el.eqContextLabel.textContent = modeSpec.isDynamic ? '(Auto Peak)' : `(${modeSpec.label})`;
    updatePowerBar(estMotorW, c.humanPowerW, estMotorW + c.humanPowerW);

    const isHeavyCargo = c.cargoKg >= 15;
    el.quickCargoToggle.setAttribute('aria-pressed', String(isHeavyCargo));
    el.quickCargoLabel.textContent = isHeavyCargo ? `Cargo +${c.cargoKg} kg` : 'Alltag';

    const ls = state.learningStats;
    el.learnBtnSub.textContent =
      ls.count === 0 ? '0 Fahrten' : `${ls.count}× (${ls.learnedCalibrationPct > 0 ? '+' : ''}${fmtDe(ls.learnedCalibrationPct, 1)}%)`;

    el.riderKgSlider.value = c.riderKg;
    el.riderKgVal.textContent = `${c.riderKg} kg`;
    el.cargoKgSlider.value = c.cargoKg;
    el.cargoKgVal.textContent = `${c.cargoKg} kg`;
    el.bikeKgSlider.value = c.bikeKg;
    el.bikeKgVal.textContent = `${fmtDe(c.bikeKg, 1)} kg`;
    el.systemWeightBadge.textContent = `${fmtDe(sysWeight, 1)} kg`;

    el.dualBatteryToggle.checked = c.dualBattery;
    el.headerDualBtn.setAttribute('aria-pressed', String(c.dualBattery));
    el.headerDualLabel.textContent = c.dualBattery ? `${totalWh} Dual` : `${totalWh} Wh`;
    el.batterySummaryBadge.textContent = `${totalWh} Wh · ${Math.round(totalWh / 48)} Ah`;
    el.singleWhText.textContent = String(c.batteryWh);

    const t5 = Physics.calculateChargeTimeMinutes(0, 80, c.batteryWh, 5, c.dualBattery);
    const t3 = Physics.calculateChargeTimeMinutes(0, 80, c.batteryWh, 3, c.dualBattery);
    const btn5 = document.querySelector('[data-charger="5"] small');
    const btn3 = document.querySelector('[data-charger="3"] small');
    if (btn5) btn5.textContent = `0→80 % ca. ${fmtDe(t5 / 60, 1)} h`;
    if (btn3) btn3.textContent = `0→80 % ca. ${fmtDe(t3 / 60, 1)} h`;

    el.startSocSlider.value = c.startSocPct;
    el.startSocVal.textContent = `${c.startSocPct} %`;
    el.batteryWhSlider.value = c.batteryWh;
    el.batteryWhVal.textContent = `${c.batteryWh} Wh`;
    el.reserveSlider.value = c.reserveSocPct;
    el.reserveVal.textContent = `${c.reserveSocPct} %`;

    el.autoWeatherToggle.checked = c.autoWeather;
    el.windSlider.value = Math.round(c.windSpeedKmh);
    el.windVal.textContent = `${Math.round(c.windSpeedKmh)} km/h`;
    el.tempSlider.value = Math.round(c.temperatureC);
    el.tempVal.textContent = `${Math.round(c.temperatureC)} °C`;
    el.windSlider.disabled = c.autoWeather;
    el.tempSlider.disabled = c.autoWeather;

    el.controllerAmpsSlider.value = c.maxControllerAmps;
    el.controllerAmpsVal.textContent = `${c.maxControllerAmps} A`;
    el.cutoffSlider.value = c.cutoffKmh;
    el.cutoffVal.textContent = `${c.cutoffKmh} km/h`;
    el.calibrationSlider.value = c.calibrationPct;
    el.calibrationVal.textContent = `${c.calibrationPct > 0 ? '+' : ''}${c.calibrationPct} %`;

    renderProfiles();
  }

  function updatePowerBar(motorW, humanW, totalW) {
    const safeTotal = Math.max(1, totalW);
    const motorPct = Math.round((motorW / safeTotal) * 100);
    el.eqMotorW.textContent = `${Math.round(motorW)} W`;
    el.eqHumanW.textContent = `${Math.round(humanW)} W`;
    el.eqTotalW.textContent = `${Math.round(totalW)} W`;
    el.powerBarMotor.style.width = `${motorPct}%`;
    el.powerBarHuman.style.width = `${100 - motorPct}%`;
  }

  // --- Map Rendering (MONTE 26 Editorial Cartography + Reachable Range Rings) ---
  function renderMap(fitView = false) {
    rangeRingGroup.clearLayers();
    routeLayerGroup.clearLayers();
    markersLayerGroup.clearLayers();
    stopLayerGroup.clearLayers();
    if (!state.result || !state.result.coordinates || state.result.coordinates.length < 2) return;

    const baseCoords = state.baseCoordinates;
    const s = baseCoords[0], e = baseCoords[baseCoords.length - 1];

    // Shaded Reachable-Range Ring in Warmes Ocker (#C48B3F) + Dashed Reserve Boundary (#B55336)
    if (state.showRangeRing && Number.isFinite(state.result.estRangeKm) && state.result.estRangeKm > 1) {
      const roadToAir = 0.72; // Realistic straight-line radius from road range
      const fullRadiusM = Math.max(1500, Math.round(state.result.estRangeKm * roadToAir * 1000));
      const resFrac = Math.max(0.15, 1 - (state.config.reserveSocPct || 15) / 100);
      const reserveRadiusM = Math.max(1000, Math.round(fullRadiusM * resFrac * (state.config.roundTrip ? 0.5 : 1)));

      L.circle([s[1], s[0]], {
        radius: fullRadiusM,
        color: '#C48B3F',
        weight: 1.8,
        opacity: 0.78,
        fillColor: '#C48B3F',
        fillOpacity: 0.11,
        interactive: false,
      }).addTo(rangeRingGroup);

      L.circle([s[1], s[0]], {
        radius: reserveRadiusM,
        color: '#B55336',
        weight: 1.6,
        opacity: 0.72,
        dashArray: '6 6',
        fill: false,
        interactive: false,
      }).addTo(rangeRingGroup);
    }

    // Crisp Naturpapier Casing under Bold Rost-Terrakotta Route Path
    const fullLatLngs = state.result.profilePoints.map((p) => [p.lat, p.lon]);
    L.polyline(fullLatLngs, {
      color: '#F4EFE6',
      weight: 8.2,
      opacity: 0.88,
      lineCap: 'round',
      lineJoin: 'round',
    }).addTo(routeLayerGroup);

    const pts = state.result.profilePoints;
    for (let i = 0; i < pts.length - 1; i++) {
      const p1 = pts[i], p2 = pts[i + 1];
      let color = '#B55336'; // Primary Rost-Terrakotta
      if (p2.gradePct > 7.5) color = '#8C2D19'; // Steep peak crimson-rust
      else if (p2.gradePct > 4) color = '#C48B3F'; // Climb ochre accent
      L.polyline([[p1.lat, p1.lon], [p2.lat, p2.lon]], {
        color,
        weight: 4.8,
        opacity: 0.96,
        lineCap: 'round',
      }).addTo(routeLayerGroup);
    }

    L.marker([s[1], s[0]], { icon: makePinIcon('pin-a', state.result.isRoundTrip ? '⇄' : 'A') })
      .bindPopup(`<strong>Start:</strong> ${state.start.label}`).addTo(markersLayerGroup);
    L.marker([e[1], e[0]], { icon: makePinIcon(state.result.isRoundTrip ? 'pin-turn' : 'pin-b', state.result.isRoundTrip ? '↺' : 'B') })
      .bindPopup(`<strong>${state.result.isRoundTrip ? 'Wendepunkt' : 'Ziel'}:</strong> ${state.end.label}`).addTo(markersLayerGroup);

    renderStopMarkers();
    if (fitView) fitRouteSmart();
  }

  function renderStopMarkers() {
    stopLayerGroup.clearLayers();
    if (!state.result) return;
    for (const stop of state.result.plannedStops) {
      const chosenPoi = state.selectedPois.get(stop.index);
      const lat = chosenPoi ? chosenPoi.lat : stop.lat;
      const lon = chosenPoi ? chosenPoi.lon : stop.lon;
      const title = chosenPoi ? chosenPoi.name : `Ladestopp ${stop.index}`;
      L.marker([lat, lon], { icon: makeChargeIcon(stop.index), zIndexOffset: 600 })
        .bindPopup(`<strong>⚡ ${title}</strong><br/>${stop.arrivalSocPct}% → ${stop.targetSocPct}% · ca. ${fmtDuration(stop.chargeMinutes)}`)
        .addTo(stopLayerGroup);

      const pois = state.stopPois.get(stop.index) || [];
      for (const poi of pois.slice(0, 4)) {
        if (chosenPoi && chosenPoi.id === poi.id) continue;
        L.marker([poi.lat, poi.lon], { icon: makePoiIcon(poi.category) })
          .bindPopup(`<strong>${poi.name}</strong> (${poi.distanceM} m)`).addTo(stopLayerGroup);
      }
    }
  }

  // --- Compact Dual-Layer Elevation & Battery Drain Chart (MONTE 26 Palette) ---
  function renderProfileChart() {
    const svg = el.profileChart;
    const res = state.result;
    if (!res || !res.profilePoints || res.profilePoints.length < 2) { svg.innerHTML = ''; return; }

    const isDark = document.documentElement.dataset.theme === 'dark';
    const cSlate = isDark ? '#9AA8A1' : '#233542';
    const cForest = isDark ? '#87B89B' : '#243B32';
    const cTerra = isDark ? '#D87052' : '#B55336';
    const cOchre = isDark ? '#D9A255' : '#C48B3F';
    const cAxis = isDark ? 'rgba(244,239,230,0.16)' : 'rgba(35,53,66,0.18)';

    const pts = res.profilePoints;
    const W = 640, H = 150, padL = 34, padR = 32, padT = 12, padB = 20;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const maxDist = Math.max(0.1, res.totalDistKm);
    const elevs = pts.map((p) => p.elevM);
    const minElev = Math.min(...elevs), maxElev = Math.max(...elevs);
    const span = Math.max(30, maxElev - minElev);
    const yElevMin = Math.floor((minElev - span * 0.08) / 10) * 10;
    const yElevMax = Math.ceil((maxElev + span * 0.14) / 10) * 10;

    const xOf = (dKm) => padL + (dKm / maxDist) * plotW;
    const yElev = (m) => padT + plotH - ((m - yElevMin) / Math.max(1, yElevMax - yElevMin)) * plotH;
    const ySoc = (pct) => padT + plotH - (Math.max(0, Math.min(100, pct)) / 100) * plotH;

    const elevPathPts = pts.map((p) => `${xOf(p.distKm).toFixed(1)},${yElev(p.elevM).toFixed(1)}`);
    const elevArea = `M ${padL},${padT + plotH} L ${elevPathPts.join(' L ')} L ${(padL + plotW).toFixed(1)},${padT + plotH} Z`;
    const elevLine = `M ${elevPathPts.join(' L ')}`;

    // Highlight steep elevation peaks in Rost-Terrakotta
    let steepPeaksSvg = '';
    for (let i = 0; i < pts.length - 1; i++) {
      if (pts[i + 1].gradePct >= 5.5) {
        steepPeaksSvg += `<line x1="${xOf(pts[i].distKm).toFixed(1)}" y1="${yElev(pts[i].elevM).toFixed(1)}" x2="${xOf(pts[i + 1].distKm).toFixed(1)}" y2="${yElev(pts[i + 1].elevM).toFixed(1)}" stroke="${cTerra}" stroke-width="2.4" stroke-linecap="round" />`;
      }
    }

    const socPath = `M ${pts.map((p) => `${xOf(p.distKm).toFixed(1)},${ySoc(p.socPct).toFixed(1)}`).join(' L ')}`;
    const resY = ySoc(state.config.reserveSocPct);

    let turnaroundSvg = '';
    if (res.isRoundTrip && res.turnaroundDistKm) {
      const tx = xOf(res.turnaroundDistKm).toFixed(1);
      turnaroundSvg = `<line x1="${tx}" y1="${padT}" x2="${tx}" y2="${padT + plotH}" stroke="${cOchre}" stroke-width="1.4" stroke-dasharray="3 3" /><text x="${tx}" y="${padT - 2}" text-anchor="middle" font-size="9.5" font-weight="700" fill="${cOchre}">↺</text>`;
    }

    const stopLines = (res.plannedStops || []).map((s) => {
      const sx = xOf(s.distKm).toFixed(1);
      return `<line x1="${sx}" y1="${padT}" x2="${sx}" y2="${padT + plotH}" stroke="${cOchre}" stroke-width="1.4" stroke-dasharray="4 3" /><circle cx="${sx}" cy="${ySoc(s.arrivalSocPct).toFixed(1)}" r="4.5" fill="${cOchre}" stroke="${cSlate}" stroke-width="1.5" />`;
    }).join('');

    let xTicksSvg = '';
    for (let t = 0; t <= 4; t++) {
      const km = (maxDist * t) / 4;
      xTicksSvg += `<text x="${xOf(km).toFixed(1)}" y="${H - 4}" text-anchor="middle" font-size="9.5" fill="${cSlate}" opacity="0.72">${fmtDe(km, km >= 20 ? 0 : 1)} km</text>`;
    }

    const socStroke = res.needsCharging ? cTerra : cForest;

    svg.innerHTML = `
      <defs>
        <linearGradient id="elevFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${cSlate}" stop-opacity="0.20" />
          <stop offset="100%" stop-color="${cSlate}" stop-opacity="0.02" />
        </linearGradient>
      </defs>
      <line x1="${padL}" y1="${padT + plotH}" x2="${padL + plotW}" y2="${padT + plotH}" stroke="${cAxis}" />
      <path d="${elevArea}" fill="url(#elevFill)" />
      <path d="${elevLine}" fill="none" stroke="${cSlate}" stroke-width="1.3" opacity="0.58" />
      ${steepPeaksSvg}
      <line x1="${padL}" y1="${resY.toFixed(1)}" x2="${padL + plotW}" y2="${resY.toFixed(1)}" stroke="${cTerra}" stroke-width="1.1" stroke-dasharray="4 4" opacity="0.72" />
      <path d="${socPath}" fill="none" stroke="${socStroke}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round" />
      ${turnaroundSvg}
      ${stopLines}
      <text x="${padL - 4}" y="${padT + 4}" text-anchor="end" font-size="9" fill="${cSlate}" opacity="0.72">${Math.round(yElevMax)}m</text>
      <text x="${padL - 4}" y="${padT + plotH}" text-anchor="end" font-size="9" fill="${cSlate}" opacity="0.72">${Math.round(yElevMin)}m</text>
      <text x="${padL + plotW + 4}" y="${padT + 4}" text-anchor="start" font-size="9" fill="${cForest}" font-weight="700">100%</text>
      <text x="${padL + plotW + 4}" y="${padT + plotH}" text-anchor="start" font-size="9" fill="${cTerra}" font-weight="700">0%</text>
      ${xTicksSvg}
      <line id="scrubGuide" x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="${cSlate}" stroke-width="1.2" opacity="0" />
      <circle id="scrubDotSoc" cx="${padL}" cy="${padT}" r="4.5" fill="${cTerra}" stroke="#F4EFE6" stroke-width="2" opacity="0" />
    `;
    updateChartReadout(pts[pts.length - 1], false);
  }

  function updateChartReadout(pt, moveMap = true) {
    if (!pt) return;
    el.readoutKm.textContent = `${fmtDe(pt.distKm, 1)} km`;
    el.readoutElev.textContent = `${Math.round(pt.elevM)} m`;
    el.readoutGrade.textContent = `${pt.gradePct >= 0 ? '+' : ''}${fmtDe(pt.gradePct, 1)}%`;
    el.readoutSoc.textContent = `${Math.max(0, Math.round(pt.socPct))}%`;
    if (moveMap) setScrubMarker(pt.lat, pt.lon);
  }

  function handleChartScrub(clientX) {
    const res = state.result;
    if (!res || !res.profilePoints || res.profilePoints.length < 2) return;
    const rect = el.chartWrap.getBoundingClientRect();
    const relX = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const norm = Math.max(0, Math.min(1, (relX * 640 - 34) / (640 - 66)));
    const targetKm = norm * res.totalDistKm;

    let closest = res.profilePoints[0], bestDiff = Infinity;
    for (const pt of res.profilePoints) {
      const diff = Math.abs(pt.distKm - targetKm);
      if (diff < bestDiff) { bestDiff = diff; closest = pt; }
    }
    const guide = document.getElementById('scrubGuide');
    const dot = document.getElementById('scrubDotSoc');
    if (guide && dot) {
      const x = 34 + (closest.distKm / Math.max(0.1, res.totalDistKm)) * 574;
      const y = 12 + 118 - (Math.max(0, Math.min(100, closest.socPct)) / 100) * 118;
      guide.setAttribute('x1', x.toFixed(1)); guide.setAttribute('x2', x.toFixed(1)); guide.setAttribute('opacity', '0.7');
      dot.setAttribute('cx', x.toFixed(1)); dot.setAttribute('cy', y.toFixed(1)); dot.setAttribute('opacity', '1');
    }
    updateChartReadout(closest, true);
  }

  el.chartWrap.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || e.buttons > 0) handleChartScrub(e.clientX); });
  el.chartWrap.addEventListener('pointerdown', (e) => handleChartScrub(e.clientX));

  // --- Charging Stops ---
  async function loadChargersForStops(stops) {
    if (!stops || stops.length === 0) return;
    await Promise.all(stops.map(async (stop) => {
      const key = `${stop.lat.toFixed(3)},${stop.lon.toFixed(3)}`;
      if (state.stopPois.has(stop.index) && state.stopPois.get(stop.index)._key === key) return;
      try {
        const data = await Api.fetchChargers(stop.lat, stop.lon, 3500);
        const pois = data.pois || [];
        pois._key = key;
        state.stopPois.set(stop.index, pois);
        if (pois.length > 0 && !state.selectedPois.has(stop.index)) {
          state.selectedPois.set(stop.index, pois[0]);
          stop.selectedPoi = pois[0];
        }
      } catch {}
    }));
    renderStopsList();
    renderStopMarkers();
  }

  function renderStopsList() {
    const res = state.result;
    if (!res || !res.needsCharging || res.plannedStops.length === 0) {
      el.stopsCard.classList.add('hidden');
      return;
    }
    el.stopsCard.classList.remove('hidden');
    const n = res.plannedStops.length;
    el.stopsCountBadge.textContent = n === 1 ? '1 Stopp' : `${n} Stopps`;
    el.stopsList.innerHTML = '';

    for (const stop of res.plannedStops) {
      const pois = state.stopPois.get(stop.index);
      const selectedPoi = state.selectedPois.get(stop.index);
      stop.selectedPoi = selectedPoi;

      const card = document.createElement('div');
      card.className = 'stop-item';
      card.innerHTML = `
        <div class="stop-head">
          <span>⚡ Stopp ${stop.index} · km ${fmtDe(stop.distKm, 1)}</span>
          <span>${stop.arrivalSocPct}% → ${stop.targetSocPct}%</span>
        </div>
        <div class="stop-meta-grid">
          <div class="stop-stat"><span>Empfohlen</span><strong>${fmtDuration(stop.chargeMinutes)}</strong></div>
          <div class="stop-stat"><span>80 %</span><strong>${fmtDuration(stop.chargeMinTo80)}</strong></div>
          <div class="stop-stat"><span>100 %</span><strong>${fmtDuration(stop.chargeMinTo100)}</strong></div>
        </div>
      `;

      const poiWrap = document.createElement('div');
      poiWrap.className = 'poi-list';
      if (!pois) {
        poiWrap.innerHTML = `<p class="m3-subtext">Suche Stationen…</p>`;
      } else if (pois.length === 0) {
        poiWrap.innerHTML = `<p class="m3-subtext">Keine Station im 3,5-km-Umkreis.</p>`;
      } else {
        for (const poi of pois.slice(0, 3)) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `poi-btn ${selectedPoi && selectedPoi.id === poi.id ? 'selected' : ''}`;
          const catLabel = poi.category === 'ebike_charger' ? 'E-Bike' : poi.category === 'bike_shop' ? 'Shop' : 'Café';
          btn.innerHTML = `
            <div><span class="poi-name">${poi.name}</span><span class="poi-detail">${poi.distanceM} m</span></div>
            <span class="poi-tag ${poi.category === 'ebike_charger' ? 'charger' : ''}">${catLabel}</span>
          `;
          btn.addEventListener('click', () => {
            state.selectedPois.set(stop.index, poi);
            stop.selectedPoi = poi;
            renderStopsList();
            renderStopMarkers();
            setSheetSnap('peek');
            map.setView([poi.lat, poi.lon], Math.max(map.getZoom(), 14), { animate: true });
          });
          poiWrap.appendChild(btn);
        }
      }
      card.appendChild(poiWrap);
      el.stopsList.appendChild(card);
    }
  }

  function renderSurfaceCard() {
    const s = state.routeSurface;
    if (!s) {
      el.surfaceCard.classList.add('hidden');
      return;
    }
    el.surfaceCard.classList.remove('hidden');
    el.surfaceQuietBadge.textContent = `🛡️ ${s.quietPct}% Radweg/Nebenstraße`;
    el.sbarPaved.style.width = `${s.pavedPct}%`;
    el.sbarCobble.style.width = `${s.cobblePct}%`;
    el.sbarGravel.style.width = `${s.gravelPct}%`;

    const parts = [];
    if (s.pavedPct > 0) parts.push(`<span><i class="sdot sdot-paved"></i>Asphalt ${s.pavedPct}%</span>`);
    if (s.cobblePct > 0) parts.push(`<span><i class="sdot sdot-cobble"></i>Pflaster ${s.cobblePct}%</span>`);
    if (s.gravelPct > 0) parts.push(`<span><i class="sdot sdot-gravel"></i>Schotter/Wald ${s.gravelPct}%</span>`);
    if (s.surfaceCrrDelta > 0.0005 && state.config.tirePreset !== 'gravel_wet') {
      parts.push(`<span>⚙️ Schotter-Rollwid. aktiv</span>`);
    }
    el.surfaceLegend.innerHTML = parts.join('');
  }

  function renderRouteAlternatives() {
    const list = state.routeVariants || [];
    if (list.length <= 1) {
      el.routeAltsCard.classList.add('hidden');
      return;
    }
    el.routeAltsCard.classList.remove('hidden');
    el.routeAltsProfileLabel.textContent = PROFILE_LABELS[state.config.routeProfile] || state.config.routeProfile;
    el.routeAltsList.innerHTML = '';

    list.forEach((v, idx) => {
      const sim = Physics.simulateRoute(v.coordinates, {
        ...state.config,
        surfaceCrrDelta: v.surface ? v.surface.surfaceCrrDelta : 0,
      });
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `alt-route-btn ${idx === state.activeVariantIdx ? 'active' : ''}`;
      const soc = sim ? (sim.needsCharging ? `⚡ ${sim.finalSocPct}%` : `🔋 ${sim.endSocWithoutCharging}%`) : '--';
      const isLow = sim ? sim.needsCharging : false;
      const quietTxt = v.surface ? ` · 🛡️${v.surface.quietPct}%` : '';
      btn.innerHTML = `
        <strong>Route ${idx + 1}</strong>
        <small>${sim ? fmtDe(sim.totalDistKm, 1) : '--'} km · ↗${sim ? sim.totalAscentM : '--'}m</small>
        <small><span class="alt-soc ${isLow ? 'low' : ''}">${soc}</span>${quietTxt}</small>
      `;
      btn.addEventListener('click', () => {
        if (state.activeVariantIdx === idx) return;
        state.activeVariantIdx = idx;
        state.baseCoordinates = v.coordinates;
        state.routeSurface = v.surface || null;
        state.stopPois.clear();
        state.selectedPois.clear();
        runSimulation(true);
      });
      el.routeAltsList.appendChild(btn);
    });
  }

  // --- Simulation ---
  function runSimulation(fitMap = false) {
    if (!state.baseCoordinates || state.baseCoordinates.length < 2) return;
    refreshLearning();
    const simCfg = {
      ...state.config,
      surfaceCrrDelta: state.routeSurface ? state.routeSurface.surfaceCrrDelta : 0,
    };
    const res = Physics.simulateRoute(state.baseCoordinates, simCfg);
    state.result = res;
    state.alternative = Physics.findSmartAlternative(state.baseCoordinates, simCfg, res);

    el.kpiDuration.textContent = fmtDuration(res.rideMinutes);
    el.kpiDurationSub.textContent = res.chargeMinutes > 0
      ? `+${fmtDuration(res.chargeMinutes)} Laden`
      : `${fmtDe(res.avgSpeedKmh, 1)} km/h`;

    const displaySoc = res.needsCharging ? res.finalSocPct : res.endSocWithoutCharging;
    const remWh = Math.max(0, Math.round((Math.max(0, displaySoc) / 100) * res.effectiveCapWh));
    el.kpiRemWh.textContent = `${remWh} Wh`;

    if (res.needsCharging) {
      el.kpiSoc.textContent = `⚡ ${res.finalSocPct}%`;
      el.kpiSocSub.textContent = `Ohne ${res.endSocWithoutCharging}%`;
    } else {
      el.kpiSoc.textContent = `${res.endSocWithoutCharging}%`;
      el.kpiSocSub.textContent = `~${Math.round(res.estRangeKm)} km`;
    }

    const isLow = res.needsCharging;
    const isWarn = !isLow && res.endSocWithoutCharging < state.config.reserveSocPct + 12;
    el.kpiBatteryCard.classList.remove('is-ok', 'is-warn', 'is-low');
    if (isLow) el.kpiBatteryCard.classList.add('is-low');
    else if (isWarn) el.kpiBatteryCard.classList.add('is-warn');
    else el.kpiBatteryCard.classList.add('is-ok');

    // Update 10-cell segmented battery bar (MONTE 26 Logo Style)
    const filledCells = Math.max(0, Math.min(10, Math.round(Math.max(0, displaySoc) / 10)));
    const cells = el.segmentedBatteryBar.querySelectorAll('.bcell');
    cells.forEach((cell, idx) => {
      cell.classList.toggle('filled', idx < filledCells);
      cell.classList.toggle('is-warn', idx < filledCells && isWarn);
      cell.classList.toggle('is-low', idx < filledCells && isLow);
    });

    // Live Cargo-Weight Impact Indicator
    const cargoKg = Number(state.config.cargoKg) || 0;
    if (cargoKg <= 0) {
      el.cargoImpactPill.textContent = 'Leer (0 kg)';
    } else {
      const zeroCargoRes = Physics.simulateRoute(state.baseCoordinates, { ...simCfg, cargoKg: 0, aeroPreset: 'empty' });
      const deltaPct = zeroCargoRes ? Math.max(0, Math.round(zeroCargoRes.endSocWithoutCharging - res.endSocWithoutCharging)) : 0;
      el.cargoImpactPill.textContent = deltaPct > 0 ? `Cargo ${cargoKg} kg · −${deltaPct}%` : `Cargo ${cargoKg} kg`;
    }

    el.kpiDist.textContent = `${fmtDe(res.totalDistKm, 1)} km`;
    el.kpiElevSub.textContent = `↗ ${res.totalAscentM} m`;
    el.kpiWhKm.textContent = `${fmtDe(res.whPerKm, 1)} Wh/km`;
    el.kpiPowerSub.textContent = `${res.avgMotorW}+${res.avgHumanW} W`;
    el.eqRouteAvg.textContent = `Ø Route: ${res.avgMotorW} W Mot + ${res.avgHumanW} W Du = ${res.avgTotalW} W`;

    if (res.isRoundTrip) {
      el.roundTripSplitBadge.textContent = `· −${res.outboundUsedPct}% / −${res.returnUsedPct}%`;
      el.roundTripSplitBadge.classList.remove('hidden');
    } else {
      el.roundTripSplitBadge.classList.add('hidden');
    }

    if (state.config.assistMode === 'mix' && res.mixBreakdown) {
      const m = res.mixBreakdown;
      el.mixBreakdownNote.textContent = `Auto-Mix: ${m.ecoPct}% Eco · ${m.tourPct}% Tour · ${m.sportPct}% Sport/Sport+`;
      el.mixBreakdownNote.classList.remove('hidden');
    } else {
      el.mixBreakdownNote.classList.add('hidden');
    }

    if (res.steepestRamp && res.steepestRamp.gradePct >= 3) {
      el.rampBadge.textContent = `⛰️ ${fmtDe(res.steepestRamp.gradePct, 1)}%`;
      el.rampBadge.className = `m3-chip m3-chip-info ${res.steepestRamp.status}`;
      el.rampBadge.classList.remove('hidden');
    } else {
      el.rampBadge.classList.add('hidden');
    }

    const windText = Math.abs(res.avgHeadwindKmh) < 1.5
      ? 'Windneutral'
      : res.avgHeadwindKmh > 0
      ? `Ø ${fmtDe(res.avgHeadwindKmh, 1)} km/h Gegenwind`
      : `Ø ${fmtDe(Math.abs(res.avgHeadwindKmh), 1)} km/h Rückenwind`;
    const tempNote = res.tempDeratingPct > 0 ? ` · Kälte −${res.tempDeratingPct}%` : '';
    el.weatherSummaryText.textContent = `${Math.round(state.config.temperatureC)} °C · ${Math.round(state.config.windSpeedKmh)} km/h (${windText})${tempNote}`;

    renderRecommendation(res, state.alternative);
    renderSurfaceCard();
    renderRouteAlternatives();

    el.exportGpxBtn.disabled = false;
    el.openCockpitTopBtn.disabled = false;
    const profName = PROFILE_LABELS[state.config.routeProfile] || '';
    el.routeStatusBadge.textContent = `${fmtDe(res.totalDistKm, 1)} km · ↗ ${res.totalAscentM} m · ${profName}`;

    renderMap(fitMap);
    renderProfileChart();
    renderStopsList();
    if (res.needsCharging && res.plannedStops.length > 0) loadChargersForStops(res.plannedStops);
  }

  function renderRecommendation(res, alt) {
    const banner = el.recommendationBanner;
    banner.classList.remove('hidden', 'rec-ok', 'rec-tip', 'rec-charge');
    banner.innerHTML = '';

    if (!res.needsCharging && alt && alt.type === 'mix_savings') {
      banner.classList.add('rec-ok');
      banner.innerHTML = `
        <div class="rec-copy"><strong>Nonstop (${res.endSocWithoutCharging}%)</strong> · Auto spart +${alt.savedSocPct}%</div>
        <button type="button" class="rec-action-btn" id="applyTipBtn">Auto-Mix</button>
      `;
      document.getElementById('applyTipBtn').addEventListener('click', () => { state.config.assistMode = 'mix'; onConfigChange(false); });
      return;
    }

    if (!res.needsCharging) {
      banner.classList.add('rec-ok');
      const remWh = Math.max(0, Math.round((res.endSocWithoutCharging / 100) * res.effectiveCapWh));
      banner.innerHTML = `<div class="rec-copy"><strong>Nonstop erreichbar</strong> · ${res.endSocWithoutCharging}% Rest (${remWh} Wh)</div>`;
      return;
    }

    if (alt && (alt.type === 'auto_mix' || alt.type === 'lower_assist')) {
      banner.classList.add('rec-tip');
      banner.innerHTML = `
        <div class="rec-copy"><strong>Tipp: ${alt.modeLabel}</strong> → nonstop mit ${alt.arrivalSocPct}%</div>
        <button type="button" class="rec-action-btn" id="applyTipBtn">${alt.modeLabel}</button>
      `;
      document.getElementById('applyTipBtn').addEventListener('click', () => { state.config.assistMode = alt.modeId; onConfigChange(false); });
      return;
    }

    if (alt && alt.type === 'dual_battery') {
      banner.classList.add('rec-tip');
      banner.innerHTML = `
        <div class="rec-copy"><strong>Mit Dual-Akku nonstop</strong> (${alt.arrivalSocPct}%)</div>
        <button type="button" class="rec-action-btn" id="applyDualTipBtn">Dual an</button>
      `;
      document.getElementById('applyDualTipBtn').addEventListener('click', () => { state.config.dualBattery = true; onConfigChange(false); });
      return;
    }

    banner.classList.add('rec-charge');
    banner.innerHTML = `<div class="rec-copy"><strong>⚡ ${res.plannedStops.length} Ladestopp</strong> · ${fmtDuration(res.chargeMinutes)} · Ziel ${res.finalSocPct}%</div>`;
  }

  // --- Fetch Route & Weather ---
  async function fetchAndSimulateRoute() {
    if (state.loadingRoute) return;
    state.loadingRoute = true;
    showSnackbar('');
    el.calcRouteBtn.disabled = true;
    el.calcBtnText.textContent = 'Lädt…';
    el.routeStatusBadge.textContent = 'Berechne Route…';
    state.stopPois.clear();
    state.selectedPois.clear();
    state.routeVariants = [];
    state.activeVariantIdx = 0;
    el.routeAltsCard.classList.add('hidden');
    el.loadAltsLabel.textContent = '🔀 Alternativen';

    try {
      const data = await Api.fetchRoute(state.start.lon, state.start.lat, state.end.lon, state.end.lat, state.config.routeProfile, 0);
      if (!data || !Array.isArray(data.coordinates)) throw new Error(data?.error || 'Routing fehlgeschlagen.');
      state.baseCoordinates = data.coordinates;
      state.routeSurface = data.surface || null;
      state.routeVariants = [{ coordinates: data.coordinates, surface: data.surface || null }];
      state.routeSource = data.source === 'brouter' ? 'BRouter' : 'OSRM';

      if (state.config.autoWeather) {
        const mid = data.coordinates[Math.floor(data.coordinates.length / 2)];
        try {
          const wx = await Api.fetchWeather(mid[1], mid[0]);
          if (wx) {
            state.config.temperatureC = wx.temperatureC;
            state.config.windSpeedKmh = wx.windSpeedKmh;
            state.config.windDirectionDeg = wx.windDirectionDeg;
            syncControlsUI();
          }
        } catch {}
      }
      setSearchExpanded(false);
      runSimulation(true);
    } catch (err) {
      showSnackbar(err.message || 'Route konnte nicht geladen werden.', 5000);
      el.routeStatusBadge.textContent = 'Fehler';
    } finally {
      state.loadingRoute = false;
      el.calcRouteBtn.disabled = false;
      el.calcBtnText.textContent = 'Planen';
    }
  }

  async function loadRouteAlternatives() {
    if (state.loadingAlts || !state.baseCoordinates) return;
    if (state.routeVariants.length > 1) {
      setSheetSnap('half');
      el.bsScrollBody.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    state.loadingAlts = true;
    el.loadAltsLabel.textContent = '🔀 Lädt…';
    try {
      const [alt1, alt2] = await Promise.all([
        Api.fetchRoute(state.start.lon, state.start.lat, state.end.lon, state.end.lat, state.config.routeProfile, 1).catch(() => null),
        Api.fetchRoute(state.start.lon, state.start.lat, state.end.lon, state.end.lat, state.config.routeProfile, 2).catch(() => null),
      ]);
      const baseList = [state.routeVariants[0]];
      const isUnique = (cand) => {
        if (!cand || !Array.isArray(cand.coordinates) || cand.coordinates.length < 2) return false;
        const cLen = cand.coordinates.length;
        return !baseList.some((ex) => {
          const eLen = ex.coordinates.length;
          if (Math.abs(cLen - eLen) > 4) return false;
          const midA = cand.coordinates[Math.floor(cLen / 2)];
          const midB = ex.coordinates[Math.floor(eLen / 2)];
          return Math.abs(midA[0] - midB[0]) < 0.0008 && Math.abs(midA[1] - midB[1]) < 0.0008;
        });
      };
      if (isUnique(alt1)) baseList.push({ coordinates: alt1.coordinates, surface: alt1.surface || null });
      if (isUnique(alt2)) baseList.push({ coordinates: alt2.coordinates, surface: alt2.surface || null });

      state.routeVariants = baseList;
      if (baseList.length > 1) {
        el.loadAltsLabel.textContent = `🔀 ${baseList.length} Routen`;
        renderRouteAlternatives();
        setSheetSnap('half');
        el.bsScrollBody.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        el.loadAltsLabel.textContent = '🔀 1 Route';
        showSnackbar('Für diese Strecke gibt es keine sinnvolle Alternative.', 2800);
      }
    } finally {
      state.loadingAlts = false;
    }
  }
  el.loadAltsChip.addEventListener('click', loadRouteAlternatives);

  // --- Learning Modal ---
  function openLearningModal(prefillActualSoc = null) {
    refreshLearning();
    const ls = state.learningStats;
    const sign = ls.learnedCalibrationPct > 0 ? '+' : '';
    el.learnFactorVal.textContent = `${sign}${fmtDe(ls.learnedCalibrationPct, 1)}%`;
    el.learnCountVal.textContent = String(ls.count);
    el.learnMaeVal.textContent = ls.maePct !== null ? `±${fmtDe(ls.maePct, 1)}%` : '--';
    el.useLearnedToggle.checked = Boolean(state.config.useLearnedCalibration);

    if (state.result) {
      const r = state.result;
      el.learnRoutePreview.textContent = `${state.start.label.split(',')[0]} → ${state.end.label.split(',')[0]} · Prognose ${state.config.startSocPct}% → ${Math.max(0, r.endSocWithoutCharging)}%`;
      el.logStartSocInput.value = state.config.startSocPct;
      el.logActualEndSocInput.value = prefillActualSoc !== null ? prefillActualSoc : Math.max(0, r.endSocWithoutCharging);
    }
    renderRideLogList();
    openModal('learnModal');
  }

  function renderRideLogList() {
    el.rideLogList.innerHTML = '';
    if (state.rideLogs.length === 0) {
      el.rideLogList.innerHTML = `<p class="m3-subtext">Noch keine Fahrten geloggt.</p>`;
      return;
    }
    [...state.rideLogs].reverse().forEach((ride) => {
      const div = document.createElement('div');
      div.className = 'ride-log-item';
      div.innerHTML = `
        <div><strong>${ride.routeName} (${fmtDe(ride.distKm, 1)} km)</strong>
        <small>${ride.date} · Prog −${ride.predictedUsedPct}% · Real −${ride.actualUsedPct}%${ride.note ? ` · ${ride.note}` : ''}</small></div>
        <button type="button" class="del-log-btn" title="Löschen">✕</button>
      `;
      div.querySelector('.del-log-btn').addEventListener('click', () => {
        state.rideLogs = state.rideLogs.filter((i) => i.id !== ride.id);
        saveJson(STORAGE_LOGS, state.rideLogs);
        refreshLearning();
        saveJson(STORAGE_CFG, state.config);
        syncControlsUI();
        runSimulation(false);
        scheduleCloudSync();
        openLearningModal();
      });
      el.rideLogList.appendChild(div);
    });
  }

  el.openLearnBtn.addEventListener('click', () => openLearningModal());
  el.useLearnedToggle.addEventListener('change', () => { state.config.useLearnedCalibration = el.useLearnedToggle.checked; onConfigChange(false); });

  el.saveRideLogBtn.addEventListener('click', () => {
    if (!state.result) return;
    const startSoc = Math.max(5, Math.min(100, Number(el.logStartSocInput.value) || 100));
    const endSoc = Math.max(0, Math.min(startSoc, Number(el.logActualEndSocInput.value) || 0));
    const actualUsedPct = Math.max(1, startSoc - endSoc);
    const rawBase = Physics.simulateRoute(state.baseCoordinates, {
      ...state.config,
      surfaceCrrDelta: state.routeSurface ? state.routeSurface.surfaceCrrDelta : 0,
      useLearnedCalibration: false,
      startSocPct: startSoc,
    });
    const predictedUsedPct = Math.max(1, rawBase ? rawBase.predictedUsedPct : state.result.predictedUsedPct);

    state.rideLogs.push({
      id: Date.now(),
      date: new Date().toLocaleDateString('de-DE'),
      routeName: `${state.start.label.split(',')[0]} → ${state.end.label.split(',')[0]}${state.result.isRoundTrip ? ' ↺' : ''}`,
      distKm: Number(state.result.totalDistKm.toFixed(1)),
      ascentM: state.result.totalAscentM,
      assistMode: state.config.assistMode,
      predictedUsedPct,
      actualUsedPct,
      note: el.logNoteInput.value.trim().slice(0, 60),
    });
    el.logNoteInput.value = '';
    saveJson(STORAGE_LOGS, state.rideLogs);
    refreshLearning();
    saveJson(STORAGE_CFG, state.config);
    syncControlsUI();
    runSimulation(false);
    scheduleCloudSync();
    openLearningModal();
  });

  el.exportBackupBtn.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify({
      version: 21,
      config: state.config,
      customProfiles: state.customProfiles,
      rideLogs: state.rideLogs,
      favoritePlaces: state.favoritePlaces,
      quickTours: state.quickTours,
      themeChoice: state.themeChoice,
    }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `monte26-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  });

  el.importBackupInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (Array.isArray(data.rideLogs)) { state.rideLogs = data.rideLogs; saveJson(STORAGE_LOGS, state.rideLogs); }
      if (Array.isArray(data.customProfiles)) { state.customProfiles = data.customProfiles; saveJson(STORAGE_PROFILES, state.customProfiles); }
      if (Array.isArray(data.favoritePlaces)) { state.favoritePlaces = data.favoritePlaces; saveJson(STORAGE_PLACES, state.favoritePlaces); }
      if (Array.isArray(data.quickTours)) { state.quickTours = data.quickTours; saveJson(STORAGE_TOURS, state.quickTours); }
      if (data.config) { state.config = { ...DEFAULT_CONFIG, ...data.config }; saveJson(STORAGE_CFG, state.config); }
      if (data.themeChoice) applyTheme(data.themeChoice);
      refreshLearning(); renderFavoritePlaces(); renderQuickTours(); syncControlsUI(); runSimulation(false); scheduleCloudSync(); openLearningModal();
      showSnackbar('Backup erfolgreich importiert!', 2500);
    } catch { showSnackbar('Backup-Datei ungültig.'); }
    e.target.value = '';
  });

  // --- LIVE COCKPIT (With OLED Eco-Tacho) ---
  function setCockpitEcoMode(enabled) {
    state.cockpit.ecoMode = Boolean(enabled);
    el.cockpitOverlay.classList.toggle('eco-active', state.cockpit.ecoMode);
    el.cockpitMapWrap.classList.toggle('hidden', state.cockpit.ecoMode);
    el.cockpitEcoView.classList.toggle('hidden', !state.cockpit.ecoMode);
    el.cockpitEcoBtn.setAttribute('aria-pressed', String(state.cockpit.ecoMode));
    el.cockpitEcoBtn.classList.toggle('eco-on', state.cockpit.ecoMode);
    if (!state.cockpit.ecoMode && state.cockpit.map) {
      setTimeout(() => state.cockpit.map.invalidateSize(), 60);
    }
    updateCockpitRemainingForecast();
  }

  el.cockpitEcoBtn.addEventListener('click', () => setCockpitEcoMode(!state.cockpit.ecoMode));
  el.ecoShowMapBtn.addEventListener('click', () => setCockpitEcoMode(false));

  function showCockpitToast(msg) {
    el.cockpitStatusToast.textContent = msg;
    el.cockpitStatusToast.classList.remove('hidden');
    clearTimeout(showCockpitToast._t);
    showCockpitToast._t = setTimeout(() => el.cockpitStatusToast.classList.add('hidden'), 3500);
  }

  function speakInstruction(text) {
    if (!state.cockpit.voice || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'de-DE'; u.rate = 1.04;
      window.speechSynthesis.speak(u);
    } catch {}
  }

  async function requestWakeLock() {
    if (!('wakeLock' in navigator)) { el.cockpitWakePill.style.opacity = '0.45'; return; }
    try { state.cockpit.wakeLock = await navigator.wakeLock.request('screen'); el.cockpitWakePill.style.opacity = '1'; }
    catch { el.cockpitWakePill.style.opacity = '0.5'; }
  }

  function releaseWakeLock() {
    if (state.cockpit.wakeLock) { state.cockpit.wakeLock.release().catch(() => {}); state.cockpit.wakeLock = null; }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && state.cockpit.active) requestWakeLock();
  });

  function updateCockpitRemainingForecast() {
    if (!state.cockpit.active || !state.result) return;
    const coords = state.result.coordinates;
    const liveSoc = state.cockpit.liveSocPct;
    el.liveSocVal.textContent = `${liveSoc} %`;
    el.ecoSpeedBig.textContent = fmtDe(state.cockpit.lastSpeedKmh || 0, 1);

    let remCoords = coords;
    let remKm = state.result.totalDistKm;

    if (state.cockpit.lastPos) {
      const proj = Physics.projectOntoRoute(state.cockpit.lastPos.lat, state.cockpit.lastPos.lon, coords, state.cockpit.maneuvers);
      if (proj) {
        remCoords = proj.remainingCoords;
        remKm = proj.remainingKm;
        if (proj.nextManeuver) {
          el.cockpitArrow.textContent = proj.nextManeuver.arrow;
          const dM = proj.distToNextM;
          const distLabel = dM >= 1000 ? `in ${fmtDe(dM / 1000, 1)} km` : `in ${Math.max(10, Math.round(dM / 10) * 10)} m`;
          el.cockpitDistNext.textContent = proj.nextManeuver.isGoal && dM < 60 ? 'Ziel erreicht!' : distLabel;
          el.cockpitInstruction.textContent = proj.offRouteM > 120 ? `Abseits (${proj.offRouteM} m) · ${proj.nextManeuver.instruction}` : proj.nextManeuver.instruction;

          const speakKey = `${proj.nextManeuver.index}-${dM < 120 ? 'now' : dM < 400 ? 'soon' : 'far'}`;
          if (dM < 380 && speakKey !== state.cockpit.lastSpokenKey && proj.offRouteM < 180) {
            state.cockpit.lastSpokenKey = speakKey;
            speakInstruction(`${distLabel} ${proj.nextManeuver.instruction}`);
          }
        }
      }
    } else if (state.cockpit.maneuvers.length > 0) {
      const m0 = state.cockpit.maneuvers[0];
      el.cockpitArrow.textContent = m0.arrow;
      el.cockpitDistNext.textContent = m0.distM >= 1000 ? `in ${fmtDe(m0.distM / 1000, 1)} km` : `in ${Math.round(m0.distM)} m`;
      el.cockpitInstruction.textContent = `${m0.instruction} (GPS aktiv…)`;
    }

    const remSim = Physics.simulateRoute(remCoords, {
      ...state.config,
      surfaceCrrDelta: state.routeSurface ? state.routeSurface.surfaceCrrDelta : 0,
      roundTrip: false,
      startSocPct: liveSoc,
    });
    if (remSim) {
      el.ckpiRemKm.textContent = fmtDe(remKm, 1);
      el.ckpiRemElev.textContent = `↗ ${remSim.totalAscentM} m`;
      const etaDate = new Date(Date.now() + remSim.rideMinutes * 60000);
      const etaStr = etaDate.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
      el.ckpiEta.textContent = etaStr;
      el.ckpiRemMin.textContent = fmtDuration(remSim.rideMinutes);
      el.ckpiGoalSoc.textContent = `${remSim.endSocWithoutCharging}%`;
      el.ecoGoalSocBig.textContent = `${remSim.endSocWithoutCharging}%`;
      el.ecoRemLine.textContent = `${fmtDe(remKm, 1)} km · ↗ ${remSim.totalAscentM} m · Ankunft ${etaStr}`;
      el.ckpiSocBox.classList.remove('is-ok', 'is-low');
      el.ecoSocHero.classList.toggle('is-low', remSim.needsCharging);
      if (remSim.needsCharging) {
        el.ckpiSocBox.classList.add('is-low');
        const alt = Physics.findSmartAlternative(remCoords, { ...state.config, roundTrip: false, startSocPct: liveSoc }, remSim);
        el.ckpiGoalNote.textContent = alt ? `Tipp: ${alt.modeLabel}` : 'Laden';
      } else {
        el.ckpiSocBox.classList.add('is-ok');
        el.ckpiGoalNote.textContent = 'OK';
      }
    }
    document.querySelectorAll('[data-cmode]').forEach((b) => b.classList.toggle('active', b.dataset.cmode === state.config.assistMode));
  }

  function startCockpit() {
    if (!state.result || !state.result.coordinates) return;
    closeAllModals();
    setSearchExpanded(false);
    state.cockpit.active = true;
    state.cockpit.liveSocPct = state.config.startSocPct;
    state.cockpit.follow = true;
    state.cockpit.lastSpokenKey = null;
    state.cockpit.maneuvers = Physics.extractManeuvers(state.result.coordinates);
    el.cockpitOverlay.classList.remove('hidden');
    el.cockpitFollowBtn.classList.add('active');
    setCockpitEcoMode(false);
    requestWakeLock();

    setTimeout(() => {
      if (!state.cockpit.map) {
        state.cockpit.map = L.map('cockpitMap', { zoomControl: false, attributionControl: false });
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, referrerPolicy: 'no-referrer-when-downgrade' }).addTo(state.cockpit.map);
        state.cockpit.routeLayer = L.layerGroup().addTo(state.cockpit.map);
        state.cockpit.map.on('dragstart', () => { state.cockpit.follow = false; el.cockpitFollowBtn.classList.remove('active'); });
      }
      state.cockpit.map.invalidateSize();
      state.cockpit.routeLayer.clearLayers();
      const latlngs = state.result.coordinates.map((c) => [c[1], c[0]]);
      L.polyline(latlngs, { color: '#B55336', weight: 6, opacity: 0.95 }).addTo(state.cockpit.routeLayer);
      L.marker(latlngs[latlngs.length - 1], { icon: makePinIcon('pin-b', 'B') }).addTo(state.cockpit.routeLayer);
      state.cockpit.map.fitBounds(L.latLngBounds(latlngs), { padding: [26, 26] });
      updateCockpitRemainingForecast();
    }, 60);

    if ('geolocation' in navigator) {
      state.cockpit.watchId = navigator.geolocation.watchPosition(
        (pos) => {
          const lat = pos.coords.latitude, lon = pos.coords.longitude;
          const speedKmh = Number.isFinite(pos.coords.speed) && pos.coords.speed >= 0 ? pos.coords.speed * 3.6 : 0;
          state.cockpit.lastPos = { lat, lon };
          state.cockpit.lastSpeedKmh = speedKmh;
          el.ckpiSpeed.textContent = fmtDe(speedKmh, 1);
          el.ecoSpeedBig.textContent = fmtDe(speedKmh, 1);
          if (state.cockpit.map && !state.cockpit.ecoMode) {
            if (!state.cockpit.riderMarker) {
              state.cockpit.riderMarker = L.marker([lat, lon], {
                zIndexOffset: 1000,
                icon: L.divIcon({ className: '', html: '<div class="gps-rider-pin"></div>', iconSize: [20, 20], iconAnchor: [10, 10] }),
              }).addTo(state.cockpit.map);
            } else {
              state.cockpit.riderMarker.setLatLng([lat, lon]);
            }
            if (state.cockpit.follow) state.cockpit.map.setView([lat, lon], Math.max(state.cockpit.map.getZoom(), 15), { animate: true });
          }
          updateCockpitRemainingForecast();
        },
        () => showCockpitToast('GPS nicht aktiv – Live-Akku funktioniert trotzdem.'),
        { enableHighAccuracy: true, maximumAge: 2000, timeout: 10000 }
      );
    }
  }

  function stopCockpit() {
    state.cockpit.active = false;
    el.cockpitOverlay.classList.add('hidden');
    if (state.cockpit.watchId !== null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(state.cockpit.watchId);
      state.cockpit.watchId = null;
    }
    releaseWakeLock();
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  }

  function openExternalMaps() {
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
    const dest = `${state.end.lat},${state.end.lon}`;
    const url = isIOS ? `https://maps.apple.com/?daddr=${dest}&dirflg=c` : `https://www.google.com/maps/dir/?api=1&destination=${dest}&travelmode=bicycling`;
    window.open(url, '_blank', 'noopener');
  }

  el.openCockpitTopBtn.addEventListener('click', startCockpit);
  el.closeCockpitBtn.addEventListener('click', stopCockpit);
  el.cockpitExtMapsBtn.addEventListener('click', openExternalMaps);
  el.openExtMapsMenuBtn.addEventListener('click', () => { closeAllModals(); openExternalMaps(); });

  el.cockpitVoiceBtn.addEventListener('click', () => {
    state.cockpit.voice = !state.cockpit.voice;
    el.cockpitVoiceBtn.setAttribute('aria-pressed', String(state.cockpit.voice));
    el.cockpitVoiceBtn.textContent = state.cockpit.voice ? '🔊' : '🔇';
  });
  el.cockpitFollowBtn.addEventListener('click', () => {
    state.cockpit.follow = true;
    el.cockpitFollowBtn.classList.add('active');
    if (state.cockpit.lastPos && state.cockpit.map) state.cockpit.map.setView([state.cockpit.lastPos.lat, state.cockpit.lastPos.lon], 16, { animate: true });
  });
  el.liveSocMinusBtn.addEventListener('click', () => { state.cockpit.liveSocPct = Math.max(5, state.cockpit.liveSocPct - 5); updateCockpitRemainingForecast(); });
  el.liveSocPlusBtn.addEventListener('click', () => { state.cockpit.liveSocPct = Math.min(100, state.cockpit.liveSocPct + 5); updateCockpitRemainingForecast(); });
  document.querySelectorAll('[data-cmode]').forEach((b) => b.addEventListener('click', () => {
    state.config.assistMode = b.dataset.cmode;
    saveJson(STORAGE_CFG, state.config);
    scheduleCloudSync();
    syncControlsUI(); runSimulation(false); updateCockpitRemainingForecast();
  }));
  el.cockpitFinishLearnBtn.addEventListener('click', () => { const soc = state.cockpit.liveSocPct; stopCockpit(); openLearningModal(soc); });

  // --- Autocomplete ---
  function wireAutocomplete(inputEl, listEl, onSelect) {
    let timer = null;
    inputEl.addEventListener('input', () => {
      clearTimeout(timer);
      const q = inputEl.value.trim();
      if (q.length < 3) { listEl.classList.add('hidden'); return; }
      timer = setTimeout(async () => {
        try {
          const data = await Api.geocode(q);
          const items = data.results || [];
          if (items.length === 0) { listEl.classList.add('hidden'); return; }
          listEl.innerHTML = '';
          for (const item of items) {
            const li = document.createElement('li');
            li.setAttribute('role', 'option');
            li.innerHTML = `${item.label}${item.sublabel ? `<small>${item.sublabel}</small>` : ''}`;
            li.addEventListener('click', () => { inputEl.value = item.label; listEl.classList.add('hidden'); onSelect(item); });
            listEl.appendChild(li);
          }
          listEl.classList.remove('hidden');
        } catch { listEl.classList.add('hidden'); }
      }, 280);
    });
    document.addEventListener('click', (e) => {
      if (!inputEl.contains(e.target) && !listEl.contains(e.target)) listEl.classList.add('hidden');
    });
  }

  wireAutocomplete(el.startInput, el.startSuggestions, (item) => { state.start = { label: item.label, lat: item.lat, lon: item.lon }; fetchAndSimulateRoute(); });
  wireAutocomplete(el.endInput, el.endSuggestions, (item) => { state.end = { label: item.label, lat: item.lat, lon: item.lon }; fetchAndSimulateRoute(); });

  // --- Config Wiring ---
  function onConfigChange(recalcRoute = false) {
    saveJson(STORAGE_CFG, state.config);
    scheduleCloudSync();
    syncControlsUI();
    if (recalcRoute) fetchAndSimulateRoute();
    else runSimulation(false);
  }

  el.roundTripChip.addEventListener('click', () => { state.config.roundTrip = !state.config.roundTrip; onConfigChange(false); });
  el.routeProfileSelect.addEventListener('change', () => { state.config.routeProfile = el.routeProfileSelect.value; onConfigChange(true); });
  el.demoRouteSelect.addEventListener('change', () => {
    const id = el.demoRouteSelect.value;
    const tour = state.quickTours.find((t) => t.id === id);
    if (!tour) return;
    loadQuickTour(tour);
    el.demoRouteSelect.value = '';
  });

  document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => { state.config.assistMode = b.dataset.mode; onConfigChange(false); }));
  document.querySelectorAll('[data-human]').forEach((b) => b.addEventListener('click', () => { state.config.humanPowerW = Number(b.dataset.human); onConfigChange(false); }));
  el.humanPowerSlider.addEventListener('input', () => { state.config.humanPowerW = Number(el.humanPowerSlider.value); onConfigChange(false); });
  el.riderKgSlider.addEventListener('input', () => { state.config.riderKg = Number(el.riderKgSlider.value); onConfigChange(false); });
  el.cargoKgSlider.addEventListener('input', () => { state.config.cargoKg = Number(el.cargoKgSlider.value); state.config.activeProfileId = null; onConfigChange(false); });
  el.bikeKgSlider.addEventListener('input', () => { state.config.bikeKg = Number(el.bikeKgSlider.value); onConfigChange(false); });

  document.querySelectorAll('[data-tire]').forEach((b) => b.addEventListener('click', () => { state.config.tirePreset = b.dataset.tire; state.config.activeProfileId = null; onConfigChange(false); }));
  document.querySelectorAll('[data-aero]').forEach((b) => b.addEventListener('click', () => { state.config.aeroPreset = b.dataset.aero; state.config.activeProfileId = null; onConfigChange(false); }));
  document.querySelectorAll('[data-stopgo]').forEach((b) => b.addEventListener('click', () => { state.config.stopGoPreset = b.dataset.stopgo; onConfigChange(false); }));

  el.dualBatteryToggle.addEventListener('change', () => { state.config.dualBattery = el.dualBatteryToggle.checked; onConfigChange(false); });
  el.headerDualBtn.addEventListener('click', () => { state.config.dualBattery = !state.config.dualBattery; onConfigChange(false); });
  document.querySelectorAll('[data-charger]').forEach((b) => b.addEventListener('click', () => { state.config.chargerAmps = Number(b.dataset.charger); onConfigChange(false); }));
  el.startSocSlider.addEventListener('input', () => { state.config.startSocPct = Number(el.startSocSlider.value); onConfigChange(false); });
  el.batteryWhSlider.addEventListener('input', () => { state.config.batteryWh = Number(el.batteryWhSlider.value); onConfigChange(false); });
  el.reserveSlider.addEventListener('input', () => { state.config.reserveSocPct = Number(el.reserveSlider.value); onConfigChange(false); });

  el.autoWeatherToggle.addEventListener('change', () => { state.config.autoWeather = el.autoWeatherToggle.checked; onConfigChange(state.config.autoWeather); });
  el.windSlider.addEventListener('input', () => {
    state.config.autoWeather = false;
    state.config.windSpeedKmh = Number(el.windSlider.value);
    if (state.baseCoordinates && state.baseCoordinates.length >= 2) {
      const s = state.baseCoordinates[0], e = state.baseCoordinates[state.baseCoordinates.length - 1];
      const toRad = Math.PI / 180;
      const y = Math.sin((e[0] - s[0]) * toRad) * Math.cos(e[1] * toRad);
      const x = Math.cos(s[1] * toRad) * Math.sin(e[1] * toRad) - Math.sin(s[1] * toRad) * Math.cos(e[1] * toRad) * Math.cos((e[0] - s[0]) * toRad);
      state.config.windDirectionDeg = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
    }
    onConfigChange(false);
  });
  el.tempSlider.addEventListener('input', () => { state.config.autoWeather = false; state.config.temperatureC = Number(el.tempSlider.value); onConfigChange(false); });
  el.controllerAmpsSlider.addEventListener('input', () => { state.config.maxControllerAmps = Number(el.controllerAmpsSlider.value); onConfigChange(false); });
  el.cutoffSlider.addEventListener('input', () => { state.config.cutoffKmh = Number(el.cutoffSlider.value); onConfigChange(false); });
  el.calibrationSlider.addEventListener('input', () => { state.config.calibrationPct = Number(el.calibrationSlider.value); onConfigChange(false); });

  el.calcRouteBtn.addEventListener('click', fetchAndSimulateRoute);
  el.swapBtn.addEventListener('click', () => { const t = state.start; state.start = state.end; state.end = t; syncControlsUI(); fetchAndSimulateRoute(); });
  el.pickStartBtn.addEventListener('click', () => setPickMode(state.pickMode === 'start' ? null : 'start'));
  el.pickEndBtn.addEventListener('click', () => setPickMode(state.pickMode === 'end' ? null : 'end'));
  el.fitBoundsBtn.addEventListener('click', fitRouteSmart);

  el.gpsBtn.addEventListener('click', () => {
    if (!navigator.geolocation) { showSnackbar('GPS nicht verfügbar.'); return; }
    el.gpsBtn.classList.add('active');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude, lon = pos.coords.longitude;
        let label = `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
        try { const d = await Api.reverseGeocode(lat, lon); if (d.label) label = d.label; } catch {}
        state.start = { label, lat, lon };
        el.startInput.value = label;
        el.gpsBtn.classList.remove('active');
        setSearchExpanded(false);
        fetchAndSimulateRoute();
      },
      () => { el.gpsBtn.classList.remove('active'); showSnackbar('Standortzugriff abgelehnt.'); },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  });

  el.exportGpxBtn.addEventListener('click', () => {
    if (!state.result) return;
    closeAllModals();
    const xml = Physics.buildGpx(state.baseCoordinates, state.result, {
      startLabel: state.start.label, endLabel: state.end.label, chargerAmps: state.config.chargerAmps,
    });
    const blob = new Blob([xml], { type: 'application/gpx+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `monte26-${Math.round(state.result.totalDistKm)}km.gpx`;
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  });

  // ==================== OLED DARK THEME CONTROLLER ====================
  const darkMql = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function resolveEffectiveTheme(choice) {
    if (choice === 'dark' || choice === 'light') return choice;
    return darkMql && darkMql.matches ? 'dark' : 'light';
  }

  function applyTheme(choice, persist = true) {
    state.themeChoice = ['light', 'dark', 'auto'].includes(choice) ? choice : 'auto';
    if (persist) {
      try { localStorage.setItem(STORAGE_THEME, state.themeChoice); } catch {}
    }
    const eff = resolveEffectiveTheme(state.themeChoice);
    document.documentElement.dataset.theme = eff;
    if (el.themeColorMeta) el.themeColorMeta.setAttribute('content', eff === 'dark' ? '#090E0C' : '#243B32');
    el.themeFabIcon.textContent = eff === 'dark' ? '☀️' : '🌙';
    document.querySelectorAll('[data-theme-choice]').forEach((b) => {
      b.classList.toggle('active', b.dataset.themeChoice === state.themeChoice);
    });
    if (state.result) renderProfileChart();
  }

  if (darkMql) {
    const onSysTheme = () => { if (state.themeChoice === 'auto') applyTheme('auto', false); };
    if (darkMql.addEventListener) darkMql.addEventListener('change', onSysTheme);
  }

  document.querySelectorAll('[data-theme-choice]').forEach((b) => {
    b.addEventListener('click', () => {
      applyTheme(b.dataset.themeChoice, true);
      scheduleCloudSync();
    });
  });

  el.themeFabBtn.addEventListener('click', () => {
    const eff = resolveEffectiveTheme(state.themeChoice);
    applyTheme(eff === 'dark' ? 'light' : 'dark', true);
    scheduleCloudSync();
    showSnackbar(resolveEffectiveTheme(state.themeChoice) === 'dark' ? 'OLED-Dunkelmodus aktiv' : 'Naturpapier-Modus aktiv', 1800);
  });

  // ==================== FAVORITE PLACES & CUSTOM QUICK TOURS ====================
  function routeToPlace(place, asStart = false) {
    if (!place) return;
    if (asStart) {
      state.start = { label: place.label || place.name, lat: place.lat, lon: place.lon };
    } else {
      state.end = { label: place.label || place.name, lat: place.lat, lon: place.lon };
    }
    closeAllModals();
    setSearchExpanded(false);
    setActiveTab('map');
    syncControlsUI();
    fetchAndSimulateRoute();
  }

  function renderFavoritePlaces() {
    const list = state.favoritePlaces || [];

    // 1. Floating top quick chips (1-tap destination)
    el.floatingFavChips.innerHTML = '';
    for (const p of list.slice(0, 6)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'm3-chip';
      btn.textContent = `${p.icon || '📍'} ${p.name}`;
      btn.title = `Als Ziel setzen: ${p.label || p.name}`;
      btn.addEventListener('click', () => routeToPlace(p, false));
      el.floatingFavChips.appendChild(btn);
    }

    // 2. Quick row inside expanded Search Card
    el.searchFavRow.innerHTML = '';
    for (const p of list) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'fav-mini-chip';
      btn.textContent = `${p.icon || '📍'} ${p.name}`;
      btn.addEventListener('click', () => routeToPlace(p, false));
      el.searchFavRow.appendChild(btn);
    }
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'fav-mini-chip add-chip';
    addBtn.textContent = '+ Lieblingsort';
    addBtn.addEventListener('click', () => openPlacesSheet('places'));
    el.searchFavRow.appendChild(addBtn);

    // 3. Full manager list inside Touren Dock Pane
    el.placesList.innerHTML = '';
    if (list.length === 0) {
      el.placesList.innerHTML = `<p class="m3-subtext">Noch keine Lieblingsorte angelegt (z. B. 🏠 Zuhause, 💼 Arbeit, 🌲 Wochenende).</p>`;
    } else {
      for (const p of list) {
        const row = document.createElement('div');
        row.className = 'place-row';
        row.innerHTML = `
          <span class="place-ico">${p.icon || '📍'}</span>
          <div class="place-info">
            <strong>${p.name}</strong>
            <small>${p.label || `${p.lat.toFixed(4)}, ${p.lon.toFixed(4)}`}</small>
          </div>
          <div class="place-actions">
            <button type="button" class="place-act-btn subtle" data-act="start" title="Als Start">A</button>
            <button type="button" class="place-act-btn" data-act="dest" title="Als Ziel">→ Ziel</button>
            <button type="button" class="place-act-btn del" data-act="del" title="Löschen">✕</button>
          </div>
        `;
        row.querySelector('[data-act="start"]').addEventListener('click', () => routeToPlace(p, true));
        row.querySelector('[data-act="dest"]').addEventListener('click', () => routeToPlace(p, false));
        row.querySelector('[data-act="del"]').addEventListener('click', () => {
          state.favoritePlaces = state.favoritePlaces.filter((x) => x.id !== p.id);
          saveJson(STORAGE_PLACES, state.favoritePlaces);
          renderFavoritePlaces();
          refreshAccountUI();
          scheduleCloudSync();
        });
        el.placesList.appendChild(row);
      }
    }
  }

  function loadQuickTour(tour) {
    if (!tour) return;
    state.start = { ...tour.start };
    state.end = { ...tour.end };
    state.config.routeProfile = PROFILE_LABELS[tour.profile] ? tour.profile : 'safety';
    state.config.roundTrip = Boolean(tour.roundTrip);
    saveJson(STORAGE_CFG, state.config);
    closeAllModals();
    setSearchExpanded(false);
    setActiveTab('map');
    syncControlsUI();
    fetchAndSimulateRoute();
  }

  function renderQuickTours() {
    const list = state.quickTours || [];

    // 1. Search dropdown
    el.demoRouteSelect.innerHTML = '<option value="">Schnelltour wählen</option>';
    for (const t of list) {
      const opt = document.createElement('option');
      opt.value = t.id;
      opt.textContent = `${t.roundTrip ? '⇄ ' : ''}${t.name}`;
      el.demoRouteSelect.appendChild(opt);
    }

    // 2. Manager list inside Touren Dock Pane
    el.toursList.innerHTML = '';
    if (list.length === 0) {
      el.toursList.innerHTML = `<p class="m3-subtext">Keine Schnelltouren gespeichert.</p>`;
      return;
    }
    for (const t of list) {
      const row = document.createElement('div');
      row.className = 'place-row';
      const prof = PROFILE_LABELS[t.profile] || 'Radwege';
      row.innerHTML = `
        <span class="place-ico">${t.roundTrip ? '⇄' : '⚡'}</span>
        <div class="place-info">
          <strong>${t.name}</strong>
          <small>${t.start.label.split(',')[0]} → ${t.end.label.split(',')[0]} · ${prof}</small>
        </div>
        <div class="place-actions">
          <button type="button" class="place-act-btn" data-act="go">Laden</button>
          <button type="button" class="place-act-btn del" data-act="del" title="Löschen">✕</button>
        </div>
      `;
      row.querySelector('[data-act="go"]').addEventListener('click', () => loadQuickTour(t));
      row.querySelector('[data-act="del"]').addEventListener('click', () => {
        state.quickTours = state.quickTours.filter((x) => x.id !== t.id);
        saveJson(STORAGE_TOURS, state.quickTours);
        renderQuickTours();
        refreshAccountUI();
        scheduleCloudSync();
      });
      el.toursList.appendChild(row);
    }
  }

  function openPlacesSheet(focusTarget = 'places') {
    closeAllModals();
    setSearchExpanded(false);
    renderFavoritePlaces();
    renderQuickTours();
    setActiveTab('routes');
    if (focusTarget === 'tours') {
      setTimeout(() => el.newTourNameInput.focus(), 80);
    }
  }

  el.quickSaveTourBtn.addEventListener('click', () => openPlacesSheet('tours'));

  document.querySelectorAll('#placeIconPicker .icon-pick').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.pendingPlaceIcon = btn.dataset.icon;
      document.querySelectorAll('#placeIconPicker .icon-pick').forEach((b) => b.classList.toggle('active', b === btn));
    });
  });

  wireAutocomplete(el.newPlaceAddrInput, el.newPlaceSuggestions, (item) => {
    state.pendingPlaceLoc = { label: item.label, lat: item.lat, lon: item.lon };
  });

  el.placeUseDestBtn.addEventListener('click', () => {
    state.pendingPlaceLoc = { ...state.end };
    el.newPlaceAddrInput.value = state.end.label;
    if (!el.newPlaceNameInput.value.trim()) el.newPlaceNameInput.value = state.end.label.split(',')[0];
  });

  el.placeUseGpsBtn.addEventListener('click', () => {
    if (!navigator.geolocation) { showSnackbar('GPS nicht verfügbar.'); return; }
    el.placeUseGpsBtn.textContent = '📍 Lädt…';
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude, lon = pos.coords.longitude;
        let label = `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
        try { const d = await Api.reverseGeocode(lat, lon); if (d.label) label = d.label; } catch {}
        state.pendingPlaceLoc = { label, lat, lon };
        el.newPlaceAddrInput.value = label;
        el.placeUseGpsBtn.textContent = '📍 Mein GPS';
      },
      () => { el.placeUseGpsBtn.textContent = '📍 Mein GPS'; showSnackbar('Standortzugriff abgelehnt.'); },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  });

  el.savePlaceBtn.addEventListener('click', async () => {
    const name = el.newPlaceNameInput.value.trim();
    const addr = el.newPlaceAddrInput.value.trim();
    if (!name) { showSnackbar('Bitte einen Namen eingeben (z. B. Zuhause).', 2500); return; }

    let loc = state.pendingPlaceLoc;
    if (!loc || (addr && loc.label !== addr)) {
      if (!addr) { showSnackbar('Bitte Adresse suchen oder GPS / Ziel wählen.', 2800); return; }
      el.savePlaceBtn.disabled = true;
      el.savePlaceBtn.textContent = 'Suche Adresse…';
      try {
        const d = await Api.geocode(addr);
        const first = d.results?.[0];
        if (!first) { showSnackbar('Adresse nicht gefunden — bitte aus Vorschlagsliste wählen.', 3000); return; }
        loc = { label: first.label, lat: first.lat, lon: first.lon };
      } finally {
        el.savePlaceBtn.disabled = false;
        el.savePlaceBtn.textContent = 'Lieblingsort speichern';
      }
    }

    state.favoritePlaces.push({
      id: `place_${Date.now()}`,
      icon: state.pendingPlaceIcon || '📍',
      name: name.slice(0, 24),
      label: loc.label,
      lat: loc.lat,
      lon: loc.lon,
    });
    saveJson(STORAGE_PLACES, state.favoritePlaces);
    el.newPlaceNameInput.value = '';
    el.newPlaceAddrInput.value = '';
    state.pendingPlaceLoc = null;
    renderFavoritePlaces();
    refreshAccountUI();
    scheduleCloudSync();
    showSnackbar(`${state.pendingPlaceIcon} „${name}“ gespeichert!`, 2200);
  });

  el.saveCurrentTourBtn.addEventListener('click', () => {
    const sShort = state.start.label.split(',')[0];
    const eShort = state.end.label.split(',')[0];
    const name = (el.newTourNameInput.value.trim() || `${sShort} → ${eShort}`).slice(0, 36);
    state.quickTours.unshift({
      id: `tour_${Date.now()}`,
      name,
      start: { ...state.start },
      end: { ...state.end },
      profile: state.config.routeProfile,
      roundTrip: Boolean(state.config.roundTrip),
      builtin: false,
    });
    saveJson(STORAGE_TOURS, state.quickTours);
    el.newTourNameInput.value = '';
    renderQuickTours();
    refreshAccountUI();
    scheduleCloudSync();
    showSnackbar(`★ Schnelltour „${name}“ gespeichert!`, 2200);
  });

  el.resetDefaultToursBtn.addEventListener('click', () => {
    const existingIds = new Set(state.quickTours.map((t) => t.id));
    for (const def of DEFAULT_QUICK_TOURS) {
      if (!existingIds.has(def.id)) {
        state.quickTours.push({ ...def, start: { ...def.start }, end: { ...def.end } });
      }
    }
    saveJson(STORAGE_TOURS, state.quickTours);
    renderQuickTours();
    scheduleCloudSync();
    showSnackbar('Beispiel-Touren wiederhergestellt.', 2200);
  });

  // ==================== FIREBASE ACCOUNT & CLOUD SYNC ====================
  function buildCloudPayload() {
    return {
      config: state.config,
      customProfiles: state.customProfiles,
      rideLogs: state.rideLogs,
      favoritePlaces: state.favoritePlaces,
      quickTours: state.quickTours,
      themeChoice: state.themeChoice,
    };
  }

  function scheduleCloudSync() {
    if (window.OmniumCloud && window.OmniumCloud.getUser()) {
      window.OmniumCloud.scheduleSave(buildCloudPayload, 1400);
    }
  }

  function mergeById(localArr, cloudArr) {
    const map = new Map();
    for (const item of cloudArr || []) {
      if (item && item.id !== undefined) map.set(String(item.id), item);
    }
    for (const item of localArr || []) {
      if (item && item.id !== undefined && !map.has(String(item.id))) {
        map.set(String(item.id), item);
      }
    }
    return [...map.values()];
  }

  function showAuthMsg(type, text) {
    el.authErrorBox.classList.add('hidden');
    el.authInfoBox.classList.add('hidden');
    if (!text) return;
    const box = type === 'error' ? el.authErrorBox : el.authInfoBox;
    box.textContent = text;
    box.classList.remove('hidden');
  }

  function refreshAccountUI() {
    const user = state.cloudUser;
    el.syncPlacesCount.textContent = String(state.favoritePlaces.length);
    el.syncToursCount.textContent = String(state.quickTours.length);
    el.syncRidesCount.textContent = String(state.rideLogs.length);

    if (user) {
      const initial = ((user.displayName || user.email || 'M').trim()[0] || 'M').toUpperCase();
      el.openAccountBtn.classList.add('is-signed-in');
      el.accountAvatarText.textContent = initial;
      el.accountSyncDot.classList.remove('hidden');
      el.cloudStateBadge.textContent = '☁️ Cloud aktiv';
      el.authLoggedOutView.classList.add('hidden');
      el.authLoggedInView.classList.remove('hidden');
      el.accountBigAvatar.textContent = initial;
      el.accountUserName.textContent = user.displayName || user.email.split('@')[0] || 'Fahrer';
      el.accountUserEmail.textContent = user.email || '';
      if (state.lastSyncTime) {
        const t = new Date(state.lastSyncTime).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
        el.cloudSyncStatusText.textContent = `☁️ Synchronisiert um ${t}`;
      } else {
        el.cloudSyncStatusText.textContent = '☁️ Cloud verbunden';
      }
    } else {
      el.openAccountBtn.classList.remove('is-signed-in');
      el.accountAvatarText.innerHTML = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>';
      el.accountSyncDot.classList.add('hidden');
      el.cloudStateBadge.textContent = 'Lokal';
      el.authLoggedOutView.classList.remove('hidden');
      el.authLoggedInView.classList.add('hidden');
    }
  }

  async function handleCloudAuthChanged(user) {
    state.cloudUser = user;
    refreshAccountUI();
    if (!user || !window.OmniumCloud) return;

    try {
      const remote = await window.OmniumCloud.loadUserData();
      if (remote) {
        state.favoritePlaces = mergeById(state.favoritePlaces, remote.favoritePlaces);
        state.quickTours = Array.isArray(remote.quickTours)
          ? mergeById(state.quickTours.filter((t) => !t.builtin), remote.quickTours)
          : state.quickTours;
        state.customProfiles = mergeById(state.customProfiles, remote.customProfiles);
        state.rideLogs = mergeById(state.rideLogs, remote.rideLogs);
        if (remote.config) {
          state.config = { ...DEFAULT_CONFIG, ...remote.config };
          if (state.config.routeProfile === 'fastbike') state.config.routeProfile = 'lowtraffic';
          if (!PROFILE_LABELS[state.config.routeProfile]) state.config.routeProfile = 'safety';
        }
        if (remote.themeChoice) applyTheme(remote.themeChoice, true);

        saveJson(STORAGE_PLACES, state.favoritePlaces);
        saveJson(STORAGE_TOURS, state.quickTours);
        saveJson(STORAGE_PROFILES, state.customProfiles);
        saveJson(STORAGE_LOGS, state.rideLogs);
        saveJson(STORAGE_CFG, state.config);

        refreshLearning();
        renderFavoritePlaces();
        renderQuickTours();
        syncControlsUI();
        runSimulation(false);
      }
      // Push merged dataset so cloud stays up to date across devices
      await window.OmniumCloud.saveUserDataNow(buildCloudPayload());
      state.lastSyncTime = Date.now();
      refreshAccountUI();
    } catch (err) {
      el.cloudSyncStatusText.textContent = `⚠️ ${err.message || 'Sync-Fehler'}`;
    }
  }

  window.addEventListener('omnium:cloud-auth', (e) => handleCloudAuthChanged(e.detail?.user || null));
  window.addEventListener('omnium:cloud-synced', (e) => {
    state.lastSyncTime = e.detail?.time || Date.now();
    refreshAccountUI();
  });
  window.addEventListener('omnium:cloud-error', (e) => {
    if (e.detail?.message) el.cloudSyncStatusText.textContent = `⚠️ ${e.detail.message}`;
  });

  document.querySelectorAll('[data-auth-tab]').forEach((b) => {
    b.addEventListener('click', () => {
      state.authMode = b.dataset.authTab;
      document.querySelectorAll('[data-auth-tab]').forEach((x) => x.classList.toggle('active', x === b));
      el.authNameGroup.classList.toggle('hidden', state.authMode !== 'signup');
      el.authSubmitBtn.textContent = state.authMode === 'signup' ? 'Konto erstellen' : 'Anmelden';
      el.authPassInput.autocomplete = state.authMode === 'signup' ? 'new-password' : 'current-password';
      showAuthMsg('', '');
    });
  });

  el.authSubmitBtn.addEventListener('click', async () => {
    if (!window.OmniumCloud || !window.OmniumCloud.isReady()) {
      showAuthMsg('error', 'Cloud-Dienst lädt noch oder du bist offline.');
      return;
    }
    const email = el.authEmailInput.value.trim();
    const pass = el.authPassInput.value;
    const name = el.authNameInput.value.trim();
    if (!email || !pass) {
      showAuthMsg('error', 'Bitte E-Mail und Passwort eingeben.');
      return;
    }
    showAuthMsg('', '');
    el.authSubmitBtn.disabled = true;
    const origTxt = el.authSubmitBtn.textContent;
    el.authSubmitBtn.textContent = 'Lädt…';
    try {
      if (state.authMode === 'signup') {
        await window.OmniumCloud.signUpEmail(email, pass, name);
        showSnackbar('Konto erstellt & Cloud-Sync aktiv! ☁️', 3000);
      } else {
        await window.OmniumCloud.signInEmail(email, pass);
        showSnackbar('Angemeldet & Daten synchronisiert! ☁️', 2800);
      }
      el.authPassInput.value = '';
    } catch (err) {
      showAuthMsg('error', err.message || 'Anmeldung fehlgeschlagen.');
    } finally {
      el.authSubmitBtn.disabled = false;
      el.authSubmitBtn.textContent = origTxt;
    }
  });

  el.authResetBtn.addEventListener('click', async () => {
    if (!window.OmniumCloud || !window.OmniumCloud.isReady()) return;
    try {
      await window.OmniumCloud.resetPassword(el.authEmailInput.value);
      showAuthMsg('info', 'Passwort-Reset-Link wurde per E-Mail verschickt!');
    } catch (err) {
      showAuthMsg('error', err.message || 'Reset fehlgeschlagen.');
    }
  });

  el.authGoogleBtn.addEventListener('click', async () => {
    if (!window.OmniumCloud || !window.OmniumCloud.isReady()) return;
    showAuthMsg('', '');
    try {
      await window.OmniumCloud.signInGoogle();
      showSnackbar('Mit Google angemeldet! ☁️', 2800);
    } catch (err) {
      showAuthMsg('error', err.message || 'Google-Login fehlgeschlagen.');
    }
  });

  el.syncNowBtn.addEventListener('click', async () => {
    if (!window.OmniumCloud || !state.cloudUser) return;
    el.syncNowBtn.disabled = true;
    el.syncNowBtn.textContent = 'Synchronisiere…';
    const ok = await window.OmniumCloud.saveUserDataNow(buildCloudPayload());
    el.syncNowBtn.disabled = false;
    el.syncNowBtn.textContent = 'Jetzt synchronisieren';
    if (ok) showSnackbar('☁️ Alle Daten synchronisiert!', 2200);
  });

  el.authSignOutBtn.addEventListener('click', async () => {
    if (!window.OmniumCloud) return;
    await window.OmniumCloud.signOut();
    showSnackbar('Abgemeldet — lokale Daten bleiben erhalten.', 2600);
  });

  el.openAccountBtn.addEventListener('click', () => { showAuthMsg('', ''); refreshAccountUI(); openModal('accountSheet'); });
  el.openAccountMenuBtn.addEventListener('click', () => { closeAllModals(); showAuthMsg('', ''); refreshAccountUI(); openModal('accountSheet'); });
  el.openAboutMenuBtn.addEventListener('click', () => { closeAllModals(); openModal('aboutSheet'); });

  if (SUPPORT_URL && el.supportBox && el.supportLinkBtn) {
    el.supportLinkBtn.href = SUPPORT_URL;
    el.supportBox.classList.remove('hidden');
  }
  const imprintBox = document.getElementById('imprintBox');
  const imprintContent = document.getElementById('imprintContent');
  if (Array.isArray(IMPRINT_LINES) && IMPRINT_LINES.length > 0 && imprintBox && imprintContent) {
    imprintContent.textContent = IMPRINT_LINES.join('\n');
    imprintBox.classList.remove('hidden');
  }

  window.addEventListener('resize', () => {
    setTimeout(() => map.invalidateSize(), 150);
  });

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
  }

  applyTheme(state.themeChoice, false);
  renderFavoritePlaces();
  renderQuickTours();
  refreshAccountUI();
  if (window.OmniumCloud && window.OmniumCloud.getUser()) {
    handleCloudAuthChanged(window.OmniumCloud.getUser());
  }
  syncControlsUI();
  fetchAndSimulateRoute();
})();

