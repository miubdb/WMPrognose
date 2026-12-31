// Erzeugt assets.js: QR-Code (Beispieladresse) und Europakarte (Natural Earth, gemeinfrei). Aufruf: node prototype/build-assets.mjs
import QR from 'qrcode'; import { geoMercator, geoPath } from 'd3-geo'; import { feature, mesh } from 'topojson-client';
import { readFileSync, writeFileSync } from 'node:fs';
const w = JSON.parse(readFileSync('node_modules/world-atlas/countries-50m.json', 'utf8')), W = 900, H = 640;
const pr = geoMercator().center([12, 52.5]).scale(760).translate([W / 2, H / 2]).clipExtent([[-5, -5], [W + 5, H + 5]]); const path = geoPath(pr).digits(1);
const qr = QR.create('http://192.168.178.42:8080/play/K7QM', { errorCorrectionLevel: 'M' }).modules; let d = '';
for (let y = 0; y < qr.size; y++) for (let x = 0; x < qr.size; x++) if (qr.get(y, x)) d += `M${x} ${y}h1v1h-1z`;
writeFileSync('prototype/assets.js', `// GENERIERT von build-assets.mjs\nconst QR={n:${qr.size},d:${JSON.stringify(d)}};\nconst MAP={w:${W},h:${H},scale:760,lon:12,lat:52.5,land:${JSON.stringify(path(feature(w, w.objects.land)))},borders:${JSON.stringify(path(mesh(w, w.objects.countries, (a, b) => a !== b)))}};\n`);
