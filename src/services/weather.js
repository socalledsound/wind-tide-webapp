const WEATHER_API = 'https://api.open-meteo.com/v1/forecast';
const MARINE_API = 'https://marine-api.open-meteo.com/v1/marine';

// Fallback marine grid point just outside the Golden Gate for inland SF Bay coordinates
const GOLDEN_GATE_MARINE_FALLBACK = {
  lat: 37.81,
  lon: -122.52,
  label: 'Golden Gate Entrance (nearest marine grid)',
};

/**
 * Fetches current and hourly temperature and wind data from Open-Meteo Weather API (in metric).
 */
export async function fetchWeather(lat, lon) {
  const params = new URLSearchParams({
    latitude: lat.toFixed(5),
    longitude: lon.toFixed(5),
    current: [
      'temperature_2m',
      'apparent_temperature',
      'wind_speed_10m',
      'wind_direction_10m',
      'wind_gusts_10m',
      'weather_code',
    ].join(','),
    hourly: 'temperature_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m',
    temperature_unit: 'celsius',
    wind_speed_unit: 'kmh',
    timezone: 'auto',
    forecast_days: '2',
  });

  const res = await fetch(`${WEATHER_API}?${params}`);
  if (!res.ok) {
    throw new Error(`Weather API error (${res.status})`);
  }
  return res.json();
}

async function queryMarine(lat, lon) {
  const params = new URLSearchParams({
    latitude: lat.toFixed(5),
    longitude: lon.toFixed(5),
    current: [
      'wave_height',
      'wave_direction',
      'wave_period',
      'swell_wave_height',
      'swell_wave_direction',
      'swell_wave_period',
      'wind_wave_height',
      'wind_wave_direction',
      'wind_wave_period',
    ].join(','),
    hourly: 'wave_height,swell_wave_height,swell_wave_direction,swell_wave_period',
    length_unit: 'metric',
    timezone: 'auto',
    forecast_days: '2',
  });

  const res = await fetch(`${MARINE_API}?${params}`);
  if (!res.ok) {
    throw new Error(`Marine API error (${res.status})`);
  }
  return res.json();
}

/**
 * Fetches wave & swell data from Open-Meteo Marine API.
 * Inside sheltered bays, the marine grid may return nulls; if so, falls back to the
 * Golden Gate Entrance marine grid and flags `isFallbackGrid: true`.
 */
export async function fetchMarine(lat, lon) {
  const data = await queryMarine(lat, lon);
  const cur = data?.current;

  const hasData =
    cur &&
    (cur.wave_height !== null ||
      cur.swell_wave_height !== null ||
      cur.wind_wave_height !== null);

  if (hasData) {
    return {
      ...data,
      isFallbackGrid: false,
      gridLabel: 'Exact location marine grid',
    };
  }

  const fallback = await queryMarine(
    GOLDEN_GATE_MARINE_FALLBACK.lat,
    GOLDEN_GATE_MARINE_FALLBACK.lon
  );

  return {
    ...fallback,
    isFallbackGrid: true,
    gridLabel: GOLDEN_GATE_MARINE_FALLBACK.label,
  };
}
