export function cToF(c) {
  return (c * 9) / 5 + 32;
}

export function kmhToMph(kmh) {
  return kmh * 0.621371;
}

export function kmhToKnots(kmh) {
  return kmh * 0.539957;
}

export function metersToFeet(m) {
  return m * 3.28084;
}

export function kmToMiles(km) {
  return km * 0.621371;
}

export function formatTemp(celsius, unitSystem) {
  if (celsius === null || celsius === undefined || Number.isNaN(celsius)) return '--';
  if (unitSystem === 'imperial') {
    return `${Math.round(cToF(celsius))}°F`;
  }
  return `${Math.round(celsius)}°C`;
}

export function formatWind(kmh, unitSystem) {
  if (kmh === null || kmh === undefined || Number.isNaN(kmh)) return '--';
  if (unitSystem === 'imperial') {
    return `${Math.round(kmhToMph(kmh))} mph`;
  }
  return `${Math.round(kmh)} km/h`;
}

export function formatKnots(kmh) {
  if (kmh === null || kmh === undefined || Number.isNaN(kmh)) return '--';
  return `${Math.round(kmhToKnots(kmh))} kts`;
}

export function formatHeight(meters, unitSystem, decimals = 1) {
  if (meters === null || meters === undefined || Number.isNaN(meters)) return '--';
  if (unitSystem === 'imperial') {
    return `${metersToFeet(meters).toFixed(decimals)} ft`;
  }
  return `${meters.toFixed(decimals)} m`;
}

export function formatDistance(km, unitSystem) {
  if (km === null || km === undefined || Number.isNaN(km)) return '--';
  if (unitSystem === 'imperial') {
    return `${kmToMiles(km).toFixed(1)} mi`;
  }
  return `${km.toFixed(1)} km`;
}

const COMPASS_POINTS = [
  'N', 'NNE', 'NE', 'ENE',
  'E', 'ESE', 'SE', 'SSE',
  'S', 'SSW', 'SW', 'WSW',
  'W', 'WNW', 'NW', 'NNW',
];

export function degreesToCompass(deg) {
  if (deg === null || deg === undefined || Number.isNaN(deg)) return '--';
  const idx = Math.round(((deg % 360) / 22.5)) % 16;
  return COMPASS_POINTS[idx];
}

export function formatTimeShort(timeStr) {
  // Expected format: "YYYY-MM-DD HH:MM" or ISO
  const date = new Date(timeStr.replace(' ', 'T'));
  if (Number.isNaN(date.getTime())) return timeStr;
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export function describeWeatherCode(code) {
  const map = {
    0: 'Clear sky',
    1: 'Mainly clear',
    2: 'Partly cloudy',
    3: 'Overcast',
    45: 'Fog',
    48: 'Depositing rime fog',
    51: 'Light drizzle',
    53: 'Moderate drizzle',
    55: 'Dense drizzle',
    61: 'Slight rain',
    63: 'Moderate rain',
    65: 'Heavy rain',
    80: 'Slight rain showers',
    81: 'Moderate rain showers',
    82: 'Violent rain showers',
    95: 'Thunderstorm',
  };
  return map[code] || 'Marine conditions';
}
