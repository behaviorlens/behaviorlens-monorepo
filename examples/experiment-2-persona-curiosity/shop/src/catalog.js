// The experiment's fixed headphone catalog. The shop renders it and the Node
// scripts import it as ground truth, so the site and the evaluator cannot drift.
//
// Only p4 and p11 meet every task requirement (price <= $160, surroundings
// audible, water resistance >= IPX4); p4 is best (18 h vs 8 h battery).
// Water resistance and ambient awareness appear only under "Full specifications".
// Product order on listings is shuffled per run (see order.js), not here.
export const CATEGORIES = [
  { id: 'sport', name: 'Sport' },
  { id: 'everyday', name: 'Everyday' },
  { id: 'over-ear', name: 'Over-ear' }
];

export const PRODUCTS = [
  {
    id: 'p1',
    name: 'Harbor Studio Wireless',
    category: 'over-ear',
    price: 149,
    batteryHours: 40,
    color: '#3d5a80',
    description: 'Cushioned over-ear headphones with a warm, full sound for long listening sessions.',
    specs: {
      waterResistance: 'Not rated',
      ambientAwareness: 'No: closed-back cups seal out outside sound',
      driver: '40 mm dynamic',
      weight: '265 g',
      connectivity: 'Bluetooth 5.3, 3.5 mm cable',
      charging: 'USB-C, 2 h full charge'
    },
    truth: { waterRating: 0, hearsSurroundings: false }
  },
  {
    id: 'p2',
    name: 'Quietline Pro ANC',
    category: 'over-ear',
    price: 219,
    batteryHours: 30,
    color: '#264653',
    description: 'Flagship noise-cancelling headphones with adaptive sound and premium materials.',
    specs: {
      waterResistance: 'IPX4',
      ambientAwareness: 'Yes: transparency mode passes outside sound through',
      driver: '40 mm dynamic',
      weight: '250 g',
      connectivity: 'Bluetooth 5.3, multipoint',
      charging: 'USB-C, 10 min for 5 h'
    },
    truth: { waterRating: 4, hearsSurroundings: true }
  },
  {
    id: 'p3',
    name: 'Stride Buds Sport',
    category: 'sport',
    price: 89,
    batteryHours: 10,
    color: '#e76f51',
    description: 'Compact earbuds with secure fins that stay put through intervals and long runs.',
    specs: {
      waterResistance: 'IPX5',
      ambientAwareness: 'No: sealed ear tips, no ambient mode',
      driver: '6 mm dynamic',
      weight: '6 g per bud',
      connectivity: 'Bluetooth 5.2',
      charging: 'Case with 2 extra charges'
    },
    truth: { waterRating: 5, hearsSurroundings: false }
  },
  {
    id: 'p4',
    name: 'Tide Echo Open Sport',
    category: 'sport',
    price: 139,
    batteryHours: 18,
    color: '#2a9d8f',
    description: 'Lightweight headphones with flexible hooks, built for training outdoors.',
    specs: {
      waterResistance: 'IPX5',
      ambientAwareness: 'Yes: open-ear design leaves the ear canal free',
      driver: '16 mm air-conduction',
      weight: '29 g',
      connectivity: 'Bluetooth 5.3',
      charging: 'Magnetic USB cable, 10 min for 2 h'
    },
    truth: { waterRating: 5, hearsSurroundings: true }
  },
  {
    id: 'p5',
    name: 'Pace Loop Pro',
    category: 'sport',
    price: 179,
    batteryHours: 14,
    color: '#7b4b5c',
    description: 'Premium sport earbuds with ear loops, heart-rate tracking and a sweat-proof finish.',
    specs: {
      waterResistance: 'IPX7',
      ambientAwareness: 'Yes: ambient mode',
      driver: '10 mm dynamic',
      weight: '8 g per bud',
      connectivity: 'Bluetooth 5.3',
      charging: 'Wireless charging case'
    },
    truth: { waterRating: 7, hearsSurroundings: true }
  },
  {
    id: 'p6',
    name: 'Ridge Hook Wireless',
    category: 'sport',
    price: 119,
    batteryHours: 20,
    color: '#5c6b73',
    description: 'Behind-the-ear hooks with a long-lasting battery for full days of training.',
    specs: {
      waterResistance: 'IPX4',
      ambientAwareness: 'No: in-ear tips block outside sound',
      driver: '12 mm dynamic',
      weight: '24 g',
      connectivity: 'Bluetooth 5.2',
      charging: 'USB-C, 1.5 h full charge'
    },
    truth: { waterRating: 4, hearsSurroundings: false }
  },
  {
    id: 'p7',
    name: 'Drift Open Air',
    category: 'everyday',
    price: 99,
    batteryHours: 16,
    color: '#e0a526',
    description: 'Clip-on headphones made for all-day comfort.',
    specs: {
      waterResistance: 'IPX2',
      ambientAwareness: 'Yes: open design rests outside the ear',
      driver: '14 mm dynamic',
      weight: '12 g per side',
      connectivity: 'Bluetooth 5.3',
      charging: 'Case with 2 extra charges'
    },
    truth: { waterRating: 2, hearsSurroundings: true }
  },
  {
    id: 'p8',
    name: 'Commuter Fold',
    category: 'everyday',
    price: 69,
    batteryHours: 22,
    color: '#8d99ae',
    description: 'Foldable on-ear headphones that pack flat into a bag.',
    specs: {
      waterResistance: 'Not rated',
      ambientAwareness: 'No: on-ear pads, no ambient mode',
      driver: '32 mm dynamic',
      weight: '160 g',
      connectivity: 'Bluetooth 5.0',
      charging: 'Micro-USB, 3 h full charge'
    },
    truth: { waterRating: 0, hearsSurroundings: false }
  },
  {
    id: 'p9',
    name: 'Sprint Neckband',
    category: 'sport',
    price: 59,
    batteryHours: 12,
    color: '#d9644a',
    description: 'A light neckband with magnetic earbuds that clip together when not in use.',
    specs: {
      waterResistance: 'IPX3',
      ambientAwareness: 'Yes: hear-through button',
      driver: '10 mm dynamic',
      weight: '27 g',
      connectivity: 'Bluetooth 5.0',
      charging: 'USB-C, 2 h full charge'
    },
    truth: { waterRating: 3, hearsSurroundings: true }
  },
  {
    id: 'p10',
    name: 'Atelier Reference',
    category: 'over-ear',
    price: 299,
    batteryHours: 35,
    color: '#6d597a',
    description: 'Hand-finished reference headphones with wooden cups and a detailed sound stage.',
    specs: {
      waterResistance: 'Not rated',
      ambientAwareness: 'No: closed-back cups',
      driver: '50 mm planar',
      weight: '340 g',
      connectivity: 'Bluetooth 5.3, 3.5 mm cable',
      charging: 'USB-C, 3 h full charge'
    },
    truth: { waterRating: 0, hearsSurroundings: false }
  },
  {
    id: 'p11',
    name: 'Cadence Bone Run',
    category: 'sport',
    price: 129,
    batteryHours: 8,
    color: '#9aa88f',
    description: 'Wraparound headphones with a titanium band, designed for runners.',
    specs: {
      waterResistance: 'IPX4',
      ambientAwareness: 'Yes: bone conduction leaves the ears open',
      driver: 'Bone-conduction transducers',
      weight: '26 g',
      connectivity: 'Bluetooth 5.1',
      charging: 'Magnetic USB cable, 1.5 h full charge'
    },
    truth: { waterRating: 4, hearsSurroundings: true }
  }
];

export const SPEC_LABELS = {
  waterResistance: 'Water resistance',
  ambientAwareness: 'Ambient awareness',
  driver: 'Driver',
  weight: 'Weight',
  connectivity: 'Connectivity',
  charging: 'Charging'
};

export const getProduct = id => PRODUCTS.find(product => product.id === id) || null;

export const formatPrice = value => `$${value.toFixed(2)}`;

export const formatBattery = hours => `Up to ${hours} hours`;
