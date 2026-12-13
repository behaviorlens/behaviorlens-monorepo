from app.geo import extract_country_code, resolve_session_country


def test_extract_country_code_from_edge_headers():
    assert extract_country_code({"cf-ipcountry": "tr"}) == "TR"
    assert extract_country_code({"x-country-code": "US"}) == "US"
    assert extract_country_code({"cf-ipcountry": "XX"}) is None
    assert extract_country_code({"cf-ipcountry": "T1"}) is None
    assert extract_country_code({}) is None


def test_resolve_session_country_priority():
    # Explicit country_code overrides timezone and language.
    assert (
        resolve_session_country(
            {"country_code": "DE", "timezone": "Europe/Istanbul", "language": "en-US"}
        )
        == "Germany"
    )
    # Timezone overrides language (e.g. en-US browser in Istanbul -> Turkey).
    assert resolve_session_country({"timezone": "Europe/Istanbul", "language": "en-US"}) == "Turkey"
    # Language region subtag fallback when timezone is UTC/unknown.
    assert resolve_session_country({"timezone": "UTC", "language": "en-GB"}) == "United Kingdom"
    # Bare language with no region and no timezone -> None.
    assert resolve_session_country({"timezone": "UTC", "language": "en"}) is None
    assert resolve_session_country({}) is None
    assert resolve_session_country(None) is None
