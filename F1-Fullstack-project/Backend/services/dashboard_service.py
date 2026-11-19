import logging
import pandas as pd

from services.championship_service import build_countback_map, standings_sort_key
from services.fastf1_safe import (
    build_empty_season,
    clean_nans,
    event_has_sprint,
    has_rows,
    is_valid_year,
    load_event_schedule,
    load_session_safe,
    safe_getattr,
)

RACE_LOAD_KWARGS = dict(telemetry=False, weather=False, laps=False, messages=False)
ANALYTICS_LOAD_KWARGS = dict(laps=False, telemetry=False, weather=False, messages=False)


def _empty_dashboard_season(year: int, message: str) -> dict:
    """The honest payload for a season with no data to report."""
    return build_empty_season(
        year,
        message,
        team_standings=[],
        driver_standings=[],
        race_analytics=[],
        next_race_event=None,
        total_races=0,
    )


def _find_next_session(schedule: pd.DataFrame, now_utc: pd.Timestamp):
    """First session on the calendar that starts after *now_utc*.

    Falls back to the next event's EventDate (Race) when FastF1 returns
    null Session*Date fields (offline/fallback schedule source).
    """
    fallback_event = None

    for _, event in schedule.iterrows():
        # Track the first event whose EventDate is still in the future
        # as a fallback in case all Session*Date fields are null.
        try:
            event_date = pd.to_datetime(event.get("EventDate"), utc=True)
        except (TypeError, ValueError):
            event_date = None
        if event_date is not None and event_date > now_utc and fallback_event is None:
            try:
                fallback_round = int(event.get("RoundNumber"))
            except (TypeError, ValueError):
                fallback_round = None
            fallback_event = {
                "name": f"{event['EventName']} - Race",
                "date": event_date.isoformat(),
                "round": fallback_round,
            }

        for i in range(1, 6):
            session_name_col = f"Session{i}"
            utc_col = f"Session{i}DateUtc"
            local_col = f"Session{i}Date"
            raw_session_date = None
            if utc_col in event and pd.notna(event[utc_col]):
                raw_session_date = event[utc_col]
            elif local_col in event and pd.notna(event[local_col]):
                raw_session_date = event[local_col]
            if raw_session_date is not None:
                try:
                    session_date = pd.to_datetime(raw_session_date, utc=True)
                except (TypeError, ValueError):
                    continue
                if session_date > now_utc:
                    session_name = event.get(session_name_col, "Session")
                    try:
                        rnd = int(event.get("RoundNumber"))
                    except (TypeError, ValueError):
                        rnd = None
                    return {
                        "name": f"{event['EventName']} - {session_name}",
                        "date": session_date.isoformat(),
                        "round": rnd,
                    }

    return fallback_event


