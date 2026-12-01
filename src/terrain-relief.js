/**
 * @file terrain-relief.js
 * #462c, LE RELIEF d'une Scène (décidé le 2 novembre 2026 : une grille de hauteurs au pinceau). PUR.
 *
 * Le relief est une GRILLE RÉGULIÈRE de hauteurs (mètres, au-dessus du Sol), au pas de 1 m, portée par
 * le canevas de la Scène (`panel.relief`, champ AJOUTÉ ; absent = Sol plat, comme avant) :
 *   { pas, x0, z0, nx, nz, h: [nx × nz hauteurs, ligne par ligne en z], v }
 * Elle ne couvre que ce qui a été peint, et S'AGRANDIT quand le pinceau en sort (jusqu'à 400 m de
 * côté). `v` compte les coups de pinceau (indicatif ; la signature du rendu lit les hauteurs).
 * Hors de la grille, et sur ses bords, la hauteur vaut 0 : le relief se raccorde au Sol plat.
 *
 * #457b-1 : `altitude` (champ AJOUTÉ, facultatif) est l'altitude réelle, en mètres au-dessus de la mer,
 * du niveau 0 de la grille : un relief tiré d'un lieu réel garde ses hauteurs RELATIVES à elle, donc
 * petites et précises (l'altitude réelle d'un point = altitude + hauteur). Absente : un relief peint à la
 * main, sans lieu. Toute opération qui refait la grille la garde ; l'import d'un lieu réel (#457b-4) la pose.
 */

export const PAS_DU_RELIEF = 1;
/** Le plus grand côté de la grille, en points. */
export const COTE_MAX_DU_RELIEF = 401;
/**
 * Les bornes des hauteurs (mètres). #457b-1 (décidé le 9 novembre 2026 : élargir plutôt qu'écraser un
 * village en pente) : ±300 m, assez pour 400 m de côté sur une pente de montagne. Elles étaient de -20 à
 * +30 m ; un ancien Projet est dedans, il se lit tel quel.
 */
export const HAUTEUR_MIN = -300, HAUTEUR_MAX = 300;
/** Les modes du pinceau. */
export const MODES_DU_PINCEAU = Object.freeze(['monter', 'creuser', 'aplanir', 'adoucir']);
/** Ce qu'un passage du pinceau ajoute au plus (mètres), à pleine force, au centre. */
const PAS_DE_PINCEAU = 1.5;   // demandé : une force maximale bien plus grande (0,25 m avant)

const fini = (v) => typeof v === 'number' && Number.isFinite(v);

/** Un relief est-il lisible ? (sinon : Sol plat) */
export function reliefValide(r){
  return !!r && fini(r.pas) && r.pas > 0 && fini(r.x0) && fini(r.z0) && Number.isInteger(r.nx) && Number.isInteger(r.nz)
    && r.nx >= 2 && r.nz >= 2 && Array.isArray(r.h) && r.h.length === r.nx * r.nz;
}

/** La hauteur du relief en (x, z) (mètres), interpolée ; 0 hors de la grille ou sans relief. */
/**
 * Where a TREE stands on a slope: the lowest ground around its trunk (its centre and 8 points at `rayon`),
 * not the height at its centre: on a slope the trunk then sinks into the upper side instead of floating
 * above the lower one (reported on a quay, Nov. 2026: up to 0.3 m of air on a 1 m slope). PURE.
 */
export function hauteurSousLeTronc(r, x, z, rayon = 0.6){
  let h = hauteurDuRelief(r, x, z);
  for (let a = 0; a < 8; a++) h = Math.min(h, hauteurDuRelief(r, x + rayon * Math.cos(a * Math.PI / 4), z + rayon * Math.sin(a * Math.PI / 4)));
  return h;
}

