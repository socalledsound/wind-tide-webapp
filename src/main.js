import './style.css';
import {
  SF_BAY_PRESETS,
  checkGeolocationSupport,
  getDevicePosition,
  watchDevicePosition,
  clearPositionWatch,
} from './services/geolocation.js';
import { fetchWeather, fetchMarine } from './services/weather.js';
import {
  findNearestTideStations,
  fetchTidePredictions,
  haversineKm,
} from './services/tides.js';
import {
  formatTemp,
  formatWind,
  formatKnots,
  formatHeight,
  formatDistance,
  degreesToCompass,
  formatTimeShort,
  describeWeatherCode,
} from './utils/units.js';

const UNIT_STORAGE_KEY = 'sf_bay_unit_system';
const AUTO_REFRESH_MS = 5000;
const MOVE_THRESHOLD_KM = 0.05; // 50 meters

const state = {
  unitSystem: localStorage.getItem(UNIT_STORAGE_KEY) || 'imperial',
  gpsSupport: { supported: false, secureContext: true, permissionState: 'unknown' },
  gpsStatus: 'checking', // 'checking' | 'ok' | 'warn' | 'err'
  gpsMessage: 'Checking device GPS...',
  location: {
    lat: SF_BAY_PRESETS[0].lat,
    lon: SF_BAY_PRESETS[0].lon,
    label: SF_BAY_PRESETS[0].name,
    source: 'preset', // 'gps' | 'preset'
    accuracy: null,
  },
  autoRefresh: true,
  watchId: null,
  refreshTimer: null,
  isRefreshing: false,
  loading: false,
  error: null,
  weather: null,
  marine: null,
  stations: [],
  selectedStationId: null,
  manualStationOverride: false,
  tides: null,
  lastUpdated: null,
};

const appEl = document.getElementById('app');

function setUnitSystem(unit) {
  state.unitSystem = unit;
  try {
    localStorage.setItem(UNIT_STORAGE_KEY, unit);
  } catch {
    // Ignore storage errors
  }
  render();
}

async function loadAllDataForLocation(lat, lon, { silent = false } = {}) {
  if (state.isRefreshing) return;
  state.isRefreshing = true;

  if (!silent) {
    state.loading = true;
    state.error = null;
    render();
  }

  try {
    const [weatherData, marineData, nearestStations] = await Promise.all([
      fetchWeather(lat, lon),
      fetchMarine(lat, lon),
      findNearestTideStations(lat, lon, 5),
    ]);

    state.weather = weatherData;
    state.marine = marineData;
    state.stations = nearestStations;

    if (nearestStations.length > 0) {
      const keepExisting =
        state.manualStationOverride &&
        nearestStations.some((s) => s.id === state.selectedStationId);
      const stationId = keepExisting ? state.selectedStationId : nearestStations[0].id;
      state.selectedStationId = stationId;
      state.tides = await fetchTidePredictions(stationId);
    } else {
      state.selectedStationId = null;
      state.tides = null;
    }

    state.error = null;
    state.lastUpdated = new Date();
  } catch (err) {
    state.error = err.message || 'Failed to fetch marine and weather data.';
  } finally {
    state.isRefreshing = false;
    state.loading = false;
    render();
  }
}

async function handleStationChange(stationId) {
  state.selectedStationId = stationId;
  state.manualStationOverride = true;
  state.loading = true;
  render();
  try {
    state.tides = await fetchTidePredictions(stationId);
  } catch (err) {
    state.error = err.message || 'Failed to load tide station predictions.';
  } finally {
    state.loading = false;
    render();
  }
}

function startGpsWatch() {
  clearPositionWatch(state.watchId);
  state.watchId = watchDevicePosition(
    (pos) => {
      const movedKm =
        state.location.source === 'gps'
          ? haversineKm(state.location.lat, state.location.lon, pos.lat, pos.lon)
          : Infinity;

      state.gpsStatus = 'ok';
      state.gpsMessage = `Device GPS tracking (±${Math.round(pos.accuracy)} m)`;
      state.location = {
        lat: pos.lat,
        lon: pos.lon,
        label: 'Current GPS Position',
        source: 'gps',
        accuracy: pos.accuracy,
      };

      if (movedKm >= MOVE_THRESHOLD_KM) {
        state.manualStationOverride = false;
        loadAllDataForLocation(pos.lat, pos.lon, { silent: true });
      } else {
        render();
      }
    },
    (err) => {
      state.gpsStatus = 'warn';
      state.gpsMessage = `${err.message} Using ${state.location.label}.`;
      render();
    }
  );
}

