(function () {
  'use strict';

  const store = window.TurfStore;
  const layout = window.TurfLayout;
  const esc = layout.escapeHtml;

  let forecastData = null;
  let forecastMode = 'daily';
  let isLoading = false;
  let errorMsg = '';

  const WMO_INFO = {
    0: { icon: '☀️', label: 'Clear Sky' },
    1: { icon: '🌤️', label: 'Mostly Clear' },
    2: { icon: '⛅', label: 'Partly Cloudy' },
    3: { icon: '☁️', label: 'Overcast' },
    45: { icon: '🌫️', label: 'Fog' },
    48: { icon: '🌫️', label: 'Rime Fog' },
    51: { icon: '🌦️', label: 'Light Drizzle' },
    53: { icon: '🌦️', label: 'Drizzle' },
    55: { icon: '🌧️', label: 'Heavy Drizzle' },
    61: { icon: '🌧️', label: 'Light Rain' },
    63: { icon: '🌧️', label: 'Rain' },
    65: { icon: '⛈️', label: 'Heavy Rain' },
    71: { icon: '🌨️', label: 'Light Snow' },
    73: { icon: '🌨️', label: 'Snow' },
    75: { icon: '❄️', label: 'Heavy Snow' },
    80: { icon: '🌦️', label: 'Rain Showers' },
    81: { icon: '🌧️', label: 'Showers' },
    82: { icon: '⛈️', label: 'Heavy Showers' },
    95: { icon: '⛈️', label: 'Thunderstorm' },
    96: { icon: '⛈️', label: 'T-Storm + Hail' },
    99: { icon: '⛈️', label: 'Severe T-Storm' }
  };

  function getWmo(code) {
    return WMO_INFO[code] || { icon: '🌤️', label: 'Forecast' };
  }

  function getTurfAdvisory(cur, todayPrecipProb) {
    const wind = Number(cur.wind_speed_10m) || 0;
    const gusts = Number(cur.wind_gusts_10m) || 0;
    const rainNow = Number(cur.precipitation) || 0;
    const prob = Number(todayPrecipProb) || 0;

    if (wind >= 12 || gusts >= 18) {
      return { cls: 'badge-amber', text: 'Windy — Spray Drift Risk' };
    }
    if (rainNow > 0.03 || prob >= 60) {
      return { cls: 'badge-blue', text: 'Rain Likely — Check Washout' };
    }
    return { cls: 'badge-green', text: 'Good Spray & Seed Window' };
  }

  function formatShortTime(isoStr) {
    if (!isoStr) return '';
    const part = isoStr.split('T')[1] || '';
    const hour = parseInt(part.split(':')[0], 10);
    if (Number.isNaN(hour)) return isoStr;
    const ampm = hour >= 12 ? 'PM' : 'AM';
    const h12 = hour % 12 === 0 ? 12 : hour % 12;
    return `${h12} ${ampm}`;
  }

  function formatSunTime(isoStr) {
    if (!isoStr) return '—';
    const part = isoStr.split('T')[1] || '';
    const pieces = part.split(':');
    const hour = parseInt(pieces[0], 10);
    const min = pieces[1] || '00';
    if (Number.isNaN(hour)) return '—';
    const ampm = hour >= 12 ? 'PM' : 'AM';
    const h12 = hour % 12 === 0 ? 12 : hour % 12;
    return `${h12}:${min} ${ampm}`;
  }

  async function fetchForecast() {
    const data = store.load();
    const loc = data.weatherLocation;
    if (!loc || typeof loc.lat !== 'number' || typeof loc.lon !== 'number') {
      forecastData = null;
      render();
      return;
    }

    const tempUnit = data.weatherUnit === 'C' ? 'celsius' : 'fahrenheit';
    isLoading = true;
    errorMsg = '';
    render();

    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(loc.lat)}&longitude=${encodeURIComponent(loc.lon)}&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,wind_gusts_10m&hourly=temperature_2m,precipitation_probability,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,sunrise,sunset&temperature_unit=${tempUnit}&wind_speed_unit=mph&precipitation_unit=inch&timezone=auto&forecast_days=7`;
      const resp = await fetch(url);
      if (!resp.ok) throw new Error('Weather service unavailable');
      forecastData = await resp.json();
    } catch (e) {
      errorMsg = 'Unable to load weather forecast right now.';
    } finally {
      isLoading = false;
      render();
    }
  }

  async function searchLocation(query) {
    const clean = (query || '').trim();
    if (!clean) return;
    isLoading = true;
    errorMsg = '';
    render();

    try {
      const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(clean)}&count=5&language=en&format=json`;
      const resp = await fetch(url);
      if (!resp.ok) throw new Error('Location lookup failed');
      const json = await resp.json();
      const first = json && json.results && json.results[0];
      if (!first) {
        errorMsg = `No location found for "${clean}". Try a city name or postal code.`;
        isLoading = false;
        render();
        return;
      }
      const label = [first.name, first.admin1, first.country_code].filter(Boolean).join(', ');
      store.update(function (d) {
        d.weatherLocation = {
          name: label,
          lat: first.latitude,
          lon: first.longitude
        };
      });
      await fetchForecast();
    } catch (e) {
      errorMsg = 'Could not look up that location.';
      isLoading = false;
      render();
    }
  }

  function useCurrentGPS() {
    if (!navigator.geolocation) {
      errorMsg = 'GPS geolocation is not supported in this browser.';
      render();
      return;
    }
    isLoading = true;
    errorMsg = '';
    render();

    navigator.geolocation.getCurrentPosition(
      function (pos) {
        const lat = Number(pos.coords.latitude.toFixed(4));
        const lon = Number(pos.coords.longitude.toFixed(4));
        store.update(function (d) {
          d.weatherLocation = {
            name: `My Location (${lat.toFixed(2)}, ${lon.toFixed(2)})`,
            lat: lat,
            lon: lon
          };
        });
        fetchForecast();
      },
      function () {
        errorMsg = 'Location permission denied. Search your city or ZIP code instead.';
        isLoading = false;
        render();
      },
      { timeout: 8000 }
    );
  }

  function render() {
    const container = document.getElementById('home-weather');
    if (!container) return;

    const data = store.load();
    const loc = data.weatherLocation;
    const unit = data.weatherUnit === 'C' ? 'C' : 'F';

    const headerHtml = `
      <div class="card-header" style="margin-bottom:0.8rem;">
        <div class="row">
          <h2 class="card-title">🌤️ Turf Weather &amp; Forecast</h2>
          ${loc ? `<span class="badge badge-green">📍 ${esc(loc.name)}</span>` : ''}
        </div>
        <div class="row">
          <form id="weather-search-form" class="row" style="gap:0.35rem;">
            <input type="text" id="weather-query" class="input" placeholder="City or ZIP..." style="width:165px; padding:0.35rem 0.6rem; font-size:0.84rem;" />
            <button type="submit" class="btn btn-sm">Set Location</button>
          </form>
          <button type="button" class="btn btn-sm btn-soft" id="weather-gps-btn" title="Use device GPS">📍 Use My GPS</button>
          <div class="segmented">
            <button type="button" id="weather-unit-f" class="${unit === 'F' ? 'active' : ''}" style="padding:0.25rem 0.55rem; font-size:0.78rem;">°F</button>
            <button type="button" id="weather-unit-c" class="${unit === 'C' ? 'active' : ''}" style="padding:0.25rem 0.55rem; font-size:0.78rem;">°C</button>
          </div>
          ${loc ? `
            <div class="segmented">
              <button type="button" id="weather-mode-daily" class="${forecastMode === 'daily' ? 'active' : ''}" style="padding:0.25rem 0.6rem; font-size:0.78rem;">7-Day</button>
              <button type="button" id="weather-mode-hourly" class="${forecastMode === 'hourly' ? 'active' : ''}" style="padding:0.25rem 0.6rem; font-size:0.78rem;">Hourly</button>
            </div>
            <button type="button" class="btn btn-sm" id="weather-refresh-btn" title="Refresh forecast">↻</button>
          ` : ''}
        </div>
      </div>
    `;

    let bodyHtml = '';
    if (errorMsg) {
      bodyHtml += `<div class="auth-alert warn" style="margin-bottom:0.75rem;">${esc(errorMsg)}</div>`;
    }

    if (!loc) {
      bodyHtml += `
        <div class="empty-state" style="padding:1.25rem;">
          Set your city/ZIP above or click <strong>📍 Use My GPS</strong> to show today's current weather, spray wind conditions, and 7-day forecast.
        </div>
      `;
    } else if (isLoading && !forecastData) {
      bodyHtml += `<div class="muted small" style="padding:0.75rem 0;">Loading weather forecast for ${esc(loc.name)}...</div>`;
    } else if (forecastData && forecastData.current && forecastData.daily) {
      const cur = forecastData.current;
      const daily = forecastData.daily;
      const wmo = getWmo(cur.weather_code);
      const advisory = getTurfAdvisory(cur, daily.precipitation_probability_max && daily.precipitation_probability_max[0]);
      const todayHi = daily.temperature_2m_max ? Math.round(daily.temperature_2m_max[0]) : '—';
      const todayLo = daily.temperature_2m_min ? Math.round(daily.temperature_2m_min[0]) : '—';
      const todayRainProb = daily.precipitation_probability_max ? (daily.precipitation_probability_max[0] || 0) : 0;
      const todayRainIn = daily.precipitation_sum ? Number(daily.precipitation_sum[0] || 0).toFixed(2) : '0.00';
      const sunrise = daily.sunrise ? formatSunTime(daily.sunrise[0]) : '—';
      const sunset = daily.sunset ? formatSunTime(daily.sunset[0]) : '—';

      let stripHtml = '';
      if (forecastMode === 'hourly' && forecastData.hourly) {
        const hTimes = forecastData.hourly.time || [];
        const nowTime = (cur.time || '').slice(0, 13);
        let startIdx = hTimes.findIndex(function (t) { return t.slice(0, 13) >= nowTime; });
        if (startIdx < 0) startIdx = 0;

        const cards = [];
        for (let i = startIdx; i < Math.min(startIdx + 24, hTimes.length); i += 3) {
          const hw = getWmo(forecastData.hourly.weather_code[i]);
          const hTemp = Math.round(forecastData.hourly.temperature_2m[i]);
          const hProb = forecastData.hourly.precipitation_probability[i] || 0;
          const hWind = Math.round(forecastData.hourly.wind_speed_10m[i] || 0);
          cards.push(`
            <div class="weather-day ${i === startIdx ? 'is-today' : ''}">
              <div class="weather-day-name">${i === startIdx ? 'Now' : formatShortTime(hTimes[i])}</div>
              <div style="font-size:1.35rem; line-height:1.1;">${hw.icon}</div>
              <div class="weather-day-temps">${hTemp}°${unit}</div>
              <div class="weather-day-meta">💧 ${hProb}%<br />💨 ${hWind} mph</div>
            </div>
          `);
        }
        stripHtml = `<div class="weather-hourly">${cards.join('')}</div>`;
      } else {
        const dTimes = daily.time || [];
        const cards = dTimes.slice(0, 7).map(function (iso, idx) {
          const parts = iso.split('-').map(Number);
          const dt = new Date(parts[0], parts[1] - 1, parts[2]);
          const dayName = idx === 0 ? 'Today' : dt.toLocaleDateString(undefined, { weekday: 'short' });
          const dw = getWmo(daily.weather_code[idx]);
          const hi = Math.round(daily.temperature_2m_max[idx]);
          const lo = Math.round(daily.temperature_2m_min[idx]);
          const prob = daily.precipitation_probability_max[idx] || 0;
          const windMax = Math.round(daily.wind_speed_10m_max[idx] || 0);

          return `
            <div class="weather-day ${idx === 0 ? 'is-today' : ''}">
              <div class="weather-day-name">${esc(dayName)}</div>
              <div style="font-size:1.45rem; line-height:1.1;" title="${esc(dw.label)}">${dw.icon}</div>
              <div class="weather-day-temps">${hi}° <span class="muted" style="font-weight:500;">/ ${lo}°</span></div>
              <div class="weather-day-meta">💧 ${prob}%<br />💨 ${windMax} mph</div>
            </div>
          `;
        });
        stripHtml = `<div class="weather-days">${cards.join('')}</div>`;
      }

      bodyHtml += `
        <div class="weather-main">
          <div class="weather-now">
            <div class="row" style="justify-content:space-between; align-items:flex-start;">
              <div class="weather-temp-row">
                <span class="weather-icon-lg">${wmo.icon}</span>
                <div>
                  <div class="weather-temp">${Math.round(cur.temperature_2m)}°${unit}</div>
                  <div class="small muted">${esc(wmo.label)} • Feels ${Math.round(cur.apparent_temperature)}°</div>
                </div>
              </div>
              <span class="badge ${advisory.cls}">${esc(advisory.text)}</span>
            </div>

            <div class="weather-stats">
              <div>Hi / Lo: <strong>${todayHi}° / ${todayLo}°</strong></div>
              <div>Wind: <strong>${Math.round(cur.wind_speed_10m)} mph</strong> (G ${Math.round(cur.wind_gusts_10m)})</div>
              <div>Humidity: <strong>${Math.round(cur.relative_humidity_2m)}%</strong></div>
              <div>Rain: <strong>${todayRainProb}%</strong> (${todayRainIn} in)</div>
              <div>Sunrise: <strong>${esc(sunrise)}</strong></div>
              <div>Sunset: <strong>${esc(sunset)}</strong></div>
            </div>
          </div>

          ${stripHtml}
        </div>
      `;
    }

    container.innerHTML = headerHtml + bodyHtml;

    const form = container.querySelector('#weather-search-form');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        searchLocation(container.querySelector('#weather-query').value);
      });
    }
    const gpsBtn = container.querySelector('#weather-gps-btn');
    if (gpsBtn) gpsBtn.addEventListener('click', useCurrentGPS);

    const fBtn = container.querySelector('#weather-unit-f');
    const cBtn = container.querySelector('#weather-unit-c');
    if (fBtn) {
      fBtn.addEventListener('click', function () {
        store.update(function (d) { d.weatherUnit = 'F'; });
        fetchForecast();
      });
    }
    if (cBtn) {
      cBtn.addEventListener('click', function () {
        store.update(function (d) { d.weatherUnit = 'C'; });
        fetchForecast();
      });
    }

    const dBtn = container.querySelector('#weather-mode-daily');
    const hBtn = container.querySelector('#weather-mode-hourly');
    if (dBtn) {
      dBtn.addEventListener('click', function () {
        forecastMode = 'daily';
        render();
      });
    }
    if (hBtn) {
      hBtn.addEventListener('click', function () {
        forecastMode = 'hourly';
        render();
      });
    }

    const rBtn = container.querySelector('#weather-refresh-btn');
    if (rBtn) rBtn.addEventListener('click', fetchForecast);
  }

  document.addEventListener('DOMContentLoaded', function () {
    fetchForecast();
    window.addEventListener('turfops:synced', fetchForecast);
  });
})();
