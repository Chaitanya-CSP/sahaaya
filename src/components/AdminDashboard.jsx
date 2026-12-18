import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";

const ADMIN_TABS = [
  { id: "overview", label: "Overview" },
  { id: "responders", label: "Responders" },
  { id: "users", label: "Users" },
  { id: "audit", label: "Audit logs" },
];

const ROLE_OPTIONS = ["citizen", "responder", "admin"];

function formatTimestamp(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString();
}

function formatDuration(ms) {
  if (!Number.isFinite(ms) || ms < 0) return "Not enough data yet";
  const totalSeconds = Math.round(ms / 1000);
  if (totalSeconds < 60) return `${totalSeconds} sec`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes < 60) return `${minutes} min ${seconds} sec`;
  const hours = Math.floor(minutes / 60);
  const remMinutes = minutes % 60;
  return `${hours} hr ${remMinutes} min`;
}

function formatDetails(details) {
  if (!details || typeof details !== "object") return "—";
  const parts = [];
  if (details.previous_status && details.new_status) {
    parts.push(`${details.previous_status} → ${details.new_status}`);
  } else if (details.status) {
    parts.push(`status: ${details.status}`);
  }
  if (details.previous_role && details.new_role) {
    parts.push(`role: ${details.previous_role} → ${details.new_role}`);
  }
  if (
    details.previous_verified !== undefined &&
    details.new_verified !== undefined
  ) {
    parts.push(
      `verified: ${details.previous_verified ? "yes" : "no"} → ${details.new_verified ? "yes" : "no"}`
    );
  } else if (details.verified !== undefined) {
    parts.push(`verified: ${details.verified ? "yes" : "no"}`);
  }
  if (details.source) parts.push(`source: ${details.source}`);
  if (details.priority) parts.push(`priority: ${details.priority}`);
  return parts.length > 0 ? parts.join(" · ") : JSON.stringify(details);
}

function hasCoordinates(incident) {
  return (
    incident &&
    incident.latitude !== null &&
    incident.latitude !== undefined &&
    incident.longitude !== null &&
    incident.longitude !== undefined
  );
}

