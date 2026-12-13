// Materiali presi da omgdomo.it (pagine "Tonalità Palissandro" e "Graniti, Beole, Serizzo").
// tex: texture della lastra; c: colore medio (fallback e UI); vein: verso della venatura.
export const FAMILIES = [
  { id: 'pal-white', label: 'Palissandro® White & Beige' },
  { id: 'pal-blue', label: 'Palissandro® Blue' },
  { id: 'pal-excl', label: 'Palissandro® Exclusive' },
  { id: 'granite', label: 'Graniti, Beole, Serizzo' },
];

const P = (id, name, fam, c) => ({
  id, name: `Palissandro® ${name}`, short: name, fam, c,
  tex: `assets/stones/${id}.jpg`, thumb: `assets/thumbs/${id}.webp`, kind: 'marmo', aspect: 2048 / 910,
});
const G = (id, name, type, c) => ({
  id, name: `${type} ${name}`, short: name, fam: 'granite', c, type,
  tex: `assets/stones/${id}.jpg`, thumb: `assets/thumbs/${id}.webp`, kind: type.toLowerCase(), aspect: 1, tile: true,
});

export const STONES = [
  P('palissandro-classico', 'Classico', 'pal-white', '#d6d3ce'),
  P('palissandro-bronzetto', 'Bronzetto', 'pal-white', '#aeaaac'),
  P('palissandro-bronzo-brown', 'Bronzo Brown', 'pal-white', '#9e8f81'),
  P('palissandro-oniciato', 'Oniciato', 'pal-white', '#aca397'),
  P('palissandro-bluette', 'Bluette', 'pal-blue', '#a2b1c5'),
  P('palissandro-blu-nuvolato', 'Blu Nuvolato', 'pal-blue', '#9898a0'),
  P('palissandro-fiorito', 'Fiorito', 'pal-blue', '#bcb2a8'),
  P('palissandro-blue', 'Blue', 'pal-blue', '#7b8997'),
  P('palissandro-tigrato', 'Tigrato', 'pal-excl', '#8d8178'),
  P('palissandro-bronzo', 'Bronzo', 'pal-excl', '#8992a2'),
  P('palissandro-reale', 'Reale', 'pal-excl', '#a4a6a9'),
  G('granito-eclisseo', 'Eclisseo', 'Granito', '#434247'),
  G('granito-lodrino', 'Lodrino', 'Granito', '#6e6e72'),
  G('granito-montorfano', 'Montorfano', 'Granito', '#9c9c9e'),
  G('granito-maggia', 'Maggia', 'Granito', '#92959d'),
  G('beola-argentata', 'Argentata', 'Beola', '#6c6e75'),
  G('beola-ghiandonata', 'Ghiandonata', 'Beola', '#84868b'),
  G('beola-grigia', 'Grigia', 'Beola', '#a19ea1'),
  G('beola-bianca', 'Bianca', 'Beola', '#9a9a9e'),
  G('serizzo-antigorio', 'Antigorio', 'Serizzo', '#89888c'),
  G('serizzo-formazza', 'Formazza', 'Serizzo', '#737275'),
];

export const FINISHES = [
  { id: 'lucida', name: 'Lucida', rough: 0.06, clear: 1.0, grooves: 0, note: 'Specchiante, esalta i cristalli' },
  { id: 'levigata', name: 'Levigata', rough: 0.38, clear: 0.0, grooves: 0, note: 'Opaca e morbida al tatto' },
  { id: 'spazzolata', name: 'Spazzolata', rough: 0.62, clear: 0.0, grooves: 0.35, note: 'Effetto naturale, antiscivolo' },
  { id: 'rigata', name: 'Rigata', rough: 0.45, clear: 0.3, grooves: 1, note: 'Righe incise, effetto materico' },
];

export const THICKNESS = [2, 3, 6];

export const byId = (id) => STONES.find((s) => s.id === id);