export function hauteurDuRelief(r, x, z){
  if (!reliefValide(r)) return 0;
  const fx = (x - r.x0) / r.pas, fz = (z - r.z0) / r.pas;
  if (!(fx >= 0 && fz >= 0 && fx <= r.nx - 1 && fz <= r.nz - 1)) return 0;
  const i = Math.min(r.nx - 2, Math.floor(fx)), j = Math.min(r.nz - 2, Math.floor(fz));
  const tx = fx - i, tz = fz - j;
  const h = (a, b) => r.h[b * r.nx + a] || 0;
  // ⚠️ PAR TRIANGLE, COMME LE MAILLAGE (signalé : une route drapée disparaissait par endroits dans le
  // relief). Chaque case est coupée en deux triangles par sa diagonale (i+1, j)–(i, j+1) (scene3d.js,
  // construireRelief3D) ; une interpolation bilinéaire s'en écarte au milieu de la case, et ce qui
  // était posé « dessus » passait dessous.
  if (tx + tz <= 1) return h(i, j) + (h(i + 1, j) - h(i, j)) * tx + (h(i, j + 1) - h(i, j)) * tz;
  return h(i + 1, j + 1) + (h(i, j + 1) - h(i + 1, j + 1)) * (1 - tx) + (h(i + 1, j) - h(i + 1, j + 1)) * (1 - tz);
}

/**
 * Le relief agrandi pour couvrir [x0, x1] × [z0, z1] (plus une marge d'un pas, pour que le bord reste
 * à 0). Rend un relief NEUF (les hauteurs recopiées), ou le même s'il couvre déjà. Borné à
 * COTE_MAX_DU_RELIEF points par côté : au-delà, la zone demandée est rognée.
 */
export function etendreLeRelief(r, x0, z0, x1, z1){
  const pas = reliefValide(r) ? r.pas : PAS_DU_RELIEF;
  const a = (v) => Math.floor(v / pas) * pas, b = (v) => Math.ceil(v / pas) * pas;
  let nx0 = a(x0) - pas, nz0 = a(z0) - pas, nx1 = b(x1) + pas, nz1 = b(z1) + pas;
  if (reliefValide(r)) {
    const rx1 = r.x0 + (r.nx - 1) * r.pas, rz1 = r.z0 + (r.nz - 1) * r.pas;
    if (nx0 >= r.x0 && nz0 >= r.z0 && nx1 <= rx1 && nz1 <= rz1) return r;
    nx0 = Math.min(nx0, r.x0); nz0 = Math.min(nz0, r.z0); nx1 = Math.max(nx1, rx1); nz1 = Math.max(nz1, rz1);
  }
  let nx = Math.round((nx1 - nx0) / pas) + 1, nz = Math.round((nz1 - nz0) / pas) + 1;
  if (nx > COTE_MAX_DU_RELIEF) { nx = COTE_MAX_DU_RELIEF; }
  if (nz > COTE_MAX_DU_RELIEF) { nz = COTE_MAX_DU_RELIEF; }
  const h = new Array(nx * nz).fill(0);
  if (reliefValide(r)) {
    const di = Math.round((r.x0 - nx0) / pas), dj = Math.round((r.z0 - nz0) / pas);
    for (let j = 0; j < r.nz; j++) for (let i = 0; i < r.nx; i++) {
      const I = i + di, J = j + dj;
      if (I >= 0 && J >= 0 && I < nx && J < nz) h[J * nx + I] = r.h[j * r.nx + i];
    }
  }
  const res = { pas, x0: nx0, z0: nz0, nx, nz, h, v: (reliefValide(r) && r.v) || 0 };
  // L'altitude de base suit le relief agrandi (un coup de pinceau ne doit pas oublier le lieu).
  if (reliefValide(r) && fini(r.altitude)) res.altitude = r.altitude;
  return res;
}

/**
 * A relief from REAL ALTITUDES (metres above sea level): a grid `nx × nz` every `pas` metres, row by row
 * in z, as `h` (real-place-sources.js, planRelief). The base altitude is the MIDDLE of the range, rounded
 * to the metre: relative heights stay centred, so within the bounds for 600 m of rise at most; beyond,
 * they are clamped (and `bornee` says so). An unreadable altitude takes the base.
 * The heights are brought to 0 over the last `raccord` metres of each side: the relief meets the flat
 * Ground around it (outside the grid, the height is 0) without a cliff.
 * Returns `{ relief, bornee }`, or null if the grid is inconsistent.
 */
/** The band (m) along each side of a real place's relief brought down to 0, to meet the flat Ground (reliefDepuisAltitudes). */
export const RACCORD_DU_RELIEF = 20;

