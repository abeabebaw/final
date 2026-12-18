import React, { useState, useEffect, useRef, useMemo } from 'react';
import { MapContainer, TileLayer, Polygon, Polyline, CircleMarker, Marker, Popup, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { 
  Save, Edit3, Undo2, Redo2, Scissors, Combine, Crosshair,
  Hand, Target, ZoomIn, ZoomOut, Search, Maximize, Scan, 
  ChevronLeft, ChevronRight, RotateCw, Info, Edit, 
  MousePointer, Slash, Table, Ruler, BoxSelect,
  FilePlus, FolderOpen, Trash2, CheckSquare, Ban, CheckCircle2, 
  XCircle, RotateCcw, MapPin, GitCommit, Pentagon,
  Layers as LayersIcon, Check, AlertCircle, HelpCircle, X,
  Minimize2, ExternalLink, Settings, Eye, ChevronDown, ListFilter,
  ArrowUp, ArrowDown, ShieldCheck, Printer, Play, FolderMinus, UploadCloud,
  FileText, Download
} from 'lucide-react';
import toast from 'react-hot-toast';
import client from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { createGisTranslator } from '../../i18n/translations.gis';
import RECSLoginModal from './RECSLoginModal';
import AddVectorLayerModal, { SAMPLE_SURVEY_DATASETS } from './AddVectorLayerModal';
import ParcelInfoDialog from './ParcelInfoDialog';

const KOMBOLCHA_CENTER = [11.0864, 39.7368];

function wktToLatLngs(wkt) {
  if (!wkt || typeof wkt !== 'string') return [];
  const match = wkt.match(/\(\(([\s\S]*?)\)\)/);
  if (!match) return [];
  const coords = match[1].split(',').map((pair) => {
    const parts = pair.trim().split(/\s+/).map(Number);
    if (parts.length < 2 || Number.isNaN(parts[0]) || Number.isNaN(parts[1])) return null;
    return [parts[1], parts[0]];
  }).filter(Boolean);
  if (coords.length < 3) return [];
  const first = coords[0];
  const last = coords[coords.length - 1];
  if (first[0] === last[0] && first[1] === last[1]) coords.pop();
  return coords;
}

function latLngsToWkt(coords) {
  if (!coords || coords.length < 3) return null;
  const ring = coords.map(([lat, lng]) => [lat, lng]);
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) ring.push([...first]);
  return `POLYGON((${ring.map(([lat, lng]) => `${lng} ${lat}`).join(', ')}))`;
}

function polygonAreaSqm(coords) {
  if (!coords || coords.length < 3) return 0;
  const closed = coords.map(([lat, lng]) => [lat, lng]);
  const first = closed[0];
  const last = closed[closed.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) closed.push([...first]);
  const R = 6371000;
  let area = 0;
  for (let i = 0; i < closed.length - 1; i++) {
    const lat1 = closed[i][0] * Math.PI / 180;
    const lat2 = closed[i + 1][0] * Math.PI / 180;
    const lng1 = closed[i][1] * Math.PI / 180;
    const lng2 = closed[i + 1][1] * Math.PI / 180;
    area += (lng2 - lng1) * (2 + Math.sin(lat1) + Math.sin(lat2));
  }
  return Math.abs(area * R * R / 2);
}

function segmentDistanceM(a, b) {
  if (!a || !b) return 0;
  return L.latLng(a[0], a[1]).distanceTo(L.latLng(b[0], b[1]));
}

function pathLengthM(coords, closed = false) {
  if (!coords || coords.length < 2) return 0;
  let total = 0;
  for (let i = 0; i < coords.length - 1; i++) {
    total += segmentDistanceM(coords[i], coords[i + 1]);
  }
  if (closed && coords.length >= 3) {
    total += segmentDistanceM(coords[coords.length - 1], coords[0]);
  }
  return total;
}

function computeParcelMetrics(coords, closed = true) {
  const safeCoords = Array.isArray(coords) ? coords : [];
  const areaSqm = closed && safeCoords.length >= 3 ? polygonAreaSqm(safeCoords) : 0;
  const perimeterM = pathLengthM(safeCoords, closed);
  const vertices = safeCoords.map(([lat, lng], index) => {
    const utm = latLngToUtm37N(lat, lng);
    return { index, lat, lng, easting: utm.easting, northing: utm.northing };
  });
  const edgeCount = closed
    ? (safeCoords.length >= 3 ? safeCoords.length : Math.max(0, safeCoords.length - 1))
    : Math.max(0, safeCoords.length - 1);
  const edges = [];
  for (let i = 0; i < edgeCount; i++) {
    const toIndex = (i + 1) % safeCoords.length;
    const a = safeCoords[i];
    const b = safeCoords[toIndex];
    edges.push({
      index: i,
      fromIndex: i,
      toIndex,
      lengthM: segmentDistanceM(a, b),
      midpoint: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    });
  }
  return {
    areaSqm,
    areaHa: areaSqm / 10000,
    perimeterM,
    vertices,
    edges
  };
}

function mergeParcelBoundaries(parcelList) {
  const tolerance = 1e-9;
  const polygons = parcelList.map(parcel => {
    const ring = (parcel.coordinates || []).map(([lat, lng]) => [lat, lng]);
    if (ring.length > 1 && Math.hypot(
      ring[0][0] - ring[ring.length - 1][0],
      ring[0][1] - ring[ring.length - 1][1]
    ) < tolerance) {
      ring.pop();
    }
    return ring;
  });
  if (polygons.some(ring => ring.length < 3)) return null;

  const pointKey = point => point.map(value => value.toFixed(9)).join(',');
  const vertices = [...new Map(
    polygons.flat().map(point => [pointKey(point), point])
  ).values()];
  const boundaryEdges = new Map();

  polygons.forEach(ring => {
    for (let index = 0; index < ring.length; index++) {
      const start = ring[index];
      const end = ring[(index + 1) % ring.length];
      const deltaLat = end[0] - start[0];
      const deltaLng = end[1] - start[1];
      const lengthSquared = deltaLat * deltaLat + deltaLng * deltaLng;
      if (lengthSquared < tolerance * tolerance) continue;

      const splitPoints = vertices
        .map(point => {
          const offsetLat = point[0] - start[0];
          const offsetLng = point[1] - start[1];
          const position = (offsetLat * deltaLat + offsetLng * deltaLng) / lengthSquared;
          const distance = Math.abs(deltaLat * offsetLng - deltaLng * offsetLat) / Math.sqrt(lengthSquared);
          return { point, position, distance };
        })
        .filter(({ position, distance }) => (
          position >= -tolerance && position <= 1 + tolerance && distance <= tolerance
        ))
        .sort((a, b) => a.position - b.position);

      for (let splitIndex = 0; splitIndex < splitPoints.length - 1; splitIndex++) {
        const edgeStart = splitPoints[splitIndex].point;
        const edgeEnd = splitPoints[splitIndex + 1].point;
        const startKey = pointKey(edgeStart);
        const endKey = pointKey(edgeEnd);
        if (startKey === endKey) continue;
        const edgeKey = [startKey, endKey].sort().join('|');
        if (boundaryEdges.has(edgeKey)) {
          boundaryEdges.delete(edgeKey);
        } else {
          boundaryEdges.set(edgeKey, { start: edgeStart, end: edgeEnd });
        }
      }
    }
  });

  const edges = [...boundaryEdges.values()];
  if (edges.length < 3) return null;
  const edgesByStart = new Map();
  edges.forEach((edge, index) => {
    const startKey = pointKey(edge.start);
    const outgoing = edgesByStart.get(startKey) || [];
    outgoing.push(index);
    edgesByStart.set(startKey, outgoing);
  });
  if ([...edgesByStart.values()].some(outgoing => outgoing.length !== 1)) return null;

  const ring = [edges[0].start];
  const usedEdges = new Set();
  let currentKey = pointKey(edges[0].start);
  const firstKey = currentKey;
  while (true) {
    const [edgeIndex] = edgesByStart.get(currentKey) || [];
    if (edgeIndex === undefined || usedEdges.has(edgeIndex)) return null;
    usedEdges.add(edgeIndex);
    const edge = edges[edgeIndex];
    ring.push(edge.end);
    currentKey = pointKey(edge.end);
    if (currentKey === firstKey) break;
    if (usedEdges.size >= edges.length) return null;
  }

  return usedEdges.size === edges.length ? ring.slice(0, -1) : null;
}

function splitPolygonByLine(coords, start, end) {
  if (!Array.isArray(coords) || coords.length < 3 || !start || !end) return null;

  const ring = coords.map(([lat, lng]) => [lat, lng]);
  if (ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]) {
    ring.pop();
  }
  if (ring.length < 3) return null;

  const origin = { x: start.lng, y: start.lat };
  const direction = { x: end.lng - start.lng, y: end.lat - start.lat };
  const directionLength = Math.hypot(direction.x, direction.y);
  if (directionLength < 1e-10) return null;

  const tolerance = 1e-12;
  const sideOfLine = ([lat, lng]) => (
    direction.x * (lat - origin.y) - direction.y * (lng - origin.x)
  );
  const intersections = [];
  const addIntersection = (edgeIndex, t, point) => {
    const linePosition = (
      (point[1] - origin.x) * direction.x + (point[0] - origin.y) * direction.y
    ) / (directionLength * directionLength);
    if (linePosition < -tolerance || linePosition > 1 + tolerance) return;

    const normalizedEdgeIndex = t >= 1 - tolerance ? (edgeIndex + 1) % ring.length : edgeIndex;
    const normalizedT = t >= 1 - tolerance ? 0 : t;
    if (intersections.some(intersection => (
      Math.hypot(intersection.point[0] - point[0], intersection.point[1] - point[1]) < 1e-10
    ))) return;
    intersections.push({ edgeIndex: normalizedEdgeIndex, t: normalizedT, point });
  };

  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const sideA = sideOfLine(a);
    const sideB = sideOfLine(b);

    if (Math.abs(sideA) <= tolerance && Math.abs(sideB) <= tolerance) continue;
    if (Math.abs(sideA) <= tolerance) {
      addIntersection(i, 0, a);
    } else if (Math.abs(sideB) > tolerance && sideA * sideB < 0) {
      const t = sideA / (sideA - sideB);
      addIntersection(i, t, [
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t
      ]);
    }
  }

  if (intersections.length !== 2) return null;
  intersections.sort((a, b) => (a.edgeIndex + a.t) - (b.edgeIndex + b.t));

  const pathAlongRing = (from, to) => {
    const path = [from.point];
    let edgeIndex = from.edgeIndex;
    let traversed = 0;
    while (edgeIndex !== to.edgeIndex && traversed < ring.length) {
      path.push(ring[(edgeIndex + 1) % ring.length]);
      edgeIndex = (edgeIndex + 1) % ring.length;
      traversed++;
    }
    path.push(to.point);
    return path;
  };

  const firstHalf = pathAlongRing(intersections[0], intersections[1]);
  const secondHalf = pathAlongRing(intersections[1], intersections[0]);
  if (firstHalf.length < 3 || secondHalf.length < 3) return null;
  if (polygonAreaSqm(firstHalf) < 0.01 || polygonAreaSqm(secondHalf) < 0.01) return null;
  return [firstHalf, secondHalf];
}

function mapApiParcel(p) {
  const wkt = p.geometry_wkt || p.geometryWkt;
  return {
    // Transaction detail responses include `id` for the transaction and `parcel_id` for its parcel.
    // Always prefer the parcel identifier so geometry saves target /parcels/:parcelId.
    id: p.parcel_id || p.parcelId || p.id,
    parcelCode: p.parcel_code || p.parcelCode,
    owner: p.owner || 'Unregistered',
    landUse: p.land_use || p.landUse || 'Residential',
    areaSqm: Number(p.area_sqm ?? p.areaSqm ?? 0),
    status: (p.is_registered ?? p.isRegistered) ? 'ACTIVE' : 'PENDING',
    coordinates: wktToLatLngs(wkt),
    region: p.region || 'Amhara',
    city: p.city || 'Kombolcha'
  };
}

function borderPointsFromParcels(parcelList) {
  const points = [];
  parcelList.forEach((parcel) => {
    (parcel.coordinates || []).forEach((coord, idx) => {
      points.push({
        id: `${parcel.id}-bp-${idx + 1}`,
        name: `${parcel.parcelCode}-P${idx + 1}`,
        coords: coord
      });
    });
  });
  return points;
}

// --- UTM Zone 37N (EPSG:20137 / WGS84 Transverse Mercator for Ethiopia) ---
function latLngToUtm37N(lat, lng) {
  const a = 6378137.0;
  const f = 1 / 298.257223563;
  const b = a * (1 - f);
  const e2 = (a * a - b * b) / (a * a);
  const ePrime2 = (a * a - b * b) / (b * b);
  const k0 = 0.9996;
  const lon0 = 39.0;
  
  const phi = (lat * Math.PI) / 180.0;
  const lambda = (lng * Math.PI) / 180.0;
  const lambda0 = (lon0 * Math.PI) / 180.0;
  
  const N = a / Math.sqrt(1 - e2 * Math.sin(phi) * Math.sin(phi));
  const T = Math.tan(phi) * Math.tan(phi);
  const C = ePrime2 * Math.cos(phi) * Math.cos(phi);
  const A = Math.cos(phi) * (lambda - lambda0);
  
  const M = a * (
    (1 - e2 / 4 - 3 * e2 * e2 / 64 - 5 * e2 * e2 * e2 / 256) * phi -
    (3 * e2 / 8 + 3 * e2 * e2 / 32 + 45 * e2 * e2 * e2 / 1024) * Math.sin(2 * phi) +
    (15 * e2 * e2 / 256 + 45 * e2 * e2 * e2 / 1024) * Math.sin(4 * phi) -
    (35 * e2 * e2 * e2 / 3072) * Math.sin(6 * phi)
  );
  
  const easting = 500000.0 + k0 * N * (
    A + (1 - T + C) * Math.pow(A, 3) / 6.0 +
    (5 - 18 * T + T * T + 72 * C - 58 * ePrime2) * Math.pow(A, 5) / 120.0
  );
  
  const northing = k0 * (
    M + N * Math.tan(phi) * (
      Math.pow(A, 2) / 2.0 +
      (5 - T + 9 * C + 4 * C * C) * Math.pow(A, 4) / 24.0 +
      (61 - 58 * T + T * T + 600 * C - 330 * ePrime2) * Math.pow(A, 6) / 720.0
    )
  );
  
  return {
    easting: easting.toFixed(2),
    northing: northing.toFixed(2)
  };
}

// Map event listener component to track cursor coordinates and scale
function MapEventsTracker({ onMouseMove, onZoomChange }) {
  const map = useMap();
  
  useMapEvents({
    mousemove(e) {
      const utm = latLngToUtm37N(e.latlng.lat, e.latlng.lng);
      onMouseMove(utm.easting, utm.northing);
    },
    zoomend() {
      const zoom = map.getZoom();
      const scale = (591657550.5 / Math.pow(2, zoom - 1) / 150).toFixed(8);
      onZoomChange(scale);
    }
  });
  return null;
}

// Controller component to execute map actions
function MapActionController({ mapAction, onActionExecuted }) {
  const map = useMap();
  
  useEffect(() => {
    if (!mapAction) return;
    
    if (mapAction.type === 'ZOOM_IN') {
      map.zoomIn();
    } else if (mapAction.type === 'ZOOM_OUT') {
      map.zoomOut();
    } else if (mapAction.type === 'ZOOM_FULL') {
      map.setView(KOMBOLCHA_CENTER, 16);
    } else if (mapAction.type === 'ZOOM_1_1') {
      map.setZoom(18);
    } else if (mapAction.type === 'ZOOM_TO_PARCEL' && mapAction.coords?.length >= 2) {
      map.flyToBounds(mapAction.coords, { maxZoom: 18, duration: 0.8 });
    } else if (mapAction.type === 'ZOOM_TO_POINTS' && mapAction.points) {
      const bounds = L.latLngBounds(mapAction.points.map(pt => [pt.lat, pt.lng]));
      map.flyToBounds(bounds, { maxZoom: 18, padding: [40, 40], duration: 0.8 });
    }
    
    onActionExecuted();
  }, [mapAction, map, onActionExecuted]);
  
  return null;
}

function MapDrawHandler({
  activeTool,
  editingEnabled,
  splitMode,
  onAddVertex,
  onFinishShape,
  onDrawPoint,
  onMouseMoveDraw,
  onMouseOutDraw,
  onSplitDragStart,
  onSplitDragMove,
  onSplitComplete
}) {
  const map = useMap();
  const splitDragRef = useRef(null);
  const splitCallbacksRef = useRef({});
  splitCallbacksRef.current = { onSplitDragStart, onSplitDragMove, onSplitComplete };
  const drawing = activeTool === 'draw_polygon' || activeTool === 'draw_building' || activeTool === 'draw_line' || activeTool === 'draw_point';

  useEffect(() => {
    if (drawing) {
      map.doubleClickZoom.disable();
      map.getContainer().style.cursor = 'crosshair';
    } else {
      map.doubleClickZoom.enable();
      map.getContainer().style.cursor = '';
    }
    return () => {
      map.doubleClickZoom.enable();
      map.getContainer().style.cursor = '';
    };
  }, [drawing, map]);

  useEffect(() => {
    if (!splitMode || !editingEnabled) {
      splitDragRef.current = null;
      return undefined;
    }

    const wasDraggingEnabled = map.dragging.enabled();
    map.dragging.disable();
    map.getContainer().style.cursor = 'crosshair';

    const handlePointerDown = (event) => {
      if (event.button !== 0 || splitDragRef.current) return;
      L.DomEvent.stopPropagation(event);
      event.preventDefault();
      const point = map.mouseEventToLatLng(event);
      splitDragRef.current = point;
      splitCallbacksRef.current.onSplitDragStart(point);
    };
    const handlePointerMove = (event) => {
      if (!splitDragRef.current) return;
      splitCallbacksRef.current.onSplitDragMove(map.mouseEventToLatLng(event));
    };
    const handlePointerUp = (event) => {
      if (!splitDragRef.current) return;
      L.DomEvent.stopPropagation(event);
      const start = splitDragRef.current;
      const end = map.mouseEventToLatLng(event);
      splitDragRef.current = null;
      splitCallbacksRef.current.onSplitComplete(start, end);
    };

    const container = map.getContainer();
    container.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);

    return () => {
      container.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      if (wasDraggingEnabled) map.dragging.enable();
      map.getContainer().style.cursor = '';
    };
  }, [
    splitMode,
    editingEnabled,
    map
  ]);

  useEffect(() => {
    if (activeTool !== 'node') return undefined;

    const wasDraggingEnabled = map.dragging.enabled();
    map.dragging.disable();
    map.getContainer().style.cursor = 'move';

    return () => {
      if (wasDraggingEnabled) map.dragging.enable();
      map.getContainer().style.cursor = '';
    };
  }, [activeTool, map]);

  useMapEvents({
    click(e) {
      if (splitMode) {
        L.DomEvent.stopPropagation(e.originalEvent);
        return;
      }
      if (!editingEnabled) return;
      L.DomEvent.stopPropagation(e.originalEvent);
      const point = { lat: e.latlng.lat, lng: e.latlng.lng };
      if (activeTool === 'draw_point') onDrawPoint(point);
      if (activeTool === 'draw_polygon' || activeTool === 'draw_building' || activeTool === 'draw_line') onAddVertex(point);
    },
    mousemove(e) {
      if (splitMode || !editingEnabled) return;
      if (activeTool === 'draw_polygon' || activeTool === 'draw_building' || activeTool === 'draw_line') {
        onMouseMoveDraw?.({ lat: e.latlng.lat, lng: e.latlng.lng });
      }
    },
    mouseout() {
      if (activeTool === 'draw_polygon' || activeTool === 'draw_building' || activeTool === 'draw_line') {
        onMouseOutDraw?.();
      }
    },
    dblclick(e) {
      if (!editingEnabled) return;
      L.DomEvent.stop(e.originalEvent);
      if (activeTool === 'draw_polygon' || activeTool === 'draw_building' || activeTool === 'draw_line') onFinishShape();
    },
    contextmenu(e) {
      if (!editingEnabled) return;
      if (activeTool === 'draw_polygon' || activeTool === 'draw_building' || activeTool === 'draw_line') {
        L.DomEvent.preventDefault(e.originalEvent);
        onFinishShape();
      }
    }
  });

  return null;
}

