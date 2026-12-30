import json
import logging
from typing import Dict, Any
from tally.db import get_db, run_query
from tally.status import get_current_status_payload
from tally.digest import get_slack_token
import requests

logger = logging.getLogger(__name__)

def handle_slack_event(payload: Dict[str, Any]) -> Dict[str, Any]:
    event_type = payload.get("type")
    
    # 1. URL verification handshake for Slack Event Subscriptions
    if event_type == "url_verification":
        return {"challenge": payload.get("challenge")}
        
    if event_type != "event_callback":
        return {"ok": True}
        
    event = payload.get("event", {})
    sub_type = event.get("type")
    
    # 2. Reaction Added (e.g. white_check_mark resolution)
    if sub_type == "reaction_added":
        reaction = event.get("reaction")
        item = event.get("item", {})
        item_ts = item.get("ts")
        if reaction == "white_check_mark" and item_ts:
            with get_db() as conn:
                cursor = conn.cursor()
                run_query(
                    cursor,
                    "UPDATE incidents SET status = 'resolved', has_check_reaction = TRUE, resolved_at = ? WHERE external_id = ?",
                    (event.get("event_ts"), item_ts)
                )
                conn.commit()
            logger.info("Marked incident %s resolved via :white_check_mark: reaction", item_ts)

    # 3. App Mention (reply with current status summary)
    elif sub_type == "app_mention":
        channel = event.get("channel")
        thread_ts = event.get("thread_ts") or event.get("ts")
        token = get_slack_token()
        if token and channel:
            status_data = get_current_status_payload()
            summary = status_data.get("summary", {})
            reply_text = (
                f"*Core Stack Incident Status Snapshot*\n"
                f"• *Overall:* `{status_data.get('overall_status', 'ok').upper()}`\n"
                f"• *Active Incidents:* {summary.get('active_total', 0)} ({summary.get('p1_count', 0)} P1 · {summary.get('waiting_count', 0)} Waiting · {summary.get('needs_check_count', 0)} Needs Check)\n"
                f"• *Dashboard:* https://core-stack-incident-tally.applied.ondana.ai/#status"
            )
            try:
                requests.post(
                    "https://slack.com/api/chat.postMessage",
                    headers={"Authorization": f"Bearer {token}"},
                    json={"channel": channel, "thread_ts": thread_ts, "text": reply_text},
                    timeout=5
                )
            except Exception as e:
                logger.error("Failed to post app_mention reply: %s", e)
                
    return {"ok": True}
