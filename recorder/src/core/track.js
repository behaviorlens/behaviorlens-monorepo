// Events a site reports itself, such as an order that went through. Success
// criteria match on them, so they carry a few facts about the visit and never
// text a visitor typed: only the properties below, and only numbers, booleans and
// short codes such as "p9". Anything else is left out.

export const TRACK_TAG = 'bl.track';

// Keep in step with APPROVED_PROPERTIES in backend/app/criteria.py.
export const APPROVED_PROPERTIES = [
  'product_id', 'product_ids', 'category', 'quantity', 'item_count', 'total', 'currency', 'step', 'plan'
];

const NAME = /^[a-z][a-z0-9_]{0,63}$/;
// Codes, not prose: no spaces or @, so names, addresses and emails do not fit, and
// no run of digits long enough to be a card or phone number.
const CODE = /^(?!.*\d{7})[A-Za-z0-9_.:-]{1,64}$/;
const MAX_LIST = 50;

const isAllowed = value => typeof value === 'boolean'
  || (typeof value === 'number' && Math.abs(value) < 1e9)
  || (typeof value === 'string' && CODE.test(value));

const isAllowedList = value => Array.isArray(value) && value.length <= MAX_LIST && value.every(isAllowed);

// { event, dropped }: the event to record (null when its name is not usable) and
// the names of the properties left out of it.
export const trackedEvent = (name, properties = {}) => {
  if (typeof name !== 'string' || !NAME.test(name)) return { event: null, dropped: [] };
  const kept = {};
  const dropped = [];
  Object.entries(properties || {}).forEach(([property, value]) => {
    if (APPROVED_PROPERTIES.includes(property) && (isAllowed(value) || isAllowedList(value))) {
      kept[property] = value;
    } else {
      dropped.push(property);
    }
  });
  return { event: { name, properties: kept }, dropped };
};
