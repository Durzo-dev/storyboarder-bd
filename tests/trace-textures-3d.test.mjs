/**
 * tests/trace-textures-3d.test.mjs, les textures des Traces (#437).
 *
 * Le GLSL du plaquage monde ne s'exécute pas sous Node ; il a été compilé et rendu dans un vrai
 * WebGL. Ce qui est tenu ici : le registre, la règle de teinte, l'insertion dans le VRAI shader de
 * three.js, le repli en aplat tant que le grain manque, et le branchement de chaque Trace.
 */
import './helpers/dom-stub.mjs';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { TRACÉ_DEFAULTS, TRACÉ_TEXTURES, grainsDesTraces3D, couleurDeTrace3D } from '../src/constants.js';
import {
  installerPlaquageMonde3D, materiauDeTrace3D, textureDeTrace3D, grainDeTracePret3D,
  GLSL_PLAQUAGE_FRAGMENT, GLSL_PLAQUAGE_TRACE, _viderTexturesDesTraces3D, libererMateriauDeTrace3D,
  GLSL_RELIEF_MONDE, GLSL_RELIEF_TRACE, reliefDeTrace3D, rugositeDeTrace3D, GLSL_RUGOSITE_MONDE, GLSL_RUGOSITE_TRACE,
} from '../src/trace-textures-3d.js';
import { _setGrain3D, _viderGrains3D } from '../src/bubble-grain.js';
import { installerTexturesUtilisateur } from '../src/textures-utilisateur.js';

const THREE = globalThis.THREE;
const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');