export function reliefDepuisAltitudes({ x0, z0, pas = PAS_DU_RELIEF, nx, nz, altitudes }, raccord = RACCORD_DU_RELIEF){
  if (!fini(x0) || !fini(z0) || !(pas > 0) || !Number.isInteger(nx) || !Number.isInteger(nz) || nx < 2 || nz < 2
    || nx > COTE_MAX_DU_RELIEF || nz > COTE_MAX_DU_RELIEF || !Array.isArray(altitudes) || altitudes.length !== nx * nz) return null;
  let min = Infinity, max = -Infinity;
  for (const a of altitudes) if (fini(a)) { if (a < min) min = a; if (a > max) max = a; }
  if (min === Infinity) return null;
  const base = Math.round((min + max) / 2);
  let bornee = false;
  const doux = (d) => { const t = Math.max(0, Math.min(1, d / Math.max(1e-9, raccord))); return t * t * (3 - 2 * t); };
  const h = new Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = altitudes[j * nx + i];
    let v = fini(a) ? a - base : 0;
    const b = Math.max(HAUTEUR_MIN, Math.min(HAUTEUR_MAX, v));
    if (b !== v) bornee = true;
    v = b;
    if (raccord > 0) v *= doux(Math.min(i, j, nx - 1 - i, nz - 1 - j) * pas);
    h[j * nx + i] = Math.round(v * 1000) / 1000 || 0;   // never -0 in saved data
  }
  const relief = { pas, x0, z0, nx, nz, h, v: 0, altitude: base };
  if (raccord > 0) relief.raccord = raccord;
  return { relief, bornee };
}

/** L'atténuation du pinceau à la distance d (0 au bord, 1 au centre), douce. */
export function attenuation(d, rayon){
  if (!(d < rayon)) return 0;
  return 0.5 * (1 + Math.cos(Math.PI * d / rayon));
}

/**
 * Un passage du pinceau en `centre` ({x, z}) : `mode` (monter, creuser, aplanir vers `cible`,
 * adoucir), `rayon` (mètres), `force` (0 à 1). Rend le relief (agrandi au besoin, `v` augmenté).
 * Le bord de la grille reste à 0 (raccord au Sol plat).
 */
export function peindreLeRelief(r, centre, { mode = 'monter', rayon = 4, force = 0.5, cible = 0 } = {}){
  if (!centre || !fini(centre.x) || !fini(centre.z) || !(rayon > 0)) return r;
  const g = etendreLeRelief(r, centre.x - rayon, centre.z - rayon, centre.x + rayon, centre.z + rayon);
  // Une seule copie : sans agrandissement, l'ancien tableau sert de « avant » (il n'est pas modifié).
  const res = g === r ? { ...r, h: r.h.slice() } : g;
  const avant = g === r ? r.h : res.h.slice();
  const i0 = Math.max(1, Math.floor((centre.x - rayon - res.x0) / res.pas)), i1 = Math.min(res.nx - 2, Math.ceil((centre.x + rayon - res.x0) / res.pas));
  const j0 = Math.max(1, Math.floor((centre.z - rayon - res.z0) / res.pas)), j1 = Math.min(res.nz - 2, Math.ceil((centre.z + rayon - res.z0) / res.pas));
  const k = Math.max(0, Math.min(1, force));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const x = res.x0 + i * res.pas, z = res.z0 + j * res.pas;
    const w = attenuation(Math.hypot(x - centre.x, z - centre.z), rayon);
    if (!w) continue;
    const n = j * res.nx + i, h = avant[n];
    let nv = h;
    if (mode === 'monter') nv = h + PAS_DE_PINCEAU * k * w;
    else if (mode === 'creuser') nv = h - PAS_DE_PINCEAU * k * w;
    else if (mode === 'aplanir') nv = h + (cible - h) * Math.min(1, k * w);
    else if (mode === 'adoucir') {
      const moy = (avant[n - 1] + avant[n + 1] + avant[n - res.nx] + avant[n + res.nx] + 4 * h) / 8;
      nv = h + (moy - h) * Math.min(1, k * w);
    }
    res.h[n] = Math.round(Math.max(HAUTEUR_MIN, Math.min(HAUTEUR_MAX, nv)) * 1000) / 1000;
  }
  res.v = (res.v || 0) + 1;
  return res;
}

/**
 * La signature d'un relief pour le cache du rendu (ou '' sans relief) : ses dimensions et une somme
 * de contrôle de ses hauteurs. Pas `v` seul : une annulation suivie d'un autre coup de pinceau
 * redonnerait le même `v` pour d'autres hauteurs.
 */
