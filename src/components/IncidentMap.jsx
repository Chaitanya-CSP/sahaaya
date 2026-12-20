import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

function toValidCoord(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function IncidentMap({
  latitude,
  longitude,
  accuracy = null,
  label = "Captured location",
  variant = "location",
  height = 220,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerGroupRef = useRef(null);

  const lat = toValidCoord(latitude);
  const lng = toValidCoord(longitude);
  const acc = toValidCoord(accuracy);
  const hasValidCoords = lat !== null && lng !== null;

  useEffect(() => {
    if (!hasValidCoords || !containerRef.current) {
      return;
    }

    const map = L.map(containerRef.current, {
      center: [lat, lng],
      zoom: 16,
      scrollWheelZoom: false,
    });

    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(map);

    const layerGroup = L.layerGroup().addTo(map);

    mapRef.current = map;
    layerGroupRef.current = layerGroup;

    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 80);

    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
    // Initialize map once per mount when coordinates become valid.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasValidCoords]);

  useEffect(() => {
    if (!hasValidCoords || !mapRef.current || !layerGroupRef.current) {
      return;
    }

    const map = mapRef.current;
    const layerGroup = layerGroupRef.current;
    const color = variant === "incident" ? "#dc3545" : "#2878d0";

    layerGroup.clearLayers();

    if (acc !== null && acc > 0) {
      L.circle([lat, lng], {
        radius: acc,
        color,
        fillColor: color,
        fillOpacity: 0.14,
        weight: 1.5,
      }).addTo(layerGroup);
    }

    const popupContent = document.createElement("span");
    popupContent.textContent =
      acc !== null && acc > 0 ? `${label} (±${Math.round(acc)} m)` : label;

    L.circleMarker([lat, lng], {
      radius: 8,
      color: "#ffffff",
      weight: 3,
      fillColor: color,
      fillOpacity: 1,
    })
      .bindPopup(popupContent)
      .addTo(layerGroup);

    map.setView([lat, lng], 16, { animate: false });
    window.setTimeout(() => {
      map.invalidateSize();
    }, 60);
  }, [hasValidCoords, lat, lng, acc, label, variant]);

  if (!hasValidCoords) {
    return (
      <div className="map-empty" role="status">
        No GPS coordinates available to display on the map.
      </div>
    );
  }

  return (
    <div className="map-wrapper">
      <div
        ref={containerRef}
        className="incident-map"
        style={{ height: `${height}px` }}
        aria-label={label}
      />
      <p className="map-caption">
        Approximate position shown with accuracy circle when available.
      </p>
    </div>
  );
}

export default IncidentMap;
