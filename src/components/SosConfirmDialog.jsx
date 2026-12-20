import { useEffect, useRef, useState } from "react";

const INCIDENT_TYPES = [
  "Road accident",
  "Medical emergency",
  "Vehicle breakdown",
  "Unsafe situation",
];

function SosConfirmDialog({ open, loading, onCancel, onConfirm }) {
  const dialogRef = useRef(null);
  const [selectedType, setSelectedType] = useState("Road accident");
  const [note, setNote] = useState("");
  const [includeGps, setIncludeGps] = useState(true);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  function handleDialogClose() {
    if (dialogRef.current) {
      dialogRef.current.returnValue = "";
    }
    onCancel();
  }

  function handleSubmit(event) {
    event.preventDefault();
    const detailText = note.trim();
    const description = detailText
      ? `${selectedType}: ${detailText} (simulated demo SOS)`
      : `Citizen activated a simulated SOS alert (${selectedType}).`;

    onConfirm({
      includeGps,
      description,
      incidentType: selectedType,
    });
  }

  return (
    <dialog
      ref={dialogRef}
      className="sos-dialog"
      aria-labelledby="sos-dialog-title"
      onClose={handleDialogClose}
    >
      <form className="sos-dialog-content" onSubmit={handleSubmit}>
        <div className="sos-dialog-header">
          <span className="sos-dialog-badge">DEMO CONFIRMATION</span>
          <h1 id="sos-dialog-title">Send simulated SOS alert?</h1>
          <p className="sos-dialog-subtitle">
            No ambulances, hospitals, government services, or trusted contacts
            will be notified. This creates a demo incident record only.
          </p>
        </div>

        <ol className="sos-dialog-steps">
          <li>
            <strong>Location consent:</strong> If enabled below, your browser
            asks permission to capture your GPS coordinates and accuracy.
          </li>
          <li>
            <strong>Record saved:</strong> A <code>pending</code> demo incident
            is saved securely in Supabase.
          </li>
          <li>
            <strong>Track or cancel:</strong> You receive a reference ID and can
            cancel anytime.
          </li>
        </ol>

        <div className="sos-dialog-field">
          <label htmlFor="sos-incident-type">Incident type</label>
          <div className="sos-type-chips" role="group" aria-label="Incident type">
            {INCIDENT_TYPES.map((type) => (
              <button
                key={type}
                type="button"
                className={`sos-type-chip ${selectedType === type ? "active" : ""}`}
                onClick={() => setSelectedType(type)}
              >
                {type}
              </button>
            ))}
          </div>
        </div>

        <div className="sos-dialog-field">
          <label htmlFor="sos-note-input">Optional note</label>
          <textarea
            id="sos-note-input"
            rows={2}
            maxLength={240}
            placeholder="Example: Near main junction, minor collision..."
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>

        <label className="sos-consent-row">
          <input
            type="checkbox"
            checked={includeGps}
            onChange={(e) => setIncludeGps(e.target.checked)}
          />
          <span>
            Request and attach my current GPS location &amp; accuracy with this
            demo report
          </span>
        </label>

        <div className="sos-dialog-actions">
          <button
            type="button"
            className="logout-button sos-cancel-btn"
            onClick={onCancel}
            disabled={loading}
            autoFocus
          >
            Cancel
          </button>
          <button
            type="submit"
            className="sos-submit-btn"
            disabled={loading}
          >
            {loading ? "Creating..." : "Create demo incident"}
          </button>
        </div>

        <p className="sos-dialog-real-help">
          In a real emergency in India?{" "}
          <a href="tel:112">Call 112 directly</a>.
        </p>
      </form>
    </dialog>
  );
}

export default SosConfirmDialog;