const _signatures = new WeakMap();
export function signatureDuRelief(r){
  if (!reliefValide(r)) return '';
  // Mémorisée par relief : un relief n'est jamais modifié sur place (peindreLeRelief en rend un neuf),
  // et la signature est demandée plusieurs fois par image (aperçu, Case, Tracés).
  const deja = _signatures.get(r);
  if (deja !== undefined) return deja;
  const sig = calculerLaSignature(r);
  _signatures.set(r, sig);
  return sig;
}
function calculerLaSignature(r){
  let s = 0;
  for (let i = 0; i < r.h.length; i++) s = (Math.imul(s, 31) + Math.round((r.h[i] || 0) * 1000)) | 0;
  return `${r.pas}|${r.x0}|${r.z0}|${r.nx}|${r.nz}|${s}`;
}

/** Le relief est-il plat partout (rien à dessiner) ? */
export function reliefPlat(r){
  return !reliefValide(r) || r.h.every(v => !v);
}

/**
 * #462c-2 : une ligne (Tracé) redécoupée tous les `pas` mètres au plus, pour qu'elle épouse le relief
 * (deux points éloignés traverseraient les creux et les bosses). Les points d'origine sont gardés.
 */
export function densifierLaLigne(pts, pas = 1){
  if (!Array.isArray(pts) || pts.length < 2 || !(pas > 0)) return pts;
  const res = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], n = Math.min(400, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / pas));
    for (let k = 1; k < n; k++) res.push({ x: a.x + (b.x - a.x) * k / n, z: a.z + (b.z - a.z) * k / n });
    res.push(b);
  }
  return res;
}

/**
 * The relief CUT under roads and paths. A line is draped by its axis (profilFranchissant reads the nearest
 * point of the axis), so it stays level across its width: on a slope its uphill edge went under the relief,
 * and so did a building's plateau along it (seen: the streets of an imported village half buried). Every
 * grid point within half the width (plus `margin` and a cell and a half) of the axis comes down to the road's height, `below`
 * metres under it; nothing is raised (filling a dip is the profile's job). `roads`: [{ pts, width, profile }],
 * `profile(x, z)` the road's height at that point. Returns a new relief, or the same if nothing is cut. PURE.
 */
export function cutUnderRoads(r, roads, margin = 0.5, below = 0.1, fondu = 3){
  if (!reliefValide(r) || !Array.isArray(roads) || !roads.length) return r;
  let h = null;
  // A point's distance to the nearest road and that road's height there, for the verges (below).
  const verge = new Map(), cut = new Set();
  for (const { pts, width, profile } of roads) {
    if (!Array.isArray(pts) || pts.length < 2 || typeof profile !== 'function' || !(width > 0)) continue;
    // Plus one and a half cells: the relief between grid points is interpolated, so a road edge is under a
    // triangle whose corners stand up to a diagonal away; each one has to come down.
    const reach = width / 2 + margin + r.pas * 1.5, seen = new Set();
    // Beyond, a VERGE `fondu` metres wide (asked by Durzo on 17 Nov. 2026: a trench one cell wide along the roads,
    // its walls in large facets): the ground eased towards the road's height.
    const far = reach + fondu;
    for (let s = 0; s + 1 < pts.length; s++) {
      const a = pts[s], b = pts[s + 1], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
      const i0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - far - r.x0) / r.pas)), i1 = Math.min(r.nx - 1, Math.ceil((Math.max(a.x, b.x) + far - r.x0) / r.pas));
      const j0 = Math.max(0, Math.floor((Math.min(a.z, b.z) - far - r.z0) / r.pas)), j1 = Math.min(r.nz - 1, Math.ceil((Math.max(a.z, b.z) + far - r.z0) / r.pas));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const k = j * r.nx + i;
        if (seen.has(k)) continue;
        const x = r.x0 + i * r.pas, z = r.z0 + j * r.pas;
        const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l2)) : 0;
        const d = Math.hypot(x - (a.x + t * dx), z - (a.z + t * dz));
        if (d > far) continue;
        if (d > reach) {
          if (cut.has(k)) continue;
          const e = (d - reach) / fondu, prev = verge.get(k);
          if (!prev || e < prev.e) verge.set(k, { e, v: profile(x, z) - below });
          continue;
        }
        seen.add(k); cut.add(k);
        verge.delete(k);
        const v = profile(x, z) - below;
        const cur = (h || r.h)[k] || 0;
        if (v < cur) { if (!h) h = r.h.slice(); h[k] = v; }
      }
    }
  }
  // The verges: each point eased from the road's height (at the cut's edge) to its own (at `fondu` metres), down
  // where it stood above the road, up by at most RISE where it lay below (a low bank, never an embankment across a
  // valley). Never into a road's own cut (those points left the map above).
  const RISE = 0.6;
  for (const [k, { e, v }] of verge) {
    const cur = (h || r.h)[k] || 0, s = e * e * (3 - 2 * e);
    let target = v + (cur - v) * s;
    if (target > cur) target = Math.min(target, cur + RISE * (1 - s));
    if (Math.abs(target - cur) > 1e-4) { if (!h) h = r.h.slice(); h[k] = Math.round(target * 1000) / 1000; }
  }
  return h ? { ...r, h } : r;
}

