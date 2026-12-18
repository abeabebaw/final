import React, { useState, useEffect, useRef } from 'react';
import {
  Info,
  X,
  Minimize2,
  Maximize2,
  Move,
  Undo2,
  Redo2,
  Target,
  Trash2,
  Check,
  Crosshair,
  Ruler,
  ChevronDown,
  ChevronUp,
  Save
} from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { createGisTranslator } from '../../i18n/translations.gis';

/**
 * Floating, non-blocking dialog showing live parcel information (area, perimeter,
 * attributes, vertices, and edge lengths) while drawing or correcting parcel boundaries.
 */
export default function ParcelInfoDialog({
  mode, // 'drawing' | 'parcel'
  activeTool,
  parcel,
  editFormData,
  onChangeFormData,
  coords, // array of [lat, lng] currently displayed (including live drag/cursor preview)
  cursorCoord, // [lat, lng] | null while drawing
  stretchSegmentLengthM,
  isBoundaryEditing,
  canUndo,
  canRedo,
  onToggleBoundaryEditing,
  onUndo,
  onRedo,
  onZoomToParcel,
  onDeleteVertex,
  onUpdateVertexCoord,
  onUndoSketchPoint,
  onClearSketch,
  onFinishDrawing,
  onSaveParcel,
  onClose,
  computeMetrics
}) {
  const { t: translate, language } = useLanguage();
  const t = createGisTranslator(language, translate);
  const [minimized, setMinimized] = useState(false);
  const [showVertices, setShowVertices] = useState(true);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const dragStateRef = useRef(null);

  useEffect(() => {
    const handlePointerMove = (e) => {
      if (!dragStateRef.current) return;
      const { startX, startY, origX, origY } = dragStateRef.current;
      setOffset({
        x: origX + (e.clientX - startX),
        y: origY + (e.clientY - startY)
      });
    };
    const handlePointerUp = () => {
      dragStateRef.current = null;
    };
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, []);

  const handleHeaderPointerDown = (e) => {
    if (e.target.closest('button')) return;
    e.stopPropagation();
    dragStateRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y
    };
  };

  const stopMapPropagation = (e) => {
    e.stopPropagation();
  };

  const isLineMode = mode === 'drawing' && activeTool === 'draw_line';
  const isBuildingMode = mode === 'drawing' && activeTool === 'draw_building';

  // Compute live metrics using coords + optional cursorCoord when drawing
  const effectivePreviewCoords = mode === 'drawing' && cursorCoord && coords.length >= 1
    ? [...coords, cursorCoord]
    : coords;

  const metrics = computeMetrics(effectivePreviewCoords, !isLineMode);
  const placedMetrics = computeMetrics(coords, !isLineMode);

  const areaSqm = metrics.areaSqm;
  const areaHa = metrics.areaHa;
  const perimeterM = metrics.perimeterM;

  const displayCode = mode === 'parcel'
    ? (editFormData?.parcelCode ?? parcel?.parcelCode ?? 'UNASSIGNED')
    : (parcel?.parcelCode || 'New Sketch');
  const displayOwner = mode === 'parcel'
    ? (editFormData?.owner ?? parcel?.owner ?? 'Unregistered')
    : (parcel?.owner || 'Unregistered');
  const displayLandUse = mode === 'parcel'
    ? (editFormData?.landUse ?? parcel?.landUse ?? 'Residential')
    : (parcel?.landUse || 'Residential');
  const displayStatus = mode === 'parcel'
    ? (editFormData?.status ?? parcel?.status ?? 'PENDING')
    : (parcel?.status || 'DRAFT');

  const headerTitle = mode === 'drawing'
    ? (isBuildingMode
        ? t('gis.Drawing Building Footprint (Live)')
        : isLineMode
          ? t('gis.Drawing Boundary Line (Live)')
          : t('gis.Drawing Parcel (Live Info)'))
    : t('gis.Parcel Info & Boundary');

  const minPointsToFinish = isLineMode ? 2 : 3;
  const canFinishDrawing = mode === 'drawing' && coords.length >= minPointsToFinish;

  return (
    <div
      className="absolute top-3 right-3 z-[1000] w-80 max-w-[calc(100%-1.5rem)] bg-white/95 backdrop-blur-xs border-2 border-[#1e3a5f] rounded-xs shadow-2xl text-xs text-slate-800 flex flex-col max-h-[calc(100%-1.5rem)] select-none"
      style={{ transform: `translate(${offset.x}px, ${offset.y}px)` }}
      onClick={stopMapPropagation}
      onDoubleClick={stopMapPropagation}
      onMouseDown={stopMapPropagation}
      onPointerDown={stopMapPropagation}
      onWheel={stopMapPropagation}
      onContextMenu={stopMapPropagation}
    >
      {/* Draggable Title Bar */}
      <div
        onPointerDown={handleHeaderPointerDown}
        className="bg-[#1b365d] text-white px-2.5 py-1.5 flex items-center justify-between gap-2 cursor-move shrink-0"
        title={t('gis.Drag to reposition dialog')}
      >
        <div className="flex items-center gap-1.5 min-w-0 font-semibold">
          <Move className="w-3.5 h-3.5 text-blue-300 shrink-0" />
          <span className="truncate">{headerTitle}</span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {mode === 'parcel' && isBoundaryEditing && (
            <span className="px-1.5 py-0.5 rounded bg-emerald-500 text-white text-[10px] font-bold">
              {t('gis.Stretching')}
            </span>
          )}
          <button
            type="button"
            onClick={() => setMinimized((m) => !m)}
            className="p-0.5 text-white/85 hover:text-white rounded"
            title={t(minimized ? 'gis.Expand' : 'gis.Minimize')}
          >
            {minimized ? <Maximize2 className="w-3.5 h-3.5" /> : <Minimize2 className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-0.5 text-white/85 hover:text-red-300 rounded"
            title={t('gis.Close dialog')}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Compact Live Strip (visible even when minimized) */}
      <div className="bg-[#eef3f8] border-b border-slate-300 px-2.5 py-1.5 grid grid-cols-3 gap-1.5 shrink-0">
        {!isLineMode && (
          <div className="bg-white border border-slate-300 px-1.5 py-1 rounded-xs">
            <div className="text-[10px] text-slate-500 uppercase font-semibold">{t('gis.Area')}</div>
            <div className="font-mono font-bold text-blue-900 text-[12px] leading-tight">
              {areaSqm.toFixed(2)} m²
            </div>
            <div className="font-mono text-[10px] text-slate-500">
              {areaHa.toFixed(4)} ha
            </div>
          </div>
        )}
        <div className={`bg-white border border-slate-300 px-1.5 py-1 rounded-xs ${isLineMode ? 'col-span-2' : ''}`}>
          <div className="text-[10px] text-slate-500 uppercase font-semibold">
            {t(isLineMode ? 'gis.Total Length' : 'gis.Perimeter')}
          </div>
          <div className="font-mono font-bold text-emerald-800 text-[12px] leading-tight">
            {perimeterM.toFixed(2)} m
          </div>
          <div className="font-mono text-[10px] text-slate-500">
            {effectivePreviewCoords.length} {t('gis.points')}
          </div>
        </div>
        <div className="bg-white border border-slate-300 px-1.5 py-1 rounded-xs">
          <div className="text-[10px] text-slate-500 uppercase font-semibold">
            {t(mode === 'drawing' ? 'gis.Stretch' : 'gis.Edges')}
          </div>
          <div className="font-mono font-bold text-indigo-800 text-[12px] leading-tight">
            {mode === 'drawing'
              ? `${(stretchSegmentLengthM || 0).toFixed(2)} m`
              : `${placedMetrics.edges.length}`}
          </div>
          <div className="text-[10px] text-slate-500 truncate">
            {t(mode === 'drawing' ? 'gis.Live line' : 'gis.Segments')}
          </div>
        </div>
      </div>

      {!minimized && (
        <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-2.5">
          {/* Parcel Identification & Attributes */}
          {mode === 'drawing' ? (
            <div className="bg-slate-50 border border-slate-200 rounded-xs p-2 space-y-1 text-[11px]">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">{t('gis.Parcel Code:')}</span>
                <span className="font-mono font-bold text-blue-900 truncate">{displayCode}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">{t('gis.Holder:')}</span>
                <span className="font-medium text-slate-800 truncate">{displayOwner}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">{t('gis.Land Use:')}</span>
                <span className="text-slate-800">{displayLandUse}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">{t('gis.CRS:')}</span>
                <span className="font-mono text-slate-700">EPSG:20137 (UTM 37N)</span>
              </div>
            </div>
          ) : (
            <div className="space-y-1.5 text-[11px]">
              <div className="grid grid-cols-3 items-center gap-1.5">
                <label className="text-slate-600 font-medium">{t('gis.Parcel Code')}</label>
                <input
                  type="text"
                  value={displayCode}
                  onChange={(e) => onChangeFormData({ ...editFormData, parcelCode: e.target.value })}
                  className="recs-dialog-input col-span-2 font-mono font-semibold text-blue-900"
                />
              </div>
              <div className="grid grid-cols-3 items-center gap-1.5">
                <label className="text-slate-600 font-medium">{t('gis.Holder')}</label>
                <input
                  type="text"
                  value={displayOwner}
                  onChange={(e) => onChangeFormData({ ...editFormData, owner: e.target.value })}
                  className="recs-dialog-input col-span-2"
                />
              </div>
              <div className="grid grid-cols-3 items-center gap-1.5">
                <label className="text-slate-600 font-medium">{t('gis.Land Use')}</label>
                <input
                  type="text"
                  list="recs-land-use-options"
                  value={displayLandUse}
                  onChange={(e) => onChangeFormData({ ...editFormData, landUse: e.target.value })}
                  className="recs-dialog-input col-span-2"
                />
                <datalist id="recs-land-use-options">
                  <option value="Residential">{t('gis.Residential')}</option>
                  <option value="Commercial">{t('gis.Commercial')}</option>
                  <option value="Mixed Use">{t('gis.Mixed Use')}</option>
                  <option value="Public / Commercial">{t('gis.Public / Commercial')}</option>
                  <option value="Industrial">{t('gis.Industrial')}</option>
                  <option value="Public Reserve">{t('gis.Public Reserve')}</option>
                </datalist>
              </div>
              <div className="grid grid-cols-3 items-center gap-1.5">
                <label className="text-slate-600 font-medium">{t('gis.Area (m²)')}</label>
                <div className="col-span-2 flex items-center gap-1">
                  <input
                    type="number"
                    step="0.01"
                    value={editFormData?.areaSqm ?? areaSqm.toFixed(2)}
                    onChange={(e) => onChangeFormData({ ...editFormData, areaSqm: e.target.value })}
                    className="recs-dialog-input flex-1 font-mono font-semibold"
                  />
                  <button
                    type="button"
                    onClick={() => onChangeFormData({ ...editFormData, areaSqm: Number(areaSqm.toFixed(2)) })}
                    className="px-1.5 py-1 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-xs text-[10px] font-semibold text-slate-700 shrink-0"
                    title={t('gis.Sync area from map boundary')}
                  >
                    {t('gis.Sync')}
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-3 items-center gap-1.5">
                <label className="text-slate-600 font-medium">{t('gis.Status')}</label>
                <select
                  value={displayStatus}
                  onChange={(e) => onChangeFormData({ ...editFormData, status: e.target.value })}
                  className="recs-dialog-select col-span-2"
                >
                  <option value="ACTIVE">{t('gis.Active')}</option>
                  <option value="PENDING">{t('gis.Pending')}</option>
                  <option value="CLOSED">{t('gis.Closed')}</option>
                  <option value="DISPUTED">{t('gis.Disputed')}</option>
                </select>
              </div>
            </div>
          )}

          {/* Boundary Correction Toolbar (for Parcel Review/Edit mode) */}
          {mode === 'parcel' && (
            <div className="bg-indigo-50/80 border border-indigo-200 rounded-xs p-2 space-y-1.5">
              <div className="flex items-center justify-between gap-1.5">
                <button
                  type="button"
                  onClick={onToggleBoundaryEditing}
                  className={`flex-1 px-2 py-1 rounded-xs border text-[11px] font-semibold flex items-center justify-center gap-1.5 ${
                    isBoundaryEditing
                      ? 'bg-indigo-600 text-white border-indigo-700 shadow-xs'
                      : 'bg-white text-indigo-800 border-indigo-300 hover:bg-indigo-100'
                  }`}
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  <span>{t(isBoundaryEditing ? 'gis.Stretching Boundary (Active)' : 'gis.Stretch / Correct Boundary')}</span>
                </button>
                <button
                  type="button"
                  onClick={onUndo}
                  disabled={!canUndo}
                  className="p-1 bg-white hover:bg-slate-100 border border-slate-300 rounded-xs disabled:opacity-40"
                  title={t('gis.Undo boundary edit')}
                >
                  <Undo2 className="w-3.5 h-3.5 text-slate-700" />
                </button>
                <button
                  type="button"
                  onClick={onRedo}
                  disabled={!canRedo}
                  className="p-1 bg-white hover:bg-slate-100 border border-slate-300 rounded-xs disabled:opacity-40"
                  title={t('gis.Redo boundary edit')}
                >
                  <Redo2 className="w-3.5 h-3.5 text-slate-700" />
                </button>
                <button
                  type="button"
                  onClick={onZoomToParcel}
                  className="p-1 bg-white hover:bg-slate-100 border border-slate-300 rounded-xs"
                  title={t('gis.Zoom to parcel')}
                >
                  <Target className="w-3.5 h-3.5 text-blue-700" />
                </button>
              </div>
              <p className="text-[10px] text-indigo-900/80 leading-snug">
                {isBoundaryEditing
                  ? t('gis.Drag any corner handle or line midpoint (+) on the map to stretch the boundary line into place.')
                  : t('gis.Enable boundary stretching to drag corners or boundary line midpoints on the map.')}
              </p>
            </div>
          )}

          {mode === 'drawing' && (
            <div className="bg-blue-50 border border-blue-200 rounded-xs px-2 py-1.5 text-[10px] text-blue-900 leading-snug">
              {t('gis.Click map to place corners. Move cursor to stretch line. Drag any placed corner or midpoint (+) to adjust. Double-click, right-click, or click {point} to finish.', { point: 'P1' })}
            </div>
          )}

          {/* Boundary Vertices & Edge Lengths Table */}
          <div className="border border-slate-300 rounded-xs overflow-hidden bg-white">
            <button
              type="button"
              onClick={() => setShowVertices((v) => !v)}
              className="w-full bg-[#eaeaea] hover:bg-slate-200 px-2 py-1 flex items-center justify-between text-[11px] font-semibold text-slate-700 border-b border-slate-300"
            >
              <span className="flex items-center gap-1">
                <Ruler className="w-3.5 h-3.5 text-slate-600" />
                {t('gis.Boundary Vertices & Edge Lengths')} ({placedMetrics.vertices.length})
              </span>
              {showVertices ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            {showVertices && (
              <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 text-[10px]">
                {placedMetrics.vertices.length === 0 ? (
                  <div className="p-2.5 text-center text-slate-400 italic">
                    {t('gis.Click on the map to place the first boundary point (P1).')}
                  </div>
                ) : (
                  placedMetrics.vertices.map((vertex, idx) => {
                    const edge = placedMetrics.edges[idx];
                    const canDelete = mode === 'drawing'
                      ? placedMetrics.vertices.length > 1
                      : placedMetrics.vertices.length > 3;

                    return (
                      <div key={`v-row-${idx}`} className="px-2 py-1 hover:bg-slate-50 space-y-0.5">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-bold text-blue-900">P{idx + 1}</span>
                          <span className="font-mono text-slate-600">
                            E:{vertex.easting} N:{vertex.northing}
                          </span>
                          {edge && (
                            <span className="font-mono font-semibold text-emerald-700 bg-emerald-50 px-1 rounded">
                              →P{edge.toIndex + 1}: {edge.lengthM.toFixed(2)}m
                            </span>
                          )}
                          <button
                            type="button"
                            disabled={!canDelete}
                            onClick={() => onDeleteVertex(idx)}
                            className="p-0.5 text-slate-400 hover:text-red-600 disabled:opacity-30"
                            title={canDelete ? t('gis.Remove P{index}', { index: idx + 1 }) : t('gis.Minimum vertices required')}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>

                        {mode === 'parcel' && onUpdateVertexCoord && (
                          <div className="grid grid-cols-2 gap-1 pl-4">
                            <input
                              type="number"
                              step="0.000001"
                              value={Number(vertex.lat.toFixed(6))}
                              onChange={(e) => {
                                const val = parseFloat(e.target.value);
                                if (!Number.isNaN(val)) onUpdateVertexCoord(idx, val, vertex.lng);
                              }}
                              className="recs-dialog-input !py-0.5 !px-1 !text-[10px] font-mono"
                              title={t('gis.Latitude')}
                            />
                            <input
                              type="number"
                              step="0.000001"
                              value={Number(vertex.lng.toFixed(6))}
                              onChange={(e) => {
                                const val = parseFloat(e.target.value);
                                if (!Number.isNaN(val)) onUpdateVertexCoord(idx, vertex.lat, val);
                              }}
                              className="recs-dialog-input !py-0.5 !px-1 !text-[10px] font-mono"
                              title={t('gis.Longitude')}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Footer Actions */}
      <div className="bg-[#f0f0f0] border-t border-slate-300 px-2.5 py-1.5 flex items-center justify-between gap-1.5 shrink-0">
        {mode === 'drawing' ? (
          <>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={coords.length === 0}
                onClick={onUndoSketchPoint}
                className="px-2 py-1 bg-white hover:bg-slate-100 border border-slate-300 rounded-xs text-[11px] font-semibold disabled:opacity-40"
              >
                {t('gis.Undo Pt')}
              </button>
              <button
                type="button"
                disabled={coords.length === 0}
                onClick={onClearSketch}
                className="px-2 py-1 bg-white hover:bg-red-50 text-red-700 border border-slate-300 rounded-xs text-[11px] font-semibold disabled:opacity-40"
              >
                {t('gis.Clear')}
              </button>
            </div>
            <button
              type="button"
              disabled={!canFinishDrawing}
              onClick={onFinishDrawing}
              className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xs text-[11px] font-semibold flex items-center gap-1 disabled:opacity-40"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{t(isLineMode ? 'gis.Finish Line' : 'gis.Finish Shape')}</span>
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={onClose}
              className="px-2.5 py-1 bg-white hover:bg-slate-200 border border-slate-300 rounded-xs text-[11px] font-semibold text-slate-700"
            >
              {t('gis.Close')}
            </button>
            <button
              type="button"
              onClick={onSaveParcel}
              className="px-3 py-1 bg-[#0078d7] hover:bg-[#0063b1] text-white rounded-xs text-[11px] font-semibold flex items-center gap-1"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{t('gis.Save Parcel')}</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}