def _build_driver_standings(
    races_to_process: pd.DataFrame, last_race_round: int, year: int
):
    """Aggregate per-driver / per-team points, wins, podiums, and FIA countback."""
    all_driver_results = []
    last_race_driver_results = []

    for _, race in races_to_process.iterrows():
        try:
            round_number = int(race["RoundNumber"])
        except (TypeError, ValueError):
            logging.warning(f"Skipping race with unreadable RoundNumber: {race}")
            continue

        is_last_race = round_number == last_race_round

        session_types = ("R", "Sprint") if event_has_sprint(race) else ("R",)
        for session_type in session_types:
            session = load_session_safe(
                year, round_number, session_type, **RACE_LOAD_KWARGS
            )
            if session is None:
                continue

            results = safe_getattr(session, "results")
            if results is None or getattr(results, "empty", True):
                continue

            needed = ["FirstName", "LastName", "TeamName", "Points", "Position"]
            if not set(needed).issubset(set(results.columns)):
                logging.warning(
                    f"Session {year}/{round_number}/{session_type} results missing "
                    f"columns {set(needed) - set(results.columns)}; skipped."
                )
                continue

            cols = list(needed)
            if "ClassifiedPosition" in results.columns:
                cols.append("ClassifiedPosition")

            sub = results[cols].copy()
            sub["Points"] = pd.to_numeric(sub["Points"], errors="coerce").fillna(0.0)
            sub["Position"] = pd.to_numeric(sub["Position"], errors="coerce")
            sub["RoundNumber"] = int(round_number)
            sub["SessionType"] = session_type
            all_driver_results.append(sub)
            if is_last_race:
                last_race_driver_results.append(sub)

    if not all_driver_results:
        return None, None

    df_all_drivers = pd.concat(all_driver_results, ignore_index=True)
    # Chronological order before `agg(team=("TeamName","last"))` so a driver
    # who changed teams is attributed to the team at their LATEST round.
    df_all_drivers = df_all_drivers.sort_values("RoundNumber", kind="stable")
    logging.info(f"DEBUG DASHBOARD: total session rows = {len(df_all_drivers)}")

    df_race_only = df_all_drivers[df_all_drivers["SessionType"] == "R"].copy()

    df_all_teams = df_all_drivers[["TeamName", "Points"]]
    total_team_standings = df_all_teams.groupby("TeamName", as_index=False)[
        "Points"
    ].sum()

    team_wins = df_race_only[df_race_only["Position"] == 1].groupby("TeamName").size()
    team_podiums = df_race_only[df_race_only["Position"] <= 3].groupby("TeamName").size()
    total_team_standings["wins"] = (
        total_team_standings["TeamName"].map(team_wins).fillna(0).astype(int)
    )
    total_team_standings["podiums"] = (
        total_team_standings["TeamName"].map(team_podiums).fillna(0).astype(int)
    )

    if last_race_driver_results:
        df_last_race = pd.concat(last_race_driver_results, ignore_index=True)
        last_race_team_points = df_last_race.groupby("TeamName", as_index=False)[
            "Points"
        ].sum()
        last_race_team_points.rename(
            columns={"Points": "points_last_race"}, inplace=True
        )
        dashboard_teams = pd.merge(
            total_team_standings, last_race_team_points, on="TeamName", how="left"
        )
        dashboard_teams["points_last_race"] = (
            dashboard_teams["points_last_race"].fillna(0.0).astype(float).round(2)
        )
    else:
        dashboard_teams = total_team_standings.copy()
        dashboard_teams["points_last_race"] = 0.0

    dashboard_teams["Points"] = dashboard_teams["Points"].astype(float).round(2)
    dashboard_teams.rename(
        columns={"TeamName": "name", "Points": "points"}, inplace=True
    )
    team_countback = build_countback_map(df_race_only, "TeamName")
    team_records = dashboard_teams.to_dict(orient="records")
    for rec in team_records:
        rec["countback"] = team_countback.get(str(rec["name"]), [])
    team_records = sorted(team_records, key=standings_sort_key, reverse=True)
    for idx, rec in enumerate(team_records):
        rec["position"] = idx + 1

    df_named_drivers = df_all_drivers.dropna(subset=["FirstName", "LastName"]).copy()
    df_named_drivers["FullName"] = (
        df_named_drivers["FirstName"].astype(str).str.strip()
        + " "
        + df_named_drivers["LastName"].astype(str).str.strip()
    )
    df_named_race_only = df_named_drivers[df_named_drivers["SessionType"] == "R"]

    dashboard_drivers = (
        df_named_drivers.groupby("FullName")
        .agg(points=("Points", "sum"), team=("TeamName", "last"))
        .reset_index()
    )
    driver_wins = (
        df_named_race_only[df_named_race_only["Position"] == 1]
        .groupby("FullName")
        .size()
    )
    driver_podiums = (
        df_named_race_only[df_named_race_only["Position"] <= 3]
        .groupby("FullName")
        .size()
    )
    dashboard_drivers["points"] = dashboard_drivers["points"].astype(float).round(2)
    dashboard_drivers["wins"] = (
        dashboard_drivers["FullName"].map(driver_wins).fillna(0).astype(int)
    )
    dashboard_drivers["podiums"] = (
        dashboard_drivers["FullName"].map(driver_podiums).fillna(0).astype(int)
    )

    if last_race_driver_results:
        df_last_named = df_last_race.dropna(subset=["FirstName", "LastName"]).copy()
        df_last_named["FullName"] = (
            df_last_named["FirstName"].astype(str).str.strip()
            + " "
            + df_last_named["LastName"].astype(str).str.strip()
        )
        last_race_driver_pts = df_last_named.groupby("FullName")["Points"].sum()
        dashboard_drivers["points_last_race"] = (
            dashboard_drivers["FullName"]
            .map(last_race_driver_pts)
            .fillna(0.0)
            .astype(float)
            .round(2)
        )
    else:
        dashboard_drivers["points_last_race"] = 0.0

    dashboard_drivers.rename(columns={"FullName": "name"}, inplace=True)
    driver_countback = build_countback_map(df_named_race_only, "FullName")
    driver_records = dashboard_drivers.to_dict(orient="records")
    for rec in driver_records:
        rec["countback"] = driver_countback.get(str(rec["name"]), [])
    driver_records = sorted(driver_records, key=standings_sort_key, reverse=True)
    for idx, rec in enumerate(driver_records):
        rec["position"] = idx + 1

    return team_records, driver_records