/**
 * #462c-2 : le relief APLANI sous les bâtiments (décidé) : chaque point de la grille dans une emprise
 * (ou à moins de `marge` mètres de son bord) prend la hauteur `base` de ce bâtiment. `emprises` :
 * [{ polys: [[{x, z}…]…], base }]. Rend un relief neuf, ou le même s'il n'y a rien à aplanir. PUR.
 */
export function aplanirSousLesEmprises(r, emprises, marge = 0.6){
  if (!reliefValide(r) || !emprises || !emprises.length) return r;
  const h = r.h.slice();
  const dedans = (p, q) => {
    let d = false;
    for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
      if ((q[i].z > p.z) !== (q[j].z > p.z) && p.x < (q[j].x - q[i].x) * (p.z - q[i].z) / (q[j].z - q[i].z) + q[i].x) d = !d;
    }
    return d;
  };
  const pres = (p, q) => {
    for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
      const a = q[j], b = q[i], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l2)) : 0;
      if (Math.hypot(p.x - (a.x + t * dx), p.z - (a.z + t * dz)) <= marge) return true;
    }
    return false;
  };
  for (const { polys, base } of emprises) {
    const pts = polys.flat();
    if (!pts.length || !fini(base)) continue;
    const xs = pts.map(p => p.x), zs = pts.map(p => p.z);
    const i0 = Math.max(0, Math.floor((Math.min(...xs) - marge - r.x0) / r.pas)), i1 = Math.min(r.nx - 1, Math.ceil((Math.max(...xs) + marge - r.x0) / r.pas));
    const j0 = Math.max(0, Math.floor((Math.min(...zs) - marge - r.z0) / r.pas)), j1 = Math.min(r.nz - 1, Math.ceil((Math.max(...zs) + marge - r.z0) / r.pas));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const p = { x: r.x0 + i * r.pas, z: r.z0 + j * r.pas };
      if (polys.some(q => dedans(p, q) || pres(p, q))) h[j * r.nx + i] = base;
    }
  }
  return { ...r, h };
}

// ── #462d : l'eau ─────────────────────────────────────────────────────────────────────────────

/** La profondeur du lit d'une rivière (mètres) et l'eau qui y coule (sous le bord), par défaut. */
export const PROFONDEUR_RIVIERE = 1.2;
export const EAU_SOUS_LA_BERGE = 0.35;
/** Le niveau d'un lac ou d'une mer, par défaut (mètres, par rapport au Sol). */
// Juste AU-DESSUS du Sol (signalé : une Zone passée à la texture Eau ne se voyait pas, sa nappe à
// −0,3 m passant sous le Sol plat). Creusée plus bas, l'eau remplit ; plus haut, le sol la cache.
export const NIVEAU_EAU_PAR_DEFAUT = 0.02;
/** La pente des berges, au-delà du lit (mètres). */
const BERGE = 1.5;

function distanceAuTrait(p, pts){
  let d = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l2)) : 0;
    d = Math.min(d, Math.hypot(p.x - (a.x + t * dx), p.z - (a.z + t * dz)));
  }
  return d;
}

/** Le creux d'un lit de rivière à la distance d de son axe : plein au milieu, nul au haut de la berge. */
export function creuxDuLit(d, largeur, profondeur){
  const demi = largeur / 2;
  if (d <= demi) return profondeur * (1 - 0.5 * (d / demi) * (d / demi));
  if (d < demi + BERGE) { const t = (d - demi) / BERGE; return profondeur * 0.5 * (1 - t) * (1 - t); }
  return 0;
}

