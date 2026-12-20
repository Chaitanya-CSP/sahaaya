
import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { supabase } from "./lib/supabase";
import IncidentMap from "./components/IncidentMap";
import CrashDetectionPanel from "./components/CrashDetectionPanel";
import SosConfirmDialog from "./components/SosConfirmDialog";
import ToastContainer from "./components/ToastContainer";
import PortalSwitcher from "./components/PortalSwitcher";
import BrandMark from "./components/BrandMark";
import "./App.css";

const ResponderDashboard = lazy(
  () => import("./components/ResponderDashboard")
);
const AdminDashboard = lazy(() => import("./components/AdminDashboard"));

function App() {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authMode, setAuthMode] = useState("signup");
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState("");
  const [authMessage, setAuthMessage] = useState("");

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [location, setLocation] = useState("Location not shared");
  const [locationCoords, setLocationCoords] = useState(null);
  const [locationLoading, setLocationLoading] = useState(false);
  const [locationError, setLocationError] = useState("");
  const [status, setStatus] = useState("You're safe. No active emergency.");
  const [sosActive, setSosActive] = useState(false);
  const [activeIncidentId, setActiveIncidentId] = useState(null);
  const [activeIncidentStatus, setActiveIncidentStatus] = useState("none");
  const [activeIncidentCoords, setActiveIncidentCoords] = useState(null);
  const [incidentLoading, setIncidentLoading] = useState(false);
  const [incidentError, setIncidentError] = useState("");
  const [incidents, setIncidents] = useState([]);
  const [incidentsLoading, setIncidentsLoading] = useState(false);
  const [incidentsError, setIncidentsError] = useState("");
  const [expandedIncidentId, setExpandedIncidentId] = useState(null);

  const [contacts, setContacts] = useState([]);
  const [contactsLoading, setContactsLoading] = useState(false);
  const [contactError, setContactError] = useState("");

  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [editingContactId, setEditingContactId] = useState(null);
  const [editingContactName, setEditingContactName] = useState("");
  const [editingContactPhone, setEditingContactPhone] = useState("");
  const [contactSaving, setContactSaving] = useState(false);

  const [isOnline, setIsOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [sosDialogOpen, setSosDialogOpen] = useState(false);
  const [toasts, setToasts] = useState([]);

  const [profile, setProfile] = useState(null);
  const [responderProfile, setResponderProfile] = useState(null);
  const [activeView, setActiveView] = useState("citizen");

  useEffect(() => {
    let mounted = true;

    async function loadSession() {
      const { data, error } = await supabase.auth.getSession();

      if (!mounted) return;

      if (error) {
        setAuthError(error.message);
      } else {
        setUser(data.session?.user ?? null);
      }

      setAuthLoading(false);
    }

    loadSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      const nextUser = session?.user ?? null;
      setUser(nextUser);

      if (!nextUser) {
        setContacts([]);
        setIncidents([]);
        setIncidentsError("");
        setExpandedIncidentId(null);
        setActiveIncidentId(null);
        setActiveIncidentStatus("none");
        setActiveIncidentCoords(null);
        setSosActive(false);
        setLocation("Location not shared");
        setLocationCoords(null);
        setLocationError("");
        setIncidentError("");
        setProfile(null);
        setResponderProfile(null);
        setActiveView("citizen");
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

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
    if (!user) {
      return;
    }

    let active = true;

    async function loadContacts() {
      setContactsLoading(true);
      setContactError("");

      const { data, error } = await supabase
        .from("emergency_contacts")
        .select("id, name, phone, created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: true });

      if (!active) return;

      if (error) {
        setContactError(error.message);
      } else {
        setContacts(data || []);
      }

      setContactsLoading(false);
    }

    loadContacts();

    return () => {
      active = false;
    };
  }, [user]);

  useEffect(() => {
    if (!user) {
      return;
    }

    let active = true;

    async function loadIncidents() {
      setIncidentsLoading(true);
      setIncidentsError("");

      const { data, error } = await supabase
        .from("incidents")
        .select(
          "id, status, source, description, latitude, longitude, location_accuracy, created_at, updated_at"
        )
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(20);

      if (!active) return;

      if (error) {
        setIncidentsError("Unable to load incident history: " + error.message);
      } else {
        const rows = data || [];
        setIncidents(rows);

        const openIncident = rows.find((item) => item.status === "pending");

        if (openIncident) {
          const hasSavedCoords =
            openIncident.latitude !== null &&
            openIncident.latitude !== undefined &&
            openIncident.longitude !== null &&
            openIncident.longitude !== undefined;

          setActiveIncidentId(openIncident.id);
          setActiveIncidentStatus(openIncident.status);
          setActiveIncidentCoords(
            hasSavedCoords
              ? {
                  latitude: openIncident.latitude,
                  longitude: openIncident.longitude,
                  accuracy: openIncident.location_accuracy,
                }
              : null
          );
          setSosActive(true);
          setStatus(
            hasSavedCoords
              ? "Active demo incident restored with saved GPS coordinates. No real alert has been sent."
              : "Active demo incident restored (saved without GPS coordinates). No real alert has been sent."
          );
        } else {
          setActiveIncidentId(null);
          setActiveIncidentStatus("none");
          setActiveIncidentCoords(null);
          setSosActive(false);
        }
      }

      setIncidentsLoading(false);
    }

    loadIncidents();

    return () => {
      active = false;
    };
  }, [user]);

  useEffect(() => {
    if (!user) {
      return;
    }

    let active = true;

    async function loadRoleAndProfile() {
      const { data: profileRow, error: profileError } = await supabase
        .from("profiles")
        .select("id, full_name, email, phone, role")
        .eq("id", user.id)
        .maybeSingle();

      if (!active) return;

      if (profileError || !profileRow) {
        setProfile(null);
        setResponderProfile(null);
        setActiveView("citizen");
        return;
      }

      setProfile(profileRow);

      if (profileRow.role === "responder" || profileRow.role === "admin") {
        const { data: responderRow } = await supabase
          .from("responders")
          .select(
            "id, user_id, name, phone, organization, availability, verified"
          )
          .eq("user_id", user.id)
          .maybeSingle();

        if (!active) return;

        setResponderProfile(responderRow || null);

        const hashView =
          typeof window !== "undefined"
            ? window.location.hash.replace("#", "").toLowerCase()
            : "";

        if (profileRow.role === "admin") {
          const allowedAdminView =
            hashView === "citizen" ||
            hashView === "responder" ||
            hashView === "admin"
              ? hashView
              : "admin";
          setActiveView(allowedAdminView);
        } else if (
          profileRow.role === "responder" &&
          responderRow?.verified === true
        ) {
          const allowedResponderView =
            hashView === "citizen" || hashView === "responder"
              ? hashView
              : "responder";
          setActiveView(allowedResponderView);
        } else {
          setActiveView("citizen");
        }
      } else {
        setResponderProfile(null);
        setActiveView("citizen");
      }
    }

    loadRoleAndProfile();

    return () => {
      active = false;
    };
  }, [user]);

  

  async function handleAuth(event) {
    event.preventDefault();
    setAuthError("");
    setAuthMessage("");
    setAuthSubmitting(true);

    try {
      if (authMode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              full_name: fullName.trim(),
            },
          },
        });

        if (error) throw error;

        if (data.session) {
          setAuthMessage("Account created successfully!");
        } else {
          setAuthMessage(
            "Account created. Please check your email and confirm your account before logging in."
          );
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

        if (error) throw error;
      }
    } catch (error) {
      setAuthError(error.message);
    } finally {
      setAuthSubmitting(false);
    }
  }

  const dismissToast = useCallback((id) => {
    setToasts((previous) => previous.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback((message, type = "info") => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setToasts((previous) => [...previous.slice(-3), { id, message, type }]);
    window.setTimeout(() => {
      setToasts((previous) => previous.filter((item) => item.id !== id));
    }, 4000);
  }, []);

  async function handleLogout() {
    const { error } = await supabase.auth.signOut();

    if (error) {
      showToast("Logout failed: " + error.message, "error");
    } else {
      setStatus("You're safe. No active emergency.");
      setSosActive(false);
      setSosDialogOpen(false);
      setActiveIncidentId(null);
      setActiveIncidentStatus("none");
      setActiveIncidentCoords(null);
      setLocation("Location not shared");
      setLocationCoords(null);
      setLocationError("");
      setIncidentError("");
      setIncidents([]);
      setIncidentsError("");
      setExpandedIncidentId(null);
      setContacts([]);
      setProfile(null);
      setResponderProfile(null);
      setActiveView("citizen");
      showToast("Signed out securely.", "info");
    }
  }

  const getCurrentLocation = useCallback(() => {
    function requestPosition(options) {
      return new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(
          (position) => {
            const { latitude, longitude, accuracy } = position.coords;
            resolve({
              latitude,
              longitude,
              accuracy: Number.isFinite(accuracy) ? Math.round(accuracy) : null,
            });
          },
          (error) => reject(error),
          options
        );
      });
    }

    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error("Location is not supported by this browser."));
        return;
      }

      requestPosition({
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 15000,
      })
        .then(resolve)
        .catch((firstError) => {
          // If the user explicitly denied permission, do not retry.
          if (firstError && firstError.code === firstError.PERMISSION_DENIED) {
            reject(
              new Error(
                "Location permission was denied. Allow location access in your browser settings to include GPS."
              )
            );
            return;
          }

          // Fallback to standard network/Wi-Fi positioning (works much better indoors).
          requestPosition({
            enableHighAccuracy: false,
            timeout: 10000,
            maximumAge: 60000,
          })
            .then(resolve)
            .catch((fallbackError) => {
              if (
                fallbackError &&
                fallbackError.code === fallbackError.PERMISSION_DENIED
              ) {
                reject(
                  new Error(
                    "Location permission was denied. Allow location access in your browser settings to include GPS."
                  )
                );
              } else if (
                fallbackError &&
                fallbackError.code === fallbackError.POSITION_UNAVAILABLE
              ) {
                reject(
                  new Error("Your current position is unavailable right now.")
                );
              } else if (
                fallbackError &&
                fallbackError.code === fallbackError.TIMEOUT
              ) {
                reject(
                  new Error(
                    "Location request timed out. Turn on device GPS/Location Services and try again."
                  )
                );
              } else {
                reject(
                  new Error("Unable to get location. Check browser permission.")
                );
              }
            });
        });
    });
  }, []);

  const handleCrashIncidentCreated = useCallback((incident) => {
    const coordsAvailable =
      incident.latitude !== null &&
      incident.latitude !== undefined &&
      incident.longitude !== null &&
      incident.longitude !== undefined;

    setIncidents((previous) => [incident, ...previous]);
    setExpandedIncidentId(incident.id);
    setActiveIncidentId(incident.id);
    setActiveIncidentStatus(incident.status);
    setActiveIncidentCoords(
      coordsAvailable
        ? {
            latitude: incident.latitude,
            longitude: incident.longitude,
            accuracy: incident.location_accuracy,
          }
        : null
    );
    setSosActive(true);
    setStatus(
      coordsAvailable
        ? "Demo crash-detection incident created with GPS coordinates. No real alert has been sent."
        : "Demo crash-detection incident created WITHOUT GPS coordinates. No real alert has been sent."
    );
  }, []);

  async function shareLocation() {
    setLocationLoading(true);
    setLocationError("");
    setLocation("Getting your location...");

    try {
      const coords = await getCurrentLocation();
      setLocationCoords(coords);
      setLocation(
        `${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`
      );
      showToast(
        coords.accuracy !== null
          ? `Location captured (±${coords.accuracy} m).`
          : "Location captured.",
        "success"
      );
    } catch (error) {
      setLocationCoords(null);
      setLocation("Location not captured");
      setLocationError(error.message);
      showToast("Unable to capture location.", "error");
    } finally {
      setLocationLoading(false);
    }
  }

  function activateSOS() {
    if (incidentLoading) return;
    setSosDialogOpen(true);
  }

  async function confirmSOS({ includeGps, description }) {
    if (incidentLoading) return;

    setSosDialogOpen(false);
    setIncidentLoading(true);
    setIncidentError("");
    setLocationError("");
    setStatus(
      includeGps
        ? "Getting your GPS location and creating demo incident..."
        : "Creating demo incident without GPS..."
    );

    let coords = null;
    let usedCachedCoords = false;

    if (includeGps) {
      try {
        coords = await getCurrentLocation();
        setLocationCoords(coords);
        setLocation(
          `${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`
        );
      } catch (geoError) {
        if (locationCoords) {
          coords = locationCoords;
          usedCachedCoords = true;
          setLocationError(
            "Using your last captured GPS location because a fresh fix failed: " +
              geoError.message
          );
        } else {
          setLocationCoords(null);
          setLocation("Location not captured");
          setLocationError(geoError.message);
          showToast("GPS could not be captured for this demo SOS.", "error");
        }
      }
    }

    const { data, error } = await supabase
      .from("incidents")
      .insert({
        user_id: user.id,
        status: "pending",
        source: "manual",
        description: description || "Citizen activated a simulated SOS alert.",
        latitude: coords ? coords.latitude : null,
        longitude: coords ? coords.longitude : null,
        location_accuracy: coords ? coords.accuracy : null,
      })
      .select()
      .single();

    setIncidentLoading(false);

    if (error) {
      setIncidentError("Unable to create demo incident: " + error.message);
      setStatus("Submission failed. No incident was recorded.");
      showToast("Demo incident submission failed.", "error");
      return;
    }

    const hasSavedCoords =
      data.latitude !== null &&
      data.latitude !== undefined &&
      data.longitude !== null &&
      data.longitude !== undefined;

    setActiveIncidentId(data.id);
    setActiveIncidentStatus(data.status);
    setActiveIncidentCoords(
      hasSavedCoords
        ? {
            latitude: Number(data.latitude),
            longitude: Number(data.longitude),
            accuracy:
              data.location_accuracy !== null &&
              data.location_accuracy !== undefined
                ? Number(data.location_accuracy)
                : null,
          }
        : null
    );
    setIncidents((previous) => [data, ...previous]);
    setExpandedIncidentId(data.id);
    setSosActive(true);
    setStatus(
      hasSavedCoords
        ? usedCachedCoords
          ? "Demo incident created with your last captured GPS coordinates. Awaiting simulated response. No real alert has been sent."
          : "Demo incident created with GPS coordinates. Awaiting simulated response. No real alert has been sent."
        : "Demo incident created WITHOUT GPS coordinates. Awaiting simulated response. No real alert has been sent."
    );
    showToast(
      `Demo incident ${String(data.id).slice(0, 8)} created.`,
      "success"
    );
  }

  async function cancelIncidentById(incidentId) {
    if (!incidentId || incidentLoading) return;

    setIncidentLoading(true);
    setIncidentError("");

    const updatedAt = new Date().toISOString();

    const { error } = await supabase
      .from("incidents")
      .update({
        status: "cancelled",
        updated_at: updatedAt,
      })
      .eq("id", incidentId)
      .eq("user_id", user.id);

    setIncidentLoading(false);

    if (error) {
      setIncidentError("Unable to cancel demo incident: " + error.message);
      return;
    }

    const updatedList = incidents.map((item) =>
      item.id === incidentId
        ? { ...item, status: "cancelled", updated_at: updatedAt }
        : item
    );
    setIncidents(updatedList);

    if (activeIncidentId === incidentId) {
      const nextPending = updatedList.find((item) => item.status === "pending");

      if (nextPending) {
        const hasSavedCoords = hasCoordinates(nextPending);
        setActiveIncidentId(nextPending.id);
        setActiveIncidentStatus(nextPending.status);
        setActiveIncidentCoords(
          hasSavedCoords
            ? {
                latitude: nextPending.latitude,
                longitude: nextPending.longitude,
                accuracy: nextPending.location_accuracy,
              }
            : null
        );
        setSosActive(true);
        setStatus(
          "Previous incident cancelled. Another pending demo incident is still active."
        );
      } else {
        setActiveIncidentId(null);
        setActiveIncidentStatus("cancelled");
        setActiveIncidentCoords(null);
        setSosActive(false);
        setStatus("Demo SOS cancelled. No real alert was sent.");
      }
    }
    showToast("Demo incident cancelled.", "info");
  }

  async function cancelSOS() {
    await cancelIncidentById(activeIncidentId);
  }

  async function copyCoordinates(latitude, longitude) {
    const text = `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`;
    try {
      await navigator.clipboard.writeText(text);
      showToast(`Copied coordinates: ${text}`, "success");
    } catch {
      showToast("Unable to copy automatically. Please copy manually.", "error");
    }
  }

  function hasCoordinates(incident) {
    return (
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

  function getOpenStreetMapUrl(latitude, longitude) {
    return `https://www.openstreetmap.org/?mlat=${encodeURIComponent(latitude)}&mlon=${encodeURIComponent(longitude)}#map=16/${encodeURIComponent(latitude)}/${encodeURIComponent(longitude)}`;
  }
  
async function addContact(event) {
  event.preventDefault();
  setContactError("");

  if (!contactName.trim() || !/^[0-9]{10}$/.test(contactPhone)) {
    setContactError("Enter a name and a valid 10-digit phone number.");
    return;
  }

  const { data, error } = await supabase
    .from("emergency_contacts")
    .insert({
      user_id: user.id,
      name: contactName.trim(),
      phone: contactPhone,
    })
    .select()
    .single();

  if (error) {
    setContactError(error.message);
    showToast("Unable to add contact.", "error");
    return;
  }

  setContacts((previous) => [...previous, data]);
  setContactName("");
  setContactPhone("");
  showToast(`Added ${data.name} to trusted contacts.`, "success");
}


function startEditContact(contact) {
  setContactError("");
  setEditingContactId(contact.id);
  setEditingContactName(contact.name);
  setEditingContactPhone(contact.phone);
}

function cancelEditContact() {
  setEditingContactId(null);
  setEditingContactName("");
  setEditingContactPhone("");
}

async function saveEditContact(event) {
  event.preventDefault();
  if (!editingContactId || contactSaving) return;

  setContactError("");

  if (
    !editingContactName.trim() ||
    !/^[0-9]{10}$/.test(editingContactPhone)
  ) {
    setContactError("Enter a name and a valid 10-digit phone number.");
    return;
  }

  setContactSaving(true);

  const { data, error } = await supabase
    .from("emergency_contacts")
    .update({
      name: editingContactName.trim(),
      phone: editingContactPhone,
    })
    .eq("id", editingContactId)
    .eq("user_id", user.id)
    .select("id, name, phone, created_at")
    .single();

  setContactSaving(false);

  if (error) {
    setContactError("Unable to update contact: " + error.message);
    return;
  }

  setContacts((previous) =>
    previous.map((contact) => (contact.id === data.id ? data : contact))
  );
  cancelEditContact();
  showToast(`Updated ${data.name}.`, "success");
}

async function removeContact(id) {
  setContactError("");

  const { error } = await supabase
    .from("emergency_contacts")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);

  if (error) {
    setContactError(error.message);
    showToast("Unable to remove contact.", "error");
    return;
  }

  if (editingContactId === id) {
    cancelEditContact();
  }

  setContacts((previous) =>
    previous.filter((contact) => contact.id !== id)
  );
  showToast("Trusted contact removed.", "info");
}

  if (authLoading) {
    return (
      <main className="auth-page">
        <div className="auth-card">
          <h1>SAHAAYA</h1>
          <p>Loading your secure account...</p>
        </div>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="auth-page">
        <div className="auth-card">
          <a className="brand auth-brand" href="#">
            <BrandMark size={38} />
            <span>SAHAAYA</span>
          </a>

          <p className="auth-eyebrow">EMERGENCY ASSISTANCE PLATFORM</p>

          <h1>
            {authMode === "signup"
              ? "Create your account"
              : "Welcome back"}
          </h1>

          <p className="auth-description">
            {authMode === "signup"
              ? "Create an account to access your SAHAAYA dashboard."
              : "Log in to continue to your SAHAAYA dashboard."}
          </p>

          <form className="auth-form" onSubmit={handleAuth}>
            {authMode === "signup" && (
              <label>
                Full name
                <input
                  type="text"
                  placeholder="Enter your full name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              </label>
            )}

            <label>
              Email address
              <input
                type="email"
                placeholder="Enter your email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </label>

            <label>
              Password
              <input
                type="password"
                placeholder="At least 6 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={6}
                required
              />
            </label>

            {authError && (
              <p className="auth-error" role="alert">
                {authError}
              </p>
            )}

            {authMessage && (
              <p className="auth-success" role="status">
                {authMessage}
              </p>
            )}

            <button
              type="submit"
              className="auth-submit"
              disabled={authSubmitting}
            >
              {authSubmitting
                ? "Please wait..."
                : authMode === "signup"
                  ? "Create account"
                  : "Log in"}
            </button>
          </form>

          <p className="auth-switch">
            {authMode === "signup"
              ? "Already have an account?"
              : "Don't have an account?"}{" "}
            <button
              type="button"
              onClick={() => {
                setAuthMode(authMode === "signup" ? "login" : "signup");
                setAuthError("");
                setAuthMessage("");
              }}
            >
              {authMode === "signup" ? "Log in" : "Sign up"}
            </button>
          </p>

          <p className="auth-footnote">
            Your account helps keep your emergency information organized.
          </p>
        </div>
      </main>
    );
  }

  const isVerifiedResponder =
    profile?.role === "responder" && responderProfile?.verified === true;
  const isAdmin = profile?.role === "admin";
  const canAccessResponderConsole = isVerifiedResponder || isAdmin;
  const isPendingResponder =
    profile?.role === "responder" && responderProfile?.verified !== true;

  function navigateToView(viewId) {
    if (viewId === "admin" && !isAdmin) return;
    if (viewId === "responder" && !canAccessResponderConsole) return;
    setActiveView(viewId);
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", `#${viewId}`);
    }
  }

  if (isAdmin && activeView === "admin") {
    return (
      <Suspense
        fallback={
          <main className="auth-page">
            <div className="auth-card">
              <h1>SAHAAYA</h1>
              <p>Loading Admin Console...</p>
            </div>
          </main>
        }
      >
        <AdminDashboard
          user={user}
          profile={profile}
          onSelectView={navigateToView}
          onSwitchToCitizen={() => navigateToView("citizen")}
          onSwitchToResponder={() => navigateToView("responder")}
          onLogout={handleLogout}
        />
      </Suspense>
    );
  }

  if (canAccessResponderConsole && activeView === "responder") {
    return (
      <Suspense
        fallback={
          <main className="auth-page">
            <div className="auth-card">
              <h1>SAHAAYA</h1>
              <p>Loading Responder Console...</p>
            </div>
          </main>
        }
      >
        <ResponderDashboard
          user={user}
          profile={profile}
          responderProfile={responderProfile}
          onResponderProfileUpdate={setResponderProfile}
          onSelectView={navigateToView}
          onLogout={handleLogout}
        />
      </Suspense>
    );
  }

  return (
    <main className="app">
      <header className="topbar">
        <a className="brand" href="#citizen" onClick={() => navigateToView("citizen")}>
          <BrandMark size={38} />
          <span>SAHAAYA</span>
        </a>
        <div className="account-area">
          <span
            className={`network-pill ${isOnline ? "online" : "offline"}`}
            title={isOnline ? "Connected to network" : "You are offline"}
          >
            <span className="network-dot" aria-hidden="true" />
            {isOnline ? "Online" : "Offline"}
          </span>
          <span className="role-pill">
            {isAdmin ? "Admin" : isVerifiedResponder ? "Responder" : "Citizen"}
          </span>
          <button className="logout-button" onClick={handleLogout}>
            Log out
          </button>
        </div>
      </header>

      <PortalSwitcher
        activeView="citizen"
        canAccessResponder={canAccessResponderConsole}
        canAccessAdmin={isAdmin}
        onSelectView={navigateToView}
      />

      {!isOnline && (
        <div className="offline-banner" role="alert">
          You appear to be offline. Database submissions require an internet
          connection. For immediate help in India, call <strong>112</strong>.
        </div>
      )}

      {isPendingResponder && (
        <div className="pending-role-banner" role="status">
          Your responder account is awaiting administrator verification. You
          currently have citizen access only.
        </div>
      )}

      <section className="hero">
        <div className="eyebrow">
          <span className="live-dot" />
          HERE WHEN YOU NEED HELP
        </div>

        <h1>
          Help is closer
          <br />
          <span>than you think.</span>
        </h1>

        <p className="hero-text">
          A simple way to request help and share your location
          during an emergency.
        </p>

        <div className="sos-area">
          <div className={`sos-ring-wrap ${sosActive ? "active" : ""}`}>
            <button
              className={`sos-button ${sosActive ? "active" : ""}`}
              onClick={sosActive ? cancelSOS : activateSOS}
              disabled={incidentLoading}
            >
              <span className="sos-icon">!</span>
              <strong>
                {incidentLoading
                  ? "WAIT..."
                  : sosActive
                    ? "CANCEL"
                    : "SOS"}
              </strong>
              <small>
                {sosActive ? "Tap to cancel demo" : "Tap for demo alert"}
              </small>
            </button>
          </div>
          <p className="sos-note">
            Safe demo mode: pressing SOS opens a confirmation dialog before
            saving any record.
          </p>
        </div>

        <div className="how-it-works" aria-label="How SOS works">
          <div className="how-step">
            <span className="how-step-num">1</span>
            <div>
              <strong>Confirm alert</strong>
              <p>Review what happens before sending</p>
            </div>
          </div>
          <div className="how-step">
            <span className="how-step-num">2</span>
            <div>
              <strong>Consent-based GPS</strong>
              <p>Attach coordinates &amp; accuracy</p>
            </div>
          </div>
          <div className="how-step">
            <span className="how-step-num">3</span>
            <div>
              <strong>Track status</strong>
              <p>Follow or cancel your demo report</p>
            </div>
          </div>
        </div>
      </section>

      <section
        className={`status-card ${sosActive ? "active" : incidentError ? "error" : ""}`}
      >
        <div className="status-icon">
          {incidentLoading ? "…" : incidentError ? "!" : sosActive ? "!" : "✓"}
        </div>
        <div>
          <strong>Emergency status</strong>
          <p>{status}</p>
          {incidentError && (
            <p className="auth-error status-alert" role="alert">
              {incidentError}
            </p>
          )}
          {activeIncidentId && (
            <div className="status-meta">
              <span>
                Ref: <strong>{String(activeIncidentId).slice(0, 8)}</strong>
              </span>
              <span>
                State: <strong>{activeIncidentStatus}</strong>
              </span>
              <span>
                GPS:{" "}
                <strong>
                  {activeIncidentCoords
                    ? `${activeIncidentCoords.latitude.toFixed(5)}, ${activeIncidentCoords.longitude.toFixed(5)}${
                        activeIncidentCoords.accuracy !== null &&
                        activeIncidentCoords.accuracy !== undefined
                          ? ` (±${Math.round(activeIncidentCoords.accuracy)} m)`
                          : ""
                      }`
                    : "Not captured"}
                </strong>
              </span>
            </div>
          )}
        </div>
      </section>

      <section className="details-grid">
        <article className="info-card">
          <div className="card-icon blue">⌖</div>
          <h2>Your location</h2>
          <p>{location}</p>
          {locationCoords && locationCoords.accuracy !== null && (
            <p className="location-accuracy">
              Accuracy: ±{locationCoords.accuracy} meters
            </p>
          )}
          {locationCoords && (
            <IncidentMap
              latitude={locationCoords.latitude}
              longitude={locationCoords.longitude}
              accuracy={locationCoords.accuracy}
              label="Your current location"
              variant="location"
              height={190}
            />
          )}
          {locationError && (
            <p className="auth-error" role="alert">
              {locationError}
            </p>
          )}
          <div className="location-actions">
            <button
              className="text-button"
              onClick={shareLocation}
              disabled={locationLoading || incidentLoading}
            >
              {locationLoading ? "Getting location..." : "Share my location →"}
            </button>
            {locationCoords && (
              <button
                type="button"
                className="copy-coords-button"
                onClick={() =>
                  copyCoordinates(
                    locationCoords.latitude,
                    locationCoords.longitude
                  )
                }
              >
                Copy coords
              </button>
            )}
          </div>
        </article>

        <article className="info-card">
          <div className="card-icon green">♡</div>
          <h2>Trusted contacts</h2>
          <p>Add people you trust to your emergency contact list.</p>

          <form className="contact-form" onSubmit={addContact}>
            <input
              type="text"
              placeholder="Contact name"
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              required
            />

            <input
              type="tel"
              placeholder="10-digit mobile number"
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
              pattern="[0-9]{10}"
              maxLength={10}
              required
            />

            <button type="submit" className="add-button">
              + Add contact
            </button>
          </form>

          <div className="contact-list">
            {contactsLoading && <p>Loading your contacts...</p>}

{contactError && (
  <p className="auth-error" role="alert">
    {contactError}
  </p>
)}
            {contacts.map((contact) => {
              const isEditing = editingContactId === contact.id;

              return (
                <div className="contact-item" key={contact.id}>
                  {isEditing ? (
                    <form
                      className="contact-edit-form"
                      onSubmit={saveEditContact}
                    >
                      <input
                        type="text"
                        placeholder="Contact name"
                        value={editingContactName}
                        onChange={(e) => setEditingContactName(e.target.value)}
                        required
                      />
                      <input
                        type="tel"
                        placeholder="10-digit mobile number"
                        value={editingContactPhone}
                        onChange={(e) => setEditingContactPhone(e.target.value)}
                        pattern="[0-9]{10}"
                        maxLength={10}
                        required
                      />
                      <div className="contact-actions">
                        <button
                          type="submit"
                          className="text-button"
                          disabled={contactSaving}
                        >
                          {contactSaving ? "Saving..." : "Save"}
                        </button>
                        <button
                          type="button"
                          className="remove-button"
                          disabled={contactSaving}
                          onClick={cancelEditContact}
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : (
                    <>
                      <div>
                        <strong>{contact.name}</strong>
                        <p>{contact.phone}</p>
                      </div>

                      <div className="contact-actions">
                        <button
                          type="button"
                          className="text-button"
                          onClick={() => startEditContact(contact)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="remove-button"
                          onClick={() => removeContact(contact.id)}
                        >
                          Remove
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })}

            {!contactsLoading && contacts.length === 0 && (
              <p>No trusted contacts added yet.</p>
            )}
          </div>
        </article>
      </section>

      <CrashDetectionPanel
        user={user}
        getCurrentLocation={getCurrentLocation}
        onIncidentCreated={handleCrashIncidentCreated}
      />

      <section className="history-card">
        <div className="history-header">
          <div>
            <h2>Recent incidents</h2>
            <p>Your latest demo reports and saved GPS details.</p>
          </div>
          <span className="history-count">
            {incidents.length} {incidents.length === 1 ? "report" : "reports"}
          </span>
        </div>

        {incidentsLoading && (
          <p className="history-message">Loading your incident history...</p>
        )}

        {incidentsError && (
          <p className="auth-error" role="alert">
            {incidentsError}
          </p>
        )}

        {!incidentsLoading && !incidentsError && incidents.length === 0 && (
          <p className="history-message">
            No demo incidents recorded yet.
          </p>
        )}

        {!incidentsLoading && incidents.length > 0 && (
          <div className="history-list">
            {incidents.map((incident) => {
              const isExpanded = expandedIncidentId === incident.id;
              const coordsAvailable = hasCoordinates(incident);
              const safeStatusClass = String(incident.status || "pending")
                .toLowerCase()
                .replace(/[^a-z0-9_-]/g, "");

              return (
                <article className="history-item" key={incident.id}>
                  <div className="history-row">
                    <div className="history-main">
                      <div className="history-title-row">
                        <strong>Ref {String(incident.id).slice(0, 8)}</strong>
                        <span className={`status-badge ${safeStatusClass}`}>
                          {String(incident.status || "pending").replace(
                            /_/g,
                            " "
                          )}
                        </span>
                      </div>
                      <p className="history-time">
                        {formatTimestamp(incident.created_at)} · Source:{" "}
                        {incident.source || "manual"}
                      </p>
                    </div>

                    <button
                      type="button"
                      className="text-button history-toggle"
                      aria-expanded={isExpanded}
                      onClick={() =>
                        setExpandedIncidentId(isExpanded ? null : incident.id)
                      }
                    >
                      {isExpanded ? "Hide details" : "View details"}
                    </button>
                  </div>

                  {isExpanded && (
                    <div className="history-details">
                      <p>
                        <strong>Description:</strong>{" "}
                        {incident.description || "No description provided."}
                      </p>
                      <p>
                        <strong>Full reference:</strong> {incident.id}
                      </p>
                      <p>
                        <strong>GPS location:</strong>{" "}
                        {coordsAvailable
                          ? `${incident.latitude.toFixed(5)}, ${incident.longitude.toFixed(5)}${
                              incident.location_accuracy !== null &&
                              incident.location_accuracy !== undefined
                                ? ` (±${Math.round(incident.location_accuracy)} m)`
                                : ""
                            }`
                          : "Not captured"}
                      </p>

                      {coordsAvailable && (
                        <IncidentMap
                          latitude={incident.latitude}
                          longitude={incident.longitude}
                          accuracy={incident.location_accuracy}
                          label={`Incident ${String(incident.id).slice(0, 8)}`}
                          variant="incident"
                          height={210}
                        />
                      )}

                      <div className="history-actions">
                        {coordsAvailable && (
                          <>
                            <a
                              className="map-link"
                              href={getOpenStreetMapUrl(
                                incident.latitude,
                                incident.longitude
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              Open in OpenStreetMap →
                            </a>
                            <button
                              type="button"
                              className="copy-coords-button"
                              onClick={() =>
                                copyCoordinates(
                                  incident.latitude,
                                  incident.longitude
                                )
                              }
                            >
                              Copy coords
                            </button>
                          </>
                        )}

                        {incident.status === "pending" && (
                          <button
                            type="button"
                            className="remove-button"
                            disabled={incidentLoading}
                            onClick={() => cancelIncidentById(incident.id)}
                          >
                            {incidentLoading
                              ? "Cancelling..."
                              : "Cancel demo incident"}
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="help-strip">
        <div>
          <strong>Need immediate assistance?</strong>
          <p>In India, call 112 for emergency assistance.</p>
        </div>
        <a href="tel:112" className="call-button">
          Call 112
        </a>
      </section>

      <footer>
        <span>SAHAAYA</span>
        <span>
          Technology may detect an emergency. Humanity makes the difference.
        </span>
      </footer>

      <SosConfirmDialog
        open={sosDialogOpen}
        loading={incidentLoading}
        onCancel={() => setSosDialogOpen(false)}
        onConfirm={confirmSOS}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </main>
  );
}

export default App;
