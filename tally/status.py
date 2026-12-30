import datetime
import json
import os
import statistics
from tally.db import get_db, run_query
from tally.workflows import CANONICAL_WORKFLOWS, ACTIVE_STATUSES


def _parse_dt(val, fallback):
    if not val:
        return fallback
    if isinstance(val, datetime.datetime):
        return val.replace(tzinfo=datetime.timezone.utc) if val.tzinfo is None else val
    if isinstance(val, str):
        try:
            dt = datetime.datetime.fromisoformat(val.replace("Z", "+00:00"))
            return dt.replace(tzinfo=datetime.timezone.utc) if dt.tzinfo is None else dt
        except ValueError:
            return fallback
    return fallback


def _data_mode(cursor):
    run_query(cursor, "SELECT DISTINCT source_id FROM incidents")
    source_ids = {r["source_id"] for r in cursor.fetchall()}
    if not source_ids:
        return "empty"
    if source_ids == {"sample_seed"}:
        return "sample"
    return "live"


def _fetch_freshness(cursor, now):
    run_query(
        cursor,
        """
        SELECT source_id, max(finished_at) AS last_swept_at, max(CASE WHEN ok THEN 1 ELSE 0 END) AS ok_int
        FROM sweep_runs
        GROUP BY source_id
        """,
    )
    freshness = {}
    for row in cursor.fetchall():
        sid = row["source_id"]
        last_swept = row["last_swept_at"]
        stale = True
        last_swept_str = None
        if last_swept:
            last_swept_dt = _parse_dt(last_swept, now)
            stale = (now - last_swept_dt).total_seconds() > 1800
            last_swept_str = last_swept_dt.isoformat()
        freshness[sid] = {
            "last_swept_at": last_swept_str,
            "stale": stale,
            "ok": bool(row["ok_int"]),
        }
    if not freshness:
        has_token = bool(os.environ.get("SLACK_BOT_TOKEN"))
        freshness["slack_incidents"] = {
            "last_swept_at": None,
            "stale": not has_token,
            "ok": has_token,
        }
    return freshness


def _matches_status_filter(row_status: str, status_filter: str | None) -> bool:
    if not status_filter or status_filter == "all":
        return True
    sf = status_filter.strip().lower()
    if sf in ("open", "active", "unresolved"):
        return row_status in ACTIVE_STATUSES
    if sf == "resolved":
        return row_status == "resolved"
    allowed = {s.strip() for s in sf.split(",") if s.strip()}
    return row_status in allowed


def get_workflows_payload():
    with get_db() as conn:
        cursor = conn.cursor()
        now = datetime.datetime.now(datetime.timezone.utc)
        cutoff_30d = now - datetime.timedelta(days=30)

        run_query(cursor, "SELECT workflow_type, status, priority, created_at FROM incidents")
        stats = {}
        for wf_meta in CANONICAL_WORKFLOWS:
            wf_name = wf_meta["workflow_type"]
            stats[wf_name] = {
                "workflow_type": wf_name,
                "bot_id": wf_meta["bot_id"],
                "active": 0,
                "resolved": 0,
                "total": 0,
                "count_30d": 0,
                "p1": 0,
            }

        for r in cursor.fetchall():
            wf_name = r["workflow_type"]
            if wf_name not in stats:
                stats[wf_name] = {
                    "workflow_type": wf_name,
                    "bot_id": None,
                    "active": 0,
                    "resolved": 0,
                    "total": 0,
                    "count_30d": 0,
                    "p1": 0,
                }
            entry = stats[wf_name]
            entry["total"] += 1
            if r["status"] in ACTIVE_STATUSES:
                entry["active"] += 1
                if r["priority"] in ("P0", "P1"):
                    entry["p1"] += 1
            elif r["status"] == "resolved":
                entry["resolved"] += 1
            if _parse_dt(r["created_at"], now) >= cutoff_30d:
                entry["count_30d"] += 1

        rows = list(stats.values())
        return {"rows": rows, "total": len(rows), "data_mode": _data_mode(cursor)}


