// Events a site reports itself, such as a completed checkout or submitted form.
// Success criteria match on them, so they accept any snake_case property key outside
// the personal-data blocklist and only numbers, booleans and short codes such as "p9".
// Anything else is left out.

export const TRACK_TAG = 'bl.track';

// Keep in step with BLOCKED_PROPERTY_TOKENS in backend/app/criteria.py.
// Checked against underscore-separated tokens so compound keys like first_name or
// user_email are dropped without blocking innocent words like shipping_method.
export const BLOCKED_PROPERTY_TOKENS = [
  'email', 'phone', 'mobile', 'name', 'username', 'user',
  'address', 'street', 'city', 'zip', 'postal',
  'password', 'passwd', 'secret', 'token',
  'card', 'cvv', 'ssn', 'ip', 'dob', 'birth', 'birthday'
];

const NAME = /^[a-z][a-z0-9_]{0,63}$/;
// Codes, not prose: no spaces or @, so names, addresses and emails do not fit, and
// no run of digits long enough to be a card or phone number.
const CODE = /^(?!.*\d{7})[A-Za-z0-9_.:-]{1,64}$/;
const MAX_LIST = 50;

export const isAllowedPropertyName = property => (
  typeof property === 'string'
  && NAME.test(property)
  && !property.split('_').some(part => BLOCKED_PROPERTY_TOKENS.includes(part))
);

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
    if (isAllowedPropertyName(property) && (isAllowed(value) || isAllowedList(value))) {
      kept[property] = value;
    } else {
      dropped.push(property);
    }
  });
  return { event: { name, properties: kept }, dropped };
};
