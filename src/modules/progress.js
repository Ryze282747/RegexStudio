'use strict';
/** Lesson completion tracking. */

function createProgress(storage, lessonIds) {
  let data = storage.get('progress', {}, (v) => v && typeof v === 'object' && !Array.isArray(v));
  const valid = (id) => lessonIds.indexOf(id) >= 0;
  Object.keys(data).forEach((k) => { if (!valid(k) || !data[k] || !data[k].done) delete data[k]; });
  const save = () => storage.set('progress', data);
  return {
    isDone: (id) => !!(data[id] && data[id].done),
    markDone(id) { if (!valid(id) || (data[id] && data[id].done)) return false; data[id] = { done: true, at: Date.now() }; save(); return true; },
    count: () => Object.keys(data).length,
    total: () => lessonIds.length,
    percent: () => Math.round((Object.keys(data).length / Math.max(1, lessonIds.length)) * 100),
    nextId: () => lessonIds.find((id) => !data[id]) || null,
    reset() { data = {}; save(); },
  };
}

module.exports = { createProgress };
