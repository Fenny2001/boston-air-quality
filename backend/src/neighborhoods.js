// Boston neighborhoods with approximate coordinates and stylized map positions
// (x/y are percentages for the frontend's schematic Boston grid, roughly geographic).
export const NEIGHBORHOODS = [
  { id: "downtown", name: "Downtown", lat: 42.3601, lon: -71.0589, x: 56, y: 42, note: "Financial District / Government Center" },
  { id: "back-bay", name: "Back Bay", lat: 42.3503, lon: -71.081, x: 44, y: 50, note: "Newbury St / Copley" },
  { id: "south-boston", name: "South Boston", lat: 42.338, lon: -71.047, x: 62, y: 62, note: "Seaport / Broadway" },
  { id: "dorchester", name: "Dorchester", lat: 42.301, lon: -71.067, x: 55, y: 82, note: "Fields Corner / Ashmont" },
  { id: "roxbury", name: "Roxbury", lat: 42.324, lon: -71.085, x: 42, y: 70, note: "Nubian Square" },
  { id: "east-boston", name: "East Boston", lat: 42.375, lon: -71.025, x: 78, y: 30, note: "Logan Airport / Maverick" },
  { id: "charlestown", name: "Charlestown", lat: 42.378, lon: -71.06, x: 55, y: 24, note: "Bunker Hill" },
  { id: "jamaica-plain", name: "Jamaica Plain", lat: 42.31, lon: -71.11, x: 26, y: 78, note: "Centre St / Jamaica Pond" },
];

export function aqiCategory(aqi) {
  if (aqi == null || Number.isNaN(aqi)) return { label: "Unknown", color: "#94a3b8", level: 0, guidance: "No current reading available." };
  if (aqi <= 50) return { label: "Good", color: "#00e400", level: 1, guidance: "Air quality is satisfactory; enjoy outdoor activities as usual." };
  if (aqi <= 100) return { label: "Moderate", color: "#ffff00", level: 2, guidance: "Acceptable for most people. Unusually sensitive people should consider reducing prolonged outdoor exertion." };
  if (aqi <= 150) return { label: "Unhealthy for Sensitive Groups", color: "#ff7e00", level: 3, guidance: "Sensitive groups (asthma, heart/lung conditions, children, older adults) should reduce prolonged outdoor exertion." };
  if (aqi <= 200) return { label: "Unhealthy", color: "#ff0000", level: 4, guidance: "Everyone may begin to feel effects. Reduce prolonged outdoor exertion; sensitive groups should avoid it." };
  if (aqi <= 300) return { label: "Very Unhealthy", color: "#8f3f97", level: 5, guidance: "Health alert: avoid outdoor exertion, keep windows closed, consider a well-fitting mask outdoors." };
  return { label: "Hazardous", color: "#7e0023", level: 6, guidance: "Emergency conditions: avoid all outdoor exertion and stay indoors where possible." };
}

// US AQI from PM2.5 (µg/m³) using EPA breakpoints — used for forecasts, where
// only PM2.5 is predicted. 2024 EPA breakpoints.
const PM25_BREAKPOINTS = [
  [0.0, 9.0, 0, 50], [9.1, 35.4, 51, 100], [35.5, 55.4, 101, 150],
  [55.5, 125.4, 151, 200], [125.5, 225.4, 201, 300], [225.5, 500.4, 301, 500],
];
export function pm25ToAqi(pm) {
  if (pm == null || Number.isNaN(pm)) return null;
  const c = Math.max(0, pm);
  for (const [lo, hi, aLo, aHi] of PM25_BREAKPOINTS) {
    if (c <= hi) return Math.round(((aHi - aLo) / (hi - lo)) * (c - lo) + aLo);
  }
  return 500;
}
