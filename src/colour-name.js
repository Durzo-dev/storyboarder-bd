/**
 * @file colour-name.js
 * THE NAME OF A COLOUR, for a sentence a person reads (the labels of the AI's changes): « black », « pale grey »,
 * « noires ». A colour written #rrggbb is a code; nobody reads one.
 */

const COLOURS = {
  black: ['black', 'noir', 'noire'], white: ['white', 'blanc', 'blanche'], grey: ['grey', 'gris', 'grise'], red: ['red', 'rouge', 'rouge'],
  orange: ['orange', 'orange', 'orange'], yellow: ['yellow', 'jaune', 'jaune'], green: ['green', 'vert', 'verte'], turquoise: ['turquoise', 'turquoise', 'turquoise'],
  blue: ['blue', 'bleu', 'bleue'], purple: ['purple', 'violet', 'violette'], pink: ['pink', 'rose', 'rose'], brown: ['brown', 'brun', 'brune'], beige: ['beige', 'beige', 'beige'],
};
/** The name of a colour written #rrggbb, for a label: « black », « pale grey », « noires » (agreeing with a plural feminine noun). */
export function colourName(hexColour, lang, { fem = false, n = 2 } = {}){
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hexColour || '');
  if (!m) return String(hexColour);
  const [r, g, b] = [1, 2, 3].map(i => parseInt(m[i], 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d) h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  let key;
  if (l < 0.18) key = 'black';
  else if (l > 0.93) key = 'white';
  else if (s < 0.1) key = 'grey';
  else if (h < 15 || h >= 345) key = l < 0.35 ? 'brown' : 'red';
  else if (h < 35) key = (l < 0.4 || (s < 0.4 && l < 0.5)) ? 'brown' : (s < 0.45 && l > 0.6) ? 'beige' : 'orange';
  else if (h < 70) key = (s < 0.45 && l > 0.6) ? 'beige' : l < 0.35 ? 'brown' : 'yellow';
  else if (h < 165) key = 'green';
  else if (h < 200) key = 'turquoise';
  else if (h < 255) key = 'blue';
  else if (h < 290) key = 'purple';
  else key = 'pink';
  const [en, frm, frf] = COLOURS[key];
  const shade = key === 'black' || key === 'white' ? 0 : l > 0.75 ? 1 : l < 0.28 ? -1 : 0;
  if (lang === 'fr') {
    const base = shade ? frm : (fem ? frf : frm);
    if (shade) return `${base} ${shade > 0 ? 'clair' : 'foncé'}`;
    return `${base}${n === 1 || /[sx]$/.test(base) ? '' : 's'}`;
  }
  return shade ? `${shade > 0 ? 'pale' : 'dark'} ${en}` : en;
}
