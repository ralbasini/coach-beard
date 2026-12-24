// All progress lives in localStorage on the device. Nothing is sent anywhere.
const KEY = 'coach-beard:v1';
let data = {};
try { data = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { data = {}; }

export const store = {
  get: (k, d) => (data[k] === undefined ? d : data[k]),
  set(k, v) {
    data[k] = v;
    localStorage.setItem(KEY, JSON.stringify(data));
  },
  exportAll: () => JSON.stringify(data),
  importAll(text) {
    const parsed = JSON.parse(text);
    if (typeof parsed !== 'object' || !parsed) throw new Error('Not a backup file');
    data = parsed;
    localStorage.setItem(KEY, JSON.stringify(data));
  },
};
