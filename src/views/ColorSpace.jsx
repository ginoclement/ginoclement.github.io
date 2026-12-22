import {useMemo, useState} from 'react';
import DeckGL from '@deck.gl/react';
import {PointCloudLayer, LineLayer} from '@deck.gl/layers';
import {COORDINATE_SYSTEM, OrbitView} from '@deck.gl/core';
import {rgbToHsl, paletteDistance} from '../lib/color.js';
import {mdsProject} from '../lib/mds.js';
import {imageUrl} from '../config.js';
import {photoAlt, photoTitle} from '../lib/photoTitle.js';

const isMobile = window.matchMedia('(pointer: coarse)').matches;

// Hue/saturation as polar XY, lightness as Z.
const RADIUS_SCALE = 4;
const HEIGHT_SCALE = 3;
const GOLDEN_ANGLE = 2.399963229728653;

const INITIAL_VIEW_STATE = {
  target: [0, 0, 0],
  rotationOrbit: 0,
  rotationX: 0,
  minZoom: 0,
  maxZoom: 3,
  zoom: isMobile ? 0 : 0.5
};

function colorToPosition(color) {
  const [h, s, l] = rgbToHsl(color);
  const x = RADIUS_SCALE * s * Math.cos((h * Math.PI) / 180);
  const y = RADIUS_SCALE * s * Math.sin((h * Math.PI) / 180);
  return [x, y, (l - 50) * HEIGHT_SCALE];
}

function distSq(a, b) {
  return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
}

export default function ColorSpace({images, onSelect, simTarget, onClearSim, onWebGLError}) {
  const [layout, setLayout] = useState('color');
  const [constellation, setConstellation] = useState(false);

  // Perceptual palette-similarity embedding (MDS over OKLab palette
  // distances) — photos that read as related sit near each other.
  const similarityPositions = useMemo(() => {
    if (layout !== 'shape' || images.length < 10) return null;
    const coords = mdsProject(images.length, (i, j) => paletteDistance(images[i], images[j]));
    return new Map(images.map((img, i) => [img.name, coords[i]]));
  }, [images, layout]);

  const {positions, layoutKey, ranked} = useMemo(() => {
    // Similarity morph: the clicked photo at the center, everything else on
    // a golden-angle spiral, radius proportional to perceptual distance.
    if (simTarget) {
      const target = images.find((i) => i.name === simTarget.name) ?? simTarget;
      const others = images
        .filter((i) => i.name !== target.name)
        .map((i) => ({img: i, d: paletteDistance(target, i)}))
        .sort((a, b) => a.d - b.d);
      const dmax = Math.max(...others.map((o) => o.d), 1e-6);
      const pos = new Map([[target.name, [0, 0, 0]]]);
      others.forEach((o, rank) => {
        const r = 70 + 380 * (o.d / dmax);
        const angle = rank * GOLDEN_ANGLE;
        pos.set(o.img.name, [r * Math.cos(angle), r * Math.sin(angle), 0]);
      });
      return {
        positions: pos,
        layoutKey: `sim:${target.name}`,
        ranked: others.map((o) => ({...o, sim: 1 - o.d / dmax}))
      };
    }
    if (similarityPositions) {
      return {positions: similarityPositions, layoutKey: 'shape', ranked: null};
    }
    return {
      positions: new Map(images.map((i) => [i.name, colorToPosition(i.color)])),
      layoutKey: 'color',
      ranked: null
    };
  }, [images, simTarget, similarityPositions]);

  // Constellation: connect each photo to its 2 nearest neighbors.
  const edges = useMemo(() => {
    if (!constellation) return [];
    const points = images.map((i) => positions.get(i.name)).filter(Boolean);
    const result = [];
    for (let a = 0; a < points.length; a++) {
      const nearest = points
        .map((p, b) => ({b, d: b === a ? Infinity : distSq(points[a], p)}))
        .sort((x, y) => x.d - y.d)
        .slice(0, 2);
      for (const {b} of nearest) {
        result.push({source: points[a], target: points[b]});
      }
    }
    return result;
  }, [constellation, images, positions]);

  const layers = useMemo(() => {
    const list = [];
    if (edges.length) {
      list.push(
        new LineLayer({
          id: 'constellation',
          data: edges,
          getSourcePosition: (d) => d.source,
          getTargetPosition: (d) => d.target,
          getColor: [120, 120, 145, 70],
          getWidth: 1,
          updateTriggers: {getSourcePosition: layoutKey, getTargetPosition: layoutKey}
        })
      );
    }
    list.push(
      new PointCloudLayer({
        id: 'photos',
        data: images,
        pickable: true,
        coordinateSystem: COORDINATE_SYSTEM.CARTESIAN,
        radiusPixels: isMobile ? 8 : 6,
        getPosition: (d) => positions.get(d.name) ?? [0, 0, 0],
        getColor: (d) => d.color,
        onClick: ({object}) => onSelect(object),
        updateTriggers: {getPosition: layoutKey},
        transitions: {getPosition: {duration: 800, easing: (t) => t * (2 - t)}}
      })
    );
    return list;
  }, [images, positions, edges, layoutKey, onSelect]);

  return (
    <div>
      <div className="space-controls">
        {simTarget ? (
          <span className="sim-banner">
            similar to <strong>{photoTitle(simTarget)}</strong>
            <button onClick={onClearSim}>back to space</button>
          </span>
        ) : (
          images.length >= 10 && (
            <label>
              layout
              <select value={layout} onChange={(e) => setLayout(e.target.value)}>
                <option value="color">color space</option>
                <option value="shape">palette similarity</option>
              </select>
            </label>
          )
        )}
        <label>
          <input
            type="checkbox"
            checked={constellation}
            onChange={(e) => setConstellation(e.target.checked)}
          />
          constellation
        </label>
      </div>
      {ranked && (
        <div className="similar-strip">
          <p>closest matches by palette — click to open</p>
          <div className="similar-thumbs">
            {ranked.slice(0, 16).map(({img, sim}) => (
              <button key={img.name} title={photoTitle(img)} onClick={() => onSelect(img)}>
                <img src={imageUrl(img.name, {thumb: true, v: img.v})} alt={photoAlt(img)} loading="lazy" />
                <span>{Math.round(sim * 100)}%</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="deck">
        <DeckGL
          views={new OrbitView()}
          initialViewState={INITIAL_VIEW_STATE}
          controller={true}
          layers={layers}
          getTooltip={({object}) => object && photoTitle(object)}
          onError={(error) => {
            // A lost or failed WebGL context would leave a blank canvas.
            if (/webgl|context/i.test(String(error?.message ?? error))) onWebGLError?.();
          }}
          onClick={({layer}) => {
            if (!layer) onSelect(null);
          }}
        />
      </div>
    </div>
  );
}
