import logging
import pandas as pd

from services.fastf1_safe import (
    build_empty_season,
    classify_event_status,
    clean_nans,
    event_has_sprint,
    is_valid_year,
    load_event_schedule,
    load_session_safe,
    safe_getattr,
    session_has_started,
)

LOAD_KWARGS = dict(telemetry=False, weather=False, laps=False, messages=False)

MAX_COUNTBACK_POSITIONS = 24


def build_countback_map(
    df_race: pd.DataFrame, key_col: str, max_pos: int = MAX_COUNTBACK_POSITIONS
) -> dict[str, list[int]]:
    """Build trimmed FIA Grand Prix classified finishing position histograms per driver or team."""
    if df_race is None or df_race.empty or key_col not in df_race.columns:
        return {}

    has_classified = "ClassifiedPosition" in df_race.columns
    countback: dict[str, list[int]] = {}
    valid = df_race.dropna(subset=[key_col])
    for key, grp in valid.groupby(key_col, sort=False):
        label = str(key).strip()
        if not label:
            continue
        hist = [0] * max_pos
        for _, row in grp.iterrows():
            pos_int = None
            if has_classified:
                raw_cp = row.get("ClassifiedPosition")
                if pd.notna(raw_cp):
                    cp_str = str(raw_cp).strip()
                    if cp_str.isdigit():
                        pos_int = int(cp_str)
                    else:
                        # Non-classified finishes ('R', 'D', 'E', 'W', 'N') do not count in FIA countback.
                        continue
            if pos_int is None:
                raw_pos = row.get("Position")
                if pd.isna(raw_pos):
                    continue
                try:
                    pos_int = int(raw_pos)
                except (TypeError, ValueError):
                    continue
            if 1 <= pos_int <= max_pos:
                hist[pos_int - 1] += 1
        while hist and hist[-1] == 0:
            hist.pop()
        countback[label] = hist
    return countback


def standings_sort_key(entry: dict) -> tuple[float, int, tuple[int, ...], int]:
    """Official FIA tie-breaker sort key: points, wins, GP countback (P1..P24), podiums."""
    pts = round(float(entry.get("points") or 0.0), 2)
    raw_cb = entry.get("countback") or []
    padded = [int(c) for c in raw_cb[:MAX_COUNTBACK_POSITIONS]]
    if len(padded) < MAX_COUNTBACK_POSITIONS:
        padded.extend([0] * (MAX_COUNTBACK_POSITIONS - len(padded)))
    wins = int(entry.get("wins") if entry.get("wins") is not None else (padded[0] if padded else 0))
    podiums = int(entry.get("podiums") if entry.get("podiums") is not None else sum(padded[:3]))
    return (pts, wins, tuple(padded), podiums)


def ensure_championship_countback(payload: dict) -> dict:
    """Backfill FIA countback & re-sort legacy cached championship payloads in place."""
    if not isinstance(payload, dict):
        return payload
    drivers = payload.get("drivers")
    teams = payload.get("teams")
    session_results = payload.get("session_results")
    if not isinstance(session_results, list) or not session_results:
        return payload

    needs_drivers = isinstance(drivers, list) and any(
        isinstance(d, dict) and "countback" not in d for d in drivers
    )
    needs_teams = isinstance(teams, list) and any(
        isinstance(t, dict) and "countback" not in t for t in teams
    )
    if not needs_drivers and not needs_teams:
        return payload

    race_rows = [r for r in session_results if isinstance(r, dict) and r.get("SessionType") == "R"]
    df_race = pd.DataFrame(race_rows) if race_rows else pd.DataFrame()

    updated = dict(payload)
    if isinstance(teams, list) and teams:
        team_cb = build_countback_map(df_race, "TeamName")
        new_teams = []
        for t in teams:
            rec = dict(t)
            if "countback" not in rec:
                rec["countback"] = team_cb.get(str(rec.get("name", "")), [])
            new_teams.append(rec)
        new_teams = sorted(new_teams, key=standings_sort_key, reverse=True)
        for idx, rec in enumerate(new_teams):
            rec["position"] = idx + 1
        updated["teams"] = new_teams

    if isinstance(drivers, list) and drivers:
        driver_cb = build_countback_map(df_race, "FullName")
        new_drivers = []
        for d in drivers:
            rec = dict(d)
            if "countback" not in rec:
                rec["countback"] = driver_cb.get(str(rec.get("name", "")), [])
            new_drivers.append(rec)
        new_drivers = sorted(new_drivers, key=standings_sort_key, reverse=True)
        for idx, rec in enumerate(new_drivers):
            rec["position"] = idx + 1
        updated["drivers"] = new_drivers

    return updated