function startAutoRefreshLoop() {
  if (state.refreshTimer) {
    clearInterval(state.refreshTimer);
  }
  state.refreshTimer = setInterval(() => {
    if (!state.autoRefresh || document.hidden) return;
    loadAllDataForLocation(state.location.lat, state.location.lon, { silent: true });
  }, AUTO_REFRESH_MS);
}

function toggleAutoRefresh() {
  state.autoRefresh = !state.autoRefresh;
  if (state.autoRefresh) {
    if (state.location.source === 'gps') {
      startGpsWatch();
    }
    loadAllDataForLocation(state.location.lat, state.location.lon, { silent: true });
  } else {
    clearPositionWatch(state.watchId);
    state.watchId = null;
  }
  render();
}

async function requestGpsAndLoad() {
  state.gpsStatus = 'checking';
  state.gpsMessage = 'Requesting device GPS...';
  state.manualStationOverride = false;
  render();

  try {
    const pos = await getDevicePosition();
    state.gpsStatus = 'ok';
    state.gpsMessage = `Device GPS tracking (±${Math.round(pos.accuracy)} m)`;
    state.location = {
      lat: pos.lat,
      lon: pos.lon,
      label: 'Current GPS Position',
      source: 'gps',
      accuracy: pos.accuracy,
    };
    await loadAllDataForLocation(pos.lat, pos.lon);
    if (state.autoRefresh) {
      startGpsWatch();
    }
  } catch (err) {
    state.gpsStatus = 'warn';
    state.gpsMessage = `${err.message} Using ${state.location.label}.`;
    await loadAllDataForLocation(state.location.lat, state.location.lon);
  }
}

function selectPreset(preset) {
  clearPositionWatch(state.watchId);
  state.watchId = null;
  state.manualStationOverride = false;
  state.location = {
    lat: preset.lat,
    lon: preset.lon,
    label: preset.name,
    source: 'preset',
    accuracy: null,
  };
  loadAllDataForLocation(preset.lat, preset.lon);
}

function renderCompassSvg(deg) {
  const rotation = typeof deg === 'number' && !Number.isNaN(deg) ? deg : 0;
  return `
    <svg class="compass" viewBox="0 0 100 100" aria-label="Wind direction ${Math.round(rotation)} degrees">
      <circle cx="50" cy="50" r="44" fill="none" stroke="rgba(148,197,240,0.22)" stroke-width="2" />
      <text x="50" y="16" text-anchor="middle" fill="#8fa9c4" font-size="10" font-weight="700">N</text>
      <text x="86" y="53" text-anchor="middle" fill="#8fa9c4" font-size="10" font-weight="700">E</text>
      <text x="50" y="92" text-anchor="middle" fill="#8fa9c4" font-size="10" font-weight="700">S</text>
      <text x="14" y="53" text-anchor="middle" fill="#8fa9c4" font-size="10" font-weight="700">W</text>
      <g transform="rotate(${rotation} 50 50)">
        <polygon points="50,18 57,52 50,46 43,52" fill="#38bdf8" />
        <polygon points="50,82 55,52 50,56 45,52" fill="rgba(148,197,240,0.35)" />
      </g>
      <circle cx="50" cy="50" r="4" fill="#e8f1f8" />
    </svg>
  `;
}

function computeCurrentTideInfo(tides) {
  if (!tides || !tides.hourly || tides.hourly.length < 2) {
    return { currentHeightM: null, trend: 'Unknown' };
  }
  const now = Date.now();
  const hourly = tides.hourly;

  // Find bracketing points
  let idx = hourly.findIndex((p) => p.timestamp >= now);
  if (idx <= 0) idx = 1;
  if (idx >= hourly.length) idx = hourly.length - 1;

  const prev = hourly[idx - 1];
  const next = hourly[idx];
  const span = next.timestamp - prev.timestamp || 1;
  const t = Math.max(0, Math.min(1, (now - prev.timestamp) / span));
  const currentHeightM = prev.heightM + t * (next.heightM - prev.heightM);
  const trend = next.heightM >= prev.heightM ? 'Rising' : 'Falling';

  return { currentHeightM, trend };
}