/**
 * Le relief CREUSÉ par les rivières (#462d) : `rivieres` = [{ pts, largeur, profondeur }]. La grille
 * est créée ou agrandie au besoin (une Scène plate reçoit son relief à cet endroit). PUR.
 */
export function creuserLesRivieres(r, rivieres){
  const liste = (rivieres || []).filter(v => Array.isArray(v.pts) && v.pts.length >= 2 && v.largeur > 0 && v.profondeur > 0);
  if (!liste.length) return r;
  let g = r;
  for (const v of liste) {
    const m = v.largeur / 2 + BERGE + 1;
    const xs = v.pts.map(p => p.x), zs = v.pts.map(p => p.z);
    g = etendreLeRelief(g, Math.min(...xs) - m, Math.min(...zs) - m, Math.max(...xs) + m, Math.max(...zs) + m);
  }
  const h = g.h.slice();
  for (const v of liste) {
    const m = v.largeur / 2 + BERGE;
    const xs = v.pts.map(p => p.x), zs = v.pts.map(p => p.z);
    const i0 = Math.max(1, Math.floor((Math.min(...xs) - m - g.x0) / g.pas)), i1 = Math.min(g.nx - 2, Math.ceil((Math.max(...xs) + m - g.x0) / g.pas));
    const j0 = Math.max(1, Math.floor((Math.min(...zs) - m - g.z0) / g.pas)), j1 = Math.min(g.nz - 2, Math.ceil((Math.max(...zs) + m - g.z0) / g.pas));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * g.nx + i;
      const c = creuxDuLit(distanceAuTrait({ x: g.x0 + i * g.pas, z: g.z0 + j * g.pas }, v.pts), v.largeur, v.profondeur);
      if (c > 0) h[k] = Math.min(h[k], g.h[k] - c);
    }
  }
  return { ...g, h };
}

/**
 * Demandé (3 novembre 2026) : une Zone RELÈVE ou CREUSE le terrain sous elle (`hauteurZone`, mètres).
 * `zones` = [{ x0, z0, x1, z1, dedans(p) → bool, delta }] : chaque point de la grille dans la Zone
 * monte de `delta` (la grille est créée ou agrandie au besoin ; le pas d'un mètre fait la pente du
 * bord). PUR (le prédicat `dedans` est fourni par l'appelant).
 */
export function releverLesZones(r, zones){
  // `delta` est un nombre (une hauteur), ou `deltaEn(p)` une fonction (une PENTE, cf. hauteurDeLaZone).
  const liste = (zones || []).filter(z => z && typeof z.dedans === 'function'
    && (typeof z.deltaEn === 'function' || (fini(z.delta) && z.delta !== 0)));
  if (!liste.length) return r;
  let g = r;
  for (const z of liste) { const f = z.plusProche ? (z.fondu || 0) : 0; g = etendreLeRelief(g, z.x0 - f, z.z0 - f, z.x1 + f, z.z1 + f); }
  const h = g.h.slice();
  for (const z of liste) {
    // Demandé : des BORDS DOUX. Autour de la Zone, sur une bande de `fondu` mètres, la hauteur rejoint
    // le terrain en douceur (celle du point de la Zone le plus proche, atténuée) ; sans `plusProche`,
    // le bord reste net (une pente d'un pas de grille).
    const f = z.plusProche ? (z.fondu || 0) : 0;
    const i0 = Math.max(1, Math.floor((z.x0 - f - g.x0) / g.pas)), i1 = Math.min(g.nx - 2, Math.ceil((z.x1 + f - g.x0) / g.pas));
    const j0 = Math.max(1, Math.floor((z.z0 - f - g.z0) / g.pas)), j1 = Math.min(g.nz - 2, Math.ceil((z.z1 + f - g.z0) / g.pas));
    const delta = (p) => (z.deltaEn ? z.deltaEn(p) : z.delta);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const p = { x: g.x0 + i * g.pas, z: g.z0 + j * g.pas };
      if (z.dedans(p)) { h[j * g.nx + i] += delta(p); continue; }
      if (!f) continue;
      const q = z.plusProche(p, f);
      if (!q) continue;
      const t = 1 - Math.hypot(p.x - q.x, p.z - q.z) / f;
      if (t > 0) h[j * g.nx + i] += delta(q) * t * t * (3 - 2 * t);   // smoothstep
    }
  }
  return { ...g, h };
}

