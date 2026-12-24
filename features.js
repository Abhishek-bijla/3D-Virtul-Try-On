// Every feature of a face that can be changed by hand, on top of the face from the photos.
// A value runs from -1 to 1. At 0 the feature is as it was, so the person can always go back to their own face.

const both = (...names) => names.map((n) => (Array.isArray(n) ? n : [n, 1]));
// key: [part, label, shapes for more, shapes for less, how much of them the ends of the slider use].
// A # stands for the left and the right side of the face.
const F = (part, label, more, less, most = 1, least = most) => ({ part, label, more: both(...more).map(([n, k]) => [n, k * most]), less: both(...less).map(([n, k]) => [n, k * least]), paired: [...more, ...less].some((n) => `${n}`.includes('#')) });

const FACE = 'Face shape', BROW = 'Forehead and brows', EYES = 'Eyes', NOSE = 'Nose', CHEEKS = 'Cheeks', LIPS = 'Lips', JAW = 'Chin and jaw', EARS = 'Ears';
export const PARTS = [FACE, BROW, EYES, NOSE, CHEEKS, LIPS, JAW, EARS];

export const FEATURES = {
  face_width: F(FACE, 'Width', ['head-scale-horiz-incr'], ['head-scale-horiz-decr'], 0.7),
  face_length: F(FACE, 'Length', ['head-scale-vert-incr'], ['head-scale-vert-decr'], 0.7),
  face_full: F(FACE, 'Fullness', ['head-fat-incr'], ['head-fat-decr'], 0.8),
  face_depth: F(FACE, 'Depth of the head', ['head-scale-depth-incr'], ['head-scale-depth-decr']),

  brow_tall: F(BROW, 'Forehead height', ['forehead-scale-vert-incr'], ['forehead-scale-vert-decr']),
  brow_round: F(BROW, 'Forehead curve', ['forehead-nubian-incr'], ['forehead-nubian-decr']),
  brow_temple: F(BROW, 'Temples', ['forehead-temple-incr'], ['forehead-temple-decr'], 0.7),
  brow_high: F(BROW, 'Brow height', ['eyebrows-trans-up'], ['eyebrows-trans-down']),
  brow_angle: F(BROW, 'Brow angle', ['eyebrows-angle-up'], ['eyebrows-angle-down'], 0.8, 0.4),
  brow_ridge: F(BROW, 'Brow ridge', ['eyebrows-trans-forward'], ['eyebrows-trans-backward'], 0.35, 0.8),

  eye_size: F(EYES, 'Size', ['#-eye-scale-incr'], ['#-eye-scale-decr'], 0.8),
  eye_open: F(EYES, 'Openness', [['#-eye-height1-incr', 0.6], '#-eye-height2-incr', ['#-eye-height3-incr', 0.6]], [['#-eye-height1-decr', 0.6], '#-eye-height2-decr', ['#-eye-height3-decr', 0.6]], 0.5, 0.6),
  eye_apart: F(EYES, 'Distance apart', ['#-eye-trans-out'], ['#-eye-trans-in']),
  eye_high: F(EYES, 'Height', ['#-eye-trans-up', ['eyebrows-trans-up', 0.5]], ['#-eye-trans-down', ['eyebrows-trans-down', 0.3]], 0.5),
  eye_tilt: F(EYES, 'Outer corners', ['#-eye-corner2-up'], ['#-eye-corner2-down']),
  eye_inner: F(EYES, 'Inner corners', ['#-eye-corner1-up'], ['#-eye-corner1-down']),
  eye_deep: F(EYES, 'Set forward', ['#-eye-push1-out', ['#-eye-push2-out', 0.6]], ['#-eye-push1-in', ['#-eye-push2-in', 0.6]]),
  eye_fold: F(EYES, 'Lid fold height', ['#-eye-eyefold-up'], ['#-eye-eyefold-down']),
  eye_hood: F(EYES, 'Lid fullness', ['#-eye-eyefold-convex'], ['#-eye-eyefold-concave']),
  eye_bag: F(EYES, 'Bags below the eyes', ['#-eye-bag-incr', ['#-eye-bag-out', 0.7]], ['#-eye-bag-decr', ['#-eye-bag-in', 0.7]]),

  nose_long: F(NOSE, 'Length', ['nose-scale-vert-incr'], ['nose-scale-vert-decr'], 0.7),
  nose_wide: F(NOSE, 'Width', ['nose-scale-horiz-incr'], ['nose-scale-horiz-decr']),
  nose_out: F(NOSE, 'How far it stands out', ['nose-scale-depth-incr'], ['nose-scale-depth-decr'], 0.55, 0.6),
  nose_bridge: F(NOSE, 'Bridge width', ['nose-width1-incr', 'nose-width2-incr'], ['nose-width1-decr', 'nose-width2-decr']),
  nose_top: F(NOSE, 'Bridge height', ['nose-greek-incr'], ['nose-greek-decr']),
  nose_hump: F(NOSE, 'Bump on the bridge', ['nose-hump-incr'], ['nose-hump-decr']),
  nose_curve: F(NOSE, 'Curve of the bridge', ['nose-curve-convex'], ['nose-curve-concave']),
  nose_tip: F(NOSE, 'Tip up or down', ['nose-point-up'], ['nose-point-down'], 1, 0.45),
  nose_tipwide: F(NOSE, 'Tip width', ['nose-point-width-incr'], ['nose-point-width-decr']),
  nose_nostril: F(NOSE, 'Nostril width', ['nose-nostrils-width-incr', ['nose-width3-incr', 0.5]], ['nose-nostrils-width-decr', ['nose-width3-decr', 0.5]], 0.7),
  nose_flare: F(NOSE, 'Nostril flare', ['nose-flaring-incr'], ['nose-flaring-decr'], 0.8),
  nose_high: F(NOSE, 'Height', ['nose-trans-up'], ['nose-trans-down'], 0.7),

  cheek_bone: F(CHEEKS, 'Cheekbones', ['#-cheek-bones-incr'], ['#-cheek-bones-decr'], 0.6, 1),
  cheek_full: F(CHEEKS, 'Fullness', ['#-cheek-volume-incr'], ['#-cheek-volume-decr'], 0.65, 1),
  cheek_hollow: F(CHEEKS, 'Inner cheeks', ['#-cheek-inner-incr'], ['#-cheek-inner-decr'], 0.8),
  cheek_high: F(CHEEKS, 'Height', ['#-cheek-trans-up'], ['#-cheek-trans-down']),

  lip_wide: F(LIPS, 'Mouth width', ['mouth-scale-horiz-incr'], ['mouth-scale-horiz-decr'], 0.8),
  lip_upper: F(LIPS, 'Upper lip', ['mouth-upperlip-height-incr', ['mouth-upperlip-volume-incr', 0.8]], ['mouth-upperlip-height-decr', ['mouth-upperlip-volume-decr', 0.8]]),
  lip_lower: F(LIPS, 'Lower lip', ['mouth-lowerlip-height-incr', ['mouth-lowerlip-volume-incr', 0.8]], ['mouth-lowerlip-height-decr', ['mouth-lowerlip-volume-decr', 0.8]], 0.75, 1),
  lip_bow: F(LIPS, 'Cupid’s bow', ['mouth-cupidsbow-incr'], ['mouth-cupidsbow-decr']),
  lip_corner: F(LIPS, 'Corners', ['mouth-angles-up'], ['mouth-angles-down'], 0.7),
  lip_high: F(LIPS, 'Mouth height', ['mouth-trans-up'], ['mouth-trans-down'], 0.6),
  lip_out: F(LIPS, 'Set forward', ['mouth-trans-forward'], ['mouth-trans-backward'], 0.5),
  lip_groove: F(LIPS, 'Groove above the lip', ['mouth-philtrum-volume-decr'], ['mouth-philtrum-volume-incr']),
  lip_dimple: F(LIPS, 'Dimples', ['mouth-dimples-in'], ['mouth-dimples-out'], 0.7),
  lip_lines: F(LIPS, 'Smile lines', ['mouth-laugh-lines-in'], ['mouth-laugh-lines-out'], 0.7),

  jaw_sharp: F(JAW, 'Sharp jawline', [], []), // made in jaw.js
  jaw_wide: F(JAW, 'Jaw width', ['chin-bones-incr'], ['chin-bones-decr']),
  jaw_chin: F(JAW, 'Chin width', ['chin-width-incr'], ['chin-width-decr'], 0.8, 1),
  jaw_long: F(JAW, 'Chin length', ['chin-height-incr'], ['chin-height-decr'], 0.65),
  jaw_out: F(JAW, 'Chin forward', ['chin-prominent-incr'], ['chin-prominent-decr'], 0.8),
  jaw_bite: F(JAW, 'Lower jaw forward', ['chin-prognathism-incr'], ['chin-prognathism-decr']),
  jaw_drop: F(JAW, 'Jaw line', ['chin-jaw-drop-incr'], ['chin-jaw-drop-decr']),
  jaw_cleft: F(JAW, 'Dent in the chin', ['chin-cleft-incr'], ['chin-cleft-decr']),
  jaw_double: F(JAW, 'Under the chin', ['neck-double-incr'], ['neck-double-decr']),

  ear_size: F(EARS, 'Size', ['#-ear-scale-incr'], ['#-ear-scale-decr'], 0.8),
  ear_out: F(EARS, 'Stand out', ['#-ear-wing-incr'], ['#-ear-wing-decr'], 0.8),
  ear_lobe: F(EARS, 'Lobes', ['#-ear-lobe-incr'], ['#-ear-lobe-decr']),
  ear_high: F(EARS, 'Height', ['#-ear-trans-up'], ['#-ear-trans-down']),
  ear_long: F(EARS, 'Length', ['#-ear-scale-vert-incr'], ['#-ear-scale-vert-decr']),
};

// Outlines of a whole face, each from a little to a lot.
export const OUTLINES = { oval: ['Oval', 'head-oval'], round: ['Round', 'head-round'], square: ['Square', 'head-square'], long: ['Long', 'head-rectangular'], heart: ['Heart', 'head-invertedtriangular'], diamond: ['Diamond', 'head-diamond'], pear: ['Pear', 'head-triangular'] };

// Moves the points of the face. features: { key: value }, and key.l or key.r for one side alone.
export function shapeFace(human, points, features) {
  for (const [name, value] of Object.entries(features)) {
    if (!value) continue;
    const [key, only] = name.split('.');
    if (key === 'outline') { const o = OUTLINES[value.kind]; if (o) human.add(points, o[1], value.amount); continue; }
    const f = FEATURES[key];
    if (!f) continue;
    for (const [shape, k] of value > 0 ? f.more : f.less) for (const n of shape.includes('#') ? (only ? [only] : ['l', 'r']).map((s) => shape.replace('#', s)) : [shape]) human.add(points, n, Math.abs(value) * k);
  }
}

// Which changes reach the scalp or the ears, so that the hair has to grow again.
export const underHair = (key) => /^(face|outline|brow_(tall|round|temple)|ear)/.test(key);
