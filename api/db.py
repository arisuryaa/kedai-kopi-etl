"""Database helpers for the dashboard API (read-only queries)."""

from datetime import date, datetime
from decimal import Decimal
from functools import lru_cache
from textwrap import dedent

from sqlalchemy import text

from api.translate import tr
from config import get_dwh_engine, get_oltp_engine


@lru_cache
def dwh():
    return get_dwh_engine()


@lru_cache
def oltp():
    return get_oltp_engine()


def _json(value, translate: bool):
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, (date, datetime)):
        return value.isoformat()
    if translate:
        return tr(value)
    return value


def rows(sql: str, params: dict | None = None, engine=None, translate: bool = True) -> list[dict]:
    """Run a query and return JSON-ready rows (Decimal -> float, dates -> ISO text, labels -> English)."""
    with (engine or dwh()).connect() as conn:
        result = conn.execute(text(sql), params or {})
        return [{k: _json(v, translate) for k, v in r.items()} for r in result.mappings()]


def one(sql: str, params: dict | None = None, engine=None) -> dict:
    found = rows(sql, params, engine)
    return found[0] if found else {}


def dataset(sql: str, params: dict | None = None, engine=None) -> dict:
    """Rows plus the SQL that produced them, so the dashboard can show the query behind each result."""
    sql = dedent(sql).strip()
    return {"sql": sql, "rows": rows(sql, params, engine)}


def time_id_to_date(time_id) -> str | None:
    """20240131 -> '2024-01-31'."""
    if time_id is None:
        return None
    s = str(int(time_id))
    return f"{s[:4]}-{s[4:6]}-{s[6:]}"
