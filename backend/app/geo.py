"""Privacy-safe country resolution for recorded sessions.

Never stores raw IP addresses. Derives a human-readable country name in order:
1. Explicit country name or ISO-3166 alpha-2 code (e.g. from proxy/CDN headers on ingest).
2. The browser's IANA time zone (already stored in `browser_info.timezone`).
3. An explicit region subtag in `browser_info.language` (e.g. `en-US`, `tr-TR`).
"""

import re
from collections.abc import Mapping
from typing import Any

COUNTRY_HEADERS = (
    "cf-ipcountry",
    "cloudfront-viewer-country",
    "x-vercel-ip-country",
    "x-country-code",
)

_CODE_RE = re.compile(r"^[A-Z]{2}$")
_LANG_REGION_RE = re.compile(r"[-_]([A-Z]{2})(?:$|[-_])")
_IGNORED_CODES = frozenset({"XX", "T1"})

# ISO 3166-1 alpha-2 -> display name.
COUNTRY_NAMES: dict[str, str] = {
    "AE": "United Arab Emirates",
    "AR": "Argentina",
    "AT": "Austria",
    "AU": "Australia",
    "AZ": "Azerbaijan",
    "BD": "Bangladesh",
    "BE": "Belgium",
    "BG": "Bulgaria",
    "BR": "Brazil",
    "BY": "Belarus",
    "CA": "Canada",
    "CH": "Switzerland",
    "CL": "Chile",
    "CN": "China",
    "CO": "Colombia",
    "CY": "Cyprus",
    "CZ": "Czechia",
    "DE": "Germany",
    "DK": "Denmark",
    "DZ": "Algeria",
    "EC": "Ecuador",
    "EE": "Estonia",
    "EG": "Egypt",
    "ES": "Spain",
    "FI": "Finland",
    "FR": "France",
    "GB": "United Kingdom",
    "GE": "Georgia",
    "GH": "Ghana",
    "GR": "Greece",
    "HK": "Hong Kong",
    "HR": "Croatia",
    "HU": "Hungary",
    "ID": "Indonesia",
    "IE": "Ireland",
    "IL": "Israel",
    "IN": "India",
    "IQ": "Iraq",
    "IR": "Iran",
    "IS": "Iceland",
    "IT": "Italy",
    "JO": "Jordan",
    "JP": "Japan",
    "KE": "Kenya",
    "KR": "South Korea",
    "KW": "Kuwait",
    "KZ": "Kazakhstan",
    "LB": "Lebanon",
    "LK": "Sri Lanka",
    "LT": "Lithuania",
    "LU": "Luxembourg",
    "LV": "Latvia",
    "MA": "Morocco",
    "MX": "Mexico",
    "MY": "Malaysia",
    "NG": "Nigeria",
    "NL": "Netherlands",
    "NO": "Norway",
    "NZ": "New Zealand",
    "OM": "Oman",
    "PE": "Peru",
    "PH": "Philippines",
    "PK": "Pakistan",
    "PL": "Poland",
    "PT": "Portugal",
    "QA": "Qatar",
    "RO": "Romania",
    "RS": "Serbia",
    "RU": "Russia",
    "SA": "Saudi Arabia",
    "SE": "Sweden",
    "SG": "Singapore",
    "SI": "Slovenia",
    "SK": "Slovakia",
    "TH": "Thailand",
    "TN": "Tunisia",
    "TR": "Turkey",
    "TW": "Taiwan",
    "UA": "Ukraine",
    "US": "United States",
    "UY": "Uruguay",
    "UZ": "Uzbekistan",
    "VE": "Venezuela",
    "VN": "Vietnam",
    "ZA": "South Africa",
}

