import { db } from "../db.js";

const API_KEY = process.env.OPENWEATHERMAP_API_KEY ?? "";

export interface WeatherData {
  temp: number;
  feels_like: number;
  condition: string;
  description: string;
  icon: string;
  city: string;
}

/** Check if weather is configured (API key + user location set). */
export function isWeatherConfigured(userId: string): boolean {
  if (!API_KEY) return false;
  const lat = db.prepare("SELECT value FROM user_settings WHERE user_id = ? AND key = 'location_lat'").get(userId) as any;
  return !!lat?.value;
}

/** Get cached or fresh weather for a user's saved location. */
export async function getWeather(userId: string): Promise<WeatherData | null> {
  if (!API_KEY) return null;

  const latRow = db.prepare("SELECT value FROM user_settings WHERE user_id = ? AND key = 'location_lat'").get(userId) as any;
  const lonRow = db.prepare("SELECT value FROM user_settings WHERE user_id = ? AND key = 'location_lon'").get(userId) as any;
  if (!latRow?.value || !lonRow?.value) return null;
  const lat = latRow.value;
  const lon = lonRow.value;

  // Check cache (1 hour TTL)
  const cached = db.prepare("SELECT value FROM server_config WHERE key = ?").get(`weather_${userId}`) as any;
  if (cached?.value) {
    try {
      const parsed = JSON.parse(cached.value);
      if (Date.now() - parsed._ts < 3600_000) return parsed;
    } catch { /* stale cache */ }
  }

  try {
    const url = `https://api.openweathermap.org/data/2.5/weather?lat=${lat}&lon=${lon}&units=metric&appid=${API_KEY}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const json = await res.json();

    const weather: WeatherData & { _ts: number } = {
      temp: Math.round(json.main.temp),
      feels_like: Math.round(json.main.feels_like),
      condition: json.weather[0].main,
      description: json.weather[0].description,
      icon: json.weather[0].icon,
      city: json.name,
      _ts: Date.now(),
    };

    db.prepare("INSERT OR REPLACE INTO server_config (key, value) VALUES (?, ?)")
      .run(`weather_${userId}`, JSON.stringify(weather));

    return weather;
  } catch {
    return null;
  }
}

/** Geocode a city name → lat/lon via OpenWeatherMap Geo API. */
export async function geocodeCity(cityName: string): Promise<{ lat: number; lon: number; name: string } | null> {
  if (!API_KEY) return null;
  try {
    const url = `https://api.openweathermap.org/geo/1.0/direct?q=${encodeURIComponent(cityName)}&limit=1&appid=${API_KEY}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const results = await res.json();
    if (!results.length) return null;
    return { lat: results[0].lat, lon: results[0].lon, name: results[0].name };
  } catch {
    return null;
  }
}
