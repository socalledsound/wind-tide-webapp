export const SF_BAY_PRESETS = [
  { name: 'Crissy Field', lat: 37.8049, lon: -122.465 },
  { name: 'Golden Gate (Fort Point)', lat: 37.8107, lon: -122.477 },
  { name: 'Alcatraz / Central Bay', lat: 37.827, lon: -122.423 },
  { name: 'Treasure Island', lat: 37.8235, lon: -122.3706 },
  { name: 'Berkeley Marina', lat: 37.8655, lon: -122.3171 },
  { name: 'Coyote Point (South Bay)', lat: 37.5906, lon: -122.321 },
];

/**
 * Checks whether the browser supports Geolocation and inspects permission state if available.
 */
export async function checkGeolocationSupport() {
  const supported = typeof navigator !== 'undefined' && 'geolocation' in navigator;
  const secureContext = typeof window !== 'undefined' ? window.isSecureContext : true;
  let permissionState = 'unknown';

  if (supported && navigator.permissions?.query) {
    try {
      const status = await navigator.permissions.query({ name: 'geolocation' });
      permissionState = status.state; // 'granted' | 'prompt' | 'denied'
    } catch {
      permissionState = 'unknown';
    }
  }

  return { supported, secureContext, permissionState };
}

/**
 * Requests the device's current GPS/location coordinates.
 */
export function getDevicePosition(options = {}) {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('Geolocation is not supported by this browser/device.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          timestamp: pos.timestamp,
        });
      },
      (err) => {
        const messages = {
          1: 'Location permission was denied.',
          2: 'Location information is unavailable on this device.',
          3: 'Location request timed out.',
        };
        reject(new Error(messages[err.code] || err.message || 'Unable to retrieve location.'));
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 60000,
        ...options,
      }
    );
  });
}

/**
 * Watches the device's GPS/location continuously as it moves.
 * Returns the watch ID (or null if unsupported).
 */
export function watchDevicePosition(onSuccess, onError, options = {}) {
  if (!('geolocation' in navigator)) {
    return null;
  }

  return navigator.geolocation.watchPosition(
    (pos) => {
      onSuccess({
        lat: pos.coords.latitude,
        lon: pos.coords.longitude,
        accuracy: pos.coords.accuracy,
        timestamp: pos.timestamp,
      });
    },
    (err) => {
      const messages = {
        1: 'Location permission was denied.',
        2: 'Location information is unavailable on this device.',
        3: 'Location request timed out.',
      };
      onError(new Error(messages[err.code] || err.message || 'Unable to track location.'));
    },
    {
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 5000,
      ...options,
    }
  );
}

export function clearPositionWatch(watchId) {
  if (watchId !== null && watchId !== undefined && 'geolocation' in navigator) {
    navigator.geolocation.clearWatch(watchId);
  }
}
