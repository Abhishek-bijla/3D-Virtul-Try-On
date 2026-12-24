// Whole looks: ready-made outfits, saved looks, a surprise, undo, and the search over every list.

// What a saved look holds. The face, the body and the skin stay those of the person.
export const LOOK_KEYS = ['hair', 'beard', 'hairColor', 'hairShape', 'hairShapeOf', 'hairLine', 'hairDye', 'beardShape', 'beardShapeOf', 'beardColor', 'glasses', 'wear', 'tint', 'jewelry', 'metal', 'gem', 'tattoos', 'pose', 'motion', 'light', 'expression', 'strength', 'gaze'];
const OWN_KEYS = ['cm', 'shape', 'sizes', 'someone', 'features', 'skinColor', 'eyeColor', 'fine', 'wind'];

export function snapshot(state, all = true) {
  const s = structuredClone(Object.fromEntries((all ? [...LOOK_KEYS, ...OWN_KEYS] : LOOK_KEYS).map((k) => [k, state[k]])));
  if (all) s.face = state.face; // never changed in place, so there is no need for a copy
  return s;
}
export const same = (a, b) => a.face === b.face && JSON.stringify({ ...a, face: 0 }) === JSON.stringify({ ...b, face: 0 });

// Steps back and forward. note() is called just before something changes.
export class History {
  constructor(max = 40) { this.max = max; this.clear(); }
  clear() { this.past = []; this.next = []; this.from = null; this.at = 0; }
  // from: the slider or color field being moved, so that one drag is one step
  note(state, from = null) {
    const now = performance.now();
    if (from && from === this.from && now - this.at < 1200) { this.at = now; return; }
    this.from = from; this.at = now;
    const s = snapshot(state), last = this.past.at(-1);
    this.next = [];
    if (last && same(last, s)) return;
    this.past.push(s);
    if (this.past.length > this.max) this.past.shift();
  }
  step(state, back) {
    const [from, to] = back ? [this.past, this.next] : [this.next, this.past], now = snapshot(state);
    this.from = null;
    let s = from.pop();
    while (s && same(s, now)) s = from.pop();
    if (s) to.push(now);
    return s ?? null;
  }
}

// name, who it suits, clothes, jewelry, metal
const L = (id, name, style, wear, jewelry = [], metal = 'gold', category = 'Everyday') => ({ id, name, style, wear, jewelry, metal, category });
const m = 'masculine', f = 'feminine';
export const OUTFITS = [
  L('m_street', 'Street style', m, ['hoodie_black', 'cargo_olive', 'sh_chunky_white'], ['n_cuban'], 'silver'),
  L('m_smart', 'Smart casual', m, ['shirt_oxford', 'chinos_khaki', 'sh_driver_tan'], ['t_chrono'], 'silver'),
  L('m_denim', 'Denim and white', m, ['denim_jacket', 'jeans_black', 'sh_high_white'], ['chain'], 'silver'),
  L('m_leather', 'Leather and black jeans', m, ['leather_jacket', 'jeans_black', 'sh_chelsea_black'], ['n_tags', 'w_leather'], 'silver'),
  L('m_beach', 'Holiday', m, ['shirt_hawaii', 'shorts_khaki', 'sh_flip_brown'], ['w_black']),
  L('m_money', 'Old money', m, ['polo_knit_cream', 'chinos_white', 'sh_penny_burgundy'], ['t_square', 'r_signet']),
  L('m_office', 'Office suit', m, ['suit_charcoal', 'sh_oxford_black'], ['t_steel'], 'silver', 'Work'),
  L('m_brown', 'Brown suit', m, ['suit_brown', 'sh_brogue_tan'], ['t_chrono'], 'gold', 'Work'),
  L('m_dinner', 'Dinner jacket', m, ['dinner', 'sh_oxford_patent'], ['t_dress'], 'silver', 'Party'),
  L('m_velvet', 'Velvet evening', m, ['suit_velvet', 'sh_tassel_brown'], ['r_signet', 'watch'], 'gold', 'Party'),
  L('m_satin', 'Emerald satin', m, ['shirt_emerald', 'chinos_black', 'sh_monk_black'], ['n_snake', 'watch'], 'gold', 'Party'),
  L('m_groom', 'Groom in ivory', m, ['sherwani_ivory', 'sh_mojari_cream'], ['mala', 'kada'], 'gold', 'Wedding'),
  L('m_groom_red', 'Groom in saffron', m, ['sherwani_red', 'sh_mojari_gold'], ['pearls', 'kada'], 'gold', 'Wedding'),
  L('m_guest', 'Wedding guest', m, ['nehru_emerald', 'sh_mojari_maroon'], ['watch'], 'gold', 'Wedding'),
  L('m_haldi', 'Haldi', m, ['kurta_haldi', 'sh_kolha_tan'], ['w_black'], 'gold', 'Festive'),
  L('m_festive', 'Festive kurta', m, ['kurta_black_gold', 'sh_pesh_black'], ['w_twist'], 'gold', 'Festive'),
  L('m_dhoti', 'Kurta and dhoti', m, ['dhoti_white', 'sh_kolha_tan'], ['beads'], 'gold', 'Festive'),
  L('f_casual', 'Jeans and blouse', f, ['blouse_floral', 'jeans_mid', 'sh_court_green'], ['e_huggie', 'n_heart']),
  L('f_street', 'Hoodie and cargos', f, ['hoodie_lilac', 'cargo_sand', 'sh_chunky_beige'], ['e_hoop_big', 't_smart'], 'silver'),
  L('f_summer', 'Summer dress', f, ['aline_leaf', 'sh_wedge_rope'], ['e_flower', 'a_chain']),
  L('f_boho', 'Boho', f, ['tunic_ikat', 'skirt_long_floral', 'sh_strap_brown'], ['e_feather', 'n_turquoise', 'w_leather'], 'silver'),
  L('f_knit', 'Turtleneck and satin', f, ['turtle_white', 'skirt_midi_satin', 'sh_ankle_black'], ['e_pearl_stud', 'n_bar']),
  L('f_office', 'White trouser suit', f, ['blazer_f_white', 'sh_pump_nude'], ['e_square', 't_dress'], 'gold', 'Work'),
  L('f_checked', 'Checked blazer', f, ['blazer_f_check', 'sh_block_navy'], ['e_pearl_stud'], 'silver', 'Work'),
  L('f_black', 'Little black dress', f, ['aline_black', 'sh_pump_black'], ['e_halo', 'n_tennis'], 'silver', 'Party'),
  L('f_gold', 'Gold gown', f, ['gown_gold', 'sh_strappy_gold'], ['e_star_drop', 'r_halo'], 'gold', 'Party'),
  L('f_emerald', 'Emerald gown', f, ['gown_emerald', 'sh_strappy_gold'], ['e_drop_halo', 'n_pearl_drop'], 'gold', 'Party'),
  L('f_bride', 'Bride in red', f, ['lehenga_red', 'sh_jutti_red'], ['e_chandbali', 'n_kundan', 'n_rani', 'o_bridal', 'tikka', 'w_kangan', 'a_bridal'], 'gold', 'Wedding'),
  L('f_saree', 'Kanjivaram silk', f, ['saree_kanjivaram', 'sh_sandal_blush'], ['e_jhumka2', 'n_temple', 'w_lac'], 'gold', 'Wedding'),
  L('f_guest', 'Royal blue lehenga', f, ['lehenga_blue', 'sh_strappy_silver'], ['e_chandelier', 'choker', 'f_drop'], 'gold', 'Wedding'),
  L('f_haldi', 'Haldi in yellow', f, ['lehenga_yellow', 'sh_jutti_pink'], ['n_flowers', 'e_flower', 'w_green'], 'gold', 'Festive'),
  L('f_anarkali', 'Emerald anarkali', f, ['anarkali_emerald', 'sh_jutti_mint'], ['jhumka', 'f_pearl', 'w_lac'], 'gold', 'Festive'),
  L('f_ethnic', 'Kurti for every day', f, ['kurti_indigo', 'sh_kolha_red'], ['jhumka', 'w_twist'], 'silver', 'Festive'),
];

