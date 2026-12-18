import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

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

  const hasValidCoords =
    Number.isFinite(latitude) && Number.isFinite(longitude);

  useEffect(() => {
    if (!hasValidCoords || !containerRef.current) {
      return;
    }

    const map = L.map(containerRef.current, {
      center: [latitude, longitude],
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
    }, 60);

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

    if (Number.isFinite(accuracy) && accuracy > 0) {
      L.circle([latitude, longitude], {
        radius: accuracy,
        color,
        fillColor: color,
        fillOpacity: 0.14,
        weight: 1.5,
      }).addTo(layerGroup);
    }

    const popupContent = document.createElement("span");
    popupContent.textContent =
      Number.isFinite(accuracy) && accuracy > 0
        ? `${label} (±${Math.round(accuracy)} m)`
        : label;

    L.circleMarker([latitude, longitude], {
      radius: 8,
      color: "#ffffff",
      weight: 3,
      fillColor: color,
      fillOpacity: 1,
    })
      .bindPopup(popupContent)
      .addTo(layerGroup);

    map.setView([latitude, longitude], 16, { animate: false });
  }, [hasValidCoords, latitude, longitude, accuracy, label, variant]);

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