describe('Traces : le registre des textures', () => {
  test('⚠️ CHAQUE TRACE A SA TEXTURE, SAUF LE TERRAIN QUI EMPRUNTE CELLES DU SOL, ET LA RIVIÈRE (DE L\'EAU)', () => {
    // #462d : la rivière n'a pas de texture, c'est la matière d'eau qui la dessine.
    // Une voie (rails.js) non plus : son lit emprunte le grain du chemin ou de la route, selon son style.
    // Un escalier (stairs.js) non plus : ses marches ont la couleur du Tracé, sans texture.
    const attendus = Object.keys(TRACÉ_DEFAULTS).filter(t => t !== 'terrain' && t !== 'riviere' && t !== 'rails' && t !== 'escalier').sort();
    assert.deepEqual(Object.keys(TRACÉ_TEXTURES).sort(), attendus);
    assert.equal(couleurDeTrace3D('terrain', '#123456'), null);
  });

  test('⚠️ CHAQUE GRAIN DÉCLARÉ EST LIVRÉ', () => {
    // Un grain absent laisserait la Trace en aplat, sans un mot : le préchargement l'avertirait
    // dans la console, que personne ne lit.
    for (const g of grainsDesTraces3D()) {
      assert.ok(existsSync(join(RACINE, 'assets', 'textures', g + '.png')), `${g}.png manque`);
    }
    assert.equal(grainsDesTraces3D().length, 7, 'the pavement borrows the Ground\'s concrete grain');
  });

  test('les tuiles ont une taille réelle, et celle du muret garde le 2:1 de sa source', () => {
    for (const [t, def] of Object.entries(TRACÉ_TEXTURES)) {
      assert.ok(def.tuile[0] > 0 && def.tuile[1] > 0, t);
      assert.match(def.teinte, /^#[0-9A-Fa-f]{6}$/, t);
    }
    const [l, h] = TRACÉ_TEXTURES.muret.tuile;
    assert.equal(l / h, 2, 'le cuiseur a étiré la source 2048 × 1024 au carré : la tuile doit la rendre');
  });
});

describe('Traces : la couleur de la fiche', () => {
  test('⚠️ LA COULEUR PAR DÉFAUT AFFICHE LA TEXTURE AU NATUREL', () => {
    for (const [t, def] of Object.entries(TRACÉ_TEXTURES)) {
      assert.equal(couleurDeTrace3D(t, TRACÉ_DEFAULTS[t].color), def.teinte, t);
      assert.equal(couleurDeTrace3D(t, TRACÉ_DEFAULTS[t].color.toLowerCase()), def.teinte, `${t}, casse`);
      assert.equal(couleurDeTrace3D(t, undefined), def.teinte, `${t}, sans couleur`);
      assert.equal(couleurDeTrace3D(t, ''), def.teinte, `${t}, vide`);
    }
  });

  test('toute autre couleur teinte la texture', () => {
    assert.equal(couleurDeTrace3D('cloture', '#FFFFFF'), '#FFFFFF');
    assert.equal(couleurDeTrace3D('haie', '#1E3A1E'), '#1E3A1E');
  });
});

describe('Traces : le matériau', () => {
  test('⚠️ TANT QUE LE GRAIN MANQUE, LA TRACE GARDE SON APLAT', () => {
    _viderGrains3D(); _viderTexturesDesTraces3D();
    assert.equal(grainDeTracePret3D('route'), false);
    assert.equal(textureDeTrace3D('route', '#888888'), null);
    const m = materiauDeTrace3D('route', '#888888', { couleurAplat: '#888888', roughness: 0.85 });
    assert.equal(m.map, null);
    assert.equal(m.color.getHex(), 0x888888);
    assert.equal(m.roughness, 0.85);
  });

  test('avec son grain, la Trace est texturée et plaquée en monde', () => {
    _viderGrains3D(); _viderTexturesDesTraces3D();
    _setGrain3D('cloture.couleur', { width: 4, height: 4 });
    assert.equal(grainDeTracePret3D('cloture'), true);
    const m = materiauDeTrace3D('cloture', '#7A5230', { couleurAplat: '#7A5230', ombre: 0.7 });
    assert.ok(m.map, 'pas de texture');
    assert.equal(m.color.r, 0.7, 'l’ombre d’une couche multiplie la texture');
    assert.equal(m.customProgramCacheKey(), 'trace-plaquage-1-monde');
    // Même grain, même couleur : une seule texture.
    assert.equal(textureDeTrace3D('cloture', '#7A5230'), textureDeTrace3D('cloture', '#7A5230'));
    assert.notEqual(textureDeTrace3D('cloture', '#7A5230'), textureDeTrace3D('cloture', '#FFFFFF'));
    _viderGrains3D(); _viderTexturesDesTraces3D();
  });
});

describe('Traces : le plaquage s’insère dans le VRAI shader de three.js', () => {
  const installe = (tuile = [2.4, 1.2]) => {
    const m = new THREE.MeshStandardMaterial();
    installerPlaquageMonde3D(m, tuile);
    const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader,
      fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    m.onBeforeCompile(shader);
    return { m, shader };
  };

  test('⚠️ LES ANCRES EXISTENT ET CHAQUE INSERTION A LIEU', () => {
    const v = THREE.ShaderLib.standard.vertexShader, f = THREE.ShaderLib.standard.fragmentShader;
    for (const a of ['#include <common>', '#include <begin_vertex>']) assert.equal(v.split(a).length, 2, a);
    for (const a of ['#include <map_pars_fragment>', '#include <map_fragment>']) assert.equal(f.split(a).length, 2, a);
    const { shader } = installe();
    assert.ok(shader.vertexShader.includes('vTraceMonde = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;'));
    assert.ok(shader.vertexShader.includes('vTraceNormale = mat3( modelMatrix ) * objectNormal;'));
    assert.ok(shader.fragmentShader.includes('traceEchantillon'));
    assert.ok(!shader.fragmentShader.includes('#include <map_fragment>'), 'l’échantillonnage d’origine est resté');
    // `objectNormal` est déclaré AVANT `begin_vertex` : sinon le sommet ne compilerait pas.
    assert.ok(v.indexOf('#include <beginnormal_vertex>') < v.indexOf('#include <begin_vertex>'));
  });

  test('la tuile atteint le shader, largeur et hauteur', () => {
    const { shader } = installe([2.4, 1.2]);
    assert.equal(shader.uniforms.uTuile.value.x, 2.4);
    assert.equal(shader.uniforms.uTuile.value.y, 1.2);
  });

  test('⚠️ UNE FACE VERTICALE SE LIT EN (HORIZONTALE, y), UN SOL EN (x, z)', () => {
    // Le muret doit montrer ses pierres debout, et la route ne doit pas s'étirer en hauteur.
    assert.ok(GLSL_PLAQUAGE_FRAGMENT.includes('wT.x * traceEchantillon( vec2( vTraceMonde.z / uTuile.x, vTraceMonde.y / uTuile.y ) )'));
    assert.ok(GLSL_PLAQUAGE_FRAGMENT.includes('wT.z * traceEchantillon( vec2( vTraceMonde.x / uTuile.x, vTraceMonde.y / uTuile.y ) )'));
    assert.ok(GLSL_PLAQUAGE_FRAGMENT.includes('wT.y * traceSol( vec2( vTraceMonde.x / uTuile.x, vTraceMonde.z / uTuile.x ) )'), 'the ground, paved or not');
    assert.ok(GLSL_PLAQUAGE_FRAGMENT.includes('wT /= ( wT.x + wT.y + wT.z );'), 'les poids ne somment pas à 1');
  });
});

describe('Traces : le plaquage le long du tracé, pour les murs', () => {
  test('⚠️ LES MURS PORTENT (ABSCISSE, HAUTEUR) EN MÈTRES, et le shader les lit tels quels', async () => {
    const { buildTracéWallGeometry3D } = await import('../src/scene3d.js');
    // Un mur en BIAIS, de 0 à (3, 4) : 5 m de long. La projection sur les axes y dédoublait le motif.
    const geo = buildTracéWallGeometry3D([{ x: 0, z: 0 }, { x: 3, z: 4 }], 1.0, 0.2, 0, null);
    const uv = geo.attributes.uv, pos = geo.attributes.position;
    assert.equal(uv.count, pos.count, 'chaque sommet a ses coordonnées de texture');
    let maxU = 0, maxV = 0;
    for (let i = 0; i < uv.count; i++) { maxU = Math.max(maxU, uv.getX(i)); maxV = Math.max(maxV, uv.getY(i)); }
    assert.ok(Math.abs(maxU - 5) < 0.05, `u va jusqu'à ${maxU}, la longueur du mur vaut 5`);
    // Sur les faces, v est la hauteur réelle du sommet.
    for (let i = 0; i < 8; i++) assert.ok(Math.abs(uv.getY(i) - pos.getY(i)) < 1e-6, `sommet ${i}`);
    assert.ok(maxV >= 1.0 - 1e-6);
    assert.ok(GLSL_PLAQUAGE_TRACE.includes('traceEchantillon( vUv / uTuile )'));
  });

  test('les murs, la haie et la barrière demandent ce plaquage, pas la route', () => {
    const scene = readFileSync(join(RACINE, 'src', 'scene3d.js'), 'utf8');
    assert.equal(scene.split("plaquage: 'trace'").length - 1, 6, 'muret, deux couches de haie, deux de barrière, le lit de ballast des voies');
    _viderGrains3D(); _viderTexturesDesTraces3D();
    _setGrain3D('muret.couleur', { width: 4, height: 4 });
    const m = materiauDeTrace3D('muret', '#606060', { plaquage: 'trace' });
    assert.equal(m.customProgramCacheKey(), 'trace-plaquage-1-trace');
    const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    m.onBeforeCompile(shader);
    assert.ok(shader.fragmentShader.includes('traceEchantillon( vUv / uTuile )'));
    _viderGrains3D(); _viderTexturesDesTraces3D();
  });
});

describe('Traces : chaque Trace est branchée', () => {
  const scene = readFileSync(join(RACINE, 'src', 'scene3d.js'), 'utf8');

  test('⚠️ LES SIX TRACES PASSENT PAR LEUR MATÉRIAU TEXTURÉ', () => {
    for (const t of ['muret', 'cloture', 'haie', 'barriere']) {
      assert.ok(scene.includes(`materiauDeTrace3D('${t}', o.color`), t);
    }
    assert.ok(scene.includes("materiauDeTrace3D(isRoute ? 'route' : 'chemin', o.color"));
  });

  test('⚠️ L’ARRIVÉE DU GRAIN REFAIT LA TRACE ET LA CASE', () => {
    // #446d : la texture choisie entre aussi dans la signature, et c'est SON grain qu'on attend.
    // #462c-2 : la signature du relief la suit (le drapé).
    // #481b : et la vigne d'une Zone, son écorce arrivée.
    assert.ok(scene.includes('holes: _tmHoleSig, tx: o.traceTexture || null, rs: o.railStyle || null, g: grainDeTracePret3D(o.tracéType, o.traceTexture),\n      relief: signatureDuRelief(_relief), eau: [o.niveauEau, o.profondeur, o.hauteurZone, o.penteZone, o.sensPente, o.bed || null],\n      zones: _trianglesContours.par.has(o.id) ? _cleContours : (o.world && o.world.masque ? _cleZones : null),\n      vines: o.vines ? [o.vines, barkSettled(\'Vigne\'), _vineObstaclesSig3D(panelTracés3D, panel, page)] : null,\n      orchard: o.orchard ? [o.orchard, barkSettled(o.orchard.essence), _vineObstaclesSig3D(panelTracés3D, panel, page)] : null,\n      crop: o.crop ? [o.crop, _vineObstaclesSig3D(panelTracés3D, panel, page)] : null });'));
    assert.ok(scene.includes('world: o.world, tx: o.traceTexture || null, rs: o.railStyle || null, g: grainDeTracePret3D(o.tracéType, o.traceTexture),\n        v: o.vines ? [o.vines, barkSettled(\'Vigne\')] : null, or: o.orchard ? [o.orchard, barkSettled(o.orchard.essence)] : null, cr: o.crop || null, bed: o.bed || null }))'));
    const events = readFileSync(join(RACINE, 'src', 'events.js'), 'utf8');
    assert.ok(events.includes('...grainsDesTraces3D()'), 'les grains des Traces ne sont pas préchargés');
  });
});

describe('Traces : les programmes ne se recompilent pas à chaque glissé (#437c)', () => {
  test('⚠️ UN MÊME RÉGLAGE REND LE MÊME MATÉRIAU, ET IL N’EST JAMAIS LIBÉRÉ', () => {
    // Libérer le dernier matériau d'un programme libère le programme : 8,7 ms de recompilation à
    // chaque reconstruction, mesurés, au lieu de 0,7 ms de rendu.
    _viderGrains3D(); _viderTexturesDesTraces3D();
    _setGrain3D('muret.couleur', { width: 4, height: 4 });
    const opts = { couleurAplat: '#606060', plaquage: 'trace', roughness: 0.95, metalness: 0, side: THREE.DoubleSide };
    const a = materiauDeTrace3D('muret', '#606060', opts);
    const b = materiauDeTrace3D('muret', '#606060', { ...opts });
    assert.equal(a, b, 'deux reconstructions ont créé deux matériaux');
    assert.notEqual(a, materiauDeTrace3D('muret', '#FF0000', opts), 'deux couleurs partagent un matériau');
    assert.notEqual(a, materiauDeTrace3D('muret', '#606060', { ...opts, ombre: 0.7 }));
    let libere = false;
    a.addEventListener('dispose', () => { libere = true; });
    libererMateriauDeTrace3D(a);
    assert.equal(libere, false, 'le matériau partagé a été libéré');
    _viderGrains3D(); _viderTexturesDesTraces3D();
  });

  test('un aplat, lui, se libère normalement', () => {
    _viderGrains3D(); _viderTexturesDesTraces3D();
    const m = materiauDeTrace3D('route', '#888888', { couleurAplat: '#888888' });
    let libere = false;
    m.addEventListener('dispose', () => { libere = true; });
    libererMateriauDeTrace3D(m);
    assert.equal(libere, true);
  });

  test('⚠️ LES DEUX LIBÉRATIONS DE TRACES DE scene3d PASSENT PAR LA GARDE', () => {
    const scene = readFileSync(join(RACINE, 'src', 'scene3d.js'), 'utf8');
    assert.equal(scene.split('libererMateriauDeTrace3D(ch.material)').length - 1, 2);
  });
});

describe('Traces : le relief d\'une texture de « Mes textures » (#494a)', () => {
  const entree = { cle: 'polyhaven:gravel_floor', dossier: 'polyhaven-gravel_floor', nom: 'Gravel', grain: 'grain.couleur.png',
    nature: 'couleur', teinte: '#8a8070', matieres: ['gravier'], usages: ['chemin', 'muret'], dimensions: [2, 2], cartes: ['normal'] };
  const shader = (mode, relief) => {
    const m = new THREE.MeshStandardMaterial();
    installerPlaquageMonde3D(m, [2, 2], mode);
    const s = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    m.onBeforeCompile(s);
    return { m, f: s.fragmentShader, relief };
  };

  test('⚠️ SA CARTE DE NORMALES ARRIVE SUR LE MATÉRIAU, et la Trace l\'attend avant de se dessiner texturée', () => {
    _viderGrains3D(); _viderTexturesDesTraces3D();
    installerTexturesUtilisateur([entree]);
    _setGrain3D('tex:polyhaven-gravel_floor.couleur', { width: 4, height: 4 });
    assert.equal(grainDeTracePret3D('chemin', 'tex:polyhaven-gravel_floor'), false, 'drawn without it, it would stay flat');
    assert.equal(materiauDeTrace3D('chemin', null, { texture: 'tex:polyhaven-gravel_floor' }).normalMap, null);
    _setGrain3D('tex:polyhaven-gravel_floor#normal', { width: 4, height: 4 });
    assert.equal(grainDeTracePret3D('chemin', 'tex:polyhaven-gravel_floor'), true);
    const m = materiauDeTrace3D('chemin', null, { texture: 'tex:polyhaven-gravel_floor' });
    assert.equal(m.normalMap, reliefDeTrace3D('chemin', 'tex:polyhaven-gravel_floor'));
    assert.equal(m.normalScale.x, 0.8);
    assert.equal(m.extensions.derivatives, true);
    assert.equal(materiauDeTrace3D('cloture', '#7A5230').normalMap, null, 'a bundled texture has no relief');
    installerTexturesUtilisateur([]); _viderGrains3D(); _viderTexturesDesTraces3D();
  });

  test('⚠️ LE RELIEF EST LU AUX MÊMES COORDONNÉES QUE LA COULEUR, et inséré où normalMap est déclaré', () => {
    const f = THREE.ShaderLib.standard.fragmentShader;
    for (const a of ['#include <normalmap_pars_fragment>', '#include <normal_fragment_maps>', '#include <normal_fragment_begin>']) assert.equal(f.split(a).length, 2, a);
    for (const mode of ['monde', 'trace']) {
      const g = shader(mode).f, i = (x) => { const n = g.indexOf(x); assert.ok(n >= 0, x); return n; };
      assert.ok(i('#include <normalmap_pars_fragment>') < i('vec3 traceRelief('));
      assert.ok(i('#include <normal_fragment_begin>') < i('normal = '), 'faceDirection is declared there');
      assert.ok(!g.includes('#include <normal_fragment_maps>'), 'three\'s reading (through vUv) stayed');
    }
    assert.ok(GLSL_RELIEF_TRACE.includes('traceRelief( -vViewPosition, normal, vUv / uTuile, faceDirection )'));
    for (const uv of ['vec2( vTraceMonde.z / uTuile.x, vTraceMonde.y / uTuile.y )', 'vec2( vTraceMonde.x / uTuile.x, vTraceMonde.y / uTuile.y )',
      'vec2( vTraceMonde.x / uTuile.x, vTraceMonde.z / uTuile.x )']) {
      assert.ok(GLSL_RELIEF_MONDE.includes(uv) && GLSL_PLAQUAGE_FRAGMENT.includes(uv), uv);
    }
  });

  test('⚠️ AU SOL, UNE TEXTURE SANS MOTIF RÉGULIER EST PAVÉE (la même fissure ne revient pas tous les 3 m), couleur et relief', () => {
    _viderGrains3D(); _viderTexturesDesTraces3D();
    const asphalte = { ...entree, dossier: 'polyhaven-asphalt_02', matieres: ['asphalte'], usages: ['route', 'muret'], dimensions: [3, 3] };
    const paves = { ...entree, dossier: 'polyhaven-cobblestone_floor_08', matieres: ['paves'], usages: ['route'] };
    installerTexturesUtilisateur([asphalte, paves]);
    for (const d of ['polyhaven-asphalt_02', 'polyhaven-cobblestone_floor_08']) {
      _setGrain3D(`tex:${d}.couleur`, { width: 4, height: 4 }); _setGrain3D(`tex:${d}#normal`, { width: 4, height: 4 });
    }
    const pave = (type, tex, plaquage) => materiauDeTrace3D(type, null, { texture: tex, plaquage }).userData.uPavage.value;
    assert.equal(pave('route', 'tex:polyhaven-asphalt_02'), 1, 'asphalt on a road: paved');
    assert.equal(pave('route', 'tex:polyhaven-cobblestone_floor_08'), 0, 'cobbles: a regular pattern, cut at every cell');
    assert.equal(pave('muret', 'tex:polyhaven-asphalt_02', 'trace'), 0, 'along a wall: not the ground');
    const g = shader('monde').f, i = (x) => { const n = g.indexOf(x); assert.ok(n >= 0, x); return n; };
    assert.ok(i('vec4 pavageMap(') < i('vec4 traceSol('), 'traceSol reads pavageMap');
    assert.ok(i('#include <normalmap_pars_fragment>') < i('vec3 pavageNormale(') && i('vec3 pavageNormale(') < i('vec3 traceReliefSol('));
    assert.ok(GLSL_RELIEF_MONDE.includes('wR.y * traceReliefSol('), 'the relief in the same cells as the colour');
    // Its cells turn too (a photographed albedo: no light baked in), defined before the paving's code; not a grey grain.
    const m = materiauDeTrace3D('route', null, { texture: 'tex:polyhaven-asphalt_02' });
    assert.equal(m.customProgramCacheKey(), 'trace-plaquage-1-monde-tourne');
    const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    m.onBeforeCompile(sh);
    assert.ok(sh.fragmentShader.indexOf('#define PAVAGE_PART_ROTATION 1.0') < sh.fragmentShader.indexOf('#ifndef PAVAGE_PART_ROTATION'));
    installerTexturesUtilisateur([{ ...asphalte, nature: 'gris' }]);
    _viderTexturesDesTraces3D(); _setGrain3D('tex:polyhaven-asphalt_02', { width: 4, height: 4 });
    assert.equal(materiauDeTrace3D('route', null, { texture: 'tex:polyhaven-asphalt_02' }).customProgramCacheKey(), 'trace-plaquage-1-monde',
      'a grey grain carries baked light: turned, it would be lit from everywhere');
    installerTexturesUtilisateur([]); _viderGrains3D(); _viderTexturesDesTraces3D();
  });

  test('⚠️ SA RUGOSITÉ ET SON OCCLUSION (#494a) : attendues avant de dessiner, lues aux coordonnées de la couleur', () => {
    _viderGrains3D(); _viderTexturesDesTraces3D();
    const e = { ...entree, dossier: 'polyhaven-asphalt_04', matieres: ['asphalte'], usages: ['route'], cartes: ['normal', 'ao', 'rugosite'] };
    installerTexturesUtilisateur([e]);
    _setGrain3D('tex:polyhaven-asphalt_04.couleur', { width: 4, height: 4 }); _setGrain3D('tex:polyhaven-asphalt_04#normal', { width: 4, height: 4 });
    assert.equal(grainDeTracePret3D('route', 'tex:polyhaven-asphalt_04'), false, 'its occlusion and roughness are awaited too');
    _setGrain3D('tex:polyhaven-asphalt_04#ao', { width: 4, height: 4 }); _setGrain3D('tex:polyhaven-asphalt_04#rugosite', { width: 4, height: 4 });
    assert.equal(grainDeTracePret3D('route', 'tex:polyhaven-asphalt_04'), true);
    const m = materiauDeTrace3D('route', null, { texture: 'tex:polyhaven-asphalt_04', roughness: 0.85 });
    assert.equal(m.roughnessMap, rugositeDeTrace3D('route', 'tex:polyhaven-asphalt_04'));
    assert.equal(m.roughness, 1, 'the map gives it');
    for (const mode of ['monde', 'trace']) {
      const g = shader(mode).f;
      assert.ok(!g.includes('#include <roughnessmap_fragment>'), 'three\'s reading (through vUv) stayed');
    }
    assert.ok(GLSL_RUGOSITE_TRACE.includes('texture2D( roughnessMap, vUv / uTuile )'));
    for (const uv of ['vec2( vTraceMonde.z / uTuile.x, vTraceMonde.y / uTuile.y )', 'vec2( vTraceMonde.x / uTuile.x, vTraceMonde.y / uTuile.y )']) {
      assert.ok(GLSL_RUGOSITE_MONDE.includes(uv), uv);
    }
    assert.ok(GLSL_RUGOSITE_MONDE.includes('pavageMelange( roughnessMap, uvG )'), 'on the ground, in the colour\'s cells');
    installerTexturesUtilisateur([]); _viderGrains3D(); _viderTexturesDesTraces3D();
  });
});