REQUIRED_COLUMNS = [
    "DriverNumber",
    "Abbreviation",
    "FirstName",
    "LastName",
    "TeamName",
    "Position",
    "Status",
    "ClassifiedPosition",
    "GridPosition",
]


def _empty_championship_season(
    year: int, message: str, status: str = "pre_season"
) -> dict:
    """The honest payload for a season with no standings to report."""
    return build_empty_season(
        year,
        message,
        status=status,
        teams=[],
        drivers=[],
        session_results=[],
    )


def is_dns_status(status) -> bool:
    """True when a result row represents a Did-Not-Start (DNS).

    Shared with the driver/team profile endpoints so /stats and
    /driver|/team can never disagree on what counts as a DNS.
    """
    status_str = str(status or "").lower()
    return "did not start" in status_str or "dns" in status_str


def is_dnf_classified(classified_position, status=None) -> bool:
    """True when a result row is a DNF (retired / excluded / withdrawn).

    A DNS is never a DNF, so the DNS status takes precedence. Uses the exact
    predicate the profile endpoints use, keeping every surface consistent.
    """
    if is_dns_status(status):
        return False
    return str(classified_position or "") in ("R", "D", "E", "W")


def _collect_results(
    year: int, races_to_process: pd.DataFrame, now_utc: pd.Timestamp | None = None
):
    """Load every started race/sprint/qualifying result row for the given rounds."""
    all_results_df = []
    check_time = now_utc if now_utc is not None else pd.Timestamp.now(tz="UTC")

    for _, race in races_to_process.iterrows():
        try:
            round_number = int(race["RoundNumber"])
        except (TypeError, ValueError):
            logging.warning(f"Skipping race with unreadable RoundNumber: {race}")
            continue
        session_types = ("R", "Sprint", "Q") if event_has_sprint(race) else ("R", "Q")
        for session_type in session_types:
            if not session_has_started(race, session_type, check_time):
                continue
            session = load_session_safe(year, round_number, session_type, **LOAD_KWARGS)
            if session is None:
                continue

            results = safe_getattr(session, "results")
            if results is None or getattr(results, "empty", True):
                continue

            needed = [c for c in REQUIRED_COLUMNS if c in results.columns]
            if not set(REQUIRED_COLUMNS).issubset(set(results.columns)):
                # A partial results frame cannot feed the standings maths, so
                # skip this session rather than emit wrong numbers.
                logging.warning(
                    f"Session {year}/{round_number}/{session_type} results missing "
                    f"columns {set(REQUIRED_COLUMNS) - set(results.columns)}; skipped."
                )
                continue

            sub_df = results[needed].copy()
            sub_df["Points"] = pd.to_numeric(
                results.get("Points", 0), errors="coerce"
            ).fillna(0.0)
            # Keep a missing position as NaN (serialised as null) instead of
            # stamping a sentinel 99 — downstream code renders null as "-"
            # rather than "P99".
            sub_df["Position"] = pd.to_numeric(sub_df["Position"], errors="coerce")
            sub_df["SessionType"] = session_type
            sub_df["RoundNumber"] = int(round_number)
            sub_df["EventName"] = str(race.get("EventName", ""))
            sub_df["Location"] = str(race.get("Location", ""))
            all_results_df.append(sub_df)

    return all_results_df