def _build_race_analytics(schedule: pd.DataFrame, year: int, today: pd.Timestamp):
    """The last two finished races plus the next two upcoming ones.

    Four entries keep the dashboard card visually balanced with the seven-row
    driver standings list (2 finished + 2 upcoming; a live race adds a fifth).
    """
    analytics = []

    try:
        official = schedule[schedule["EventName"].str.contains("Grand Prix", na=False)]
        event_date = pd.to_datetime(official["EventDate"], utc=True).dt.normalize()
        completed = official[event_date < today]
        ongoing = official[event_date == today]
        upcoming = official[event_date > today]
        races_for_analytics = pd.concat(
            [completed.tail(2), ongoing.head(1), upcoming.head(2)]
        )
    except Exception as e:  # noqa: BLE001
        logging.warning(f"Could not select races for analytics ({year}): {e}")
        return analytics

    for _, race in races_for_analytics.iterrows():
        try:
            race_date = pd.to_datetime(race["EventDate"], utc=True, errors="coerce").normalize()
            if pd.isna(race_date):
                continue
        except (TypeError, ValueError, OSError):
            continue

        status = "Finished"
        if race_date > today:
            status = "Upcoming"
        elif race_date == today:
            status = "Ongoing"

        # Use race_date (already a normalized, validated Timestamp) to build
        # the ISO date string — avoids a second pd.to_datetime + strftime call
        # that can raise OSError on Windows for certain Timestamp values.
        race_info = {
            "round": int(race["RoundNumber"]),
            "name": race["EventName"],
            "date": race_date.date().isoformat(),
            "location": race.get("Location", ""),
            "status": status,
            "winner": None,
        }

        if status == "Finished":
            session = load_session_safe(
                year, race_info["round"], "R", **ANALYTICS_LOAD_KWARGS
            )
            winner_name = "Data not available"
            if session is not None and has_rows(session, "results"):
                try:
                    winner = safe_getattr(session, "results").iloc[0]
                    winner_name = f"{winner['FirstName']} {winner['LastName']}"
                except Exception:  # noqa: BLE001
                    pass
            race_info["winner"] = winner_name

        if not any(d["name"] == race_info["name"] for d in analytics):
            analytics.append(race_info)

    return analytics


