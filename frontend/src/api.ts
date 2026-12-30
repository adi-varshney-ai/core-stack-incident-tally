export interface WeeklyQueryParams {
  workflow_type?: string;
  status?: string;
  start?: string;
  end?: string;
  weeks?: number;
}

export async function fetchCurrentStatus(params?: { workflow_type?: string; priority?: string }) {
  const qs = new URLSearchParams({ include_views: "1" });
  if (params?.workflow_type && params.workflow_type !== "all") qs.set("workflow_type", params.workflow_type);
  if (params?.priority && params.priority !== "all") qs.set("priority", params.priority);
  const res = await fetch(`/api/status/current?${qs.toString()}`);
  if (!res.ok) throw new Error("Failed to fetch current status");
  return res.json();
}

export async function fetchWeeklyStatus(params?: WeeklyQueryParams) {
  const qs = new URLSearchParams({ include_views: "1" });
  if (params?.workflow_type && params.workflow_type !== "all") qs.set("workflow_type", params.workflow_type);
  if (params?.status && params.status !== "all") qs.set("status", params.status);
  if (params?.start) qs.set("start", params.start);
  if (params?.end) qs.set("end", params.end);
  if (params?.weeks) qs.set("weeks", String(params.weeks));
  const res = await fetch(`/api/status/weekly?${qs.toString()}`);
  if (!res.ok) throw new Error("Failed to fetch weekly status");
  return res.json();
}

export async function fetchIncidents() {
  const res = await fetch("/api/incidents?include_views=1");
  if (!res.ok) throw new Error("Failed to fetch incidents");
  return res.json();
}

export async function fetchWorkflows() {
  const res = await fetch("/api/workflows");
  if (!res.ok) throw new Error("Failed to fetch workflows");
  return res.json();
}

export async function fetchHealthSignals() {
  const res = await fetch("/api/health-signals?include_views=1");
  if (!res.ok) throw new Error("Failed to fetch health signals");
  return res.json();
}

export async function fetchHealth() {
  const res = await fetch("/api/health");
  if (!res.ok) throw new Error("Failed to fetch health");
  return res.json();
}
