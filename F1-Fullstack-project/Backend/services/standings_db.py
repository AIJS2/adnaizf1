from datetime import datetime, timezone
import logging
import os
from pathlib import Path
import sqlite3
import tempfile
from typing import Any, Dict, List, Optional


def _default_year() -> int:
    return datetime.now(timezone.utc).year


def _is_allowed_db_path(db_path: Path, backend_dir: Path) -> bool:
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


def get_sqlite_conn() -> Optional[sqlite3.Connection]:
    """Resolve read-only SQLite connection to DATABASE_URL or f1_stats.db."""
    backend_dir = Path(__file__).resolve().parent.parent
    env_db = (os.environ.get("DATABASE_URL") or "").strip()
    if env_db:
        raw_path = env_db[5:].strip() if env_db.startswith("file:") else env_db
        if ".." in Path(raw_path).parts:
            logging.warning("Rejected DATABASE_URL containing parent traversal: %r", env_db)
            return None
        candidate = Path(raw_path)
        db_path = (
            candidate.resolve()
            if candidate.is_absolute()
            else (backend_dir / candidate).resolve()
        )
        if not _is_allowed_db_path(db_path, backend_dir):
            logging.warning("Rejected DATABASE_URL outside allowed roots: %s", db_path)
            return None
    else:
        db_path = (backend_dir / "f1_stats.db").resolve()

    if not db_path.exists() or db_path.stat().st_size == 0:
        return None

    try:
        ro_uri = f"{db_path.as_uri()}?mode=ro"
        conn = sqlite3.connect(ro_uri, uri=True, timeout=5.0)
        conn.row_factory = sqlite3.Row
        return conn
    except Exception as e:
        logging.warning(f"Could not connect to SQLite database at {db_path}: {e}")
        return None


def get_driver_standings_from_db(year: Optional[int] = None) -> List[Dict[str, Any]]:
    target_year = _default_year() if year is None else year
    conn = get_sqlite_conn()
    if not conn:
        return []

    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT
                s.position,
                s.points,
                s.wins,
                s.podiums,
                s.dnfs,
                s.dnss,
                s.points_last_race,
                d.id,
                d.name,
                d.abbreviation,
                d.driver_number,
                d.nationality,
                t.name as team_name,
                t.id as team_id,
                t.color as team_color
            FROM standings s
            JOIN drivers d ON s.driver_id = d.id
            LEFT JOIN teams t ON s.team_id = t.id
            WHERE s.year = ? AND s.type = 'DRIVER'
            ORDER BY s.position ASC
        """,
            (target_year,),
        )
        rows = cursor.fetchall()

        results = []
        for r in rows:
            results.append(
                {
                    "id": r["id"],
                    "name": r["name"],
                    "team": r["team_name"] or "",
                    "team_id": r["team_id"] or "",
                    "position": r["position"],
                    "points": float(r["points"]),
                    "wins": int(r["wins"]),
                    "podiums": int(r["podiums"]),
                    "dnfs": int(r["dnfs"]),
                    "dnss": int(r["dnss"]),
                    "abbreviation": r["abbreviation"] or "",
                    "driver_number": r["driver_number"],
                    "nationality": r["nationality"] or "",
                    "points_last_race": float(r["points_last_race"] or 0),
                    "color": r["team_color"] or "#EF4444",
                }
            )
        return results
    except Exception as e:
        logging.warning(f"Failed to query driver standings from SQLite: {e}")
        return []
    finally:
        conn.close()


def get_constructor_standings_from_db(year: Optional[int] = None) -> List[Dict[str, Any]]:
    target_year = _default_year() if year is None else year
    conn = get_sqlite_conn()
    if not conn:
        return []

    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT
                s.position,
                s.points,
                s.wins,
                s.podiums,
                s.dnfs,
                s.dnss,
                s.points_last_race,
                t.id,
                t.name,
                t.full_name,
                t.color,
                t.country
            FROM standings s
            JOIN teams t ON s.team_id = t.id
            WHERE s.year = ? AND s.type = 'CONSTRUCTOR'
            ORDER BY s.position ASC
        """,
            (target_year,),
        )
        rows = cursor.fetchall()

        results = []
        for r in rows:
            results.append(
                {
                    "id": r["id"],
                    "name": r["name"],
                    "full_name": r["full_name"] or r["name"],
                    "position": r["position"],
                    "points": float(r["points"]),
                    "wins": int(r["wins"]),
                    "podiums": int(r["podiums"]),
                    "dnfs": int(r["dnfs"]),
                    "dnss": int(r["dnss"]),
                    "points_last_race": float(r["points_last_race"] or 0),
                    "color": r["color"] or "#EF4444",
                    "country": r["country"] or "",
                }
            )
        return results
    except Exception as e:
        logging.warning(f"Failed to query constructor standings from SQLite: {e}")
        return []
    finally:
        conn.close()


def get_championship_from_db(year: Optional[int] = None) -> Optional[Dict[str, Any]]:
    target_year = _default_year() if year is None else year
    drivers = get_driver_standings_from_db(target_year)
    teams = get_constructor_standings_from_db(target_year)
    if not drivers and not teams:
        return None
    return {
        "year": target_year,
        "total_completed_rounds": None,
        "drivers": drivers,
        "teams": teams,
        "session_results": [],
        "source": "sqlite_database",
    }
