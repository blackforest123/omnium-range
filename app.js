(() => {
  const Physics = window.OmniumPhysics;
  const Api = window.OmniumApi;
  const STORAGE_KEY = 'omnium_range_config_v1';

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
    autoWeather: true,
    windSpeedKmh: 8,
    windDirectionDeg: 240,
    temperatureC: 15,
    routeProfile: 'trekking',
  };

  function loadConfig() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      return { ...DEFAULT_CONFIG, ...saved };
    } catch {
      return { ...DEFAULT_CONFIG };
    }
  }

  function saveConfig(cfg) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
    } catch {
      // ignore storage quota errors
    }
  }

  const state = {
    config: loadConfig(),
    start: { ...DEMO_ROUTES.munich.start },
    end: { ...DEMO_ROUTES.munich.end },
    coordinates: null,
    routeSource: null,
    result: null,
    alternative: null,
    pickMode: null, // 'start' | 'end' | null
    stopPois: new Map(), // stopIndex -> array of POIs
    selectedPois: new Map(), // stopIndex -> POI object
    loadingRoute: false,
  };

  // DOM References
  const el = {
    errorBanner: document.getElementById('errorBanner'),
    mapCard: document.getElementById('mapCard'),
    routeStatusBadge: document.getElementById('routeStatusBadge'),
    mapPickHint: document.getElementById('mapPickHint'),
    fitBoundsBtn: document.getElementById('fitBoundsBtn'),
    expandMapBtn: document.getElementById('expandMapBtn'),
    headerDualBtn: document.getElementById('headerDualBtn'),
    headerDualLabel: document.getElementById('headerDualLabel'),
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
    calcRouteBtn: document.getElementById('calcRouteBtn'),
    calcBtnText: document.getElementById('calcBtnText'),

    modeSpecBadge: document.getElementById('modeSpecBadge'),
    humanPowerSlider: document.getElementById('humanPowerSlider'),
    humanPowerVal: document.getElementById('humanPowerVal'),
    eqContextLabel: document.getElementById('eqContextLabel'),
    eqTotalW: document.getElementById('eqTotalW'),
    eqMotorW: document.getElementById('eqMotorW'),
    eqHumanW: document.getElementById('eqHumanW'),
    eqRouteAvg: document.getElementById('eqRouteAvg'),
    powerBarMotor: document.getElementById('powerBarMotor'),
    powerBarHuman: document.getElementById('powerBarHuman'),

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
  };

  // --- Formatting Helpers ---
  function fmtDuration(minutes) {
    const m = Math.max(0, Math.round(minutes));
    const h = Math.floor(m / 60);
    const rem = m % 60;
    if (h === 0) return `${rem} min`;
    return `${h} h ${String(rem).padStart(2, '0')} min`;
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

  // --- Leaflet Map Setup ---
  const map = L.map('map', {
    zoomControl: true,
    attributionControl: true,
  }).setView([47.92, 11.66], 10);

  const osmStandard = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    referrerPolicy: 'no-referrer-when-downgrade',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
  });

  const cycloOsm = L.tileLayer('https://{s}.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png', {
    maxZoom: 20,
    subdomains: 'abc',
    referrerPolicy: 'no-referrer-when-downgrade',
    attribution: '&copy; OpenStreetMap · <a href="https://www.cyclosm.org/" target="_blank" rel="noopener">CyclOSM</a>',
  });

  const openTopo = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
    maxZoom: 17,
    subdomains: 'abc',
    referrerPolicy: 'no-referrer-when-downgrade',
    attribution: '&copy; OpenStreetMap · <a href="https://opentopomap.org" target="_blank" rel="noopener">OpenTopoMap</a>',
  });

  osmStandard.addTo(map);
  L.control
    .layers(
      {
        'Standard (OSM)': osmStandard,
        'Radkarte (CyclOSM)': cycloOsm,
        'Topo (Höhenlinien)': openTopo,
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
        icon: L.divIcon({
          className: '',
          html: '<div class="scrub-pin"></div>',
          iconSize: [16, 16],
          iconAnchor: [8, 8],
        }),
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
      el.mapPickHint.textContent = mode === 'start' ? 'Tippe für Startpunkt (A) auf die Karte' : 'Tippe für Zielpunkt (B) auf die Karte';
      el.mapPickHint.classList.remove('hidden');
      map.getContainer().style.cursor = 'crosshair';
    } else {
      el.mapPickHint.classList.add('hidden');
      map.getContainer().style.cursor = '';
    }
  }

  // --- Sync Controls to UI ---
  function syncControlsUI() {
    const c = state.config;
    const modeSpec = Physics.ASSIST_MODES[c.assistMode] || Physics.ASSIST_MODES.tour;
    const totalWh = c.batteryWh * (c.dualBattery ? 2 : 1);
    const totalAh = totalWh / 48;
    const sysWeight = c.riderKg + c.bikeKg + c.cargoKg + (c.dualBattery ? Physics.BATTERY_PACK_WEIGHT_KG : 0);

    el.startInput.value = state.start.label;
    el.endInput.value = state.end.label;

    document.querySelectorAll('[data-route-profile]').forEach((b) => {
      b.classList.toggle('active', b.dataset.routeProfile === c.routeProfile);
    });
    document.querySelectorAll('[data-mode]').forEach((b) => {
      b.classList.toggle('active', b.dataset.mode === c.assistMode);
    });
    document.querySelectorAll('[data-human]').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.human) === Number(c.humanPowerW));
    });
    document.querySelectorAll('[data-aero]').forEach((b) => {
      b.classList.toggle('active', b.dataset.aero === c.aeroPreset);
    });
    document.querySelectorAll('[data-stopgo]').forEach((b) => {
      b.classList.toggle('active', b.dataset.stopgo === c.stopGoPreset);
    });
    document.querySelectorAll('[data-charger]').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.charger) === Number(c.chargerAmps));
    });

    el.modeSpecBadge.textContent = `${modeSpec.label} · ${Math.round(modeSpec.factor * 100)} %`;
    el.humanPowerSlider.value = c.humanPowerW;
    el.humanPowerVal.textContent = `${c.humanPowerW} W`;

    const maxCtrlMechW = c.maxControllerAmps * 48 * 0.80;
    const estMotorW = Math.round(Math.min(c.humanPowerW * modeSpec.factor, modeSpec.maxMechW, maxCtrlMechW));
    const estTotalW = estMotorW + c.humanPowerW;
    if (el.eqContextLabel) {
      el.eqContextLabel.textContent = `(${modeSpec.label} unter ${c.cutoffKmh} km/h)`;
    }
    updatePowerBar(estMotorW, c.humanPowerW, estTotalW);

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

    // Update charger preview durations dynamically for 720 Wh vs 1440 Wh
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
    el.controllerAmpsVal.textContent = `${c.maxControllerAmps} A (~${Math.round(c.maxControllerAmps * 48)} W)`;
    el.cutoffSlider.value = c.cutoffKmh;
    el.cutoffVal.textContent = `${c.cutoffKmh} km/h`;
    el.reserveSlider.value = c.reserveSocPct;
    el.reserveVal.textContent = `${c.reserveSocPct} %`;
    el.calibrationSlider.value = c.calibrationPct;
    el.calibrationVal.textContent = `${c.calibrationPct > 0 ? '+' : ''}${c.calibrationPct} %`;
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

    if (!state.coordinates || state.coordinates.length < 2 || !state.result) return;

    // Color-code route segments by gradient
    const pts = state.result.profilePoints;
    for (let i = 0; i < pts.length - 1; i++) {
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const grade = p2.gradePct;
      let color = '#1254C4';
      if (grade > 7) color = '#DC3220';
      else if (grade > 3) color = '#D97706';

      L.polyline(
        [
          [p1.lat, p1.lon],
          [p2.lat, p2.lon],
        ],
        {
          color,
          weight: 5,
          opacity: 0.92,
          lineCap: 'round',
        }
      ).addTo(routeLayerGroup);
    }

    const startCoord = state.coordinates[0];
    const endCoord = state.coordinates[state.coordinates.length - 1];
    L.marker([startCoord[1], startCoord[0]], { icon: makePinIcon('pin-a', 'A') })
      .bindPopup(`<strong>Start:</strong> ${state.start.label}`)
      .addTo(markersLayerGroup);
    L.marker([endCoord[1], endCoord[0]], { icon: makePinIcon('pin-b', 'B') })
      .bindPopup(`<strong>Ziel:</strong> ${state.end.label}`)
      .addTo(markersLayerGroup);

    renderStopMarkers();

    if (fitView) {
      const bounds = L.latLngBounds(state.coordinates.map((c) => [c[1], c[0]]));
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

  // --- SVG Elevation & Battery Chart (Synced with Map!) ---
  function renderProfileChart() {
    const svg = el.profileChart;
    const res = state.result;
    if (!res || !res.profilePoints || res.profilePoints.length < 2) {
      svg.innerHTML = '';
      return;
    }

    const pts = res.profilePoints;
    const W = 640;
    const H = 220;
    const padL = 36;
    const padR = 34;
    const padT = 16;
    const padB = 26;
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
    const ySoc = (pct) => {
      const clamped = Math.max(0, Math.min(100, pct));
      return padT + plotH - (clamped / 100) * plotH;
    };

    // Build elevation filled area
    const elevPathPts = pts.map((p) => `${xOf(p.distKm).toFixed(1)},${yElev(p.elevM).toFixed(1)}`);
    const elevArea = `M ${padL},${padT + plotH} L ${elevPathPts.join(' L ')} L ${(padL + plotW).toFixed(1)},${padT + plotH} Z`;
    const elevLine = `M ${elevPathPts.join(' L ')}`;

    // Build SoC line
    const socPath = `M ${pts.map((p) => `${xOf(p.distKm).toFixed(1)},${ySoc(p.socPct).toFixed(1)}`).join(' L ')}`;

    // Reserve threshold line
    const resY = ySoc(state.config.reserveSocPct);

    // Charging stop markers on chart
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

    // X-axis labels
    const ticks = 4;
    let xTicksSvg = '';
    for (let t = 0; t <= ticks; t++) {
      const km = (maxDist * t) / ticks;
      const tx = xOf(km).toFixed(1);
      xTicksSvg += `<text x="${tx}" y="${H - 6}" text-anchor="middle" font-size="10" fill="#71717A" font-family="JetBrains Mono, monospace">${fmtDe(km, km >= 20 ? 0 : 1)} km</text>`;
    }

    // Left Y-axis (Elevation m) & Right Y-axis (SoC %)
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
    el.readoutKm.textContent = `km ${fmtDe(pt.distKm, 1)}`;
    el.readoutElev.textContent = `${Math.round(pt.elevM)} m`;
    el.readoutGrade.textContent = `${pt.gradePct >= 0 ? '+' : ''}${fmtDe(pt.gradePct, 1)} %`;
    el.readoutSoc.textContent = `Akku ${Math.max(0, Math.round(pt.socPct))} %`;
    el.readoutPower.textContent = `${Math.round(pt.motorW)}W Mot + ${Math.round(pt.humanW)}W Du (${fmtDe(pt.speedKmh, 0)} km/h)`;
    if (moveMap) setScrubMarker(pt.lat, pt.lon);
  }

  function handleChartScrub(clientX) {
    const res = state.result;
    if (!res || !res.profilePoints || res.profilePoints.length < 2) return;
    const rect = el.chartWrap.getBoundingClientRect();
    const relX = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    // Map normalized x to plot region (padL=36, padR=34 of 640)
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

  // --- Charging Stops & OSM Overpass POI Loading ---
  async function loadChargersForStops(stops) {
    if (!stops || stops.length === 0) return;

    await Promise.all(
      stops.map(async (stop) => {
        const key = `${stop.lat.toFixed(3)},${stop.lon.toFixed(3)}`;
        if (state.stopPois.has(stop.index) && state.stopPois.get(stop.index)._key === key) {
          return;
        }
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
          // ignore network errors for optional POI lookup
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
    el.stopsHint.textContent = `${state.config.chargerAmps} A Ladegerät · 48V CC/CV-Kurve (80 %-Sweet-Spot optimiert)`;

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
          <div class="stop-stat">
            <span>Ankunft → Ziel</span>
            <strong>${stop.arrivalSocPct} % → ${stop.targetSocPct} %</strong>
          </div>
          <div class="stop-stat">
            <span>Empfohlene Zeit</span>
            <strong>${fmtDuration(stop.chargeMinutes)}</strong>
          </div>
          <div class="stop-stat">
            <span>80 % vs. 100 %</span>
            <strong>${fmtDuration(stop.chargeMinTo80)} / ${fmtDuration(stop.chargeMinTo100)}</strong>
          </div>
        </div>
      `;

      const poiWrap = document.createElement('div');
      poiWrap.className = 'poi-list';

      if (!pois) {
        poiWrap.innerHTML = `<p class="micro-note">Suche E-Bike-Ladestationen &amp; Cafés im Umkreis (OpenStreetMap)…</p>`;
      } else if (pois.length === 0) {
        poiWrap.innerHTML = `<p class="micro-note">Keine eingetragene E-Bike-Ladestation im 3,5-km-Umkreis gefunden — am besten im nächsten Gasthof/Café nach einer 230V-Schuko-Steckdose fragen.</p>`;
      } else {
        for (const poi of pois.slice(0, 4)) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `poi-btn ${selectedPoi && selectedPoi.id === poi.id ? 'selected' : ''}`;
          const catLabel =
            poi.category === 'ebike_charger'
              ? '⚡ E-Bike Station'
              : poi.category === 'bike_shop'
              ? '🔧 Fahrradladen'
              : '☕ Café / Steckdose';
          btn.innerHTML = `
            <div>
              <span class="poi-name">${poi.name}</span>
              <span class="poi-detail">${poi.detail ? `${poi.detail} · ` : ''}${poi.distanceM} m abseits der Route</span>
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

  // --- Run Simulation & Update All Telemetry ---
  function runSimulation(fitMap = false) {
    if (!state.coordinates || state.coordinates.length < 2) return;

    const res = Physics.simulateRoute(state.coordinates, state.config);
    state.result = res;
    state.alternative = Physics.findSmartAlternative(state.coordinates, state.config, res);

    // Update KPI Cards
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
    if (res.needsCharging) {
      el.kpiBatteryCard.classList.add('is-low');
    } else if (res.endSocWithoutCharging < state.config.reserveSocPct + 12) {
      el.kpiBatteryCard.classList.add('is-warn');
    } else {
      el.kpiBatteryCard.classList.add('is-ok');
    }

    el.kpiDist.textContent = `${fmtDe(res.totalDistKm, 1)} km`;
    el.kpiElevSub.textContent = `↗ ${res.totalAscentM} m · ↘ ${res.totalDescentM} m`;

    el.kpiWhKm.textContent = `${fmtDe(res.whPerKm, 1)} Wh/km`;
    el.kpiPowerSub.textContent = `Mot ${res.avgMotorW}W + Du ${res.avgHumanW}W`;

    if (el.eqRouteAvg) {
      el.eqRouteAvg.textContent = `Ø auf dieser Route: ${res.avgMotorW} W Motor + ${res.avgHumanW} W Mensch = ${res.avgTotalW} W (inkl. ${state.config.cutoffKmh} km/h & Gefälle)`;
    }

    // Update Weather Summary with real headwind projection
    const windText =
      Math.abs(res.avgHeadwindKmh) < 1.5
        ? 'Windneutral'
        : res.avgHeadwindKmh > 0
        ? `Ø ${fmtDe(res.avgHeadwindKmh, 1)} km/h Gegenwind`
        : `Ø ${fmtDe(Math.abs(res.avgHeadwindKmh), 1)} km/h Rückenwind`;
    const tempNote = res.tempDeratingPct > 0 ? ` · Kälteabzug −${res.tempDeratingPct} % Kapazität` : '';
    el.weatherSummaryText.textContent = `${Math.round(state.config.temperatureC)} °C · Wind ${Math.round(state.config.windSpeedKmh)} km/h (${windText})${tempNote}`;

    // Smart Recommendation Banner
    renderRecommendation(res, state.alternative);

    // Map, Chart, Stops & GPX
    el.exportGpxBtn.disabled = false;
    el.routeStatusBadge.textContent = `${fmtDe(res.totalDistKm, 1)} km · ${res.totalAscentM} hm (${state.routeSource || 'OSM'})`;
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

    if (!res.needsCharging) {
      banner.classList.add('rec-ok');
      const remWh = Math.max(0, Math.round((res.endSocWithoutCharging / 100) * res.effectiveCapWh));
      banner.innerHTML = `
        <div class="rec-copy">
          <strong>Ziel nonstop erreichbar (${res.endSocWithoutCharging} % Restakku · ca. ${remWh} Wh)</strong>
          Auf Stufe <b>${res.modeSpec.label}</b> brauchst du keinen Ladestopp${state.config.dualBattery ? ' (Dual-Akku aktiv)' : ''}.
        </div>
      `;
      return;
    }

    if (alt && alt.type === 'lower_assist') {
      banner.classList.add('rec-tip');
      banner.innerHTML = `
        <div class="rec-copy">
          <strong>Tipp: Ohne Ladestopp mit Stufe „${alt.modeLabel}“</strong>
          Wechselst du von <b>${res.modeSpec.label}</b> auf <b>${alt.modeLabel}</b>, kommst du nonstop mit <b>${alt.arrivalSocPct} % Restakku</b> an (+${alt.extraMinutes} min Fahrzeit, spart ${fmtDuration(alt.savedChargeMinutes)} Laden).
        </div>
        <button type="button" class="rec-action-btn" id="applySmartTipBtn">Auf ${alt.modeLabel} wechseln</button>
      `;
      document.getElementById('applySmartTipBtn').addEventListener('click', () => {
        state.config.assistMode = alt.modeId;
        saveConfig(state.config);
        syncControlsUI();
        runSimulation(false);
      });
      return;
    }

    if (alt && alt.type === 'dual_battery') {
      banner.classList.add('rec-tip');
      banner.innerHTML = `
        <div class="rec-copy">
          <strong>Mit Dual-Akku-Mode nonstop ans Ziel (${alt.arrivalSocPct} % Restakku)</strong>
          Mit einem Akku (${state.config.batteryWh} Wh) brauchst du ${res.plannedStops.length} Ladestopp (${fmtDuration(res.chargeMinutes)}). Mit Zweitakku (${state.config.batteryWh * 2} Wh) fährst du durch.
        </div>
        <button type="button" class="rec-action-btn" id="applyDualTipBtn">Dual-Akku aktivieren</button>
      `;
      document.getElementById('applyDualTipBtn').addEventListener('click', () => {
        state.config.dualBattery = true;
        saveConfig(state.config);
        syncControlsUI();
        runSimulation(false);
      });
      return;
    }

    banner.classList.add('rec-charge');
    banner.innerHTML = `
      <div class="rec-copy">
        <strong>${res.plannedStops.length} Ladestopp${res.plannedStops.length > 1 ? 's' : ''} eingeplant (ca. ${fmtDuration(res.chargeMinutes)} Ladezeit)</strong>
        Gesamtzeit inkl. Laden: <b>${fmtDuration(res.totalTripMinutes)}</b> · Ankunft mit <b>${res.finalSocPct} % Restakku</b>. Sieh dir die Stationen unten an.
      </div>
    `;
  }

  // --- Fetch Route + Weather from Server Proxy ---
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
      const data = await Api.fetchRoute(
        state.start.lon,
        state.start.lat,
        state.end.lon,
        state.end.lat,
        state.config.routeProfile
      );
      if (!data || !Array.isArray(data.coordinates)) {
        throw new Error(data?.error || 'Routing fehlgeschlagen.');
      }

      state.coordinates = data.coordinates;
      state.routeSource = data.source === 'brouter' ? 'BRouter' : 'OSRM + SRTM';

      // Fetch live weather at route midpoint if Auto-Weather is on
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

  // --- Autocomplete Wiring ---
  function wireAutocomplete(inputEl, listEl, onSelect) {
    let timer = null;
    inputEl.addEventListener('input', () => {
      clearTimeout(timer);
      const q = inputEl.value.trim();
      if (q.length < 3) {
        listEl.classList.add('hidden');
        return;
      }
      timer = setTimeout(async () => {
        try {
          const data = await Api.geocode(q);
          const items = data.results || [];
          if (items.length === 0) {
            listEl.classList.add('hidden');
            return;
          }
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
      if (!inputEl.contains(e.target) && !listEl.contains(e.target)) {
        listEl.classList.add('hidden');
      }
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

  // --- Event Listeners ---
  function onConfigChange(recalcRoute = false) {
    saveConfig(state.config);
    syncControlsUI();
    if (recalcRoute) {
      fetchAndSimulateRoute();
    } else {
      runSimulation(false);
    }
  }

  document.querySelectorAll('[data-route-profile]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.config.routeProfile = btn.dataset.routeProfile;
      onConfigChange(true);
    });
  });

  document.querySelectorAll('[data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.config.assistMode = btn.dataset.mode;
      onConfigChange(false);
    });
  });

  document.querySelectorAll('[data-human]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.config.humanPowerW = Number(btn.dataset.human);
      onConfigChange(false);
    });
  });

  el.humanPowerSlider.addEventListener('input', () => {
    state.config.humanPowerW = Number(el.humanPowerSlider.value);
    onConfigChange(false);
  });

  el.riderKgSlider.addEventListener('input', () => {
    state.config.riderKg = Number(el.riderKgSlider.value);
    onConfigChange(false);
  });

  el.cargoKgSlider.addEventListener('input', () => {
    state.config.cargoKg = Number(el.cargoKgSlider.value);
    onConfigChange(false);
  });

  el.tireSelect.addEventListener('change', () => {
    state.config.tirePreset = el.tireSelect.value;
    onConfigChange(false);
  });

  document.querySelectorAll('[data-aero]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.config.aeroPreset = btn.dataset.aero;
      onConfigChange(false);
    });
  });

  document.querySelectorAll('[data-stopgo]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.config.stopGoPreset = btn.dataset.stopgo;
      onConfigChange(false);
    });
  });

  el.dualBatteryToggle.addEventListener('change', () => {
    state.config.dualBattery = el.dualBatteryToggle.checked;
    onConfigChange(false);
  });

  el.headerDualBtn.addEventListener('click', () => {
    state.config.dualBattery = !state.config.dualBattery;
    onConfigChange(false);
  });

  document.querySelectorAll('[data-charger]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.config.chargerAmps = Number(btn.dataset.charger);
      onConfigChange(false);
    });
  });

  el.startSocSlider.addEventListener('input', () => {
    state.config.startSocPct = Number(el.startSocSlider.value);
    onConfigChange(false);
  });

  el.autoWeatherToggle.addEventListener('change', () => {
    state.config.autoWeather = el.autoWeatherToggle.checked;
    onConfigChange(state.config.autoWeather);
  });

  el.windSlider.addEventListener('input', () => {
    state.config.autoWeather = false;
    state.config.windSpeedKmh = Number(el.windSlider.value);
    // Manual wind assumes direct headwind along average route direction
    if (state.coordinates && state.coordinates.length >= 2) {
      const s = state.coordinates[0];
      const e = state.coordinates[state.coordinates.length - 1];
      const toRad = Math.PI / 180;
      const y = Math.sin((e[0] - s[0]) * toRad) * Math.cos(e[1] * toRad);
      const x = Math.cos(s[1] * toRad) * Math.sin(e[1] * toRad) - Math.sin(s[1] * toRad) * Math.cos(e[1] * toRad) * Math.cos((e[0] - s[0]) * toRad);
      state.config.windDirectionDeg = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
    }
    onConfigChange(false);
  });

  el.tempSlider.addEventListener('input', () => {
    state.config.autoWeather = false;
    state.config.temperatureC = Number(el.tempSlider.value);
    onConfigChange(false);
  });

  el.batteryWhSlider.addEventListener('input', () => {
    state.config.batteryWh = Number(el.batteryWhSlider.value);
    onConfigChange(false);
  });

  el.bikeKgSlider.addEventListener('input', () => {
    state.config.bikeKg = Number(el.bikeKgSlider.value);
    onConfigChange(false);
  });

  el.controllerAmpsSlider.addEventListener('input', () => {
    state.config.maxControllerAmps = Number(el.controllerAmpsSlider.value);
    onConfigChange(false);
  });

  el.cutoffSlider.addEventListener('input', () => {
    state.config.cutoffKmh = Number(el.cutoffSlider.value);
    onConfigChange(false);
  });

  el.reserveSlider.addEventListener('input', () => {
    state.config.reserveSocPct = Number(el.reserveSlider.value);
    onConfigChange(false);
  });

  el.calibrationSlider.addEventListener('input', () => {
    state.config.calibrationPct = Number(el.calibrationSlider.value);
    onConfigChange(false);
  });

  // Route controls
  el.calcRouteBtn.addEventListener('click', fetchAndSimulateRoute);
  el.swapBtn.addEventListener('click', () => {
    const tmp = state.start;
    state.start = state.end;
    state.end = tmp;
    syncControlsUI();
    fetchAndSimulateRoute();
  });

  el.pickStartBtn.addEventListener('click', () => setPickMode(state.pickMode === 'start' ? null : 'start'));
  el.pickEndBtn.addEventListener('click', () => setPickMode(state.pickMode === 'end' ? null : 'end'));

  el.gpsBtn.addEventListener('click', () => {
    if (!navigator.geolocation) {
      showError('Standortermittlung wird von diesem Browser nicht unterstützt.');
      return;
    }
    el.gpsBtn.classList.add('active');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lon = pos.coords.longitude;
        let label = `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
        try {
          const d = await Api.reverseGeocode(lat, lon);
          if (d.label) label = d.label;
        } catch {
          // ignore
        }
        state.start = { label, lat, lon };
        el.startInput.value = label;
        el.gpsBtn.classList.remove('active');
        fetchAndSimulateRoute();
      },
      () => {
        el.gpsBtn.classList.remove('active');
        showError('Standortzugriff wurde abgelehnt oder ist nicht verfügbar.');
      },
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

  // Map tools
  el.fitBoundsBtn.addEventListener('click', () => {
    if (state.coordinates && state.coordinates.length > 1) {
      const bounds = L.latLngBounds(state.coordinates.map((c) => [c[1], c[0]]));
      map.fitBounds(bounds, { padding: [32, 32] });
    }
  });

  el.expandMapBtn.addEventListener('click', () => {
    el.mapCard.classList.toggle('expanded');
    setTimeout(() => map.invalidateSize(), 200);
  });

  // GPX Export
  el.exportGpxBtn.addEventListener('click', () => {
    if (!state.coordinates || !state.result) return;
    const xml = Physics.buildGpx(state.coordinates, state.result, {
      startLabel: state.start.label,
      endLabel: state.end.label,
      chargerAmps: state.config.chargerAmps,
    });
    const blob = new Blob([xml], { type: 'application/gpx+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `omnium-route-${Math.round(state.result.totalDistKm)}km.gpx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });

  // Install Help Modal
  el.installHelpBtn.addEventListener('click', () => el.installModal.classList.remove('hidden'));
  el.closeInstallModal.addEventListener('click', () => el.installModal.classList.add('hidden'));
  el.closeInstallModalBtn.addEventListener('click', () => el.installModal.classList.add('hidden'));
  el.installModal.addEventListener('click', (e) => {
    if (e.target === el.installModal) el.installModal.classList.add('hidden');
  });

  // Register Service Worker for PWA installability
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  // Boot
  syncControlsUI();
  fetchAndSimulateRoute();
})();
