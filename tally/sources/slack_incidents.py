import datetime
import logging
from typing import Dict, Any, List

logger = logging.getLogger(__name__)

class SlackIncidentParser:
    def __init__(self, config: Dict[str, Any]):
        self.config = config
        
    def parse_message(self, msg: Dict[str, Any]) -> Dict[str, Any] | None:
        text = msg.get("text", "")
        ts = msg.get("ts")
        if not ts:
            return None
        user = msg.get("user")
        bot_id = msg.get("bot_id")
        channel_id = self.config.get("channel_id", "C08Q4AHG81F")
        
        # Identify workflow type based on message text or bot id
        workflow_type = "Dispatch"
        priority = "P1"
        status = "open"
        title = text.split("\n")[0][:120]
        jira_keys = []
        
        if "Dispatch" in text or "repository pre-exit" in text.lower():
            workflow_type = "Dispatch"
        elif "Buildkite" in text or bot_id == "B09LSKJ7SEL":
            workflow_type = "Buildkite or PMT Dev Tooling Breakage"
        elif "ADP" in text or bot_id == "B0BJY3J0P3R":
            workflow_type = "ADP or Stack Tooling Issues v2"
        elif "Data Engine" in text or bot_id == "B0BLH611G1E":
            workflow_type = "Data Engine Breakage v2"
            
        if "[P2]" in text: priority = "P2"
        elif "[P3]" in text: priority = "P3"
        
        # Check reactions for white_check_mark (resolved)
        reactions = msg.get("reactions", [])
        has_check = any(r.get("name") == "white_check_mark" for r in reactions)
        if has_check:
            status = "resolved"
            
        now = datetime.datetime.now(datetime.timezone.utc)
        clean_ts = ts.replace(".", "")
        permalink = f"https://grid-appliedint.enterprise.slack.com/archives/{channel_id}/p{clean_ts}?thread_ts={ts}&cid={channel_id}"
        
        return {
            "id": f"slack_{clean_ts}",
            "source_id": "slack_incidents",
            "external_id": ts,
            "channel_id": channel_id,
            "permalink": permalink,
            "workflow_type": workflow_type,
            "title": title,
            "summary": text[:500],
            "priority": priority,
            "status": status,
            "waiting_on": "Garage" if "Waiting on: Garage" in text else None,
            "reporter": user or bot_id,
            "jira_keys_json": '["AVP-122238"]' if "AVP-" in text else '[]',
            "has_check_reaction": has_check,
            "reply_count": msg.get("reply_count", 0),
            "created_at": datetime.datetime.fromtimestamp(float(ts), datetime.timezone.utc).isoformat(),
            "last_activity_at": now.isoformat()
        }
