/**
 * @file terrain-plan.js
 * #462a, L'ÉDITEUR DE TERRAIN : ce que montre sa VUE DE DESSUS, et son cadrage. Fonctions PURES, en
 * mètres, dans le repère du monde de la Scène (x vers la droite, z vers le bas du plan).
 *
 * La vue de dessus ne rend pas la 3D : elle DESSINE le plan de la Scène, comme l'éditeur de bâtiment,
 * d'après les données (les Zones par leurs coins, les Tracés par leurs points, les bâtiments par leurs
 * pièces, les autres Éléments par leur place). Ce qui sait placer un Élément dans le monde (scene3d.js)
 * est PASSÉ en paramètre (`outils`) : ce fichier ne dépend pas de THREE et se teste seul.
 *
 * Décidé avec Durzo (2 novembre 2026) : l'éditeur ne s'ouvre que sur une Scène ; les Éléments y
 * sont visibles, ni modifiables ni déplaçables ; les Zones et Tracés ne se feront plus que là (#462b).
 */
import { dansLeMasque, tournerLeMasque, mondeDuMasque } from './terrain-zone-pinceau.js';
import { hasOutline, movedOutline, turnedOutline } from './zone-outline.js';

/** Les Tracés qui sont des MURETS (une hauteur) ; les autres sont des lignes (une largeur). */
export const TRACES_MURETS = Object.freeze(['muret', 'cloture', 'haie', 'barriere']);

const fini = (v) => typeof v === 'number' && Number.isFinite(v);
const pointFini = (p) => p && fini(p.x) && fini(p.z);

/**
 * Le contenu du plan d'une Scène : une liste de formes, du fond vers le dessus (zones, tracés,
 * bâtiments, éléments). `page` est la page de la Scène, `panel` son canevas.
 * `outils` : { placeDe(o) → {x, z} | null, empreinteDuBatiment(o) → [[{x, z}…]…] }.
 * Chaque forme : { type: 'zone' | 'trace' | 'batiment' | 'element', id, nom?, couleur?, … }.
 */
export function contenuDuPlan(page, panel, outils = {}){
  const objets = (page && page.objects) || [];
  const zones = [], traces = [], batiments = [], elements = [];
  for (const o of objets) {
    if (!o || o.type === 'panel') continue;
    if (o.type === 'tracé') {
      if (panel && o.panelId && o.panelId !== panel.id) continue;
      const w = o.world || {};
      if (o.tracéType === 'terrain') {
        if (Array.isArray(w.corners) && w.corners.length >= 3 && w.corners.every(pointFini)) {
          // A round Zone is drawn, and found under the mouse, by its outline.
          zones.push({ type: 'zone', id: o.id, nom: o.name || '', pts: outlineOfZone(w), masque: w.masque || null,
            // An imported Zone's exact outline: drawn in its cells' place (its mask still answers the click).
            contour: hasOutline(w) ? w.outline.map(p => ({ x: p[0], z: p[1] })) : null, eau: o.terrainType === 'eau', couleur: o.terrainType === 'eau' ? '#2E6E9E' : (o.color || null) });
        }
      } else if (Array.isArray(w.pts) && w.pts.length >= 2 && w.pts.every(pointFini)) {
        traces.push({ type: 'trace', id: o.id, nom: o.name || '', sorte: o.tracéType, pts: w.pts.map(c => ({ x: c.x, z: c.z })),
          largeur: fini(w.width) ? w.width : 0.2, muret: TRACES_MURETS.includes(o.tracéType), couleur: o.color || null });
      }
      continue;
    }
    if (o.type !== 'perso' && o.type !== 'objet3d') continue;
    if (o.objType === 'batiment' && outils.empreinteDuBatiment) {
      const polys = (outils.empreinteDuBatiment(o) || []).filter(p => p.length >= 3 && p.every(pointFini));
      if (polys.length) { batiments.push({ type: 'batiment', id: o.id, nom: o.name || '', polys }); continue; }
    }
    const p = outils.placeDe ? outils.placeDe(o) : null;
    if (pointFini(p)) elements.push({ type: 'element', id: o.id, nom: o.name || '', perso: o.type === 'perso', x: p.x, z: p.z });
  }
  return [...zones, ...traces, ...batiments, ...elements];
}

/** Tous les points d'un contenu (pour le cadrer). */
export function pointsDuContenu(formes){
  const pts = [];
  for (const f of formes || []) {
    if (f.type === 'zone' || f.type === 'trace') pts.push(...f.pts);
    else if (f.type === 'batiment') f.polys.forEach(q => pts.push(...q));
    else if (f.type === 'element') pts.push({ x: f.x, z: f.z });
  }
  return pts;
}

/** Le cadrage minimal : 20 m de côté au moins, autour de l'origine si la Scène est vide. */
export const COTE_MIN_DU_PLAN = 20;