/** The band of a relief brought down to 0 at its sides (m): its `raccord`; a real place's saved without it, the default; else 0. */
function bandeDeRaccord(r){
  if (!reliefValide(r)) return 0;
  if (fini(r.raccord)) return r.raccord;
  return fini(r.altitude) ? RACCORD_DU_RELIEF : 0;
}
/** Whether (x, z) is off the grid or within `bande` metres of one of its sides. */
function dansLeRaccord(r, p, bande){
  const x1 = r.x0 + (r.nx - 1) * r.pas, z1 = r.z0 + (r.nz - 1) * r.pas;
  return Math.min(p.x - r.x0, x1 - p.x, p.z - r.z0, z1 - p.z) < bande;
}

/**
 * Demandé (3 novembre 2026) : une route ou un chemin qui traverse un CREUX ne s'y enfonce pas, il le
 * franchit. Le profil d'une ligne (ses points redécoupés) est « rempli » comme de l'eau : chaque point
 * monte au moins jusqu'au plus bas des deux plus hauts qui l'encadrent (avant et après lui). Une ligne
 * qui descend sans remonter descend toujours ; une bosse se suit toujours. Rend une fonction (x, z) →
 * hauteur, qui lit le profil au point de la ligne le plus proche. PUR.
 */
export function profilFranchissant(r, pts){
  if (!Array.isArray(pts) || pts.length < 2) return (x, z) => hauteurDuRelief(r, x, z);
  const h = pts.map(p => hauteurDuRelief(r, p.x, p.z));
  // ⚠️ THE EDGES OF A REAL PLACE'S RELIEF HOLD NOTHING UP (reported by Durzo, 17 Nov. 2026: paths floating 20 m
  // over a valley of Fontainebleau). Its heights are brought to 0 along each side (`raccord`, reliefDepuisAltitudes)
  // and are 0 beyond the grid: a path reaching the Scene's edge read there a « bank » as high as the flat Ground and
  // bridged the whole valley to it. A point in that band, or off the grid, is never a bank (it keeps its own height).
  const bande = bandeDeRaccord(r);
  const appui = h.map((v, i) => (bande > 0 && dansLeRaccord(r, pts[i], bande) ? -Infinity : v));
  const avant = [], apres = [];
  let m = -Infinity;
  for (let i = 0; i < h.length; i++) { m = Math.max(m, appui[i]); avant[i] = m; }
  m = -Infinity;
  for (let i = h.length - 1; i >= 0; i--) { m = Math.max(m, appui[i]); apres[i] = m; }
  const f = h.map((v, i) => Math.max(v, Math.min(avant[i], apres[i])));
  // Les segments rangés par cases de `CASE` mètres : un sommet ne cherche son segment le plus proche que
  // dans les cases voisines (chercher dans tous coûtait des dizaines de millisecondes par route).
  const CASE = 2, seaux = new Map(), cle = (i, j) => i * 100003 + j;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1];
    for (let ci = Math.floor(Math.min(a.x, b.x) / CASE); ci <= Math.floor(Math.max(a.x, b.x) / CASE); ci++) {
      for (let cj = Math.floor(Math.min(a.z, b.z) / CASE); cj <= Math.floor(Math.max(a.z, b.z) / CASE); cj++) {
        const k = cle(ci, cj); if (!seaux.has(k)) seaux.set(k, []); seaux.get(k).push(i);
      }
    }
  }
  const essayer = (x, z, indices, etat) => {
    for (const i of indices) {
      const a = pts[i], b = pts[i + 1], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l2)) : 0;
      const d = Math.hypot(x - (a.x + t * dx), z - (a.z + t * dz));
      if (d < etat.d) { etat.d = d; etat.v = f[i] + (f[i + 1] - f[i]) * t; }
    }
  };
  const tous = pts.slice(0, -1).map((_, i) => i);
  return (x, z) => {
    const etat = { d: Infinity, v: f[0] };
    const ci = Math.floor(x / CASE), cj = Math.floor(z / CASE);
    // Des anneaux de cases de plus en plus larges, jusqu'à trouver un segment (puis un anneau de plus,
    // pour ne pas manquer un plus proche juste derrière la frontière).
    for (let r = 0, trouve = -1; r <= 20; r++) {
      for (let di = -r; di <= r; di++) for (let dj = -r; dj <= r; dj++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
        const l = seaux.get(cle(ci + di, cj + dj)); if (l) essayer(x, z, l, etat);
      }
      if (etat.d < Infinity && trouve < 0) trouve = r;
      if (trouve >= 0 && r >= trouve + 1) return etat.v;
    }
    if (etat.d === Infinity) essayer(x, z, tous, etat);
    return etat.v;
  };
}

