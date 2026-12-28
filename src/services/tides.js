const STATIONS_URL =
  'https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations.json?type=tidepredictions';
const DATAGETTER_URL = 'https://api.tidesandcurrents.noaa.gov/api/prod/datagetter';
const STATIONS_CACHE_KEY = 'noaa_tide_stations_v1';
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
let memoryStationsCache = null;

/**
 * Haversine distance in kilometers between two lat/lon pairs.
 */
export function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatNoaaDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

/**
 * Loads all NOAA tide prediction stations, using localStorage cache when fresh.
 */
export async function getTideStations() {
  if (memoryStationsCache) {
    return memoryStationsCache;
  }

  try {
    const cached = localStorage.getItem(STATIONS_CACHE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Date.now() - parsed.savedAt < CACHE_TTL_MS && Array.isArray(parsed.stations)) {
        memoryStationsCache = parsed.stations;
        return parsed.stations;
      }
    }
  } catch {
    // Ignore storage errors
  }

  const res = await fetch(STATIONS_URL);
  if (!res.ok) {
    throw new Error(`NOAA Stations API error (${res.status})`);
  }
  const json = await res.json();
  const stations = (json.stations || []).map((s) => ({
    id: s.id,
    name: s.name,
    state: s.state || '',
    lat: Number(s.lat),
    lng: Number(s.lng),
  }));

  memoryStationsCache = stations;

  try {
    localStorage.setItem(
      STATIONS_CACHE_KEY,
      JSON.stringify({ savedAt: Date.now(), stations })
    );
  } catch {
    // Ignore storage quota errors
  }

  return stations;
}

/**
 * Finds the N nearest NOAA tide prediction stations to (lat, lon).
 */
export async function findNearestTideStations(lat, lon, count = 5) {
  const stations = await getTideStations();
  return stations
    .map((s) => ({
      ...s,
      distanceKm: haversineKm(lat, lon, s.lat, s.lng),
    }))
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, count);
}

/**
 * Fetches high/low and hourly tide predictions (in meters, MLLW, local time) for a station.
 */
export async function fetchTidePredictions(stationId) {
  const now = new Date();
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const beginDate = formatNoaaDate(now);
  const endDate = formatNoaaDate(tomorrow);

  const baseParams = {
    begin_date: beginDate,
    end_date: endDate,
    station: stationId,
    product: 'predictions',
    datum: 'MLLW',
    time_zone: 'lst_ldt',
    units: 'metric',
    format: 'json',
  };

  const hiloParams = new URLSearchParams({ ...baseParams, interval: 'hilo' });
  const hourlyParams = new URLSearchParams({ ...baseParams, interval: 'h' });

  const [hiloRes, hourlyRes] = await Promise.all([
    fetch(`${DATAGETTER_URL}?${hiloParams}`),
    fetch(`${DATAGETTER_URL}?${hourlyParams}`),
  ]);

  if (!hiloRes.ok || !hourlyRes.ok) {
    throw new Error('NOAA Tide Predictions API error');
  }

  const [hiloJson, hourlyJson] = await Promise.all([hiloRes.json(), hourlyRes.json()]);

  if (hiloJson.error) {
    throw new Error(hiloJson.error.message || 'NOAA station returned an error');
  }

  const hilo = (hiloJson.predictions || []).map((p) => ({
    time: p.t,
    timestamp: new Date(p.t.replace(' ', 'T')).getTime(),
    heightM: Number(p.v),
    type: p.type, // 'H' | 'L'
  }));

  const hourly = (hourlyJson.predictions || []).map((p) => ({
    time: p.t,
    timestamp: new Date(p.t.replace(' ', 'T')).getTime(),
    heightM: Number(p.v),
  }));

  return { hilo, hourly };
}
