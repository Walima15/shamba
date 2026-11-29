"use client";

import { CircleMarker, MapContainer, Popup, TileLayer } from "react-leaflet";
import "leaflet/dist/leaflet.css";
type MapDevice = {
  publicKey: string;
  lat: number;
  lon: number;
  sensorType: string;
  accuracyPoints: number;
  uptimePoints: number;
  slots: { flagged: boolean }[];
};

export function DeviceMap({ devices }: { devices: MapDevice[] }) {
  return (
    <MapContainer center={[-15.4167, 28.2833]} zoom={12} className="h-full w-full" scrollWheelZoom={false}>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      {devices.map((device) => {
        const flagged = device.slots.some((slot) => slot.flagged);
        return (
          <CircleMarker
            key={device.publicKey}
            center={[device.lat, device.lon]}
            radius={9}
            pathOptions={{ color: flagged ? "#8c4a32" : "#2f5d3a", fillOpacity: 0.85 }}
          >
            <Popup>
              <strong>{device.publicKey.slice(0, 4)}…{device.publicKey.slice(-4)}</strong>
              <br />
              {device.sensorType}
              <br />
              {device.accuracyPoints} accuracy · {device.uptimePoints} uptime
            </Popup>
          </CircleMarker>
        );
      })}
    </MapContainer>
  );
}