# IANA time zone -> ISO 3166-1 alpha-2 country code.
TIMEZONE_TO_COUNTRY: dict[str, str] = {
    "Africa/Algiers": "DZ",
    "Africa/Cairo": "EG",
    "Africa/Casablanca": "MA",
    "Africa/Accra": "GH",
    "Africa/Johannesburg": "ZA",
    "Africa/Lagos": "NG",
    "Africa/Nairobi": "KE",
    "Africa/Tunis": "TN",
    "America/Anchorage": "US",
    "America/Argentina/Buenos_Aires": "AR",
    "America/Bogota": "CO",
    "America/Buenos_Aires": "AR",
    "America/Caracas": "VE",
    "America/Chicago": "US",
    "America/Denver": "US",
    "America/Detroit": "US",
    "America/Edmonton": "CA",
    "America/Guayaquil": "EC",
    "America/Halifax": "CA",
    "America/Indiana/Indianapolis": "US",
    "America/Lima": "PE",
    "America/Los_Angeles": "US",
    "America/Mexico_City": "MX",
    "America/Monterrey": "MX",
    "America/Montevideo": "UY",
    "America/Montreal": "CA",
    "America/New_York": "US",
    "America/Phoenix": "US",
    "America/Santiago": "CL",
    "America/Sao_Paulo": "BR",
    "America/St_Johns": "CA",
    "America/Tijuana": "MX",
    "America/Toronto": "CA",
    "America/Vancouver": "CA",
    "America/Winnipeg": "CA",
    "Asia/Almaty": "KZ",
    "Asia/Amman": "JO",
    "Asia/Baghdad": "IQ",
    "Asia/Baku": "AZ",
    "Asia/Bangkok": "TH",
    "Asia/Beirut": "LB",
    "Asia/Calcutta": "IN",
    "Asia/Colombo": "LK",
    "Asia/Dhaka": "BD",
    "Asia/Dubai": "AE",
    "Asia/Ho_Chi_Minh": "VN",
    "Asia/Hong_Kong": "HK",
    "Asia/Istanbul": "TR",
    "Asia/Jakarta": "ID",
    "Asia/Jerusalem": "IL",
    "Asia/Karachi": "PK",
    "Asia/Kolkata": "IN",
    "Asia/Kuala_Lumpur": "MY",
    "Asia/Kuwait": "KW",
    "Asia/Manila": "PH",
    "Asia/Muscat": "OM",
    "Asia/Nicosia": "CY",
    "Asia/Qatar": "QA",
    "Asia/Riyadh": "SA",
    "Asia/Saigon": "VN",
    "Asia/Seoul": "KR",
    "Asia/Shanghai": "CN",
    "Asia/Singapore": "SG",
    "Asia/Taipei": "TW",
    "Asia/Tashkent": "UZ",
    "Asia/Tbilisi": "GE",
    "Asia/Tehran": "IR",
    "Asia/Tel_Aviv": "IL",
    "Asia/Tokyo": "JP",
    "Atlantic/Reykjavik": "IS",
    "Australia/Adelaide": "AU",
    "Australia/Brisbane": "AU",
    "Australia/Melbourne": "AU",
    "Australia/Perth": "AU",
    "Australia/Sydney": "AU",
    "Canada/Central": "CA",
    "Canada/Eastern": "CA",
    "Canada/Mountain": "CA",
    "Canada/Pacific": "CA",
    "Europe/Amsterdam": "NL",
    "Europe/Athens": "GR",
    "Europe/Belgrade": "RS",
    "Europe/Berlin": "DE",
    "Europe/Bratislava": "SK",
    "Europe/Brussels": "BE",
    "Europe/Bucharest": "RO",
    "Europe/Budapest": "HU",
    "Europe/Copenhagen": "DK",
    "Europe/Dublin": "IE",
    "Europe/Helsinki": "FI",
    "Europe/Istanbul": "TR",
    "Europe/Kiev": "UA",
    "Europe/Kyiv": "UA",
    "Europe/Lisbon": "PT",
    "Europe/Ljubljana": "SI",
    "Europe/London": "GB",
    "Europe/Luxembourg": "LU",
    "Europe/Madrid": "ES",
    "Europe/Minsk": "BY",
    "Europe/Moscow": "RU",
    "Europe/Oslo": "NO",
    "Europe/Paris": "FR",
    "Europe/Prague": "CZ",
    "Europe/Riga": "LV",
    "Europe/Rome": "IT",
    "Europe/Sofia": "BG",
    "Europe/Stockholm": "SE",
    "Europe/Tallinn": "EE",
    "Europe/Vienna": "AT",
    "Europe/Vilnius": "LT",
    "Europe/Warsaw": "PL",
    "Europe/Zagreb": "HR",
    "Europe/Zurich": "CH",
    "Pacific/Auckland": "NZ",
    "Pacific/Honolulu": "US",
    "Turkey": "TR",
    "US/Alaska": "US",
    "US/Arizona": "US",
    "US/Central": "US",
    "US/Eastern": "US",
    "US/Hawaii": "US",
    "US/Mountain": "US",
    "US/Pacific": "US",
}


def normalize_country_code(value: str | None) -> str | None:
    if not value:
        return None
    code = value.strip().upper()
    if not _CODE_RE.match(code) or code in _IGNORED_CODES:
        return None
    return code


def extract_country_code(headers: Mapping[str, str]) -> str | None:
    """Read a 2-letter ISO country code from standard edge/CDN headers if present."""
    for name in COUNTRY_HEADERS:
        code = normalize_country_code(headers.get(name))
        if code:
            return code
    return None


def country_name_from_code(code: str | None) -> str | None:
    normalized = normalize_country_code(code)
    if not normalized:
        return None
    return COUNTRY_NAMES.get(normalized, normalized)


def resolve_session_country(browser_info: dict[str, Any] | None) -> str | None:
    """Return a display country name for a recorded session, or None when unknown."""
    if not isinstance(browser_info, dict):
        return None

    explicit = browser_info.get("country")
    if isinstance(explicit, str) and explicit.strip():
        return explicit.strip()

    raw_code = browser_info.get("country_code")
    code = normalize_country_code(raw_code if isinstance(raw_code, str) else None)
    if code:
        return country_name_from_code(code)

    tz = browser_info.get("timezone")
    if isinstance(tz, str) and tz.strip():
        tz_code = TIMEZONE_TO_COUNTRY.get(tz.strip())
        if tz_code:
            return country_name_from_code(tz_code)

    lang = browser_info.get("language")
    if isinstance(lang, str) and lang.strip():
        match = _LANG_REGION_RE.search(lang.strip())
        if match:
            region_code = normalize_country_code(match.group(1))
            if region_code and region_code in COUNTRY_NAMES:
                return COUNTRY_NAMES[region_code]

    return None