/**
 * UN CHEMIN PASSE SOUS LA ROUTE QU'IL CROISE OU LONGE (signalé par Durzo le 16 nov. 2026 : des tracés coupés au milieu,
 * place de la Bastille). Chaque ligne lit sa hauteur sur SA ligne centrale : un chemin parallèle à une route, décalé de
 * quelques mètres sur une pente, lisait 0,31 m là où la route lisait 0,73 m ; les deux rubans se croisaient en 3D et la
 * coupure suivait leur intersection, au milieu de la route. Ici, dans l'emprise d'une route (sa demi-largeur, plus
 * `marge` : un sommet de chemin juste hors du bord, relié à un sommet dedans, ferait pointer son triangle au-dessus ;
 * le ruban d'un chemin a pour cela des sommets tous les 50 cm en travers),
 * le chemin est ramené SOUS la route de `sous` : la route, opaque, le couvre jusqu'à son bord. `routes` :
 * [{ pts, demi, profil }]. Rend (x, z) → hauteur. PUR.
 */
export function hauteurSousLesRoutes(profil, routes, { marge = 0.5, sous = 0.08 } = {}){
  if (!Array.isArray(routes) || !routes.length) return profil;
  const loin = (r, x, z) => {
    let d = Infinity;
    for (let i = 0; i + 1 < r.pts.length; i++) {
      const a = r.pts[i], b = r.pts[i + 1], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l2)) : 0;
      d = Math.min(d, Math.hypot(x - (a.x + t * dx), z - (a.z + t * dz)));
    }
    return d;
  };
  return (x, z) => {
    let h = profil(x, z);
    for (const r of routes) if (loin(r, x, z) <= r.demi + marge) h = Math.min(h, r.profil(x, z) - sous);
    return h;
  };
}

/**
 * A TRACK PASSES OVER THE ROADS IT CROSSES: a tram line runs through a street, its rails and its strip on top.
 * Each line reads its height on its own centre line, so where a road bridges a hollow the track crosses, the road
 * stood above it and cut it (seen on an imported tram line). Within a road's footprint (its half width, plus
 * `marge`) the track is never lower than the road, and it comes back to its own height over `rampe` metres beyond. `routes`: [{ pts, demi, profil }]. Returns (x, z) → height. PURE.
 */
export function hauteurSurLesRoutes(profil, routes, { marge = 0.5, rampe = 4 } = {}){
  if (!Array.isArray(routes) || !routes.length) return profil;
  const loin = (r, x, z) => {
    let d = Infinity;
    for (let i = 0; i + 1 < r.pts.length; i++) {
      const a = r.pts[i], b = r.pts[i + 1], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l2)) : 0;
      d = Math.min(d, Math.hypot(x - (a.x + t * dx), z - (a.z + t * dz)));
    }
    return d;
  };
  return (x, z) => {
    let h = profil(x, z);
    const own = h;
    for (const r of routes) {
      // Full within the road, then eased back to its own height over `rampe` metres: no step at the road's edge.
      const d = loin(r, x, z) - r.demi - marge;
      if (d >= rampe) continue;
      const t = d <= 0 ? 1 : 1 - d / rampe;
      h = Math.max(h, own + (r.profil(x, z) - own) * t);
    }
    return h;
  };
}

/**
 * Demandé (3 novembre 2026) : la PENTE d'une Zone. Sa hauteur en un point : `hauteur` (au centre), plus
 * la pente `penteDeg` (degrés) le long du sens `sensDeg` (degrés : 0 vers la droite du plan, 90 vers le
 * bas), tourné avec la Zone (`rotY`). Le centre garde sa hauteur ; un côté monte, l'autre descend. PUR.
 */
export function hauteurDeLaZone({ hauteur = 0, penteDeg = 0, sensDeg = 0, rotY = 0, cx = 0, cz = 0 }, p){
  if (!penteDeg) return hauteur;
  const a = sensDeg * Math.PI / 180 + rotY;
  return hauteur + Math.tan(penteDeg * Math.PI / 180) * ((p.x - cx) * Math.cos(a) + (p.z - cz) * Math.sin(a));
}
