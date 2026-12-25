/**
 * Omnium Range 2.0 — Physics, Auto-Mix Strategy, Round-Trip, Self-Learning
 * & Live-Cockpit Turn-by-Turn Engine for Omnium Mini-Max DIY + Bafang M510 (48V)
 */

(function (global) {
  const GRAVITY = 9.81;
  const AIR_DENSITY_BASE = 1.225;
  const DRIVETRAIN_EFF = 0.945;
  const BATTERY_PACK_WEIGHT_KG = 4.0;

  const ASSIST_MODES = {
    eco: {
      id: 'eco',
      label: 'Eco',
      factor: 0.72,
      maxMechW: 200,
      color: '#15803D',
      shortDesc: 'Max. Reichweite (~72 %)',
    },
    tour: {
      id: 'tour',
      label: 'Tour',
      factor: 1.40,
      maxMechW: 320,
      color: '#1254C4',
      shortDesc: 'Ausgewogen (~140 %)',
    },
    sport: {
      id: 'sport',
      label: 'Sport',
      factor: 2.20,
      maxMechW: 430,
      color: '#D97706',
      shortDesc: 'Zügig am Berg (~220 %)',
    },
    sport_plus: {
      id: 'sport_plus',
      label: 'Sport+',
      factor: 3.00,
      maxMechW: 510,
      color: '#EA580C',
      shortDesc: 'Kräftig beladen (~300 %)',
    },
    boost: {
      id: 'boost',
      label: 'Boost',
      factor: 3.80,
      maxMechW: 600,
      color: '#DC3220',
      shortDesc: 'Volle 95 Nm Peak (~380 %)',
    },
    mix: {
      id: 'mix',
      label: 'Auto-Mix',
      factor: 1.50,
      maxMechW: 510,
      color: '#161618',
      isDynamic: true,
      shortDesc: 'Flach Eco · Hügel Tour · Berg Sport+',
    },
  };

  const FIXED_ASSIST_ORDER = ['eco', 'tour', 'sport', 'sport_plus', 'boost'];

  const HUMAN_PRESETS = {
    locker: { id: 'locker', label: 'Locker', watts: 80, desc: 'Entspannt mittreten' },
    moderat: { id: 'moderat', label: 'Moderat', watts: 145, desc: 'Flottes Tourentempo' },
    ballern: { id: 'ballern', label: 'Ballern', watts: 230, desc: 'Sportlich reintreten' },
  };

  const TIRE_PRESETS = {
    mtb_knobby: {
      id: 'mtb_knobby',
      label: 'MTB Stollen (Schwalbe / Maxxis)',
      crr: 0.0085,
      note: 'Dein Aufbau · viel Grip',
    },
    cargo_allround: {
      id: 'cargo_allround',
      label: 'Cargo Allround (Big Ben Plus)',
      crr: 0.0068,
      note: 'Omnium-Serie 55 mm',
    },
    urban_fast: {
      id: 'urban_fast',
      label: 'Urban Schnell (Contact Urban)',
      crr: 0.0049,
      note: 'Leichtlauf Asphalt',
    },
    gravel_wet: {
      id: 'gravel_wet',
      label: 'Schotter / Nässe / Matsch',
      crr: 0.0115,
      note: 'Erhöhter Rollwiderstand',
    },
  };

  const AERO_PRESETS = {
    empty: { id: 'empty', label: 'Rack leer', cda: 0.50, desc: 'Sportlich-kompakt' },
    normal: { id: 'normal', label: 'Normal beladen', cda: 0.63, desc: 'Tasche / Kiste flach' },
    bulky: { id: 'bulky', label: 'Sperrig / Hoch', cda: 0.84, desc: 'Große Box / Windfang' },
  };

  const STOPGO_PRESETS = {
    rural: { id: 'rural', label: 'Überland', factor: 1.00, speedPenalty: 1.00, stopsPerKm: 0.35 },
    mixed: { id: 'mixed', label: 'Gemischt', factor: 1.05, speedPenalty: 0.94, stopsPerKm: 1.15 },
    city: { id: 'city', label: 'Stadt / Ampeln', factor: 1.12, speedPenalty: 0.86, stopsPerKm: 2.40 },
  };

  const DEFAULT_PROFILES = [
    {
      id: 'omnium_alltag',
      name: 'Omnium Alltag',
      builtin: true,
      patch: {
        bikeKg: 26.5,
        cargoKg: 5,
        tirePreset: 'mtb_knobby',
        aeroPreset: 'empty',
        stopGoPreset: 'mixed',
        batteryWh: 720,
        dualBattery: false,
        assistMode: 'tour',
        maxControllerAmps: 14,
      },
    },
    {
      id: 'omnium_einkauf',
      name: 'Großeinkauf (+25 kg)',
      builtin: true,
      patch: {
        bikeKg: 26.5,
        cargoKg: 25,
        tirePreset: 'mtb_knobby',
        aeroPreset: 'normal',
        stopGoPreset: 'city',
        batteryWh: 720,
        dualBattery: false,
        assistMode: 'sport',
        maxControllerAmps: 14,
      },
    },
    {
      id: 'omnium_bikepacking',
      name: 'Bikepacking Dual',
      builtin: true,
      patch: {
        bikeKg: 26.5,
        cargoKg: 18,
        tirePreset: 'mtb_knobby',
        aeroPreset: 'bulky',
        stopGoPreset: 'rural',
        batteryWh: 720,
        dualBattery: true,
        assistMode: 'mix',
        maxControllerAmps: 14,
      },
    },
  ];

  // --- Geospatial Helpers ---
  function haversineM(lat1, lon1, lat2, lon2) {
    const R = 6371000;
    const toRad = Math.PI / 180;
    const dLat = (lat2 - lat1) * toRad;
    const dLon = (lon2 - lon1) * toRad;
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function bearingDeg(lat1, lon1, lat2, lon2) {
    const toRad = Math.PI / 180;
    const y = Math.sin((lon2 - lon1) * toRad) * Math.cos(lat2 * toRad);
    const x =
      Math.cos(lat1 * toRad) * Math.sin(lat2 * toRad) -
      Math.sin(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.cos((lon2 - lon1) * toRad);
    return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  }

  function normalizeAngleDelta(deg) {
    let d = ((deg + 540) % 360) - 180;
    return d;
  }

  function smoothElevations(coords) {
    if (coords.length < 3) return coords.map((c) => c[2] || 0);
    const raw = coords.map((c) => (Number.isFinite(c[2]) ? c[2] : 0));
    const smoothed = new Array(raw.length);
    const win = 2;
    for (let i = 0; i < raw.length; i++) {
      let sum = 0;
      let count = 0;
      for (let j = Math.max(0, i - win); j <= Math.min(raw.length - 1, i + win); j++) {
        sum += raw[j];
        count++;
      }
      smoothed[i] = sum / count;
    }
    return smoothed;
  }

  function batteryTempFactor(tempC) {
    if (tempC >= 18) return 1.0;
    if (tempC >= 5) return 1.0 - (18 - tempC) * 0.008;
    if (tempC >= -5) return 0.896 - (5 - tempC) * 0.015;
    return 0.72;
  }

  function airDensity(tempC) {
    return AIR_DENSITY_BASE * (288.15 / (273.15 + Math.max(-20, Math.min(45, tempC))));
  }

  function motorEfficiency(mechW, speedMs) {
    if (mechW <= 5) return 0.78;
    let eff = 0.81;
    if (mechW < 100) eff -= 0.04 * (1 - mechW / 100);
    if (mechW > 420) eff -= 0.04 * ((mechW - 420) / 200);
    if (speedMs < 3.0) eff -= 0.04;
    return Math.max(0.71, Math.min(0.83, eff));
  }

  function calculateChargeTimeMinutes(fromSocPct, toSocPct, batteryWh, chargerAmps, isDualMode) {
    const startPct = Math.max(0, Math.min(100, fromSocPct));
    const endPct = Math.max(startPct, Math.min(100, toSocPct));
    if (endPct <= startPct) return 0;

    const avgChargeVoltage = 51.0;
    const ccPowerW = chargerAmps * avgChargeVoltage * 0.93;
    const totalNominalWh = batteryWh * (isDualMode ? 2 : 1);

    const ccEnd = Math.min(endPct, 80);
    const ccDeltaPct = Math.max(0, ccEnd - startPct);
    const cvStart = Math.max(startPct, 80);
    const cvDeltaPct = Math.max(0, endPct - cvStart);

    const ccWh = (ccDeltaPct / 100) * totalNominalWh;
    const cvWh = (cvDeltaPct / 100) * totalNominalWh;

    const ccHours = ccWh / ccPowerW;
    const cvHours = cvWh / (ccPowerW * 0.46);
    return Math.round((ccHours + cvHours) * 60);
  }

  // Pick segment assist mode when Auto-Mix strategy is active
  function resolveMixMode(grade) {
    if (grade >= 0.095) return ASSIST_MODES.sport_plus;
    if (grade >= 0.055) return ASSIST_MODES.sport;
    if (grade >= 0.025) return ASSIST_MODES.tour;
    return ASSIST_MODES.eco;
  }

  function buildRoundTripCoordinates(outboundCoords) {
    if (!Array.isArray(outboundCoords) || outboundCoords.length < 2) {
      return { coordinates: outboundCoords || [], turnaroundIndex: null };
    }
    const reversed = outboundCoords.slice(0, -1).reverse();
    return {
      coordinates: [...outboundCoords, ...reversed],
      turnaroundIndex: outboundCoords.length - 1,
    };
  }

  function solveSegment(grade, headwindMs, params, modeSpec) {
    const {
      totalMassKg,
      crr,
      cda,
      humanPowerW,
      cutoffKmh,
      maxControllerAmps,
      tempC,
      stopGoSpeedPenalty,
      stopsPerKm,
    } = params;

    const activeSpec = modeSpec.isDynamic ? resolveMixMode(grade) : modeSpec;
    const rho = airDensity(tempC);
    const sinA = Math.sin(Math.atan(grade));
    const cosA = Math.cos(Math.atan(grade));
    const controllerMaxMechW = maxControllerAmps * 48 * 0.80;

    // Full motor assist below cutoff: P_Motor = min(P_Mensch * factor, P_max_mode, P_max_controller)
    const uncappedMotorW = Math.min(
      humanPowerW * activeSpec.factor,
      activeSpec.maxMechW,
      controllerMaxMechW
    );

    const cutoffMs = cutoffKmh / 3.6;

    function resistanceForce(vMs) {
      const fGrav = totalMassKg * GRAVITY * sinA;
      const fRoll = totalMassKg * GRAVITY * crr * cosA;
      const vRel = vMs + headwindMs;
      const fAero = 0.5 * rho * cda * vRel * Math.abs(vRel);
      return fGrav + fRoll + fAero;
    }

    const maxSafeDownhillMs = 40 / 3.6;

    // Regime 1: Steep downhill coasting
    if (grade < -0.025 || (grade < -0.015 && resistanceForce(cutoffMs) <= 0)) {
      let lo = 3.0;
      let hi = maxSafeDownhillMs;
      for (let iter = 0; iter < 20; iter++) {
        const mid = 0.5 * (lo + hi);
        if (resistanceForce(mid) * mid < 25 * DRIVETRAIN_EFF) lo = mid;
        else hi = mid;
      }
      const vDown = Math.max(4.0, Math.min(maxSafeDownhillMs, 0.5 * (lo + hi)));
      return {
        speedMs: vDown * stopGoSpeedPenalty,
        motorMechW: 0,
        motorElecW: 6,
        humanW: 25,
        totalW: 25,
        usedModeId: activeSpec.id,
        accelWhPerKm: 0,
      };
    }

    // Power needed at the crank to hold the Pedelec cutoff speed (e.g. 25 km/h)
    const fAtCutoff = resistanceForce(cutoffMs);
    const pReqAtCutoffCrank = fAtCutoff > 0 ? (fAtCutoff * cutoffMs) / DRIVETRAIN_EFF : 0;

    let vMs = cutoffMs;
    let actualHumanW = humanPowerW;
    let motorMechW = 0;

    if (humanPowerW + uncappedMotorW <= pReqAtCutoffCrank) {
      // Regime 2: Climbing / strong headwind — below cutoff, BOTH deliver full P_Mensch + P_Motor
      actualHumanW = humanPowerW;
      motorMechW = uncappedMotorW;
      const pAvailWheel = (actualHumanW + motorMechW) * DRIVETRAIN_EFF;
      let lo = 1.4;
      let hi = cutoffMs;
      for (let iter = 0; iter < 24; iter++) {
        const mid = 0.5 * (lo + hi);
        if (pAvailWheel > resistanceForce(mid) * mid) lo = mid;
        else hi = mid;
      }
      vMs = Math.max(1.4, Math.min(cutoffMs, 0.5 * (lo + hi)));
    } else if (humanPowerW < pReqAtCutoffCrank) {
      // Regime 3a: Cruising at cutoff (25 km/h) with torque-sensor load sharing!
      // Rider eases pedal torque to hold 25 km/h, blended with their chosen effort (Locker/Moderat/Ballern).
      vMs = cutoffMs;
      const idealHumanW = pReqAtCutoffCrank / (1 + activeSpec.factor);
      const blendedHumanW = 0.60 * idealHumanW + 0.40 * humanPowerW;
      actualHumanW = Math.min(humanPowerW, Math.max(35, blendedHumanW));
      motorMechW = Math.max(0, Math.min(uncappedMotorW, pReqAtCutoffCrank - actualHumanW));
    } else {
      // Regime 3b: "Ballern" above cutoff — human power alone exceeds 25 km/h on flat/slight descent
      actualHumanW = humanPowerW;
      motorMechW = 0;
      const pAvailWheel = actualHumanW * DRIVETRAIN_EFF;
      let lo = cutoffMs;
      let hi = maxSafeDownhillMs;
      for (let iter = 0; iter < 22; iter++) {
        const mid = 0.5 * (lo + hi);
        if (pAvailWheel > resistanceForce(mid) * mid) lo = mid;
        else hi = mid;
      }
      vMs = Math.max(cutoffMs, Math.min(maxSafeDownhillMs, 0.5 * (lo + hi)));
    }

    // Stop-and-go kinetic acceleration energy (0 -> cruise speed):
    // Motor share of each launch scales with assist factor (Boost launches hard, Eco gently)
    const launchV = Math.min(vMs, cutoffMs);
    const kineticWhPerStop = (0.5 * totalMassKg * launchV * launchV) / 3600;
    const motorLaunchShare = activeSpec.factor / (1 + activeSpec.factor);
    const accelWhPerKm = (stopsPerKm || 0) * kineticWhPerStop * motorLaunchShare / 0.74;

    const eff = motorEfficiency(motorMechW, vMs);
    const motorElecW = motorMechW > 0 ? motorMechW / eff + 6 : 6;
    const effectiveSpeedMs = vMs * stopGoSpeedPenalty;

    return {
      speedMs: effectiveSpeedMs,
      motorMechW,
      motorElecW,
      humanW: actualHumanW,
      totalW: actualHumanW + motorMechW,
      usedModeId: activeSpec.id,
      accelWhPerKm,
    };
  }

  /**
   * Self-Learning Calibration Engine
   * Learns real-world consumption multiplier from logged rides with recency weighting.
   */
  function computeLearningStats(rideLogs) {
    const valid = (rideLogs || []).filter(
      (r) =>
        Number.isFinite(r.predictedUsedPct) &&
        Number.isFinite(r.actualUsedPct) &&
        r.predictedUsedPct >= 5 &&
        r.actualUsedPct >= 3
    );

    if (valid.length === 0) {
      return {
        count: 0,
        learnedCalibrationPct: 0,
        maePct: null,
        flatCalPct: null,
        hillCalPct: null,
      };
    }

    // Recency-weighted geometric mean of (actual / predicted)
    let weightedLogSum = 0;
    let weightTotal = 0;
    let absErrSum = 0;

    let flatRatioSum = 0;
    let flatCount = 0;
    let hillRatioSum = 0;
    let hillCount = 0;

    valid.forEach((ride, idx) => {
      const ratio = Math.max(0.68, Math.min(1.42, ride.actualUsedPct / ride.predictedUsedPct));
      // Newer rides weigh slightly more (assuming valid is oldest->newest or sorted)
      const weight = 1 + idx * 0.25;
      weightedLogSum += Math.log(ratio) * weight;
      weightTotal += weight;
      absErrSum += Math.abs(ride.actualUsedPct - ride.predictedUsedPct);

      const hmPerKm = ride.distKm > 0 ? (ride.ascentM || 0) / ride.distKm : 0;
      if (hmPerKm >= 11) {
        hillRatioSum += ratio;
        hillCount++;
      } else {
        flatRatioSum += ratio;
        flatCount++;
      }
    });

    const avgRatio = Math.exp(weightedLogSum / weightTotal);
    const learnedCalibrationPct = Math.max(-25, Math.min(30, Number(((avgRatio - 1) * 100).toFixed(1))));

    return {
      count: valid.length,
      learnedCalibrationPct,
      maePct: Number((absErrSum / valid.length).toFixed(1)),
      flatCalPct: flatCount > 0 ? Number(((flatRatioSum / flatCount - 1) * 100).toFixed(1)) : null,
      hillCalPct: hillCount > 0 ? Number(((hillRatioSum / hillCount - 1) * 100).toFixed(1)) : null,
    };
  }

  /**
   * Simulate full route (supports outbound-only OR round-trip, Auto-Mix, learned calibration, ramp check)
   */
  function simulateRoute(baseCoordinates, rawConfig) {
    if (!Array.isArray(baseCoordinates) || baseCoordinates.length < 2) return null;

    const isRoundTrip = Boolean(rawConfig.roundTrip);
    const rt = isRoundTrip
      ? buildRoundTripCoordinates(baseCoordinates)
      : { coordinates: baseCoordinates, turnaroundIndex: null };
    const coordinates = rt.coordinates;
    const turnaroundIndex = rt.turnaroundIndex;

    const modeSpec = ASSIST_MODES[rawConfig.assistMode] || ASSIST_MODES.tour;
    const tireSpec = TIRE_PRESETS[rawConfig.tirePreset] || TIRE_PRESETS.mtb_knobby;
    const aeroSpec = AERO_PRESETS[rawConfig.aeroPreset] || AERO_PRESETS.empty;
    const stopGoSpec = STOPGO_PRESETS[rawConfig.stopGoPreset] || STOPGO_PRESETS.mixed;

    const isDual = Boolean(rawConfig.dualBattery);
    const singleBatteryWh = Number(rawConfig.batteryWh) || 720;
    const totalNominalWh = singleBatteryWh * (isDual ? 2 : 1);
    const tempC = Number.isFinite(rawConfig.temperatureC) ? rawConfig.temperatureC : 15;
    const tempFactor = batteryTempFactor(tempC);
    const usableFactor = 0.90;
    const effectiveCapWh = totalNominalWh * usableFactor * tempFactor;

    const startSocPct = Math.max(5, Math.min(100, Number(rawConfig.startSocPct) || 100));
    const reserveSocPct = Math.max(5, Math.min(30, Number(rawConfig.reserveSocPct) || 15));
    const chargerAmps = Number(rawConfig.chargerAmps) || 5;

    const manualCalPct = Number(rawConfig.calibrationPct) || 0;
    const learnedCalPct = rawConfig.useLearnedCalibration ? Number(rawConfig.learnedCalibrationPct) || 0 : 0;
    const effectiveCalPct = manualCalPct + learnedCalPct;
    const calibrationFactor = Math.max(0.65, 1 + effectiveCalPct / 100);

    const riderKg = Number(rawConfig.riderKg) || 80;
    const bikeKg = Number(rawConfig.bikeKg) || 26.5;
    const cargoKg = Number(rawConfig.cargoKg) || 5;
    const totalMassKg = riderKg + bikeKg + cargoKg + (isDual ? BATTERY_PACK_WEIGHT_KG : 0);

    const windSpeedMs = (Number(rawConfig.windSpeedKmh) || 0) / 3.6;
    const windFromDeg = Number(rawConfig.windDirectionDeg) || 0;

    const extraSurfaceCrr =
      rawConfig.tirePreset === 'gravel_wet' ? 0 : Math.max(0, Math.min(0.0045, Number(rawConfig.surfaceCrrDelta) || 0));

    const segParams = {
      totalMassKg,
      crr: tireSpec.crr + extraSurfaceCrr,
      cda: aeroSpec.cda,
      humanPowerW: Number(rawConfig.humanPowerW) || 145,
      cutoffKmh: Number(rawConfig.cutoffKmh) || 25,
      maxControllerAmps: Number(rawConfig.maxControllerAmps) || 14,
      tempC,
      stopGoSpeedPenalty: stopGoSpec.speedPenalty,
      stopsPerKm: stopGoSpec.stopsPerKm || 0,
    };

    const elevations = smoothElevations(coordinates);
    const segments = [];
    let totalDistM = 0;
    let totalAscentM = 0;
    let totalDescentM = 0;
    let totalRideSec = 0;
    let totalEnergyWh = 0;
    let weightedMotorW = 0;
    let weightedHumanW = 0;
    let weightedHeadwindMs = 0;

    let outboundEnergyWh = 0;
    let returnEnergyWh = 0;
    let turnaroundDistKm = null;

    const mixShareDist = { eco: 0, tour: 0, sport: 0, sport_plus: 0, boost: 0 };

    for (let i = 0; i < coordinates.length - 1; i++) {
      const [lon1, lat1] = coordinates[i];
      const [lon2, lat2] = coordinates[i + 1];
      const dM = haversineM(lat1, lon1, lat2, lon2);
      if (dM < 0.5) continue;

      const dElev = elevations[i + 1] - elevations[i];
      const grade = Math.max(-0.22, Math.min(0.25, dElev / dM));
      if (dElev > 0) totalAscentM += dElev;
      else totalDescentM += Math.abs(dElev);

      const heading = bearingDeg(lat1, lon1, lat2, lon2);
      const angleRad = ((windFromDeg - heading) * Math.PI) / 180;
      const headwindMs = windSpeedMs * Math.cos(angleRad);

      const solved = solveSegment(grade, headwindMs, segParams, modeSpec);
      const segSec = dM / solved.speedMs;
      const baseSegWh = solved.motorElecW * (segSec / 3600) * stopGoSpec.factor;
      const accelSegWh = (solved.accelWhPerKm || 0) * (dM / 1000);
      const segWh = (baseSegWh + accelSegWh) * calibrationFactor;

      totalDistM += dM;
      totalRideSec += segSec;
      totalEnergyWh += segWh;
      weightedMotorW += solved.motorMechW * segSec;
      weightedHumanW += solved.humanW * segSec;
      weightedHeadwindMs += headwindMs * dM;

      if (mixShareDist[solved.usedModeId] !== undefined) {
        mixShareDist[solved.usedModeId] += dM;
      }

      if (turnaroundIndex !== null) {
        if (i < turnaroundIndex) {
          outboundEnergyWh += segWh;
          if (i === turnaroundIndex - 1) turnaroundDistKm = totalDistM / 1000;
        } else {
          returnEnergyWh += segWh;
        }
      }

      segments.push({
        distStartM: totalDistM - dM,
        distEndM: totalDistM,
        lat: lat2,
        lon: lon2,
        elevM: elevations[i + 1],
        gradePct: grade * 100,
        speedKmh: solved.speedMs * 3.6,
        motorMechW: solved.motorMechW,
        motorElecW: solved.motorElecW,
        humanW: solved.humanW,
        totalW: solved.totalW,
        usedModeId: solved.usedModeId,
        segWh,
        segSec,
      });
    }

    // Steepest sustained ramp check (~120m sliding window so single GPS glitches don't skew)
    let steepestRamp = { gradePct: 0, distKm: 0, lat: coordinates[0][1], lon: coordinates[0][0], speedKmh: 20, status: 'ok' };
    for (let i = 0; i < segments.length; i++) {
      let winDist = 0;
      let winElev = 0;
      let j = i;
      const startElev = i > 0 ? segments[i - 1].elevM : elevations[0];
      while (j < segments.length && winDist < 120) {
        winDist += segments[j].distEndM - segments[j].distStartM;
        winElev = segments[j].elevM - startElev;
        j++;
      }
      if (winDist >= 60) {
        const gPct = (winElev / winDist) * 100;
        if (gPct > steepestRamp.gradePct) {
          const refSeg = segments[Math.min(i, segments.length - 1)];
          steepestRamp = {
            gradePct: Number(gPct.toFixed(1)),
            distKm: Number((refSeg.distEndM / 1000).toFixed(1)),
            lat: refSeg.lat,
            lon: refSeg.lon,
            speedKmh: Number(refSeg.speedKmh.toFixed(1)),
            status: gPct >= 14 ? 'extreme' : gPct >= 9 ? 'heavy' : 'ok',
          };
        }
      }
    }

    const totalDistKm = totalDistM / 1000;
    const avgMotorW = totalRideSec > 0 ? weightedMotorW / totalRideSec : 0;
    const avgHumanW = totalRideSec > 0 ? weightedHumanW / totalRideSec : segParams.humanPowerW;
    const avgHeadwindKmh = totalDistM > 0 ? (weightedHeadwindMs / totalDistM) * 3.6 : 0;
    const whPerKm = totalDistKm > 0 ? totalEnergyWh / totalDistKm : 0;

    // Battery SoC trace + Automatic Charging Stop Planning
    const startEnergyWh = (startSocPct / 100) * effectiveCapWh;
    const reserveWh = (reserveSocPct / 100) * effectiveCapWh;
    const endSocWithoutCharging = ((startEnergyWh - totalEnergyWh) / effectiveCapWh) * 100;
    const predictedUsedPct = (totalEnergyWh / effectiveCapWh) * 100;

    let currentWh = startEnergyWh;
    let remainingRouteWh = totalEnergyWh;
    const plannedStops = [];
    const profilePoints = [];
    const sampleStep = Math.max(1, Math.floor(segments.length / 200));

    profilePoints.push({
      distKm: 0,
      lat: coordinates[0][1],
      lon: coordinates[0][0],
      elevM: elevations[0],
      gradePct: segments[0]?.gradePct || 0,
      socPct: startSocPct,
      socNoChargePct: startSocPct,
      speedKmh: segments[0]?.speedKmh || 20,
      motorW: segments[0]?.motorMechW || 0,
      humanW: segments[0]?.humanW || segParams.humanPowerW,
      usedModeId: segments[0]?.usedModeId || modeSpec.id,
    });

    let noChargeWh = startEnergyWh;
    let totalChargeMinutes = 0;

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      currentWh -= seg.segWh;
      noChargeWh -= seg.segWh;
      remainingRouteWh -= seg.segWh;

      const remainingDistKm = (totalDistM - seg.distEndM) / 1000;
      if (currentWh <= reserveWh && remainingDistKm > 1.5 && plannedStops.length < 4) {
        const arrivalSocPct = Math.max(5, (currentWh / effectiveCapWh) * 100);
        const neededWhToFinish = remainingRouteWh + reserveWh + effectiveCapWh * 0.08;
        let targetSocPct = Math.min(95, Math.ceil((neededWhToFinish / effectiveCapWh) * 100));
        if (targetSocPct > 80 && neededWhToFinish > effectiveCapWh * 0.92) {
          targetSocPct = 80;
        }
        targetSocPct = Math.max(Math.min(80, arrivalSocPct + 25), Math.min(95, targetSocPct));

        const chargeMin = calculateChargeTimeMinutes(arrivalSocPct, targetSocPct, singleBatteryWh, chargerAmps, isDual);
        const chargeMinTo80 = calculateChargeTimeMinutes(arrivalSocPct, 80, singleBatteryWh, chargerAmps, isDual);
        const chargeMinTo100 = calculateChargeTimeMinutes(arrivalSocPct, 100, singleBatteryWh, chargerAmps, isDual);

        const stopInfo = {
          index: plannedStops.length + 1,
          distKm: Number((seg.distEndM / 1000).toFixed(1)),
          lat: seg.lat,
          lon: seg.lon,
          elevM: Math.round(seg.elevM),
          arrivalSocPct: Math.round(arrivalSocPct),
          targetSocPct: Math.round(targetSocPct),
          chargeMinutes: chargeMin,
          chargeMinTo80,
          chargeMinTo100,
          addedWh: Math.round(((targetSocPct - arrivalSocPct) / 100) * effectiveCapWh),
        };
        plannedStops.push(stopInfo);
        totalChargeMinutes += chargeMin;

        profilePoints.push({
          distKm: seg.distEndM / 1000,
          lat: seg.lat,
          lon: seg.lon,
          elevM: seg.elevM,
          gradePct: seg.gradePct,
          socPct: arrivalSocPct,
          socNoChargePct: (noChargeWh / effectiveCapWh) * 100,
          speedKmh: seg.speedKmh,
          motorW: seg.motorMechW,
          humanW: seg.humanW,
          usedModeId: seg.usedModeId,
          isChargeStop: true,
        });

        currentWh = (targetSocPct / 100) * effectiveCapWh;

        profilePoints.push({
          distKm: seg.distEndM / 1000,
          lat: seg.lat,
          lon: seg.lon,
          elevM: seg.elevM,
          gradePct: seg.gradePct,
          socPct: targetSocPct,
          socNoChargePct: (noChargeWh / effectiveCapWh) * 100,
          speedKmh: seg.speedKmh,
          motorW: seg.motorMechW,
          humanW: seg.humanW,
          usedModeId: seg.usedModeId,
        });
        continue;
      }

      if (i % sampleStep === 0 || i === segments.length - 1) {
        profilePoints.push({
          distKm: seg.distEndM / 1000,
          lat: seg.lat,
          lon: seg.lon,
          elevM: seg.elevM,
          gradePct: seg.gradePct,
          socPct: (currentWh / effectiveCapWh) * 100,
          socNoChargePct: (noChargeWh / effectiveCapWh) * 100,
          speedKmh: seg.speedKmh,
          motorW: seg.motorMechW,
          humanW: seg.humanW,
          usedModeId: seg.usedModeId,
        });
      }
    }

    const finalSocPct = (currentWh / effectiveCapWh) * 100;
    const estRangeKm = whPerKm > 0 ? (startEnergyWh - reserveWh) / whPerKm : 0;

    // Mix mode percentage breakdown
    const mixBreakdown = totalDistM > 0
      ? {
          ecoPct: Math.round((mixShareDist.eco / totalDistM) * 100),
          tourPct: Math.round((mixShareDist.tour / totalDistM) * 100),
          sportPct: Math.round(((mixShareDist.sport + mixShareDist.sport_plus + mixShareDist.boost) / totalDistM) * 100),
        }
      : null;

    return {
      coordinates,
      isRoundTrip,
      turnaroundDistKm: turnaroundDistKm ? Number(turnaroundDistKm.toFixed(1)) : null,
      turnaroundCoord: turnaroundIndex !== null ? coordinates[turnaroundIndex] : null,
      outboundUsedPct: turnaroundIndex !== null ? Math.round((outboundEnergyWh / effectiveCapWh) * 100) : null,
      returnUsedPct: turnaroundIndex !== null ? Math.round((returnEnergyWh / effectiveCapWh) * 100) : null,
      totalDistKm,
      totalAscentM: Math.round(totalAscentM),
      totalDescentM: Math.round(totalDescentM),
      rideMinutes: Math.round(totalRideSec / 60),
      chargeMinutes: totalChargeMinutes,
      totalTripMinutes: Math.round(totalRideSec / 60) + totalChargeMinutes,
      avgSpeedKmh: totalRideSec > 0 ? totalDistKm / (totalRideSec / 3600) : 0,
      totalEnergyWh: Math.round(totalEnergyWh),
      effectiveCapWh: Math.round(effectiveCapWh),
      totalNominalWh: Math.round(totalNominalWh),
      predictedUsedPct: Math.round(predictedUsedPct),
      whPerKm,
      estRangeKm,
      endSocWithoutCharging: Math.round(endSocWithoutCharging),
      finalSocPct: Math.round(finalSocPct),
      needsCharging: endSocWithoutCharging < reserveSocPct,
      plannedStops,
      profilePoints,
      totalMassKg: Number(totalMassKg.toFixed(1)),
      avgMotorW: Math.round(avgMotorW),
      avgHumanW: Math.round(avgHumanW),
      avgTotalW: Math.round(avgMotorW + avgHumanW),
      avgHeadwindKmh: Number(avgHeadwindKmh.toFixed(1)),
      tempDeratingPct: Math.round((1 - tempFactor) * 100),
      effectiveCalPct: Number(effectiveCalPct.toFixed(1)),
      steepestRamp,
      mixBreakdown,
      modeSpec,
    };
  }

  /**
   * Smart Alternative Optimizer:
   * Checks Auto-Mix strategy first when charging is needed (often fastest non-stop option!),
   * then lower fixed assist modes, then Dual-Battery. Also computes Auto-Mix savings tip.
   */
  function findSmartAlternative(baseCoordinates, config, currentResult) {
    if (!currentResult) return null;

    // 1. If charging is needed, check Auto-Mix strategy first (unless already in mix)
    if (currentResult.needsCharging) {
      if (config.assistMode !== 'mix') {
        const mixRes = simulateRoute(baseCoordinates, { ...config, assistMode: 'mix' });
        if (mixRes && !mixRes.needsCharging) {
          return {
            type: 'auto_mix',
            modeId: 'mix',
            modeLabel: 'Auto-Mix',
            arrivalSocPct: mixRes.endSocWithoutCharging,
            extraMinutes: Math.max(0, mixRes.rideMinutes - currentResult.rideMinutes),
            savedChargeMinutes: currentResult.chargeMinutes,
          };
        }
      }

      const currentIdx = config.assistMode === 'mix' ? 1 : FIXED_ASSIST_ORDER.indexOf(config.assistMode);
      for (let i = currentIdx - 1; i >= 0; i--) {
        const altMode = FIXED_ASSIST_ORDER[i];
        const altRes = simulateRoute(baseCoordinates, { ...config, assistMode: altMode });
        if (altRes && !altRes.needsCharging) {
          return {
            type: 'lower_assist',
            modeId: altMode,
            modeLabel: ASSIST_MODES[altMode].label,
            arrivalSocPct: altRes.endSocWithoutCharging,
            extraMinutes: Math.max(0, altRes.rideMinutes - currentResult.rideMinutes),
            savedChargeMinutes: currentResult.chargeMinutes,
          };
        }
      }

      if (!config.dualBattery) {
        const dualRes = simulateRoute(baseCoordinates, { ...config, dualBattery: true });
        if (dualRes && !dualRes.needsCharging) {
          return {
            type: 'dual_battery',
            arrivalSocPct: dualRes.endSocWithoutCharging,
            savedChargeMinutes: currentResult.chargeMinutes,
          };
        }
      }
      return null;
    }

    // 2. Even if nonstop is possible on high assist (Sport/Sport+/Boost), offer Auto-Mix battery saving tip if it saves >= 10% SoC!
    if (['sport', 'sport_plus', 'boost'].includes(config.assistMode)) {
      const mixRes = simulateRoute(baseCoordinates, { ...config, assistMode: 'mix' });
      if (mixRes && mixRes.endSocWithoutCharging - currentResult.endSocWithoutCharging >= 10) {
        return {
          type: 'mix_savings',
          modeId: 'mix',
          modeLabel: 'Auto-Mix',
          savedSocPct: mixRes.endSocWithoutCharging - currentResult.endSocWithoutCharging,
          arrivalSocPct: mixRes.endSocWithoutCharging,
          extraMinutes: Math.max(0, mixRes.rideMinutes - currentResult.rideMinutes),
        };
      }
    }

    return null;
  }

  /**
   * Extract Turn-by-Turn maneuvers from route geometry for Live Cockpit
   */
  function extractManeuvers(coordinates) {
    if (!Array.isArray(coordinates) || coordinates.length < 3) return [];

    // Compute cumulative distances
    const cumM = [0];
    for (let i = 1; i < coordinates.length; i++) {
      cumM.push(cumM[i - 1] + haversineM(coordinates[i - 1][1], coordinates[i - 1][0], coordinates[i][1], coordinates[i][0]));
    }
    const totalM = cumM[cumM.length - 1];

    const maneuvers = [];
    let lastTurnDistM = -999;

    for (let i = 1; i < coordinates.length - 1; i++) {
      // Look back ~30m and ahead ~30m for stable street-level bearing
      let bIdx = i - 1;
      while (bIdx > 0 && cumM[i] - cumM[bIdx] < 28) bIdx--;
      let fIdx = i + 1;
      while (fIdx < coordinates.length - 1 && cumM[fIdx] - cumM[i] < 28) fIdx++;

      const b1 = bearingDeg(coordinates[bIdx][1], coordinates[bIdx][0], coordinates[i][1], coordinates[i][0]);
      const b2 = bearingDeg(coordinates[i][1], coordinates[i][0], coordinates[fIdx][1], coordinates[fIdx][0]);
      const delta = normalizeAngleDelta(b2 - b1);

      if (Math.abs(delta) >= 38 && cumM[i] - lastTurnDistM >= 85) {
        let text = '';
        let arrow = '↑';
        if (delta > 125) {
          text = 'Scharf rechts abbiegen';
          arrow = '↱';
        } else if (delta > 58) {
          text = 'Rechts abbiegen';
          arrow = '→';
        } else if (delta > 0) {
          text = 'Leicht rechts halten';
          arrow = '↗';
        } else if (delta < -125) {
          text = 'Scharf links abbiegen';
          arrow = '↰';
        } else if (delta < -58) {
          text = 'Links abbiegen';
          arrow = '←';
        } else {
          text = 'Leicht links halten';
          arrow = '↖';
        }

        maneuvers.push({
          index: i,
          distM: cumM[i],
          lat: coordinates[i][1],
          lon: coordinates[i][0],
          instruction: text,
          arrow,
          angleDeg: Math.round(delta),
        });
        lastTurnDistM = cumM[i];
      }
    }

    const last = coordinates[coordinates.length - 1];
    maneuvers.push({
      index: coordinates.length - 1,
      distM: totalM,
      lat: last[1],
      lon: last[0],
      instruction: 'Ziel erreicht',
      arrow: '🏁',
      angleDeg: 0,
      isGoal: true,
    });

    return maneuvers;
  }

  /**
   * Project live GPS position onto route for Live Cockpit telemetry
   */
  function projectOntoRoute(lat, lon, coordinates, maneuvers) {
    if (!Array.isArray(coordinates) || coordinates.length < 2) return null;

    let bestIdx = 0;
    let bestDistM = Infinity;
    const cumM = [0];

    for (let i = 0; i < coordinates.length; i++) {
      if (i > 0) {
        cumM.push(cumM[i - 1] + haversineM(coordinates[i - 1][1], coordinates[i - 1][0], coordinates[i][1], coordinates[i][0]));
      }
      const d = haversineM(lat, lon, coordinates[i][1], coordinates[i][0]);
      if (d < bestDistM) {
        bestDistM = d;
        bestIdx = i;
      }
    }

    const totalM = cumM[cumM.length - 1];
    const riddenM = cumM[bestIdx];
    const remainingM = Math.max(0, totalM - riddenM);
    const remainingCoords = coordinates.slice(Math.min(bestIdx, coordinates.length - 2));

    let nextManeuver = null;
    if (Array.isArray(maneuvers)) {
      nextManeuver = maneuvers.find((m) => m.distM > riddenM + 12) || maneuvers[maneuvers.length - 1] || null;
    }
    const distToNextM = nextManeuver ? Math.max(0, Math.round(nextManeuver.distM - riddenM)) : 0;

    return {
      nearestIdx: bestIdx,
      offRouteM: Math.round(bestDistM),
      riddenKm: riddenM / 1000,
      remainingKm: remainingM / 1000,
      progressPct: totalM > 0 ? Math.min(100, Math.round((riddenM / totalM) * 100)) : 0,
      remainingCoords,
      nextManeuver,
      distToNextM,
    };
  }

  function buildGpx(coordinates, result, meta) {
    const esc = (s) =>
      String(s || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const title = `${meta.startLabel || 'Start'} → ${meta.endLabel || 'Ziel'}${result.isRoundTrip ? ' (Hin & Zurück)' : ''}`;
    const waypoints = (result.plannedStops || [])
      .map((s) => {
        const poi = s.selectedPoi;
        const lat = poi ? poi.lat : s.lat;
        const lon = poi ? poi.lon : s.lon;
        const name = poi ? `Ladestopp ${s.index}: ${poi.name}` : `Ladestopp ${s.index} (km ${s.distKm})`;
        const desc = `Ankunft ${s.arrivalSocPct}% -> Laden auf ${s.targetSocPct}% (~${s.chargeMinutes} min mit ${meta.chargerAmps}A)`;
        return `  <wpt lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}"><name>${esc(name)}</name><desc>${esc(desc)}</desc></wpt>`;
      })
      .join('\n');

    const trkpts = (result.coordinates || coordinates)
      .map((c) => {
        const ele = Number.isFinite(c[2]) ? `<ele>${c[2].toFixed(1)}</ele>` : '';
        return `      <trkpt lat="${c[1].toFixed(6)}" lon="${c[0].toFixed(6)}">${ele}</trkpt>`;
      })
      .join('\n');

    return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Omnium Range 2.0 (Bafang M510)" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>${esc(title)}</name>
    <desc>${esc(`Omnium Mini-Max DIY · ${result.modeSpec.label} · ${result.totalDistKm.toFixed(1)} km · ${result.totalAscentM} hm`)}</desc>
  </metadata>
${waypoints}
  <trk>
    <name>${esc(title)}</name>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>`;
  }

  const exported = {
    ASSIST_MODES,
    FIXED_ASSIST_ORDER,
    HUMAN_PRESETS,
    TIRE_PRESETS,
    AERO_PRESETS,
    STOPGO_PRESETS,
    DEFAULT_PROFILES,
    BATTERY_PACK_WEIGHT_KG,
    simulateRoute,
    findSmartAlternative,
    calculateChargeTimeMinutes,
    computeLearningStats,
    extractManeuvers,
    projectOntoRoute,
    buildGpx,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else {
    global.OmniumPhysics = exported;
  }
})(typeof window !== 'undefined' ? window : globalThis);