/**
 * Le cadrage qui montre tout le contenu dans un plan de `l` × `h` pixels, avec une marge :
 * { cx, cz, ppm } (le centre en mètres, des pixels par mètre).
 */
export function cadrageDuPlan(formes, l, h, marge = 0.12){
  const pts = pointsDuContenu(formes);
  let x0 = -COTE_MIN_DU_PLAN / 2, x1 = COTE_MIN_DU_PLAN / 2, z0 = -COTE_MIN_DU_PLAN / 2, z1 = COTE_MIN_DU_PLAN / 2;
  if (pts.length) {
    x0 = Math.min(...pts.map(p => p.x)); x1 = Math.max(...pts.map(p => p.x));
    z0 = Math.min(...pts.map(p => p.z)); z1 = Math.max(...pts.map(p => p.z));
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const dx = Math.max(x1 - x0, COTE_MIN_DU_PLAN), dz = Math.max(z1 - z0, COTE_MIN_DU_PLAN);
    x0 = cx - dx / 2; x1 = cx + dx / 2; z0 = cz - dz / 2; z1 = cz + dz / 2;
  }
  const L = Math.max(1, l) * (1 - 2 * marge), H = Math.max(1, h) * (1 - 2 * marge);
  return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, ppm: Math.min(L / (x1 - x0), H / (z1 - z0)) };
}

/** Un point du monde (mètres) vers le plan (pixels), pour une vue { cx, cz, ppm } de `l` × `h`. */
export function versLePlan(vue, p, l, h){
  return { x: l / 2 + (p.x - vue.cx) * vue.ppm, y: h / 2 + (p.z - vue.cz) * vue.ppm };
}

/** L'inverse : un pixel du plan vers le monde. */
export function versLeMonde(vue, s, l, h){
  return { x: vue.cx + (s.x - l / 2) / vue.ppm, z: vue.cz + (s.y - h / 2) / vue.ppm };
}

/** Le zoom à la molette autour du point visé (il reste sous la souris). Bornes : 2 à 400 px/m. */
export function zoomerLePlan(vue, s, l, h, facteur){
  const ppm = Math.min(400, Math.max(2, vue.ppm * facteur));
  const m = versLeMonde(vue, s, l, h);
  return { cx: m.x - (s.x - l / 2) / ppm, cz: m.z - (s.y - h / 2) / ppm, ppm };
}

/** Le pas de la grille (mètres) : le plus petit de 1, 5, 10, 50, 100 qui laisse 24 px entre deux lignes. */
export function pasDeLaGrille(ppm){
  for (const pas of [1, 5, 10, 50, 100]) if (pas * ppm >= 24) return pas;
  return 500;
}

// ── #462b-1 : tracer et retoucher les Zones et les Tracés ────────────────────────────────────

/** La largeur 3D d'une route ou d'un chemin posé dans l'éditeur, en mètres (réglable ensuite). */
export const LARGEUR_PAR_DEFAUT_M = Object.freeze({ route: 5, chemin: 1.5, trottoir: 2, riviere: 4, rails: 3, escalier: 1.5 });
/** En deçà, un rectangle de Zone est un glissement de souris, pas une intention (mètres). */
export const COTE_MIN_DE_ZONE = 0.5;

/** Le `world` d'une Zone rectangulaire entre deux coins (dans l'ordre tl, tr, br, bl), ou null. */
export function zoneEntre(a, b){
  const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), z0 = Math.min(a.z, b.z), z1 = Math.max(a.z, b.z);
  if (x1 - x0 < COTE_MIN_DE_ZONE || z1 - z0 < COTE_MIN_DE_ZONE) return null;
  return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, w: x1 - x0, h: z1 - z0, rotY: 0,
    corners: [{ x: x0, z: z0 }, { x: x1, z: z0 }, { x: x1, z: z1 }, { x: x0, z: z1 }] };
}

// ── A ROUND Zone ────────────────────────────────────────────────────────────────────────────────────────
// A round Zone is saved by its centre and its two radii, with no grid: its `world` is a rectangle's (`cx`, `cz`,
// `w` and `h`: the two DIAMETERS, `rotY`, the four `corners` of the box around it) plus `shape: 'round'`.
// Everything that moves, turns or frames a rectangular Zone therefore handles it unchanged; what draws it or
// asks whether a point is in it reads its OUTLINE (`outlineOfZone`).

/** The value of `world.shape` for a round Zone (saved). */
export const ZONE_SHAPE_ROUND = 'round';
/** The points of a round Zone's outline on the plan and for the relief (a 48-sided polygon is round to the eye). */
export const ROUND_OUTLINE_POINTS = 48;

/** Is this `world` a round Zone's? */
export const isRoundZone = (w) => !!(w && w.shape === ZONE_SHAPE_ROUND && !w.masque);

