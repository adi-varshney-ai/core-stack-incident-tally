export async function fetchCurrentStatus() {
  const res = await fetch("/api/status/current?include_views=1");
  if (!res.ok) throw new Error("Failed to fetch current status");
  return res.json();
}

export async function fetchWeeklyStatus() {
  const res = await fetch("/api/status/weekly?include_views=1");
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
