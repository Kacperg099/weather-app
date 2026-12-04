import os
import re
from flask import Flask, jsonify
import mysql.connector
import requests

app = Flask(__name__)
app.json.ensure_ascii = False

DB_HOST = os.getenv("DB_HOST", "db")
DB_PORT = int(os.getenv("DB_PORT", "3306"))
DB_NAME = os.getenv("DB_NAME", "weather_db")
DB_USER = os.getenv("DB_USER", "weather_user")
DB_PASSWORD = os.getenv("DB_PASSWORD", "weather_pass")

GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search"
FORECAST_URL = "https://api.open-meteo.com/v1/forecast"

WMO_WEATHER_CODES = {
    0: "Bezchmurnie",
    1: "Głównie bezchmurnie",
    2: "Częściowe zachmurzenie",
    3: "Pochmurno",
    45: "Mgła",
    48: "Mgła osadzająca szadź",
    51: "Lekka mżawka",
    53: "Umiarkowana mżawka",
    55: "Gęsta mżawka",
    56: "Lekka marznąca mżawka",
    57: "Gęsta marznąca mżawka",
    61: "Lekki deszcz",
    63: "Umiarkowany deszcz",
    65: "Silny deszcz",
    66: "Lekki marznący deszcz",
    67: "Silny marznący deszcz",
    71: "Lekkie opady śniegu",
    73: "Umiarkowane opady śniegu",
    75: "Silne opady śniegu",
    77: "Ziarna śniegu",
    80: "Lekkie przelotne opady deszczu",
    81: "Umiarkowane przelotne opady deszczu",
    82: "Gwałtowne przelotne opady deszczu",
    85: "Lekkie przelotne opady śniegu",
    86: "Silne przelotne opady śniegu",
    95: "Burza",
    96: "Burza z lekkim gradem",
    99: "Burza z silnym gradem",
}

_table_initialized = False


def get_db_connection():
    return mysql.connector.connect(
        host=DB_HOST,
        port=DB_PORT,
        database=DB_NAME,
        user=DB_USER,
        password=DB_PASSWORD,
        connection_timeout=3,
    )