/** The four corners of the box of a Zone (`cx`, `cz`, `w`, `h`, `rotY`), turned as `tournerLaZone` turns them. */
function cornersOfBox(cx, cz, w, h, rotY){
  const c = Math.cos(rotY || 0), s = Math.sin(rotY || 0);
  return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, z]) => ({ x: cx + x * c - z * s, z: cz + x * s + z * c }));
}

/**
 * The `world` of a CIRCLE drawn by its centre and a point of its rim (the gesture: a click, the mouse moved
 * away, a click), or null when it is smaller than a Zone may be.
 */
export function roundZone(centre, rim){
  if (!pointFini(centre) || !pointFini(rim)) return null;
  const r = Math.hypot(rim.x - centre.x, rim.z - centre.z);
  if (2 * r < COTE_MIN_DE_ZONE) return null;
  return { cx: centre.x, cz: centre.z, w: 2 * r, h: 2 * r, rotY: 0, corners: cornersOfBox(centre.x, centre.z, 2 * r, 2 * r, 0), shape: ZONE_SHAPE_ROUND };
}

/**
 * A Zone's `world` with another width and length (metres), its centre, turn and shape kept: a round Zone
 * becomes an oval, a rectangle another rectangle. A painted Zone is left as it is.
 */
export function resizeZone(w, width, length){
  if (!w || w.masque || !fini(width) || !fini(length)) return w;
  const nw = Math.max(COTE_MIN_DE_ZONE, width), nh = Math.max(COTE_MIN_DE_ZONE, length);
  return { ...w, w: nw, h: nh, corners: cornersOfBox(w.cx, w.cz, nw, nh, w.rotY || 0) };
}

/** One notch of the wheel on a round Zone: a tenth more, or less. */
export const ZONE_WHEEL_STEP = 1.1;
/** The largest side the wheel gives a Zone (metres): the sliders' own limit. */
export const COTE_MAX_DE_ZONE = 400;

/**
 * A Zone's `world` GROWN OR SHRUNK by the wheel (`notches`: +1 a notch larger, −1 smaller), its width and length
 * together: a circle stays a circle, an oval keeps its proportions. Between COTE_MIN_DE_ZONE and COTE_MAX_DE_ZONE
 * on its longer side; a painted Zone is left as it is.
 */
export function scaleZone(w, notches){
  if (!w || !fini(notches) || !notches || !(w.w > 0) || !(w.h > 0)) return w;
  const long = Math.max(w.w, w.h), short = Math.min(w.w, w.h);
  // The factor is held where a side would pass a limit, so that the proportions never change.
  const f = Math.max(COTE_MIN_DE_ZONE / short, Math.min(COTE_MAX_DE_ZONE / long, Math.pow(ZONE_WHEEL_STEP, notches)));
  return resizeZone(w, w.w * f, w.h * f);
}

/**
 * The outline of a Zone that is not painted: a round Zone's ellipse as `n` points, a rectangle's four corners.
 */
export function outlineOfZone(w, n = ROUND_OUTLINE_POINTS){
  if (!isRoundZone(w)) return (w && Array.isArray(w.corners) ? w.corners : []).map(c => ({ x: c.x, z: c.z }));
  const c = Math.cos(w.rotY || 0), s = Math.sin(w.rotY || 0), out = [];
  for (let k = 0; k < n; k++) {
    const a = 2 * Math.PI * k / n, x = Math.cos(a) * w.w / 2, z = Math.sin(a) * w.h / 2;
    out.push({ x: w.cx + x * c - z * s, z: w.cz + x * s + z * c });
  }
  return out;
}

/**
 * A ring of points (world metres, not closed) that is NEARLY A CIRCLE: its circle's `world`, or null. Round when
 * it has `ROUND_RING_MIN_POINTS` points or more, each at the same distance from their middle to within
 * `ROUND_RING_TOLERANCE`, and spread all around it (no gap wider than a quarter turn: an arc is not a circle).
 */
export const ROUND_RING_TOLERANCE = 0.05;
export const ROUND_RING_MIN_POINTS = 8;
export function roundRing(ring){
  if (!Array.isArray(ring) || ring.length < ROUND_RING_MIN_POINTS || !ring.every(pointFini)) return null;
  // The middle of the ring's box: the mean of its points would lean towards where OSM mapped more of them.
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of ring) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
  const centre = { x: (x0 + x1) / 2, z: (z0 + z1) / 2 };
  const d = ring.map(p => Math.hypot(p.x - centre.x, p.z - centre.z));
  const r = d.reduce((m, v) => m + v / d.length, 0);
  if (!(r > 0) || d.some(v => Math.abs(v - r) > ROUND_RING_TOLERANCE * r)) return null;
  const angles = ring.map(p => Math.atan2(p.z - centre.z, p.x - centre.x)).sort((a, b) => a - b);
  for (let i = 0; i < angles.length; i++) {
    const gap = i + 1 < angles.length ? angles[i + 1] - angles[i] : angles[0] + 2 * Math.PI - angles[i];
    if (gap > Math.PI / 2) return null;
  }
  return roundZone(centre, { x: centre.x + r, z: centre.z });
}

