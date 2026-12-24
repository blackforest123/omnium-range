/**
 * Omnium Mini-Max DIY E-Cargo + Bafang M510 (48V) Physics & Range Engine
 *
 * Computes segment-by-segment speed, travel time, electrical consumption,
 * P_gesamt = P_Motor + P_Mensch, live wind vector projection, cold battery
 * derating, smart assist-mode alternatives, CC/CV charging stops, and GPX export.
 */

(function (global) {
  const GRAVITY = 9.81;
  const AIR_DENSITY_BASE = 1.225; // kg/m³ at 15°C sea level
  const DRIVETRAIN_EFF = 0.945; // Mid-drive chain & gear efficiency
  const BATTERY_PACK_WEIGHT_KG = 4.0; // Second 48V 720Wh pack weight in Dual mode

  // Bafang M510 (48V, 250W nominal, 95 Nm max torque, ~14A stock / up to 18A tuned)
  const ASSIST_MODES = {
    eco: {
      id: 'eco',
      label: 'Eco',
      factor: 0.72,       // ~72% of human input
      maxMechW: 200,      // mechanical cap at crank
      color: '#15803D',
      shortDesc: 'Max. Reichweite (~72 %)',
    },
    tour: {
      id: 'tour',
      label: 'Tour',
      factor: 1.40,       // ~140% of human input
      maxMechW: 320,
      color: '#1254C4',
      shortDesc: 'Ausgewogen (~140 %)',
    },
    sport: {
      id: 'sport',
      label: 'Sport',
      factor: 2.20,       // ~220% of human input
      maxMechW: 430,
      color: '#D97706',
      shortDesc: 'Zügig am Berg (~220 %)',
    },
    sport_plus: {
      id: 'sport_plus',
      label: 'Sport+',
      factor: 3.00,       // ~300% of human input
      maxMechW: 510,
      color: '#EA580C',
      shortDesc: 'Kräftig beladen (~300 %)',
    },
    boost: {
      id: 'boost',
      label: 'Boost',
      factor: 3.80,       // ~380% up to controller peak
      maxMechW: 600,
      color: '#DC3220',
      shortDesc: 'Volle 95 Nm Peak (~380 %)',
    },
  };

  const ASSIST_ORDER = ['eco', 'tour', 'sport', 'sport_plus', 'boost'];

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

  // --- Geospatial Utilities ---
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

  // Smooth elevation profile slightly to eliminate SRTM micro-jitter (moving distance window)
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

  // Temperature-dependent Li-Ion usable capacity factor (13S 48V NMC/NCA cells)
  function batteryTempFactor(tempC) {
    if (tempC >= 18) return 1.0;
    if (tempC >= 5) return 1.0 - (18 - tempC) * 0.008; // ~-10% at 5°C
    if (tempC >= -5) return 0.896 - (5 - tempC) * 0.015; // ~-25% at -5°C
    return 0.72;
  }

  // Air density adjusts slightly with temperature
  function airDensity(tempC) {
    return AIR_DENSITY_BASE * (288.15 / (273.15 + Math.max(-20, Math.min(45, tempC))));
  }

  // Bafang M510 motor + controller electrical efficiency (typical 76–82%)
  function motorEfficiency(mechW, speedMs) {
    if (mechW <= 5) return 0.78;
    // Slight drop at very low speed / extreme load and very light partial load
    let eff = 0.81;
    if (mechW < 100) eff -= 0.04 * (1 - mechW / 100);
    if (mechW > 420) eff -= 0.04 * ((mechW - 420) / 200);
    if (speedMs < 3.0) eff -= 0.04;
    return Math.max(0.71, Math.min(0.83, eff));
  }

  /**
   * 48V 13S Li-Ion CC/CV Charging Time Calculator
   * Nominal voltage 48V (charge voltage 54.6V, average charging voltage ~51.5V)
   * 0% -> 80% SoC: Constant Current (CC) linear phase
   * 80% -> 100% SoC: Constant Voltage (CV) taper (~2.1x slower average rate)
   */
  function calculateChargeTimeMinutes(fromSocPct, toSocPct, batteryWh, chargerAmps, isDualMode) {
    const startPct = Math.max(0, Math.min(100, fromSocPct));
    const endPct = Math.max(startPct, Math.min(100, toSocPct));
    if (endPct <= startPct) return 0;

    // Effective power entering battery (accounting for ~92% cell/BMS charge acceptance)
    const avgChargeVoltage = 51.0;
    const ccPowerW = chargerAmps * avgChargeVoltage * 0.93;
    // In Dual mode with one charger, total Wh is 2x batteryWh (charging sequentially or parallel shares same charger)
    const totalNominalWh = batteryWh * (isDualMode ? 2 : 1);

    const ccEnd = Math.min(endPct, 80);
    const ccDeltaPct = Math.max(0, ccEnd - startPct);
    const cvStart = Math.max(startPct, 80);
    const cvDeltaPct = Math.max(0, endPct - cvStart);

    const ccWh = (ccDeltaPct / 100) * totalNominalWh;
    const cvWh = (cvDeltaPct / 100) * totalNominalWh;

    // CV phase averages ~46% of CC current
    const ccHours = ccWh / ccPowerW;
    const cvHours = cvWh / (ccPowerW * 0.46);
    return Math.round((ccHours + cvHours) * 60);
  }

  /**
   * Solve equilibrium speed (m/s) and power split on a single road segment
   */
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

    const rho = airDensity(tempC);
    const sinA = Math.sin(Math.atan(grade));
    const cosA = Math.cos(Math.atan(grade));
    const controllerMaxMechW = maxControllerAmps * 48 * 0.80;

    const uncappedMotorW = Math.min(
      humanPowerW * modeSpec.factor,
      modeSpec.maxMechW,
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
        accelWhPerKm: 0,
      };
    }

    const fAtCutoff = resistanceForce(cutoffMs);
    const pReqAtCutoffCrank = fAtCutoff > 0 ? (fAtCutoff * cutoffMs) / DRIVETRAIN_EFF : 0;

    let vMs = cutoffMs;
    let actualHumanW = humanPowerW;
    let motorMechW = 0;

    if (humanPowerW + uncappedMotorW <= pReqAtCutoffCrank) {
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
      vMs = cutoffMs;
      const idealHumanW = pReqAtCutoffCrank / (1 + modeSpec.factor);
      const blendedHumanW = 0.60 * idealHumanW + 0.40 * humanPowerW;
      actualHumanW = Math.min(humanPowerW, Math.max(35, blendedHumanW));
      motorMechW = Math.max(0, Math.min(uncappedMotorW, pReqAtCutoffCrank - actualHumanW));
    } else {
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

    const launchV = Math.min(vMs, cutoffMs);
    const kineticWhPerStop = (0.5 * totalMassKg * launchV * launchV) / 3600;
    const motorLaunchShare = modeSpec.factor / (1 + modeSpec.factor);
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
      accelWhPerKm,
    };
  }

  /**
   * Full route simulation (without charging stops first, then with optimal stops if needed)
   */
  function simulateRoute(coordinates, rawConfig) {
    if (!Array.isArray(coordinates) || coordinates.length < 2) {
      return null;
    }

    const modeSpec = ASSIST_MODES[rawConfig.assistMode] || ASSIST_MODES.tour;
    const tireSpec = TIRE_PRESETS[rawConfig.tirePreset] || TIRE_PRESETS.mtb_knobby;
    const aeroSpec = AERO_PRESETS[rawConfig.aeroPreset] || AERO_PRESETS.empty;
    const stopGoSpec = STOPGO_PRESETS[rawConfig.stopGoPreset] || STOPGO_PRESETS.mixed;

    const isDual = Boolean(rawConfig.dualBattery);
    const singleBatteryWh = Number(rawConfig.batteryWh) || 720;
    const totalNominalWh = singleBatteryWh * (isDual ? 2 : 1);
    const tempC = Number.isFinite(rawConfig.temperatureC) ? rawConfig.temperatureC : 15;
    const tempFactor = batteryTempFactor(tempC);
    const usableFactor = 0.90; // 48V 13S realistic usable depth before BMS voltage sag
    const effectiveCapWh = totalNominalWh * usableFactor * tempFactor;

    const startSocPct = Math.max(10, Math.min(100, Number(rawConfig.startSocPct) || 100));
    const reserveSocPct = Math.max(5, Math.min(30, Number(rawConfig.reserveSocPct) || 15));
    const chargerAmps = Number(rawConfig.chargerAmps) || 5;
    const calibrationFactor = 1 + (Number(rawConfig.calibrationPct) || 0) / 100;

    // System weight: rider + bike + cargo + extra 4kg if Dual Battery enabled
    const riderKg = Number(rawConfig.riderKg) || 80;
    const bikeKg = Number(rawConfig.bikeKg) || 26.5;
    const cargoKg = Number(rawConfig.cargoKg) || 5;
    const totalMassKg = riderKg + bikeKg + cargoKg + (isDual ? BATTERY_PACK_WEIGHT_KG : 0);

    const windSpeedMs = (Number(rawConfig.windSpeedKmh) || 0) / 3.6;
    const windFromDeg = Number(rawConfig.windDirectionDeg) || 0;

    const segParams = {
      totalMassKg,
      crr: tireSpec.crr,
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

    // First pass: pure physical energy demand per segment
    for (let i = 0; i < coordinates.length - 1; i++) {
      const [lon1, lat1] = coordinates[i];
      const [lon2, lat2] = coordinates[i + 1];
      const dM = haversineM(lat1, lon1, lat2, lon2);
      if (dM < 0.5) continue;

      const dElev = elevations[i + 1] - elevations[i];
      const grade = Math.max(-0.22, Math.min(0.25, dElev / dM));
      if (dElev > 0) totalAscentM += dElev;
      else totalDescentM += Math.abs(dElev);

      // Project meteorological wind (direction wind blows FROM) onto rider heading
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
        segWh,
        segSec,
      });
    }

    const totalDistKm = totalDistM / 1000;
    const avgMotorW = totalRideSec > 0 ? weightedMotorW / totalRideSec : 0;
    const avgHumanW = totalRideSec > 0 ? weightedHumanW / totalRideSec : segParams.humanPowerW;
    const avgHeadwindKmh = totalDistM > 0 ? (weightedHeadwindMs / totalDistM) * 3.6 : 0;
    const whPerKm = totalDistKm > 0 ? totalEnergyWh / totalDistKm : 0;

    // Second pass: Battery SoC trace + Automatic Charging Stop Planning
    const startEnergyWh = (startSocPct / 100) * effectiveCapWh;
    const reserveWh = (reserveSocPct / 100) * effectiveCapWh;
    const endSocWithoutCharging = ((startEnergyWh - totalEnergyWh) / effectiveCapWh) * 100;

    let currentWh = startEnergyWh;
    let remainingRouteWh = totalEnergyWh;
    const plannedStops = [];
    const profilePoints = [];

    // Downsample profile points cleanly for crisp chart performance (~180 points)
    const sampleStep = Math.max(1, Math.floor(segments.length / 180));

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
    });

    let noChargeWh = startEnergyWh;
    let totalChargeMinutes = 0;

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      currentWh -= seg.segWh;
      noChargeWh -= seg.segWh;
      remainingRouteWh -= seg.segWh;

      // Trigger charging stop if SoC hits reserve AND we still have meaningful distance left (> 1.5 km)
      const remainingDistKm = (totalDistM - seg.distEndM) / 1000;
      if (currentWh <= reserveWh && remainingDistKm > 1.5 && plannedStops.length < 4) {
        const arrivalSocPct = Math.max(5, (currentWh / effectiveCapWh) * 100);
        // How much energy do we need to finish with reserve + 8% buffer?
        const neededWhToFinish = remainingRouteWh + reserveWh + effectiveCapWh * 0.08;
        let targetSocPct = Math.min(95, Math.ceil((neededWhToFinish / effectiveCapWh) * 100));
        // Sweet spot optimization: if one charge up to 80% is enough OR we'll need another stop anyway, cap at 80% CC sweet spot!
        if (targetSocPct > 80 && neededWhToFinish > effectiveCapWh * 0.92) {
          targetSocPct = 80;
        }
        targetSocPct = Math.max(Math.min(80, arrivalSocPct + 25), Math.min(95, targetSocPct));

        const chargeMin = calculateChargeTimeMinutes(
          arrivalSocPct,
          targetSocPct,
          singleBatteryWh,
          chargerAmps,
          isDual
        );
        const chargeMinTo80 = calculateChargeTimeMinutes(
          arrivalSocPct,
          80,
          singleBatteryWh,
          chargerAmps,
          isDual
        );
        const chargeMinTo100 = calculateChargeTimeMinutes(
          arrivalSocPct,
          100,
          singleBatteryWh,
          chargerAmps,
          isDual
        );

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

        // Record pre-charge point & post-charge jump in chart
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
        });
      }
    }

    const finalSocPct = (currentWh / effectiveCapWh) * 100;
    const estRangeKm = whPerKm > 0 ? ((startEnergyWh - reserveWh) / whPerKm) : 0;

    return {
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
      modeSpec,
    };
  }

  /**
   * Smart Assist-Mode Recommendation:
   * If current mode requires a charging stop, check lower assist modes to see if
   * the rider can reach the destination WITHOUT stopping!
   */
  function findSmartAlternative(coordinates, config, currentResult) {
    if (!currentResult || !currentResult.needsCharging) return null;

    const currentIdx = ASSIST_ORDER.indexOf(config.assistMode);
    for (let i = currentIdx - 1; i >= 0; i--) {
      const altMode = ASSIST_ORDER[i];
      const altRes = simulateRoute(coordinates, { ...config, assistMode: altMode });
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

    // If even Eco isn't enough and Dual Battery is currently OFF, check Dual Battery!
    if (!config.dualBattery) {
      const dualRes = simulateRoute(coordinates, { ...config, dualBattery: true });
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

  /**
   * Build GPX XML string including route trackpoints + charging stop waypoints
   */
  function buildGpx(coordinates, result, meta) {
    const esc = (s) =>
      String(s || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const title = `${meta.startLabel || 'Start'} → ${meta.endLabel || 'Ziel'}`;
    const waypoints = (result.plannedStops || [])
      .map((s) => {
        const poi = s.selectedPoi;
        const lat = poi ? poi.lat : s.lat;
        const lon = poi ? poi.lon : s.lon;
        const name = poi
          ? `Ladestopp ${s.index}: ${poi.name}`
          : `Ladestopp ${s.index} (km ${s.distKm})`;
        const desc = `Ankunft ${s.arrivalSocPct}% -> Laden auf ${s.targetSocPct}% (~${s.chargeMinutes} min mit ${meta.chargerAmps}A)`;
        return `  <wpt lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}"><name>${esc(name)}</name><desc>${esc(desc)}</desc></wpt>`;
      })
      .join('\n');

    const trkpts = coordinates
      .map((c) => {
        const ele = Number.isFinite(c[2]) ? `<ele>${c[2].toFixed(1)}</ele>` : '';
        return `      <trkpt lat="${c[1].toFixed(6)}" lon="${c[0].toFixed(6)}">${ele}</trkpt>`;
      })
      .join('\n');

    return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Omnium Range Planner (Bafang M510)" xmlns="http://www.topografix.com/GPX/1/1">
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
    ASSIST_ORDER,
    HUMAN_PRESETS,
    TIRE_PRESETS,
    AERO_PRESETS,
    STOPGO_PRESETS,
    BATTERY_PACK_WEIGHT_KG,
    simulateRoute,
    findSmartAlternative,
    calculateChargeTimeMinutes,
    buildGpx,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else {
    global.OmniumPhysics = exported;
  }
})(typeof window !== 'undefined' ? window : globalThis);