def compute_fastf1_dashboard(year: int):
    # A year outside the F1 era cannot have a schedule. Report pre-season with
    # empty standings instead of surfacing FastF1's own lookup failure.
    if not is_valid_year(year):
        logging.info(f"  -> Tahun {year} di luar rentang musim F1. Mengirim pre_season.")
        return _empty_dashboard_season(year, f"The {year} season has no data.")

    logging.info("[Dashboard] Computing dashboard data...")
    # UTC calendar date: a race's EventDate is a calendar date, so "today" must
    # be the UTC date, not the server-local wall clock (which drifts up to ~7h
    # and mislabels a just-finished race as "Upcoming").
    today = pd.Timestamp.now(tz="UTC").normalize()
    now_utc = pd.to_datetime("now", utc=True)

    schedule = load_event_schedule(year, include_testing=False)
    if schedule is None or schedule.empty:
        logging.info(f"  -> Tidak ada jadwal untuk musim {year}. Mengirim status pre_season.")
        return _empty_dashboard_season(
            year,
            f"The {year} season has not started yet. Data will be available "
            f"after the first race.",
        )

    try:
        official_races = schedule[
            schedule["EventName"].str.contains("Grand Prix", na=False)
        ]
        event_dates = pd.to_datetime(official_races["EventDate"], utc=True).dt.normalize()
        completed_races = official_races[event_dates < today].copy()
        ongoing_races = official_races[event_dates == today].copy()
    except Exception as e:  # noqa: BLE001
        logging.warning(f"Could not partition schedule for {year}: {e}")
        return _empty_dashboard_season(year, f"The {year} season schedule could not be read.")

    # Penanganan Pra-Musim (sudah diupdate dengan logika countdown)
    if completed_races.empty and ongoing_races.empty:
        logging.info(f"  -> Musim {year} belum dimulai. Mengirim status pre_season.")
        pre_season_data = _empty_dashboard_season(
            year,
            f"The {year} season has not started yet. Data will be available "
            f"after the first race.",
        )
        pre_season_data["total_races"] = len(official_races)
        pre_season_data["next_race_event"] = _find_next_session(schedule, now_utc)
        return pre_season_data

    last_race = completed_races.iloc[-1] if not completed_races.empty else None
    last_race_name = last_race["EventName"] if last_race is not None else "N/A"
    try:
        last_race_round = int(last_race["RoundNumber"]) if last_race is not None else 0
    except (TypeError, ValueError):
        last_race_round = 0
    if last_race is not None:
        logging.info(
            f"  -> Balapan terakhir teridentifikasi: {last_race_name} (Ronde {last_race_round})"
        )

    races_to_process = pd.concat([completed_races, ongoing_races])

    final_data = {
        "year": year,
        "last_race_name": last_race_name,
        "team_standings": [],
        "driver_standings": [],
        "race_analytics": [],
        "next_race_event": None,
        "total_races": len(official_races),
    }

    dashboard_teams, dashboard_drivers = _build_driver_standings(
        races_to_process, last_race_round, year
    )
    if dashboard_teams is not None:
        final_data["team_standings"] = (
            dashboard_teams
            if isinstance(dashboard_teams, list)
            else dashboard_teams.to_dict(orient="records")
        )
    if dashboard_drivers is not None:
        final_data["driver_standings"] = (
            dashboard_drivers
            if isinstance(dashboard_drivers, list)
            else dashboard_drivers.to_dict(orient="records")
        )
    if (
        dashboard_teams is None
        and dashboard_drivers is None
        and not completed_races.empty
    ):
        final_data["status"] = "unavailable"

    next_race_event = _find_next_session(schedule, now_utc)
    if next_race_event:
        logging.info(
            f"  -> Sesi selanjutnya ditemukan: {next_race_event['name']} "
            f"pada {next_race_event['date']}"
        )
        final_data["next_race_event"] = next_race_event
    else:
        logging.info(f"  -> Tidak ada sesi balapan selanjutnya di musim {year}.")

    final_data["race_analytics"] = _build_race_analytics(schedule, year, today)

    return clean_nans(final_data)