/** Le `world` d'un Tracé (route, chemin, muret…) par ses points, ou null s'il en a moins de deux. */
export function traceDePoints(sorte, pts){
  const p = (pts || []).filter(pointFini);
  if (p.length < 2) return null;
  return { pts: p.map(q => ({ x: q.x, z: q.z })), width: LARGEUR_PAR_DEFAUT_M[sorte] || 0.2 };
}

/** Le `world` d'une Zone ou d'un Tracé déplacé de (dx, dz) mètres. PURE : rend une copie. */
export function deplacerLeMonde(w, dx, dz){
  const bouge = (p) => ({ ...p, x: p.x + dx, z: p.z + dz });
  const n = { ...w };
  if (Array.isArray(w.corners)) n.corners = w.corners.map(bouge);
  if (Array.isArray(w.pts)) n.pts = w.pts.map(bouge);
  if (w.masque) n.masque = { ...w.masque, x0: w.masque.x0 + dx, z0: w.masque.z0 + dz };   // une Zone peinte
  if (hasOutline(w)) n.outline = movedOutline(w.outline, dx, dz);   // an imported Zone's exact outline moves with it
  if (fini(w.cx)) n.cx = w.cx + dx;
  if (fini(w.cz)) n.cz = w.cz + dz;
  return n;
}

/** La distance (mètres) d'un point à une ligne brisée. */
export function distanceALaLigne(p, pts){
  let d = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l2)) : 0;
    d = Math.min(d, Math.hypot(p.x - (a.x + t * dx), p.z - (a.z + t * dz)));
  }
  return d;
}

/** Un point dans un polygone ({x, z}). */
export function dansLePolygone(p, q){
  let dedans = false;
  for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
    if ((q[i].z > p.z) !== (q[j].z > p.z) && p.x < (q[j].x - q[i].x) * (p.z - q[i].z) / (q[j].z - q[i].z) + q[i].x) dedans = !dedans;
  }
  return dedans;
}

/**
 * Ce qui est sous le point `m` (mètres) du plan : un Élément (à `tol` mètres près), sinon un Tracé (sa
 * largeur, ou `tol`), sinon une Zone, sinon un bâtiment. Le plus haut dessiné l'emporte. La forme, ou null.
 */
export function sousLePoint(formes, m, tol){
  let el = null, d0 = tol;
  for (const f of formes) if (f.type === 'element') { const d = Math.hypot(f.x - m.x, f.z - m.z); if (d < d0) { d0 = d; el = f; } }
  if (el) return el;
  const traces = formes.filter(f => f.type === 'trace');
  for (let i = traces.length - 1; i >= 0; i--) {
    if (distanceALaLigne(m, traces[i].pts) <= Math.max(tol, traces[i].largeur / 2)) return traces[i];
  }
  const zones = formes.filter(f => f.type === 'zone');
  for (let i = zones.length - 1; i >= 0; i--) {
    if (zones[i].masque ? dansLeMasque(zones[i].masque, m) : dansLePolygone(m, zones[i].pts)) return zones[i];
  }
  return formes.find(f => f.type === 'batiment' && f.polys.some(q => dansLePolygone(m, q))) || null;
}

/**
 * Demandé : le `world` d'une Zone TOURNÉE de `angle` (radians) autour de son centre. Rectangle : ses
 * coins tournent et `rotY` suit (le rendu 3D tourne la nappe d'autant). Zone peinte : son masque est
 * rééchantillonné. PUR ; à appeler depuis le `world` d'origine d'un geste.
 */
export function tournerLaZone(w, angle){
  if (!w || !fini(angle)) return w;
  const centre = { x: w.cx, z: w.cz };
  if (w.masque) {
    const turned = mondeDuMasque(tournerLeMasque(w.masque, angle, centre));
    // An imported Zone's exact outline turns with it (zone-outline.js): it stays drawn sharp.
    if (turned && hasOutline(w)) turned.outline = turnedOutline(w.outline, angle, centre);
    return turned || w;
  }
  const c = Math.cos(angle), s = Math.sin(angle);
  return { ...w, rotY: (w.rotY || 0) + angle,
    corners: (w.corners || []).map(p => ({ x: centre.x + (p.x - centre.x) * c - (p.z - centre.z) * s, z: centre.z + (p.x - centre.x) * s + (p.z - centre.z) * c })) };
}
