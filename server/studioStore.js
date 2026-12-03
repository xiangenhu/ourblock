import store from './store/gcs.js';
const key = parts => 'studio/v1/' + parts.join('/');
export const getJson = parts => store.get(key(parts));
export const putJson = (parts, value) => store.set(key(parts), value);
export const createJson = (parts, value) => store.mutate(key(parts), null, old => {
  if (old !== null) throw Error('This private record already exists.');
  return value;
});
export const updateJson = (parts, transform) => store.mutate(key(parts), null, transform);
