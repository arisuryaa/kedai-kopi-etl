"""
Konfigurasi koneksi database.
Ubah nilai default di bawah, atau set environment variable
(DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, OLTP_DB, DWH_DB).
"""
import os
from urllib.parse import quote_plus

from sqlalchemy import create_engine

DB_HOST = os.getenv("DB_HOST", "localhost")
DB_PORT = os.getenv("DB_PORT", "3306")
DB_USER = os.getenv("DB_USER", "root")
DB_PASSWORD = os.getenv("DB_PASSWORD", "")      # <-- isi password MySQL kamu
OLTP_DB = os.getenv("OLTP_DB", "kedai_oltp")
DWH_DB = os.getenv("DWH_DB", "dwh_kedai_kopi")


def _url(db_name: str = "") -> str:
    return (f"mysql+pymysql://{DB_USER}:{quote_plus(DB_PASSWORD)}"
            f"@{DB_HOST}:{DB_PORT}/{db_name}?charset=utf8mb4")


def get_server_engine():
    """Koneksi ke server MySQL tanpa memilih database (untuk setup)."""
    return create_engine(_url(), pool_pre_ping=True)


def get_oltp_engine():
    return create_engine(_url(OLTP_DB), pool_pre_ping=True)


def get_dwh_engine():
    return create_engine(_url(DWH_DB), pool_pre_ping=True)