def compute_fastf1_championship(year: int):
    # A year outside the F1 era cannot have a schedule. Answering "pre-season"
    # with empty standings is the honest payload, instead of a 500 or a
    # misleading "internal error" from FastF1's own schedule lookup.
    if not is_valid_year(year):
        logging.info(f"  -> Tahun {year} di luar rentang musim F1. Mengirim pre_season.")
        return _empty_championship_season(
            year, f"No championship data exists for the {year} season."
        )

    logging.info("Menghitung total klasemen (Teams & Drivers) dengan data lengkap...")
    schedule = load_event_schedule(year, include_testing=False)
    if schedule is None or schedule.empty:
        logging.info(f"  -> Tidak ada jadwal untuk musim {year}. Mengirim status pre_season.")
        return _empty_championship_season(
            year,
            f"The {year} season schedule is not available. Championship "
            f"standings will be available once races have run.",
        )

    official_races = schedule[
        schedule["EventName"].str.contains("Grand Prix", na=False)
    ]
    now_utc = pd.Timestamp.now(tz="UTC")
    races_to_process = official_races[
        official_races.apply(
            lambda r: classify_event_status(r, now_utc) in ("Finished", "Ongoing"),
            axis=1,
        )
    ]

    if races_to_process.empty:
        logging.info(
            f"  -> Musim {year} belum dimulai. Mengirim status pre_season untuk Championship."
        )
        return _empty_championship_season(
            year,
            f"The {year} season has not started yet. Championship standings "
            f"will be available after the first race.",
        )

    all_results_df = _collect_results(year, races_to_process, now_utc=now_utc)
    if not all_results_df:
        # Every session failed to load (upstream outage / data not yet
        # mirrored). Report unavailable so callers do not cache outage payloads.
        logging.warning(
            f"No race data could be loaded for {year}; returning empty standings."
        )
        return _empty_championship_season(
            year,
            f"No race results are currently available for the {year} season.",
            status="unavailable",
        )

    df_full = pd.concat(all_results_df, ignore_index=True)
    # Chronological order before `agg(team=("TeamName","last"))` so a mid-season
    # transfer resolves to the team at the latest round, not the last row seen.
    df_full = df_full.sort_values("RoundNumber", kind="stable")
    logging.info(f"DEBUG CHAMPIONSHIP: total session rows = {len(df_full)}")
    df_full.dropna(subset=["FirstName", "LastName"], inplace=True)
    df_full["FullName"] = df_full["FirstName"] + " " + df_full["LastName"]

    # Hanya R dan Sprint yang menghasilkan poin kejuaraan
    df_points_sessions = df_full[df_full["SessionType"].isin(["R", "Sprint"])]
    df_race_only = df_full[df_full["SessionType"] == "R"]
    df_quali_only = df_full[df_full["SessionType"] == "Q"]

    last_race_round = (
        int(df_points_sessions["RoundNumber"].max())
        if not df_points_sessions.empty
        else 0
    )
    logging.info(f"  -> Ronde balapan terakhir dengan poin: {last_race_round}")

    if df_points_sessions.empty:
        return clean_nans(
            {
                "year": year,
                "total_completed_rounds": 0,
                "teams": [],
                "drivers": [],
                "session_results": df_full[
                    [
                        "RoundNumber",
                        "FullName",
                        "TeamName",
                        "Position",
                        "Points",
                        "SessionType",
                        "Abbreviation",
                        "EventName",
                        "Location",
                        "Status",
                        "ClassifiedPosition",
                        "GridPosition",
                    ]
                ].to_dict(orient="records"),
            }
        )

    # DNF/DNS are counted across every points-scoring race session (Grand Prix
    # + Sprint) with the same predicate the profile endpoints use, so /stats,
    # /driver and /team can never disagree on the totals.
    df_race_weekend = df_points_sessions
    weekend_status = df_race_weekend["Status"].astype(str).str.lower()
    weekend_dns = weekend_status.str.contains(
        "did not start", na=False
    ) | weekend_status.str.contains("dns", na=False)
    weekend_dnf = (
        df_race_weekend["ClassifiedPosition"].isin(["R", "D", "E", "W"]) & ~weekend_dns
    )

    team_points = df_points_sessions.groupby("TeamName")["Points"].sum()
    team_wins = df_race_only[df_race_only["Position"] == 1].groupby("TeamName").size()
    team_podiums = (
        df_race_only[df_race_only["Position"] <= 3].groupby("TeamName").size()
    )
    team_dnfs = df_race_weekend[weekend_dnf].groupby("TeamName").size()
    team_dnss = df_race_weekend[weekend_dns].groupby("TeamName").size()
    team_standings = pd.DataFrame(team_points).rename(columns={"Points": "points"})
    team_standings["wins"] = team_wins
    team_standings["podiums"] = team_podiums
    team_standings["dnfs"] = team_dnfs
    team_standings["dnss"] = team_dnss
    team_standings.fillna(0, inplace=True)
    team_standings = team_standings.reset_index()
    team_standings["points"] = team_standings["points"].astype(float).round(2)
    for count_col in ("wins", "podiums", "dnfs", "dnss"):
        team_standings[count_col] = team_standings[count_col].astype(int)
    team_standings.rename(columns={"TeamName": "name"}, inplace=True)

    df_last_race = df_points_sessions[
        df_points_sessions["RoundNumber"] == last_race_round
    ]
    last_race_team_points = (
        df_last_race.groupby("TeamName")["Points"].sum().reset_index()
    )
    last_race_team_points.rename(
        columns={"Points": "points_last_race", "TeamName": "name"}, inplace=True
    )

    team_standings = pd.merge(
        team_standings, last_race_team_points, on="name", how="left"
    )
    team_standings["points_last_race"] = (
        team_standings["points_last_race"].fillna(0.0).astype(float).round(2)
    )
    team_countback = build_countback_map(df_race_only, "TeamName")
    team_records = team_standings.to_dict(orient="records")
    for rec in team_records:
        rec["countback"] = team_countback.get(rec["name"], [])
        rec["id"] = str(rec["name"]).lower().replace(" ", "_")
    team_records = sorted(team_records, key=standings_sort_key, reverse=True)
    for idx, rec in enumerate(team_records):
        rec["position"] = idx + 1

    driver_standings = (
        df_points_sessions.groupby("FullName")
        .agg(
            team=("TeamName", "last"),
            points=("Points", "sum"),
            driver_number=("DriverNumber", "last"),
            abbreviation=("Abbreviation", "last"),
        )
        .reset_index()
    )

    driver_wins = (
        df_race_only[df_race_only["Position"] == 1]
        .groupby("FullName")
        .size()
        .rename("wins")
    )
    driver_podiums = (
        df_race_only[df_race_only["Position"] <= 3]
        .groupby("FullName")
        .size()
        .rename("podiums")
    )
    driver_poles = (
        df_quali_only[df_quali_only["Position"] == 1]
        .groupby("FullName")
        .size()
        .rename("poles")
    )
    driver_dnfs = df_race_weekend[weekend_dnf].groupby("FullName").size().rename("dnfs")
    driver_dnss = df_race_weekend[weekend_dns].groupby("FullName").size().rename("dnss")
    last_race_driver_points = (
        df_last_race.groupby("FullName")["Points"].sum().rename("points_last_race")
    )

    driver_standings = driver_standings.merge(driver_wins, on="FullName", how="left")
    driver_standings = driver_standings.merge(driver_podiums, on="FullName", how="left")
    driver_standings = driver_standings.merge(driver_poles, on="FullName", how="left")
    driver_standings = driver_standings.merge(driver_dnfs, on="FullName", how="left")
    driver_standings = driver_standings.merge(driver_dnss, on="FullName", how="left")
    driver_standings = driver_standings.merge(
        last_race_driver_points, on="FullName", how="left"
    )

    int_cols = ["wins", "podiums", "dnfs", "dnss", "poles"]
    driver_standings[int_cols] = driver_standings[int_cols].fillna(0).astype(int)
    driver_standings["points"] = (
        driver_standings["points"].fillna(0.0).astype(float).round(2)
    )
    driver_standings["points_last_race"] = (
        driver_standings["points_last_race"].fillna(0.0).astype(float).round(2)
    )
    driver_standings["driver_number"] = (
        pd.to_numeric(driver_standings["driver_number"], errors="coerce")
        .fillna(0)
        .astype(int)
    )

    driver_standings.rename(columns={"FullName": "name"}, inplace=True)
    driver_countback = build_countback_map(df_race_only, "FullName")
    driver_records = driver_standings.to_dict(orient="records")
    for rec in driver_records:
        rec["countback"] = driver_countback.get(rec["name"], [])
        rec["id"] = str(rec["name"]).lower().replace(" ", "_")
    driver_records = sorted(driver_records, key=standings_sort_key, reverse=True)
    for idx, rec in enumerate(driver_records):
        rec["position"] = idx + 1

    final_data = {
        "year": year,
        "total_completed_rounds": int(last_race_round) if last_race_round else 0,
        "teams": team_records,
        "drivers": driver_records,
        "session_results": df_full[
            [
                "RoundNumber",
                "FullName",
                "TeamName",
                "Position",
                "Points",
                "SessionType",
                "Abbreviation",
                "EventName",
                "Location",
                "Status",
                "ClassifiedPosition",
                "GridPosition",
            ]
        ].to_dict(orient="records"),
    }

    return clean_nans(final_data)

