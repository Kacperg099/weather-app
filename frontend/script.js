
const searchForm = document.getElementById("search-form");
const cityInput = document.getElementById("city-input");
const searchButton = document.getElementById("search-button");
const weatherCard = document.getElementById("weather-card");
const forecastSection = document.getElementById("forecast-section");
const forecastList = document.getElementById("forecast-list");
const message = document.getElementById("message");
const historyList = document.getElementById("history-list");
const systemStatus = document.getElementById("system-status");

// Ikony odpowiadające warunkom pogodowym (z uwzględnieniem pory dnia)
function getWeatherIcon(code, isDay = 1) {
    if (code === null || code === undefined) return "🌡️";

    code = Number(code);
    const night = Number(isDay) === 0;

    if (code === 0) return night ? "🌙" : "☀️";
    if (code === 1 || code === 2) return night ? "☁️" : "🌤️";
    if (code === 3) return "☁️";
    if ([45, 48].includes(code)) return "🌫️";
    if (code >= 51 && code <= 57) return "🌦️";
    if (code >= 61 && code <= 67) return "🌧️";
    if (code >= 71 && code <= 77) return "❄️";
    if (code >= 80 && code <= 82) return "🌧️";
    if (code >= 85 && code <= 86) return "🌨️";
    if (code >= 95) return "⛈️";

    return "🌡️";
}

// Formatowanie wartości liczbowych
function formatValue(value, unit = "") {
    if (value === null || value === undefined || value === "") {
        return "—";
    }

    return `${value}${unit}`;
}

// Formatowanie daty prognozy na polski dzień tygodnia
function formatForecastDay(dateStr, index) {
    if (index === 0) return "Dziś";
    if (!dateStr) return "—";

    const parts = dateStr.split("-").map(Number);
    if (parts.length !== 3) return dateStr;

    const date = new Date(parts[0], parts[1] - 1, parts[2]);
    const label = new Intl.DateTimeFormat("pl-PL", {
        weekday: "short",
        day: "numeric",
        month: "numeric",
    }).format(date);

    return label.charAt(0).toUpperCase() + label.slice(1);
}

// Pobieranie danych z API backendu
async function getData(endpoint) {
    const response = await fetch(endpoint);
    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.error || data.message || "Błąd serwera");
    }

    return data;
}

// Wyświetlanie komunikatów
function showMessage(text, isError = false) {
    message.textContent = text;
    message.classList.toggle("error", isError);
}

// Wyświetlanie prognozy 5-dniowej
function displayForecast(forecast) {
    forecastList.replaceChildren();

    if (!Array.isArray(forecast) || forecast.length === 0) {
        forecastSection.hidden = true;
        return;
    }

    forecast.forEach((day, index) => {
        const card = document.createElement("div");
        card.className = "forecast-card";

        const dayName = document.createElement("span");
        dayName.className = "forecast-day";
        dayName.textContent = formatForecastDay(day.date, index);

        const icon = document.createElement("div");
        icon.className = "forecast-icon";
        icon.textContent = getWeatherIcon(day.weather_code, 1);
        icon.title = day.description || "";

        const temps = document.createElement("div");
        temps.className = "forecast-temps";

        const maxTemp = document.createElement("strong");
        maxTemp.textContent =
            day.temp_max !== null && day.temp_max !== undefined
                ? `${Math.round(day.temp_max)}°`
                : "—";

        const minTemp = document.createElement("span");
        minTemp.textContent =
            day.temp_min !== null && day.temp_min !== undefined
                ? `${Math.round(day.temp_min)}°`
                : "—";

        temps.append(maxTemp, minTemp);

        const rain = document.createElement("small");
        rain.className = "forecast-rain";
        rain.textContent =
            day.precipitation_probability !== null &&
            day.precipitation_probability !== undefined
                ? `💧 ${day.precipitation_probability}%`
                : "💧 —";

        card.append(dayName, icon, temps, rain);
        forecastList.appendChild(card);
    });

    forecastSection.hidden = false;
}

