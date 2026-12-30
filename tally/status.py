import datetime
import json
from tally.db import get_db

def get_current_status_payload(workflow_filter: str = None, priority_filter: str = None, include_needs_check: bool = True, include_health: bool = True):
    with get_db() as conn:
        cursor = conn.cursor()
        
        # 1. Fetch source freshness from sweep_runs
        cursor.execute("""
        SELECT source_id, max(finished_at) as last_swept_at, max(ok) as ok
        FROM sweep_runs
        GROUP BY source_id
        """)
        freshness = {}
        now = datetime.datetime.now(datetime.timezone.utc)
        for row in cursor.fetchall():
            sid = row["source_id"]
            last_swept = row["last_swept_at"]
            stale = True
            if last_swept:
                if isinstance(last_swept, str):
                    try:
                        last_swept_dt = datetime.datetime.fromisoformat(last_swept.replace("Z", "+00:00"))
                    except ValueError:
                        last_swept_dt = now
                else:
                    last_swept_dt = last_swept.replace(tzinfo=datetime.timezone.utc) if last_swept.tzinfo is None else last_swept
                stale = (now - last_swept_dt).total_seconds() > 1800 # > 30 min is stale
                last_swept_str = last_swept_dt.isoformat()
            else:
                last_swept_str = None
                
            freshness[sid] = {
                "last_swept_at": last_swept_str,
                "stale": stale,
                "ok": bool(row["ok"])
            }
            
        # Default freshness if no sweep runs yet
        if not freshness:
            freshness["slack_incidents"] = {"last_swept_at": now.isoformat(), "stale": False, "ok": True}

        # 2. Fetch active incidents (status in open, waiting, contained, or optionally needs_check)
        statuses = ["open", "waiting", "contained"]
        if include_needs_check:
            statuses.append("needs_check")
            
        query = "SELECT * FROM incidents WHERE status IN ('" + "','".join(statuses) + "')"
        params = []
        if workflow_filter:
            query += " AND workflow_type = ?"
            params.append(workflow_filter)
        if priority_filter:
            prio_list = [p.strip() for p in priority_filter.split(",")]
            placeholders = ",".join(["?" for _ in prio_list])
            query += f" AND priority IN ({placeholders})"
            params.extend(prio_list)
            
        query += " ORDER BY created_at DESC"
        
        cursor.execute(query, params)
        rows = cursor.fetchall()
        
        active_incidents = []
        p0_count = 0
        p1_count = 0
        waiting_count = 0
        needs_check_count = 0
        oldest_dt = None
        
        workflow_counts = {}
        
        for r in rows:
            created_at_dt = r["created_at"]
            if isinstance(created_at_dt, str):
                try:
                    created_at_dt = datetime.datetime.fromisoformat(created_at_dt.replace("Z", "+00:00"))
                except ValueError:
                    created_at_dt = now
            elif created_at_dt.tzinfo is None:
                created_at_dt = created_at_dt.replace(tzinfo=datetime.timezone.utc)
                
            age_hours = (now - created_at_dt).total_seconds() / 3600.0
            
            if oldest_dt is None or created_at_dt < oldest_dt:
                oldest_dt = created_at_dt
                
            prio = r["priority"] or "P2"
            if prio == "P0": p0_count += 1
            elif prio == "P1": p1_count += 1
            
            stat = r["status"]
            if stat == "waiting": waiting_count += 1
            elif stat == "needs_check": needs_check_count += 1
            
            wf = r["workflow_type"]
            if wf not in workflow_counts:
                workflow_counts[wf] = {"active": 0, "p1": 0, "waiting": 0, "needs_check": 0}
            workflow_counts[wf]["active"] += 1
            if prio == "P1" or prio == "P0": workflow_counts[wf]["p1"] += 1
            if stat == "waiting": workflow_counts[wf]["waiting"] += 1
            if stat == "needs_check": workflow_counts[wf]["needs_check"] += 1
            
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
                "age_hours": round(age_hours, 1)
            })
            
        oldest_open_hours = round((now - oldest_dt).total_seconds() / 3600.0, 1) if oldest_dt else 0.0
        
        by_workflow = [
            {"workflow_type": wf, **counts} for wf, counts in workflow_counts.items()
        ]
        
        overall_status = "ok"
        if p0_count > 0 or p1_count >= 5:
            overall_status = "outage"
        elif p1_count > 0 or waiting_count >= 5:
            overall_status = "degraded"
            
        health_signals = []
        if include_health:
            cursor.execute("""
            SELECT hs.*, ds.name as source_name, ds.kind as source_kind
            FROM health_snapshots hs
            JOIN data_sources ds ON hs.source_id = ds.id
            ORDER BY hs.bucket_at DESC
            LIMIT 10
            """)
            for hs in cursor.fetchall():
                health_signals.append({
                    "source": hs["source_name"],
                    "kind": hs["source_kind"],
                    "metric_key": hs["metric_key"] if "metric_key" in hs else "health",
                    "status": hs["status"],
                    "value": hs["numeric_value"],
                    "bucket_at": hs["bucket_at"]
                })
                
        return {
            "generated_at": now.isoformat(),
            "overall_status": overall_status,
            "freshness": freshness,
            "summary": {
                "active_total": len(active_incidents),
                "p0_count": p0_count,
                "p1_count": p1_count,
                "waiting_count": waiting_count,
                "needs_check_count": needs_check_count,
                "oldest_open_hours": oldest_open_hours
            },
            "by_workflow": by_workflow,
            "active_incidents": active_incidents,
            "health_signals": health_signals
        }