// One suitable thing at random, never the one that is on now.
export function pick(list, now) {
  const rest = list.filter((x) => x !== now);
  return rest[Math.floor(Math.random() * rest.length)] ?? now;
}

// ---------------------------------------------------------------- search

// Other words and spellings people use for the same thing
const ALSO = { sari: 'saree', sarees: 'saree', lehnga: 'lehenga', ghagra: 'lehenga', sherwanis: 'sherwani', tshirt: 'tee', 't-shirt': 'tee', tees: 'tee', pant: 'trousers', pants: 'trousers', trouser: 'trousers', jean: 'jeans', jumper: 'sweater', pullover: 'sweater', hoody: 'hoodie', coat: 'jacket', specs: 'glasses', plait: 'braid', plaits: 'braid', fringes: 'fringe', bangs: 'fringe', mustache: 'moustache', mooch: 'moustache', dadhi: 'beard', necklaces: 'necklace', earring: 'earrings', jhumki: 'jhumka', bindi: 'tikka', payal: 'anklet', kangan: 'kada', ghadi: 'watch', grey: 'gray', srk: 'shah rukh', amitabh: 'bachchan', mj: 'michael jackson', shiv: 'shiva' };
const plain = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/grey/g, 'gray').replace(/[^\p{L}\p{M}\p{N}&]+/gu, ' ').trim();

// Things in the lists that match every word. list: [{ name, more, ... }]. Matches at the start of the name come first.
export function find(text, list, most = 24) {
  const words = plain(text).split(' ').filter(Boolean).map((w) => ALSO[w] ?? w).flatMap((w) => w.split(' '));
  if (!words.length) return [];
  const out = [];
  for (const x of list) {
    x.find ??= [plain(x.name), plain(`${x.name} ${x.more ?? ''}`)];
    const [name, all] = x.find;
    let score = 0;
    for (const w of words) {
      const near = w.length > 4 && w.endsWith('s') ? w.slice(0, -1) : w;
      if (name.startsWith(near)) score += 3; else if (` ${name}`.includes(` ${near}`)) score += 2; else if (` ${all}`.includes(` ${near}`)) score += 1; else { score = -1; break; }
    }
    if (score > 0) out.push([score, x]);
  }
  return out.sort((a, b) => b[0] - a[0]).slice(0, most).map(([, x]) => x);
}