def ensure_history_table(conn):
    global _table_initialized
    if _table_initialized:
        return

    cursor = conn.cursor()
    try:
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS search_history (
                id INT AUTO_INCREMENT PRIMARY KEY,
                city VARCHAR(100) NOT NULL,
                country VARCHAR(100),
                temperature DECIMAL(5, 2) NOT NULL,
                humidity INT,
                wind_speed DECIMAL(5, 2),
                description VARCHAR(100),
                checked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
            """
        )
        conn.commit()
        _table_initialized = True
    finally:
        cursor.close()


def save_search_history(record: dict) -> bool:
    conn = None
    cursor = None
    try:
        conn = get_db_connection()
        ensure_history_table(conn)
        cursor = conn.cursor()
        cursor.execute(
            """
            INSERT INTO search_history (city, country, temperature, humidity, wind_speed, description)
            VALUES (%s, %s, %s, %s, %s, %s)
            """,
            (
                record["city"],
                record["country"],
                record["temperature"],
                record["humidity"],
                record["wind_speed"],
                record["description"],
            ),
        )
        conn.commit()
        return True
    except mysql.connector.Error as err:
        app.logger.warning("Nie udało się zapisać historii w MySQL: %s", err)
        return False
    finally:
        if cursor is not None:
            cursor.close()
        if conn is not None and conn.is_connected():
            conn.close()


def is_valid_city(city: str) -> bool:
    if not city or len(city) > 80:
        return False
    return bool(re.fullmatch(r"[\w\s\-'.]+", city, re.UNICODE))


def extract_hour_minute(iso_datetime):
    if isinstance(iso_datetime, str) and "T" in iso_datetime:
        return iso_datetime.split("T", 1)[1][:5]
    return None


@app.route("/api/health", methods=["GET"])
def health_check():
    db_status = "disconnected"
    conn = None
    try:
        conn = get_db_connection()
        if conn.is_connected():
            ensure_history_table(conn)
            db_status = "connected"
    except mysql.connector.Error:
        db_status = "disconnected"
    finally:
        if conn is not None and conn.is_connected():
            conn.close()

    return jsonify({"status": "ok", "database": db_status}), 200


@app.route("/api/weather/<city>", methods=["GET"])
def get_weather(city: str):
    cleaned_city = city.strip()
    if not is_valid_city(cleaned_city):
        return jsonify({"error": "Nieprawidłowa nazwa miasta."}), 400

    try:
        geo_resp = requests.get(
            GEOCODING_URL,
            params={
                "name": cleaned_city,
                "count": 1,
                "language": "pl",
                "format": "json",
            },
            timeout=5,
        )
        geo_resp.raise_for_status()
        geo_data = geo_resp.json()
    except requests.RequestException:
        return jsonify({"error": "Błąd połączenia z usługą wyszukiwania miast."}), 502

    results = geo_data.get("results")
    if not results:
        return jsonify({"error": f"Nie znaleziono miasta: {cleaned_city}"}), 404

    place = results[0]
    lat = place["latitude"]
    lon = place["longitude"]
    city_name = place.get("name", cleaned_city)
    country = place.get("country", "")

    try:
        weather_resp = requests.get(
            FORECAST_URL,
            params={
                "latitude": lat,
                "longitude": lon,
                "current": "temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m,weather_code,surface_pressure,cloud_cover,is_day",
                "daily": "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset,uv_index_max",
                "forecast_days": 5,
                "timezone": "auto",
            },
            timeout=5,
        )
        weather_resp.raise_for_status()
        weather_data = weather_resp.json()
    except requests.RequestException:
        return jsonify({"error": "Błąd pobierania danych pogodowych z Open-Meteo."}), 502

    current = weather_data.get("current")
    if not current:
        return jsonify({"error": "Brak aktualnych danych pogodowych dla tej lokalizacji."}), 502

    daily = weather_data.get("daily") or {}
    dates = daily.get("time") or []
    daily_codes = daily.get("weather_code") or []
    temps_max = daily.get("temperature_2m_max") or []
    temps_min = daily.get("temperature_2m_min") or []
    precip_probs = daily.get("precipitation_probability_max") or []
    sunrises = daily.get("sunrise") or []
    sunsets = daily.get("sunset") or []
    uv_indices = daily.get("uv_index_max") or []

    forecast = []
    for i in range(len(dates)):
        day_code = daily_codes[i] if i < len(daily_codes) else None
        forecast.append(
            {
                "date": dates[i],
                "weather_code": day_code,
                "description": WMO_WEATHER_CODES.get(day_code, "Brak opisu"),
                "temp_max": temps_max[i] if i < len(temps_max) else None,
                "temp_min": temps_min[i] if i < len(temps_min) else None,
                "precipitation_probability": precip_probs[i] if i < len(precip_probs) else None,
            }
        )

    weather_code = current.get("weather_code")
    description = WMO_WEATHER_CODES.get(weather_code, "Nieznane warunki pogodowe")
    raw_pressure = current.get("surface_pressure")

    result = {
        "city": city_name,
        "country": country,
        "temperature": current.get("temperature_2m"),
        "feels_like": current.get("apparent_temperature"),
        "humidity": current.get("relative_humidity_2m"),
        "wind_speed": current.get("wind_speed_10m"),
        "pressure": round(raw_pressure) if raw_pressure is not None else None,
        "cloud_cover": current.get("cloud_cover"),
        "is_day": current.get("is_day", 1),
        "sunrise": extract_hour_minute(sunrises[0]) if sunrises else None,
        "sunset": extract_hour_minute(sunsets[0]) if sunsets else None,
        "uv_index": round(uv_indices[0], 1) if uv_indices and uv_indices[0] is not None else None,
        "weather_code": weather_code,
        "description": description,
        "forecast": forecast,
    }

    result["saved_to_db"] = save_search_history(result)
    return jsonify(result), 200


@app.route("/api/history", methods=["GET"])
def get_history():
    conn = None
    cursor = None
    try:
        conn = get_db_connection()
        ensure_history_table(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            SELECT id, city, country, temperature, humidity, wind_speed, description, checked_at
            FROM search_history
            ORDER BY id DESC
            LIMIT 10
            """
        )
        rows = cursor.fetchall()

        formatted = [
            {
                "id": row["id"],
                "city": row["city"],
                "country": row["country"],
                "temperature": float(row["temperature"]),
                "humidity": row["humidity"],
                "wind_speed": float(row["wind_speed"]) if row["wind_speed"] is not None else None,
                "description": row["description"],
                "checked_at": row["checked_at"].strftime("%Y-%m-%d %H:%M:%S")
                if row["checked_at"]
                else None,
            }
            for row in rows
        ]
        return jsonify(formatted), 200
    except mysql.connector.Error:
        return jsonify({"error": "Brak połączenia z bazą danych."}), 503
    finally:
        if cursor is not None:
            cursor.close()
        if conn is not None and conn.is_connected():
            conn.close()


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000)