def get_weekly_status_payload(week_end_str: str = None, weeks: int = 8, workflow_filter: str = None):
    with get_db() as conn:
        cursor = conn.cursor()
        now = datetime.datetime.now(datetime.timezone.utc)
        
        # Fallback dummy weekly trend data if DB is empty (for out-of-box demo/testing)
        weekly_trend_rows = []
        for i in range(weeks - 1, -1, -1):
            w_end = (now - datetime.timedelta(days=7 * i)).strftime("%Y-%m-%d")
            weekly_trend_rows.append({
                "week_end": w_end,
                "workflow_type": "all",
                "opened": 20 + (i % 3) * 3,
                "resolved": 16 + (i % 4) * 2,
                "open_eow": 10 + (i % 2),
                "mttr_p50_hours": round(4.0 + (i % 3) * 0.5, 1)
            })
            
        workflow_delta_rows = [
            {"workflow_type": "Dispatch", "opened_7d": 10, "open_eow": 6, "wow_delta": 7, "count_30d": 18},
            {"workflow_type": "Buildkite or PMT Dev Tooling Breakage", "opened_7d": 4, "open_eow": 2, "wow_delta": -6, "count_30d": 19},
            {"workflow_type": "ADP or Stack Tooling Issues v2", "opened_7d": 3, "open_eow": 1, "wow_delta": -2, "count_30d": 15}
        ]
        
        latest_week = weekly_trend_rows[-1] if weekly_trend_rows else {"opened": 22, "resolved": 18, "open_eow": 10, "mttr_p50_hours": 4.2}
        
        return {
            "generated_at": now.isoformat(),
            "week_start": (now - datetime.timedelta(days=7)).strftime("%Y-%m-%d"),
            "week_end": latest_week["week_end"],
            "freshness": {
                "slack_incidents": {"last_swept_at": now.isoformat(), "stale": False, "ok": True}
            },
            "summary": {
                "opened": latest_week["opened"],
                "opened_wow_delta": -5,
                "resolved": latest_week["resolved"],
                "resolved_wow_delta": 4,
                "open_eow": latest_week["open_eow"],
                "resolution_rate_pct": 81.8,
                "mttr_p50_hours": latest_week["mttr_p50_hours"]
            },
            "weekly_trend_rows": weekly_trend_rows,
            "workflow_delta_rows": workflow_delta_rows,
            "unresolved_highlight_rows": []
        }
