/**
 * Dual-mode API helper:
 * - When hosted on Node.js / Cloud Run, uses /api/* proxy endpoints.
 * - When hosted statically (GitHub Pages / Cloudflare Pages / Netlify at 0 EUR),
 *   automatically calls public CORS-enabled OSM / BRouter / Open-Meteo APIs directly.
 */
(function (global) {
  let useBackendProxy = null;

  async function hasBackend() {
    if (useBackendProxy !== null) return useBackendProxy;
    try {
      const r = await fetch('./api/health', { cache: 'no-store' });
      const ct = r.headers.get('content-type') || '';
      useBackendProxy = r.ok && ct.includes('application/json');
    } catch {
      useBackendProxy = false;
    }
    return useBackendProxy;
  }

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

  async function geocode(q) {
    if (await hasBackend()) {
      const r = await fetch(`./api/geocode?q=${encodeURIComponent(q)}`);
      if (r.ok) return r.json();
    }
    const r = await fetch(
      `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6&lang=de&lat=51.16&lon=10.45`
    );
    if (!r.ok) return { results: [] };
    const data = await r.json();
    const results = (data.features || []).map((f) => {
      const p = f.properties || {};
      const [lon, lat] = f.geometry.coordinates;
      const parts = [
        p.name,
        p.street ? `${p.street}${p.housenumber ? ' ' + p.housenumber : ''}` : null,
        p.postcode && p.city ? `${p.postcode} ${p.city}` : p.city || p.town || p.village,
        p.state,
        p.country,
      ].filter(Boolean);
      const deduped = [...new Set(parts)];
      return {
        label: deduped.slice(0, 3).join(', '),
        sublabel: deduped.slice(1, 4).join(', '),
        lat,
        lon,
      };
    });
    return { results };
  }

  async function reverseGeocode(lat, lon) {
    if (await hasBackend()) {
      const r = await fetch(`./api/reverse?lat=${lat}&lon=${lon}`);
      if (r.ok) return r.json();
    }
    try {
      const r = await fetch(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lon}&lang=de`);
      if (r.ok) {
        const data = await r.json();
        const p = data.features?.[0]?.properties || {};
        const label = [
          p.street ? `${p.street}${p.housenumber ? ' ' + p.housenumber : ''}` : p.name,
          p.city || p.town || p.village,
        ]
          .filter(Boolean)
          .join(', ');
        return { label: label || `${lat.toFixed(4)}, ${lon.toFixed(4)}` };
      }
    } catch {
      // ignore
    }
    return { label: `${lat.toFixed(4)}, ${lon.toFixed(4)}` };
  }

  async function enrichElevationDirect(coords2d) {
    const maxSamples = 85;
    const step = Math.max(1, Math.floor(coords2d.length / maxSamples));
    const idxs = [];
    for (let i = 0; i < coords2d.length; i += step) idxs.push(i);
    if (idxs[idxs.length - 1] !== coords2d.length - 1) idxs.push(coords2d.length - 1);

    const lats = idxs.map((i) => coords2d[i][1].toFixed(5)).join(',');
    const lons = idxs.map((i) => coords2d[i][0].toFixed(5)).join(',');
    let elevs = idxs.map(() => 0);
    try {
      const r = await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${lats}&longitude=${lons}`);
      if (r.ok) {
        const d = await r.json();
        if (Array.isArray(d.elevation) && d.elevation.length === idxs.length) {
          elevs = d.elevation.map((e) => (Number.isFinite(e) ? e : 0));
        }
      }
    } catch {
      // keep 0
    }
    const out = [];
    let s = 0;
    for (let i = 0; i < coords2d.length; i++) {
      while (s < idxs.length - 2 && i > idxs[s + 1]) s++;
      const i0 = idxs[s];
      const i1 = idxs[Math.min(s + 1, idxs.length - 1)];
      const t = i1 === i0 ? 0 : (i - i0) / (i1 - i0);
      const e = elevs[s] + t * (elevs[Math.min(s + 1, elevs.length - 1)] - elevs[s]);
      out.push([coords2d[i][0], coords2d[i][1], Number(e.toFixed(1))]);
    }
    return out;
  }

  function parseBrouterSurface(messages) {
    if (!Array.isArray(messages) || messages.length < 2) return null;
    const header = messages[0];
    const distIdx = header.indexOf('Distance');
    const tagsIdx = header.indexOf('WayTags');
    if (distIdx < 0 || tagsIdx < 0) return null;

    let totalM = 0;
    let pavedM = 0;
    let gravelM = 0;
    let cobbleM = 0;
    let cyclewayM = 0;
    let sideRoadM = 0;
    let mainRoadM = 0;

    for (let i = 1; i < messages.length; i++) {
      const row = messages[i];
      const dist = Number(row[distIdx]) || 0;
      if (dist <= 0) continue;
      totalM += dist;
      const tags = String(row[tagsIdx] || '');

      const surfaceMatch = tags.match(/\bsurface=([^\s]+)/);
      const highwayMatch = tags.match(/\bhighway=([^\s]+)/);
      const trackMatch = tags.match(/\btracktype=([^\s]+)/);
      const surface = surfaceMatch ? surfaceMatch[1] : '';
      const highway = highwayMatch ? highwayMatch[1] : '';
      const tracktype = trackMatch ? trackMatch[1] : '';

      // Surface classification
      if (/^(asphalt|concrete|paved|concrete:plates|concrete:lanes|tartan)$/.test(surface)) {
        pavedM += dist;
      } else if (/^(paving_stones|sett|cobblestone|unhewn_cobblestone|bricks)$/.test(surface)) {
        cobbleM += dist;
      } else if (/^(gravel|fine_gravel|compacted|unpaved|dirt|earth|ground|grass|mud|sand|pebblestone|woodchips|rock)$/.test(surface)) {
        gravelM += dist;
      } else if (highway === 'track' || highway === 'path' || highway === 'bridleway') {
        if (tracktype === 'grade1') pavedM += dist;
        else gravelM += dist;
      } else if (/^(cycleway|residential|living_street|tertiary|secondary|primary|unclassified|service|pedestrian|footway)$/.test(highway)) {
        pavedM += dist;
      } else {
        pavedM += dist * 0.65;
        gravelM += dist * 0.35;
      }

      // Quietness / road type classification
      if (
        /^(cycleway|path|pedestrian|footway|living_street)$/.test(highway) ||
        tags.includes('bicycle_road=yes') ||
        tags.includes('cycleway=')
      ) {
        cyclewayM += dist;
      } else if (/^(residential|unclassified|service|track|bridleway)$/.test(highway)) {
        sideRoadM += dist;
      } else if (/^(primary|secondary|tertiary|trunk|primary_link|secondary_link)$/.test(highway)) {
        mainRoadM += dist;
      } else {
        sideRoadM += dist;
      }
    }

    if (totalM < 50) return null;
    const pavedPct = Math.round((pavedM / totalM) * 100);
    const gravelPct = Math.round((gravelM / totalM) * 100);
    const cobblePct = Math.max(0, 100 - pavedPct - gravelPct);
    const quietPct = Math.min(100, Math.round(((cyclewayM + sideRoadM) / totalM) * 100));
    const cyclewayPct = Math.round((cyclewayM / totalM) * 100);
    const mainRoadPct = Math.max(0, 100 - quietPct);

    // Extra rolling resistance Crr bonus from unpaved / cobble sections
    const gravelShare = gravelM / totalM;
    const cobbleShare = cobbleM / totalM;
    const surfaceCrrDelta = Number((gravelShare * 0.0036 + cobbleShare * 0.0012).toFixed(5));

    return {
      pavedPct,
      gravelPct,
      cobblePct,
      quietPct,
      cyclewayPct,
      mainRoadPct,
      surfaceCrrDelta,
    };
  }

  async function fetchRoute(startLon, startLat, endLon, endLat, profile, alternativeIdx = 0) {
    if (alternativeIdx === 0 && (await hasBackend())) {
      const r = await fetch(
        `./api/route?start=${encodeURIComponent(`${startLon},${startLat}`)}&end=${encodeURIComponent(`${endLon},${endLat}`)}&profile=${encodeURIComponent(profile)}`
      );
      if (r.ok) return r.json();
    }

    const brouterProfiles = {
      safety: 'safety',
      trekking: 'trekking',
      gravel: 'gravel',
      lowtraffic: 'fastbike-lowtraffic',
      flat: 'river',
      fastbike: 'fastbike-lowtraffic',
      mtb: 'mtb',
    };
    const bProfile = brouterProfiles[profile] || 'safety';
    const altIdx = Math.max(0, Math.min(3, Number(alternativeIdx) || 0));

    try {
      const bUrl = `https://brouter.de/brouter?lonlats=${startLon.toFixed(6)},${startLat.toFixed(6)}|${endLon.toFixed(6)},${endLat.toFixed(6)}&profile=${encodeURIComponent(bProfile)}&alternativeidx=${altIdx}&format=geojson`;
      const r = await fetch(bUrl);
      if (r.ok) {
        const geo = await r.json();
        const feat = geo.features?.[0];
        const coords = feat?.geometry?.coordinates;
        if (Array.isArray(coords) && coords.length >= 2) {
          const hasElev = coords.some((c) => typeof c[2] === 'number' && c[2] !== 0);
          const surface = parseBrouterSurface(feat?.properties?.messages);
          return {
            source: 'brouter',
            profile: bProfile,
            alternativeIdx: altIdx,
            surface,
            coordinates: hasElev ? coords : await enrichElevationDirect(coords),
          };
        }
      }
    } catch {
      // fall through to OSRM only for primary route
    }

    if (altIdx > 0) return null;

    const osrmUrl = `https://routing.openstreetmap.de/routed-bike/route/v1/driving/${startLon.toFixed(6)},${startLat.toFixed(6)};${endLon.toFixed(6)},${endLat.toFixed(6)}?overview=full&geometries=geojson`;
    const r = await fetch(osrmUrl);
    if (!r.ok) throw new Error('Routing-API konnte keine Fahrradroute berechnen.');
    const data = await r.json();
    const coords2d = data.routes?.[0]?.geometry?.coordinates;
    if (!Array.isArray(coords2d) || coords2d.length < 2) {
      throw new Error('Keine Fahrradroute zwischen Start und Ziel gefunden.');
    }
    return {
      source: 'osrm+open-meteo',
      profile,
      alternativeIdx: 0,
      surface: null,
      coordinates: await enrichElevationDirect(coords2d),
    };
  }

  async function fetchWeather(lat, lon) {
    if (await hasBackend()) {
      const r = await fetch(`./api/weather?lat=${lat}&lon=${lon}`);
      if (r.ok) return r.json();
    }
    try {
      const r = await fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&current=temperature_2m,wind_speed_10m,wind_direction_10m,weather_code&wind_speed_unit=kmh&timezone=auto`
      );
      if (r.ok) {
        const d = await r.json();
        const cur = d.current || {};
        return {
          temperatureC: Number.isFinite(cur.temperature_2m) ? cur.temperature_2m : 15,
          windSpeedKmh: Number.isFinite(cur.wind_speed_10m) ? cur.wind_speed_10m : 0,
          windDirectionDeg: Number.isFinite(cur.wind_direction_10m) ? cur.wind_direction_10m : 0,
        };
      }
    } catch {
      // fallback
    }
    return { temperatureC: 15, windSpeedKmh: 0, windDirectionDeg: 0, fallback: true };
  }

  async function fetchChargers(lat, lon, radius = 3500) {
    if (await hasBackend()) {
      const r = await fetch(`./api/chargers?lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}&radius=${radius}`);
      if (r.ok) return r.json();
    }

    const query = `
      [out:json][timeout:10];
      (
        node["amenity"="charging_station"]["bicycle"="yes"](around:${radius},${lat},${lon});
        way["amenity"="charging_station"]["bicycle"="yes"](around:${radius},${lat},${lon});
        node["amenity"="charging_station"]["socket:schuko"](around:${radius},${lat},${lon});
        node["amenity"="charging_station"]["motorcar"!="yes"](around:${radius},${lat},${lon});
        node["shop"="bicycle"](around:${Math.min(radius, 2500)},${lat},${lon});
        node["amenity"~"^(cafe|biergarten)$"](around:${Math.min(radius, 2000)},${lat},${lon});
      );
      out center 25;
    `;
    for (const endpoint of [
      'https://overpass-api.de/api/interpreter',
      'https://overpass.kumi.systems/api/interpreter',
    ]) {
      try {
        const r = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: `data=${encodeURIComponent(query)}`,
        });
        if (!r.ok) continue;
        const data = await r.json();
        const pois = (data.elements || [])
          .map((el) => {
            const pLat = el.lat ?? el.center?.lat;
            const pLon = el.lon ?? el.center?.lon;
            if (!Number.isFinite(pLat) || !Number.isFinite(pLon)) return null;
            const t = el.tags || {};
            let category = 'cafe';
            let priority = 2;
            if (t.amenity === 'charging_station') {
              category = 'ebike_charger';
              priority = 0;
            } else if (t.shop === 'bicycle') {
              category = 'bike_shop';
              priority = 1;
            }
            const distanceM = Math.round(haversineM(lat, lon, pLat, pLon));
            const name =
              t.name ||
              t.operator ||
              (category === 'ebike_charger'
                ? 'E-Bike Ladestation'
                : category === 'bike_shop'
                ? 'Fahrradladen'
                : 'Café / Einkehr');
            const detailParts = [];
            if (t.fee === 'no') detailParts.push('Kostenlos');
            if (t['socket:schuko']) detailParts.push('Schuko 230V');
            if (t.opening_hours) detailParts.push(t.opening_hours);
            return {
              id: `${el.type}-${el.id}`,
              name,
              category,
              priority,
              distanceM,
              lat: pLat,
              lon: pLon,
              detail: detailParts.slice(0, 2).join(' · '),
            };
          })
          .filter(Boolean)
          .sort((a, b) => a.priority - b.priority || a.distanceM - b.distanceM)
          .slice(0, 8);
        return { pois };
      } catch {
        // try next mirror
      }
    }
    return { pois: [], fallback: true };
  }

  global.OmniumApi = {
    geocode,
    reverseGeocode,
    fetchRoute,
    fetchWeather,
    fetchChargers,
  };
})(window);