function renderTideCurveSvg(tides, unitSystem) {
  const hourly = (tides?.hourly || []).slice(0, 28);
  if (hourly.length < 2) {
    return '<p class="sub-value">Hourly tide curve unavailable.</p>';
  }

  const width = 760;
  const height = 140;
  const padX = 16;
  const padY = 18;

  const minH = Math.min(...hourly.map((p) => p.heightM));
  const maxH = Math.max(...hourly.map((p) => p.heightM));
  const rangeH = maxH - minH || 1;

  const tStart = hourly[0].timestamp;
  const tEnd = hourly[hourly.length - 1].timestamp;
  const rangeT = tEnd - tStart || 1;

  const toX = (ts) => padX + ((ts - tStart) / rangeT) * (width - padX * 2);
  const toY = (h) => height - padY - ((h - minH) / rangeH) * (height - padY * 2);

  const points = hourly.map((p) => `${toX(p.timestamp).toFixed(1)},${toY(p.heightM).toFixed(1)}`);
  const polyline = points.join(' ');
  const areaPath = `M ${toX(tStart).toFixed(1)},${height - padY} L ${points.join(' L ')} L ${toX(tEnd).toFixed(1)},${height - padY} Z`;

  const now = Date.now();
  let nowMarker = '';
  if (now >= tStart && now <= tEnd) {
    const nx = toX(now).toFixed(1);
    nowMarker = `
      <line x1="${nx}" y1="${padY - 6}" x2="${nx}" y2="${height - padY}" stroke="#fbbf24" stroke-width="1.5" stroke-dasharray="4 3" />
      <text x="${nx}" y="11" text-anchor="middle" fill="#fbbf24" font-size="10" font-weight="700">NOW</text>
    `;
  }

  return `
    <svg class="tide-svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none">
      <defs>
        <linearGradient id="tideFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.35" />
          <stop offset="100%" stop-color="#38bdf8" stop-opacity="0.02" />
        </linearGradient>
      </defs>
      <path d="${areaPath}" fill="url(#tideFill)" />
      <polyline fill="none" stroke="#38bdf8" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="${polyline}" />
      ${nowMarker}
      <text x="${padX}" y="${height - 4}" fill="#8fa9c4" font-size="10">${formatTimeShort(hourly[0].time)}</text>
      <text x="${width - padX}" y="${height - 4}" text-anchor="end" fill="#8fa9c4" font-size="10">${formatTimeShort(hourly[hourly.length - 1].time)}</text>
      <text x="${padX}" y="${padY}" fill="#8fa9c4" font-size="10">Max ${formatHeight(maxH, unitSystem)}</text>
    </svg>
  `;
}

