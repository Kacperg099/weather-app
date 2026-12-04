
const searchForm = document.getElementById("search-form");
const cityInput = document.getElementById("city-input");
const searchButton = document.getElementById("search-button");
const weatherCard = document.getElementById("weather-card");
const message = document.getElementById("message");
const historyList = document.getElementById("history-list");
const systemStatus = document.getElementById("system-status");

// Ikony odpowiadające warunkom pogodowym
function getWeatherIcon(code) {
    if (code === null || code === undefined) return "🌡️";

    code = Number(code);

    if (code === 0) return "☀️";
    if (code === 1 || code === 2) return "🌤️";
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
function formatValue(value, unit) {
    if (value === null || value === undefined || value === "") {
        return "—";
    }

    return `${value}${unit}`;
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

    document.getElementById("description").textContent =
        data.description || "Brak opisu";

    document.getElementById("weather-icon").textContent =
        getWeatherIcon(data.weather_code ?? data.weathercode);

    weatherCard.hidden = false;
}

// Wyszukiwanie pogody dla wybranego miasta
async function searchWeather(city) {
    city = city.trim();

    if (!city || searchButton.disabled) return;

    searchButton.disabled = true;
    searchButton.textContent = "Szukam...";
    weatherCard.hidden = true;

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