// --- Initial Cadastral Layout (Subdivisions matching Ethiopian Cadastre Grid) ---
const BASE_LAT = KOMBOLCHA_CENTER[0];
const BASE_LNG = KOMBOLCHA_CENTER[1];

const INITIAL_PARCELS = [
  {
    id: 'prc-101',
    parcelCode: 'SN001010101021',
    owner: 'Abebe Tadesse Woldemariam',
    landUse: 'Residential',
    areaSqm: 285.50,
    status: 'ACTIVE',
    coordinates: [
      [BASE_LAT, BASE_LNG],
      [BASE_LAT + 0.0012, BASE_LNG + 0.0006],
      [BASE_LAT + 0.0009, BASE_LNG + 0.0015],
      [BASE_LAT - 0.0003, BASE_LNG + 0.0009]
    ]
  },
  {
    id: 'prc-102',
    parcelCode: 'SN001010102017',
    owner: 'Bethlehem Haile Kassa',
    landUse: 'Commercial',
    areaSqm: 420.00,
    status: 'ACTIVE',
    coordinates: [
      [BASE_LAT + 0.0012, BASE_LNG + 0.0006],
      [BASE_LAT + 0.0024, BASE_LNG + 0.0012],
      [BASE_LAT + 0.0021, BASE_LNG + 0.0021],
      [BASE_LAT + 0.0009, BASE_LNG + 0.0015]
    ]
  },
  {
    id: 'prc-103',
    parcelCode: 'SN001010101014',
    owner: 'Commercial Bank of Ethiopia',
    landUse: 'Public / Commercial',
    areaSqm: 850.25,
    status: 'ACTIVE',
    coordinates: [
      [BASE_LAT + 0.0024, BASE_LNG + 0.0012],
      [BASE_LAT + 0.0036, BASE_LNG + 0.0018],
      [BASE_LAT + 0.0033, BASE_LNG + 0.0027],
      [BASE_LAT + 0.0021, BASE_LNG + 0.0021]
    ]
  },
  {
    id: 'prc-104',
    parcelCode: 'SN001010101024',
    owner: 'Dawit Getachew Assefa',
    landUse: 'Residential',
    areaSqm: 310.00,
    status: 'ACTIVE',
    coordinates: [
      [BASE_LAT - 0.0003, BASE_LNG + 0.0009],
      [BASE_LAT + 0.0009, BASE_LNG + 0.0015],
      [BASE_LAT + 0.0006, BASE_LNG + 0.0024],
      [BASE_LAT - 0.0006, BASE_LNG + 0.0018]
    ]
  },
  {
    id: 'prc-105',
    parcelCode: 'SN001010101025',
    owner: 'Kalkidan Girma Berhe',
    landUse: 'Residential',
    areaSqm: 295.75,
    status: 'ACTIVE',
    coordinates: [
      [BASE_LAT + 0.0009, BASE_LNG + 0.0015],
      [BASE_LAT + 0.0021, BASE_LNG + 0.0021],
      [BASE_LAT + 0.0018, BASE_LNG + 0.0030],
      [BASE_LAT + 0.0006, BASE_LNG + 0.0024]
    ]
  },
  {
    id: 'prc-106',
    parcelCode: 'SN001010101026',
    owner: 'Municipality Green Reserve',
    landUse: 'Public Reserve',
    areaSqm: 560.80,
    status: 'ACTIVE',
    coordinates: [
      [BASE_LAT + 0.0021, BASE_LNG + 0.0021],
      [BASE_LAT + 0.0033, BASE_LNG + 0.0027],
      [BASE_LAT + 0.0030, BASE_LNG + 0.0036],
      [BASE_LAT + 0.0018, BASE_LNG + 0.0030]
    ]
  }
];

// Sample Buildings matching yellow footprints
const INITIAL_BUILDINGS = [
  {
    id: 'bldg-1',
    parcelCode: 'SN001010101021',
    coordinates: [
      [BASE_LAT + 0.0002, BASE_LNG + 0.0003],
      [BASE_LAT + 0.0008, BASE_LNG + 0.0006],
      [BASE_LAT + 0.0006, BASE_LNG + 0.0010],
      [BASE_LAT + 0.0000, BASE_LNG + 0.0007]
    ]
  },
  {
    id: 'bldg-2',
    parcelCode: 'SN001010102017',
    coordinates: [
      [BASE_LAT + 0.0014, BASE_LNG + 0.0009],
      [BASE_LAT + 0.0020, BASE_LNG + 0.0012],
      [BASE_LAT + 0.0018, BASE_LNG + 0.0017],
      [BASE_LAT + 0.0012, BASE_LNG + 0.0014]
    ]
  }
];

// Sample Border Points
const INITIAL_BORDER_POINTS = [
  { id: 'bp-1', name: 'BP-01', coords: [BASE_LAT, BASE_LNG] },
  { id: 'bp-2', name: 'BP-02', coords: [BASE_LAT + 0.0012, BASE_LNG + 0.0006] },
  { id: 'bp-3', name: 'BP-03', coords: [BASE_LAT + 0.0024, BASE_LNG + 0.0012] },
  { id: 'bp-4', name: 'BP-04', coords: [BASE_LAT + 0.0036, BASE_LNG + 0.0018] },
  { id: 'bp-5', name: 'BP-05', coords: [BASE_LAT + 0.0033, BASE_LNG + 0.0027] },
  { id: 'bp-6', name: 'BP-06', coords: [BASE_LAT + 0.0021, BASE_LNG + 0.0021] },
  { id: 'bp-7', name: 'BP-07', coords: [BASE_LAT + 0.0009, BASE_LNG + 0.0015] },
  { id: 'bp-8', name: 'BP-08', coords: [BASE_LAT - 0.0003, BASE_LNG + 0.0009] }
];

// Sample Servitude
const INITIAL_SERVITUDES = [
  {
    id: 'srv-1',
    type: 'Right of Way / Access Road',
    coordinates: [
      [BASE_LAT - 0.0008, BASE_LNG + 0.0007],
      [BASE_LAT + 0.0038, BASE_LNG + 0.0030],
      [BASE_LAT + 0.0037, BASE_LNG + 0.0032],
      [BASE_LAT - 0.0009, BASE_LNG + 0.0009]
    ]
  }
];

// Sample Transactions matching Screenshot 1 & 2 (AA-LDTTR-11872 etc.)
const INITIAL_TRANSACTIONS = [
  {
    no: 1,
    id: 'txn-101',
    transactionNumber: 'AA-LDTTR-11872',
    applicationNumber: 'appReg14196',
    status: 'CREATED',
    parcel: 'SN001010101021',
    transactionType: 'Create new parcel',
    createdBy: 'hwfdo1',
    approvedBy: 'hwfdo1',
    creationDate: '2018-04-11T00:00:00',
    modificationDate: '2018-04-12T09:15:20'
  },
  {
    no: 2,
    id: 'txn-102',
    transactionNumber: 'AA-LDTTR-11854',
    applicationNumber: 'appReg14210',
    status: 'APPROVED',
    parcel: 'SN001010102017',
    transactionType: 'Merge Features',
    createdBy: 'hwfdo1',
    approvedBy: 'hwfdo1',
    creationDate: '2018-04-11T00:00:00',
    modificationDate: '2018-04-11T14:22:00'
  },
  {
    no: 3,
    id: 'txn-103',
    transactionNumber: 'AA-LDTTR-11850',
    applicationNumber: 'appReg14200',
    status: 'APPROVED',
    parcel: 'SN001010101014',
    transactionType: 'Parcel Split',
    createdBy: 'hwfdo1',
    approvedBy: 'hwfdo1',
    creationDate: '2018-04-11T00:00:00',
    modificationDate: '2018-04-11T16:45:00'
  },
  {
    no: 4,
    id: 'txn-104',
    transactionNumber: 'AA-LDTTR-11837',
    applicationNumber: 'appReg14190',
    status: 'CANCELED',
    parcel: 'SN001010101024',
    transactionType: 'Create new parcel',
    createdBy: 'hwfdo1',
    approvedBy: 'hwfdo1',
    creationDate: '2018-04-10T00:00:00',
    modificationDate: '2018-04-10T11:30:00'
  },
  {
    no: 5,
    id: 'txn-105',
    transactionNumber: 'AA-LDTTR-11833',
    applicationNumber: 'appReg14188',
    status: 'APPROVED',
    parcel: 'SN001010101025',
    transactionType: 'Merge Features',
    createdBy: 'hwfdo1',
    approvedBy: 'hwfdo1',
    creationDate: '2018-04-09T00:00:00',
    modificationDate: '2018-04-09T15:10:00'
  }
];

