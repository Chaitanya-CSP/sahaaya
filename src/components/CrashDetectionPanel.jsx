import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";

const DEFAULT_THRESHOLDS = {
  impactMs2: 28,
  decelMs2: 18,
  tiltDeg: 45,
  countdownSec: 15,
};

function evaluateSignals(sample, thresholds) {
  const checks = [
    {
      id: "impact",
      label: "Peak acceleration",
      value: `${sample.impactMs2.toFixed(1)} m/s²`,
      threshold: `≥ ${thresholds.impactMs2} m/s²`,
      passed: sample.impactMs2 >= thresholds.impactMs2,
      weight: 2,
    },
    {
      id: "decel",
      label: "Sudden deceleration",
      value: `${sample.decelMs2.toFixed(1)} m/s²`,
      threshold: `≥ ${thresholds.decelMs2} m/s²`,
      passed: sample.decelMs2 >= thresholds.decelMs2,
      weight: 2,
    },
    {
      id: "tilt",
      label: "Orientation change",
      value: `${Math.round(sample.tiltDeg)}°`,
      threshold: `≥ ${thresholds.tiltDeg}°`,
      passed: sample.tiltDeg >= thresholds.tiltDeg,
      weight: 1,
    },
    {
      id: "repeat",
      label: "Repeated sensor hits",
      value: `${sample.repeatedHits}`,
      threshold: "≥ 2 hits",
      passed: sample.repeatedHits >= 2,
      weight: 1,
    },
  ];

  const score = checks.reduce(
    (total, check) => total + (check.passed ? check.weight : 0),
    0
  );
  const maxScore = checks.reduce((total, check) => total + check.weight, 0);
  const triggerThreshold = 3;
  const needsConfirmation = score >= triggerThreshold;
  const priority = score >= 5 ? "critical" : "high";

  return { checks, score, maxScore, triggerThreshold, needsConfirmation, priority };
}

