// The shape of one provider's facts. fleet-providers.generated.js lists only what differs from these defaults.
export const field = (id, label, extra) => ({ id, label, secret: true, optional: false, ...extra });

export const provider = (facts) => ({
  label: '',
  credit: '',
  free: null,
  card: null,
  link: false,
  blocked: false,
  keyPage: '',
  fields: [field('key', 'API key')],
  ...facts,
});