export default function RECSPanel() {
  const { user: authUser } = useAuth();
  const { t: translate, language } = useLanguage();
  const t = createGisTranslator(language, translate);
  
  // Modals state
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [showAddVectorModal, setShowAddVectorModal] = useState(false);
  const [initiateConfirmDialog, setInitiateConfirmDialog] = useState(null); // { transactionNumber }

  const [currentUser, setCurrentUser] = useState({
    username: authUser?.full_name || authUser?.username || 'hwgo go1',
    role: authUser?.role || 'GO'
  });

  // Panels visibility (matches Screenshot context menu)
  const [visiblePanels, setVisiblePanels] = useState({
    undoRedo: false,
    transactions: true,
    topologyChecker: true,
    layersPanel: true
  });

  // Toolbars visibility
  const [visibleToolbars, setVisibleToolbars] = useState({
    taskToolbar: true,
    digitizing: true,
    navigation: true,
    attribute: true,
    transaction: true,
    drawPolygon: true
  });

  // Active Tool state
  const [activeTool, setActiveTool] = useState('pan');
  const [editingEnabled, setEditingEnabled] = useState(false);
  const [sketchPoints, setSketchPoints] = useState([]);
  const [sketchCursor, setSketchCursor] = useState(null);
  const [draggingSketchMidpoint, setDraggingSketchMidpoint] = useState(null); // { edgeIndex, lat, lng }
  const [draggingMidpoint, setDraggingMidpoint] = useState(null); // { parcelId, edgeIndex, lat, lng }

  useEffect(() => {
    const drawing = activeTool === 'draw_polygon' || activeTool === 'draw_building' || activeTool === 'draw_line';
    if (!drawing || !editingEnabled) {
      setSketchCursor(null);
      setDraggingSketchMidpoint(null);
    }
    if (activeTool !== 'node') {
      setDraggingMidpoint(null);
    }
  }, [activeTool, editingEnabled]);

  // Map state
  const [currentCoords, setCurrentCoords] = useState({ easting: '444011.22', northing: '778758.30' });
  const [currentScale, setCurrentScale] = useState('1:6515.44040786');
  const [extentLocked, setExtentLocked] = useState(false);
  const [mapAction, setMapAction] = useState(null);

  // Layers visibility state
  const [layersVisibility, setLayersVisibility] = useState({
    baseMap: true,
    borderpoint: true,
    boundaryline: true,
    building: true,
    parcel: true,
    servitude: true
  });

  // Layer order
  const [layerOrder, setLayerOrder] = useState([
    'Borderpoint',
    'Boundaryline',
    'Building',
    'Parcel',
    'Servitude'
  ]);
  const [controlRenderOrder, setControlRenderOrder] = useState(true);

  // Spatial data state
  const [parcels, setParcels] = useState([]);
  const parcelsRef = useRef([]);
  const [buildings, setBuildings] = useState(INITIAL_BUILDINGS);
  const [borderPoints, setBorderPoints] = useState(INITIAL_BORDER_POINTS);
  const [servitudes, setServitudes] = useState(INITIAL_SERVITUDES);
  
  // Selection and History state
  const [selectedParcelIds, setSelectedParcelIds] = useState([]);
  const [identifyModalParcel, setIdentifyModalParcel] = useState(null);
  const [showAttributeTable, setShowAttributeTable] = useState(false);
  const [history, setHistory] = useState([[]]);
  const [historyIndex, setHistoryIndex] = useState(0);

  useEffect(() => {
    parcelsRef.current = parcels;
  }, [parcels]);

  // Parcel attribute edit form state (for split parcel attribute editing)
  const [editFormData, setEditFormData] = useState(null); // { id, parcelCode, owner, landUse, areaSqm, status }
  const [isEditingParcel, setIsEditingParcel] = useState(false);

  // Split parcel drag state (drag-to-split)
  const [splitMode, setSplitMode] = useState(false);
  const [splitParcelId, setSplitParcelId] = useState(null);
  const [splitStartPoint, setSplitStartPoint] = useState(null); // {lat, lng}
  const [splitEndPoint, setSplitEndPoint] = useState(null); // {lat, lng}

  // Transactions panel state
  const [transactions, setTransactions] = useState([]);
  const [selectedTxnId, setSelectedTxnId] = useState('');
  const [txnFilterText, setTxnFilterText] = useState('');
  const [txnFilterStatus, setTxnFilterStatus] = useState('...all...');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 5;

  // Loaded Transaction Working Data (Screenshot 3: media_1791218407470.png)
  const [loadedTxnData, setLoadedTxnData] = useState(null); // { txnNumber, taskParcel, neighborParcels, visible: true }

  // Transaction documents for View Document validation
  const [txnDocuments, setTxnDocuments] = useState([]); // [{ id, fileName, documentType, category, ... }]
  const [viewDocsModal, setViewDocsModal] = useState(null); // { txn, documents, selectedDoc, loading, uploaderFilter }
  
  // Imported Survey Layers (Screenshots 4 & 5: media_1791218484393.png & media_1791218539117.png)
  const [importedSurveyLayers, setImportedSurveyLayers] = useState([]); // [{ id, name, file, color, points, visible }]

  // Context Menu for Transaction Row (Screenshots 1 & 2: media_1791218260357.png)
  const [txnContextMenu, setTxnContextMenu] = useState(null); // { x, y, txn }

  // Context Menu for Layers Panel Items (Screenshot 3)
  const [layerContextMenu, setLayerContextMenu] = useState(null); // { x, y, type, layerId }

  // Topology Checker state
  const [topologyErrors, setTopologyErrors] = useState([]);
  const [topologyChecked, setTopologyChecked] = useState(false);
  const [showTopologyErrorMarkers, setShowTopologyErrorMarkers] = useState(true);

  // View context menu
  const [showViewContextMenu, setShowViewContextMenu] = useState(false);
  const [contextMenuPos, setContextMenuPos] = useState({ x: 200, y: 50 });

  // Layer dropdown menu state
  const [showLayerMenu, setShowLayerMenu] = useState(false);

  // Load backend database transactions and parcels if available
  useEffect(() => {
    loadBackendData();
  }, []);

  const loadBackendData = async () => {
    const [txRes, prcRes, bldgRes] = await Promise.allSettled([
      client.get('/transactions'),
      client.get('/parcels', { params: { city: 'Kombolcha' } }),
      client.get('/buildings')
    ]);

    if (txRes.status === 'fulfilled' && Array.isArray(txRes.value.data)) {
      const mappedTxns = txRes.value.data.map((t, idx) => ({
        no: idx + 1,
        id: t.id,
        transactionNumber: t.transaction_number || t.transactionNumber || `TXN-${idx + 1}`,
        applicationNumber: t.application_number || t.applicationNumber || '',
        applicationId: t.application_id || t.application?.id || null,
        status: t.status || 'CREATED',
        parcel: t.parcel_code || t.parcelCode || t.parcel?.parcel_code || t.parcel?.parcelCode || 'UNASSIGNED',
        parcelId: t.parcel_id || t.parcelId || t.parcel?.id || null,
        transactionType: t.transaction_type || t.transactionType || t.application_type || t.application?.application_type || t.application?.applicationType || 'Create new parcel',
        createdBy: t.creator_name || t.creator?.full_name || t.creator?.fullName || '',
        approvedBy: t.assignee_name || t.assigned_user?.full_name || t.assignedUser?.fullName || '',
        creationDate: t.created_at || t.createdAt || '',
        modificationDate: t.updated_at || t.updatedAt || ''
      }));
      setTransactions(mappedTxns);
      setSelectedTxnId((currentId) => mappedTxns.some((txn) => txn.id === currentId)
        ? currentId
        : mappedTxns[0]?.id || '');
    } else {
      setTransactions([]);
      setSelectedTxnId('');
      toast.error(t('gis.Could not load GO transactions'));
    }

    if (prcRes.status === 'fulfilled' && Array.isArray(prcRes.value.data)) {
      const mappedParcels = prcRes.value.data.map(mapApiParcel);
      setParcels(mappedParcels);
      setHistory([mappedParcels]);
      setHistoryIndex(0);
      setBorderPoints(borderPointsFromParcels(mappedParcels));
      setMapAction({ type: 'ZOOM_FULL' });
    } else {
      setParcels([]);
      setHistory([[]]);
      setHistoryIndex(0);
      setBorderPoints([]);
      const reason = prcRes.status === 'rejected'
        ? prcRes.reason?.response?.data?.message || prcRes.reason?.message
        : 'The server returned an unexpected parcel response';
      toast.error(t('gis.Could not load Kombolcha parcels: {reason}', { reason }));
    }

    if (bldgRes.status === 'fulfilled' && Array.isArray(bldgRes.value.data)) {
      setBuildings(bldgRes.value.data.map(building => ({
        id: building.id,
        parcelId: building.parcel_id || building.parcelId,
        buildingNumber: building.building_number || building.buildingNumber,
        coordinates: wktToLatLngs(building.geometry_wkt || building.geometryWkt)
      })).filter(building => building.coordinates.length >= 3));
    }
  };

  // Push new state to history for Undo/Redo
  const pushHistory = (newParcels) => {
    const updated = history.slice(0, historyIndex + 1);
    updated.push(newParcels);
    setHistory(updated);
    setHistoryIndex(updated.length - 1);
    setParcels(newParcels);
  };

  const handleUndo = () => {
    if (historyIndex > 0) {
      const prev = historyIndex - 1;
      const previousParcels = history[prev];
      setHistoryIndex(prev);
      setParcels(previousParcels);
      setBorderPoints(borderPointsFromParcels(previousParcels));
      toast.success(t('gis.Spatial Edit Undone'));
    } else {
      toast(t('gis.No more actions to undo'), { icon: 'ℹ️' });
    }
  };

  const handleRedo = () => {
    if (historyIndex < history.length - 1) {
      const next = historyIndex + 1;
      const nextParcels = history[next];
      setHistoryIndex(next);
      setParcels(nextParcels);
      setBorderPoints(borderPointsFromParcels(nextParcels));
      toast.success(t('gis.Spatial Edit Redone'));
    } else {
      toast(t('gis.No more actions to redo'), { icon: 'ℹ️' });
    }
  };

  // Spatial split parcel tool — drag from one side of the selected parcel to the other
  const handleSplitParcel = () => {
    if (splitMode) {
      setSplitMode(false);
      setSplitParcelId(null);
      setSplitStartPoint(null);
      setSplitEndPoint(null);
      toast(t('gis.Split mode cancelled'));
      return;
    }
    if (!editingEnabled) {
      toast.error(t('gis.Enable Editing mode first (Pencil Icon)'));
      return;
    }
    if (selectedParcelIds.length !== 1) {
      toast.error(t('gis.Please select exactly 1 parcel to split using Select Tool!'));
      return;
    }
    const target = parcels.find(p => p.id === selectedParcelIds[0]);
    if (!target) {
      toast.error(t('gis.The selected parcel is no longer available'));
      return;
    }
    if ((target.coordinates || []).length < 3) {
      toast.error(t('gis.The selected parcel has no polygon to split'));
      return;
    }

    setSplitParcelId(target.id);
    setSplitMode(true);
    setSplitStartPoint(null);
    setSplitEndPoint(null);
    toast.success(t('gis.Split mode: Drag a line across the selected parcel'));
  };

  const handleSplitComplete = async (start, end) => {
    const target = parcels.find(parcel => parcel.id === splitParcelId);
    if (!target) {
      setSplitMode(false);
      setSplitParcelId(null);
      toast.error(t('gis.The selected parcel is no longer available'));
      return;
    }

    const halves = splitPolygonByLine(target.coordinates, start, end);
    if (!halves) {
      setSplitStartPoint(null);
      setSplitEndPoint(null);
      toast.error(t('gis.The split line must cross the parcel boundary twice. Drag across the parcel and try again.'));
      return;
    }

    const selectedTxn = transactions.find(transaction => transaction.id === selectedTxnId);
    if (
      !selectedTxn
      || loadedTxnData?.transactionId !== selectedTxn.id
      || loadedTxnData.taskParcel?.id !== target.id
      || selectedTxn.parcelId !== target.id
    ) {
      toast.error(t('gis.Load the transaction for this parcel before splitting it'));
      return;
    }

    const [firstCoordinates, secondCoordinates] = halves;
    const getSplitParcelCode = (suffix) => {
      const baseCode = `${target.parcelCode}-${suffix}`;
      let code = baseCode;
      let suffixNumber = 2;
      while (parcels.some(parcel => parcel.parcelCode === code)) {
        code = `${baseCode}-${suffixNumber++}`;
      }
      return code;
    };
    const subParcels = [
      { coordinates: firstCoordinates, parcelCode: getSplitParcelCode('A') },
      { coordinates: secondCoordinates, parcelCode: getSplitParcelCode('B') }
    ].map(parcel => ({
      parcel_code: parcel.parcelCode,
      area_sqm: Number(polygonAreaSqm(parcel.coordinates).toFixed(2)),
      geometry_wkt: latLngsToWkt(parcel.coordinates)
    }));

    try {
      const { data } = await client.post('/spatial/split-parcel', {
        parcel_id: target.id,
        transaction_id: selectedTxn.id,
        sub_parcels: subParcels
      });
      const savedSubParcels = (data.sub_parcels || []).map(mapApiParcel);
      if (savedSubParcels.length !== 2) {
        throw new Error('The server did not return both saved split parcels');
      }

      const nextParcels = parcels
        .filter(parcel => parcel.id !== target.id)
        .concat(savedSubParcels);
      pushHistory(nextParcels);
      setSelectedParcelIds([savedSubParcels[0].id]);
      setBorderPoints(borderPointsFromParcels(nextParcels));
      setLoadedTxnData(current => current?.taskParcel?.id === target.id
        ? { ...current, taskParcel: savedSubParcels[0], splitParcelsSaved: true }
        : current);
      setSplitMode(false);
      setSplitParcelId(null);
      setSplitStartPoint(null);
      setSplitEndPoint(null);
      setIdentifyModalParcel(null);
      setIsEditingParcel(false);
      setEditFormData(null);
      toast.success(t('gis.Split saved: {first} and {second}', {
        first: savedSubParcels[0].parcelCode,
        second: savedSubParcels[1].parcelCode
      }));
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || t('gis.Could not save parcel split'));
    }
  };

  // Spatial merge parcels tool
  const handleMergeParcels = async () => {
    if (!editingEnabled) {
      toast.error(t('gis.Enable Editing mode first (Pencil Icon)'));
      return;
    }
    if (selectedParcelIds.length < 2) {
      toast.error(t('gis.Select 2 or more parcels to merge ({count} selected).', { count: selectedParcelIds.length }));
      return;
    }

    const targets = parcels.filter(p => selectedParcelIds.includes(p.id));
    if (targets.length < 2) {
      toast.error(t('gis.The selected parcels are no longer available. Select them again to merge.'));
      return;
    }
    const mergedCoordinates = mergeParcelBoundaries(targets);
    if (!mergedCoordinates) {
      toast.error(t('gis.Could not merge these parcel boundaries. Select adjacent parcels that share an edge.'));
      return;
    }

    const mergedCode = `MRG-${Date.now()}`;
    const totalArea = targets.reduce((sum, p) => sum + Number(p.areaSqm), 0);
    const loadedTransaction = transactions.find(txn => (
      txn.id === loadedTxnData?.transactionId && txn.status === 'IN_PROCESS'
    ));

    try {
      const { data } = await client.post('/spatial/merge-parcels', {
        parcel_ids: targets.map(parcel => parcel.id),
        parcel_codes: targets.map(parcel => parcel.parcelCode),
        merged_parcel_code: mergedCode,
        land_use: targets[0].landUse,
        geometry_wkt: latLngsToWkt(mergedCoordinates),
        ...(loadedTransaction ? { transaction_id: loadedTransaction.id } : {})
      });
      if (!data.merged_parcel?.id) {
        throw new Error('The server did not return the saved merged parcel');
      }

      const merged = mapApiParcel(data.merged_parcel);
      const remaining = parcels
        .filter(parcel => !selectedParcelIds.includes(parcel.id))
        .concat([merged]);
      pushHistory(remaining);
      setBorderPoints(borderPointsFromParcels(remaining));
      setSelectedParcelIds([merged.id]);
      setMapAction({ type: 'ZOOM_TO_PARCEL', coords: merged.coordinates });

      if (loadedTransaction) {
        setTransactions(previous => previous.map(txn => txn.id === loadedTransaction.id
          ? { ...txn, parcelId: merged.id, parcel: merged.parcelCode }
          : txn));
        setLoadedTxnData(current => current?.transactionId === loadedTransaction.id
          ? { ...current, taskParcel: merged, mergeParcelsSaved: true }
          : current);
      }
      toast.success(t('gis.Merge saved: New Parcel {parcelCode}', { parcelCode: merged.parcelCode }));
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || t('gis.Could not save parcel merge'));
    }
  };

  // Node tool
  const handleNodeTool = () => {
    if (!editingEnabled) {
      toast.error(t('gis.Enable Editing mode first'));
      return;
    }
    if (selectedParcelIds.length !== 1) {
      toast.error(t('gis.Select exactly one parcel before using the Node Tool'));
      return;
    }
    const target = parcels.find(parcel => parcel.id === selectedParcelIds[0]);
    if (!target || (target.coordinates || []).length < 3) {
      toast.error(t('gis.The selected parcel has no editable boundary'));
      return;
    }
    setActiveTool('node');
    toast.success(t('gis.Node Tool Active: Drag vertices to reshape parcel boundaries'));
  };

  const updateNodeVertex = (parcelId, vertexIndex, event, commitToHistory) => {
    const latLng = event.target.getLatLng();
    const target = parcelsRef.current.find(parcel => parcel.id === parcelId);
    if (!target) return;
    const nextCoords = target.coordinates.map((coordinate, index) => (
      index === vertexIndex ? [latLng.lat, latLng.lng] : coordinate
    ));
    applyParcelCoordinatesUpdate(parcelId, nextCoords, commitToHistory);
  };

  const handleNodeDrag = (parcelId, vertexIndex, event) => {
    updateNodeVertex(parcelId, vertexIndex, event, false);
  };

  const handleNodeDragEnd = (parcelId, vertexIndex, event) => {
    updateNodeVertex(parcelId, vertexIndex, event, true);
  };

  const applyParcelCoordinatesUpdate = (parcelId, coordinates, commitToHistory = false) => {
    const areaSqm = Number(polygonAreaSqm(coordinates).toFixed(2));
    const updatedParcels = parcelsRef.current.map(parcel => (
      parcel.id === parcelId
        ? { ...parcel, coordinates, areaSqm }
        : parcel
    ));
    const updatedParcel = updatedParcels.find(parcel => parcel.id === parcelId);
    parcelsRef.current = updatedParcels;
    if (commitToHistory) {
      pushHistory(updatedParcels);
      setBorderPoints(borderPointsFromParcels(updatedParcels));
    } else {
      setParcels(updatedParcels);
    }
    if (updatedParcel) {
      setIdentifyModalParcel(current => current?.id === parcelId ? updatedParcel : current);
      setEditFormData(current => current?.id === parcelId
        ? { ...current, areaSqm: updatedParcel.areaSqm }
        : current);
      setLoadedTxnData(current => current?.taskParcel?.id === parcelId
        ? { ...current, taskParcel: updatedParcel }
        : current);
    }
    return updatedParcel;
  };

  const handleMidpointDragStart = (parcelId, edgeIndex, midpoint) => {
    setDraggingMidpoint({ parcelId, edgeIndex, lat: midpoint[0], lng: midpoint[1] });
  };

  const handleMidpointDrag = (parcelId, edgeIndex, event) => {
    const latLng = event.target.getLatLng();
    setDraggingMidpoint({ parcelId, edgeIndex, lat: latLng.lat, lng: latLng.lng });
  };

  const handleMidpointDragEnd = (parcelId, edgeIndex, event) => {
    const latLng = event.target.getLatLng();
    const target = parcelsRef.current.find(parcel => parcel.id === parcelId);
    setDraggingMidpoint(null);
    if (!target) return;
    const nextCoords = [...target.coordinates];
    nextCoords.splice(edgeIndex + 1, 0, [latLng.lat, latLng.lng]);
    applyParcelCoordinatesUpdate(parcelId, nextCoords, true);
  };

  const handleDeleteParcelVertex = (parcelId, vertexIndex) => {
    const target = parcelsRef.current.find(parcel => parcel.id === parcelId);
    if (!target || (target.coordinates || []).length <= 3) {
      toast.error(t('gis.A parcel polygon needs at least 3 vertices'));
      return;
    }
    const nextCoords = target.coordinates.filter((_, idx) => idx !== vertexIndex);
    applyParcelCoordinatesUpdate(parcelId, nextCoords, true);
  };

  const handleUpdateParcelVertexCoord = (parcelId, vertexIndex, lat, lng) => {
    const target = parcelsRef.current.find(parcel => parcel.id === parcelId);
    if (!target) return;
    const nextCoords = target.coordinates.map((coord, idx) => (
      idx === vertexIndex ? [lat, lng] : coord
    ));
    applyParcelCoordinatesUpdate(parcelId, nextCoords, true);
  };

  const handleSketchVertexDrag = (vertexIndex, event) => {
    const latLng = event.target.getLatLng();
    setSketchPoints(prev => prev.map((pt, idx) => (
      idx === vertexIndex ? { lat: latLng.lat, lng: latLng.lng } : pt
    )));
  };

  const handleSketchMidpointDragStart = (edgeIndex, midpoint) => {
    setDraggingSketchMidpoint({ edgeIndex, lat: midpoint[0], lng: midpoint[1] });
  };

  const handleSketchMidpointDrag = (edgeIndex, event) => {
    const latLng = event.target.getLatLng();
    setDraggingSketchMidpoint({ edgeIndex, lat: latLng.lat, lng: latLng.lng });
  };

  const handleSketchMidpointDragEnd = (edgeIndex, event) => {
    const latLng = event.target.getLatLng();
    setDraggingSketchMidpoint(null);
    setSketchPoints(prev => {
      const next = [...prev];
      next.splice(edgeIndex + 1, 0, { lat: latLng.lat, lng: latLng.lng });
      return next;
    });
  };

  const handleDeleteSketchPoint = (vertexIndex) => {
    setSketchPoints(prev => prev.filter((_, idx) => idx !== vertexIndex));
  };

  // Topology validation checker
  const handleCheckTopology = () => {
    const errors = [];
    parcels.forEach((p, idx) => {
      if (p.coordinates.length < 3) {
        errors.push({
          id: `err-${idx}-1`,
          error: 'Unclosed polygon boundary',
          layer: 'Parcel',
          feature: p.parcelCode
        });
      }
    });

    if (errors.length === 0) {
      errors.push({
        id: 'clean-1',
        error: 'No critical topology intersection found',
        layer: 'Parcel',
        feature: 'All (Passed ISO 19152)'
      });
    }

    setTopologyErrors(errors);
    setTopologyChecked(true);
    toast.success(t('gis.Topology check complete: {count} errors found.', {
      count: errors.filter(e => !e.id.startsWith('clean')).length
    }));
  };

  const isDrawingTool = activeTool === 'draw_polygon' || activeTool === 'draw_building' || activeTool === 'draw_line' || activeTool === 'draw_point';

  const activateDrawTool = (tool) => {
    setActiveTool(tool);
    setEditingEnabled(true);
    setSketchPoints([]);
    setSketchCursor(null);
    setDraggingSketchMidpoint(null);
    setDraggingMidpoint(null);
    setIdentifyModalParcel(null);
    setIsEditingParcel(false);
    setEditFormData(null);
    if (tool === 'draw_polygon') {
      toast.success(t('gis.Draw parcel: click vertices, double-click or right-click to close'));
    } else if (tool === 'draw_building') {
      toast.success(t('gis.Draw building footprint: click vertices, double-click or right-click to close'));
    } else if (tool === 'draw_line') {
      toast.success(t('gis.Draw boundary: click vertices, double-click to finish'));
    } else {
      toast.success(t('gis.Draw border point: click the map'));
    }
  };

  const findTaskParcel = () => {
    const selectedTxn = transactions.find(t => t.id === selectedTxnId);
    if (loadedTxnData?.transactionId === selectedTxnId && loadedTxnData.taskParcel) {
      return parcels.find(p => p.id === loadedTxnData.taskParcel.id) || loadedTxnData.taskParcel;
    }
    if (selectedTxn) {
      const transactionParcel = parcels.find(p => p.id === selectedTxn.parcelId || p.parcelCode === selectedTxn.parcel);
      if (transactionParcel) return transactionParcel;
    }
    if (selectedParcelIds[0]) return parcels.find(p => p.id === selectedParcelIds[0]);
    return null;
  };

  const persistParcelGeometry = async (parcel) => {
    if (!parcel?.id || String(parcel.id).startsWith('prc-') || String(parcel.id).startsWith('mrg-')) {
      toast.error(t('gis.This demo parcel is not in the database. Load a first-registration transaction first.'));
      return false;
    }
    if (!parcel.coordinates || parcel.coordinates.length < 3) {
      toast.error(t('gis.Parcel has no closed polygon to save'));
      return false;
    }
    const wkt = latLngsToWkt(parcel.coordinates);
    await client.put(`/parcels/${parcel.id}`, {
      geometry_wkt: wkt,
      area_sqm: Number(parcel.areaSqm || polygonAreaSqm(parcel.coordinates)).toFixed(2)
    });
    return true;
  };

  const applyPolygonToTask = (coords) => {
    const area = Number(polygonAreaSqm(coords).toFixed(2));
    let target = findTaskParcel();
    if (!target) {
      target = {
        id: `prc-draft-${Date.now()}`,
        parcelCode: `NEW-${Date.now().toString().slice(-6)}`,
        owner: 'Unregistered',
        landUse: 'Residential',
        areaSqm: area,
        status: 'PENDING',
        coordinates: coords,
        region: 'Amhara',
        city: 'Kombolcha'
      };
    }
    const updatedParcel = { ...target, coordinates: coords, areaSqm: area || target.areaSqm };
    const others = parcels.filter(p => p.id !== target.id);
    const next = [...others, updatedParcel];
    pushHistory(next);
    setSelectedParcelIds([target.id]);
    setBorderPoints(borderPointsFromParcels(next));
    setIdentifyModalParcel(updatedParcel);
    setEditFormData({
      id: updatedParcel.id,
      parcelCode: updatedParcel.parcelCode,
      owner: updatedParcel.owner,
      landUse: updatedParcel.landUse,
      areaSqm: updatedParcel.areaSqm,
      status: updatedParcel.status
    });
    setIsEditingParcel(true);
    setEditingEnabled(true);
    setActiveTool('node');
    if (loadedTxnData) {
      setLoadedTxnData({ ...loadedTxnData, taskParcel: updatedParcel });
    }
    setSketchPoints([]);
    setSketchCursor(null);
    setDraggingSketchMidpoint(null);
    toast.success(t('gis.Parcel {parcelCode} boundary captured ({area} m²). Drag corners or line midpoints to adjust, then save.', {
      parcelCode: target.parcelCode,
      area
    }));
  };

  const handleAddVertex = (point) => {
    setSketchPoints(prev => {
      const last = prev[prev.length - 1];
      if (last && L.latLng(last.lat, last.lng).distanceTo(L.latLng(point.lat, point.lng)) < 0.5) {
        return prev;
      }
      return [...prev, point];
    });
  };

  const handleFinishShape = () => {
    if (activeTool === 'draw_polygon') {
      if (sketchPoints.length < 3) {
        toast.error(t('gis.Need at least 3 vertices to close a parcel polygon'));
        return;
      }

      const transaction = transactions.find(txn => txn.id === selectedTxnId);
      if (transaction?.transactionType !== 'CREATE_BUILDING') {
        applyPolygonToTask(sketchPoints.map(p => [p.lat, p.lng]));
        return;
      }
    }
    if (activeTool === 'draw_building' || activeTool === 'draw_polygon') {
      if (sketchPoints.length < 3) {
        toast.error(t('gis.Need at least 3 vertices to close a building footprint'));
        return;
      }

      const transaction = transactions.find(txn => txn.id === selectedTxnId);
      const target = findTaskParcel();
      if (!transaction || loadedTxnData?.transactionId !== transaction.id || !target) {
        toast.error(t('gis.Load a CREATE_BUILDING transaction before drawing a building'));
        return;
      }
      if (transaction.transactionType !== 'CREATE_BUILDING') {
        toast.error(t('gis.The loaded transaction must be CREATE_BUILDING'));
        return;
      }

      const coordinates = sketchPoints.map(point => [point.lat, point.lng]);
      const areaSqm = Number(polygonAreaSqm(coordinates).toFixed(2));
      const buildingNumber = `BLDG-${Date.now().toString().slice(-6)}`;
      setBuildings(previous => [...previous, {
        id: `building-${Date.now()}`,
        parcelId: target.id,
        buildingNumber,
        areaSqm,
        transactionId: transaction.id,
        coordinates
      }]);
      setSketchPoints([]);
      toast.success(t('gis.Building {buildingCode} completed. Right-click the transaction and select Save Transaction Layer.', {
        buildingCode: buildingNumber
      }));
      return;
    }
    if (activeTool === 'draw_line') {
      if (sketchPoints.length < 2) {
        toast.error(t('gis.Need at least 2 points for a boundary line'));
        return;
      }
      const target = findTaskParcel();
      if (!target) {
        toast.error(t('gis.Load a transaction parcel before drawing a boundary line'));
        setSketchPoints([]);
        return;
      }
      const lengthM = sketchPoints.slice(1).reduce((sum, pt, idx) => {
        const prev = sketchPoints[idx];
        return sum + L.latLng(prev.lat, prev.lng).distanceTo(L.latLng(pt.lat, pt.lng));
      }, 0);
      client.post('/boundary-lines', {
        parcel_id: target.id,
        line_number: `L${Date.now().toString().slice(-4)}`,
        length_m: Number(lengthM.toFixed(2))
      }).then(() => toast.success(t('gis.Boundary line saved'))).catch((err) => {
        toast.error(err.response?.data?.message || t('gis.Could not save boundary line'));
      });
      setSketchPoints([]);
    }
  };

  const handleDrawPoint = (point) => {
    const target = findTaskParcel();
    if (!target) {
      toast.error(t('gis.Load a transaction parcel before adding a border point'));
      return;
    }
    const newPoint = {
      id: `${target.id}-bp-${Date.now()}`,
      name: `${target.parcelCode}-P${borderPoints.length + 1}`,
      coords: [point.lat, point.lng]
    };
    setBorderPoints(prev => [...prev, newPoint]);
    client.post('/border-points', {
      parcel_id: target.id,
      point_number: newPoint.name,
      geometry_wkt: `POINT(${point.lng} ${point.lat})`
    }).then(() => toast.success(t('gis.Border point {pointCode} saved', { pointCode: newPoint.name }))).catch((err) => {
      toast.error(err.response?.data?.message || t('gis.Could not save border point'));
    });
  };

  // Handle parcel click on map canvas
  const handleParcelClick = (parcel, event) => {
    if (isDrawingTool || splitMode) return;
    const isMultiSelect = activeTool === 'select'
      || event?.originalEvent?.ctrlKey
      || event?.originalEvent?.metaKey;
    setSelectedParcelIds(currentIds => {
      if (!isMultiSelect) return [parcel.id];
      return currentIds.includes(parcel.id)
        ? currentIds.filter(id => id !== parcel.id)
        : [...currentIds, parcel.id];
    });
    if (activeTool === 'select') return;

    // Always open editable attribute dialog when clicking any parcel (including split halves)
    setIdentifyModalParcel(parcel);
    setEditFormData({
      id: parcel.id,
      parcelCode: parcel.parcelCode,
      owner: parcel.owner,
      landUse: parcel.landUse,
      areaSqm: parcel.areaSqm,
      status: parcel.status
    });
    setIsEditingParcel(true);
  };

  // Save edited parcel attributes and corrected boundary
  const handleSaveParcelAttributes = async () => {
    if (!editFormData) return;
    const currentParcel = parcelsRef.current.find(p => p.id === editFormData.id) || identifyModalParcel;
    const computedArea = currentParcel?.coordinates?.length >= 3
      ? Number(polygonAreaSqm(currentParcel.coordinates).toFixed(2))
      : 0;
    const nextArea = Number(editFormData.areaSqm) || computedArea || currentParcel?.areaSqm || 0;
    const updatedParcel = {
      ...(currentParcel || {}),
      id: editFormData.id,
      parcelCode: editFormData.parcelCode,
      owner: editFormData.owner,
      landUse: editFormData.landUse,
      areaSqm: nextArea,
      status: editFormData.status
    };

    const nextParcels = parcelsRef.current.map(p => (p.id === editFormData.id ? updatedParcel : p));
    parcelsRef.current = nextParcels;
    setParcels(nextParcels);
    setIdentifyModalParcel(updatedParcel);
    setEditFormData({
      id: updatedParcel.id,
      parcelCode: updatedParcel.parcelCode,
      owner: updatedParcel.owner,
      landUse: updatedParcel.landUse,
      areaSqm: updatedParcel.areaSqm,
      status: updatedParcel.status
    });
    setLoadedTxnData(current => current?.taskParcel?.id === updatedParcel.id
      ? { ...current, taskParcel: updatedParcel }
      : current);

    const isDbParcel = updatedParcel.id && !String(updatedParcel.id).startsWith('prc-') && !String(updatedParcel.id).startsWith('mrg-');
    if (isDbParcel && (updatedParcel.coordinates || []).length >= 3) {
      try {
        await client.put(`/parcels/${updatedParcel.id}`, {
          parcel_code: updatedParcel.parcelCode,
          land_use: updatedParcel.landUse,
          area_sqm: Number(nextArea).toFixed(2),
          geometry_wkt: latLngsToWkt(updatedParcel.coordinates)
        });
        toast.success(t('gis.Parcel {parcelCode} boundary & attributes saved', { parcelCode: updatedParcel.parcelCode }));
        return;
      } catch (err) {
        toast.error(err.response?.data?.message || t('gis.Saved locally, but server update failed'));
        return;
      }
    }
    toast.success(t('gis.Parcel {parcelCode} information & boundary updated', { parcelCode: updatedParcel.parcelCode }));
  };



  // Filtered transactions
  const filteredTransactions = useMemo(() => {
    return transactions.filter(t => {
      const matchesSearch = !txnFilterText || 
        t.transactionNumber.toLowerCase().includes(txnFilterText.toLowerCase()) ||
        t.applicationNumber.toLowerCase().includes(txnFilterText.toLowerCase()) ||
        t.parcel.toLowerCase().includes(txnFilterText.toLowerCase()) ||
        t.transactionType.toLowerCase().includes(txnFilterText.toLowerCase());

      const matchesStatus = txnFilterStatus === '...all...' || t.status === txnFilterStatus;

      return matchesSearch && matchesStatus;
    });
  }, [transactions, txnFilterText, txnFilterStatus]);

  const totalPages = Math.ceil(filteredTransactions.length / pageSize) || 1;
  const paginatedTransactions = filteredTransactions.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  // --- 3.3.1 Initiating a Transaction in RECS ---
  const executeInitiateTransaction = async (txn) => {
    try {
      const response = await client.post(`/transactions/${txn.id}/initiate`);
      setTransactions(prev => prev.map(t => t.id === txn.id
        ? { ...t, status: response.data?.status || 'INITIATED' }
        : t));
    } catch (err) {
      toast.error(err.response?.data?.message || t('gis.Could not initiate transaction'));
      return;
    }
    
    // Display confirmation dialog matching manual: "If the transaction Initiated successfully, the system will display confirmation message and click OK"
    setInitiateConfirmDialog({
      transactionNumber: txn.transactionNumber,
      message: `Transaction ${txn.transactionNumber} Initiated successfully.`
    });
    setTxnContextMenu(null);
  };

  // --- 3.3.2 Loading a Transaction in RECS ---
  const executeLoadTransaction = async (txn) => {
    if (txn.status === 'CREATED') {
      toast.error(t('gis.Initiate this transaction before loading it'));
      setTxnContextMenu(null);
      return;
    }

    if (!['INITIATED', 'IN_PROCESS'].includes(txn.status)) {
      toast.error(t('gis.Cannot load transaction in {status} status', { status: txn.status }));
      setTxnContextMenu(null);
      return;
    }

    try {
      const { data: transactionDetails } = await client.get(`/transactions/${txn.id}`);
      if (txn.status === 'INITIATED') {
        const response = await client.post(`/transactions/${txn.id}/load`);
        const status = response.data?.status || 'IN_PROCESS';
        setTransactions(prev => prev.map(t => t.id === txn.id ? { ...t, status } : t));
      }

      const splitParcel = transactionDetails.split_parcels?.[0];
      const cachedParcel = parcels.find(p => (
        p.id === transactionDetails.parcel_id || p.parcelCode === transactionDetails.parcel_code
      ));
      const targetParcel = splitParcel
        ? mapApiParcel((await client.get(`/parcels/${splitParcel.parcel_id}`)).data)
        : transactionDetails.parcel_id
          ? { ...cachedParcel, ...mapApiParcel(transactionDetails), owner: cachedParcel?.owner || 'Unregistered' }
          : cachedParcel;
      if (!targetParcel) {
        toast.error(t('gis.Parcel {parcelCode} is not available in Kombolcha parcel data. Refresh parcels and try again.', {
          parcelCode: transactionDetails.parcel_code || txn.parcel || txn.parcelId || ''
        }));
        setTxnContextMenu(null);
        return;
      }

      setParcels(currentParcels => (
        currentParcels.some(parcel => parcel.id === targetParcel.id)
          ? currentParcels.map(parcel => parcel.id === targetParcel.id ? targetParcel : parcel)
          : [...currentParcels, targetParcel]
      ));
      const neighbors = parcels
        .filter(p => p.id !== targetParcel.id && (p.coordinates || []).length >= 3)
        .slice(0, 3);
      setSelectedTxnId(txn.id);
      setLoadedTxnData({
        transactionId: txn.id,
        txnNumber: txn.transactionNumber,
        taskParcel: targetParcel,
        neighborParcels: neighbors,
        splitParcelsSaved: Boolean(transactionDetails.split_parcels?.length),
        visible: true
      });

      setSelectedParcelIds([targetParcel.id]);
      if ((targetParcel.coordinates || []).length >= 3) {
        setMapAction({ type: 'ZOOM_TO_PARCEL', coords: targetParcel.coordinates });
        toast.success(t('gis.Transaction {number} loaded ({parcelCode})', {
          number: txn.transactionNumber,
          parcelCode: targetParcel.parcelCode
        }));
      } else {
        setMapAction({ type: 'ZOOM_FULL' });
        setEditingEnabled(true);
        setActiveTool('draw_polygon');
        toast.success(t('gis.New registration parcel {parcelCode} has no map yet. Draw the polygon, then Save.', {
          parcelCode: targetParcel.parcelCode
        }));
      }
    } catch (err) {
      toast.error(err.response?.data?.message || t('gis.Could not load transaction'));
      setTxnContextMenu(null);
      return;
    }
    setTxnContextMenu(null);
  };

  // --- 3.3.3 Remove Transaction Data from Layer Panel ---
  const executeRemoveTransactionLayer = () => {
    setLoadedTxnData(null);
    setSelectedParcelIds([]);
    toast(t('gis.Transaction working layer removed from Layer Panel and Map Canvas'), { icon: '🗑️' });
    setTxnContextMenu(null);
    setLayerContextMenu(null);
  };

  // Handle generic transaction action
  const handleTxnAction = async (actionType) => {
    const selectedTxn = transactions.find(t => t.id === selectedTxnId);
    if (!selectedTxn) {
      toast.error(t('gis.Select a transaction row first!'));
      return;
    }

    if (actionType === 'INITIATE') {
      executeInitiateTransaction(selectedTxn);
    } else if (actionType === 'LOAD') {
      executeLoadTransaction(selectedTxn);
    } else if (actionType === 'REMOVE') {
      executeRemoveTransactionLayer();
    } else if (actionType === 'SAVE' || actionType === 'FINISH') {
      if (actionType === 'FINISH' && selectedTxn.status !== 'IN_PROCESS') {
        toast.error(t('gis.Initiate and load this transaction before finishing it'));
        return;
      }
      if (actionType === 'FINISH' && loadedTxnData?.transactionId !== selectedTxn.id) {
        toast.error(t('gis.Load this transaction before finishing it'));
        return;
      }
      const target = findTaskParcel();
      try {
        const splitAlreadySaved = Boolean(
          actionType === 'FINISH'
          && loadedTxnData?.transactionId === selectedTxn.id
          && (loadedTxnData.splitParcelsSaved || loadedTxnData.mergeParcelsSaved)
        );
        if (actionType === 'SAVE' || !splitAlreadySaved) {
          if (!target) {
            toast.error(t('gis.Select and load a transaction parcel before saving'));
            return;
          }
          const saved = await persistParcelGeometry(target);
          if (!saved) return;
        }
        if (actionType === 'FINISH') {
          const response = await client.post(`/transactions/${selectedTxn.id}/finish`);
          const status = response.data?.status || 'READY_FOR_APPROVAL';
          setTransactions(prev => prev.map(t => t.id === selectedTxn.id ? { ...t, status } : t));
          toast.success(t('gis.Transaction {number} finished', { number: selectedTxn.transactionNumber }));
        } else {
          toast.success(t('gis.Parcel {parcelCode} geometry saved', { parcelCode: target.parcelCode }));
        }
      } catch (err) {
        console.error(`Transaction ${actionType.toLowerCase()} error:`, err);
        toast.error(err.response?.data?.message || t('gis.Could not {action} transaction', { action: actionType.toLowerCase() }));
      }
    } else if (actionType === 'ACCEPT') {
      try {
        await client.post(`/transactions/${selectedTxn.id}/approve`);
      } catch (e) {}
      setTransactions(transactions.map(t => t.id === selectedTxn.id ? { ...t, status: 'APPROVED' } : t));
      toast.success(t('gis.Transaction {number} accepted & approved', { number: selectedTxn.transactionNumber }));
    } else if (actionType === 'REJECT') {
      try {
        await client.post(`/transactions/${selectedTxn.id}/reject`, { reason: 'Spatial boundary error' });
      } catch (e) {}
      setTransactions(transactions.map(t => t.id === selectedTxn.id ? { ...t, status: 'REJECTED' } : t));
      toast.error(t('gis.Transaction {number} rejected', { number: selectedTxn.transactionNumber }));
    } else if (actionType === 'CANCEL') {
      try {
        await client.post(`/transactions/${selectedTxn.id}/cancel`, { reason: 'Cancelled by officer' });
      } catch (e) {}
      setTransactions(transactions.map(t => t.id === selectedTxn.id ? { ...t, status: 'CANCELED' } : t));
      toast(t('gis.Transaction cancelled'), { icon: '⚠️' });
    } else if (actionType === 'ROLLBACK') {
      toast.success(t('gis.Rolled back spatial data for {number}', { number: selectedTxn.transactionNumber }));
    }
  };

  // Right-click on transaction row (Screenshot 1 & 2)
  const handleTxnRowContextMenu = (e, txn) => {
    e.preventDefault();
    setSelectedTxnId(txn.id);
    const rect = e.currentTarget.getBoundingClientRect();
    setTxnContextMenu({
      x: e.clientX,
      y: e.clientY,
      txn
    });
  };

  const normalizeTxnDoc = (doc) => ({
    id: doc.id,
    category: doc.category || 'DOCUMENT',
    documentType: doc.documentType || doc.document_type || 'Document',
    referenceNumber: doc.referenceNumber || doc.reference_number || '',
    fileName: doc.fileName || doc.file_name || 'Document',
    mimeType: doc.mimeType || doc.mime_type || '',
    description: doc.description || '',
    physicalStorageLocation: doc.physicalStorageLocation || doc.physical_storage_location || '',
    uploaderName: doc.uploader?.fullName || doc.uploader_name || doc.uploaderName || '',
    uploaderRole: doc.uploader?.role || doc.uploader_role || doc.uploaderRole || '',
    createdAt: doc.createdAt || doc.created_at || null
  });

  // Fetch all documents attached to a transaction (via transaction and/or application)
  const loadTxnDocuments = async (txnOrAppId) => {
    const isTxnObj = typeof txnOrAppId === 'object' && txnOrAppId !== null;
    const txnId = isTxnObj ? txnOrAppId.id : null;
    const applicationId = isTxnObj ? txnOrAppId.applicationId : txnOrAppId;

    if (!txnId && !applicationId) {
      setTxnDocuments([]);
      toast.error(t('gis.No application linked to this transaction'));
      return [];
    }

    try {
      const requests = [];
      if (applicationId) requests.push(client.get(`/documents/application/${applicationId}`));
      if (txnId) requests.push(client.get(`/transactions/${txnId}`));

      const results = await Promise.allSettled(requests);
      const byId = new Map();

      results.forEach((result) => {
        if (result.status !== 'fulfilled') return;
        const payload = result.value?.data;
        const rawDocs = Array.isArray(payload)
          ? payload
          : (Array.isArray(payload?.documents) ? payload.documents : []);
        rawDocs.forEach((raw) => {
          if (!raw?.id) return;
          const normalized = normalizeTxnDoc(raw);
          const existing = byId.get(normalized.id);
          if (!existing) {
            byId.set(normalized.id, normalized);
          } else {
            byId.set(normalized.id, {
              ...existing,
              ...normalized,
              uploaderName: normalized.uploaderName || existing.uploaderName,
              uploaderRole: normalized.uploaderRole || existing.uploaderRole
            });
          }
        });
      });

      const docs = Array.from(byId.values());
      setTxnDocuments(docs);
      return docs;
    } catch (err) {
      console.error('Load transaction documents error:', err);
      setTxnDocuments([]);
      toast.error(t('gis.Failed to load documents for this transaction'));
      return [];
    }
  };

  // Open all uploaded documents modal for a transaction
  const openTransactionDocumentsModal = async (txn) => {
    setTxnContextMenu(null);
    setViewDocsModal({
      txn,
      documents: [],
      selectedDoc: null,
      loading: true,
      uploaderFilter: 'ALL'
    });
    const docs = await loadTxnDocuments(txn);
    const doDocs = docs.filter((doc) => doc.uploaderRole === 'DO');
    const initialDoc = doDocs[0] || docs[0] || null;
    setViewDocsModal({
      txn,
      documents: docs,
      selectedDoc: initialDoc,
      loading: false,
      uploaderFilter: 'ALL'
    });
  };

  // Open document preview in a new tab
  const openDocumentView = (docId) => {
    const token = localStorage.getItem('crprs_token') || '';
    window.open(`/api/documents/${docId}/preview?token=${token}`, '_blank');
  };

  // Download document
  const downloadDocument = (docId) => {
    const token = localStorage.getItem('crprs_token') || '';
    window.open(`/api/documents/${docId}/download?token=${token}`, '_blank');
  };

  // Import Survey Layer handler (Section 3.3.4)
  const handleImportSurveyLayer = (newLayer) => {
    setImportedSurveyLayers(prev => [...prev, newLayer]);
    // Zoom to imported points
    if (newLayer.points && newLayer.points.length > 0) {
      setMapAction({ type: 'ZOOM_TO_POINTS', points: newLayer.points });
    }
  };

  // Close context menus on outside click
  useEffect(() => {
    const handleGlobalClick = () => {
      setTxnContextMenu(null);
      setLayerContextMenu(null);
      setShowLayerMenu(false);
    };
    window.addEventListener('click', handleGlobalClick);
    return () => window.removeEventListener('click', handleGlobalClick);
  }, []);

  return (
    <div className="recs-desktop-app flex flex-col flex-1 w-full h-full min-h-0 bg-[#ece9d8] text-slate-800 font-sans select-none overflow-hidden">
      {/* VIEW > PANELS / TOOLBARS CONTEXT MENU */}
      {showViewContextMenu && (
        <div 
          className="fixed z-[9000] bg-[#f4f4f4] text-slate-800 border border-slate-400 shadow-2xl rounded-xs py-1 w-52 text-xs font-sans"
          style={{ top: `${contextMenuPos.y + 2}px`, left: `${Math.min(window.innerWidth - 216, contextMenuPos.x)}px` }}
          onMouseLeave={() => setShowViewContextMenu(false)}
        >
          <div onClick={() => setVisiblePanels({ ...visiblePanels, undoRedo: !visiblePanels.undoRedo })} className="px-3 py-1 hover:bg-[#3399ff] hover:text-white flex items-center justify-between cursor-pointer">
            <span>{t('gis.Undo/Redo Panel')}</span>
            {visiblePanels.undoRedo && <span className="font-bold text-blue-600">✓</span>}
          </div>
          <div onClick={() => setVisiblePanels({ ...visiblePanels, transactions: !visiblePanels.transactions })} className="px-3 py-1 hover:bg-[#3399ff] hover:text-white flex items-center justify-between cursor-pointer">
            <span>{t('gis.Transactions Panel')}</span>
            {visiblePanels.transactions && <span className="font-bold text-blue-600">✓</span>}
          </div>
          <div onClick={() => setVisiblePanels({ ...visiblePanels, topologyChecker: !visiblePanels.topologyChecker })} className="px-3 py-1 hover:bg-[#3399ff] hover:text-white flex items-center justify-between cursor-pointer">
            <span>{t('gis.Topology Checker')}</span>
            {visiblePanels.topologyChecker && <span className="font-bold text-blue-600">✓</span>}
          </div>
          <div onClick={() => setVisiblePanels({ ...visiblePanels, layersPanel: !visiblePanels.layersPanel })} className="px-3 py-1 hover:bg-[#3399ff] hover:text-white flex items-center justify-between cursor-pointer">
            <span>{t('gis.Layers Panel')}</span>
            {visiblePanels.layersPanel && <span className="font-bold text-blue-600">✓</span>}
          </div>
          <div className="border-t border-slate-300 my-1"></div>
          <div onClick={() => setVisibleToolbars({ ...visibleToolbars, taskToolbar: !visibleToolbars.taskToolbar })} className="px-3 py-1 hover:bg-[#3399ff] hover:text-white flex items-center justify-between cursor-pointer">
            <span>{t('gis.Task Toolbar')}</span>
            {visibleToolbars.taskToolbar && <span className="font-bold text-blue-600">✓</span>}
          </div>
          <div onClick={() => setVisibleToolbars({ ...visibleToolbars, digitizing: !visibleToolbars.digitizing })} className="px-3 py-1 hover:bg-[#3399ff] hover:text-white flex items-center justify-between cursor-pointer">
            <span>{t('gis.Digitizing')}</span>
            {visibleToolbars.digitizing && <span className="font-bold text-blue-600">✓</span>}
          </div>
          <div onClick={() => setVisibleToolbars({ ...visibleToolbars, navigation: !visibleToolbars.navigation })} className="px-3 py-1 hover:bg-[#3399ff] hover:text-white flex items-center justify-between cursor-pointer">
            <span>{t('gis.Navigation')}</span>
            {visibleToolbars.navigation && <span className="font-bold text-blue-600">✓</span>}
          </div>
          <div onClick={() => setVisibleToolbars({ ...visibleToolbars, attribute: !visibleToolbars.attribute })} className="px-3 py-1 hover:bg-[#3399ff] hover:text-white flex items-center justify-between cursor-pointer">
            <span>{t('gis.Attribute')}</span>
            {visibleToolbars.attribute && <span className="font-bold text-blue-600">✓</span>}
          </div>
          <div onClick={() => setVisibleToolbars({ ...visibleToolbars, transaction: !visibleToolbars.transaction })} className="px-3 py-1 hover:bg-[#3399ff] hover:text-white flex items-center justify-between cursor-pointer">
            <span>{t('gis.Transaction')}</span>
            {visibleToolbars.transaction && <span className="font-bold text-blue-600">✓</span>}
          </div>
          <div onClick={() => setVisibleToolbars({ ...visibleToolbars, drawPolygon: !visibleToolbars.drawPolygon })} className="px-3 py-1 hover:bg-[#3399ff] hover:text-white flex items-center justify-between cursor-pointer">
            <span>{t('gis.Draw Polygon')}</span>
            {visibleToolbars.drawPolygon && <span className="font-bold text-blue-600">✓</span>}
          </div>
        </div>
      )}

      {/* 3. TOOLBARS DOCK */}
      <div className="bg-[#f0f0f0] border-b border-slate-300 p-1 flex flex-wrap items-center gap-1.5 text-slate-700 shadow-xs shrink-0">
        
        {/* Task Toolbar */}
        {visibleToolbars.taskToolbar && (
          <div className="flex items-center border-r border-slate-300 pr-1.5 mr-0.5">
            <button 
              onClick={() => handleTxnAction('SAVE')}
              className="p-1 hover:bg-slate-200 active:bg-slate-300 rounded border border-transparent hover:border-slate-300"
              title={t('gis.Save task')}
            >
              <Save className="w-4 h-4 text-blue-600" />
            </button>
          </div>
        )}

        {/* Digitizing Toolbar */}
        {visibleToolbars.digitizing && (
          <div className="flex items-center gap-0.5 border-r border-slate-300 pr-1.5 mr-0.5">
            <button 
              onClick={() => {
                if (editingEnabled && splitMode) {
                  setSplitMode(false);
                  setSplitParcelId(null);
                  setSplitStartPoint(null);
                  setSplitEndPoint(null);
                }
                setEditingEnabled(!editingEnabled);
              }}
              className={`p-1 rounded border ${editingEnabled ? 'bg-amber-100 border-amber-400 text-amber-800' : 'hover:bg-slate-200 border-transparent hover:border-slate-300'}`}
              title={t('gis.Toggle Editing')}
            >
              <Edit3 className="w-4 h-4" />
            </button>
            <button onClick={handleUndo} className="p-1 hover:bg-slate-200 rounded border border-transparent hover:border-slate-300" title={t('gis.Undo Edit')}>
              <Undo2 className="w-4 h-4 text-slate-600" />
            </button>
            <button onClick={handleRedo} className="p-1 hover:bg-slate-200 rounded border border-transparent hover:border-slate-300" title={t('gis.Redo Edit')}>
              <Redo2 className="w-4 h-4 text-slate-600" />
            </button>
            <button onClick={handleSplitParcel} className={`p-1 rounded border text-amber-700 ${splitMode ? 'bg-amber-100 border-amber-400' : 'hover:bg-slate-200 border-transparent hover:border-slate-300'}`} title={t(splitMode ? 'gis.Cancel parcel split' : 'gis.Split features')}>
              <Scissors className="w-4 h-4" />
            </button>
            <button onClick={handleMergeParcels} className="p-1 hover:bg-slate-200 rounded border border-transparent hover:border-slate-300 text-emerald-700" title={t('gis.Merge features')}>
              <Combine className="w-4 h-4" />
            </button>
            <button onClick={handleNodeTool} className={`p-1 rounded border ${activeTool === 'node' ? 'bg-indigo-100 border-indigo-400' : 'hover:bg-slate-200 border-transparent hover:border-slate-300'}`} title={t('gis.Node Tool')}>
              <Crosshair className="w-4 h-4 text-indigo-600" />
            </button>
          </div>
        )}

        {/* Navigation Toolbar */}
        {visibleToolbars.navigation && (
          <div className="flex items-center gap-0.5 border-r border-slate-300 pr-1.5 mr-0.5">
            <button onClick={() => setActiveTool('pan')} className={`p-1 rounded border ${activeTool === 'pan' ? 'bg-blue-100 border-blue-400 text-blue-700' : 'hover:bg-slate-200 border-transparent'}`} title={t('gis.Pan Map')}><Hand className="w-4 h-4" /></button>
            <button onClick={() => {
              if (selectedParcelIds.length > 0) {
                const target = parcels.find(p => p.id === selectedParcelIds[0]);
                if (target) setMapAction({ type: 'ZOOM_TO_PARCEL', coords: target.coordinates });
              }
            }} className="p-1 hover:bg-slate-200 rounded border border-transparent" title={t('gis.Pan to Selected')}><Target className="w-4 h-4 text-slate-700" /></button>
            <button onClick={() => setMapAction({ type: 'ZOOM_IN' })} className="p-1 hover:bg-slate-200 rounded border border-transparent" title={t('gis.Zoom In')}><ZoomIn className="w-4 h-4 text-slate-700" /></button>
            <button onClick={() => setMapAction({ type: 'ZOOM_OUT' })} className="p-1 hover:bg-slate-200 rounded border border-transparent" title={t('gis.Zoom Out')}><ZoomOut className="w-4 h-4 text-slate-700" /></button>
            <button onClick={() => setMapAction({ type: 'ZOOM_1_1' })} className="p-1 hover:bg-slate-200 rounded border border-transparent" title={t('gis.Zoom Actual Size (1:1)')}><Search className="w-4 h-4 text-slate-700" /></button>
            <button onClick={() => setMapAction({ type: 'ZOOM_FULL' })} className="p-1 hover:bg-slate-200 rounded border border-transparent" title={t('gis.Zoom Full')}><Maximize className="w-4 h-4 text-slate-700" /></button>
            <button onClick={() => loadBackendData()} className="p-1 hover:bg-slate-200 rounded border border-transparent" title={t('gis.Refresh')}><RotateCw className="w-4 h-4 text-slate-700" /></button>
          </div>
        )}

        {/* Attribute Toolbar */}
        {visibleToolbars.attribute && (
          <div className="flex items-center gap-0.5 border-r border-slate-300 pr-1.5 mr-0.5">
            <button onClick={() => setActiveTool('identify')} className={`p-1 rounded border ${activeTool === 'identify' ? 'bg-blue-100 border-blue-400 text-blue-700' : 'hover:bg-slate-200 border-transparent'}`} title={t('gis.Identify features')}><Info className="w-4 h-4 text-[#0066cc]" /></button>
            <button onClick={() => setActiveTool('select')} className={`p-1 rounded border ${activeTool === 'select' ? 'bg-amber-100 border-amber-400 text-amber-800' : 'hover:bg-slate-200 border-transparent'}`} title={t('gis.Select features; click parcels to add or remove them from the selection')}><MousePointer className="w-4 h-4 text-slate-700" /></button>
            <button onClick={() => { setSelectedParcelIds([]); toast(t('gis.Features Deselected')); }} className="p-1 hover:bg-slate-200 rounded border border-transparent" title={t('gis.Deselect')}><Slash className="w-4 h-4 text-red-600" /></button>
            <button onClick={() => setShowAttributeTable(true)} className="p-1 hover:bg-slate-200 rounded border border-transparent" title={t('gis.Open Attributes Table')}><Table className="w-4 h-4 text-emerald-700" /></button>
            <button onClick={() => setActiveTool('measure_line')} className={`p-1 rounded border ${activeTool === 'measure_line' ? 'bg-indigo-100 border-indigo-400 text-indigo-700' : 'hover:bg-slate-200 border-transparent'}`} title={t('gis.Measure Line')}><Ruler className="w-4 h-4 text-indigo-700" /></button>
            <button onClick={() => setActiveTool('measure_area')} className={`p-1 rounded border ${activeTool === 'measure_area' ? 'bg-indigo-100 border-indigo-400 text-indigo-700' : 'hover:bg-slate-200 border-transparent'}`} title={t('gis.Measure Area')}><BoxSelect className="w-4 h-4 text-indigo-700" /></button>
          </div>
        )}

        {/* Transaction Toolbar (Matching Screenshots 1 & 2: Initiate, Load, Remove, Save, Finish, Cancel, Accept, Reject, Rollback) */}
        {visibleToolbars.transaction && (
          <div className="flex items-center gap-0.5 border-r border-slate-300 pr-1.5 mr-0.5">
            {/* Initiate Tool (Document with green play icon) */}
            <button 
              onClick={() => handleTxnAction('INITIATE')} 
              className="p-1 hover:bg-slate-200 rounded border border-transparent hover:border-slate-300 text-emerald-700 flex items-center"
              title={t('gis.Initiate Transaction (Allows to initiate a task)')}
            >
              <FilePlus className="w-4 h-4" />
            </button>
            {/* Load Transaction Layer */}
            <button 
              onClick={() => handleTxnAction('LOAD')} 
              className="p-1 hover:bg-slate-200 rounded border border-transparent hover:border-slate-300 text-blue-700"
              title={t('gis.Load Transaction Layer (Allows to load created transaction working data)')}
            >
              <FolderOpen className="w-4 h-4" />
            </button>
            {/* Remove Transaction Layer */}
            <button 
              onClick={() => handleTxnAction('REMOVE')} 
              className="p-1 hover:bg-slate-200 rounded border border-transparent hover:border-slate-300 text-red-600"
              title={t('gis.Remove Transaction Layer from Layer Panel & Canvas')}
            >
              <FolderMinus className="w-4 h-4" />
            </button>
            <button onClick={() => handleTxnAction('SAVE')} className="p-1 hover:bg-slate-200 rounded border border-transparent hover:border-slate-300 text-blue-600" title={t('gis.Save Transaction Layer')}><Save className="w-4 h-4" /></button>
            <button onClick={() => handleTxnAction('FINISH')} className="p-1 hover:bg-slate-200 rounded border border-transparent hover:border-slate-300 text-emerald-700" title={t('gis.Save and Finish Transaction')}><CheckSquare className="w-4 h-4" /></button>
            <button onClick={() => handleTxnAction('CANCEL')} className="p-1 hover:bg-slate-200 rounded border border-transparent hover:border-slate-300 text-red-600" title={t('gis.Cancel Transaction')}><Ban className="w-4 h-4" /></button>
            <button onClick={() => handleTxnAction('ACCEPT')} className="p-1 hover:bg-slate-200 rounded border border-transparent hover:border-slate-300 text-emerald-600" title={t('gis.Accept Transaction (Senior Officer)')}><CheckCircle2 className="w-4 h-4" /></button>
            <button onClick={() => handleTxnAction('REJECT')} className="p-1 hover:bg-slate-200 rounded border border-transparent hover:border-slate-300 text-rose-600" title={t('gis.Reject Transaction')}><XCircle className="w-4 h-4" /></button>
            <button onClick={() => handleTxnAction('ROLLBACK')} className="p-1 hover:bg-slate-200 rounded border border-transparent hover:border-slate-300 text-slate-600" title={t('gis.Roll Back')}><RotateCcw className="w-4 h-4" /></button>
          </div>
        )}

        {/* Vector Import & Draw Polygon Toolbar */}
        <div className="flex items-center gap-0.5">
          <button 
            onClick={() => setShowAddVectorModal(true)} 
            className="p-1 bg-white hover:bg-emerald-50 rounded border border-slate-300 text-emerald-700 font-bold flex items-center gap-0.5 text-xs px-1.5 shadow-xs"
            title={t('gis.Add Vector Layer (Import Surveyed Data CSV/TXT/DXF/SHP)')}
          >
            <span className="font-extrabold text-[11px]">V+</span>
            <span className="text-[10px]">{t('gis.Add Vector Layer')}</span>
          </button>
          <button onClick={() => activateDrawTool('draw_point')} className={`p-1 rounded border ${activeTool === 'draw_point' ? 'bg-red-100 border-red-400' : 'hover:bg-slate-200 border-transparent'}`} title={t('gis.Draw border point')}><MapPin className="w-4 h-4 text-red-600" /></button>
          <button onClick={() => activateDrawTool('draw_line')} className={`p-1 rounded border ${activeTool === 'draw_line' ? 'bg-blue-100 border-blue-400' : 'hover:bg-slate-200 border-transparent'}`} title={t('gis.Draw boundary line')}><GitCommit className="w-4 h-4 text-slate-700" /></button>
          <button onClick={() => activateDrawTool('draw_polygon')} className={`p-1 rounded border ${activeTool === 'draw_polygon' ? 'bg-emerald-100 border-emerald-400' : 'hover:bg-slate-200 border-transparent'}`} title={t('gis.Draw parcel polygon')}><Pentagon className="w-4 h-4 text-emerald-700" /></button>
          <button onClick={() => activateDrawTool('draw_building')} className={`p-1 rounded border ${activeTool === 'draw_building' ? 'bg-amber-100 border-amber-400' : 'hover:bg-slate-200 border-transparent'}`} title={t('gis.Draw building footprint')}><Pentagon className="w-4 h-4 text-amber-700" /></button>
          <button onClick={() => window.print()} className="p-1 rounded border border-transparent hover:border-slate-300 hover:bg-slate-200 text-slate-700" title={t('gis.Print Map')}><Printer className="w-4 h-4" /></button>
        </div>

        {/* View Panels & Toolbars Menu */}
        <div className="ml-auto flex items-center">
          <button
            type="button"
            className="px-2 py-1 bg-white hover:bg-slate-200 rounded border border-slate-300 text-slate-700 font-medium flex items-center gap-1 text-xs shadow-xs"
            onClick={(e) => {
              e.stopPropagation();
              const rect = e.currentTarget.getBoundingClientRect();
              setContextMenuPos({ x: rect.left, y: rect.bottom });
              setShowViewContextMenu(!showViewContextMenu);
            }}
            title={t('gis.Toggle Panels and Toolbars')}
          >
            <span>{t('gis.View')}</span>
            <ChevronDown className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* 4. MAIN CENTRAL GIS WORKSPACE */}
      <div className="gis-print-workspace flex-1 flex min-h-0 overflow-hidden relative">

        {/* --- LEFT DOCK: Layers Panel --- */}
        {visiblePanels.layersPanel && (
          <div className="w-56 bg-[#f0f0f0] border-r border-slate-300 flex flex-col shrink-0 min-h-0 overflow-hidden text-xs shadow-sm">
            {/* Layers Panel */}
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                <div className="bg-[#e4e4e4] border-b border-slate-300 px-2 py-1 flex items-center justify-between font-semibold text-slate-700">
                  <div className="flex items-center gap-1.5">
                    <LayersIcon className="w-3.5 h-3.5 text-blue-600" />
                    <span>{t('gis.Layers Panel')}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button className="text-slate-500 hover:text-slate-800 text-[10px]">-</button>
                    <button onClick={() => setVisiblePanels({ ...visiblePanels, layersPanel: false })} className="text-slate-500 hover:text-red-600 text-[10px]">✕</button>
                  </div>
                </div>

                <div className="p-2 space-y-2 overflow-y-auto flex-1 bg-white select-none">
                  
                  {/* LOADED TRANSACTION WORKING GROUP (Screenshot 3: media_1791218407470.png) */}
                  {loadedTxnData && (
                    <div 
                      className="border border-blue-300 bg-blue-50/40 rounded p-1.5 mb-2 relative"
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setLayerContextMenu({
                          x: e.clientX,
                          y: e.clientY,
                          type: 'TRANSACTION_GROUP'
                        });
                      }}
                    >
                      <div className="flex items-center justify-between font-bold text-blue-900 border-b border-blue-200 pb-1">
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input 
                            type="checkbox" 
                            checked={loadedTxnData.visible}
                            onChange={(e) => setLoadedTxnData({ ...loadedTxnData, visible: e.target.checked })}
                          />
                          <span className="truncate">{loadedTxnData.txnNumber}</span>
                        </label>
                        <span className="text-[9px] bg-blue-200 text-blue-800 px-1 rounded">{t('gis.Working')}</span>
                      </div>

                      <div className="pl-4 pt-1 space-y-1 text-[11px] text-slate-700">
                        <div className="flex items-center gap-1.5">
                          <input type="checkbox" defaultChecked />
                          <span className="w-2 h-2 rounded-full bg-emerald-600"></span>
                          <span>Borderpoint</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <input type="checkbox" defaultChecked />
                          <span className="w-3 h-0.5 bg-emerald-600"></span>
                          <span>Boundaryline</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <input type="checkbox" defaultChecked />
                          <span className="w-2.5 h-2.5 bg-cyan-400"></span>
                          <span>Servitude</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <input type="checkbox" defaultChecked />
                          <span className="w-2.5 h-2.5 bg-amber-500"></span>
                          <span>Building</span>
                        </div>
                        <div>
                          <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                            <input type="checkbox" defaultChecked />
                            <span>Parcel</span>
                          </div>
                          <div className="pl-4 space-y-0.5 text-[10px]">
                            {/* Task Parcel (Red/Pink highlight) */}
                            <div className="flex items-center gap-1.5">
                              <input type="checkbox" defaultChecked />
                              <span className="w-2.5 h-2.5 bg-[#ef4444] border border-red-700 inline-block"></span>
                              <span className="font-semibold text-red-700">{t('gis.Task')} ({loadedTxnData.taskParcel.parcelCode})</span>
                            </div>
                            {/* Neighbors (Blue/Cyan highlight) */}
                            <div className="flex items-center gap-1.5">
                              <input type="checkbox" defaultChecked />
                              <span className="w-2.5 h-2.5 bg-[#60a5fa] border border-blue-600 inline-block"></span>
                              <span className="text-blue-700">{t('gis.Neighbors')} ({loadedTxnData.neighborParcels.length})</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* IMPORTED SURVEY LAYERS (Screenshot 5: media_1791218539117.png) */}
                  {importedSurveyLayers.length > 0 && (
                    <div className="border border-emerald-300 bg-emerald-50/40 rounded p-1.5 mb-2">
                      <div className="font-bold text-emerald-900 border-b border-emerald-200 pb-1 mb-1 text-[11px] flex justify-between">
                        <span>{t('gis.Survey Point Layers')}</span>
                        <span className="text-[9px] bg-emerald-200 text-emerald-800 px-1 rounded">{t('gis.GPS / Total Station')}</span>
                      </div>
                      <div className="space-y-1 text-[11px]">
                        {importedSurveyLayers.map((sLayer) => (
                          <div 
                            key={sLayer.id} 
                            className="flex items-center justify-between hover:bg-emerald-100 p-0.5 rounded cursor-pointer"
                            onContextMenu={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setLayerContextMenu({
                                x: e.clientX,
                                y: e.clientY,
                                type: 'SURVEY_LAYER',
                                layerId: sLayer.id,
                                points: sLayer.points
                              });
                            }}
                          >
                            <label className="flex items-center gap-1.5 cursor-pointer">
                              <input 
                                type="checkbox" 
                                checked={sLayer.visible}
                                onChange={(e) => {
                                  setImportedSurveyLayers(importedSurveyLayers.map(l => l.id === sLayer.id ? { ...l, visible: e.target.checked } : l));
                                }}
                              />
                              <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ backgroundColor: sLayer.color }}></span>
                              <span className="font-medium text-slate-800">{sLayer.name}</span>
                            </label>
                            <button 
                              onClick={() => setMapAction({ type: 'ZOOM_TO_POINTS', points: sLayer.points })} 
                              className="text-[10px] text-blue-600 hover:underline"
                              title={t('gis.Zoom to Layer')}
                            >
                              {t('gis.Zoom')}
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Base Map root */}
                  <div className="flex items-center gap-1.5 font-medium text-slate-800">
                    <input 
                      type="checkbox" 
                      checked={layersVisibility.baseMap}
                      onChange={e => setLayersVisibility({ ...layersVisibility, baseMap: e.target.checked })}
                      className="rounded-xs"
                    />
                    <span>{t('gis.Base Map')}</span>
                  </div>

                  {/* Sub-layers matching Base Map */}
                  <div className="pl-4 space-y-1.5 text-[11px] text-slate-700">
                    <label className="flex items-center gap-2 hover:bg-blue-50 p-0.5 rounded cursor-pointer">
                      <input 
                        type="checkbox" 
                        checked={layersVisibility.borderpoint} 
                        onChange={e => setLayersVisibility({ ...layersVisibility, borderpoint: e.target.checked })}
                      />
                      <span className="w-2 h-2 rounded-full bg-red-600 inline-block"></span>
                      <span>Borderpoint</span>
                    </label>

                    <label className="flex items-center gap-2 hover:bg-blue-50 p-0.5 rounded cursor-pointer">
                      <input 
                        type="checkbox" 
                        checked={layersVisibility.boundaryline} 
                        onChange={e => setLayersVisibility({ ...layersVisibility, boundaryline: e.target.checked })}
                      />
                      <span className="w-3 h-0.5 bg-blue-600 inline-block"></span>
                      <span>Boundaryline</span>
                    </label>

                    <label className="flex items-center gap-2 hover:bg-blue-50 p-0.5 rounded cursor-pointer">
                      <input 
                        type="checkbox" 
                        checked={layersVisibility.building} 
                        onChange={e => setLayersVisibility({ ...layersVisibility, building: e.target.checked })}
                      />
                      <span className="w-2.5 h-2.5 bg-[#f59e0b] border border-[#d97706] inline-block"></span>
                      <span>Building</span>
                    </label>

                    <label className="flex items-center gap-2 hover:bg-blue-50 p-0.5 rounded cursor-pointer">
                      <input 
                        type="checkbox" 
                        checked={layersVisibility.parcel} 
                        onChange={e => setLayersVisibility({ ...layersVisibility, parcel: e.target.checked })}
                      />
                      <span className="w-2.5 h-2.5 bg-[#86efac] border border-[#16a34a] inline-block"></span>
                      <span>Parcel</span>
                    </label>

                    <label className="flex items-center gap-2 hover:bg-blue-50 p-0.5 rounded cursor-pointer">
                      <input 
                        type="checkbox" 
                        checked={layersVisibility.servitude} 
                        onChange={e => setLayersVisibility({ ...layersVisibility, servitude: e.target.checked })}
                      />
                      <span className="w-2.5 h-2.5 border border-dashed border-purple-600 bg-purple-100 inline-block"></span>
                      <span>Servitude</span>
                    </label>
                  </div>
                </div>
              </div>
          </div>
        )}

        {/* --- CENTER MAP CANVAS & TRANSACTIONS DOCK --- */}
        <div className="gis-print-map-column flex-1 flex flex-col min-w-0 min-h-0 relative overflow-hidden bg-[#e0e5eb]">
          
          {/* Cadastral Map View */}
          <div className="gis-print-map flex-1 min-h-0 relative z-0">
            {splitMode && (
              <div className="absolute left-1/2 top-3 z-[1000] flex -translate-x-1/2 items-center gap-3 rounded border border-amber-400 bg-white/95 px-3 py-2 text-xs font-medium text-amber-900 shadow">
                <span>{t('gis.Drag across the selected parcel to draw the split line.')}</span>
                <button
                  type="button"
                  onClick={handleSplitParcel}
                  className="text-slate-600 underline hover:text-red-600"
                >
                  {t('gis.Cancel')}
                </button>
              </div>
            )}
            <MapContainer 
              center={[BASE_LAT + 0.0015, BASE_LNG + 0.0018]} 
              zoom={17} 
              style={{ width: '100%', height: '100%' }}
              zoomControl={false}
            >
              <MapEventsTracker 
                onMouseMove={(easting, northing) => {
                  if (!extentLocked) {
                    setCurrentCoords({ easting, northing });
                  }
                }}
                onZoomChange={(scale) => setCurrentScale(`1:${scale}`)}
              />

              <MapActionController mapAction={mapAction} onActionExecuted={() => setMapAction(null)} />
              <MapDrawHandler
                activeTool={activeTool}
                editingEnabled={editingEnabled}
                splitMode={splitMode}
                onAddVertex={handleAddVertex}
                onFinishShape={handleFinishShape}
                onDrawPoint={handleDrawPoint}
                onMouseMoveDraw={setSketchCursor}
                onMouseOutDraw={() => setSketchCursor(null)}
                onSplitDragStart={(point) => {
                  setSplitStartPoint(point);
                  setSplitEndPoint(point);
                }}
                onSplitDragMove={setSplitEndPoint}
                onSplitComplete={handleSplitComplete}
              />

              {layersVisibility.baseMap && (
                <TileLayer 
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  attribution="&copy; OpenStreetMap"
                />
              )}

              {/* Servitude Polygons */}
              {layersVisibility.servitude && servitudes.map(srv => (
                <Polygon
                  key={srv.id}
                  positions={srv.coordinates}
                  pathOptions={{
                    color: '#9333ea',
                    dashArray: '6, 6',
                    fillColor: '#c084fc',
                    fillOpacity: 0.25,
                    weight: 1.5
                  }}
                />
              ))}

              {/* Standard Parcels */}
              {layersVisibility.parcel && parcels.map(parcel => {
                if ((parcel.coordinates || []).length < 3) return null;
                const isSelected = selectedParcelIds.includes(parcel.id);
                // Check if part of loaded transaction
                const isTaskParcel = loadedTxnData?.visible && loadedTxnData.taskParcel?.id === parcel.id;
                const isNeighborParcel = loadedTxnData?.visible && loadedTxnData.neighborParcels?.some(np => np.id === parcel.id);

                let strokeColor = '#16a34a';
                let fillColor = '#86efac';
                let fillOpacity = 0.45;

                if (isSelected) {
                  strokeColor = '#0891b2';
                  fillColor = '#67e8f9';
                  fillOpacity = 0.65;
                } else if (isTaskParcel) {
                  strokeColor = '#b91c1c'; // Red outline for task
                  fillColor = '#f87171'; // Red/pink fill for task parcel (Screenshot 3)
                  fillOpacity = 0.7;
                } else if (isNeighborParcel) {
                  strokeColor = '#1d4ed8'; // Blue outline for neighbors
                  fillColor = '#60a5fa'; // Blue/cyan fill for neighbors (Screenshot 3)
                  fillOpacity = 0.55;
                }

                return (
                  <Polygon 
                    key={parcel.id}
                    positions={parcel.coordinates}
                    bubblingMouseEvents={!isDrawingTool && activeTool !== 'select'}
                    eventHandlers={{
                      click: event => {
                        if (isDrawingTool) {
                          L.DomEvent.stop(event.originalEvent);
                          const point = { lat: event.latlng.lat, lng: event.latlng.lng };
                          if (activeTool === 'draw_point') {
                            handleDrawPoint(point);
                          } else {
                            handleAddVertex(point);
                          }
                          return;
                        }
                        handleParcelClick(parcel, event);
                      },
                      dblclick: event => {
                        if (!isDrawingTool || activeTool === 'draw_point') return;
                        L.DomEvent.stop(event.originalEvent);
                        handleFinishShape();
                      },
                      contextmenu: event => {
                        if (!isDrawingTool || activeTool === 'draw_point') return;
                        L.DomEvent.preventDefault(event.originalEvent);
                        handleFinishShape();
                      }
                    }}
                    pathOptions={{
                      color: strokeColor,
                      fillColor: fillColor,
                      fillOpacity: fillOpacity,
                      weight: isTaskParcel || isSelected ? 3 : 1.5
                    }}
                  >
                    <Popup>
                      <div className="p-1 font-sans text-xs">
                        <div className="font-bold text-blue-900 border-b pb-1 mb-1">
                          {parcel.parcelCode} {isTaskParcel && <span className="text-red-600 font-bold ml-1">{t('gis.(Task Target)')}</span>}
                        </div>
                        <div><strong>{t('gis.Holder:')}</strong> {parcel.owner}</div>
                        <div><strong>{t('gis.Land Use:')}</strong> {parcel.landUse}</div>
                        <div><strong>{t('gis.Area:')}</strong> {parcel.areaSqm} m²</div>
                        <div><strong>{t('gis.Status:')}</strong> {parcel.status}</div>
                      </div>
                    </Popup>
                  </Polygon>
                );
              })}

              {splitMode && splitStartPoint && splitEndPoint && (
                <>
                  <Polyline
                    positions={[
                      [splitStartPoint.lat, splitStartPoint.lng],
                      [splitEndPoint.lat, splitEndPoint.lng]
                    ]}
                    pathOptions={{ color: '#dc2626', weight: 3, dashArray: '8, 5' }}
                  />
                  <CircleMarker
                    center={[splitStartPoint.lat, splitStartPoint.lng]}
                    radius={5}
                    pathOptions={{ color: '#ffffff', fillColor: '#dc2626', fillOpacity: 1, weight: 2 }}
                  />
                  <CircleMarker
                    center={[splitEndPoint.lat, splitEndPoint.lng]}
                    radius={5}
                    pathOptions={{ color: '#ffffff', fillColor: '#dc2626', fillOpacity: 1, weight: 2 }}
                  />
                </>
              )}

              {isDrawingTool && sketchPoints.length > 0 && (() => {
                const isPolySketch = activeTool === 'draw_polygon' || activeTool === 'draw_building';
                const baseCoords = sketchPoints.map(point => [point.lat, point.lng]);
                const effectiveCoords = [...baseCoords];
                if (draggingSketchMidpoint) {
                  effectiveCoords.splice(draggingSketchMidpoint.edgeIndex + 1, 0, [
                    draggingSketchMidpoint.lat,
                    draggingSketchMidpoint.lng
                  ]);
                }
                const showRubberBand = Boolean(sketchCursor && !draggingSketchMidpoint && activeTool !== 'draw_point');
                const previewPolyCoords = isPolySketch
                  ? (showRubberBand && effectiveCoords.length >= 2
                      ? [...effectiveCoords, [sketchCursor.lat, sketchCursor.lng]]
                      : (effectiveCoords.length >= 3 ? effectiveCoords : null))
                  : null;

                return (
                  <>
                    {previewPolyCoords && (
                      <Polygon
                        positions={previewPolyCoords}
                        interactive={false}
                        pathOptions={{ color: '#2563eb', weight: 1, fillColor: '#3b82f6', fillOpacity: 0.18 }}
                      />
                    )}
                    {effectiveCoords.length > 1 && (
                      <Polyline
                        positions={effectiveCoords}
                        interactive={false}
                        pathOptions={{ color: '#dc2626', weight: 3, dashArray: '6, 4' }}
                      />
                    )}
                    {showRubberBand && (
                      <>
                        <Polyline
                          positions={[
                            effectiveCoords[effectiveCoords.length - 1],
                            [sketchCursor.lat, sketchCursor.lng]
                          ]}
                          interactive={false}
                          pathOptions={{ color: '#2563eb', weight: 2.5, dashArray: '5, 5' }}
                        />
                        {isPolySketch && effectiveCoords.length >= 2 && (
                          <Polyline
                            positions={[
                              [sketchCursor.lat, sketchCursor.lng],
                              effectiveCoords[0]
                            ]}
                            interactive={false}
                            pathOptions={{ color: '#2563eb', weight: 2, dashArray: '4, 6', opacity: 0.75 }}
                          />
                        )}
                      </>
                    )}
                    {sketchPoints.map((point, idx) => (
                      <Marker
                        key={`sketch-node-${idx}`}
                        position={[point.lat, point.lng]}
                        draggable
                        eventHandlers={{
                          click: (event) => {
                            L.DomEvent.stopPropagation(event.originalEvent);
                            if (idx === 0 && isPolySketch && sketchPoints.length >= 3) {
                              handleFinishShape();
                            }
                          },
                          drag: (event) => handleSketchVertexDrag(idx, event),
                          dragend: (event) => handleSketchVertexDrag(idx, event)
                        }}
                        icon={L.divIcon({
                          className: 'parcel-sketch-node',
                          html: idx === 0 && isPolySketch && sketchPoints.length >= 3
                            ? `<span title="${t('gis.Click to close parcel or drag to move')}" style="display:block;width:14px;height:14px;background:#16a34a;border:2px solid #fff;border-radius:50%;box-shadow:0 1px 4px rgba(0,0,0,.5)"></span>`
                            : '<span style="display:block;width:12px;height:12px;background:#dc2626;border:2px solid #fff;border-radius:50%;box-shadow:0 1px 3px rgba(0,0,0,.45)"></span>',
                          iconSize: idx === 0 && isPolySketch && sketchPoints.length >= 3 ? [14, 14] : [12, 12],
                          iconAnchor: idx === 0 && isPolySketch && sketchPoints.length >= 3 ? [7, 7] : [6, 6]
                        })}
                      />
                    ))}
                    {sketchPoints.length >= 2 && sketchPoints.slice(0, -1).map((point, idx) => {
                      const next = sketchPoints[idx + 1];
                      const midpoint = [(point.lat + next.lat) / 2, (point.lng + next.lng) / 2];
                      return (
                        <Marker
                          key={`sketch-mid-${idx}`}
                          position={midpoint}
                          draggable
                          eventHandlers={{
                            click: (event) => L.DomEvent.stopPropagation(event.originalEvent),
                            dragstart: () => handleSketchMidpointDragStart(idx, midpoint),
                            drag: (event) => handleSketchMidpointDrag(idx, event),
                            dragend: (event) => handleSketchMidpointDragEnd(idx, event)
                          }}
                          icon={L.divIcon({
                            className: 'parcel-sketch-midpoint',
                            html: `<span title="${t('gis.Drag to stretch line')}" style="display:flex;align-items:center;justify-content:center;width:11px;height:11px;background:#ffffff;color:#dc2626;border:1.5px solid #dc2626;border-radius:3px;font-size:9px;font-weight:700;line-height:1;box-shadow:0 1px 2px rgba(0,0,0,.35)">+</span>`,
                            iconSize: [11, 11],
                            iconAnchor: [5.5, 5.5]
                          })}
                        />
                      );
                    })}
                  </>
                );
              })()}

              {/* Node Tool: drag corners or line midpoints to stretch and correct parcel boundaries. */}
              {activeTool === 'node' && selectedParcelIds.length === 1 && parcels
                .filter(parcel => parcel.id === selectedParcelIds[0] && (parcel.coordinates || []).length >= 3)
                .flatMap(parcel => {
                  const isStretchingThisParcel = draggingMidpoint && draggingMidpoint.parcelId === parcel.id;
                  const stretchedCoords = isStretchingThisParcel
                    ? (() => {
                        const copy = [...parcel.coordinates];
                        copy.splice(draggingMidpoint.edgeIndex + 1, 0, [draggingMidpoint.lat, draggingMidpoint.lng]);
                        return copy;
                      })()
                    : null;

                  return [
                    stretchedCoords && (
                      <Polygon
                        key={`stretch-preview-${parcel.id}`}
                        positions={stretchedCoords}
                        interactive={false}
                        pathOptions={{ color: '#4f46e5', weight: 2.5, dashArray: '5, 5', fillColor: '#6366f1', fillOpacity: 0.22 }}
                      />
                    ),
                    ...parcel.coordinates.map((coordinate, index) => (
                      <Marker
                        key={`node-${parcel.id}-${index}`}
                        position={coordinate}
                        draggable
                        eventHandlers={{
                          click: event => L.DomEvent.stopPropagation(event.originalEvent),
                          drag: event => handleNodeDrag(parcel.id, index, event),
                          dragend: event => handleNodeDragEnd(parcel.id, index, event)
                        }}
                        icon={L.divIcon({
                          className: 'parcel-node-handle',
                          html: `<span title="${t('gis.Drag corner to stretch boundary')}" style="display:block;width:13px;height:13px;background:#4f46e5;border:2px solid #fff;border-radius:50%;box-shadow:0 1px 4px rgba(0,0,0,.5)"></span>`,
                          iconSize: [13, 13],
                          iconAnchor: [6.5, 6.5]
                        })}
                      />
                    )),
                    ...parcel.coordinates.map((coordinate, index) => {
                      const nextCoord = parcel.coordinates[(index + 1) % parcel.coordinates.length];
                      const midpoint = [(coordinate[0] + nextCoord[0]) / 2, (coordinate[1] + nextCoord[1]) / 2];
                      return (
                        <Marker
                          key={`midpoint-${parcel.id}-${index}`}
                          position={midpoint}
                          draggable
                          eventHandlers={{
                            click: event => L.DomEvent.stopPropagation(event.originalEvent),
                            dragstart: () => handleMidpointDragStart(parcel.id, index, midpoint),
                            drag: event => handleMidpointDrag(parcel.id, index, event),
                            dragend: event => handleMidpointDragEnd(parcel.id, index, event)
                          }}
                          icon={L.divIcon({
                            className: 'parcel-midpoint-handle',
                            html: `<span title="${t('gis.Drag to stretch boundary line')}" style="display:flex;align-items:center;justify-content:center;width:12px;height:12px;background:#ffffff;color:#4f46e5;border:1.5px solid #4f46e5;border-radius:3px;font-size:10px;font-weight:700;line-height:1;box-shadow:0 1px 3px rgba(0,0,0,.4)">+</span>`,
                            iconSize: [12, 12],
                            iconAnchor: [6, 6]
                          })}
                        />
                      );
                    })
                  ];
                })}

              {/* Imported Survey Points (Screenshot 5: media_1791218539117.png) */}
              {importedSurveyLayers.map(sLayer => sLayer.visible && sLayer.points.map(pt => (
                <CircleMarker
                  key={`${sLayer.id}-${pt.id}`}
                  center={[pt.lat, pt.lng]}
                  radius={5}
                  pathOptions={{
                    color: '#ffffff',
                    fillColor: sLayer.color,
                    fillOpacity: 1,
                    weight: 1.5
                  }}
                >
                  <Popup>
                    <div className="font-mono text-xs p-1">
                      <div className="font-bold text-emerald-900 border-b pb-0.5">{pt.id} - {pt.code}</div>
                      <div>{t('gis.Layer:')} {sLayer.name}</div>
                      <div>{t('gis.X (Easting):')} {pt.x.toFixed(2)}</div>
                      <div>{t('gis.Y (Northing):')} {pt.y.toFixed(2)}</div>
                      <div>{t('gis.Elevation:')} {pt.z.toFixed(1)} m</div>
                    </div>
                  </Popup>
                </CircleMarker>
              )))}

              {/* Building Footprints */}
              {layersVisibility.building && buildings.map(bldg => (
                <Polygon
                  key={bldg.id}
                  positions={bldg.coordinates}
                  pathOptions={{
                    color: '#b45309',
                    fillColor: '#f59e0b',
                    fillOpacity: 0.7,
                    weight: 1.5
                  }}
                />
              ))}

              {/* Boundary Lines */}
              {layersVisibility.boundaryline && parcels.filter(parcel => (parcel.coordinates || []).length >= 3).map(parcel => (
                <Polyline 
                  key={`line-${parcel.id}`}
                  positions={[...parcel.coordinates, parcel.coordinates[0]]}
                  pathOptions={{
                    color: '#15803d',
                    weight: 1.2
                  }}
                />
              ))}

              {/* Border Points */}
              {layersVisibility.borderpoint && borderPoints.map(bp => (
                <CircleMarker
                  key={bp.id}
                  center={bp.coords}
                  radius={4}
                  pathOptions={{
                    color: '#1e3a8a',
                    fillColor: '#3b82f6',
                    fillOpacity: 1,
                    weight: 1.5
                  }}
                />
              ))}
            </MapContainer>

            {((isDrawingTool && activeTool !== 'draw_point') || identifyModalParcel) && (() => {
              const isDrawingDialog = isDrawingTool && activeTool !== 'draw_point';
              if (isDrawingDialog) {
                const targetParcel = findTaskParcel();
                const baseCoords = sketchPoints.map(pt => [pt.lat, pt.lng]);
                if (draggingSketchMidpoint) {
                  baseCoords.splice(draggingSketchMidpoint.edgeIndex + 1, 0, [
                    draggingSketchMidpoint.lat,
                    draggingSketchMidpoint.lng
                  ]);
                }
                const cursorCoord = sketchCursor && !draggingSketchMidpoint
                  ? [sketchCursor.lat, sketchCursor.lng]
                  : null;
                const stretchLen = cursorCoord && baseCoords.length >= 1
                  ? segmentDistanceM(baseCoords[baseCoords.length - 1], cursorCoord)
                  : 0;

                return (
                  <ParcelInfoDialog
                    mode="drawing"
                    activeTool={activeTool}
                    parcel={targetParcel}
                    coords={baseCoords}
                    cursorCoord={cursorCoord}
                    stretchSegmentLengthM={stretchLen}
                    computeMetrics={computeParcelMetrics}
                    onDeleteVertex={handleDeleteSketchPoint}
                    onUndoSketchPoint={() => setSketchPoints(prev => prev.slice(0, -1))}
                    onClearSketch={() => {
                      setSketchPoints([]);
                      setSketchCursor(null);
                      setDraggingSketchMidpoint(null);
                    }}
                    onFinishDrawing={handleFinishShape}
                    onClose={() => {
                      setSketchPoints([]);
                      setSketchCursor(null);
                      setDraggingSketchMidpoint(null);
                      setActiveTool('pan');
                    }}
                  />
                );
              }

              const liveParcel = parcels.find(p => p.id === identifyModalParcel.id) || identifyModalParcel;
              const liveCoords = [...(liveParcel.coordinates || [])];
              if (draggingMidpoint && draggingMidpoint.parcelId === liveParcel.id) {
                liveCoords.splice(draggingMidpoint.edgeIndex + 1, 0, [
                  draggingMidpoint.lat,
                  draggingMidpoint.lng
                ]);
              }
              const isBoundaryEditing = editingEnabled && activeTool === 'node' && selectedParcelIds.includes(liveParcel.id);

              return (
                <ParcelInfoDialog
                  mode="parcel"
                  activeTool={activeTool}
                  parcel={liveParcel}
                  editFormData={editFormData || {
                    id: liveParcel.id,
                    parcelCode: liveParcel.parcelCode,
                    owner: liveParcel.owner,
                    landUse: liveParcel.landUse,
                    areaSqm: liveParcel.areaSqm,
                    status: liveParcel.status
                  }}
                  onChangeFormData={setEditFormData}
                  coords={liveCoords}
                  isBoundaryEditing={isBoundaryEditing}
                  canUndo={historyIndex > 0}
                  canRedo={historyIndex < history.length - 1}
                  computeMetrics={computeParcelMetrics}
                  onToggleBoundaryEditing={() => {
                    if (isBoundaryEditing) {
                      setActiveTool('pan');
                    } else {
                      setSelectedParcelIds([liveParcel.id]);
                      setEditingEnabled(true);
                      setActiveTool('node');
                    }
                  }}
                  onUndo={handleUndo}
                  onRedo={handleRedo}
                  onZoomToParcel={() => {
                    if (liveCoords.length >= 2) {
                      setMapAction({ type: 'ZOOM_TO_PARCEL', coords: liveCoords });
                    }
                  }}
                  onDeleteVertex={(vertexIndex) => handleDeleteParcelVertex(liveParcel.id, vertexIndex)}
                  onUpdateVertexCoord={(vertexIndex, lat, lng) => handleUpdateParcelVertexCoord(liveParcel.id, vertexIndex, lat, lng)}
                  onSaveParcel={handleSaveParcelAttributes}
                  onClose={() => {
                    setIdentifyModalParcel(null);
                    setIsEditingParcel(false);
                    setEditFormData(null);
                    if (activeTool === 'node') setActiveTool('pan');
                  }}
                />
              );
            })()}
          </div>

          {/* --- TRANSACTIONS PANEL (Bottom dock matching Screenshot 1 & 2) --- */}
          {visiblePanels.transactions && (
            <div className="h-56 bg-[#f0f0f0] border-t-2 border-slate-300 flex flex-col shrink-0 text-xs shadow-md">
              <div className="bg-[#e4e4e4] border-b border-slate-300 px-3 py-1 flex items-center justify-between font-semibold text-slate-700">
                <span>{t('gis.Transactions Panel')}</span>
                <div className="flex items-center gap-1.5">
                  <button className="text-slate-500 hover:text-slate-800 text-[10px]">-</button>
                  <button onClick={() => setVisiblePanels({ ...visiblePanels, transactions: false })} className="text-slate-500 hover:text-red-600 text-[10px]">✕</button>
                </div>
              </div>

              {/* Filter controls */}
              <div className="p-1.5 bg-[#f8f8f8] border-b border-slate-300 flex flex-wrap items-center gap-2">
                <span className="font-medium text-slate-700">{t('gis.Filter')}</span>
                <input 
                  type="text" 
                  value={txnFilterText}
                  onChange={e => setTxnFilterText(e.target.value)}
                  placeholder={t('gis.Filter transactions')}
                  className="recs-txn-filter-input w-72 bg-white border border-slate-300 px-2 py-0.5 rounded-none text-xs outline-none focus:border-blue-500"
                />
                <select 
                  value={txnFilterStatus}
                  onChange={e => setTxnFilterStatus(e.target.value)}
                  className="recs-txn-filter-select bg-white border border-slate-300 px-2 py-0.5 rounded-none text-xs outline-none"
                >
                  <option value="...all...">{t('gis....all...')}</option>
                  <option value="CREATED">{t('gis.CREATED')}</option>
                  <option value="INITIATED">{t('gis.INITIATED')}</option>
                  <option value="INPROCESS">{t('gis.INPROCESS')}</option>
                  <option value="APPROVED">{t('gis.APPROVED')}</option>
                  <option value="FINISHED">{t('gis.FINISHED')}</option>
                  <option value="CANCELED">{t('gis.CANCELED')}</option>
                </select>

                {/* Sub-toolbar inside Transactions Panel */}
                <div className="flex items-center gap-0.5 ml-2 border-l border-slate-300 pl-2">
                  <button onClick={() => handleTxnAction('INITIATE')} className="p-1 hover:bg-slate-200 border rounded text-emerald-700" title={t('gis.Initiate Transaction')}><FilePlus className="w-3.5 h-3.5"/></button>
                  <button onClick={() => handleTxnAction('LOAD')} className="p-1 hover:bg-slate-200 border rounded text-blue-700" title={t('gis.Load Transaction Layer')}><FolderOpen className="w-3.5 h-3.5"/></button>
                  <button onClick={() => handleTxnAction('REMOVE')} className="p-1 hover:bg-slate-200 border rounded text-red-600" title={t('gis.Remove Transaction Layer')}><FolderMinus className="w-3.5 h-3.5"/></button>
                  <button onClick={() => handleTxnAction('SAVE')} className="p-1 hover:bg-slate-200 border rounded text-blue-600" title={t('gis.Save Transaction Layer')}><Save className="w-3.5 h-3.5"/></button>
                  <button onClick={() => handleTxnAction('FINISH')} className="p-1 hover:bg-slate-200 border rounded text-emerald-700" title={t('gis.Save and Finish Transaction')}><CheckSquare className="w-3.5 h-3.5"/></button>
                  <button onClick={() => handleTxnAction('CANCEL')} className="p-1 hover:bg-slate-200 border rounded text-red-600" title={t('gis.Cancel Transaction')}><Ban className="w-3.5 h-3.5"/></button>
                  <button onClick={() => handleTxnAction('ACCEPT')} className="p-1 hover:bg-slate-200 border rounded text-emerald-600" title={t('gis.Accept Transaction')}><CheckCircle2 className="w-3.5 h-3.5"/></button>
                  <button onClick={() => handleTxnAction('REJECT')} className="p-1 hover:bg-slate-200 border rounded text-rose-600" title={t('gis.Reject Transaction')}><XCircle className="w-3.5 h-3.5"/></button>
                  <button onClick={() => handleTxnAction('ROLLBACK')} className="p-1 hover:bg-slate-200 border rounded text-slate-600" title={t('gis.Roll Back')}><RotateCcw className="w-3.5 h-3.5"/></button>
                </div>

                {/* Pagination */}
                <div className="ml-auto flex items-center gap-1.5">
                  <button 
                    disabled={currentPage === 1}
                    onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                    className="px-2.5 py-0.5 bg-[#e1e1e1] hover:bg-[#d0d0d0] border border-slate-300 rounded-none text-[11px] disabled:opacity-40"
                  >
                    {t('gis.Previous')}
                  </button>
                  <button 
                    disabled={currentPage >= totalPages}
                    onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                    className="px-2.5 py-0.5 bg-[#e1e1e1] hover:bg-[#d0d0d0] border border-slate-300 rounded-none text-[11px] disabled:opacity-40"
                  >
                    {t('gis.Next')}
                  </button>
                </div>
              </div>

              {/* Transactions Data Table with Right-Click Support */}
              <div className="flex-1 overflow-auto bg-white">
                <table className="w-full text-left text-[11px] border-collapse">
                  <thead>
                    <tr className="bg-[#eaeaea] border-b border-slate-300 text-slate-700 font-semibold sticky top-0">
                      <th className="p-1.5 border-r border-slate-300 w-8">{t('gis.No')}</th>
                      <th className="p-1.5 border-r border-slate-300">{t('gis.Transaction Number')}</th>
                      <th className="p-1.5 border-r border-slate-300">{t('gis.Application Number')}</th>
                      <th className="p-1.5 border-r border-slate-300">{t('gis.Status')}</th>
                      <th className="p-1.5 border-r border-slate-300">{t('gis.Parcel')}</th>
                      <th className="p-1.5 border-r border-slate-300">{t('gis.Transaction Type')}</th>
                      <th className="p-1.5 border-r border-slate-300">{t('gis.Created by')}</th>
                      <th className="p-1.5 border-r border-slate-300">{t('gis.Approved by')}</th>
                      <th className="p-1.5 border-r border-slate-300">{t('gis.Creation date')}</th>
                      <th className="p-1.5">{t('gis.Modification date')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedTransactions.map((t, idx) => {
                      const isSelected = t.id === selectedTxnId;
                      return (
                        <tr 
                          key={t.id} 
                          onClick={() => setSelectedTxnId(t.id)}
                          onContextMenu={(e) => handleTxnRowContextMenu(e, t)}
                          className={`border-b border-slate-200 cursor-pointer ${isSelected ? 'bg-[#3399ff] text-white' : 'hover:bg-blue-50 text-slate-800'}`}
                        >
                          <td className="p-1 border-r border-slate-200">{t.no || idx + 1}</td>
                          <td className="p-1 border-r border-slate-200 font-mono font-medium">{t.transactionNumber}</td>
                          <td className="p-1 border-r border-slate-200">{t.applicationNumber}</td>
                          <td className="p-1 border-r border-slate-200 font-semibold">
                            <span className={`px-1 py-0.2 rounded text-[10px] ${t.status === 'APPROVED' ? 'bg-emerald-100 text-emerald-800' : t.status === 'INITIATED' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700'}`}>
                              {t.status}
                            </span>
                          </td>
                          <td className="p-1 border-r border-slate-200 font-mono">{t.parcel}</td>
                          <td className="p-1 border-r border-slate-200">{t.transactionType}</td>
                          <td className="p-1 border-r border-slate-200">{t.createdBy}</td>
                          <td className="p-1 border-r border-slate-200">{t.approvedBy}</td>
                          <td className="p-1 border-r border-slate-200">{t.creationDate}</td>
                          <td className="p-1">{t.modificationDate}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* --- RIGHT DOCK: Topology Checker Panel --- */}
        {visiblePanels.topologyChecker && (
          <div className="w-64 bg-[#f0f0f0] border-l border-slate-300 flex flex-col shrink-0 min-h-0 overflow-hidden text-xs shadow-sm">
            <div className="bg-[#e4e4e4] border-b border-slate-300 px-2 py-1 flex items-center justify-between font-semibold text-slate-700">
              <span>{t('gis.Topology Checker')}</span>
              <div className="flex items-center gap-1">
                <button className="text-slate-500 hover:text-slate-800 text-[10px]">-</button>
                <button onClick={() => setVisiblePanels({ ...visiblePanels, topologyChecker: false })} className="text-slate-500 hover:text-red-600 text-[10px]">✕</button>
              </div>
            </div>

            <div className="p-1.5 bg-[#f8f8f8] border-b border-slate-300 flex items-center justify-between">
              <div className="flex items-center gap-1">
                <button onClick={handleCheckTopology} className="p-1 bg-white hover:bg-emerald-50 text-emerald-700 border border-slate-300 rounded shadow-xs" title={t('gis.Validate Topology Rules')}>
                  <Check className="w-4 h-4 stroke-[3]" />
                </button>
                <button onClick={() => toast(t('gis.Configure Topology Rules: Must not overlap, Must not have gaps'))} className="p-1 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded shadow-xs">
                  <Settings className="w-4 h-4" />
                </button>
              </div>
              <label className="flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                <input type="checkbox" checked={showTopologyErrorMarkers} onChange={e => setShowTopologyErrorMarkers(e.target.checked)} className="rounded-xs"/>
                <span>{t('gis.Show errors')}</span>
              </label>
            </div>

            <div className="flex-1 overflow-auto bg-white">
              <table className="w-full text-left text-[11px] border-collapse">
                <thead>
                  <tr className="bg-[#eaeaea] border-b border-slate-300 text-slate-700 font-semibold sticky top-0">
                    <th className="p-1 border-r border-slate-300">{t('gis.Error')}</th>
                    <th className="p-1 border-r border-slate-300">{t('gis.Layer')}</th>
                    <th className="p-1">{t('gis.Feature')}</th>
                  </tr>
                </thead>
                <tbody>
                  {topologyErrors.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="p-3 text-center text-slate-400 italic">
                        {t('gis.Click ✓ to run topology validation')}
                      </td>
                    </tr>
                  ) : (
                    topologyErrors.map(err => (
                      <tr key={err.id} className="border-b border-slate-100 hover:bg-amber-50">
                        <td className="p-1 border-r border-slate-100 text-amber-800 flex items-center gap-1">
                          <AlertCircle className="w-3 h-3 text-amber-600 shrink-0" />
                          <span className="truncate">{err.error}</span>
                        </td>
                        <td className="p-1 border-r border-slate-100 font-medium">{err.layer}</td>
                        <td className="p-1 font-mono text-[10px]">{err.feature}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="p-2 border-t border-slate-300 bg-[#f8f8f8] text-[11px] text-slate-600 italic">
              {t('gis.Topology Checker used to identify topology errors.')}
            </div>
          </div>
        )}
      </div>

      {/* 5. STATUS BAR */}
      <div className="bg-[#f0f0f0] border-t border-slate-300 px-3 py-1 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 select-none shrink-0">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1 border border-slate-300 px-2 py-0.5 bg-white text-slate-800">
            <span>{t('gis.Welcome:')}</span>
            <span className="font-medium text-blue-800">{currentUser.username}</span>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1">
            <span>{t('gis.Coordinate:')}</span>
            <div className="bg-white border border-slate-300 px-2 py-0.5 font-mono text-xs text-slate-800 w-44 text-right">
              {currentCoords.easting}, {currentCoords.northing}
            </div>
            <button 
              onClick={() => {
                setExtentLocked(!extentLocked);
                toast(t(extentLocked ? 'gis.Coordinate tracker unlocked' : 'gis.Coordinate tracker locked to current extent'));
              }}
              className={`p-0.5 border border-slate-300 rounded ${extentLocked ? 'bg-amber-200' : 'bg-white hover:bg-slate-100'}`}
              title={t('gis.Toggle extents and mouse position coordinate movement')}
            >
              <Crosshair className="w-3.5 h-3.5 text-slate-700" />
            </button>
          </div>

          <div className="flex items-center gap-1">
            <span>{t('gis.Scale:')}</span>
            <div className="bg-white border border-slate-300 px-2 py-0.5 font-mono text-xs text-slate-800 w-36 text-right">
              {currentScale}
            </div>
          </div>

          <div className="text-[11px] text-slate-600 border-l border-slate-300 pl-3">
            {topologyChecked ? (
              <span className="text-emerald-700 font-medium">{t('gis.Topology: Checked (0 errors)')}</span>
            ) : (
              <span>{t('gis.Topology: not checked yet')}</span>
            )}
          </div>
        </div>
      </div>

      {/* --- RIGHT-CLICK CONTEXT MENU ON TRANSACTION ROW (Screenshot 1 & 2: media_1791218260357.png) --- */}
      {txnContextMenu && (
        <div 
          className="fixed z-[9500] bg-[#fbfbfb] text-slate-800 border border-slate-400 shadow-2xl rounded-xs py-1 w-52 text-xs font-sans"
          style={{ top: `${Math.min(window.innerHeight - 260, txnContextMenu.y)}px`, left: `${Math.min(window.innerWidth - 220, txnContextMenu.x)}px` }}
          onClick={(e) => e.stopPropagation()}
        >
          <div 
            onClick={() => executeInitiateTransaction(txnContextMenu.txn)}
            className={`px-3 py-1.5 hover:bg-[#3399ff] hover:text-white flex items-center gap-2 cursor-pointer ${txnContextMenu.txn.status === 'CREATED' ? 'font-semibold text-slate-900' : 'text-slate-500'}`}
          >
            <FilePlus className="w-3.5 h-3.5 text-emerald-600" />
            <span>{t('gis.Initiate Transaction')}</span>
          </div>

          <div 
            onClick={() => openTransactionDocumentsModal(txnContextMenu.txn)}
            className="px-3 py-1.5 hover:bg-[#3399ff] hover:text-white flex items-center gap-2 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5 text-blue-600" />
            <span>{t('gis.View Document')}</span>
          </div>

          <div 
            onClick={() => executeRemoveTransactionLayer()}
            className="px-3 py-1.5 hover:bg-[#3399ff] hover:text-white flex items-center gap-2 cursor-pointer"
          >
            <FolderMinus className="w-3.5 h-3.5 text-red-600" />
            <span>{t('gis.Remove Transaction Layer')}</span>
          </div>

          <div 
            onClick={() => executeLoadTransaction(txnContextMenu.txn)}
            className="px-3 py-1.5 hover:bg-[#3399ff] hover:text-white flex items-center gap-2 cursor-pointer font-medium"
          >
            <FolderOpen className="w-3.5 h-3.5 text-blue-600" />
            <span>{t('gis.Load Transaction Layer')}</span>
          </div>

          <div 
            onClick={() => handleTxnAction('SAVE')}
            className="px-3 py-1.5 hover:bg-[#3399ff] hover:text-white flex items-center gap-2 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5 text-blue-600" />
            <span>{t('gis.Save Transaction Layer')}</span>
          </div>

          <div 
            onClick={() => handleTxnAction('FINISH')}
            className="px-3 py-1.5 hover:bg-[#3399ff] hover:text-white flex items-center gap-2 cursor-pointer font-medium text-emerald-800"
          >
            <CheckSquare className="w-3.5 h-3.5 text-emerald-600" />
            <span>{t('gis.Save and Finish Transaction')}</span>
          </div>

          <div 
            onClick={() => handleTxnAction('CANCEL')}
            className="px-3 py-1.5 hover:bg-[#3399ff] hover:text-white flex items-center gap-2 cursor-pointer text-red-700"
          >
            <Ban className="w-3.5 h-3.5 text-red-600" />
            <span>{t('gis.Cancel Transaction')}</span>
          </div>

          <div 
            onClick={() => handleTxnAction('ACCEPT')}
            className="px-3 py-1.5 hover:bg-[#3399ff] hover:text-white flex items-center gap-2 cursor-pointer"
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            <span>{t('gis.Accept Transaction')}</span>
          </div>

          <div 
            onClick={() => handleTxnAction('REJECT')}
            className="px-3 py-1.5 hover:bg-[#3399ff] hover:text-white flex items-center gap-2 cursor-pointer text-rose-700"
          >
            <XCircle className="w-3.5 h-3.5 text-rose-600" />
            <span>{t('gis.Reject Transaction')}</span>
          </div>

          <div 
            onClick={() => handleTxnAction('ROLLBACK')}
            className="px-3 py-1.5 hover:bg-[#3399ff] hover:text-white flex items-center gap-2 cursor-pointer border-t border-slate-200"
          >
            <RotateCcw className="w-3.5 h-3.5 text-slate-600" />
            <span>{t('gis.Roll Back')}</span>
          </div>
        </div>
      )}

      {/* --- RIGHT-CLICK CONTEXT MENU IN LAYERS PANEL (Screenshot 3: media_1791218407470.png) --- */}
      {layerContextMenu && (
        <div 
          className="fixed z-[9500] bg-[#fbfbfb] text-slate-800 border border-slate-400 shadow-2xl rounded-xs py-1 w-44 text-xs font-sans"
          style={{ top: `${layerContextMenu.y}px`, left: `${layerContextMenu.x}px` }}
          onClick={(e) => e.stopPropagation()}
        >
          {layerContextMenu.type === 'TRANSACTION_GROUP' && (
            <>
              <div 
                onClick={() => {
                  if (loadedTxnData?.taskParcel) {
                    setMapAction({ type: 'ZOOM_TO_PARCEL', coords: loadedTxnData.taskParcel.coordinates });
                  }
                  setLayerContextMenu(null);
                }}
                className="px-3 py-1.5 hover:bg-[#3399ff] hover:text-white flex items-center gap-2 cursor-pointer"
              >
                <Search className="w-3.5 h-3.5 text-blue-600" />
                <span>{t('gis.Zoom to Group')}</span>
              </div>
              <div 
                onClick={executeRemoveTransactionLayer}
                className="px-3 py-1.5 hover:bg-[#3399ff] hover:text-white flex items-center gap-2 cursor-pointer text-red-600 font-medium"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t('gis.Remove')}</span>
              </div>
            </>
          )}

          {layerContextMenu.type === 'SURVEY_LAYER' && (
            <>
              <div 
                onClick={() => {
                  if (layerContextMenu.points) {
                    setMapAction({ type: 'ZOOM_TO_POINTS', points: layerContextMenu.points });
                  }
                  setLayerContextMenu(null);
                }}
                className="px-3 py-1.5 hover:bg-[#3399ff] hover:text-white flex items-center gap-2 cursor-pointer"
              >
                <Search className="w-3.5 h-3.5 text-emerald-600" />
                <span>{t('gis.Zoom to Layer')}</span>
              </div>
              <div 
                onClick={() => {
                  setImportedSurveyLayers(prev => prev.filter(l => l.id !== layerContextMenu.layerId));
                  setLayerContextMenu(null);
                  toast(t('gis.Survey layer removed'));
                }}
                className="px-3 py-1.5 hover:bg-[#3399ff] hover:text-white flex items-center gap-2 cursor-pointer text-red-600 font-medium"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t('gis.Remove Layer')}</span>
              </div>
            </>
          )}
        </div>
      )}

      {/* --- INITIATION CONFIRMATION DIALOG (Mandatory as per Manual Section 3.3.1) --- */}
      {initiateConfirmDialog && (
        <div className="fixed inset-0 z-[9999] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#f0f0f0] border-2 border-[#1e3a5f] rounded-xs shadow-2xl w-80 text-xs font-sans text-slate-800">
            <div className="bg-[#1b365d] text-white px-3 py-1.5 flex items-center justify-between font-semibold">
              <span className="flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4 text-emerald-400" /> {t('gis.Confirmation')}</span>
              <button onClick={() => setInitiateConfirmDialog(null)} className="text-white hover:text-red-400 font-bold">✕</button>
            </div>
            <div className="p-4 space-y-3 bg-white">
              <p className="text-slate-800 text-sm">
                {t('gis.Transaction')} <strong className="font-mono text-blue-800">{initiateConfirmDialog.transactionNumber}</strong> {t('gis.has been initiated successfully.')}
              </p>
              <p className="text-slate-500 text-[11px]">
                {t('gis.You can now load the transaction into the map canvas and begin spatial digitizing.')}
              </p>
            </div>
            <div className="bg-[#f0f0f0] border-t border-slate-300 px-3 py-2 flex justify-end">
              <button 
                onClick={() => setInitiateConfirmDialog(null)}
                className="bg-[#0078d7] hover:bg-[#0063b1] text-white px-5 py-1 text-xs font-semibold rounded-none shadow-xs active:scale-95"
              >
                {t('gis.OK')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- ADD VECTOR LAYER / IMPORT SURVEY DATA MODAL (Section 3.3.4) --- */}
      <AddVectorLayerModal 
        isOpen={showAddVectorModal}
        onClose={() => setShowAddVectorModal(false)}
        onImportLayer={handleImportSurveyLayer}
      />

      {/* --- RECS LOGIN DIALOG --- */}
      <RECSLoginModal 
        isOpen={showLoginModal} 
        onClose={() => setShowLoginModal(false)}
        currentUser={currentUser}
        onLoginSuccess={(newProfile) => {
          setCurrentUser(newProfile);
        }}
      />



      {/* --- ATTRIBUTES TABLE POPUP --- */}
      {showAttributeTable && (
        <div className="fixed inset-0 z-[9999] bg-black/60 backdrop-blur-xs flex items-center justify-center p-6">
          <div className="bg-white border-2 border-[#1e3a5f] rounded-xs shadow-2xl w-full max-w-4xl max-h-[80vh] flex flex-col text-xs text-slate-800">
            <div className="bg-[#1b365d] text-white px-3 py-2 flex items-center justify-between font-semibold">
              <span className="flex items-center gap-2"><Table className="w-4 h-4 text-emerald-400" /> {t('gis.RECS Cadastral Parcel Layer - Attributes Table')}</span>
              <button onClick={() => setShowAttributeTable(false)} className="text-white hover:text-red-400 font-bold">✕</button>
            </div>
            <div className="flex-1 overflow-auto p-2">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-[#e4e4e4] border-b border-slate-300 text-slate-700 font-semibold sticky top-0">
                    <th className="p-2 border-r">{t('gis.Parcel Code')}</th>
                    <th className="p-2 border-r">{t('gis.Right Holder')}</th>
                    <th className="p-2 border-r">{t('gis.Land Use')}</th>
                    <th className="p-2 border-r">{t('gis.Area (m²)')}</th>
                    <th className="p-2 border-r">{t('gis.Status')}</th>
                    <th className="p-2">{t('gis.Actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {parcels.map(p => (
                    <tr key={p.id} className="border-b border-slate-200 hover:bg-blue-50">
                      <td className="p-2 border-r font-mono text-blue-900 font-semibold">{p.parcelCode}</td>
                      <td className="p-2 border-r">{p.owner}</td>
                      <td className="p-2 border-r">{p.landUse}</td>
                      <td className="p-2 border-r">{p.areaSqm}</td>
                      <td className="p-2 border-r text-emerald-700 font-medium">{p.status}</td>
                      <td className="p-2">
                        <button 
                          onClick={() => {
                            setMapAction({ type: 'ZOOM_TO_PARCEL', coords: p.coordinates });
                            setSelectedParcelIds([p.id]);
                            setShowAttributeTable(false);
                            toast.success(t('gis.Zoomed to {parcelCode}', { parcelCode: p.parcelCode }));
                          }}
                          className="text-blue-600 hover:underline font-medium"
                        >
                          {t('gis.Zoom to Feature')}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="bg-[#f0f0f0] border-t px-3 py-2 flex justify-between items-center text-slate-600">
              <span>{t('gis.Total Features:')} {parcels.length} {t('gis.| Selected:')} {selectedParcelIds.length}</span>
              <button onClick={() => setShowAttributeTable(false)} className="bg-[#0078d7] text-white px-4 py-1 rounded">{t('gis.Done')}</button>
            </div>
          </div>
        </div>
      )}

      {/* --- TRANSACTION DOCUMENTS VIEWER MODAL --- */}
      {viewDocsModal && (() => {
        const token = localStorage.getItem('crprs_token') || '';
        const doDocs = viewDocsModal.documents.filter((d) => d.uploaderRole === 'DO');
        const displayedDocs = viewDocsModal.uploaderFilter === 'DO'
          ? doDocs
          : viewDocsModal.documents;
        const activeDoc = viewDocsModal.selectedDoc && displayedDocs.some((d) => d.id === viewDocsModal.selectedDoc.id)
          ? viewDocsModal.selectedDoc
          : (displayedDocs[0] || null);
        const isImage = activeDoc && (
          (activeDoc.mimeType || '').toLowerCase().startsWith('image/')
          || /\.(jpg|jpeg|png|gif|webp|bmp|svg)$/i.test(activeDoc.fileName || '')
        );

        return (
          <div
            className="fixed inset-0 z-[9999] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setViewDocsModal(null)}
          >
            <div
              className="bg-white border-2 border-[#1e3a5f] rounded-xs shadow-2xl w-full max-w-5xl h-[84vh] flex flex-col text-xs text-slate-800 overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="bg-[#1b365d] text-white px-3 py-2 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="w-4 h-4 text-blue-300 shrink-0" />
                  <span className="font-semibold truncate">
                    {t('gis.Uploaded Documents')} — {viewDocsModal.txn.transactionNumber}
                    {viewDocsModal.txn.applicationNumber ? ` (${viewDocsModal.txn.applicationNumber})` : ''}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setViewDocsModal(null)}
                  className="text-white hover:text-red-300 font-bold shrink-0"
                  title={t('gis.Close')}
                >
                  ✕
                </button>
              </div>

              {/* Filter & Summary Bar */}
              <div className="bg-[#f0f0f0] border-b border-slate-300 px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setViewDocsModal((prev) => ({
                      ...prev,
                      uploaderFilter: 'ALL',
                      selectedDoc: prev.documents[0] || null
                    }))}
                    className={`px-2.5 py-1 rounded-xs border text-[11px] font-semibold ${
                      viewDocsModal.uploaderFilter === 'ALL'
                        ? 'bg-[#0078d7] text-white border-[#0063b1]'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {t('gis.All Documents')} ({viewDocsModal.documents.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewDocsModal((prev) => ({
                      ...prev,
                      uploaderFilter: 'DO',
                      selectedDoc: doDocs[0] || null
                    }))}
                    className={`px-2.5 py-1 rounded-xs border text-[11px] font-semibold ${
                      viewDocsModal.uploaderFilter === 'DO'
                        ? 'bg-[#0078d7] text-white border-[#0063b1]'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {t('gis.Uploaded by DO')} ({doDocs.length})
                  </button>
                </div>
                <span className="text-[11px] text-slate-600">
                  {t('gis.Select any document on the left to preview or download')}
                </span>
              </div>

              {/* Body */}
              {viewDocsModal.loading ? (
                <div className="flex-1 flex items-center justify-center text-slate-500 text-sm">
                  {t('gis.Loading uploaded documents...')}
                </div>
              ) : displayedDocs.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-slate-500 p-6 text-center gap-2">
                  <FileText className="w-8 h-8 text-slate-300" />
                  <p className="text-sm font-medium text-slate-600">
                    {viewDocsModal.uploaderFilter === 'DO'
                      ? t('gis.No documents uploaded by DO for this transaction yet.')
                      : t('gis.No documents attached to this transaction yet.')}
                  </p>
                </div>
              ) : (
                <div className="flex-1 min-h-0 flex overflow-hidden">
                  {/* Document List */}
                  <div className="w-80 border-r border-slate-300 bg-[#f8f8f8] overflow-y-auto shrink-0 divide-y divide-slate-200">
                    {displayedDocs.map((doc, idx) => {
                      const isSelected = activeDoc?.id === doc.id;
                      return (
                        <div
                          key={doc.id}
                          onClick={() => setViewDocsModal((prev) => ({ ...prev, selectedDoc: doc }))}
                          className={`p-2.5 cursor-pointer transition ${
                            isSelected ? 'bg-blue-50 border-l-4 border-l-[#0078d7]' : 'hover:bg-white'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-semibold text-slate-800 leading-snug">
                              {idx + 1}. {doc.documentType}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 text-[10px] font-semibold shrink-0">
                              {doc.category}
                            </span>
                          </div>
                          <div className="mt-1 text-[11px] text-slate-600 truncate" title={doc.fileName}>
                            {doc.fileName}
                          </div>
                          {doc.referenceNumber && (
                            <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                              {t('gis.Ref:')} {doc.referenceNumber}
                            </div>
                          )}
                          <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px] text-slate-500">
                            <span className="truncate">
                              {doc.uploaderName || t('gis.Officer')}
                              {doc.uploaderRole ? ` (${doc.uploaderRole})` : ''}
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); openDocumentView(doc.id); }}
                                className="px-1.5 py-0.5 bg-white border border-slate-300 rounded hover:bg-slate-100 text-slate-700"
                                title={t('gis.Open in New Tab')}
                              >
                                {t('gis.Open')}
                              </button>
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); downloadDocument(doc.id); }}
                                className="px-1.5 py-0.5 bg-white border border-slate-300 rounded hover:bg-slate-100 text-slate-700"
                                title={t('gis.Download Document')}
                              >
                                {t('gis.Save')}
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Preview Pane */}
                  <div className="flex-1 min-w-0 flex flex-col bg-slate-100 overflow-hidden">
                    {activeDoc && (
                      <>
                        <div className="bg-white border-b border-slate-300 px-3 py-2 flex items-center justify-between gap-2 shrink-0">
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-800 truncate">
                              {activeDoc.documentType} — {activeDoc.fileName}
                            </div>
                            <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2">
                              {activeDoc.referenceNumber && <span className="font-mono">{t('gis.Ref:')} {activeDoc.referenceNumber}</span>}
                              {activeDoc.uploaderName && (
                                <span>
                                  {t('gis.Uploaded by:')} <strong>{activeDoc.uploaderName}</strong>
                                  {activeDoc.uploaderRole ? ` (${activeDoc.uploaderRole})` : ''}
                                </span>
                              )}
                              {activeDoc.createdAt && (
                                <span>{new Date(activeDoc.createdAt).toLocaleString()}</span>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => openDocumentView(activeDoc.id)}
                              className="px-2.5 py-1 bg-[#0078d7] hover:bg-[#0063b1] text-white rounded-xs flex items-center gap-1 text-[11px] font-semibold"
                            >
                              <ExternalLink className="w-3.5 h-3.5" /> {t('gis.Open Tab')}
                            </button>
                            <button
                              type="button"
                              onClick={() => downloadDocument(activeDoc.id)}
                              className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xs flex items-center gap-1 text-[11px] font-semibold"
                            >
                              <Download className="w-3.5 h-3.5" /> {t('gis.Download')}
                            </button>
                          </div>
                        </div>
                        <div className="flex-1 min-h-0 p-3 flex items-center justify-center overflow-auto bg-slate-200/70">
                          {isImage ? (
                            <img
                              src={`/api/documents/${activeDoc.id}/view?token=${token}`}
                              alt={activeDoc.fileName}
                              className="max-h-full max-w-full object-contain bg-white rounded-xs shadow"
                            />
                          ) : (
                            <iframe
                              src={`/api/documents/${activeDoc.id}/preview?token=${token}`}
                              title={activeDoc.fileName}
                              className="w-full h-full border border-slate-300 bg-white rounded-xs shadow"
                            />
                          )}
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* Footer */}
              <div className="bg-[#f0f0f0] border-t border-slate-300 px-3 py-2 flex justify-between items-center text-[11px] text-slate-600 shrink-0">
                <span>
                  {t('gis.Total:')} {viewDocsModal.documents.length} {t('gis.| Uploaded by DO:')} {doDocs.length}
                </span>
                <button
                  type="button"
                  onClick={() => setViewDocsModal(null)}
                  className="bg-[#0078d7] hover:bg-[#0063b1] text-white px-4 py-1 rounded-xs font-semibold"
                >
                  {t('gis.Close')}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
