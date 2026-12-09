#!/usr/bin/env python3
"""
Seed script to populate SQLite database with F1 Championship standings.
Can be run directly with Python:
    python Backend/scripts/seed_standings.py
"""

import json
import os
import sqlite3
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

# Team hex colors
TEAM_COLORS = {
    "Mercedes": "#27F4D2",
    "Ferrari": "#E8002D",
    "McLaren": "#FF8000",
    "Red Bull Racing": "#3671C6",
    "Racing Bulls": "#6692FF",
    "Alpine": "#0090FF",
    "Haas F1 Team": "#B6BABD",
    "Audi": "#F51917",
    "Williams": "#00A3E0",
    "Aston Martin": "#229971",
    "Cadillac": "#FFD700",
}


def _default_year() -> int:
    return datetime.now(timezone.utc).year


def _is_allowed_seed_db_path(db_path: Path, backend_dir: Path) -> bool:
    if db_path.suffix.lower() not in {".db", ".sqlite", ".sqlite3"}:
        return False
    allowed_roots = [
        backend_dir.resolve(),
        Path(tempfile.gettempdir()).resolve(),
    ]
    env_cache = (os.environ.get("F1_CACHE_DIR") or "").strip()
    if env_cache:
        allowed_roots.append(Path(env_cache).resolve())
    return any(db_path.is_relative_to(root) for root in allowed_roots)


def get_db_path() -> Path:
    backend_dir = Path(__file__).resolve().parent.parent
    env_db = (os.environ.get("DATABASE_URL") or "").strip()
    if env_db:
        raw_path = env_db[5:].strip() if env_db.startswith("file:") else env_db
        if ".." in Path(raw_path).parts:
            raise ValueError(f"Rejected DATABASE_URL containing parent traversal: {env_db!r}")
        candidate = Path(raw_path)
        resolved = (
            candidate.resolve()
            if candidate.is_absolute()
            else (backend_dir / candidate).resolve()
        )
        if not _is_allowed_seed_db_path(resolved, backend_dir):
            raise ValueError(f"Rejected DATABASE_URL outside allowed roots: {resolved}")
        return resolved

    return (backend_dir / "f1_stats.db").resolve()


def _create_tables_sql() -> str:
    return """
    CREATE TABLE IF NOT EXISTS teams (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT UNIQUE NOT NULL,
        full_name TEXT,
        color TEXT,
        logo_url TEXT,
        country TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS drivers (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        abbreviation TEXT,
        driver_number INTEGER,
        nationality TEXT,
        team_id TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS standings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        year INTEGER NOT NULL,
        type TEXT NOT NULL, -- 'DRIVER' or 'CONSTRUCTOR'
        position INTEGER NOT NULL,
        points REAL NOT NULL DEFAULT 0,
        wins INTEGER NOT NULL DEFAULT 0,
        podiums INTEGER NOT NULL DEFAULT 0,
        dnfs INTEGER NOT NULL DEFAULT 0,
        dnss INTEGER NOT NULL DEFAULT 0,
        points_last_race REAL DEFAULT 0,
        driver_id TEXT,
        team_id TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (driver_id) REFERENCES drivers (id) ON DELETE CASCADE,
        FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE CASCADE,
        UNIQUE (year, type, position)
    );

    CREATE INDEX IF NOT EXISTS idx_standings_year_type ON standings (year, type);
    """


def init_schema(conn: sqlite3.Connection) -> None:
    """Ensure SQLite tables and indexes exist without dropping existing data."""
    with conn:
        conn.executescript(_create_tables_sql())


def load_seed_payload(
    cache_file: Optional[Path] = None, year: Optional[int] = None
) -> Optional[dict[str, Any]]:
    target_year = _default_year() if year is None else year
    backend_dir = Path(__file__).resolve().parent.parent
    if cache_file is None:
        cache_root = Path(
            (os.environ.get("F1_CACHE_DIR") or "").strip() or (backend_dir / "cache")
        )
        cache_file = cache_root / f"championship_cache_{target_year}.json"

    if not cache_file.exists():
        print(f"[WARN] Cache file not found at {cache_file}; preserving existing DB.")
        return None

    with open(cache_file, "r", encoding="utf-8") as f:
        raw = json.load(f)

    data = raw.get("_payload") if isinstance(raw, dict) and "_payload" in raw else raw
    if not isinstance(data, dict):
        print(f"[WARN] Unexpected cache structure in {cache_file}; skipping seed.")
        return None

    teams = data.get("teams") or []
    drivers = data.get("drivers") or []
    if not teams and not drivers:
        print(f"[WARN] Empty standings in {cache_file}; preserving existing DB.")
        return None

    return data