def get_current_status_payload(
    workflow_filter: str = None,
    priority_filter: str = None,
    include_needs_check: bool = True,
    include_health: bool = True,
):
    with get_db() as conn:
        cursor = conn.cursor()
        now = datetime.datetime.now(datetime.timezone.utc)
        freshness = _fetch_freshness(cursor, now)
        mode = _data_mode(cursor)

        statuses = ["open", "waiting", "contained"]
        if include_needs_check:
            statuses.append("needs_check")

        placeholders_status = ",".join(["?" for _ in statuses])
        query = f"SELECT * FROM incidents WHERE status IN ({placeholders_status})"
        params = list(statuses)

        if workflow_filter and workflow_filter != "all":
            wf_list = [w.strip() for w in workflow_filter.split(",") if w.strip()]
            placeholders_wf = ",".join(["?" for _ in wf_list])
            query += f" AND workflow_type IN ({placeholders_wf})"
            params.extend(wf_list)

        if priority_filter and priority_filter != "all":
            prio_list = [p.strip() for p in priority_filter.split(",") if p.strip()]
            placeholders_p = ",".join(["?" for _ in prio_list])
            query += f" AND priority IN ({placeholders_p})"
            params.extend(prio_list)

        query += " ORDER BY created_at DESC"
        run_query(cursor, query, params)
        rows = cursor.fetchall()

        active_incidents = []
        p0_count = 0
        p1_count = 0
        waiting_count = 0
        needs_check_count = 0
        oldest_dt = None
        workflow_counts = {}

        for r in rows:
            created_at_dt = _parse_dt(r["created_at"], now)
            age_hours = (now - created_at_dt).total_seconds() / 3600.0
            if oldest_dt is None or created_at_dt < oldest_dt:
                oldest_dt = created_at_dt

            prio = r["priority"] or "P2"
            if prio == "P0":
                p0_count += 1
            elif prio == "P1":
                p1_count += 1

            stat = r["status"]
            if stat == "waiting":
                waiting_count += 1
            elif stat == "needs_check":
                needs_check_count += 1

            wf = r["workflow_type"]
            if wf not in workflow_counts:
                workflow_counts[wf] = {"active": 0, "p1": 0, "waiting": 0, "needs_check": 0}
            workflow_counts[wf]["active"] += 1
            if prio in ("P0", "P1"):
                workflow_counts[wf]["p1"] += 1
            if stat == "waiting":
                workflow_counts[wf]["waiting"] += 1
            if stat == "needs_check":
                workflow_counts[wf]["needs_check"] += 1

            jira_keys = json.loads(r["jira_keys_json"]) if r["jira_keys_json"] else []
            dris = json.loads(r["dris_json"]) if r["dris_json"] else []

            active_incidents.append({
                "id": r["id"],
                "workflow_type": wf,
                "priority": prio,
                "status": stat,
                "waiting_on": r["waiting_on"],
                "title": r["title"],
                "jira_keys": jira_keys,
                "dris": dris,
                "permalink": r["permalink"],
                "buildkite_url": r["buildkite_url"],
                "age_hours": round(age_hours, 1),
            })

        oldest_open_hours = round((now - oldest_dt).total_seconds() / 3600.0, 1) if oldest_dt else 0.0
        by_workflow = [{"workflow_type": wf, **counts} for wf, counts in workflow_counts.items()]

        overall_status = "ok"
        if p0_count > 0 or p1_count >= 5:
            overall_status = "outage"
        elif p1_count > 0 or waiting_count >= 5:
            overall_status = "degraded"

        health_signals = []
        if include_health:
            run_query(
                cursor,
                """
                SELECT hs.*, ds.name AS source_name, ds.kind AS source_kind
                FROM health_snapshots hs
                JOIN data_sources ds ON hs.source_id = ds.id
                ORDER BY hs.bucket_at DESC
                LIMIT 10
                """,
            )
            for hs in cursor.fetchall():
                health_signals.append({
                    "source": hs["source_name"],
                    "kind": hs["source_kind"],
                    "metric_key": hs["query_id"] or "health",
                    "status": hs["status"],
                    "value": hs["numeric_value"],
                    "bucket_at": str(hs["bucket_at"]),
                })

        return {
            "generated_at": now.isoformat(),
            "data_mode": mode,
            "overall_status": overall_status,
            "freshness": freshness,
            "summary": {
                "active_total": len(active_incidents),
                "p0_count": p0_count,
                "p1_count": p1_count,
                "waiting_count": waiting_count,
                "needs_check_count": needs_check_count,
                "oldest_open_hours": oldest_open_hours,
            },
            "by_workflow": by_workflow,
            "active_incidents": active_incidents,
            "health_signals": health_signals,
        }


