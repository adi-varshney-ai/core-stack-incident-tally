import io
import os
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import requests
from tally.status import get_weekly_status_payload

def get_slack_token() -> str | None:
    return os.environ.get("SLACK_BOT_TOKEN") or os.environ.get("SECRET_SLACK_BOT_TOKEN")

def generate_weekly_chart_png() -> bytes:
    payload = get_weekly_status_payload()
    trend = payload.get("weekly_trend_rows", [])
    
    weeks = [t["week_end"][-5:] for t in trend]
    opened = [t["opened"] for t in trend]
    resolved = [t["resolved"] for t in trend]
    
    fig, ax = plt.subplots(figsize=(7, 3.5), dpi=150)
    x = range(len(weeks))
    
    width = 0.35
    ax.bar([i - width/2 for i in x], opened, width, label='Opened', color='#e06c75')
    ax.bar([i + width/2 for i in x], resolved, width, label='Resolved', color='#98c379')
    
    ax.set_title("Core Stack Incidents: Weekly Opened vs Resolved", fontsize=11, fontweight='bold', pad=10)
    ax.set_xticks(list(x))
    ax.set_xticklabels(weeks, fontsize=9)
    ax.legend(loc='upper left', fontsize=9)
    ax.grid(axis='y', linestyle='--', alpha=0.5)
    
    plt.tight_layout()
    buf = io.BytesIO()
    plt.savefig(buf, format='png')
    plt.close(fig)
    buf.seek(0)
    return buf.getvalue()

def post_weekly_summary_to_slack(channel_id: str, dry_run: bool = True) -> dict:
    payload = get_weekly_status_payload()
    summary = payload.get("summary", {})
    
    msg = (
        f"*Core Stack Incident Health — Week of {payload.get('week_start')} – {payload.get('week_end')}*\n"
        f"• *{summary.get('opened')} opened* ({summary.get('opened_wow_delta')} WoW)\n"
        f"• *{summary.get('resolved')} resolved* (+{summary.get('resolved_wow_delta')} WoW)\n"
        f"• *{summary.get('open_eow')} open EOW* · *MTTR {summary.get('mttr_p50_hours')}h*\n\n"
        f"_Ask D4PAI / Paseo:_ `Show open P1/P2 Dispatch incidents via getCurrentStatus`"
    )
    
    if dry_run:
        return {"dry_run": True, "channel_id": channel_id, "message": msg}
        
    token = get_slack_token()
    if not token:
        raise ValueError("Missing SLACK_BOT_TOKEN or SECRET_SLACK_BOT_TOKEN for posting weekly digest")
        
    chart_bytes = generate_weekly_chart_png()
    files = {"file": ("weekly_incidents.png", chart_bytes, "image/png")}
    data = {"channels": channel_id, "initial_comment": msg}
    resp = requests.post("https://slack.com/api/files.upload", headers={"Authorization": f"Bearer {token}"}, data=data, files=files)
    return resp.json()
