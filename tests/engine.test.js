'use strict';

const assert = require('node:assert/strict');
const Engine = require('../public/engine.js');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    throw error;
  }
}

function example(id) {
  const found = Engine.EXAMPLES.find(item => item.id === id);
  assert.ok(found, `example ${id} exists`);
  return Engine.analyze(found.data);
}

test('engine exposes a version and six adult examples', () => {
  assert.match(Engine.VERSION, /^\d+\.\d+\.\d+$/);
  assert.equal(Engine.EXAMPLES.length, 6);
  assert.equal(Object.keys(Engine.CONDITIONS).length, 6);
});

test('adult sex-specific and pregnancy thresholds are applied', () => {
  const male = Engine.analyze({ sex: 'male', age: 40, hb: 125, hbUnit: 'g/L', mcv: 90 });
  assert.equal(male.anemia.present, true);
  assert.equal(male.anemia.severity.id, 'mild');

  const female = Engine.analyze({ sex: 'female', age: 40, hb: 125, hbUnit: 'g/L', mcv: 90 });
  assert.equal(female.anemia.present, false);

  const pregnant = Engine.analyze({ sex: 'female', age: 30, pregnant: true, hb: 115, hbUnit: 'g/L', mcv: 90 });
  assert.equal(pregnant.anemia.present, false);
  assert.equal(pregnant.anemia.threshold, 110);

  const pregnantModerate = Engine.analyze({ sex: 'female', age: 30, pregnant: true, hb: 95, hbUnit: 'g/L', mcv: 90 });
  assert.equal(pregnantModerate.anemia.severity.id, 'moderate');
});

test('g/dL conversion works', () => {
  const result = Engine.analyze({ sex: 'female', age: 30, hb: 9.2, hbUnit: 'g/dL', mcv: 89 });
  assert.equal(result.input.hb, 92);
  assert.equal(result.anemia.present, true);
});

test('classic iron-deficiency pattern ranks IDA and requests confirmation only where appropriate', () => {
  const result = example('ida');
  assert.equal(result.top.id, 'ida');
  assert.equal(result.top.direct, true);
  assert.equal(result.confidence.level, 'high');
  assert.match(result.narrative.summary, /缺铁/);
  assert.ok(!result.tests.some(test => /补铁|iron supplement/i.test(test.label)));
});

test('B12 deficiency pattern favors megaloblastic direction', () => {
  const result = example('megaloblastic');
  assert.equal(result.top.id, 'megaloblastic');
  assert.equal(result.top.direct, true);
  assert.ok(result.urgency.level === 'urgent');
  assert.ok(result.tests.some(test => test.id === 'ferritin'));
});

test('hemolysis pattern uses reticulocyte and hemolysis evidence', () => {
  const result = example('hemolytic');
  assert.equal(result.top.id, 'hemolytic');
  assert.equal(result.top.direct, true);
  assert.ok(result.directEvidence.length > 0);
  assert.ok(result.tests.some(test => test.id === 'direct_coombs'));
});

test('chronic inflammation / CKD pattern favors ACD', () => {
  const result = example('acd');
  assert.equal(result.top.id, 'acd');
  assert.equal(result.top.direct, true);
  assert.ok(result.evidence.some(item => item.title.includes('CRP')));
});

test('thalassemia trait pattern remains unconfirmed without electrophoresis', () => {
  const result = example('thalassemia');
  assert.equal(result.top.id, 'thalassemia');
  assert.equal(result.top.direct, false);
  assert.notEqual(result.confidence.level, 'high');
  assert.ok(result.tests.some(test => test.id === 'hb_electrophoresis'));
});

test('normal CBC produces no anemia diagnosis and no reflexive tests', () => {
  const result = example('normal');
  assert.equal(result.anemia.present, false);
  assert.equal(result.primary, null);
  assert.equal(result.tests.length, 0);
  assert.equal(result.missingData.length, 0);
  assert.ok(!result.dataQuality.some(note => note.includes('CRP')));
});

test('indeterminate normocytic anemia uses natural morphology wording', () => {
  const result = Engine.analyze({ sex: 'female', age: 31, pregnant: true, hb: 105, hbUnit: 'g/L', mcv: 90 });
  assert.equal(result.confidence.level, 'limited');
  assert.match(result.narrative.headline, /正细胞性贫血/);
  assert.ok(!result.narrative.headline.includes('性性'));
});

test('missing RDW is disclosed rather than silently imputed', () => {
  const result = Engine.analyze({ sex: 'female', age: 29, hb: 96, hbUnit: 'g/L', mcv: 74 });
  assert.equal(result.input.rdw, null);
  assert.ok(result.missingData.some(item => item.label.includes('RDW')));
  assert.ok(result.input.warnings.some(note => note.includes('RDW')));
});

test('CBC-only microcytic case is not overconfident despite a high match score', () => {
  const result = Engine.analyze({ sex: 'female', age: 31, hb: 92, hbUnit: 'g/L', mcv: 71, rbc: 5.0, rdw: 17.2 });
  assert.equal(result.top.id, 'ida');
  assert.equal(result.top.direct, false);
  assert.notEqual(result.confidence.level, 'high');
  assert.ok(result.missingData.some(item => item.label.includes('铁蛋白')));
  assert.ok(result.tests.some(test => test.id === 'ferritin'));
});