def get_weekly_status_payload(
    week_end_str: str = None,
    weeks: int = 8,
    workflow_filter: str = None,
    status_filter: str = None,
    start_str: str = None,
    end_str: str = None,
):
    with get_db() as conn:
        cursor = conn.cursor()
        now = datetime.datetime.now(datetime.timezone.utc)
        freshness = _fetch_freshness(cursor, now)
        mode = _data_mode(cursor)

        # Determine date bounds for weekly buckets
        if end_str:
            end_dt = _parse_dt(f"{end_str}T23:59:59+00:00", now)
        elif week_end_str:
            end_dt = _parse_dt(f"{week_end_str}T23:59:59+00:00", now)
        else:
            end_dt = now

        if start_str:
            start_dt = _parse_dt(f"{start_str}T00:00:00+00:00", end_dt - datetime.timedelta(days=7 * weeks))
        else:
            start_dt = end_dt - datetime.timedelta(days=7 * max(1, weeks))

        if start_dt > end_dt:
            start_dt, end_dt = end_dt - datetime.timedelta(days=7), end_dt

        # Build contiguous 7-day buckets ending at end_dt
        buckets = []
        cursor_end = end_dt
        while cursor_end > start_dt and len(buckets) < 52:
            bucket_start = max(start_dt, cursor_end - datetime.timedelta(days=7))
            buckets.append((bucket_start, cursor_end))
            cursor_end = bucket_start
        buckets.reverse()

        query = "SELECT * FROM incidents WHERE 1=1"
        params = []
        if workflow_filter and workflow_filter != "all":
            wf_list = [w.strip() for w in workflow_filter.split(",") if w.strip()]
            placeholders = ",".join(["?" for _ in wf_list])
            query += f" AND workflow_type IN ({placeholders})"
            params.extend(wf_list)

        query += " ORDER BY created_at DESC"
        run_query(cursor, query, params)
        all_rows = cursor.fetchall()

        filtered_rows = []
        for r in all_rows:
            if not _matches_status_filter(r["status"], status_filter):
                continue
            created_dt = _parse_dt(r["created_at"], now)
            resolved_dt = _parse_dt(r["resolved_at"], None) if r["resolved_at"] else None
            filtered_rows.append((r, created_dt, resolved_dt))

        weekly_trend_rows = []
        wf_label = workflow_filter if (workflow_filter and workflow_filter != "all") else "all"
        for b_start, b_end in buckets:
            opened_in_bucket = 0
            resolved_in_bucket = 0
            open_eow = 0
            mttr_vals = []

            for r, created_dt, resolved_dt in filtered_rows:
                if b_start <= created_dt <= b_end:
                    opened_in_bucket += 1
                    if r["status"] == "resolved" and resolved_dt is None:
                        resolved_in_bucket += 1
                if resolved_dt is not None and b_start <= resolved_dt <= b_end:
                    resolved_in_bucket += 1
                    if r["resolution_hours"] is not None:
                        mttr_vals.append(float(r["resolution_hours"]))
                if created_dt <= b_end and (resolved_dt is None or resolved_dt > b_end) and r["status"] != "resolved":
                    open_eow += 1

            mttr_p50 = round(statistics.median(mttr_vals), 1) if mttr_vals else 0.0
            weekly_trend_rows.append({
                "week_start": b_start.strftime("%Y-%m-%d"),
                "week_end": b_end.strftime("%Y-%m-%d"),
                "workflow_type": wf_label,
                "status_filter": status_filter or "all",
                "opened": opened_in_bucket,
                "resolved": resolved_in_bucket,
                "open_eow": open_eow,
                "mttr_p50_hours": mttr_p50,
            })

        # Compute per-workflow delta rows for latest 7d vs previous 7d and 30d
        latest_start = end_dt - datetime.timedelta(days=7)
        prev_start = end_dt - datetime.timedelta(days=14)
        cutoff_30d = end_dt - datetime.timedelta(days=30)

        wf_stats = {}
        for r, created_dt, _ in filtered_rows:
            wf = r["workflow_type"]
            if wf not in wf_stats:
                wf_stats[wf] = {"workflow_type": wf, "opened_7d": 0, "prev_7d": 0, "open_eow": 0, "count_30d": 0}
            if latest_start <= created_dt <= end_dt:
                wf_stats[wf]["opened_7d"] += 1
            elif prev_start <= created_dt < latest_start:
                wf_stats[wf]["prev_7d"] += 1
            if cutoff_30d <= created_dt <= end_dt:
                wf_stats[wf]["count_30d"] += 1
            if r["status"] in ACTIVE_STATUSES and created_dt <= end_dt:
                wf_stats[wf]["open_eow"] += 1

        workflow_delta_rows = []
        for entry in wf_stats.values():
            workflow_delta_rows.append({
                "workflow_type": entry["workflow_type"],
                "opened_7d": entry["opened_7d"],
                "open_eow": entry["open_eow"],
                "wow_delta": entry["opened_7d"] - entry["prev_7d"],
                "count_30d": entry["count_30d"],
            })
        workflow_delta_rows.sort(key=lambda item: (-item["opened_7d"], -item["count_30d"], item["workflow_type"]))

        # Matching incidents inside the selected window
        matching_incidents = []
        for r, created_dt, _ in filtered_rows:
            if start_dt <= created_dt <= end_dt:
                matching_incidents.append({
                    "id": r["id"],
                    "workflow_type": r["workflow_type"],
                    "priority": r["priority"] or "P2",
                    "status": r["status"],
                    "title": r["title"],
                    "jira_keys": json.loads(r["jira_keys_json"]) if r["jira_keys_json"] else [],
                    "permalink": r["permalink"],
                    "created_at": created_dt.strftime("%Y-%m-%d"),
                    "resolution_hours": r["resolution_hours"],
                })

        latest = weekly_trend_rows[-1] if weekly_trend_rows else {"opened": 0, "resolved": 0, "open_eow": 0, "mttr_p50_hours": 0.0, "week_start": start_dt.strftime("%Y-%m-%d"), "week_end": end_dt.strftime("%Y-%m-%d")}
        prev = weekly_trend_rows[-2] if len(weekly_trend_rows) >= 2 else {"opened": 0, "resolved": 0}

        total_opened = sum(row["opened"] for row in weekly_trend_rows)
        total_resolved = sum(row["resolved"] for row in weekly_trend_rows)
        all_mttr = [float(r["resolution_hours"]) for r, c_dt, _ in filtered_rows if start_dt <= c_dt <= end_dt and r["resolution_hours"] is not None]
        median_mttr = round(statistics.median(all_mttr), 1) if all_mttr else 0.0
        res_rate = round((total_resolved / total_opened) * 100.0, 1) if total_opened > 0 else 0.0

        return {
            "generated_at": now.isoformat(),
            "data_mode": mode,
            "week_start": latest["week_start"],
            "week_end": latest["week_end"],
            "filters": {
                "workflow_type": wf_label,
                "status": status_filter or "all",
                "start": start_dt.strftime("%Y-%m-%d"),
                "end": end_dt.strftime("%Y-%m-%d"),
            },
            "freshness": freshness,
            "summary": {
                "opened": total_opened,
                "opened_latest_week": latest["opened"],
                "opened_wow_delta": latest["opened"] - prev["opened"],
                "resolved": total_resolved,
                "resolved_latest_week": latest["resolved"],
                "resolved_wow_delta": latest["resolved"] - prev["resolved"],
                "open_eow": latest["open_eow"],
                "resolution_rate_pct": res_rate,
                "mttr_p50_hours": median_mttr,
            },
            "weekly_trend_rows": weekly_trend_rows,
            "workflow_delta_rows": workflow_delta_rows,
            "unresolved_highlight_rows": [inc for inc in matching_incidents if inc["status"] in ACTIVE_STATUSES][:15],
            "matching_incidents": matching_incidents[:50],
        }
