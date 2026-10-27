"""
Membuat database kedai_oltp dan dwh_kedai_kopi dari file SQL.
PERINGATAN: database lama dengan nama yang sama akan DIHAPUS (DROP DATABASE).

Pemakaian:  python -m scripts.setup_db
"""
import re
from pathlib import Path

from config import get_server_engine

SQL_DIR = Path(__file__).resolve().parent.parent / "sql"
FILES = ["01_oltp_schema.sql", "02_dwh_schema.sql"]


def split_statements(text: str):
    text = re.sub(r"--[^\n]*", "", text)          # buang komentar
    return [s.strip() for s in text.split(";") if s.strip()]


def run_file(raw_conn, path: Path):
    cur = raw_conn.cursor()
    stmts = split_statements(path.read_text(encoding="utf-8"))
    for stmt in stmts:
        cur.execute(stmt)                          # tanpa argumen -> aman untuk karakter %
    raw_conn.commit()
    cur.close()
    print(f"  {path.name}: {len(stmts)} statement dijalankan")


def main():
    engine = get_server_engine()
    raw = engine.raw_connection()
    try:
        for f in FILES:
            run_file(raw, SQL_DIR / f)
    finally:
        raw.close()
    print("Setup database selesai: kedai_oltp & dwh_kedai_kopi siap.")


if __name__ == "__main__":
    main()