test('missing iron studies are flagged, not filled with a diagnosis', () => {
  const result = Engine.analyze({ sex: 'male', age: 55, hb: 100, hbUnit: 'g/L', mcv: 82 });
  assert.equal(result.anemia.present, true);
  assert.ok(result.missingData.some(item => item.label.includes('铁蛋白')));
  assert.ok(result.modelNotes.some(note => note.includes('不是患病概率')));
});

test('emergency symptoms override otherwise moderate anemia', () => {
  const result = Engine.analyze({
    sex: 'female', age: 45, hb: 92, hbUnit: 'g/L', mcv: 88,
    symptoms: ['chest_pain', 'fatigue']
  });
  assert.equal(result.urgency.level, 'emergency');
  assert.ok(result.redFlags.some(flag => flag.level === 'emergency'));
});

test('very low Hb triggers emergency urgency', () => {
  const result = Engine.analyze({ sex: 'male', age: 44, hb: 65, hbUnit: 'g/L', mcv: 90 });
  assert.equal(result.urgency.level, 'emergency');
});

test('neurologic symptoms escalate the urgency', () => {
  const result = Engine.analyze({
    sex: 'female', age: 60, hb: 111, hbUnit: 'g/L', mcv: 108,
    symptoms: ['paresthesia']
  });
  assert.equal(result.urgency.level, 'urgent');
});

test('severe cytopenias produce a safety flag', () => {
  const result = Engine.analyze({
    sex: 'male', age: 67, hb: 105, hbUnit: 'g/L', mcv: 89,
    wbc: 2.1, plt: 68
  });
  assert.equal(result.cytopenias.urgent, true);
  assert.equal(result.urgency.level, 'urgent');
});

test('validation catches missing required fields and unsupported age', () => {
  assert.throws(() => Engine.analyze({ sex: 'female', age: 30, mcv: 90 }), error => {
    return error.name === 'ValidationError' && Boolean(error.fields.hb);
  });
  assert.throws(() => Engine.analyze({ sex: 'female', age: 15, hb: 110, hbUnit: 'g/L', mcv: 90 }), error => {
    return Boolean(error.fields.age);
  });
  assert.throws(() => Engine.analyze({ sex: 'female', age: 30, hb: 110, hbUnit: 'g/L' }), error => {
    return Boolean(error.fields.mcv);
  });
  assert.throws(() => Engine.analyze({ sex: 'male', age: 30, pregnant: true, hb: 110, hbUnit: 'g/L', mcv: 90 }), error => {
    return Boolean(error.fields.pregnant);
  });
});

test('no treatment doses are generated', () => {
  const result = example('ida');
  const serialized = JSON.stringify(result);
  assert.ok(!/\b(mg|μg|microgram|milligram|dose|剂量)\b/i.test(serialized));
  assert.ok(result.doNot.some(text => text.includes('铁剂')));
});

test('result is deterministic except for generatedAt', () => {
  const a = example('ida');
  const b = example('ida');
  delete a.meta.generatedAt;
  delete b.meta.generatedAt;
  assert.deepEqual(a, b);
});

test('score anatomy explains every direction by base plus evidence deltas', () => {
  const result = example('ida');
  const keys = Object.keys(Engine.CONDITIONS);
  assert.deepEqual(Object.keys(result.contributions).sort(), keys.slice().sort());
  for (const key of keys) {
    const entry = result.contributions[key];
    const sum = entry.base + entry.items.reduce((total, item) => total + item.delta, 0);
    assert.equal(sum, entry.raw, `${key}: base + deltas equals raw score`);
  }
});

test('score anatomy sorts contributions by absolute weight', () => {
  const result = example('ida');
  const ida = result.contributions.ida;
  const magnitudes = ida.items.map(item => Math.abs(item.delta));
  const sorted = magnitudes.slice().sort((a, b) => b - a);
  assert.deepEqual(magnitudes, sorted);
  assert.ok(ida.items.length >= 3, 'IDA should be supported by several clues');
});

test('capped directions are labelled when the raw score exceeds 100', () => {
  const result = example('ida');
  const ida = result.contributions.ida;
  assert.ok(ida.raw > 100, 'this example should exceed the cap');
  assert.equal(ida.total, 100);
  assert.equal(ida.capped, true);
  assert.equal(result.top.score, 100);
});

test('every evidence effect is attributed to the matching direction', () => {
  const result = example('ida');
  for (const evidence of result.evidence) {
    for (const [condition, delta] of Object.entries(evidence.effects || {})) {
      const items = result.contributions[condition].items;
      const found = items.find(item => item.id === evidence.id);
      assert.ok(found, `${evidence.id} should appear under ${condition}`);
      assert.equal(found.delta, delta);
    }
  }
});

console.log(`\n${passed} engine tests passed.`);
