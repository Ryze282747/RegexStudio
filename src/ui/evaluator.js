'use strict';
/** Glue between settings, diagnostics and the safe runner. No DOM. */
const D = require('../core/diagnostics');

function createEvaluator(runner, settings) {
  let cached = null;

  function analyze(pattern, flags) {
    if (cached && cached.pattern === pattern && cached.flagsIn === flags) return cached;
    const a = D.analyze(pattern, flags);
    a.flagsIn = flags;
    cached = a;
    return a;
  }

  function runnerConfig() {
    runner.configure({ timeoutMs: settings.get('timeoutMs'), maxInput: settings.get('maxInput'), maxMatches: settings.get('maxMatches') });
  }

  /** Evaluate pattern against text. Returns {analysis, result}. Never rejects. */
  async function evaluate(req) {
    const analysis = analyze(req.pattern, req.flags);
    if (!req.pattern) return { analysis, result: { ok: true, empty: true, matches: [], groupCount: 0, groupNames: [null], hasNamedGroups: false, textLength: (req.text || '').length } };
    if (!analysis.ok) {
      const first = analysis.syntax[0];
      return { analysis, result: { ok: false, error: { message: first ? first.message : 'Invalid pattern', source: first ? first.source : 'engine' } } };
    }
    runnerConfig();
    try {
      const result = await runner.run({ pattern: req.pattern, flags: analysis.flags, text: req.text || '', risky: analysis.risk.level, allowUnsafe: !!req.allowUnsafe });
      return { analysis, result };
    } catch (e) {
      return { analysis, result: { ok: false, error: { message: String(e && e.message ? e.message : e), source: 'engine' } } };
    }
  }

  async function replace(req) {
    const analysis = analyze(req.pattern, req.flags);
    if (!req.pattern || !analysis.ok) return { analysis, result: { ok: false, error: { message: analysis.syntax[0] ? analysis.syntax[0].message : 'Enter a pattern', source: 'engine' } } };
    runnerConfig();
    try {
      const result = await runner.replace({ pattern: req.pattern, flags: analysis.flags, text: req.text || '', replacement: req.replacement || '', risky: analysis.risk.level, allowUnsafe: !!req.allowUnsafe });
      return { analysis, result };
    } catch (e) {
      return { analysis, result: { ok: false, error: { message: String(e && e.message ? e.message : e), source: 'engine' } } };
    }
  }

  return { analyze, evaluate, replace };
}

module.exports = { createEvaluator };
