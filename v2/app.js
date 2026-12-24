(() => {
  const Physics = window.OmniumPhysics;
  const Api = window.OmniumApi;

  const STORAGE_CFG = 'omnium_range_v2_config';
  const STORAGE_PROFILES = 'omnium_range_v2_profiles';
  const STORAGE_LOGS = 'omnium_range_v2_ridelogs';

  const DEMO_ROUTES = {
    freiburg: {
      start: { label: 'Freiburg im Breisgau, Hauptbahnhof', lat: 47.9977, lon: 7.8419 },
      end: { label: 'Titisee-Neustadt, Titisee', lat: 47.9016, lon: 8.1544 },
      profile: 'trekking',
    },
    munich: {
      start: { label: 'München, Marienplatz', lat: 48.1372, lon: 11.5755 },
      end: { label: 'Tegernsee, Rathausplatz', lat: 47.7099, lon: 11.7568 },
      profile: 'trekking',
    },
    berlin: {
      start: { label: 'Berlin, Alexanderplatz', lat: 52.5219, lon: 13.4132 },
      end: { label: 'Potsdam, Schloss Sanssouci', lat: 52.4042, lon: 13.0385 },
      profile: 'trekking',
    },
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
    routeProfile: 'trekking',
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
    } catch {
      // ignore
    }
  }

  // Import v1 config cleanly on first visit to v2 if available
  function initConfig() {
    const existingV2 = loadJson(STORAGE_CFG, null);
    if (existingV2) return { ...DEFAULT_CONFIG, ...existingV2 };
    const v1 = loadJson('omnium_range_config_v1', {});
    return { ...DEFAULT_CONFIG, ...v1 };
  }

  const state = {
    config: initConfig(),
    customProfiles: loadJson(STORAGE_PROFILES, []),
    rideLogs: loadJson(STORAGE_LOGS, []),
    learningStats: null,
    start: { ...DEMO_ROUTES.munich.start },
    end: { ...DEMO_ROUTES.munich.end },
    baseCoordinates: null, // outbound coordinates from router
    routeSource: null,
    result: null,
    alternative: null,
    pickMode: null,
    stopPois: new Map(),
    selectedPois: new Map(),
    loadingRoute: false,
    // Live Cockpit state
    cockpit: {
      active: false,
      map: null,
      routeLayer: null,
      riderMarker: null,
      watchId: null,
      wakeLock: null,
      follow: true,
      voice: true,
      liveSocPct: 100,
      lastPos: null,
      maneuvers: [],
      lastSpokenKey: null,
      riddenKm: 0,
    },
  };

  function refreshLearning() {
    state.learningStats = Physics.computeLearningStats(state.rideLogs);
    state.config.learnedCalibrationPct = state.learningStats.learnedCalibrationPct;
  }
  refreshLearning();

  // DOM refs
  const el = {
    errorBanner: document.getElementById('errorBanner'),
    mapCard: document.getElementById('mapCard'),
    routeStatusBadge: document.getElementById('routeStatusBadge'),
    mapPickHint: document.getElementById('mapPickHint'),
    rampBadge: document.getElementById('rampBadge'),
    fitBoundsBtn: document.getElementById('fitBoundsBtn'),
    expandMapBtn: document.getElementById('expandMapBtn'),
    headerDualBtn: document.getElementById('headerDualBtn'),
    headerDualLabel: document.getElementById('headerDualLabel'),
    openCockpitTopBtn: document.getElementById('openCockpitTopBtn'),
    startCockpitBtn: document.getElementById('startCockpitBtn'),
    openLearnBtn: document.getElementById('openLearnBtn'),
    learnBtnSub: document.getElementById('learnBtnSub'),
    exportGpxBtn: document.getElementById('exportGpxBtn'),
    installHelpBtn: document.getElementById('installHelpBtn'),
    installModal: document.getElementById('installModal'),
    closeInstallModal: document.getElementById('closeInstallModal'),
    closeInstallModalBtn: document.getElementById('closeInstallModalBtn'),

    kpiDuration: document.getElementById('kpiDuration'),
    kpiDurationSub: document.getElementById('kpiDurationSub'),
    kpiBatteryCard: document.getElementById('kpiBatteryCard'),
    kpiSoc: document.getElementById('kpiSoc'),
    kpiSocSub: document.getElementById('kpiSocSub'),
    kpiDist: document.getElementById('kpiDist'),
    kpiElevSub: document.getElementById('kpiElevSub'),
    kpiWhKm: document.getElementById('kpiWhKm'),
    kpiPowerSub: document.getElementById('kpiPowerSub'),

    recommendationBanner: document.getElementById('recommendationBanner'),
    profileChart: document.getElementById('profileChart'),
    chartWrap: document.getElementById('chartWrap'),
    chartHintText: document.getElementById('chartHintText'),
    readoutKm: document.getElementById('readoutKm'),
    readoutElev: document.getElementById('readoutElev'),
    readoutGrade: document.getElementById('readoutGrade'),
    readoutSoc: document.getElementById('readoutSoc'),
    readoutPower: document.getElementById('readoutPower'),

    stopsCard: document.getElementById('stopsCard'),
    stopsList: document.getElementById('stopsList'),
    stopsCountBadge: document.getElementById('stopsCountBadge'),
    stopsHint: document.getElementById('stopsHint'),

    startInput: document.getElementById('startInput'),
    endInput: document.getElementById('endInput'),
    startSuggestions: document.getElementById('startSuggestions'),
    endSuggestions: document.getElementById('endSuggestions'),
    gpsBtn: document.getElementById('gpsBtn'),
    swapBtn: document.getElementById('swapBtn'),
    pickStartBtn: document.getElementById('pickStartBtn'),
    pickEndBtn: document.getElementById('pickEndBtn'),
    roundTripToggle: document.getElementById('roundTripToggle'),
    roundTripNote: document.getElementById('roundTripNote'),
    calcRouteBtn: document.getElementById('calcRouteBtn'),
    calcBtnText: document.getElementById('calcBtnText'),

    modeSpecBadge: document.getElementById('modeSpecBadge'),
    mixBreakdownNote: document.getElementById('mixBreakdownNote'),
    humanPowerSlider: document.getElementById('humanPowerSlider'),
    humanPowerVal: document.getElementById('humanPowerVal'),
    eqContextLabel: document.getElementById('eqContextLabel'),
    eqTotalW: document.getElementById('eqTotalW'),
    eqMotorW: document.getElementById('eqMotorW'),
    eqHumanW: document.getElementById('eqHumanW'),
    eqRouteAvg: document.getElementById('eqRouteAvg'),
    powerBarMotor: document.getElementById('powerBarMotor'),
    powerBarHuman: document.getElementById('powerBarHuman'),

    profilesRow: document.getElementById('profilesRow'),
    saveProfileBtn: document.getElementById('saveProfileBtn'),
    systemWeightBadge: document.getElementById('systemWeightBadge'),
    riderKgSlider: document.getElementById('riderKgSlider'),
    riderKgVal: document.getElementById('riderKgVal'),
    cargoKgSlider: document.getElementById('cargoKgSlider'),
    cargoKgVal: document.getElementById('cargoKgVal'),
    weightBreakdownNote: document.getElementById('weightBreakdownNote'),
    tireSelect: document.getElementById('tireSelect'),

    batterySummaryBadge: document.getElementById('batterySummaryBadge'),
    singleWhText: document.getElementById('singleWhText'),
    dualBatteryToggle: document.getElementById('dualBatteryToggle'),
    startSocSlider: document.getElementById('startSocSlider'),
    startSocVal: document.getElementById('startSocVal'),

    autoWeatherToggle: document.getElementById('autoWeatherToggle'),
    weatherSummaryText: document.getElementById('weatherSummaryText'),
    windSlider: document.getElementById('windSlider'),
    windVal: document.getElementById('windVal'),
    tempSlider: document.getElementById('tempSlider'),
    tempVal: document.getElementById('tempVal'),
    batteryWhSlider: document.getElementById('batteryWhSlider'),
    batteryWhVal: document.getElementById('batteryWhVal'),
    bikeKgSlider: document.getElementById('bikeKgSlider'),
    bikeKgVal: document.getElementById('bikeKgVal'),
    controllerAmpsSlider: document.getElementById('controllerAmpsSlider'),
    controllerAmpsVal: document.getElementById('controllerAmpsVal'),
    cutoffSlider: document.getElementById('cutoffSlider'),
    cutoffVal: document.getElementById('cutoffVal'),
    reserveSlider: document.getElementById('reserveSlider'),
    reserveVal: document.getElementById('reserveVal'),
    calibrationSlider: document.getElementById('calibrationSlider'),
    calibrationVal: document.getElementById('calibrationVal'),

    // Learning modal
    learnModal: document.getElementById('learnModal'),
    closeLearnModal: document.getElementById('closeLearnModal'),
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

    // Live Cockpit
    cockpitOverlay: document.getElementById('cockpitOverlay'),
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

  function showError(msg) {
    if (!msg) {
      el.errorBanner.classList.add('hidden');
      el.errorBanner.textContent = '';
    } else {
      el.errorBanner.textContent = msg;
      el.errorBanner.classList.remove('hidden');
    }
  }

  // --- Main Leaflet Map (Free Keyless OSM / CyclOSM / OpenTopoMap) ---
  const map = L.map('map', { zoomControl: true, attributionControl: true }).setView([47.92, 11.66], 10);

  function createBaseLayers() {
    const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      referrerPolicy: 'no-referrer-when-downgrade',
      attribution: '&copy; OpenStreetMap',
    });
    const cyclo = L.tileLayer('https://{s}.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png', {
      maxZoom: 20,
      subdomains: 'abc',
      referrerPolicy: 'no-referrer-when-downgrade',
      attribution: '&copy; OpenStreetMap · CyclOSM',
    });
    const topo = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
      maxZoom: 17,
      subdomains: 'abc',
      referrerPolicy: 'no-referrer-when-downgrade',
      attribution: '&copy; OpenStreetMap · OpenTopoMap',
    });
    return { osm, cyclo, topo };
  }

  const baseLayers = createBaseLayers();
  baseLayers.osm.addTo(map);
  L.control
    .layers(
      {
        'Standard (OSM)': baseLayers.osm,
        'Radkarte (CyclOSM)': baseLayers.cyclo,
        'Topo (Höhenlinien)': baseLayers.topo,
      },
      null,
      { position: 'topright', collapsed: true }
    )
    .addTo(map);

  const routeLayerGroup = L.layerGroup().addTo(map);
  const markersLayerGroup = L.layerGroup().addTo(map);
  const stopLayerGroup = L.layerGroup().addTo(map);
  let scrubMarker = null;

  function makePinIcon(cls, text) {
    return L.divIcon({
      className: '',
      html: `<div class="custom-pin ${cls}"><span>${text}</span></div>`,
      iconSize: [28, 28],
      iconAnchor: [14, 28],
    });
  }

  function makeChargeIcon(num) {
    return L.divIcon({
      className: '',
      html: `<div class="charge-pin" title="Ladestopp ${num}">⚡</div>`,
      iconSize: [30, 30],
      iconAnchor: [15, 15],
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
        icon: L.divIcon({ className: '', html: '<div class="scrub-pin"></div>', iconSize: [16, 16], iconAnchor: [8, 8] }),
      }).addTo(map);
    } else {
      scrubMarker.setLatLng([lat, lon]);
    }
  }

  map.on('click', async (ev) => {
    if (!state.pickMode) return;
    const { lat, lng } = ev.latlng;
    const mode = state.pickMode;
    setPickMode(null);

    let label = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
    try {
      const d = await Api.reverseGeocode(lat, lng);
      if (d.label) label = d.label;
    } catch {
      // keep coords
    }

    if (mode === 'start') {
      state.start = { label, lat, lon: lng };
      el.startInput.value = label;
    } else {
      state.end = { label, lat, lon: lng };
      el.endInput.value = label;
    }
    fetchAndSimulateRoute();
  });

  function setPickMode(mode) {
    state.pickMode = mode;
    el.pickStartBtn.classList.toggle('active', mode === 'start');
    el.pickEndBtn.classList.toggle('active', mode === 'end');
    if (mode) {
      el.mapPickHint.textContent = mode === 'start' ? 'Tippe für Startpunkt (A)' : 'Tippe für Zielpunkt (B)';
      el.mapPickHint.classList.remove('hidden');
      map.getContainer().style.cursor = 'crosshair';
    } else {
      el.mapPickHint.classList.add('hidden');
      map.getContainer().style.cursor = '';
    }
  }

  // --- Bike Profiles UI ---
  function renderProfiles() {
    const all = [...Physics.DEFAULT_PROFILES, ...state.customProfiles];
    el.profilesRow.innerHTML = '';
    for (const p of all) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `profile-chip ${state.config.activeProfileId === p.id ? 'active' : ''}`;
      chip.innerHTML = `<span>${p.name}</span>${p.builtin ? '' : '<span class="profile-del" title="Profil löschen">✕</span>'}`;
      chip.addEventListener('click', (e) => {
        if (e.target.classList.contains('profile-del')) {
          e.stopPropagation();
          state.customProfiles = state.customProfiles.filter((cp) => cp.id !== p.id);
          saveJson(STORAGE_PROFILES, state.customProfiles);
          if (state.config.activeProfileId === p.id) state.config.activeProfileId = null;
          renderProfiles();
          return;
        }
        state.config = { ...state.config, ...p.patch, activeProfileId: p.id };
        onConfigChange(false);
      });
      el.profilesRow.appendChild(chip);
    }
  }

  el.saveProfileBtn.addEventListener('click', () => {
    const name = window.prompt('Name für dein Bike-/Setup-Profil (z. B. „Michaels E-MTB“ oder „Omnium Anhänger“):');
    if (!name || !name.trim()) return;
    const id = `custom_${Date.now()}`;
    const c = state.config;
    state.customProfiles.push({
      id,
      name: name.trim().slice(0, 26),
      builtin: false,
      patch: {
        riderKg: c.riderKg,
        bikeKg: c.bikeKg,
        cargoKg: c.cargoKg,
        tirePreset: c.tirePreset,
        aeroPreset: c.aeroPreset,
        stopGoPreset: c.stopGoPreset,
        batteryWh: c.batteryWh,
        dualBattery: c.dualBattery,
        assistMode: c.assistMode,
        maxControllerAmps: c.maxControllerAmps,
      },
    });
    state.config.activeProfileId = id;
    saveJson(STORAGE_PROFILES, state.customProfiles);
    saveJson(STORAGE_CFG, state.config);
    renderProfiles();
  });

  // --- Sync Controls UI ---
  function syncControlsUI() {
    const c = state.config;
    const modeSpec = Physics.ASSIST_MODES[c.assistMode] || Physics.ASSIST_MODES.tour;
    const totalWh = c.batteryWh * (c.dualBattery ? 2 : 1);
    const totalAh = totalWh / 48;
    const sysWeight = c.riderKg + c.bikeKg + c.cargoKg + (c.dualBattery ? Physics.BATTERY_PACK_WEIGHT_KG : 0);

    el.startInput.value = state.start.label;
    el.endInput.value = state.end.label;
    el.roundTripToggle.checked = Boolean(c.roundTrip);

    document.querySelectorAll('[data-route-profile]').forEach((b) => b.classList.toggle('active', b.dataset.routeProfile === c.routeProfile));
    document.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('active', b.dataset.mode === c.assistMode));
    document.querySelectorAll('[data-human]').forEach((b) => b.classList.toggle('active', Number(b.dataset.human) === Number(c.humanPowerW)));
    document.querySelectorAll('[data-aero]').forEach((b) => b.classList.toggle('active', b.dataset.aero === c.aeroPreset));
    document.querySelectorAll('[data-stopgo]').forEach((b) => b.classList.toggle('active', b.dataset.stopgo === c.stopGoPreset));
    document.querySelectorAll('[data-charger]').forEach((b) => b.classList.toggle('active', Number(b.dataset.charger) === Number(c.chargerAmps)));

    el.modeSpecBadge.textContent = modeSpec.isDynamic ? 'Auto-Mix · Dynamisch' : `${modeSpec.label} · ${Math.round(modeSpec.factor * 100)} %`;
    el.humanPowerSlider.value = c.humanPowerW;
    el.humanPowerVal.textContent = `${c.humanPowerW} W`;

    const maxCtrlMechW = c.maxControllerAmps * 48 * 0.80;
    const estMotorW = modeSpec.isDynamic
      ? Math.round(Math.min(c.humanPowerW * Physics.ASSIST_MODES.sport_plus.factor, Physics.ASSIST_MODES.sport_plus.maxMechW, maxCtrlMechW))
      : Math.round(Math.min(c.humanPowerW * modeSpec.factor, modeSpec.maxMechW, maxCtrlMechW));
    if (el.eqContextLabel) {
      el.eqContextLabel.textContent = modeSpec.isDynamic ? '(Auto-Mix Peak am Berg)' : `(${modeSpec.label} unter ${c.cutoffKmh} km/h)`;
    }
    updatePowerBar(estMotorW, c.humanPowerW, estMotorW + c.humanPowerW);

    el.riderKgSlider.value = c.riderKg;
    el.riderKgVal.textContent = `${c.riderKg} kg`;
    el.cargoKgSlider.value = c.cargoKg;
    el.cargoKgVal.textContent = `${c.cargoKg} kg`;
    el.systemWeightBadge.textContent = `${fmtDe(sysWeight, 1)} kg`;
    el.weightBreakdownNote.innerHTML = `Rad ${fmtDe(c.bikeKg, 1)} kg + Fahrer ${c.riderKg} kg + Ladung ${c.cargoKg} kg${c.dualBattery ? ' + Zweitakku 4,0 kg' : ''} = <strong>${fmtDe(sysWeight, 1)} kg</strong>`;
    el.tireSelect.value = c.tirePreset;

    el.dualBatteryToggle.checked = c.dualBattery;
    el.headerDualBtn.setAttribute('aria-pressed', String(c.dualBattery));
    el.headerDualLabel.textContent = c.dualBattery ? `${totalWh} Wh Dual` : `${totalWh} Wh`;
    el.batterySummaryBadge.textContent = `${totalWh} Wh · ${fmtDe(totalAh, 0)} Ah`;
    el.singleWhText.textContent = String(c.batteryWh);

    const t5 = Physics.calculateChargeTimeMinutes(0, 80, c.batteryWh, 5, c.dualBattery);
    const t3 = Physics.calculateChargeTimeMinutes(0, 80, c.batteryWh, 3, c.dualBattery);
    const btn5 = document.querySelector('[data-charger="5"] small');
    const btn3 = document.querySelector('[data-charger="3"] small');
    if (btn5) btn5.textContent = `~250 W · 0→80 % ca. ${fmtDe(t5 / 60, 1)} h`;
    if (btn3) btn3.textContent = `~150 W · 0→80 % ca. ${fmtDe(t3 / 60, 1)} h`;

    el.startSocSlider.value = c.startSocPct;
    el.startSocVal.textContent = `${c.startSocPct} %`;

    el.autoWeatherToggle.checked = c.autoWeather;
    el.windSlider.value = Math.round(c.windSpeedKmh);
    el.windVal.textContent = `${Math.round(c.windSpeedKmh)} km/h`;
    el.tempSlider.value = Math.round(c.temperatureC);
    el.tempVal.textContent = `${Math.round(c.temperatureC)} °C`;
    el.windSlider.disabled = c.autoWeather;
    el.tempSlider.disabled = c.autoWeather;

    el.batteryWhSlider.value = c.batteryWh;
    el.batteryWhVal.textContent = `${c.batteryWh} Wh`;
    el.bikeKgSlider.value = c.bikeKg;
    el.bikeKgVal.textContent = `${fmtDe(c.bikeKg, 1)} kg`;
    el.controllerAmpsSlider.value = c.maxControllerAmps;
    el.controllerAmpsVal.textContent = `${c.maxControllerAmps} A`;
    el.cutoffSlider.value = c.cutoffKmh;
    el.cutoffVal.textContent = `${c.cutoffKmh} km/h`;
    el.reserveSlider.value = c.reserveSocPct;
    el.reserveVal.textContent = `${c.reserveSocPct} %`;
    el.calibrationSlider.value = c.calibrationPct;
    el.calibrationVal.textContent = `${c.calibrationPct > 0 ? '+' : ''}${c.calibrationPct} %`;

    // Learning button subtitle
    const ls = state.learningStats;
    if (ls.count === 0) {
      el.learnBtnSub.textContent = 'Noch keine Fahrten · Modell bereit';
    } else {
      const sign = ls.learnedCalibrationPct > 0 ? '+' : '';
      const activeTag = c.useLearnedCalibration ? 'aktiv' : 'pausiert';
      el.learnBtnSub.textContent = `${ls.count} Fahrt${ls.count > 1 ? 'en' : ''} · ${sign}${fmtDe(ls.learnedCalibrationPct, 1)} % (${activeTag})`;
    }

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

  // --- Map Rendering ---
  function renderMap(fitView = false) {
    routeLayerGroup.clearLayers();
    markersLayerGroup.clearLayers();
    stopLayerGroup.clearLayers();

    if (!state.result || !state.result.coordinates || state.result.coordinates.length < 2) return;

    const pts = state.result.profilePoints;
    for (let i = 0; i < pts.length - 1; i++) {
      const p1 = pts[i];
      const p2 = pts[i + 1];
      let color = '#1254C4';
      if (p2.gradePct > 7) color = '#DC3220';
      else if (p2.gradePct > 3) color = '#D97706';

      L.polyline([[p1.lat, p1.lon], [p2.lat, p2.lon]], {
        color,
        weight: 5,
        opacity: 0.92,
        lineCap: 'round',
      }).addTo(routeLayerGroup);
    }

    const baseCoords = state.baseCoordinates;
    const startCoord = baseCoords[0];
    const endCoord = baseCoords[baseCoords.length - 1];

    L.marker([startCoord[1], startCoord[0]], { icon: makePinIcon('pin-a', state.result.isRoundTrip ? 'A⇄' : 'A') })
      .bindPopup(`<strong>${state.result.isRoundTrip ? 'Start & Ziel' : 'Start'}:</strong> ${state.start.label}`)
      .addTo(markersLayerGroup);

    L.marker([endCoord[1], endCoord[0]], { icon: makePinIcon(state.result.isRoundTrip ? 'pin-turn' : 'pin-b', state.result.isRoundTrip ? '↺' : 'B') })
      .bindPopup(`<strong>${state.result.isRoundTrip ? 'Wendepunkt' : 'Ziel'}:</strong> ${state.end.label}`)
      .addTo(markersLayerGroup);

    renderStopMarkers();

    if (fitView) {
      const bounds = L.latLngBounds(baseCoords.map((c) => [c[1], c[0]]));
      map.fitBounds(bounds, { padding: [32, 32] });
    }
  }

  function renderStopMarkers() {
    stopLayerGroup.clearLayers();
    if (!state.result) return;

    for (const stop of state.result.plannedStops) {
      const chosenPoi = state.selectedPois.get(stop.index);
      const lat = chosenPoi ? chosenPoi.lat : stop.lat;
      const lon = chosenPoi ? chosenPoi.lon : stop.lon;
      const title = chosenPoi ? chosenPoi.name : `Ladestopp ${stop.index} (km ${fmtDe(stop.distKm, 1)})`;

      L.marker([lat, lon], { icon: makeChargeIcon(stop.index), zIndexOffset: 600 })
        .bindPopup(
          `<strong>⚡ ${title}</strong><br/>Ankunft ~${stop.arrivalSocPct}% → Laden auf ${stop.targetSocPct}%<br/>Dauer: ca. <strong>${fmtDuration(stop.chargeMinutes)}</strong> (${state.config.chargerAmps} A)`
        )
        .addTo(stopLayerGroup);

      const pois = state.stopPois.get(stop.index) || [];
      for (const poi of pois.slice(0, 4)) {
        if (chosenPoi && chosenPoi.id === poi.id) continue;
        L.marker([poi.lat, poi.lon], { icon: makePoiIcon(poi.category) })
          .bindPopup(`<strong>${poi.name}</strong><br/>${poi.detail || 'Ladeoption in der Nähe'} (${poi.distanceM} m)`)
          .addTo(stopLayerGroup);
      }
    }
  }

  // --- Elevation & Battery Chart ---
  function renderProfileChart() {
    const svg = el.profileChart;
    const res = state.result;
    if (!res || !res.profilePoints || res.profilePoints.length < 2) {
      svg.innerHTML = '';
      return;
    }

    const pts = res.profilePoints;
    const W = 640, H = 220, padL = 36, padR = 34, padT = 16, padB = 26;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const maxDist = Math.max(0.1, res.totalDistKm);
    const elevs = pts.map((p) => p.elevM);
    const minElev = Math.min(...elevs);
    const maxElev = Math.max(...elevs);
    const elevSpan = Math.max(30, maxElev - minElev);
    const yElevMin = Math.floor((minElev - elevSpan * 0.08) / 10) * 10;
    const yElevMax = Math.ceil((maxElev + elevSpan * 0.14) / 10) * 10;

    const xOf = (dKm) => padL + (dKm / maxDist) * plotW;
    const yElev = (m) => padT + plotH - ((m - yElevMin) / Math.max(1, yElevMax - yElevMin)) * plotH;
    const ySoc = (pct) => padT + plotH - (Math.max(0, Math.min(100, pct)) / 100) * plotH;

    const elevPathPts = pts.map((p) => `${xOf(p.distKm).toFixed(1)},${yElev(p.elevM).toFixed(1)}`);
    const elevArea = `M ${padL},${padT + plotH} L ${elevPathPts.join(' L ')} L ${(padL + plotW).toFixed(1)},${padT + plotH} Z`;
    const elevLine = `M ${elevPathPts.join(' L ')}`;
    const socPath = `M ${pts.map((p) => `${xOf(p.distKm).toFixed(1)},${ySoc(p.socPct).toFixed(1)}`).join(' L ')}`;
    const resY = ySoc(state.config.reserveSocPct);

    let turnaroundSvg = '';
    if (res.isRoundTrip && res.turnaroundDistKm) {
      const tx = xOf(res.turnaroundDistKm).toFixed(1);
      turnaroundSvg = `
        <line x1="${tx}" y1="${padT}" x2="${tx}" y2="${padT + plotH}" stroke="#D9632B" stroke-width="1.6" stroke-dasharray="3 3" />
        <text x="${tx}" y="${padT - 4}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#D9632B">↺ Wende</text>
      `;
    }

    const stopLines = (res.plannedStops || [])
      .map((s) => {
        const sx = xOf(s.distKm).toFixed(1);
        return `
          <line x1="${sx}" y1="${padT}" x2="${sx}" y2="${padT + plotH}" stroke="#D97706" stroke-width="1.5" stroke-dasharray="4 3" />
          <circle cx="${sx}" cy="${ySoc(s.arrivalSocPct).toFixed(1)}" r="4.5" fill="#F5C700" stroke="#161618" stroke-width="1.5" />
          <text x="${sx}" y="${padT - 4}" text-anchor="middle" font-size="10" font-weight="700" fill="#854D0E">⚡${s.index}</text>
        `;
      })
      .join('');

    let xTicksSvg = '';
    for (let t = 0; t <= 4; t++) {
      const km = (maxDist * t) / 4;
      xTicksSvg += `<text x="${xOf(km).toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="10" fill="#71717A" font-family="JetBrains Mono, monospace">${fmtDe(km, km >= 20 ? 0 : 1)} km</text>`;
    }

    const midElev = Math.round((yElevMin + yElevMax) / 2);
    svg.innerHTML = `
      <defs>
        <linearGradient id="elevFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#161618" stop-opacity="0.22" />
          <stop offset="100%" stop-color="#161618" stop-opacity="0.03" />
        </linearGradient>
      </defs>
      <line x1="${padL}" y1="${padT}" x2="${padL + plotW}" y2="${padT}" stroke="rgba(22,22,24,0.08)" />
      <line x1="${padL}" y1="${(padT + plotH / 2).toFixed(1)}" x2="${padL + plotW}" y2="${(padT + plotH / 2).toFixed(1)}" stroke="rgba(22,22,24,0.08)" />
      <line x1="${padL}" y1="${padT + plotH}" x2="${padL + plotW}" y2="${padT + plotH}" stroke="rgba(22,22,24,0.16)" />

      <path d="${elevArea}" fill="url(#elevFill)" />
      <path d="${elevLine}" fill="none" stroke="#52525B" stroke-width="1.6" />

      <line x1="${padL}" y1="${resY.toFixed(1)}" x2="${padL + plotW}" y2="${resY.toFixed(1)}" stroke="#DC3220" stroke-width="1.1" stroke-dasharray="4 4" opacity="0.7" />
      <path d="${socPath}" fill="none" stroke="#1254C4" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="round" />

      ${turnaroundSvg}
      ${stopLines}

      <text x="${padL - 5}" y="${padT + 4}" text-anchor="end" font-size="9.5" fill="#71717A" font-family="JetBrains Mono, monospace">${Math.round(yElevMax)}m</text>
      <text x="${padL - 5}" y="${(padT + plotH / 2 + 3).toFixed(1)}" text-anchor="end" font-size="9.5" fill="#71717A" font-family="JetBrains Mono, monospace">${midElev}m</text>
      <text x="${padL - 5}" y="${padT + plotH}" text-anchor="end" font-size="9.5" fill="#71717A" font-family="JetBrains Mono, monospace">${Math.round(yElevMin)}m</text>

      <text x="${padL + plotW + 5}" y="${padT + 4}" text-anchor="start" font-size="9.5" fill="#1254C4" font-family="JetBrains Mono, monospace">100%</text>
      <text x="${padL + plotW + 5}" y="${(padT + plotH / 2 + 3).toFixed(1)}" text-anchor="start" font-size="9.5" fill="#1254C4" font-family="JetBrains Mono, monospace">50%</text>
      <text x="${padL + plotW + 5}" y="${padT + plotH}" text-anchor="start" font-size="9.5" fill="#DC3220" font-family="JetBrains Mono, monospace">0%</text>

      ${xTicksSvg}

      <line id="scrubGuide" x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="#161618" stroke-width="1.3" opacity="0" />
      <circle id="scrubDotSoc" cx="${padL}" cy="${padT}" r="4.5" fill="#F5C700" stroke="#161618" stroke-width="1.8" opacity="0" />
    `;

    updateChartReadout(pts[pts.length - 1], false);
  }

  function updateChartReadout(pt, moveMap = true) {
    if (!pt) return;
    const modeTag = state.config.assistMode === 'mix' && pt.usedModeId ? ` · ${Physics.ASSIST_MODES[pt.usedModeId]?.label || ''}` : '';
    el.readoutKm.textContent = `km ${fmtDe(pt.distKm, 1)}`;
    el.readoutElev.textContent = `${Math.round(pt.elevM)} m`;
    el.readoutGrade.textContent = `${pt.gradePct >= 0 ? '+' : ''}${fmtDe(pt.gradePct, 1)} %`;
    el.readoutSoc.textContent = `Akku ${Math.max(0, Math.round(pt.socPct))} %`;
    el.readoutPower.textContent = `${Math.round(pt.motorW)}W Mot + ${Math.round(pt.humanW)}W Du${modeTag}`;
    if (moveMap) setScrubMarker(pt.lat, pt.lon);
  }

  function handleChartScrub(clientX) {
    const res = state.result;
    if (!res || !res.profilePoints || res.profilePoints.length < 2) return;
    const rect = el.chartWrap.getBoundingClientRect();
    const relX = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const norm = Math.max(0, Math.min(1, (relX * 640 - 36) / (640 - 70)));
    const targetKm = norm * res.totalDistKm;

    let closest = res.profilePoints[0];
    let bestDiff = Infinity;
    for (const pt of res.profilePoints) {
      const diff = Math.abs(pt.distKm - targetKm);
      if (diff < bestDiff) {
        bestDiff = diff;
        closest = pt;
      }
    }

    const guide = document.getElementById('scrubGuide');
    const dot = document.getElementById('scrubDotSoc');
    if (guide && dot) {
      const x = 36 + (closest.distKm / Math.max(0.1, res.totalDistKm)) * 570;
      const y = 16 + 178 - (Math.max(0, Math.min(100, closest.socPct)) / 100) * 178;
      guide.setAttribute('x1', x.toFixed(1));
      guide.setAttribute('x2', x.toFixed(1));
      guide.setAttribute('opacity', '0.75');
      dot.setAttribute('cx', x.toFixed(1));
      dot.setAttribute('cy', y.toFixed(1));
      dot.setAttribute('opacity', '1');
    }
    updateChartReadout(closest, true);
  }

  el.chartWrap.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse' || e.buttons > 0) handleChartScrub(e.clientX);
  });
  el.chartWrap.addEventListener('pointerdown', (e) => handleChartScrub(e.clientX));

  // --- Charging Stops ---
  async function loadChargersForStops(stops) {
    if (!stops || stops.length === 0) return;
    await Promise.all(
      stops.map(async (stop) => {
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
        } catch {
          // optional
        }
      })
    );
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
    el.stopsCountBadge.textContent = n === 1 ? '1 Ladestopp' : `${n} Ladestopps`;
    el.stopsHint.textContent = `${state.config.chargerAmps} A Ladegerät · 48V CC/CV-Kurve (80 %-Sweet-Spot)`;
    el.stopsList.innerHTML = '';

    for (const stop of res.plannedStops) {
      const pois = state.stopPois.get(stop.index);
      const selectedPoi = state.selectedPois.get(stop.index);
      stop.selectedPoi = selectedPoi;

      const card = document.createElement('div');
      card.className = 'stop-item';
      card.innerHTML = `
        <div class="stop-head">
          <span class="stop-title">⚡ Ladestopp ${stop.index} · bei km ${fmtDe(stop.distKm, 1)} (${stop.elevM} m)</span>
          <span class="mono-badge">+${stop.addedWh} Wh</span>
        </div>
        <div class="stop-meta-grid">
          <div class="stop-stat"><span>Ankunft → Ziel</span><strong>${stop.arrivalSocPct} % → ${stop.targetSocPct} %</strong></div>
          <div class="stop-stat"><span>Empfohlene Zeit</span><strong>${fmtDuration(stop.chargeMinutes)}</strong></div>
          <div class="stop-stat"><span>80 % / 100 %</span><strong>${fmtDuration(stop.chargeMinTo80)} / ${fmtDuration(stop.chargeMinTo100)}</strong></div>
        </div>
      `;

      const poiWrap = document.createElement('div');
      poiWrap.className = 'poi-list';
      if (!pois) {
        poiWrap.innerHTML = `<p class="micro-note">Suche E-Bike-Ladestationen &amp; Cafés (OpenStreetMap)…</p>`;
      } else if (pois.length === 0) {
        poiWrap.innerHTML = `<p class="micro-note">Keine eingetragene E-Bike-Ladestation im 3,5-km-Umkreis — im nächsten Café/Gasthof nach Schuko 230V fragen.</p>`;
      } else {
        for (const poi of pois.slice(0, 4)) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `poi-btn ${selectedPoi && selectedPoi.id === poi.id ? 'selected' : ''}`;
          const catLabel = poi.category === 'ebike_charger' ? '⚡ E-Bike Station' : poi.category === 'bike_shop' ? '🔧 Fahrradladen' : '☕ Café';
          btn.innerHTML = `
            <div>
              <span class="poi-name">${poi.name}</span>
              <span class="poi-detail">${poi.detail ? `${poi.detail} · ` : ''}${poi.distanceM} m entfernt</span>
            </div>
            <span class="poi-tag ${poi.category === 'ebike_charger' ? 'charger' : ''}">${catLabel}</span>
          `;
          btn.addEventListener('click', () => {
            state.selectedPois.set(stop.index, poi);
            stop.selectedPoi = poi;
            renderStopsList();
            renderStopMarkers();
            map.setView([poi.lat, poi.lon], Math.max(map.getZoom(), 14), { animate: true });
          });
          poiWrap.appendChild(btn);
        }
      }
      card.appendChild(poiWrap);
      el.stopsList.appendChild(card);
    }
  }

  // --- Simulation & UI Update ---
  function runSimulation(fitMap = false) {
    if (!state.baseCoordinates || state.baseCoordinates.length < 2) return;

    refreshLearning();
    const res = Physics.simulateRoute(state.baseCoordinates, state.config);
    state.result = res;
    state.alternative = Physics.findSmartAlternative(state.baseCoordinates, state.config, res);

    // KPIs
    el.kpiDuration.textContent = fmtDuration(res.rideMinutes);
    el.kpiDurationSub.textContent =
      res.chargeMinutes > 0
        ? `+ ${fmtDuration(res.chargeMinutes)} Laden · Ø ${fmtDe(res.avgSpeedKmh, 1)} km/h`
        : `Ø ${fmtDe(res.avgSpeedKmh, 1)} km/h · nonstop`;

    if (res.needsCharging) {
      el.kpiSoc.textContent = `${res.finalSocPct} %`;
      el.kpiSocSub.textContent = `Ohne Laden: ${res.endSocWithoutCharging} % · RW ~${Math.round(res.estRangeKm)} km`;
    } else {
      el.kpiSoc.textContent = `${res.endSocWithoutCharging} %`;
      el.kpiSocSub.textContent = `${res.totalEnergyWh} Wh · RW ~${Math.round(res.estRangeKm)} km`;
    }

    el.kpiBatteryCard.classList.remove('is-ok', 'is-warn', 'is-low');
    if (res.needsCharging) el.kpiBatteryCard.classList.add('is-low');
    else if (res.endSocWithoutCharging < state.config.reserveSocPct + 12) el.kpiBatteryCard.classList.add('is-warn');
    else el.kpiBatteryCard.classList.add('is-ok');

    el.kpiDist.textContent = `${fmtDe(res.totalDistKm, 1)} km`;
    el.kpiElevSub.textContent = `↗ ${res.totalAscentM} m · ↘ ${res.totalDescentM} m`;
    el.kpiWhKm.textContent = `${fmtDe(res.whPerKm, 1)} Wh/km`;
    el.kpiPowerSub.textContent = `Mot ${res.avgMotorW}W + Du ${res.avgHumanW}W`;

    if (el.eqRouteAvg) {
      el.eqRouteAvg.textContent = `Ø auf dieser Route: ${res.avgMotorW} W Motor + ${res.avgHumanW} W Mensch = ${res.avgTotalW} W (inkl. ${state.config.cutoffKmh} km/h & Gefälle)`;
    }

    // Round-trip note
    if (res.isRoundTrip) {
      el.roundTripNote.innerHTML = `Hinweg: <strong>−${res.outboundUsedPct} %</strong> · Rückweg: <strong>−${res.returnUsedPct} %</strong> (Wende bei km ${fmtDe(res.turnaroundDistKm, 1)})`;
      el.chartHintText.textContent = `Rundtour inkl. Wendepunkt bei km ${fmtDe(res.turnaroundDistKm, 1)} · Tippen für Details`;
    } else {
      el.roundTripNote.textContent = 'Berechnet Hin- & Rückweg inkl. umgekehrtem Wind & Profil';
      el.chartHintText.textContent = 'Tippen oder ziehen für Live-Details auf der Karte';
    }

    // Auto-Mix breakdown
    if (state.config.assistMode === 'mix' && res.mixBreakdown) {
      const m = res.mixBreakdown;
      el.mixBreakdownNote.textContent = `⚡ Auto-Mix aktiv: ${m.ecoPct} % Eco (Flach) · ${m.tourPct} % Tour (Hügel) · ${m.sportPct} % Sport/Sport+ (Berg)`;
      el.mixBreakdownNote.classList.remove('hidden');
    } else {
      el.mixBreakdownNote.classList.add('hidden');
    }

    // Steepest Ramp Badge
    if (res.steepestRamp && res.steepestRamp.gradePct >= 3) {
      el.rampBadge.textContent = `⛰️ Max. ${fmtDe(res.steepestRamp.gradePct, 1)} % (km ${fmtDe(res.steepestRamp.distKm, 1)})`;
      el.rampBadge.className = `ramp-pill ${res.steepestRamp.status}`;
      el.rampBadge.classList.remove('hidden');
    } else {
      el.rampBadge.classList.add('hidden');
    }

    // Weather Summary
    const windText =
      Math.abs(res.avgHeadwindKmh) < 1.5
        ? 'Windneutral'
        : res.avgHeadwindKmh > 0
        ? `Ø ${fmtDe(res.avgHeadwindKmh, 1)} km/h Gegenwind`
        : `Ø ${fmtDe(Math.abs(res.avgHeadwindKmh), 1)} km/h Rückenwind`;
    const tempNote = res.tempDeratingPct > 0 ? ` · Kälte −${res.tempDeratingPct} %` : '';
    el.weatherSummaryText.textContent = `${Math.round(state.config.temperatureC)} °C · Wind ${Math.round(state.config.windSpeedKmh)} km/h (${windText})${tempNote}`;

    renderRecommendation(res, state.alternative);

    el.exportGpxBtn.disabled = false;
    el.startCockpitBtn.disabled = false;
    el.openCockpitTopBtn.disabled = false;
    el.routeStatusBadge.textContent = `${fmtDe(res.totalDistKm, 1)} km · ${res.totalAscentM} hm${res.isRoundTrip ? ' (Hin & Zurück)' : ''}`;

    renderMap(fitMap);
    renderProfileChart();
    renderStopsList();

    if (res.needsCharging && res.plannedStops.length > 0) {
      loadChargersForStops(res.plannedStops);
    }
  }

  function renderRecommendation(res, alt) {
    const banner = el.recommendationBanner;
    banner.classList.remove('hidden', 'rec-ok', 'rec-tip', 'rec-charge');
    banner.innerHTML = '';

    if (!res.needsCharging && alt && alt.type === 'mix_savings') {
      banner.classList.add('rec-ok');
      banner.innerHTML = `
        <div class="rec-copy">
          <strong>Ziel nonstop erreichbar (${res.endSocWithoutCharging} % Restakku)</strong>
          Spar-Tipp: Mit <b>⚡ Auto-Mix</b> (Flach Eco / Berg Sport+) sparst du <b>+${alt.savedSocPct} % Akku</b> (Ankunft ${alt.arrivalSocPct} %, nur +${alt.extraMinutes} min).
        </div>
        <button type="button" class="rec-action-btn" id="applyTipBtn">⚡ Auto-Mix testen</button>
      `;
      document.getElementById('applyTipBtn').addEventListener('click', () => {
        state.config.assistMode = 'mix';
        onConfigChange(false);
      });
      return;
    }

    if (!res.needsCharging) {
      banner.classList.add('rec-ok');
      const remWh = Math.max(0, Math.round((res.endSocWithoutCharging / 100) * res.effectiveCapWh));
      const calNote = res.effectiveCalPct !== 0 ? ` · Kalibrierung ${res.effectiveCalPct > 0 ? '+' : ''}${res.effectiveCalPct} % aktiv` : '';
      banner.innerHTML = `
        <div class="rec-copy">
          <strong>Ziel nonstop erreichbar (${res.endSocWithoutCharging} % Restakku · ca. ${remWh} Wh)</strong>
          Auf Stufe <b>${res.modeSpec.label}</b> brauchst du keinen Ladestopp${calNote}.
        </div>
      `;
      return;
    }

    if (alt && (alt.type === 'auto_mix' || alt.type === 'lower_assist')) {
      banner.classList.add('rec-tip');
      banner.innerHTML = `
        <div class="rec-copy">
          <strong>Tipp: Nonstop ans Ziel mit „${alt.modeLabel}“ (${alt.arrivalSocPct} % Restakku)</strong>
          Wechselst du von <b>${res.modeSpec.label}</b> auf <b>${alt.modeLabel}</b>, sparst du ${fmtDuration(alt.savedChargeMinutes)} Laden (+${alt.extraMinutes} min Fahrzeit).
        </div>
        <button type="button" class="rec-action-btn" id="applyTipBtn">Auf ${alt.modeLabel} wechseln</button>
      `;
      document.getElementById('applyTipBtn').addEventListener('click', () => {
        state.config.assistMode = alt.modeId;
        onConfigChange(false);
      });
      return;
    }

    if (alt && alt.type === 'dual_battery') {
      banner.classList.add('rec-tip');
      banner.innerHTML = `
        <div class="rec-copy">
          <strong>Mit Dual-Akku-Mode nonstop ans Ziel (${alt.arrivalSocPct} % Restakku)</strong>
          Mit Zweitakku (${state.config.batteryWh * 2} Wh) sparst du ${fmtDuration(alt.savedChargeMinutes)} Ladezeit.
        </div>
        <button type="button" class="rec-action-btn" id="applyDualTipBtn">Dual-Akku aktivieren</button>
      `;
      document.getElementById('applyDualTipBtn').addEventListener('click', () => {
        state.config.dualBattery = true;
        onConfigChange(false);
      });
      return;
    }

    banner.classList.add('rec-charge');
    banner.innerHTML = `
      <div class="rec-copy">
        <strong>${res.plannedStops.length} Ladestopp${res.plannedStops.length > 1 ? 's' : ''} eingeplant (ca. ${fmtDuration(res.chargeMinutes)} Ladezeit)</strong>
        Gesamtzeit inkl. Laden: <b>${fmtDuration(res.totalTripMinutes)}</b> · Ankunft mit <b>${res.finalSocPct} % Restakku</b>.
      </div>
    `;
  }

  // --- Fetch Route & Weather ---
  async function fetchAndSimulateRoute() {
    if (state.loadingRoute) return;
    state.loadingRoute = true;
    showError('');
    el.calcRouteBtn.disabled = true;
    el.calcBtnText.textContent = 'Berechne Route & Höhenprofil…';
    el.routeStatusBadge.textContent = 'Routing läuft…';
    state.stopPois.clear();
    state.selectedPois.clear();

    try {
      const data = await Api.fetchRoute(state.start.lon, state.start.lat, state.end.lon, state.end.lat, state.config.routeProfile);
      if (!data || !Array.isArray(data.coordinates)) {
        throw new Error(data?.error || 'Routing fehlgeschlagen.');
      }
      state.baseCoordinates = data.coordinates;
      state.routeSource = data.source === 'brouter' ? 'BRouter' : 'OSRM + SRTM';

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
        } catch {
          // keep last weather
        }
      }

      runSimulation(true);
    } catch (err) {
      showError(err.message || 'Route konnte nicht geladen werden.');
      el.routeStatusBadge.textContent = 'Fehler beim Routing';
    } finally {
      state.loadingRoute = false;
      el.calcRouteBtn.disabled = false;
      el.calcBtnText.textContent = 'Route & Reichweite berechnen';
    }
  }

  // --- SELF-LEARNING MODAL ---
  function openLearningModal(prefillActualSoc = null) {
    refreshLearning();
    const ls = state.learningStats;
    const sign = ls.learnedCalibrationPct > 0 ? '+' : '';
    el.learnFactorVal.textContent = `${sign}${fmtDe(ls.learnedCalibrationPct, 1)} %`;
    el.learnCountVal.textContent = String(ls.count);
    el.learnMaeVal.textContent = ls.maePct !== null ? `±${fmtDe(ls.maePct, 1)} %` : '--';
    el.useLearnedToggle.checked = Boolean(state.config.useLearnedCalibration);

    if (state.result) {
      const r = state.result;
      const routeTitle = `${state.start.label.split(',')[0]} → ${state.end.label.split(',')[0]}${r.isRoundTrip ? ' (Hin & Zurück)' : ''}`;
      el.learnRoutePreview.innerHTML = `<strong>${routeTitle}</strong> · ${fmtDe(r.totalDistKm, 1)} km · ${r.totalAscentM} hm · Prognose: <strong>${state.config.startSocPct} % → ${Math.max(0, r.endSocWithoutCharging)} %</strong>`;
      el.logStartSocInput.value = state.config.startSocPct;
      el.logActualEndSocInput.value = prefillActualSoc !== null ? prefillActualSoc : Math.max(0, r.endSocWithoutCharging);
    } else {
      el.learnRoutePreview.textContent = 'Berechne zuerst eine Route, um sie nach der Fahrt zu loggen.';
    }

    renderRideLogList();
    el.learnModal.classList.remove('hidden');
  }

  function renderRideLogList() {
    el.rideLogList.innerHTML = '';
    if (state.rideLogs.length === 0) {
      el.rideLogList.innerHTML = `<p class="micro-note">Noch keine realen Fahrten gespeichert. Nach deiner ersten Tour einfach den echten Display-Akkustand hier eintragen – ab dann lernt das Modell automatisch mit!</p>`;
      return;
    }

    [...state.rideLogs].reverse().forEach((ride) => {
      const div = document.createElement('div');
      div.className = 'ride-log-item';
      const diff = ride.actualUsedPct - ride.predictedUsedPct;
      const diffTxt = `${diff > 0 ? '+' : ''}${Math.round(diff)} % Verbrauch`;
      div.innerHTML = `
        <div>
          <strong>${ride.routeName} (${fmtDe(ride.distKm, 1)} km · ${ride.ascentM} hm)</strong>
          <small>${ride.date} · Prognose −${ride.predictedUsedPct}% vs. Real −${ride.actualUsedPct}% (${diffTxt})${ride.note ? ` · ${ride.note}` : ''}</small>
        </div>
        <button type="button" class="del-log-btn" title="Eintrag löschen">✕</button>
      `;
      div.querySelector('.del-log-btn').addEventListener('click', () => {
        state.rideLogs = state.rideLogs.filter((item) => item.id !== ride.id);
        saveJson(STORAGE_LOGS, state.rideLogs);
        refreshLearning();
        saveJson(STORAGE_CFG, state.config);
        syncControlsUI();
        runSimulation(false);
        openLearningModal();
      });
      el.rideLogList.appendChild(div);
    });
  }

  el.openLearnBtn.addEventListener('click', () => openLearningModal());
  el.closeLearnModal.addEventListener('click', () => el.learnModal.classList.add('hidden'));
  el.learnModal.addEventListener('click', (e) => {
    if (e.target === el.learnModal) el.learnModal.classList.add('hidden');
  });

  el.useLearnedToggle.addEventListener('change', () => {
    state.config.useLearnedCalibration = el.useLearnedToggle.checked;
    onConfigChange(false);
  });

  el.saveRideLogBtn.addEventListener('click', () => {
    if (!state.result) return;
    const startSoc = Math.max(5, Math.min(100, Number(el.logStartSocInput.value) || 100));
    const endSoc = Math.max(0, Math.min(startSoc, Number(el.logActualEndSocInput.value) || 0));
    const actualUsedPct = Math.max(1, startSoc - endSoc);

    // Compute baseline predicted consumption WITHOUT learned factor so learning stays unbiased!
    const rawBaseline = Physics.simulateRoute(state.baseCoordinates, {
      ...state.config,
      useLearnedCalibration: false,
      startSocPct: startSoc,
    });
    const predictedUsedPct = Math.max(1, rawBaseline ? rawBaseline.predictedUsedPct : state.result.predictedUsedPct);

    const routeName = `${state.start.label.split(',')[0]} → ${state.end.label.split(',')[0]}${state.result.isRoundTrip ? ' ↺' : ''}`;
    state.rideLogs.push({
      id: Date.now(),
      date: new Date().toLocaleDateString('de-DE'),
      routeName,
      distKm: Number(state.result.totalDistKm.toFixed(1)),
      ascentM: state.result.totalAscentM,
      assistMode: state.config.assistMode,
      cargoKg: state.config.cargoKg,
      predictedUsedPct,
      actualUsedPct,
      note: el.logNoteInput.value.trim().slice(0, 80),
    });

    el.logNoteInput.value = '';
    saveJson(STORAGE_LOGS, state.rideLogs);
    refreshLearning();
    saveJson(STORAGE_CFG, state.config);
    syncControlsUI();
    runSimulation(false);
    openLearningModal();
  });

  // Backup Export / Import (JSON)
  el.exportBackupBtn.addEventListener('click', () => {
    const payload = {
      version: 2,
      exportedAt: new Date().toISOString(),
      config: state.config,
      customProfiles: state.customProfiles,
      rideLogs: state.rideLogs,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `omnium-range-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });

  el.importBackupInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (Array.isArray(data.rideLogs)) {
        state.rideLogs = data.rideLogs;
        saveJson(STORAGE_LOGS, state.rideLogs);
      }
      if (Array.isArray(data.customProfiles)) {
        state.customProfiles = data.customProfiles;
        saveJson(STORAGE_PROFILES, state.customProfiles);
      }
      if (data.config && typeof data.config === 'object') {
        state.config = { ...DEFAULT_CONFIG, ...data.config };
        saveJson(STORAGE_CFG, state.config);
      }
      refreshLearning();
      syncControlsUI();
      runSimulation(false);
      openLearningModal();
    } catch {
      window.alert('Backup-Datei konnte nicht gelesen werden.');
    }
    e.target.value = '';
  });

  // --- LIVE COCKPIT MODE (GPS Follow + Wake Lock + Turn-by-Turn + Live Battery Sync) ---
  function showCockpitToast(msg) {
    el.cockpitStatusToast.textContent = msg;
    el.cockpitStatusToast.classList.remove('hidden');
    clearTimeout(showCockpitToast._t);
    showCockpitToast._t = setTimeout(() => el.cockpitStatusToast.classList.add('hidden'), 4000);
  }

  function speakInstruction(text) {
    if (!state.cockpit.voice || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'de-DE';
      u.rate = 1.04;
      window.speechSynthesis.speak(u);
    } catch {
      // ignore speech errors
    }
  }

  async function requestWakeLock() {
    if (!('wakeLock' in navigator)) {
      el.cockpitWakePill.style.opacity = '0.45';
      el.cockpitWakePill.title = 'Display-Wachhalter nicht unterstützt';
      return;
    }
    try {
      state.cockpit.wakeLock = await navigator.wakeLock.request('screen');
      el.cockpitWakePill.style.opacity = '1';
      el.cockpitWakePill.title = 'Display bleibt wach (Wake Lock aktiv)';
    } catch {
      el.cockpitWakePill.style.opacity = '0.5';
    }
  }

  function releaseWakeLock() {
    if (state.cockpit.wakeLock) {
      state.cockpit.wakeLock.release().catch(() => {});
      state.cockpit.wakeLock = null;
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && state.cockpit.active) {
      requestWakeLock();
    }
  });

  function updateCockpitRemainingForecast() {
    if (!state.cockpit.active || !state.result) return;
    const coords = state.result.coordinates;
    const liveSoc = state.cockpit.liveSocPct;
    el.liveSocVal.textContent = `${liveSoc} %`;

    let remCoords = coords;
    let remKm = state.result.totalDistKm;

    if (state.cockpit.lastPos) {
      const proj = Physics.projectOntoRoute(
        state.cockpit.lastPos.lat,
        state.cockpit.lastPos.lon,
        coords,
        state.cockpit.maneuvers
      );
      if (proj) {
        remCoords = proj.remainingCoords;
        remKm = proj.remainingKm;
        state.cockpit.riddenKm = proj.riddenKm;

        if (proj.nextManeuver) {
          el.cockpitArrow.textContent = proj.nextManeuver.arrow;
          const dM = proj.distToNextM;
          const distLabel = dM >= 1000 ? `in ${fmtDe(dM / 1000, 1)} km` : `in ${Math.max(10, Math.round(dM / 10) * 10)} m`;
          el.cockpitDistNext.textContent = proj.nextManeuver.isGoal && dM < 60 ? 'Ziel erreicht!' : distLabel;
          el.cockpitInstruction.textContent =
            proj.offRouteM > 120
              ? `Abseits der Route (${proj.offRouteM} m) · ${proj.nextManeuver.instruction}`
              : proj.nextManeuver.instruction;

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

    // Re-simulate remaining leg from current position & current live battery %
    const remSim = Physics.simulateRoute(remCoords, {
      ...state.config,
      roundTrip: false, // remCoords already includes return leg if roundTrip was on
      startSocPct: liveSoc,
    });

    if (remSim) {
      el.ckpiRemKm.textContent = fmtDe(remKm, 1);
      el.ckpiRemElev.textContent = `↗ ${remSim.totalAscentM} m`;
      const etaDate = new Date(Date.now() + remSim.rideMinutes * 60000);
      el.ckpiEta.textContent = etaDate.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
      el.ckpiRemMin.textContent = fmtDuration(remSim.rideMinutes);
      el.ckpiGoalSoc.textContent = `${remSim.endSocWithoutCharging} %`;
      el.ckpiSocBox.classList.remove('is-ok', 'is-low');
      if (remSim.needsCharging) {
        el.ckpiSocBox.classList.add('is-low');
        const alt = Physics.findSmartAlternative(remCoords, { ...state.config, roundTrip: false, startSocPct: liveSoc }, remSim);
        el.ckpiGoalNote.textContent = alt ? `Tipp: ${alt.modeLabel}` : 'Laden nötig';
      } else {
        el.ckpiSocBox.classList.add('is-ok');
        el.ckpiGoalNote.textContent = 'nonstop OK';
      }
    }

    document.querySelectorAll('[data-cmode]').forEach((b) => {
      b.classList.toggle('active', b.dataset.cmode === state.config.assistMode);
    });
  }

  function startCockpit() {
    if (!state.result || !state.result.coordinates) return;
    state.cockpit.active = true;
    state.cockpit.liveSocPct = state.config.startSocPct;
    state.cockpit.follow = true;
    state.cockpit.lastSpokenKey = null;
    state.cockpit.maneuvers = Physics.extractManeuvers(state.result.coordinates);
    el.cockpitOverlay.classList.remove('hidden');
    el.cockpitFollowBtn.classList.add('active');

    requestWakeLock();

    // Init dedicated Leaflet map inside cockpit
    setTimeout(() => {
      if (!state.cockpit.map) {
        state.cockpit.map = L.map('cockpitMap', { zoomControl: false, attributionControl: false });
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          referrerPolicy: 'no-referrer-when-downgrade',
        }).addTo(state.cockpit.map);
        state.cockpit.routeLayer = L.layerGroup().addTo(state.cockpit.map);
        state.cockpit.map.on('dragstart', () => {
          state.cockpit.follow = false;
          el.cockpitFollowBtn.classList.remove('active');
        });
      }
      state.cockpit.map.invalidateSize();
      state.cockpit.routeLayer.clearLayers();

      const latlngs = state.result.coordinates.map((c) => [c[1], c[0]]);
      L.polyline(latlngs, { color: '#1254C4', weight: 6, opacity: 0.92 }).addTo(state.cockpit.routeLayer);
      L.marker(latlngs[latlngs.length - 1], { icon: makePinIcon('pin-b', 'B') }).addTo(state.cockpit.routeLayer);
      state.cockpit.map.fitBounds(L.latLngBounds(latlngs), { padding: [28, 28] });

      updateCockpitRemainingForecast();
    }, 60);

    // Start live GPS watch
    if ('geolocation' in navigator) {
      state.cockpit.watchId = navigator.geolocation.watchPosition(
        (pos) => {
          const lat = pos.coords.latitude;
          const lon = pos.coords.longitude;
          const speedKmh = Number.isFinite(pos.coords.speed) && pos.coords.speed >= 0 ? pos.coords.speed * 3.6 : 0;
          state.cockpit.lastPos = { lat, lon };
          el.ckpiSpeed.textContent = fmtDe(speedKmh, 1);

          if (state.cockpit.map) {
            if (!state.cockpit.riderMarker) {
              state.cockpit.riderMarker = L.marker([lat, lon], {
                zIndexOffset: 1000,
                icon: L.divIcon({ className: '', html: '<div class="gps-rider-pin"></div>', iconSize: [20, 20], iconAnchor: [10, 10] }),
              }).addTo(state.cockpit.map);
            } else {
              state.cockpit.riderMarker.setLatLng([lat, lon]);
            }
            if (state.cockpit.follow) {
              state.cockpit.map.setView([lat, lon], Math.max(state.cockpit.map.getZoom(), 15), { animate: true });
            }
          }
          updateCockpitRemainingForecast();
        },
        () => {
          showCockpitToast('GPS-Zugriff nicht aktiv – Live-Akku & Reststrecke funktionieren trotzdem.');
        },
        { enableHighAccuracy: true, maximumAge: 2000, timeout: 10000 }
      );
    } else {
      showCockpitToast('GPS nicht verfügbar auf diesem Gerät.');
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

  el.startCockpitBtn.addEventListener('click', startCockpit);
  el.openCockpitTopBtn.addEventListener('click', startCockpit);
  el.closeCockpitBtn.addEventListener('click', stopCockpit);

  el.cockpitVoiceBtn.addEventListener('click', () => {
    state.cockpit.voice = !state.cockpit.voice;
    el.cockpitVoiceBtn.setAttribute('aria-pressed', String(state.cockpit.voice));
    el.cockpitVoiceBtn.textContent = state.cockpit.voice ? '🔊' : '🔇';
  });

  el.cockpitFollowBtn.addEventListener('click', () => {
    state.cockpit.follow = true;
    el.cockpitFollowBtn.classList.add('active');
    if (state.cockpit.lastPos && state.cockpit.map) {
      state.cockpit.map.setView([state.cockpit.lastPos.lat, state.cockpit.lastPos.lon], 16, { animate: true });
    }
  });

  el.cockpitExtMapsBtn.addEventListener('click', () => {
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
    const dest = `${state.end.lat},${state.end.lon}`;
    const url = isIOS
      ? `https://maps.apple.com/?daddr=${dest}&dirflg=c`
      : `https://www.google.com/maps/dir/?api=1&destination=${dest}&travelmode=bicycling`;
    window.open(url, '_blank', 'noopener');
  });

  el.liveSocMinusBtn.addEventListener('click', () => {
    state.cockpit.liveSocPct = Math.max(5, state.cockpit.liveSocPct - 5);
    updateCockpitRemainingForecast();
  });

  el.liveSocPlusBtn.addEventListener('click', () => {
    state.cockpit.liveSocPct = Math.min(100, state.cockpit.liveSocPct + 5);
    updateCockpitRemainingForecast();
  });

  document.querySelectorAll('[data-cmode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.config.assistMode = btn.dataset.cmode;
      saveJson(STORAGE_CFG, state.config);
      syncControlsUI();
      runSimulation(false);
      updateCockpitRemainingForecast();
    });
  });

  el.cockpitFinishLearnBtn.addEventListener('click', () => {
    const finalLiveSoc = state.cockpit.liveSocPct;
    stopCockpit();
    openLearningModal(finalLiveSoc);
  });

  // --- Autocomplete & Standard Controls ---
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
            li.addEventListener('click', () => {
              inputEl.value = item.label;
              listEl.classList.add('hidden');
              onSelect(item);
            });
            listEl.appendChild(li);
          }
          listEl.classList.remove('hidden');
        } catch {
          listEl.classList.add('hidden');
        }
      }, 280);
    });
    document.addEventListener('click', (e) => {
      if (!inputEl.contains(e.target) && !listEl.contains(e.target)) listEl.classList.add('hidden');
    });
  }

  wireAutocomplete(el.startInput, el.startSuggestions, (item) => {
    state.start = { label: item.label, lat: item.lat, lon: item.lon };
    fetchAndSimulateRoute();
  });
  wireAutocomplete(el.endInput, el.endSuggestions, (item) => {
    state.end = { label: item.label, lat: item.lat, lon: item.lon };
    fetchAndSimulateRoute();
  });

  function onConfigChange(recalcRoute = false) {
    saveJson(STORAGE_CFG, state.config);
    syncControlsUI();
    if (recalcRoute) fetchAndSimulateRoute();
    else runSimulation(false);
  }

  document.querySelectorAll('[data-route-profile]').forEach((b) =>
    b.addEventListener('click', () => { state.config.routeProfile = b.dataset.routeProfile; onConfigChange(true); })
  );
  document.querySelectorAll('[data-mode]').forEach((b) =>
    b.addEventListener('click', () => { state.config.assistMode = b.dataset.mode; onConfigChange(false); })
  );
  document.querySelectorAll('[data-human]').forEach((b) =>
    b.addEventListener('click', () => { state.config.humanPowerW = Number(b.dataset.human); onConfigChange(false); })
  );
  el.humanPowerSlider.addEventListener('input', () => { state.config.humanPowerW = Number(el.humanPowerSlider.value); onConfigChange(false); });
  el.riderKgSlider.addEventListener('input', () => { state.config.riderKg = Number(el.riderKgSlider.value); onConfigChange(false); });
  el.cargoKgSlider.addEventListener('input', () => { state.config.cargoKg = Number(el.cargoKgSlider.value); state.config.activeProfileId = null; onConfigChange(false); });
  el.tireSelect.addEventListener('change', () => { state.config.tirePreset = el.tireSelect.value; state.config.activeProfileId = null; onConfigChange(false); });
  document.querySelectorAll('[data-aero]').forEach((b) =>
    b.addEventListener('click', () => { state.config.aeroPreset = b.dataset.aero; state.config.activeProfileId = null; onConfigChange(false); })
  );
  document.querySelectorAll('[data-stopgo]').forEach((b) =>
    b.addEventListener('click', () => { state.config.stopGoPreset = b.dataset.stopgo; onConfigChange(false); })
  );
  el.roundTripToggle.addEventListener('change', () => { state.config.roundTrip = el.roundTripToggle.checked; onConfigChange(false); });
  el.dualBatteryToggle.addEventListener('change', () => { state.config.dualBattery = el.dualBatteryToggle.checked; onConfigChange(false); });
  el.headerDualBtn.addEventListener('click', () => { state.config.dualBattery = !state.config.dualBattery; onConfigChange(false); });
  document.querySelectorAll('[data-charger]').forEach((b) =>
    b.addEventListener('click', () => { state.config.chargerAmps = Number(b.dataset.charger); onConfigChange(false); })
  );
  el.startSocSlider.addEventListener('input', () => { state.config.startSocPct = Number(el.startSocSlider.value); onConfigChange(false); });
  el.autoWeatherToggle.addEventListener('change', () => { state.config.autoWeather = el.autoWeatherToggle.checked; onConfigChange(state.config.autoWeather); });
  el.windSlider.addEventListener('input', () => {
    state.config.autoWeather = false;
    state.config.windSpeedKmh = Number(el.windSlider.value);
    if (state.baseCoordinates && state.baseCoordinates.length >= 2) {
      const s = state.baseCoordinates[0];
      const e = state.baseCoordinates[state.baseCoordinates.length - 1];
      const toRad = Math.PI / 180;
      const y = Math.sin((e[0] - s[0]) * toRad) * Math.cos(e[1] * toRad);
      const x = Math.cos(s[1] * toRad) * Math.sin(e[1] * toRad) - Math.sin(s[1] * toRad) * Math.cos(e[1] * toRad) * Math.cos((e[0] - s[0]) * toRad);
      state.config.windDirectionDeg = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
    }
    onConfigChange(false);
  });
  el.tempSlider.addEventListener('input', () => { state.config.autoWeather = false; state.config.temperatureC = Number(el.tempSlider.value); onConfigChange(false); });
  el.batteryWhSlider.addEventListener('input', () => { state.config.batteryWh = Number(el.batteryWhSlider.value); onConfigChange(false); });
  el.bikeKgSlider.addEventListener('input', () => { state.config.bikeKg = Number(el.bikeKgSlider.value); onConfigChange(false); });
  el.controllerAmpsSlider.addEventListener('input', () => { state.config.maxControllerAmps = Number(el.controllerAmpsSlider.value); onConfigChange(false); });
  el.cutoffSlider.addEventListener('input', () => { state.config.cutoffKmh = Number(el.cutoffSlider.value); onConfigChange(false); });
  el.reserveSlider.addEventListener('input', () => { state.config.reserveSocPct = Number(el.reserveSlider.value); onConfigChange(false); });
  el.calibrationSlider.addEventListener('input', () => { state.config.calibrationPct = Number(el.calibrationSlider.value); onConfigChange(false); });

  el.calcRouteBtn.addEventListener('click', fetchAndSimulateRoute);
  el.swapBtn.addEventListener('click', () => {
    const tmp = state.start; state.start = state.end; state.end = tmp;
    syncControlsUI(); fetchAndSimulateRoute();
  });
  el.pickStartBtn.addEventListener('click', () => setPickMode(state.pickMode === 'start' ? null : 'start'));
  el.pickEndBtn.addEventListener('click', () => setPickMode(state.pickMode === 'end' ? null : 'end'));

  el.gpsBtn.addEventListener('click', () => {
    if (!navigator.geolocation) { showError('GPS wird nicht unterstützt.'); return; }
    el.gpsBtn.classList.add('active');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude, lon = pos.coords.longitude;
        let label = `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
        try { const d = await Api.reverseGeocode(lat, lon); if (d.label) label = d.label; } catch {}
        state.start = { label, lat, lon };
        el.startInput.value = label;
        el.gpsBtn.classList.remove('active');
        fetchAndSimulateRoute();
      },
      () => { el.gpsBtn.classList.remove('active'); showError('Standortzugriff abgelehnt oder nicht verfügbar.'); },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  });

  document.querySelectorAll('[data-demo]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const demo = DEMO_ROUTES[btn.dataset.demo];
      if (!demo) return;
      state.start = { ...demo.start };
      state.end = { ...demo.end };
      state.config.routeProfile = demo.profile;
      syncControlsUI();
      fetchAndSimulateRoute();
    });
  });

  el.fitBoundsBtn.addEventListener('click', () => {
    if (state.baseCoordinates && state.baseCoordinates.length > 1) {
      map.fitBounds(L.latLngBounds(state.baseCoordinates.map((c) => [c[1], c[0]])), { padding: [32, 32] });
    }
  });
  el.expandMapBtn.addEventListener('click', () => {
    el.mapCard.classList.toggle('expanded');
    setTimeout(() => map.invalidateSize(), 200);
  });

  el.exportGpxBtn.addEventListener('click', () => {
    if (!state.result) return;
    const xml = Physics.buildGpx(state.baseCoordinates, state.result, {
      startLabel: state.start.label,
      endLabel: state.end.label,
      chargerAmps: state.config.chargerAmps,
    });
    const blob = new Blob([xml], { type: 'application/gpx+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `omnium-v2-${Math.round(state.result.totalDistKm)}km.gpx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });

  el.installHelpBtn.addEventListener('click', () => el.installModal.classList.remove('hidden'));
  el.closeInstallModal.addEventListener('click', () => el.installModal.classList.add('hidden'));
  el.closeInstallModalBtn.addEventListener('click', () => el.installModal.classList.add('hidden'));
  el.installModal.addEventListener('click', (e) => { if (e.target === el.installModal) el.installModal.classList.add('hidden'); });

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
  }

  syncControlsUI();
  fetchAndSimulateRoute();
})();