// Wyświetlanie aktualnej pogody
function displayWeather(data) {
    document.getElementById("city-name").textContent =
        [data.city, data.country].filter(Boolean).join(", ");

    document.getElementById("temperature").textContent =
        formatValue(data.temperature, "°C");

    document.getElementById("feels-like").textContent =
        formatValue(data.feels_like, "°C");

    document.getElementById("humidity").textContent =
        formatValue(data.humidity, "%");

    document.getElementById("wind-speed").textContent =
        formatValue(data.wind_speed, " km/h");

    document.getElementById("pressure").textContent =
        formatValue(data.pressure, " hPa");

    document.getElementById("cloud-cover").textContent =
        formatValue(data.cloud_cover, "%");

    document.getElementById("sun-times").textContent =
        data.sunrise && data.sunset
            ? `${data.sunrise} / ${data.sunset}`
            : "—";

    document.getElementById("uv-index").textContent =
        formatValue(data.uv_index);

    document.getElementById("description").textContent =
        data.description || "Brak opisu";

    document.getElementById("weather-icon").textContent =
        getWeatherIcon(data.weather_code ?? data.weathercode, data.is_day ?? 1);

    weatherCard.hidden = false;
    displayForecast(data.forecast);
}

// Wyszukiwanie pogody dla wybranego miasta
async function searchWeather(city) {
    city = city.trim();

    if (!city || searchButton.disabled) return;

    searchButton.disabled = true;
    searchButton.textContent = "Szukam...";
    weatherCard.hidden = true;
    forecastSection.hidden = true;

    showMessage("Pobieranie danych pogodowych...");

    try {
        const data = await getData(
            `/api/weather/${encodeURIComponent(city)}`
        );

        displayWeather(data);
        showMessage("");

        await loadHistory();

    } catch (error) {
        showMessage(
            `Nie udało się pobrać pogody: ${error.message}`,
            true
        );
    } finally {
        searchButton.disabled = false;
        searchButton.textContent = "Szukaj";
    }
}

// Pobieranie historii wyszukiwań z bazy danych
async function loadHistory() {
    try {
        const data = await getData("/api/history");

        const history = Array.isArray(data)
            ? data
            : data.history;

        historyList.replaceChildren();

        if (!Array.isArray(history) || history.length === 0) {
            historyList.textContent =
                "Nie wyszukiwano jeszcze żadnych miast.";
            return;
        }

        history.slice(0, 10).forEach(item => {
            const button = document.createElement("button");
            button.className = "history-item";
            button.type = "button";

            const info = document.createElement("div");

            const city = document.createElement("strong");
            city.textContent = [item.city, item.country]
                .filter(Boolean).join(", ");

            const details = document.createElement("small");
            details.textContent = item.description || "";

            const date = document.createElement("small");
            date.textContent = item.checked_at || "";

            const temperature = document.createElement("span");
            temperature.className = "history-temperature";
            temperature.textContent =
                formatValue(item.temperature, "°C");

            info.append(city, details, date);
            button.append(info, temperature);

            button.addEventListener("click", () => {
                cityInput.value = item.city;
                searchWeather(item.city);
            });

            historyList.appendChild(button);
        });

    } catch (error) {
        historyList.textContent =
            "Historia wyszukiwań jest obecnie niedostępna.";
    }
}

// Sprawdzanie połączenia z backendem
async function checkHealth() {
    try {
        await getData("/api/health");

        systemStatus.textContent = "● API online";
        systemStatus.className = "status online";

    } catch (error) {
        systemStatus.textContent = "● Brak połączenia z API";
        systemStatus.className = "status offline";
    }
}

// Obsługa formularza wyszukiwania
searchForm.addEventListener("submit", event => {
    event.preventDefault();
    searchWeather(cityInput.value);
});

// Uruchomienie aplikacji
checkHealth();
loadHistory();

// Kontrola połączenia co 30 sekund
setInterval(checkHealth, 30000);