def seed_data(
    conn: sqlite3.Connection,
    cache_file: Optional[Path] = None,
    year: Optional[int] = None,
) -> bool:
    target_year = _default_year() if year is None else year
    data = load_seed_payload(cache_file=cache_file, year=target_year)
    if data is None:
        return False

    teams = data.get("teams", [])
    drivers = data.get("drivers", [])
    seed_year = int(data.get("year") or target_year)
    now_iso = datetime.now(timezone.utc).isoformat()

    print(f"[INFO] Seeding {len(teams)} teams and {len(drivers)} drivers for {seed_year}...")

    with conn:
        cursor = conn.cursor()
        cursor.execute(
            "DELETE FROM standings WHERE year = ?",
            (seed_year,),
        )

        # Seed Teams
        for t in teams:
            team_id = t.get("id") or t["name"].lower().replace(" ", "_")
            name = t["name"]
            color = TEAM_COLORS.get(name, "#EF4444")

            cursor.execute(
                """
                INSERT INTO teams (id, name, color, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    name = excluded.name,
                    color = excluded.color,
                    updated_at = excluded.updated_at;
            """,
                (team_id, name, color, now_iso, now_iso),
            )

            pos = t.get("position")
            if pos:
                cursor.execute(
                    """
                    INSERT INTO standings (
                        year, type, position, points, wins, podiums, dnfs, dnss, points_last_race, team_id, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(year, type, position) DO UPDATE SET
                        points = excluded.points,
                        wins = excluded.wins,
                        podiums = excluded.podiums,
                        dnfs = excluded.dnfs,
                        dnss = excluded.dnss,
                        points_last_race = excluded.points_last_race,
                        team_id = excluded.team_id,
                        updated_at = excluded.updated_at;
                """,
                    (
                        seed_year,
                        "CONSTRUCTOR",
                        pos,
                        float(t.get("points", 0)),
                        int(t.get("wins", 0)),
                        int(t.get("podiums", 0)),
                        int(t.get("dnfs", 0)),
                        int(t.get("dnss", 0)),
                        float(t.get("points_last_race", 0)),
                        team_id,
                        now_iso,
                        now_iso,
                    ),
                )

        # Seed Drivers
        for d in drivers:
            driver_id = d.get("id") or d["name"].lower().replace(" ", "_")
            name = d["name"]
            team_name = d.get("team")
            team_id = d.get("team_id") or (
                team_name.lower().replace(" ", "_") if team_name else None
            )
            abbr = d.get("abbreviation")
            num = d.get("driver_number")

            cursor.execute(
                """
                INSERT INTO drivers (id, name, abbreviation, driver_number, team_id, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    name = excluded.name,
                    abbreviation = excluded.abbreviation,
                    driver_number = excluded.driver_number,
                    team_id = excluded.team_id,
                    updated_at = excluded.updated_at;
            """,
                (driver_id, name, abbr, num, team_id, now_iso, now_iso),
            )

            pos = d.get("position")
            if pos:
                cursor.execute(
                    """
                    INSERT INTO standings (
                        year, type, position, points, wins, podiums, dnfs, dnss, points_last_race, driver_id, team_id, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(year, type, position) DO UPDATE SET
                        points = excluded.points,
                        wins = excluded.wins,
                        podiums = excluded.podiums,
                        dnfs = excluded.dnfs,
                        dnss = excluded.dnss,
                        points_last_race = excluded.points_last_race,
                        driver_id = excluded.driver_id,
                        team_id = excluded.team_id,
                        updated_at = excluded.updated_at;
                """,
                    (
                        seed_year,
                        "DRIVER",
                        pos,
                        float(d.get("points", 0)),
                        int(d.get("wins", 0)),
                        int(d.get("podiums", 0)),
                        int(d.get("dnfs", 0)),
                        int(d.get("dnss", 0)),
                        float(d.get("points_last_race", 0)),
                        driver_id,
                        team_id,
                        now_iso,
                        now_iso,
                    ),
                )

    print(f"[OK] Successfully seeded SQLite database with {seed_year} standings.")
    return True


def main(year: Optional[int] = None) -> None:
    target_year = _default_year() if year is None else year
    payload = load_seed_payload(year=target_year)
    if payload is None:
        return
    db_path = get_db_path()
    print(f"Connecting to SQLite database: {db_path}")
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path))
    try:
        init_schema(conn)
        seed_data(conn, year=target_year)
    finally:
        conn.close()


if __name__ == "__main__":
    main()