function CrashDetectionPanel({ user, getCurrentLocation, onIncidentCreated }) {
  const [thresholds, setThresholds] = useState(DEFAULT_THRESHOLDS);
  const [showConfig, setShowConfig] = useState(false);

  const [monitoring, setMonitoring] = useState(false);
  const [sensorStatus, setSensorStatus] = useState(
    typeof window !== "undefined" && "DeviceMotionEvent" in window
      ? "Sensor API available (press Start monitoring or use Demo simulation)."
      : "Motion sensors not detected on this device. Use Demo simulation below."
  );

  const [lastSample, setLastSample] = useState(null);
  const [lastEvaluation, setLastEvaluation] = useState(null);
  const [falseAlarmCount, setFalseAlarmCount] = useState(0);

  const [pendingAlert, setPendingAlert] = useState(null);
  const [countdown, setCountdown] = useState(DEFAULT_THRESHOLDS.countdownSec);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [submitMessage, setSubmitMessage] = useState("");

  const latestTiltRef = useRef(0);
  const previousAccelRef = useRef(null);
  const hitTimestampsRef = useRef([]);
  const submittingRef = useRef(false);

  const confirmAndCreateIncident = useCallback(
    async (alertData) => {
      if (!alertData || submittingRef.current) return;
      submittingRef.current = true;
      setSubmitting(true);
      setSubmitError("");
      setSubmitMessage("");

      let coords;
      try {
        coords = await getCurrentLocation();
      } catch {
        coords = null;
      }

      const description = `${
        alertData.sample.simulated
          ? "[SIMULATED CRASH DETECTION]"
          : "[SENSOR CRASH DETECTION DEMO]"
      } Rule score ${alertData.evaluation.score}/${alertData.evaluation.maxScore}. Peak ${alertData.sample.impactMs2.toFixed(1)} m/s², decel ${alertData.sample.decelMs2.toFixed(1)} m/s², tilt ${Math.round(alertData.sample.tiltDeg)}°.`;

      const { data: incident, error: incidentError } = await supabase
        .from("incidents")
        .insert({
          user_id: user.id,
          status: "pending",
          source: alertData.sample.simulated
            ? "crash_detection_demo"
            : "crash_detection_sensor",
          priority: alertData.evaluation.priority,
          description,
          latitude: coords ? coords.latitude : null,
          longitude: coords ? coords.longitude : null,
          location_accuracy: coords ? coords.accuracy : null,
        })
        .select()
        .single();

      if (incidentError) {
        submittingRef.current = false;
        setSubmitting(false);
        setSubmitError(
          "Unable to create demo crash incident: " + incidentError.message
        );
        return;
      }

      const eventMeta = {
        simulated: alertData.sample.simulated,
        rule_score: alertData.evaluation.score,
        max_score: alertData.evaluation.maxScore,
        thresholds: alertData.thresholds,
      };

      const { error: sensorError } = await supabase
        .from("sensor_events")
        .insert([
          {
            incident_id: incident.id,
            sensor_type: "accelerometer_peak",
            sensor_value: alertData.sample.impactMs2,
            metadata: eventMeta,
          },
          {
            incident_id: incident.id,
            sensor_type: "deceleration_delta",
            sensor_value: alertData.sample.decelMs2,
            metadata: eventMeta,
          },
          {
            incident_id: incident.id,
            sensor_type: "orientation_tilt_deg",
            sensor_value: alertData.sample.tiltDeg,
            metadata: eventMeta,
          },
        ]);

      submittingRef.current = false;
      setSubmitting(false);
      setPendingAlert(null);

      if (sensorError) {
        setSubmitError(
          "Demo incident created, but sensor readings failed to save: " +
            sensorError.message
        );
      } else {
        setSubmitMessage(
          `Confirmed demo incident created (Ref ${String(incident.id).slice(0, 8)})${
            coords ? " with GPS" : " without GPS"
          } and sensor readings saved. No real emergency alert was sent.`
        );
      }

      onIncidentCreated(incident);
    },
    [getCurrentLocation, onIncidentCreated, user.id]
  );

  // Countdown tick while confirmation screen is active
  useEffect(() => {
    if (!pendingAlert || submitting) {
      return;
    }

    if (countdown <= 0) {
      const timer = window.setTimeout(() => {
        confirmAndCreateIncident(pendingAlert);
      }, 0);
      return () => window.clearTimeout(timer);
    }

    const timer = window.setTimeout(() => {
      setCountdown((prev) => prev - 1);
    }, 1000);

    return () => window.clearTimeout(timer);
  }, [pendingAlert, countdown, submitting, confirmAndCreateIncident]);

  const handleSample = useCallback(
    (sample) => {
      const evaluation = evaluateSignals(sample, thresholds);
      setLastSample(sample);
      setLastEvaluation(evaluation);
      setSubmitError("");
      setSubmitMessage("");

      if (evaluation.needsConfirmation && !pendingAlert && !submittingRef.current) {
        setCountdown(thresholds.countdownSec);
        setPendingAlert({
          sample,
          evaluation,
          thresholds: { ...thresholds },
        });
      }
    },
    [thresholds, pendingAlert]
  );

  // Live browser DeviceMotion & DeviceOrientation listeners
  useEffect(() => {
    if (!monitoring) {
      return;
    }

    function onOrientation(event) {
      const beta = Number.isFinite(event.beta) ? Math.abs(event.beta) : 0;
      const gamma = Number.isFinite(event.gamma) ? Math.abs(event.gamma) : 0;
      latestTiltRef.current = Math.max(beta, gamma);
    }

    function onMotion(event) {
      const accel =
        event.accelerationIncludingGravity || event.acceleration || null;
      if (!accel) return;

      const x = Number.isFinite(accel.x) ? accel.x : 0;
      const y = Number.isFinite(accel.y) ? accel.y : 0;
      const z = Number.isFinite(accel.z) ? accel.z : 0;
      const magnitude = Math.sqrt(x * x + y * y + z * z);

      const prevMag =
        previousAccelRef.current !== null ? previousAccelRef.current : magnitude;
      const decel = Math.abs(magnitude - prevMag);
      previousAccelRef.current = magnitude;

      const now = Date.now();
      hitTimestampsRef.current = hitTimestampsRef.current.filter(
        (ts) => now - ts < 2500
      );

      if (magnitude >= thresholds.impactMs2 || decel >= thresholds.decelMs2) {
        hitTimestampsRef.current.push(now);
        handleSample({
          label: "Live device motion event",
          impactMs2: magnitude,
          decelMs2: decel,
          tiltDeg: latestTiltRef.current,
          repeatedHits: hitTimestampsRef.current.length,
          simulated: false,
        });
      }
    }

    window.addEventListener("deviceorientation", onOrientation);
    window.addEventListener("devicemotion", onMotion);

    return () => {
      window.removeEventListener("deviceorientation", onOrientation);
      window.removeEventListener("devicemotion", onMotion);
    };
  }, [monitoring, thresholds, handleSample]);

  async function toggleMonitoring() {
    if (monitoring) {
      setMonitoring(false);
      setSensorStatus("Sensor monitoring stopped.");
      return;
    }

    if (typeof window === "undefined" || !("DeviceMotionEvent" in window)) {
      setSensorStatus(
        "This browser does not expose motion sensors. Use Demo simulation buttons below."
      );
      return;
    }

    // iOS 13+ requires explicit permission prompt
    if (typeof window.DeviceMotionEvent.requestPermission === "function") {
      try {
        const permission = await window.DeviceMotionEvent.requestPermission();
        if (permission !== "granted") {
          setSensorStatus("Motion sensor permission was denied.");
          return;
        }
      } catch {
        setSensorStatus("Unable to request motion sensor permission.");
        return;
      }
    }

    previousAccelRef.current = null;
    hitTimestampsRef.current = [];
    setMonitoring(true);
    setSensorStatus(
      "Listening for motion spikes while this tab stays open (background monitoring is not supported in browsers)."
    );
  }

  function simulateScenario(scenario) {
    if (scenario === "mild_bump") {
      handleSample({
        label: "SIMULATED — Mild road bump",
        impactMs2: 16.4,
        decelMs2: 7.2,
        tiltDeg: 14,
        repeatedHits: 1,
        simulated: true,
      });
    } else if (scenario === "hard_brake_tilt") {
      handleSample({
        label: "SIMULATED — Hard braking + tilt",
        impactMs2: 29.8,
        decelMs2: 20.5,
        tiltDeg: 52,
        repeatedHits: 1,
        simulated: true,
      });
    } else if (scenario === "severe_impact") {
      handleSample({
        label: "SIMULATED — Severe multi-signal impact",
        impactMs2: 41.2,
        decelMs2: 27.6,
        tiltDeg: 68,
        repeatedHits: 3,
        simulated: true,
      });
    }
  }

  function cancelFalseAlarm() {
    if (submitting) return;
    setPendingAlert(null);
    setFalseAlarmCount((count) => count + 1);
    setSubmitMessage(
      "False alarm cancelled. No incident was created in the database."
    );
  }

  function updateThreshold(key, rawValue) {
    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed)) return;
    setThresholds((previous) => ({ ...previous, [key]: parsed }));
  }

  return (
    <section className="history-card crash-panel">
      <div className="history-header">
        <div>
          <h2>Crash detection prototype</h2>
          <p>
            Rule-based, configurable demo — <strong>not</strong> certified or
            medical-grade crash detection.
          </p>
        </div>
        <span className="status-badge acknowledged">Prototype</span>
      </div>

      <p className="crash-disclaimer">
        Web browsers cannot guarantee continuous background sensor monitoring.
        Native Android foreground-service integration is planned for a future
        phase.
      </p>

      <div className="crash-actions-bar">
        <button
          type="button"
          className={monitoring ? "ack-button compact-btn" : "add-button"}
          onClick={toggleMonitoring}
        >
          {monitoring ? "Stop sensor monitoring" : "Start live sensors"}
        </button>

        <button
          type="button"
          className="logout-button"
          onClick={() => setShowConfig((prev) => !prev)}
        >
          {showConfig ? "Hide thresholds" : "Configure thresholds"}
        </button>
      </div>

      <p className="history-time">{sensorStatus}</p>

      {showConfig && (
        <div className="crash-config-grid">
          <label>
            Impact threshold (m/s²)
            <input
              type="number"
              min={10}
              max={80}
              step={1}
              value={thresholds.impactMs2}
              onChange={(e) => updateThreshold("impactMs2", e.target.value)}
            />
          </label>
          <label>
            Deceleration threshold (m/s²)
            <input
              type="number"
              min={5}
              max={60}
              step={1}
              value={thresholds.decelMs2}
              onChange={(e) => updateThreshold("decelMs2", e.target.value)}
            />
          </label>
          <label>
            Tilt threshold (°)
            <input
              type="number"
              min={15}
              max={90}
              step={5}
              value={thresholds.tiltDeg}
              onChange={(e) => updateThreshold("tiltDeg", e.target.value)}
            />
          </label>
          <label>
            Countdown (seconds)
            <input
              type="number"
              min={5}
              max={30}
              step={1}
              value={thresholds.countdownSec}
              onChange={(e) => updateThreshold("countdownSec", e.target.value)}
            />
          </label>
        </div>
      )}

      <div className="crash-sim-section">
        <h3>Demo event simulator (clearly simulated)</h3>
        <div className="crash-sim-buttons">
          <button
            type="button"
            className="sim-btn"
            onClick={() => simulateScenario("mild_bump")}
          >
            Simulate mild bump
          </button>
          <button
            type="button"
            className="sim-btn warn"
            onClick={() => simulateScenario("hard_brake_tilt")}
          >
            Simulate hard brake + tilt
          </button>
          <button
            type="button"
            className="sim-btn danger"
            onClick={() => simulateScenario("severe_impact")}
          >
            Simulate severe impact
          </button>
        </div>
        {falseAlarmCount > 0 && (
          <p className="history-time">
            False alarms cancelled this session:{" "}
            <strong>{falseAlarmCount}</strong>
          </p>
        )}
      </div>

      {submitError && (
        <p className="auth-error status-alert" role="alert">
          {submitError}
        </p>
      )}
      {submitMessage && (
        <p className="auth-success status-alert" role="status">
          {submitMessage}
        </p>
      )}

      {lastEvaluation && lastSample && (
        <div className="crash-eval-box">
          <div className="history-title-row">
            <strong>{lastSample.label}</strong>
            <span
              className={`status-badge ${
                lastEvaluation.needsConfirmation ? "pending" : "resolved"
              }`}
            >
              Score {lastEvaluation.score}/{lastEvaluation.maxScore} —{" "}
              {lastEvaluation.needsConfirmation
                ? "Needs confirmation"
                : "Ignored (below threshold)"}
            </span>
          </div>

          <ul className="signal-check-list">
            {lastEvaluation.checks.map((check) => (
              <li key={check.id} className={check.passed ? "hit" : ""}>
                <span>
                  {check.label}: <strong>{check.value}</strong> ({check.threshold}
                  )
                </span>
                <span>{check.passed ? `+${check.weight}` : "0"}</span>
              </li>
            ))}
          </ul>
          <p className="map-caption">
            Trigger rule: opens confirmation screen when score ≥{" "}
            {lastEvaluation.triggerThreshold}.
          </p>
        </div>
      )}

      {pendingAlert && (
        <div
          className="crash-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="crash-modal-title"
        >
          <div className="crash-modal">
            <p className="crash-modal-eyebrow">
              {pendingAlert.sample.simulated
                ? "SIMULATED CRASH ALERT"
                : "UNUSUAL MOTION DETECTED"}
            </p>
            <h2 id="crash-modal-title">Are you okay?</h2>
            <p className="crash-countdown" aria-live="polite">
              {countdown}s
            </p>
            <p className="crash-modal-desc">
              {pendingAlert.sample.label} scored{" "}
              <strong>
                {pendingAlert.evaluation.score}/
                {pendingAlert.evaluation.maxScore}
              </strong>
              . If you do not cancel before the timer ends, a{" "}
              <strong>demo incident</strong> will be saved to Supabase (no real
              emergency services or contacts are contacted).
            </p>

            <div className="crash-modal-actions">
              <button
                type="button"
                className="ack-button"
                disabled={submitting}
                onClick={cancelFalseAlarm}
              >
                I&apos;m OK — Cancel false alarm
              </button>
              <button
                type="button"
                className="crash-confirm-btn"
                disabled={submitting}
                onClick={() => confirmAndCreateIncident(pendingAlert)}
              >
                {submitting
                  ? "Saving demo incident..."
                  : "Confirm demo incident now"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export default CrashDetectionPanel;
