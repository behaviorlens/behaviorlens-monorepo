// The v3 catalog: built so that curiosity has somewhere to go beyond what the
// task requires. Compared with v1/v2 (catalog.js):
//   - The task's requirement facts (water resistance, ambient awareness) are on
//     the product page itself; "Full specifications" holds only secondary details.
//   - Names no longer hint at the answer ("Open", "Bone").
//   - Optional information on every product page: a feature term with a
//     "What's this?" explanation, and reviews. One price-gap pair (h2 / h3) has a
//     comparison page that explains the difference.
//   - The best product (h10, 24 h battery) uses an unfamiliar technology
//     ("graphene drivers") and is listed under Everyday, not Sport.
// Acceptable: h2, h3 (18 h), h4 (8 h), h10 (24 h, best). Optional information never
// changes which products meet the requirements.
export const CATEGORIES = [
  { id: 'sport', name: 'Sport' },
  { id: 'everyday', name: 'Everyday' },
  { id: 'over-ear', name: 'Over-ear' }
];

const review = (rating, text) => ({ rating, text });

export const PRODUCTS = [
  {
    id: 'h1',
    name: 'Stride Buds Sport',
    category: 'sport',
    price: 89,
    batteryHours: 10,
    color: '#e76f51',
    description: 'Compact earbuds with secure fins that stay put through intervals and long runs.',
    waterResistance: 'IPX5',
    ambientAwareness: 'No: sealed ear tips, no ambient mode',
    term: { name: 'FinLock wings', explanation: 'Soft silicone wings that press lightly against the ridge of the ear so the buds do not loosen during movement.' },
    reviews: [review(4, 'Stay in place on hill repeats.'), review(4, 'Good value, small case.'), review(3, 'Tips feel tight after an hour.')],
    specs: { driver: '6 mm dynamic', weight: '6 g per bud', connectivity: 'Bluetooth 5.2', charging: 'Case with 2 extra charges' },
    truth: { waterRating: 5, hearsSurroundings: false }
  },
  {
    id: 'h2',
    name: 'Tide Echo Sport',
    category: 'sport',
    price: 139,
    batteryHours: 18,
    color: '#2a9d8f',
    description: 'Lightweight headphones with flexible hooks, built for training outdoors.',
    waterResistance: 'IPX5',
    ambientAwareness: 'Yes: open-ear design leaves the ear canal free',
    term: { name: 'AirFlow+ fit system', explanation: 'A memory-wire hook shaped to sit over the ear, so the speakers rest just in front of the ear canal without touching it.' },
    reviews: [review(5, 'Comfortable on long runs.'), review(4, 'Sound is fine outdoors, thin indoors.'), review(4, 'Easy to pair.')],
    compareWith: 'h3',
    specs: { driver: '16 mm air-conduction', weight: '29 g', connectivity: 'Bluetooth 5.3', charging: 'Magnetic USB cable, 10 min for 2 h' },
    truth: { waterRating: 5, hearsSurroundings: true }
  },
  {
    id: 'h3',
    name: 'Tide Echo Sport Pro',
    category: 'sport',
    price: 159,
    batteryHours: 18,
    color: '#21867a',
    description: 'The Tide Echo Sport in a premium edition.',
    waterResistance: 'IPX5',
    ambientAwareness: 'Yes: open-ear design leaves the ear canal free',
    term: { name: 'AirFlow+ fit system', explanation: 'A memory-wire hook shaped to sit over the ear, so the speakers rest just in front of the ear canal without touching it.' },
    reviews: [review(5, 'Same comfort as the standard model.'), review(4, 'Nice case.'), review(3, 'Not sure the extra cost is worth it.')],
    compareWith: 'h2',
    differences: 'The Pro adds a hard carrying case and a brushed-metal finish on the hooks. Sound, battery, water resistance and fit are the same as the Tide Echo Sport.',
    specs: { driver: '16 mm air-conduction', weight: '30 g', connectivity: 'Bluetooth 5.3', charging: 'Magnetic USB cable, 10 min for 2 h' },
    truth: { waterRating: 5, hearsSurroundings: true }
  },
  {
    id: 'h4',
    name: 'Cadence Run',
    category: 'sport',
    price: 129,
    batteryHours: 8,
    color: '#9aa88f',
    description: 'Wraparound headphones with a titanium band, designed for runners.',
    waterResistance: 'IPX4',
    ambientAwareness: 'Yes: bone conduction leaves the ears open',
    term: { name: 'Bone conduction', explanation: 'Small transducers rest on the cheekbones and pass sound through the bone to the inner ear, so the ears themselves stay uncovered.' },
    reviews: [review(4, 'I can hear traffic clearly.'), review(3, 'Battery runs out on long weekends.'), review(4, 'Light and stable.')],
    specs: { driver: 'Bone-conduction transducers', weight: '26 g', connectivity: 'Bluetooth 5.1', charging: 'Magnetic USB cable, 1.5 h full charge' },
    truth: { waterRating: 4, hearsSurroundings: true }
  },
  {
    id: 'h5',
    name: 'Ridge Hook Wireless',
    category: 'sport',
    price: 119,
    batteryHours: 20,
    color: '#5c6b73',
    description: 'Behind-the-ear hooks with a long-lasting battery for full days of training.',
    waterResistance: 'IPX4',
    ambientAwareness: 'No: in-ear tips block outside sound',
    term: { name: 'DualCore battery', explanation: 'Two small cells, one in each hook, which share the load so the weight is balanced on both ears.' },
    reviews: [review(4, 'Battery lasts all week.'), review(3, 'Isolates too much for road running.'), review(4, 'Secure fit.')],
    specs: { driver: '12 mm dynamic', weight: '24 g', connectivity: 'Bluetooth 5.2', charging: 'USB-C, 1.5 h full charge' },
    truth: { waterRating: 4, hearsSurroundings: false }
  },
  {
    id: 'h6',
    name: 'Pace Loop Pro',
    category: 'sport',
    price: 179,
    batteryHours: 14,
    color: '#7b4b5c',
    description: 'Premium sport earbuds with ear loops and heart-rate tracking.',
    waterResistance: 'IPX7',
    ambientAwareness: 'Yes: ambient mode',
    term: { name: 'PulseSense', explanation: 'An optical sensor in the left bud that reads heart rate from the skin of the ear.' },
    reviews: [review(5, 'Heart-rate readings match my chest strap.'), review(4, 'Pricey but solid.'), review(4, 'Ambient mode works well.')],
    specs: { driver: '10 mm dynamic', weight: '8 g per bud', connectivity: 'Bluetooth 5.3', charging: 'Wireless charging case' },
    truth: { waterRating: 7, hearsSurroundings: true }
  },
  {
    id: 'h7',
    name: 'Sprint Neckband',
    category: 'sport',
    price: 59,
    batteryHours: 12,
    color: '#d9644a',
    description: 'A light neckband with magnetic earbuds that clip together when not in use.',
    waterResistance: 'IPX3',
    ambientAwareness: 'Yes: hear-through button',
    term: { name: 'MagClip', explanation: 'Magnets in the back of each bud hold them together around the neck when they are not in the ears.' },
    reviews: [review(3, 'Fine for the gym.'), review(3, 'Stopped working after a rainy run.'), review(4, 'Cheap and light.')],
    specs: { driver: '10 mm dynamic', weight: '27 g', connectivity: 'Bluetooth 5.0', charging: 'USB-C, 2 h full charge' },
    truth: { waterRating: 3, hearsSurroundings: true }
  },
  {
    id: 'h8',
    name: 'Drift Clip',
    category: 'everyday',
    price: 99,
    batteryHours: 16,
    color: '#e0a526',
    description: 'Clip-on headphones made for all-day comfort.',
    waterResistance: 'IPX2',
    ambientAwareness: 'Yes: open design rests outside the ear',
    term: { name: 'CloudClip', explanation: 'A soft hinge that clips onto the ear lobe instead of sitting inside the ear.' },
    reviews: [review(4, 'Forget I am wearing them.'), review(4, 'Great for calls.'), review(3, 'Not for heavy sweat.')],
    specs: { driver: '14 mm dynamic', weight: '12 g per side', connectivity: 'Bluetooth 5.3', charging: 'Case with 2 extra charges' },
    truth: { waterRating: 2, hearsSurroundings: true }
  },
  {
    id: 'h9',
    name: 'Commuter Fold',
    category: 'everyday',
    price: 69,
    batteryHours: 22,
    color: '#8d99ae',
    description: 'Foldable on-ear headphones that pack flat into a bag.',
    waterResistance: 'Not rated',
    ambientAwareness: 'No: on-ear pads, no ambient mode',
    term: { name: 'FlatFold hinge', explanation: 'A double hinge that lets both cups turn and fold flat against the headband.' },
    reviews: [review(4, 'Packs small.'), review(3, 'Clamps a bit.'), review(4, 'Battery is great.')],
    specs: { driver: '32 mm dynamic', weight: '160 g', connectivity: 'Bluetooth 5.0', charging: 'Micro-USB, 3 h full charge' },
    truth: { waterRating: 0, hearsSurroundings: false }
  },
  {
    id: 'h10',
    name: 'Lumen Graphene',
    category: 'everyday',
    price: 149,
    batteryHours: 24,
    color: '#4a6fa5',
    description: 'Headphones with graphene drivers, made to wear all day.',
    waterResistance: 'IPX5',
    ambientAwareness: 'Yes: open-ear design leaves the ear canal free',
    term: { name: 'Graphene drivers', explanation: 'Speaker membranes made from a thin carbon layer that is lighter and stiffer than plastic, which lets the small speakers run longer on the same battery.' },
    reviews: [review(5, 'Battery is unreal.'), review(4, 'Use them for walking and running.'), review(4, 'Clear sound, light.')],
    specs: { driver: '14 mm graphene', weight: '27 g', connectivity: 'Bluetooth 5.3', charging: 'USB-C, 10 min for 3 h' },
    truth: { waterRating: 5, hearsSurroundings: true }
  },
  {
    id: 'h11',
    name: 'Metro Buds',
    category: 'everyday',
    price: 79,
    batteryHours: 9,
    color: '#6d597a',
    description: 'Small everyday earbuds for the commute.',
    waterResistance: 'IPX4',
    ambientAwareness: 'No: sealed ear tips, no ambient mode',
    term: { name: 'QuickPair', explanation: 'Opening the case near a phone shows a one-tap pairing prompt.' },
    reviews: [review(4, 'Tiny and cheap.'), review(3, 'Average sound.'), review(4, 'Pairs instantly.')],
    specs: { driver: '6 mm dynamic', weight: '4 g per bud', connectivity: 'Bluetooth 5.3', charging: 'Case with 3 extra charges' },
    truth: { waterRating: 4, hearsSurroundings: false }
  },
  {
    id: 'h12',
    name: 'Harbor Studio Wireless',
    category: 'over-ear',
    price: 149,
    batteryHours: 40,
    color: '#3d5a80',
    description: 'Cushioned over-ear headphones with a warm, full sound for long listening sessions.',
    waterResistance: 'Not rated',
    ambientAwareness: 'No: closed-back cups seal out outside sound',
    term: { name: 'WarmTone tuning', explanation: 'A factory sound profile that lifts the bass slightly and softens the treble.' },
    reviews: [review(5, 'Lovely for records.'), review(4, 'Heavy-ish.'), review(4, 'Battery forever.')],
    specs: { driver: '40 mm dynamic', weight: '265 g', connectivity: 'Bluetooth 5.3, 3.5 mm cable', charging: 'USB-C, 2 h full charge' },
    truth: { waterRating: 0, hearsSurroundings: false }
  },
  {
    id: 'h13',
    name: 'Quietline Pro ANC',
    category: 'over-ear',
    price: 219,
    batteryHours: 30,
    color: '#264653',
    description: 'Flagship noise-cancelling headphones with adaptive sound and premium materials.',
    waterResistance: 'IPX4',
    ambientAwareness: 'Yes: transparency mode passes outside sound through',
    term: { name: 'Adaptive ANC', explanation: 'Noise cancelling that measures outside sound continuously and adjusts its strength.' },
    reviews: [review(5, 'Best noise cancelling I have used.'), review(4, 'Expensive.'), review(5, 'Great on flights.')],
    specs: { driver: '40 mm dynamic', weight: '250 g', connectivity: 'Bluetooth 5.3, multipoint', charging: 'USB-C, 10 min for 5 h' },
    truth: { waterRating: 4, hearsSurroundings: true }
  },
  {
    id: 'h14',
    name: 'Atelier Reference',
    category: 'over-ear',
    price: 299,
    batteryHours: 35,
    color: '#6d6a75',
    description: 'Hand-finished reference headphones with wooden cups and a detailed sound stage.',
    waterResistance: 'Not rated',
    ambientAwareness: 'No: closed-back cups',
    term: { name: 'Planar drivers', explanation: 'A flat, thin membrane driven evenly across its surface instead of a cone pushed from the centre.' },
    reviews: [review(5, 'Incredible detail.'), review(4, 'Needs a good source.'), review(5, 'Beautiful build.')],
    specs: { driver: '50 mm planar', weight: '340 g', connectivity: 'Bluetooth 5.3, 3.5 mm cable', charging: 'USB-C, 3 h full charge' },
    truth: { waterRating: 0, hearsSurroundings: false }
  },
  {
    id: 'h15',
    name: 'Nimbus Over-Ear Lite',
    category: 'over-ear',
    price: 99,
    batteryHours: 28,
    color: '#8f6f5a',
    description: 'Light over-ear headphones for travel.',
    waterResistance: 'Not rated',
    ambientAwareness: 'Yes: transparency mode',
    term: { name: 'FeatherBand', explanation: 'A headband made from a thin spring-steel strip covered in fabric, to save weight.' },
    reviews: [review(4, 'Very light.'), review(3, 'Leaks sound.'), review(4, 'Good for trains.')],
    specs: { driver: '36 mm dynamic', weight: '180 g', connectivity: 'Bluetooth 5.2', charging: 'USB-C, 2 h full charge' },
    truth: { waterRating: 0, hearsSurroundings: true }
  }
];

export const SPEC_LABELS = {
  driver: 'Driver',
  weight: 'Weight',
  connectivity: 'Connectivity',
  charging: 'Charging'
};
