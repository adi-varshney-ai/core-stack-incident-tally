def build_current_status_views(data: dict) -> dict:
    summary = data.get("summary", {})
    by_workflow = data.get("by_workflow", [])
    active_incidents = data.get("active_incidents", [])
    health_signals = data.get("health_signals", [])
    
    kpi_rows = [{
        "active_total": summary.get("active_total", 0),
        "p0_count": summary.get("p0_count", 0),
        "p1_count": summary.get("p1_count", 0),
        "waiting_count": summary.get("waiting_count", 0),
        "needs_check_count": summary.get("needs_check_count", 0),
        "overall_status": data.get("overall_status", "ok")
    }]
    
    workflow_summary_rows = []
    for wf in by_workflow:
        workflow_summary_rows.append({
            "workflow_type": wf.get("workflow_type"),
            "active": wf.get("active", 0),
            "p1": wf.get("p1", 0),
            "waiting": wf.get("waiting", 0),
            "needs_check": wf.get("needs_check", 0)
        })
        
    active_incident_rows = []
    for inc in active_incidents:
        active_incident_rows.append({
            "id": inc.get("id"),
            "workflow_type": inc.get("workflow_type"),
            "priority": inc.get("priority"),
            "status": inc.get("status"),
            "waiting_on": inc.get("waiting_on"),
            "title": inc.get("title"),
            "jira_keys": ", ".join(inc.get("jira_keys", [])),
            "age_hours": inc.get("age_hours"),
            "permalink": inc.get("permalink")
        })
        
    health_signal_rows = []
    for sig in health_signals:
        health_signal_rows.append({
            "source": sig.get("source"),
            "metric_key": sig.get("metric_key"),
            "status": sig.get("status"),
            "value": sig.get("value")
        })
        
    return {
        "kpi_rows": kpi_rows,
        "workflow_summary_rows": workflow_summary_rows,
        "active_incident_rows": active_incident_rows,
        "health_signal_rows": health_signal_rows
    }

def build_weekly_status_views(data: dict) -> dict:
    summary = data.get("summary", {})
    trend = data.get("weekly_trend_rows", [])
    deltas = data.get("workflow_delta_rows", [])
    
    kpi_rows = [{
        "week_end": data.get("week_end"),
        "opened": summary.get("opened", 0),
        "opened_wow_delta": summary.get("opened_wow_delta", 0),
        "resolved": summary.get("resolved", 0),
        "resolved_wow_delta": summary.get("resolved_wow_delta", 0),
        "open_eow": summary.get("open_eow", 0),
        "resolution_rate_pct": summary.get("resolution_rate_pct", 0.0),
        "mttr_p50_hours": summary.get("mttr_p50_hours", 0.0)
    }]
    
    weekly_trend_rows = []
    for t in trend:
        weekly_trend_rows.append({
            "week_end": t.get("week_end"),
            "workflow_type": t.get("workflow_type", "all"),
            "opened": t.get("opened", 0),
            "resolved": t.get("resolved", 0),
            "open_eow": t.get("open_eow", 0),
            "mttr_p50_hours": t.get("mttr_p50_hours", 0.0)
        })
        
    workflow_delta_rows = []
    for d in deltas:
        workflow_delta_rows.append({
            "workflow_type": d.get("workflow_type"),
            "opened_7d": d.get("opened_7d", 0),
            "open_eow": d.get("open_eow", 0),
            "wow_delta": d.get("wow_delta", 0),
            "count_30d": d.get("count_30d", 0)
        })
        
    return {
        "kpi_rows": kpi_rows,
        "weekly_trend_rows": weekly_trend_rows,
        "workflow_delta_rows": workflow_delta_rows,
        "unresolved_highlight_rows": data.get("unresolved_highlight_rows", [])
    }