function AdminDashboard({
  user,
  profile,
  onSwitchToCitizen,
  onSwitchToResponder,
  onLogout,
}) {
  const [activeTab, setActiveTab] = useState("overview");
  const [loading, setLoading] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);
  const [error, setError] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const [actionError, setActionError] = useState("");
  const [savingId, setSavingId] = useState(null);

  const [profiles, setProfiles] = useState([]);
  const [responders, setResponders] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [incidentUpdates, setIncidentUpdates] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);

  const [dbHealth, setDbHealth] = useState({
    status: "checking",
    latencyMs: null,
  });
  const [auditHealth, setAuditHealth] = useState("checking");
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );

  // Add responder form
  const [newResponderUserId, setNewResponderUserId] = useState("");
  const [newResponderOrg, setNewResponderOrg] = useState(
    "SAHAAYA Pilot Response Team"
  );
  const [newResponderPhone, setNewResponderPhone] = useState("");
  const [newResponderVerified, setNewResponderVerified] = useState(true);

  // Incident filter inside overview
  const [incidentStatusFilter, setIncidentStatusFilter] = useState("all");
  const [incidentSearch, setIncidentSearch] = useState("");

  useEffect(() => {
    function handleOnline() {
      setIsOnline(true);
    }
    function handleOffline() {
      setIsOnline(false);
    }
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  useEffect(() => {
    let active = true;

    async function loadAdminData() {
      setLoading(true);
      setError("");
      setActionError("");

      const startedAt = performance.now();

      const [profilesRes, respondersRes, incidentsRes, updatesRes, auditRes] =
        await Promise.all([
          supabase
            .from("profiles")
            .select("id, full_name, email, phone, role, created_at")
            .order("created_at", { ascending: false }),
          supabase
            .from("responders")
            .select(
              "id, user_id, name, phone, organization, availability, verified, created_at"
            )
            .order("created_at", { ascending: false }),
          supabase
            .from("incidents")
            .select(
              "id, user_id, status, source, priority, latitude, longitude, location_accuracy, description, created_at, updated_at"
            )
            .order("created_at", { ascending: false })
            .limit(200),
          supabase
            .from("incident_updates")
            .select("id, incident_id, new_status, created_at")
            .in("new_status", ["acknowledged", "resolved"])
            .order("created_at", { ascending: true })
            .limit(500),
          supabase
            .from("audit_logs")
            .select(
              "id, actor_id, action, entity_type, entity_id, details, created_at"
            )
            .order("created_at", { ascending: false })
            .limit(100),
        ]);

      if (!active) return;

      const latencyMs = Math.round(performance.now() - startedAt);
      const hasPrimaryError =
        profilesRes.error || respondersRes.error || incidentsRes.error;

      if (hasPrimaryError) {
        setDbHealth({ status: "error", latencyMs });
        setError(
          profilesRes.error?.message ||
            respondersRes.error?.message ||
            incidentsRes.error?.message ||
            "Unable to load administration data."
        );
      } else {
        setDbHealth({ status: "healthy", latencyMs });
        setProfiles(profilesRes.data || []);
        setResponders(respondersRes.data || []);
        setIncidents(incidentsRes.data || []);
        setIncidentUpdates(updatesRes.data || []);
      }

      if (auditRes.error) {
        setAuditHealth("error");
      } else {
        setAuditHealth("healthy");
        setAuditLogs(auditRes.data || []);
      }

      setLoading(false);
    }

    loadAdminData();

    return () => {
      active = false;
    };
  }, [refreshTick]);

  const stats = useMemo(() => {
    const totalCitizens = profiles.filter((p) => p.role === "citizen").length;
    const totalIncidents = incidents.length;
    const pendingIncidents = incidents.filter(
      (i) => i.status === "pending"
    ).length;
    const acknowledgedIncidents = incidents.filter(
      (i) => i.status === "acknowledged"
    ).length;
    const resolvedIncidents = incidents.filter(
      (i) => i.status === "resolved"
    ).length;
    const verifiedResponders = responders.filter((r) => r.verified).length;
    const availableResponders = responders.filter(
      (r) => r.verified && r.availability === "available"
    ).length;

    const gpsCapturedCount = incidents.filter(hasCoordinates).length;
    const gpsRate =
      totalIncidents > 0
        ? Math.round((gpsCapturedCount / totalIncidents) * 100)
        : null;

    const incidentCreatedMap = new Map();
    incidents.forEach((inc) => {
      const time = new Date(inc.created_at).getTime();
      if (Number.isFinite(time)) incidentCreatedMap.set(inc.id, time);
    });

    const firstAckMs = new Map();
    const firstResolvedMs = new Map();

    incidentUpdates.forEach((upd) => {
      const createdMs = incidentCreatedMap.get(upd.incident_id);
      const updMs = new Date(upd.created_at).getTime();
      if (!Number.isFinite(createdMs) || !Number.isFinite(updMs)) return;
      const diff = updMs - createdMs;
      if (diff < 0) return;

      if (upd.new_status === "acknowledged" && !firstAckMs.has(upd.incident_id)) {
        firstAckMs.set(upd.incident_id, diff);
      }
      if (
        upd.new_status === "resolved" &&
        !firstResolvedMs.has(upd.incident_id)
      ) {
        firstResolvedMs.set(upd.incident_id, diff);
      }
    });

    const ackValues = Array.from(firstAckMs.values());
    const avgAckMs =
      ackValues.length > 0
        ? ackValues.reduce((sum, v) => sum + v, 0) / ackValues.length
        : null;

    const resValues = Array.from(firstResolvedMs.values());
    const avgResolvedMs =
      resValues.length > 0
        ? resValues.reduce((sum, v) => sum + v, 0) / resValues.length
        : null;

    return {
      totalCitizens,
      totalIncidents,
      pendingIncidents,
      acknowledgedIncidents,
      resolvedIncidents,
      verifiedResponders,
      availableResponders,
      gpsCapturedCount,
      gpsRate,
      avgAckMs,
      ackSampleCount: ackValues.length,
      avgResolvedMs,
      resSampleCount: resValues.length,
    };
  }, [profiles, responders, incidents, incidentUpdates]);

  const usersWithoutResponder = useMemo(() => {
    const existingIds = new Set(responders.map((r) => r.user_id));
    return profiles.filter((p) => !existingIds.has(p.id));
  }, [profiles, responders]);

  const profileMap = useMemo(() => {
    const map = new Map();
    profiles.forEach((p) => map.set(p.id, p));
    return map;
  }, [profiles]);

  const filteredIncidents = useMemo(() => {
    const q = incidentSearch.trim().toLowerCase();
    return incidents.filter((inc) => {
      if (
        incidentStatusFilter !== "all" &&
        inc.status !== incidentStatusFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        String(inc.id || "").toLowerCase().includes(q) ||
        String(inc.description || "").toLowerCase().includes(q) ||
        String(inc.source || "").toLowerCase().includes(q)
      );
    });
  }, [incidents, incidentStatusFilter, incidentSearch]);

  async function changeUserRole(targetProfile, newRole) {
    if (!targetProfile || targetProfile.role === newRole) return;

    if (targetProfile.id === user.id && newRole !== "admin") {
      setActionError(
        "Safety guard: you cannot remove your own admin role from this screen."
      );
      return;
    }

    const confirmed = window.confirm(
      `Change role for ${targetProfile.email || targetProfile.full_name || "this user"} from "${targetProfile.role}" to "${newRole}"?`
    );
    if (!confirmed) return;

    setSavingId(targetProfile.id);
    setActionError("");
    setActionMessage("");

    const { error: updateError } = await supabase
      .from("profiles")
      .update({ role: newRole })
      .eq("id", targetProfile.id);

    setSavingId(null);

    if (updateError) {
      setActionError("Unable to change role: " + updateError.message);
      return;
    }

    setActionMessage(
      `Role updated to "${newRole}" for ${targetProfile.email || targetProfile.full_name}.`
    );
    setRefreshTick((t) => t + 1);
  }

  async function toggleResponderVerification(responder) {
    const nextVerified = !responder.verified;
    const confirmed = window.confirm(
      `${nextVerified ? "Verify" : "Revoke verification for"} ${responder.name}?`
    );
    if (!confirmed) return;

    setSavingId(responder.id);
    setActionError("");
    setActionMessage("");

    const { error: updateError } = await supabase
      .from("responders")
      .update({ verified: nextVerified })
      .eq("id", responder.id);

    setSavingId(null);

    if (updateError) {
      setActionError(
        "Unable to update responder verification: " + updateError.message
      );
      return;
    }

    setActionMessage(
      `${responder.name} is now ${nextVerified ? "verified" : "unverified"}.`
    );
    setRefreshTick((t) => t + 1);
  }

  async function addResponder(event) {
    event.preventDefault();
    if (!newResponderUserId) return;

    const targetUser = profileMap.get(newResponderUserId);
    if (!targetUser) return;

    setSavingId("new-responder");
    setActionError("");
    setActionMessage("");

    const { error: insertError } = await supabase.from("responders").insert({
      user_id: targetUser.id,
      name: targetUser.full_name || targetUser.email || "Responder",
      organization: newResponderOrg.trim() || "SAHAAYA Pilot Response Team",
      phone: newResponderPhone.trim() || null,
      availability: "offline",
      verified: newResponderVerified,
    });

    if (insertError) {
      setSavingId(null);
      setActionError("Unable to add responder record: " + insertError.message);
      return;
    }

    if (targetUser.role === "citizen") {
      await supabase
        .from("profiles")
        .update({ role: "responder" })
        .eq("id", targetUser.id);
    }

    setSavingId(null);
    setNewResponderUserId("");
    setNewResponderPhone("");
    setActionMessage(
      `Responder record created for ${targetUser.email || targetUser.full_name}.`
    );
    setRefreshTick((t) => t + 1);
  }

  return (
    <main className="app responder-app">
      <header className="topbar">
        <a className="brand" href="#">
          <span className="brand-mark">S</span>
          <span>SAHAAYA</span>
        </a>
        <div className="account-area admin-topbar-actions">
          <span className="top-label">ADMIN CONSOLE</span>
          <button
            type="button"
            className="logout-button secondary-nav-button"
            onClick={onSwitchToResponder}
          >
            Responder console
          </button>
          <button
            type="button"
            className="logout-button secondary-nav-button"
            onClick={onSwitchToCitizen}
          >
            Citizen view
          </button>
          <button type="button" className="logout-button" onClick={onLogout}>
            Log out
          </button>
        </div>
      </header>

      <section className="responder-hero">
        <div>
          <p className="auth-eyebrow">PLATFORM ADMINISTRATION</p>
          <h1 className="responder-title">Admin Dashboard</h1>
          <p className="responder-subtitle">
            Manage verified responders, user roles, incident monitoring, and
            append-only audit logs. Signed in as{" "}
            <strong>{profile?.full_name || user.email}</strong>.
          </p>
        </div>

        <div className="responder-profile-box">
          <div className="responder-profile-top">
            <strong>System health</strong>
            <button
              type="button"
              className="text-button"
              onClick={() => setRefreshTick((t) => t + 1)}
              disabled={loading}
            >
              {loading ? "Checking..." : "Refresh"}
            </button>
          </div>
          <ul className="health-list">
            <li>
              <span>Browser network</span>
              <span className={`realtime-pill ${isOnline ? "live" : "error"}`}>
                {isOnline ? "Online" : "Offline"}
              </span>
            </li>
            <li>
              <span>Supabase database</span>
              <span
                className={`realtime-pill ${
                  dbHealth.status === "healthy"
                    ? "live"
                    : dbHealth.status === "error"
                      ? "error"
                      : ""
                }`}
              >
                {dbHealth.status === "healthy"
                  ? `OK (${dbHealth.latencyMs} ms)`
                  : dbHealth.status === "error"
                    ? "Error"
                    : "Checking..."}
              </span>
            </li>
            <li>
              <span>Audit log table</span>
              <span
                className={`realtime-pill ${
                  auditHealth === "healthy"
                    ? "live"
                    : auditHealth === "error"
                      ? "error"
                      : ""
                }`}
              >
                {auditHealth === "healthy"
                  ? "Active"
                  : auditHealth === "error"
                    ? "Error"
                    : "Checking..."}
              </span>
            </li>
          </ul>
        </div>
      </section>

      <nav className="admin-tabs" aria-label="Admin sections">
        {ADMIN_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`admin-tab ${activeTab === tab.id ? "active" : ""}`}
            onClick={() => {
              setActiveTab(tab.id);
              setActionError("");
              setActionMessage("");
            }}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {error && (
        <p className="auth-error status-alert" role="alert">
          {error}
        </p>
      )}
      {actionError && (
        <p className="auth-error status-alert" role="alert">
          {actionError}
        </p>
      )}
      {actionMessage && (
        <p className="auth-success status-alert" role="status">
          {actionMessage}
        </p>
      )}

      {activeTab === "overview" && (
        <>
          <section className="admin-stats-grid" aria-label="Platform totals">
            <div className="stat-tile">
              <span>Registered citizens</span>
              <strong>{stats.totalCitizens}</strong>
            </div>
            <div className="stat-tile">
              <span>Total incidents</span>
              <strong>{stats.totalIncidents}</strong>
            </div>
            <div className="stat-tile pending">
              <span>Pending</span>
              <strong>{stats.pendingIncidents}</strong>
            </div>
            <div className="stat-tile active">
              <span>Acknowledged</span>
              <strong>{stats.acknowledgedIncidents}</strong>
            </div>
            <div className="stat-tile resolved">
              <span>Resolved</span>
              <strong>{stats.resolvedIncidents}</strong>
            </div>
          </section>

          <section className="admin-analytics-grid">
            <div className="admin-panel">
              <h2>Operational analytics (live database)</h2>
              <div className="analytics-rows">
                <div className="analytics-row">
                  <span>GPS acquisition rate</span>
                  <strong>
                    {stats.gpsRate !== null
                      ? `${stats.gpsRate}% (${stats.gpsCapturedCount}/${stats.totalIncidents})`
                      : "No incidents yet"}
                  </strong>
                </div>
                <div className="analytics-row">
                  <span>Avg. acknowledgement time</span>
                  <strong>
                    {stats.avgAckMs !== null
                      ? `${formatDuration(stats.avgAckMs)} (n=${stats.ackSampleCount})`
                      : "Not enough data yet"}
                  </strong>
                </div>
                <div className="analytics-row">
                  <span>Avg. resolution time</span>
                  <strong>
                    {stats.avgResolvedMs !== null
                      ? `${formatDuration(stats.avgResolvedMs)} (n=${stats.resSampleCount})`
                      : "Not enough data yet"}
                  </strong>
                </div>
                <div className="analytics-row">
                  <span>Verified responders</span>
                  <strong>
                    {stats.verifiedResponders} ({stats.availableResponders}{" "}
                    available)
                  </strong>
                </div>
              </div>
              <p className="map-caption">
                Calculated strictly from current demo database records. No
                simulated or projected impact claims are shown.
              </p>
            </div>
          </section>

          <section className="admin-panel">
            <div className="history-header">
              <div>
                <h2>Incident monitoring</h2>
                <p>Latest 200 incidents across the platform.</p>
              </div>
              <button
                type="button"
                className="text-button"
                onClick={onSwitchToResponder}
              >
                Open Responder console →
              </button>
            </div>

            <div className="admin-filter-row">
              <input
                type="search"
                placeholder="Search by ref ID, description, or source..."
                value={incidentSearch}
                onChange={(e) => setIncidentSearch(e.target.value)}
              />
              <select
                value={incidentStatusFilter}
                onChange={(e) => setIncidentStatusFilter(e.target.value)}
              >
                <option value="all">All statuses</option>
                <option value="pending">pending</option>
                <option value="acknowledged">acknowledged</option>
                <option value="assigned">assigned</option>
                <option value="in_progress">in progress</option>
                <option value="resolved">resolved</option>
                <option value="cancelled">cancelled</option>
              </select>
            </div>

            {filteredIncidents.length === 0 ? (
              <p className="history-message">No incidents match your filter.</p>
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Ref</th>
                      <th>Status</th>
                      <th>Priority</th>
                      <th>Source</th>
                      <th>GPS</th>
                      <th>Created</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredIncidents.map((inc) => (
                      <tr key={inc.id}>
                        <td>
                          <strong>{String(inc.id).slice(0, 8)}</strong>
                        </td>
                        <td>
                          <span
                            className={`status-badge ${String(inc.status || "pending").toLowerCase()}`}
                          >
                            {String(inc.status || "pending").replace(/_/g, " ")}
                          </span>
                        </td>
                        <td>
                          <span
                            className={`priority-badge ${String(inc.priority || "high").toLowerCase()}`}
                          >
                            {inc.priority || "high"}
                          </span>
                        </td>
                        <td>{inc.source || "manual"}</td>
                        <td>
                          {hasCoordinates(inc) ? "Captured" : "Not captured"}
                        </td>
                        <td>{formatTimestamp(inc.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {activeTab === "responders" && (
        <section className="admin-panel">
          <h2>Responder management</h2>
          <p className="history-message">
            Only verified responders with profile role &quot;responder&quot; can
            access citizen incidents.
          </p>

          {usersWithoutResponder.length > 0 && (
            <form className="admin-add-form" onSubmit={addResponder}>
              <h3>Add responder record for existing user</h3>
              <div className="admin-add-grid">
                <select
                  value={newResponderUserId}
                  onChange={(e) => setNewResponderUserId(e.target.value)}
                  required
                >
                  <option value="">Select user account...</option>
                  {usersWithoutResponder.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.full_name || "Unnamed"} ({u.email || u.id.slice(0, 8)})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  placeholder="Organization"
                  value={newResponderOrg}
                  onChange={(e) => setNewResponderOrg(e.target.value)}
                />
                <input
                  type="tel"
                  placeholder="Phone (optional)"
                  value={newResponderPhone}
                  onChange={(e) => setNewResponderPhone(e.target.value)}
                />
                <label className="checkbox-inline">
                  <input
                    type="checkbox"
                    checked={newResponderVerified}
                    onChange={(e) => setNewResponderVerified(e.target.checked)}
                  />
                  Verified
                </label>
                <button
                  type="submit"
                  className="add-button"
                  disabled={savingId === "new-responder"}
                >
                  {savingId === "new-responder" ? "Saving..." : "+ Add"}
                </button>
              </div>
            </form>
          )}

          {responders.length === 0 ? (
            <p className="history-message">No responder records found yet.</p>
          ) : (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Organization</th>
                    <th>Availability</th>
                    <th>Verification</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {responders.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <strong>{r.name}</strong>
                        <div className="table-subtext">
                          {profileMap.get(r.user_id)?.email || r.phone || "—"}
                        </div>
                      </td>
                      <td>{r.organization || "—"}</td>
                      <td>{r.availability}</td>
                      <td>
                        <span
                          className={`status-badge ${r.verified ? "resolved" : "pending"}`}
                        >
                          {r.verified ? "Verified" : "Unverified"}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className={
                            r.verified ? "remove-button" : "text-button"
                          }
                          disabled={savingId === r.id}
                          onClick={() => toggleResponderVerification(r)}
                        >
                          {savingId === r.id
                            ? "Saving..."
                            : r.verified
                              ? "Revoke"
                              : "Verify"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {activeTab === "users" && (
        <section className="admin-panel">
          <h2>User management ({profiles.length})</h2>
          <p className="history-message">
            Role changes are audited automatically in <code>audit_logs</code>.
          </p>

          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Joined</th>
                </tr>
              </thead>
              <tbody>
                {profiles.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <strong>{p.full_name || "—"}</strong>
                      {p.id === user.id && (
                        <span className="table-subtext"> (you)</span>
                      )}
                    </td>
                    <td>{p.email || "—"}</td>
                    <td>
                      <select
                        value={p.role}
                        disabled={savingId === p.id}
                        aria-label={`Role for ${p.email || p.id}`}
                        onChange={(e) => changeUserRole(p, e.target.value)}
                      >
                        {ROLE_OPTIONS.map((role) => (
                          <option key={role} value={role}>
                            {role}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>{formatTimestamp(p.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {activeTab === "audit" && (
        <section className="admin-panel">
          <h2>Audit logs (latest 100)</h2>
          <p className="history-message">
            Append-only history recorded automatically by database triggers. No
            GPS coordinates or phone numbers are stored here.
          </p>

          {auditHealth === "error" ? (
            <p className="auth-error" role="alert">
              Unable to read audit_logs. Verify the Phase 4 Step 1 SQL ran
              successfully.
            </p>
          ) : auditLogs.length === 0 ? (
            <p className="history-message">
              No audit events recorded yet. Create or update an incident, role,
              or responder verification to see events appear here.
            </p>
          ) : (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Action</th>
                    <th>Entity</th>
                    <th>Details</th>
                    <th>Actor</th>
                  </tr>
                </thead>
                <tbody>
                  {auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td>{formatTimestamp(log.created_at)}</td>
                      <td>
                        <strong>{log.action}</strong>
                      </td>
                      <td>
                        {log.entity_type}{" "}
                        {log.entity_id
                          ? `(${String(log.entity_id).slice(0, 8)})`
                          : ""}
                      </td>
                      <td>{formatDetails(log.details)}</td>
                      <td>
                        {log.actor_id
                          ? profileMap.get(log.actor_id)?.email ||
                            String(log.actor_id).slice(0, 8)
                          : "SQL / system"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <footer>
        <span>SAHAAYA</span>
        <span>
          Technology may detect an emergency. Humanity makes the difference.
        </span>
      </footer>
    </main>
  );
}

export default AdminDashboard;
