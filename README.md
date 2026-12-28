# SF Bay Wind, Swell & Tide

A lightweight Vite.js (vanilla JavaScript) web app that checks for browser/device GPS support (`navigator.geolocation`) and fetches live temperature, wind, swell, and tide conditions for San Francisco Bay and US coastlines.

**Live Site:** https://socalledsound.github.io/wind-tide-webapp/

## Features
- **Device GPS Detection** with accuracy reporting and quick SF Bay spot presets (Crissy Field, Golden Gate, Alcatraz, Treasure Island, Berkeley Marina, Coyote Point)
- **Temperature & Wind** via [Open-Meteo Weather API](https://open-meteo.com/), including an interactive wind direction compass and knots readout
- **Swell & Waves** via [Open-Meteo Marine API](https://open-meteo.com/), with automatic fallback to the Golden Gate Entrance marine grid when inside sheltered bay waters
- **NOAA Tide Predictions** via [NOAA Tides & Currents API](https://api.tidesandcurrents.noaa.gov/api/prod/), including nearest-station lookup, a 24-hour SVG tide curve, rising/falling trend, and upcoming high/low tides
- **Imperial / Metric Toggle** (`°F, mph, ft` ↔ `°C, km/h, m`)

## Local Development
```bash
npm install
npm run dev
```