function render() {
  const u = state.unitSystem;
  const w = state.weather?.current;
  const m = state.marine?.current;
  const selectedStation = state.stations.find((s) => s.id === state.selectedStationId);
  const tideInfo = computeCurrentTideInfo(state.tides);

  const nowTs = Date.now();
  const upcomingHilo = (state.tides?.hilo || [])
    .filter((p) => p.timestamp >= nowTs - 30 * 60 * 1000)
    .slice(0, 4);
  const nextTideIdx = upcomingHilo.findIndex((p) => p.timestamp >= nowTs);

  appEl.innerHTML = `
    <div class="app-shell">
      <header class="topbar">
        <div class="brand">
          <h1>SF Bay Wind, Swell &amp; Tide</h1>
          <p>Live device GPS + Open-Meteo Weather/Marine + NOAA Tides</p>
        </div>
        <div class="controls">
          <button id="gps-btn" class="btn btn-primary" type="button">
            ${state.loading ? 'Refreshing...' : 'Use My GPS'}
          </button>
          <button
            id="auto-refresh-btn"
            class="btn btn-live ${state.autoRefresh ? '' : 'paused'}"
            type="button"
            title="Toggle automatic 5-second data and GPS updates"
          >
            <span class="live-dot"></span>
            ${state.autoRefresh ? 'Live · 5s' : 'Auto-Update Off'}
          </button>
          <div class="unit-toggle" role="group" aria-label="Unit system">
            <button id="unit-imperial" type="button" class="${u === 'imperial' ? 'active' : ''}">
              Imperial (°F, mph, ft)
            </button>
            <button id="unit-metric" type="button" class="${u === 'metric' ? 'active' : ''}">
              Metric (°C, km/h, m)
            </button>
          </div>
        </div>
      </header>

      <section class="location-bar">
        <div class="status-row">
          <span class="gps-badge ${state.gpsStatus}">
            ${state.gpsSupport.supported ? 'GPS API Ready' : 'No GPS API'} · ${state.gpsMessage}
          </span>
          <span class="coords-text">
            <strong>${state.location.label}</strong> (${state.location.lat.toFixed(4)}, ${state.location.lon.toFixed(4)})
            ${state.lastUpdated ? `· Updated ${state.lastUpdated.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}` : ''}
          </span>
        </div>
        <div class="presets-row">
          <span class="presets-label">SF Bay Spots:</span>
          ${SF_BAY_PRESETS.map(
            (p) => `
              <button
                type="button"
                class="chip ${state.location.source === 'preset' && state.location.label === p.name ? 'active' : ''}"
                data-preset="${p.name}"
              >
                ${p.name}
              </button>
            `
          ).join('')}
        </div>
      </section>

      ${state.error ? `<div class="banner error">${state.error}</div>` : ''}

      <main class="grid">
        <!-- Temperature -->
        <section class="card card-temp">
          <div class="card-header">
            <span class="card-title">Temperature</span>
          </div>
          <div>
            <div class="big-value">${w ? formatTemp(w.temperature_2m, u) : '--'}</div>
            <div class="sub-value">${w ? describeWeatherCode(w.weather_code) : 'Loading...'}</div>
          </div>
          <div class="metrics-list">
            <div class="metric-item">
              <span class="metric-label">Feels Like</span>
              <span class="metric-val">${w ? formatTemp(w.apparent_temperature, u) : '--'}</span>
            </div>
            <div class="metric-item">
              <span class="metric-label">Timezone</span>
              <span class="metric-val">${state.weather?.timezone_abbreviation || '--'}</span>
            </div>
          </div>
        </section>

        <!-- Wind -->
        <section class="card card-wind">
          <div class="card-header">
            <span class="card-title">Wind</span>
          </div>
          <div class="wind-hero">
            <div>
              <div class="big-value">${w ? formatWind(w.wind_speed_10m, u) : '--'}</div>
              <div class="sub-value">
                ${w ? `${degreesToCompass(w.wind_direction_10m)} (${Math.round(w.wind_direction_10m)}°) · ${formatKnots(w.wind_speed_10m)}` : 'Loading...'}
              </div>
            </div>
            ${renderCompassSvg(w?.wind_direction_10m)}
          </div>
          <div class="metrics-list">
            <div class="metric-item">
              <span class="metric-label">Gusts</span>
              <span class="metric-val">${w ? `${formatWind(w.wind_gusts_10m, u)} (${formatKnots(w.wind_gusts_10m)})` : '--'}</span>
            </div>
            <div class="metric-item">
              <span class="metric-label">Direction (From)</span>
              <span class="metric-val">${w ? `${degreesToCompass(w.wind_direction_10m)} · ${Math.round(w.wind_direction_10m)}°` : '--'}</span>
            </div>
          </div>
        </section>

        <!-- Swell & Waves -->
        <section class="card card-swell">
          <div class="card-header">
            <span class="card-title">Swell &amp; Waves</span>
          </div>
          <div>
            <div class="big-value">${m ? formatHeight(m.swell_wave_height ?? m.wave_height, u) : '--'}</div>
            <div class="sub-value">
              ${
                m
                  ? `Primary Swell · ${m.swell_wave_period ? `${Math.round(m.swell_wave_period)}s` : '--'} ${
                      m.swell_wave_direction !== null && m.swell_wave_direction !== undefined
                        ? `from ${degreesToCompass(m.swell_wave_direction)} (${Math.round(m.swell_wave_direction)}°)`
                        : ''
                    }`
                  : 'Loading...'
              }
            </div>
          </div>
          <div class="metrics-list">
            <div class="metric-item">
              <span class="metric-label">Combined Wave</span>
              <span class="metric-val">${m ? formatHeight(m.wave_height, u) : '--'}</span>
            </div>
            <div class="metric-item">
              <span class="metric-label">Wind Wave</span>
              <span class="metric-val">${m ? formatHeight(m.wind_wave_height, u) : '--'}</span>
            </div>
          </div>
          ${
            state.marine?.isFallbackGrid
              ? `<div class="note-pill">Sheltered Bay Grid: showing ${state.marine.gridLabel}</div>`
              : ''
          }
        </section>

        <!-- Tides -->
        <section class="card card-tides">
          <div class="card-header">
            <span class="card-title">NOAA Tide Predictions (MLLW)</span>
            <div class="tide-header-right">
              ${
                selectedStation
                  ? `<span class="sub-value">${formatDistance(selectedStation.distanceKm, u)} away</span>`
                  : ''
              }
              <select id="station-select" class="station-select" aria-label="NOAA Tide Station">
                ${
                  state.stations.length
                    ? state.stations
                        .map(
                          (s) => `
                          <option value="${s.id}" ${s.id === state.selectedStationId ? 'selected' : ''}>
                            ${s.name} (${s.id})
                          </option>
                        `
                        )
                        .join('')
                    : '<option>Finding nearest NOAA station...</option>'
                }
              </select>
            </div>
          </div>

          <div class="tide-summary">
            <div>
              <div class="big-value">${tideInfo.currentHeightM !== null ? formatHeight(tideInfo.currentHeightM, u, 2) : '--'}</div>
              <div class="sub-value">Estimated current tide level (MLLW)</div>
            </div>
            <span class="tide-state-pill">
              ${tideInfo.trend === 'Rising' ? '▲ Rising Tide' : tideInfo.trend === 'Falling' ? '▼ Falling Tide' : 'Tide Trend'}
            </span>
          </div>

          <div class="tide-chart-wrap">
            ${renderTideCurveSvg(state.tides, u)}
          </div>

          <div class="hilo-grid">
            ${
              upcomingHilo.length
                ? upcomingHilo
                    .map(
                      (p, idx) => `
                      <div class="hilo-item ${idx === nextTideIdx ? 'next' : ''}">
                        <span class="hilo-type ${p.type === 'H' ? 'high' : 'low'}">
                          ${p.type === 'H' ? 'High Tide' : 'Low Tide'} ${idx === nextTideIdx ? '· Next' : ''}
                        </span>
                        <span class="hilo-height">${formatHeight(p.heightM, u, 2)}</span>
                        <span class="hilo-time">${formatTimeShort(p.time)}</span>
                      </div>
                    `
                    )
                    .join('')
                : '<p class="sub-value">Loading high/low schedule...</p>'
            }
          </div>
        </section>
      </main>

      <footer class="footer">
        Data sources:
        <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo Weather &amp; Marine API</a>
        ·
        <a href="https://api.tidesandcurrents.noaa.gov/api/prod/" target="_blank" rel="noreferrer">NOAA Tides &amp; Currents API</a>
      </footer>
    </div>
  `;

  // Bind event listeners
  document.getElementById('gps-btn')?.addEventListener('click', requestGpsAndLoad);
  document.getElementById('auto-refresh-btn')?.addEventListener('click', toggleAutoRefresh);
  document.getElementById('unit-imperial')?.addEventListener('click', () => setUnitSystem('imperial'));
  document.getElementById('unit-metric')?.addEventListener('click', () => setUnitSystem('metric'));

  document.getElementById('station-select')?.addEventListener('change', (e) => {
    handleStationChange(e.target.value);
  });

  document.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = SF_BAY_PRESETS.find((p) => p.name === btn.dataset.preset);
      if (preset) selectPreset(preset);
    });
  });
}

async function init() {
  state.gpsSupport = await checkGeolocationSupport();
  startAutoRefreshLoop();
  render();

  if (!state.gpsSupport.supported) {
    state.gpsStatus = 'err';
    state.gpsMessage = `Geolocation not supported. Showing ${state.location.label}.`;
    await loadAllDataForLocation(state.location.lat, state.location.lon);
    return;
  }

  if (!state.gpsSupport.secureContext) {
    state.gpsStatus = 'warn';
    state.gpsMessage = `HTTPS/localhost required for GPS. Showing ${state.location.label}.`;
    await loadAllDataForLocation(state.location.lat, state.location.lon);
    return;
  }

  await requestGpsAndLoad();
}

init();
