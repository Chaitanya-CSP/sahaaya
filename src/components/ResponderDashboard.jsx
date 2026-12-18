import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import IncidentMap from "./IncidentMap";

const INCIDENT_STATUSES = [
  "pending",
  "acknowledged",
  "assigned",
  "in_progress",
  "resolved",
  "cancelled",
];

const PRIORITIES = ["critical", "high", "medium", "low"];
const AVAILABILITY_OPTIONS = ["available", "busy", "offline"];

function hasCoordinates(incident) {
  return (
    incident &&
    incident.latitude !== null &&
    incident.latitude !== undefined &&
    incident.longitude !== null &&
    incident.longitude !== undefined
  );
}

function formatTimestamp(value) {
  if (!value) return "Unknown time";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unknown time";
  return date.toLocaleString();
}

function formatLabel(value) {
  return String(value || "").replace(/_/g, " ");
}

function getOpenStreetMapUrl(latitude, longitude) {
  return `https://www.openstreetmap.org/?mlat=${encodeURIComponent(latitude)}&mlon=${encodeURIComponent(longitude)}#map=16/${encodeURIComponent(latitude)}/${encodeURIComponent(longitude)}`;
}

function ResponderDashboard({
  user,
  profile,
  responderProfile,
  onResponderProfileUpdate,
  onSwitchToCitizen,
  onSwitchToAdmin,
  onLogout,
}) {
  const [incidents, setIncidents] = useState([]);
  const [incidentsLoading, setIncidentsLoading] = useState(true);
  const [incidentsError, setIncidentsError] = useState("");
  const [realtimeStatus, setRealtimeStatus] = useState("connecting");

  const [responders, setResponders] = useState([]);
  const [selectedIncidentId, setSelectedIncidentId] = useState(null);

  const [updates, setUpdates] = useState([]);
  const [updatesLoading, setUpdatesLoading] = useState(false);
  const [updatesError, setUpdatesError] = useState("");

  const [assignments, setAssignments] = useState([]);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");

  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState("");
  const [actionMessage, setActionMessage] = useState("");

  const [nextStatus, setNextStatus] = useState("in_progress");
  const [statusNote, setStatusNote] = useState("");
  const [selectedAssigneeId, setSelectedAssigneeId] = useState(
    responderProfile?.id || ""
  );
  const [availabilitySaving, setAvailabilitySaving] = useState(false);
  const [availabilityError, setAvailabilityError] = useState("");

  const isAdmin = profile?.role === "admin";
  const currentAvailability = responderProfile?.availability || "offline";

  // Load incidents & verified responder roster
  useEffect(() => {
    let active = true;

    async function fetchInitialData() {
      setIncidentsLoading(true);
      setIncidentsError("");

      const [incidentsRes, respondersRes] = await Promise.all([
        supabase
          .from("incidents")
          .select(
            "id, user_id, status, source, priority, latitude, longitude, location_accuracy, description, created_at, updated_at"
          )
          .order("created_at", { ascending: false })
          .limit(100),
        supabase
          .from("responders")
          .select("id, user_id, name, phone, organization, availability, verified")
          .eq("verified", true)
          .order("name", { ascending: true }),
      ]);

      if (!active) return;

      if (incidentsRes.error) {
        setIncidentsError(
          "Unable to load incidents: " + incidentsRes.error.message
        );
      } else {
        const rows = incidentsRes.data || [];
        setIncidents(rows);
        setSelectedIncidentId((previous) => previous ?? rows[0]?.id ?? null);
      }

      if (!respondersRes.error) {
        const roster = respondersRes.data || [];
        setResponders(roster);
        setSelectedAssigneeId(
          (previous) => previous || responderProfile?.id || roster[0]?.id || ""
        );
      }

      setIncidentsLoading(false);
    }

    fetchInitialData();

    return () => {
      active = false;
    };
  }, [responderProfile?.id]);

  // Live updates via Supabase Realtime for incidents
  useEffect(() => {
    const channel = supabase
      .channel("responder-incidents-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "incidents" },
        (payload) => {
          if (payload.eventType === "INSERT") {
            const newRow = payload.new;
            setIncidents((previous) => {
              if (previous.some((item) => item.id === newRow.id)) {
                return previous;
              }
              return [newRow, ...previous];
            });
            setSelectedIncidentId((previous) => previous ?? newRow.id);
          } else if (payload.eventType === "UPDATE") {
            const updatedRow = payload.new;
            setIncidents((previous) =>
              previous.map((item) =>
                item.id === updatedRow.id ? { ...item, ...updatedRow } : item
              )
            );
          } else if (payload.eventType === "DELETE") {
            const deletedId = payload.old?.id;
            setIncidents((previous) =>
              previous.filter((item) => item.id !== deletedId)
            );
            setSelectedIncidentId((previous) =>
              previous === deletedId ? null : previous
            );
          }
        }
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setRealtimeStatus("live");
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setRealtimeStatus("error");
        } else {
          setRealtimeStatus("connecting");
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  // Load timeline updates & assignments for selected incident (+ live updates)
  useEffect(() => {
    if (!selectedIncidentId) {
      return;
    }

    let active = true;

    async function fetchDetails() {
      setUpdatesLoading(true);
      setUpdatesError("");

      const [updatesRes, assignmentsRes] = await Promise.all([
        supabase
          .from("incident_updates")
          .select(
            "id, incident_id, updated_by, previous_status, new_status, notes, created_at"
          )
          .eq("incident_id", selectedIncidentId)
          .order("created_at", { ascending: false }),
        supabase
          .from("incident_assignments")
          .select("id, incident_id, responder_id, assigned_by, assigned_at, status")
          .eq("incident_id", selectedIncidentId)
          .order("assigned_at", { ascending: false }),
      ]);

      if (!active) return;

      if (updatesRes.error) {
        setUpdatesError(
          "Unable to load activity timeline: " + updatesRes.error.message
        );
      } else {
        setUpdates(updatesRes.data || []);
      }

      if (!assignmentsRes.error) {
        setAssignments(assignmentsRes.data || []);
      }

      setUpdatesLoading(false);
    }

    fetchDetails();

    const updatesChannel = supabase
      .channel(`incident-updates-${selectedIncidentId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "incident_updates",
          filter: `incident_id=eq.${selectedIncidentId}`,
        },
        (payload) => {
          const newUpdate = payload.new;
          setUpdates((previous) => {
            if (previous.some((item) => item.id === newUpdate.id)) {
              return previous;
            }
            return [newUpdate, ...previous];
          });
        }
      )
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(updatesChannel);
    };
  }, [selectedIncidentId]);

  const filteredIncidents = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return incidents.filter((incident) => {
      if (statusFilter !== "all" && incident.status !== statusFilter) {
        return false;
      }
      if (
        priorityFilter !== "all" &&
        (incident.priority || "high") !== priorityFilter
      ) {
        return false;
      }
      if (!query) return true;

      const idText = String(incident.id || "").toLowerCase();
      const descText = String(incident.description || "").toLowerCase();
      const sourceText = String(incident.source || "").toLowerCase();
      return (
        idText.includes(query) ||
        descText.includes(query) ||
        sourceText.includes(query)
      );
    });
  }, [incidents, searchQuery, statusFilter, priorityFilter]);

  const selectedIncident = useMemo(
    () => incidents.find((item) => item.id === selectedIncidentId) || null,
    [incidents, selectedIncidentId]
  );

  const responderMap = useMemo(() => {
    const map = new Map();
    responders.forEach((r) => map.set(r.id, r));
    return map;
  }, [responders]);

  const counts = useMemo(() => {
    const summary = { total: incidents.length, pending: 0, active: 0, resolved: 0 };
    incidents.forEach((item) => {
      if (item.status === "pending") summary.pending += 1;
      if (
        item.status === "acknowledged" ||
        item.status === "assigned" ||
        item.status === "in_progress"
      ) {
        summary.active += 1;
      }
      if (item.status === "resolved") summary.resolved += 1;
    });
    return summary;
  }, [incidents]);

  function selectIncident(incident) {
    setSelectedIncidentId(incident.id);
    setActionError("");
    setActionMessage("");
    setStatusNote("");
    if (incident.status === "pending") {
      setNextStatus("acknowledged");
    } else if (incident.status === "acknowledged") {
      setNextStatus("in_progress");
    } else if (incident.status === "assigned") {
      setNextStatus("in_progress");
    } else if (incident.status === "in_progress") {
      setNextStatus("resolved");
    } else {
      setNextStatus(incident.status || "in_progress");
    }
  }

  async function refreshIncidents() {
    setIncidentsLoading(true);
    setIncidentsError("");
    const { data, error } = await supabase
      .from("incidents")
      .select(
        "id, user_id, status, source, priority, latitude, longitude, location_accuracy, description, created_at, updated_at"
      )
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) {
      setIncidentsError("Unable to refresh incidents: " + error.message);
    } else {
      setIncidents(data || []);
    }
    setIncidentsLoading(false);
  }

  async function updateAvailability(newAvailability) {
    if (!responderProfile || availabilitySaving) return;

    setAvailabilitySaving(true);
    setAvailabilityError("");

    const { data, error } = await supabase
      .from("responders")
      .update({ availability: newAvailability })
      .eq("id", responderProfile.id)
      .select("id, user_id, name, phone, organization, availability, verified")
      .single();

    setAvailabilitySaving(false);

    if (error) {
      setAvailabilityError(
        "Unable to update availability: " + error.message
      );
      return;
    }

    onResponderProfileUpdate(data);
    setResponders((previous) =>
      previous.map((item) => (item.id === data.id ? data : item))
    );
  }

  async function updateIncidentStatus(targetStatus, noteText) {
    if (!selectedIncident || actionLoading) return;

    setActionLoading(true);
    setActionError("");
    setActionMessage("");

    const previousStatus = selectedIncident.status;
    const updatedAt = new Date().toISOString();

    const { data: updatedIncident, error: updateError } = await supabase
      .from("incidents")
      .update({ status: targetStatus, updated_at: updatedAt })
      .eq("id", selectedIncident.id)
      .select(
        "id, user_id, status, source, priority, latitude, longitude, location_accuracy, description, created_at, updated_at"
      )
      .single();

    if (updateError) {
      setActionLoading(false);
      setActionError("Unable to update incident: " + updateError.message);
      return;
    }

    const cleanNote =
      noteText.trim() ||
      `Status changed from ${formatLabel(previousStatus)} to ${formatLabel(targetStatus)}.`;

    const { data: updateLog, error: logError } = await supabase
      .from("incident_updates")
      .insert({
        incident_id: selectedIncident.id,
        updated_by: user.id,
        previous_status: previousStatus,
        new_status: targetStatus,
        notes: cleanNote,
      })
      .select(
        "id, incident_id, updated_by, previous_status, new_status, notes, created_at"
      )
      .single();

    setActionLoading(false);

    setIncidents((previous) =>
      previous.map((item) =>
        item.id === updatedIncident.id ? updatedIncident : item
      )
    );

    if (logError) {
      setActionError(
        "Incident status updated, but timeline note failed to save: " +
          logError.message
      );
      return;
    }

    setUpdates((previous) => {
      if (previous.some((item) => item.id === updateLog.id)) {
        return previous;
      }
      return [updateLog, ...previous];
    });
    setStatusNote("");
    setActionMessage(`Incident marked as ${formatLabel(targetStatus)}.`);
  }

  async function assignIncident(event) {
    event.preventDefault();
    if (!selectedIncident || !selectedAssigneeId || actionLoading) return;

    setActionLoading(true);
    setActionError("");
    setActionMessage("");

    const assignee = responderMap.get(selectedAssigneeId);
    const previousStatus = selectedIncident.status;

    const { data: assignment, error: assignError } = await supabase
      .from("incident_assignments")
      .insert({
        incident_id: selectedIncident.id,
        responder_id: selectedAssigneeId,
        assigned_by: user.id,
        status: "active",
      })
      .select("id, incident_id, responder_id, assigned_by, assigned_at, status")
      .single();

    if (assignError) {
      setActionLoading(false);
      setActionError("Unable to assign responder: " + assignError.message);
      return;
    }

    setAssignments((previous) => [assignment, ...previous]);

    const nextAssignedStatus =
      selectedIncident.status === "pending" ||
      selectedIncident.status === "acknowledged"
        ? "assigned"
        : selectedIncident.status;

    const { data: updatedIncident, error: incError } = await supabase
      .from("incidents")
      .update({
        status: nextAssignedStatus,
        updated_at: new Date().toISOString(),
      })
      .eq("id", selectedIncident.id)
      .select(
        "id, user_id, status, source, priority, latitude, longitude, location_accuracy, description, created_at, updated_at"
      )
      .single();

    if (!incError && updatedIncident) {
      setIncidents((previous) =>
        previous.map((item) =>
          item.id === updatedIncident.id ? updatedIncident : item
        )
      );
    }

    const { data: updateLog } = await supabase
      .from("incident_updates")
      .insert({
        incident_id: selectedIncident.id,
        updated_by: user.id,
        previous_status: previousStatus,
        new_status: nextAssignedStatus,
        notes: `Assigned to ${assignee ? assignee.name : "authorized responder"}.`,
      })
      .select(
        "id, incident_id, updated_by, previous_status, new_status, notes, created_at"
      )
      .single();

    if (updateLog) {
      setUpdates((previous) => {
        if (previous.some((item) => item.id === updateLog.id)) {
          return previous;
        }
        return [updateLog, ...previous];
      });
    }

    setActionLoading(false);
    setActionMessage(
      `Assigned to ${assignee ? assignee.name : "selected responder"}.`
    );
  }

  return (
    <main className="app responder-app">
      <header className="topbar">
        <a className="brand" href="#">
          <span className="brand-mark">S</span>
          <span>SAHAAYA</span>
        </a>
        <div className="account-area">
          <span className="top-label">
            {isAdmin ? "ADMIN CONSOLE" : "RESPONDER CONSOLE"}
          </span>
          {isAdmin && onSwitchToAdmin && (
            <button
              type="button"
              className="logout-button secondary-nav-button"
              onClick={onSwitchToAdmin}
            >
              Admin console
            </button>
          )}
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
          <p className="auth-eyebrow">AUTHORIZED RESPONSE COORDINATION</p>
          <h1 className="responder-title">Responder Dashboard</h1>
          <p className="responder-subtitle">
            Demo coordination console. Only verified responders and admins can
            view incidents here. No real emergency dispatch occurs.
          </p>
        </div>

        <div className="responder-profile-box">
          <div className="responder-profile-top">
            <strong>
              {responderProfile?.name || profile?.full_name || user.email}
            </strong>
            <span className={`realtime-pill ${realtimeStatus}`}>
              {realtimeStatus === "live"
                ? "Live"
                : realtimeStatus === "error"
                  ? "Realtime issue"
                  : "Connecting..."}
            </span>
          </div>
          <p className="responder-org">
            {responderProfile?.organization ||
              (isAdmin ? "Platform Administrator" : "Verified Responder")}
          </p>

          {responderProfile && (
            <div className="availability-control">
              <label htmlFor="responder-availability">Availability</label>
              <select
                id="responder-availability"
                value={currentAvailability}
                disabled={availabilitySaving}
                onChange={(e) => updateAvailability(e.target.value)}
              >
                {AVAILABILITY_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {formatLabel(option)}
                  </option>
                ))}
              </select>
            </div>
          )}
          {availabilityError && (
            <p className="auth-error" role="alert">
              {availabilityError}
            </p>
          )}
        </div>
      </section>

      <section className="responder-stats" aria-label="Incident summary">
        <div className="stat-tile">
          <span>Total loaded</span>
          <strong>{counts.total}</strong>
        </div>
        <div className="stat-tile pending">
          <span>Pending</span>
          <strong>{counts.pending}</strong>
        </div>
        <div className="stat-tile active">
          <span>In progress / assigned</span>
          <strong>{counts.active}</strong>
        </div>
        <div className="stat-tile resolved">
          <span>Resolved</span>
          <strong>{counts.resolved}</strong>
        </div>
      </section>

      <section className="responder-controls">
        <input
          type="search"
          placeholder="Search by ref ID, description, or source..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          aria-label="Search incidents"
        />

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by status"
        >
          <option value="all">All statuses</option>
          {INCIDENT_STATUSES.map((state) => (
            <option key={state} value={state}>
              {formatLabel(state)}
            </option>
          ))}
        </select>

        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          aria-label="Filter by priority"
        >
          <option value="all">All priorities</option>
          {PRIORITIES.map((priority) => (
            <option key={priority} value={priority}>
              {formatLabel(priority)}
            </option>
          ))}
        </select>

        <button
          type="button"
          className="logout-button"
          onClick={refreshIncidents}
          disabled={incidentsLoading}
        >
          Refresh
        </button>
      </section>

      {incidentsError && (
        <p className="auth-error" role="alert">
          {incidentsError}
        </p>
      )}

      <section className="responder-layout">
        <div className="responder-list-panel">
          <h2>Incoming incidents ({filteredIncidents.length})</h2>

          {incidentsLoading && (
            <p className="history-message">Loading authorized incidents...</p>
          )}

          {!incidentsLoading && filteredIncidents.length === 0 && (
            <p className="history-message">
              No incidents match your current filters.
            </p>
          )}

          {!incidentsLoading && filteredIncidents.length > 0 && (
            <div className="responder-incident-list">
              {filteredIncidents.map((incident) => {
                const isSelected = incident.id === selectedIncidentId;
                const statusClass = String(incident.status || "pending")
                  .toLowerCase()
                  .replace(/[^a-z0-9_-]/g, "");
                const priorityClass = String(incident.priority || "high")
                  .toLowerCase()
                  .replace(/[^a-z0-9_-]/g, "");

                return (
                  <button
                    type="button"
                    key={incident.id}
                    className={`responder-incident-item ${isSelected ? "selected" : ""}`}
                    onClick={() => selectIncident(incident)}
                  >
                    <div className="history-title-row">
                      <strong>Ref {String(incident.id).slice(0, 8)}</strong>
                      <span className={`priority-badge ${priorityClass}`}>
                        {incident.priority || "high"}
                      </span>
                      <span className={`status-badge ${statusClass}`}>
                        {formatLabel(incident.status)}
                      </span>
                    </div>
                    <p className="responder-item-desc">
                      {incident.description || "Manual SOS alert"}
                    </p>
                    <p className="history-time">
                      {formatTimestamp(incident.created_at)} ·{" "}
                      {hasCoordinates(incident) ? "GPS attached" : "No GPS"}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="responder-detail-panel">
          {!selectedIncident ? (
            <p className="history-message">
              Select an incident from the list to view details and manage its
              status.
            </p>
          ) : (
            <>
              <div className="responder-detail-header">
                <div>
                  <h2>Incident {String(selectedIncident.id).slice(0, 8)}</h2>
                  <p className="history-time">
                    Full ID: {selectedIncident.id}
                  </p>
                </div>
                <div className="history-title-row">
                  <span
                    className={`priority-badge ${String(selectedIncident.priority || "high").toLowerCase()}`}
                  >
                    {selectedIncident.priority || "high"}
                  </span>
                  <span
                    className={`status-badge ${String(selectedIncident.status || "pending").toLowerCase()}`}
                  >
                    {formatLabel(selectedIncident.status)}
                  </span>
                </div>
              </div>

              <div className="responder-meta-grid">
                <p>
                  <strong>Reported:</strong>{" "}
                  {formatTimestamp(selectedIncident.created_at)}
                </p>
                <p>
                  <strong>Source:</strong> {selectedIncident.source || "manual"}
                </p>
                <p>
                  <strong>Description:</strong>{" "}
                  {selectedIncident.description || "No description provided."}
                </p>
                <p>
                  <strong>GPS coordinates:</strong>{" "}
                  {hasCoordinates(selectedIncident)
                    ? `${selectedIncident.latitude.toFixed(5)}, ${selectedIncident.longitude.toFixed(5)}${
                        selectedIncident.location_accuracy !== null &&
                        selectedIncident.location_accuracy !== undefined
                          ? ` (±${Math.round(selectedIncident.location_accuracy)} m)`
                          : ""
                      }`
                    : "Not captured"}
                </p>
              </div>

              <IncidentMap
                latitude={selectedIncident.latitude}
                longitude={selectedIncident.longitude}
                accuracy={selectedIncident.location_accuracy}
                label={`Incident ${String(selectedIncident.id).slice(0, 8)}`}
                variant="incident"
                height={230}
              />

              {hasCoordinates(selectedIncident) && (
                <div className="history-actions">
                  <a
                    className="map-link"
                    href={getOpenStreetMapUrl(
                      selectedIncident.latitude,
                      selectedIncident.longitude
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Open in OpenStreetMap →
                  </a>
                </div>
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

              <div className="responder-action-box">
                <h3>Status & resolution notes</h3>

                {selectedIncident.status === "pending" && (
                  <button
                    type="button"
                    className="ack-button"
                    disabled={actionLoading}
                    onClick={() =>
                      updateIncidentStatus(
                        "acknowledged",
                        statusNote || "Incident acknowledged by responder."
                      )
                    }
                  >
                    {actionLoading ? "Updating..." : "Acknowledge incident"}
                  </button>
                )}

                <div className="status-update-row">
                  <select
                    value={nextStatus}
                    onChange={(e) => setNextStatus(e.target.value)}
                    aria-label="New incident status"
                  >
                    {INCIDENT_STATUSES.map((state) => (
                      <option key={state} value={state}>
                        {formatLabel(state)}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    className="add-button"
                    disabled={actionLoading}
                    onClick={() => updateIncidentStatus(nextStatus, statusNote)}
                  >
                    {actionLoading ? "Saving..." : "Update status"}
                  </button>
                </div>

                <textarea
                  rows={2}
                  placeholder="Add status or resolution notes (optional)..."
                  value={statusNote}
                  onChange={(e) => setStatusNote(e.target.value)}
                />
              </div>

              {responders.length > 0 && (
                <form className="responder-action-box" onSubmit={assignIncident}>
                  <h3>Assign responder</h3>
                  <div className="status-update-row">
                    <select
                      value={selectedAssigneeId}
                      onChange={(e) => setSelectedAssigneeId(e.target.value)}
                      aria-label="Select responder to assign"
                    >
                      {responders.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name} ({formatLabel(r.availability)})
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      className="add-button"
                      disabled={actionLoading || !selectedAssigneeId}
                    >
                      Assign
                    </button>
                  </div>

                  {assignments.length > 0 && (
                    <p className="history-time">
                      Latest assignment:{" "}
                      <strong>
                        {responderMap.get(assignments[0].responder_id)?.name ||
                          "Verified responder"}
                      </strong>{" "}
                      ({formatTimestamp(assignments[0].assigned_at)})
                    </p>
                  )}
                </form>
              )}

              <div className="responder-action-box">
                <h3>Activity timeline</h3>
                {updatesLoading && (
                  <p className="history-message">Loading timeline...</p>
                )}
                {updatesError && (
                  <p className="auth-error" role="alert">
                    {updatesError}
                  </p>
                )}
                {!updatesLoading && updates.length === 0 && (
                  <p className="history-message">
                    No responder updates recorded yet.
                  </p>
                )}
                {!updatesLoading && updates.length > 0 && (
                  <ul className="timeline-list">
                    {updates.map((entry) => (
                      <li key={entry.id} className="timeline-item">
                        <div className="history-title-row">
                          <strong>
                            {entry.previous_status
                              ? `${formatLabel(entry.previous_status)} → ${formatLabel(entry.new_status)}`
                              : formatLabel(entry.new_status)}
                          </strong>
                          <span className="history-time">
                            {formatTimestamp(entry.created_at)}
                          </span>
                        </div>
                        {entry.notes && <p>{entry.notes}</p>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </div>
      </section>

      <footer>
        <span>SAHAAYA</span>
        <span>
          Technology may detect an emergency. Humanity makes the difference.
        </span>
      </footer>
    </main>
  );
}

export default ResponderDashboard;
