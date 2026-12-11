/*
 * HemoLens — explainable adult anemia triage engine
 * Version 1.0.0
 *
 * This is a rule-based, evidence-weighted clinical decision-support prototype.
 * It is NOT a trained diagnostic model, NOT a substitute for clinical judgment,
 * and MUST NOT be used to start, stop, or dose any treatment.
 */
(function initHemoEngine(root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.HemoEngine = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildHemoEngine() {
  'use strict';

  const VERSION = '1.0.0';
  const ADULT_MIN_AGE = 18;

  const CONDITIONS = {
    ida: {
      id: 'ida',
      name: '缺铁性贫血',
      shortName: '缺铁',
      family: '小细胞低色素性方向',
      plain: '铁储备不足，常见于失血、铁摄入不足或吸收障碍。需要铁代谢化验和失血原因评估。',
      tone: 'iron'
    },
    acd: {
      id: 'acd',
      name: '慢性病 / 炎症相关性贫血',
      shortName: '慢性病',
      family: '正细胞性方向',
      plain: '慢性炎症、肾病或其他系统性疾病可影响铁的利用和红细胞生成。仅凭血常规不能确认。',
      tone: 'chronic'
    },
    megaloblastic: {
      id: 'megaloblastic',
      name: '巨幼细胞性贫血（B12 / 叶酸缺乏）',
      shortName: '巨幼细胞性',
      family: '大细胞性方向',
      plain: '维生素 B12 或叶酸不足可导致红细胞体积增大和成熟障碍。B12 缺乏伴神经症状尤其需要及时评估。',
      tone: 'vitamin'
    },
    hemolytic: {
      id: 'hemolytic',
      name: '溶血性贫血',
      shortName: '溶血',
      family: '红细胞破坏增加方向',
      plain: '红细胞过早破坏。网织红细胞、胆红素、LDH 和结合珠蛋白等指标有助于判断，但需要医生解释。',
      tone: 'hemolysis'
    },
    thalassemia: {
      id: 'thalassemia',
      name: '地中海贫血特征 / 血红蛋白病',
      shortName: '地贫特征',
      family: '小细胞性方向',
      plain: '遗传性血红蛋白异常可表现为小细胞性贫血。需要家族史、铁代谢和血红蛋白电泳等进一步评估。',
      tone: 'genetic'
    },
    other: {
      id: 'other',
      name: '其他正细胞性贫血 / 需进一步评估',
      shortName: '未定型',
      family: '需进一步分型',
      plain: '正细胞性贫血也可能与失血、肾病、骨髓疾病、药物或内分泌问题有关。血常规本身不足以定型。',
      tone: 'other'
    }
  };

  const SYMPTOMS = {
    fatigue: { label: '乏力', urgent: false },
    exertional_dyspnea: { label: '活动后气短', urgent: false },
    palpitations: { label: '心悸', urgent: false },
    dizziness: { label: '头晕', urgent: false },
    chest_pain: { label: '胸痛', urgent: 'emergency' },
    syncope: { label: '晕厥 / 眼前发黑', urgent: 'emergency' },
    resting_dyspnea: { label: '静息时呼吸困难', urgent: 'emergency' },
    confusion: { label: '意识模糊 / 反应迟钝', urgent: 'emergency' },
    jaundice: { label: '皮肤或眼白发黄', urgent: 'urgent' },
    dark_urine: { label: '深茶色尿', urgent: 'urgent' },
    paresthesia: { label: '手脚麻木 / 步态不稳', urgent: 'urgent' },
    weight_loss: { label: '近期不明原因消瘦', urgent: 'soon' },
    night_sweats: { label: '夜间盗汗', urgent: 'soon' },
    fever: { label: '发热', urgent: 'soon' },
    bleeding: { label: '近期明显出血（呕血、黑便或大量出血）', urgent: 'urgent' }
  };

  const HISTORIES = {
    heavy_periods: { label: '月经量多' },
    gi_bleeding: { label: '黑便 / 便血 / 呕血史' },
    vegan: { label: '长期素食或严格纯素' },
    thal_family: { label: '地中海贫血家族史 / 已知携带' },
    chronic_inflammation: { label: '慢性炎症或自身免疫病' },
    ckd: { label: '慢性肾病' },
    alcohol: { label: '长期大量饮酒' },
    thyroid_liver: { label: '甲状腺或肝脏疾病' },
    cytotoxic: { label: '化疗 / 免疫抑制 / 骨髓疾病史' }
  };

  const TESTS = {
    ferritin: {
      id: 'ferritin',
      label: '铁蛋白（Ferritin）',
      tag: '铁代谢',
      why: '评估体内铁储备。缺铁时通常降低，但炎症、肝病或肿瘤可使其升高。'
    },
    tsat: {
      id: 'tsat',
      label: '转铁蛋白饱和度（TSAT）',
      tag: '铁代谢',
      why: '反映可用于红细胞生成的铁。缺铁和慢性炎症都可能降低，需要与铁蛋白、CRP 一起解释。'
    },
    crp: {
      id: 'crp',
      label: 'C 反应蛋白（CRP）',
      tag: '炎症',
      why: '帮助判断铁蛋白是否受到炎症影响，并支持慢性病 / 炎症性贫血的评估。'
    },
    b12_folate: {
      id: 'b12_folate',
      label: '维生素 B12 + 叶酸',
      tag: '维生素',
      why: '大细胞性贫血、RDW 升高、长期素食或神经症状时的重要检查。不要自行补充后再倒推结果。'
    },
    hemolysis_panel: {
      id: 'hemolysis_panel',
      label: '网织红细胞、总胆红素、LDH、结合珠蛋白',
      tag: '溶血评估',
      why: '这些指标一起用于评估红细胞破坏和骨髓代偿，不能只看其中一项。'
    },
    direct_coombs: {
      id: 'direct_coombs',
      label: '直接抗人球蛋白试验（DAT / Coombs）',
      tag: '溶血评估',
      why: '用于评估免疫介导的溶血。是否需要应在医生判断溶血类型时决定。'
    },
    retic: {
      id: 'retic',
      label: '网织红细胞计数 / 比例',
      tag: '溶血评估',
      why: '反映骨髓对贫血的代偿反应，也可帮助区别生成不足和破坏/失血增加。'
    },
    peripheral_smear: {
      id: 'peripheral_smear',
      label: '外周血涂片',
      tag: '血液科',
      why: '观察红细胞大小、形态、碎片和异常细胞，是解释不典型血常规的重要补充。'
    },
    creatinine: {
      id: 'creatinine',
      label: '肌酐 / eGFR',
      tag: '肾功能',
      why: '慢性肾病患者可能因促红细胞生成素不足出现正细胞性贫血。'
    },
    thyroid_liver: {
      id: 'thyroid_liver',
      label: '甲状腺功能与肝功能',
      tag: '继发原因',
      why: '甲状腺疾病、肝病和酒精相关因素都可能导致大细胞或正细胞性贫血。'
    },
    hb_electrophoresis: {
      id: 'hb_electrophoresis',
      label: '血红蛋白电泳 / 地贫筛查',
      tag: '遗传性',
      why: '小细胞性贫血在缺铁证据不充分或存在家族史时，需要评估地中海贫血特征。'
    },
    gi_eval: {
      id: 'gi_eval',
      label: '消化道失血原因评估（由医生决定）',
      tag: '专科评估',
      why: '成年男性和绝经后女性出现缺铁性贫血时，医生通常会评估消化道慢性失血风险。'
    },
    gyn_eval: {
      id: 'gyn_eval',
      label: '妇科评估（月经过多）',
      tag: '专科评估',
      why: '月经过多是育龄女性缺铁性贫血的常见原因，建议与妇科医生讨论。'
    },
    heme_referral: {
      id: 'heme_referral',
      label: '血液科评估',
      tag: '专科评估',
      why: '重度贫血、两系以上细胞减少、不明原因大细胞贫血或怀疑溶血时，建议血液科进一步评估。'
    },
    repeat_cbc: {
      id: 'repeat_cbc',
      label: '按医生建议复查血常规',
      tag: '随访',
      why: '单次结果可能受脱水、输液、月经或检验波动影响；复查有助于判断趋势。'
    },
    pregnancy_care: {
      id: 'pregnancy_care',
      label: '联系产科 / 孕期保健团队',
      tag: '孕期',
      why: '妊娠期贫血的判断与处理需要结合孕周、铁储备和产科情况，请联系产科团队。'
    }
  };

  const EMERGENCY_SIGNS = [
    '胸痛、晕厥或静息时明显呼吸困难',
    '意识改变、抽搐或极度虚弱',
    '呕血、黑便或大量阴道出血',
    '面色极度苍白伴冷汗、心跳明显加快',
    '疑似急性溶血并出现黄疸、深色尿、发热或腰痛'
  ];

  const DO_NOT = [
    '不要在医生确认缺铁前自行服用铁剂。未缺铁时补铁无益，过量铁可能损伤肝脏和心脏。',
    '不要自行使用大剂量维生素 B12 或叶酸“试着治一治”；叶酸单用可能掩盖 B12 缺乏，延误神经系统问题。',
    '不要仅凭一次血常规或本工具的分型结果停用处方药、改变治疗方案。',
    '不要忽略活动性出血、黑便、呕血或不明原因消瘦；这些需要医生尽快评估。'
  ];

  const REFERENCE = {
    mcv: { low: 80, high: 100, label: '80–100 fL' },
    mch: { low: 27, high: 34, label: '27–34 pg' },
    rdw: { low: 11.5, high: 14.5, label: '约 11.5–14.5%' },
    wbc: { low: 4, high: 10, label: '约 4.0–10.0 ×10⁹/L' },
    plt: { low: 150, high: 400, label: '约 150–400 ×10⁹/L' }
  };

  /**
   * Synthetic teaching examples. These are not real patients.
   */
  const EXAMPLES = [
    {
      id: 'ida',
      label: '小细胞 · 疑似缺铁',
      subtitle: '32 岁女性，月经过多',
      data: {
        sex: 'female', age: 32, pregnant: false, hb: 92, hbUnit: 'g/L',
        mcv: 72, rbc: 4.9, rdw: 16.8, wbc: 5.8, plt: 286,
        ferritin: 8, tsat: 8, crp: 2.1,
        symptoms: ['fatigue', 'palpitations'], histories: ['heavy_periods']
      }
    },
    {
      id: 'megaloblastic',
      label: '大细胞 · B12 / 叶酸',
      subtitle: '67 岁男性，手脚麻木',
      data: {
        sex: 'male', age: 67, pregnant: false, hb: 103, hbUnit: 'g/L',
        mcv: 113, rbc: 2.8, rdw: 17.4, wbc: 4.1, plt: 162,
        b12: 120, folate: 5.1, reticulocyte: 1.1,
        symptoms: ['fatigue', 'paresthesia'], histories: []
      }
    },
    {
      id: 'hemolytic',
      label: '溶血线索',
      subtitle: '28 岁女性，黄疸、深色尿',
      data: {
        sex: 'female', age: 28, pregnant: false, hb: 89, hbUnit: 'g/L',
        mcv: 98, rbc: 3.1, rdw: 16.2, wbc: 7.2, plt: 242,
        ferritin: 120, tsat: 32, reticulocyte: 8.4,
        bilirubin: 44, ldh: 520, haptoglobin: 0.15, crp: 3,
        symptoms: ['jaundice', 'dark_urine', 'fatigue'], histories: []
      }
    },
    {
      id: 'acd',
      label: '正细胞 · 慢性炎症',
      subtitle: '74 岁男性，慢性肾病',
      data: {
        sex: 'male', age: 74, pregnant: false, hb: 104, hbUnit: 'g/L',
        mcv: 88, rbc: 3.5, rdw: 14.3, wbc: 6.6, plt: 215,
        ferritin: 220, tsat: 13, crp: 36, creatinine: 148,
        symptoms: ['fatigue'], histories: ['ckd', 'chronic_inflammation']
      }
    },
    {
      id: 'thalassemia',
      label: '小细胞 · 地贫线索',
      subtitle: '25 岁女性，地贫家族史',
      data: {
        sex: 'female', age: 25, pregnant: false, hb: 108, hbUnit: 'g/L',
        mcv: 68, rbc: 5.6, rdw: 13.8, ferritin: 45, tsat: 30,
        symptoms: [], histories: ['thal_family']
      }
    },
    {
      id: 'normal',
      label: '无贫血 · 普通血常规',
      subtitle: '30 岁女性，常规体检',
      data: {
        sex: 'female', age: 30, pregnant: false, hb: 134, hbUnit: 'g/L',
        mcv: 90, rbc: 4.7, rdw: 13.2, wbc: 6.4, plt: 240,
        symptoms: [], histories: []
      }
    }
  ];

  class ValidationError extends Error {
    constructor(message, fields = {}) {
      super(message);
      this.name = 'ValidationError';
      this.fields = fields;
    }
  }

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const round = (value, digits = 1) => {
    if (!Number.isFinite(value)) return null;
    const factor = 10 ** digits;
    return Math.round(value * factor) / factor;
  };

  function parseNumber(value) {
    if (value === null || value === undefined || String(value).trim() === '') return null;
    const normalized = String(value).replace(/,/g, '.').trim();
    const number = Number(normalized);
    return Number.isFinite(number) ? number : NaN;
  }

  function normalizeArray(value, allowed) {
    if (!Array.isArray(value)) return [];
    return [...new Set(value.filter(item => Object.prototype.hasOwnProperty.call(allowed, item)))];
  }

  const NUMERIC_FIELDS = {
    mcv: { label: 'MCV', min: 30, max: 180, unit: 'fL' },
    rbc: { label: 'RBC', min: 0.3, max: 12, unit: '×10¹²/L' },
    rdw: { label: 'RDW-CV', min: 5, max: 40, unit: '%' },
    mch: { label: 'MCH', min: 5, max: 60, unit: 'pg' },
    wbc: { label: '白细胞计数', min: 0.05, max: 200, unit: '×10⁹/L' },
    plt: { label: '血小板计数', min: 1, max: 2000, unit: '×10⁹/L' },
    ferritin: { label: '铁蛋白', min: 0, max: 10000, unit: 'ng/mL' },
    tsat: { label: '转铁蛋白饱和度', min: 0, max: 100, unit: '%' },
    b12: { label: '维生素 B12', min: 0, max: 5000, unit: 'pg/mL' },
    folate: { label: '叶酸', min: 0, max: 100, unit: 'ng/mL' },
    reticulocyte: { label: '网织红细胞', min: 0, max: 60, unit: '%' },
    bilirubin: { label: '总胆红素', min: 0, max: 1500, unit: 'μmol/L' },
    ldh: { label: 'LDH', min: 0, max: 20000, unit: 'U/L' },
    haptoglobin: { label: '结合珠蛋白', min: 0, max: 10, unit: 'g/L' },
    crp: { label: 'C 反应蛋白', min: 0, max: 800, unit: 'mg/L' },
    creatinine: { label: '肌酐', min: 10, max: 2000, unit: 'μmol/L' }
  };

  function normalizeInput(raw = {}) {
    const fields = {};
    const warnings = [];
    const sex = raw.sex === 'male' || raw.sex === 'female' ? raw.sex : null;
    if (!sex) fields.sex = '请选择用于贫血参考范围的生理性别。';

    let age = parseNumber(raw.age);
    if (!Number.isFinite(age)) fields.age = '请输入有效的年龄。';
    else if (age < ADULT_MIN_AGE || age > 120) fields.age = '本工具目前仅支持 18–120 岁成人。';

    let hb = parseNumber(raw.hb);
    const hbUnit = raw.hbUnit === 'g/dL' ? 'g/dL' : 'g/L';
    if (!Number.isFinite(hb)) fields.hb = '请输入血红蛋白数值。';
    else {
      if (hbUnit === 'g/dL') hb *= 10;
      if (hb < 10 || hb > 300) {
        fields.hb = hbUnit === 'g/L'
          ? '请输入 10–300 g/L 之间的血红蛋白值；如为 1–30，可能使用了 g/dL。'
          : '请输入 1–30 g/dL 之间的血红蛋白值。';
      }
    }

    const optional = {};
    for (const [key, rule] of Object.entries(NUMERIC_FIELDS)) {
      const parsed = parseNumber(raw[key]);
      if (parsed === null) {
        optional[key] = null;
        continue;
      }
      if (!Number.isFinite(parsed) || parsed < rule.min || parsed > rule.max) {
        fields[key] = `请输入 ${rule.min}–${rule.max} ${rule.unit} 之间的数值。`;
      } else {
        optional[key] = parsed;
      }
    }
    if (optional.mcv == null && !fields.mcv) {
      fields.mcv = '请输入 MCV（平均红细胞体积）。';
    }

    const pregnant = Boolean(raw.pregnant);
    if (pregnant && sex === 'male') fields.pregnant = '男性不可设置为妊娠状态。';

    if (Object.keys(fields).length) {
      throw new ValidationError('部分输入需要修正。', fields);
    }

    const symptoms = normalizeArray(raw.symptoms, SYMPTOMS);
    const histories = normalizeArray(raw.histories || raw.history, HISTORIES);

    if (hbUnit === 'g/L' && hb < 30) {
      warnings.push('血红蛋白数值极低。请先确认单位是否正确；如确为 g/L，请立即联系医生或急诊。');
    }
    if (hb > 200) warnings.push('血红蛋白明显升高，可能与脱水、慢性缺氧或其他情况有关，请以医生解释为准。');
    if (sex === 'female' && pregnant && age >= 50) warnings.push('请确认年龄与妊娠信息是否填写正确。');
    if (raw.mch == null && optional.rbc == null) warnings.push('未填写 RBC，无法计算 MCH；低色素判断可能不完整。');
    if (optional.rdw == null) warnings.push('未填写 RDW，缺铁与地贫特征的区分能力会下降。');

    const mch = optional.mch != null ? optional.mch : optional.rbc ? hb / optional.rbc : null;
    const mentzer = optional.rbc ? optional.mcv / optional.rbc : null;

    return {
      sex,
      age,
      pregnant,
      hb: round(hb, 1),
      hbUnit,
      mcv: round(optional.mcv, 1),
      rbc: optional.rbc,
      rdw: optional.rdw,
      mch: mch != null ? round(mch, 1) : null,
      mchDerived: optional.mch == null && mch != null,
      mentzer: mentzer != null ? round(mentzer, 2) : null,
      wbc: optional.wbc,
      plt: optional.plt,
      ferritin: optional.ferritin,
      tsat: optional.tsat,
      b12: optional.b12,
      folate: optional.folate,
      reticulocyte: optional.reticulocyte,
      bilirubin: optional.bilirubin,
      ldh: optional.ldh,
      haptoglobin: optional.haptoglobin,
      crp: optional.crp,
      creatinine: optional.creatinine,
      symptoms,
      histories,
      warnings
    };
  }

  function anemiaThreshold(sex, pregnant) {
    if (pregnant) return 110;
    return sex === 'male' ? 130 : 120;
  }

  function classifySeverity(hb, threshold, pregnant) {
    if (hb >= threshold) {
      return {
        id: 'none',
        label: '未达到贫血阈值',
        tone: 'normal',
        detail: `血红蛋白不低于 ${threshold} g/L。`
      };
    }
    if (pregnant) {
      if (hb < 70) return { id: 'severe', label: '重度贫血', tone: 'critical', detail: '妊娠期血红蛋白低于 70 g/L。' };
      if (hb < 100) return { id: 'moderate', label: '中度贫血', tone: 'warning', detail: '妊娠期血红蛋白 70–99 g/L。' };
      return { id: 'mild', label: '轻度贫血', tone: 'caution', detail: '妊娠期血红蛋白 100–109 g/L。' };
    }
    if (hb < 80) return { id: 'severe', label: '重度贫血', tone: 'critical', detail: '成人血红蛋白低于 80 g/L。' };
    if (hb < 110) return { id: 'moderate', label: '中度贫血', tone: 'warning', detail: '成人血红蛋白 80–109 g/L。' };
    return { id: 'mild', label: '轻度贫血', tone: 'caution', detail: '血红蛋白低于贫血阈值但高于 110 g/L。' };
  }

  function classicSymptoms(input) {
    return input.symptoms.some(key => ['chest_pain', 'syncope', 'resting_dyspnea', 'confusion'].includes(key));
  }

  function makeEvidence(id, group, title, detail, effects, options = {}) {
    return {
      id,
      group,
      title,
      detail,
      effects,
      directFor: options.directFor || null,
      important: Boolean(options.important)
    };
  }

  function buildReasoning(input, context) {
    const baseScores = { ida: 5, acd: 5, megaloblastic: 3, hemolytic: 3, thalassemia: 3, other: 5 };
    const scores = { ...baseScores };
    const direct = new Set();
    const evidence = [];

    const add = entry => {
      evidence.push(entry);
      for (const [condition, weight] of Object.entries(entry.effects || {})) {
        if (Object.prototype.hasOwnProperty.call(scores, condition)) scores[condition] += weight;
      }
      if (entry.directFor) direct.add(entry.directFor);
    };

    // Morphology ------------------------------------------------------------
    if (input.mcv < REFERENCE.mcv.low) {
      add(makeEvidence(
        'mcv-low', '形态学', `MCV ${input.mcv.toFixed(1)} fL`,
        '低于 80 fL，提示小细胞性。缺铁和地中海贫血特征是最常见的两个方向，慢性病贫血也可呈小细胞性。',
        { ida: 20, thalassemia: 14, acd: 6, megaloblastic: -10 },
        { important: true }
      ));
    } else if (input.mcv > REFERENCE.mcv.high) {
      add(makeEvidence(
        'mcv-high', '形态学', `MCV ${input.mcv.toFixed(1)} fL`,
        '高于 100 fL，提示大细胞性。应优先考虑 B12 / 叶酸问题，也要结合酒精、肝病、甲状腺和药物因素。',
        { megaloblastic: 26, hemolytic: 6, other: 8, ida: -14 },
        { important: true }
      ));
    } else {
      add(makeEvidence(
        'mcv-normal', '形态学', `MCV ${input.mcv.toFixed(1)} fL`,
        '位于 80–100 fL 的正细胞范围。正细胞性贫血可见于慢性病、溶血、失血、肾病或早期 / 混合性营养缺乏。',
        { acd: 7, hemolytic: 7, other: 8, ida: 2, megaloblastic: 1 }
      ));
    }

    if (input.mch != null) {
      if (input.mch < REFERENCE.mch.low) {
        add(makeEvidence(
          'mch-low', '形态学', `MCH ${input.mch.toFixed(1)} pg`,
          '低于 27 pg，提示低色素性，常与缺铁或血红蛋白病相关。',
          { ida: 12, thalassemia: 10, acd: 2, megaloblastic: -5 },
          { important: true }
        ));
      } else if (input.mch > REFERENCE.mch.high) {
        add(makeEvidence(
          'mch-high', '形态学', `MCH ${input.mch.toFixed(1)} pg`,
          '高于 34 pg，可见于大细胞性改变；需结合 MCV、B12、叶酸及其他原因判断。',
          { megaloblastic: 4, other: 2, ida: -5 }
        ));
      }
    }

    if (input.rdw != null) {
      if (input.rdw > REFERENCE.rdw.high) {
        add(makeEvidence(
          'rdw-high', '形态学', `RDW ${input.rdw.toFixed(1)}%`,
          '红细胞大小差异增大。缺铁、巨幼细胞性贫血、溶血或混合性缺乏都可能出现 RDW 升高。',
          { ida: 10, megaloblastic: 8, hemolytic: 5, other: 2, thalassemia: -5 },
          { important: true }
        ));
      } else {
        add(makeEvidence(
          'rdw-normal', '形态学', `RDW ${input.rdw.toFixed(1)}%`,
          'RDW 在常见参考范围内。地贫特征常表现为小细胞但 RDW 相对不高；缺铁早期也可能 RDW 尚未升高。',
          { thalassemia: 7, acd: 3, ida: -4 }
        ));
      }
    }

    if (input.mentzer != null && input.mcv < REFERENCE.mcv.low) {
      if (input.mentzer < 13) {
        add(makeEvidence(
          'mentzer-low', '形态学', `Mentzer 指数 ${input.mentzer}`,
          'MCV/RBC < 13 时更偏向地中海贫血筛查线索，但缺铁时也可能出现，不能据此诊断。',
          { thalassemia: 15, ida: 3 },
          { important: true }
        ));
      } else {
        add(makeEvidence(
          'mentzer-high', '形态学', `Mentzer 指数 ${input.mentzer}`,
          'MCV/RBC ≥ 13 更常见于缺铁方向，但所有指数都只是筛查线索。',
          { ida: 6, thalassemia: -4 }
        ));
      }
    }

    // Iron / inflammation ---------------------------------------------------
    if (input.ferritin != null) {
      if (input.ferritin < 15) {
        add(makeEvidence(
          'ferritin-very-low', '铁代谢', `铁蛋白 ${round(input.ferritin, 1)} ng/mL`,
          '明显降低，提供较强的缺铁支持。仍需医生结合病史和失血风险解释。',
          { ida: 42, acd: -15 },
          { directFor: 'ida', important: true }
        ));
      } else if (input.ferritin < 30) {
        add(makeEvidence(
          'ferritin-low', '铁代谢', `铁蛋白 ${round(input.ferritin, 1)} ng/mL`,
          '低于常用的缺铁支持阈值。炎症可使铁蛋白升高，但低值通常仍支持铁储备不足。',
          { ida: 32, acd: -8 },
          { directFor: 'ida', important: true }
        ));
      } else if (input.ferritin < 100) {
        add(makeEvidence(
          'ferritin-borderline', '铁代谢', `铁蛋白 ${round(input.ferritin, 1)} ng/mL`,
          '位于不确定区间。铁蛋白是急性期反应物，炎症时可能被抬高；需要结合 TSAT、CRP 和临床情况。',
          { ida: 10, acd: 2 }
        ));
      } else {
        add(makeEvidence(
          'ferritin-high', '铁代谢', `铁蛋白 ${round(input.ferritin, 1)} ng/mL`,
          '铁储备不低，单纯缺铁的可能性下降。炎症、肝病或肿瘤也可使铁蛋白升高，需要结合 CRP 和 TSAT。',
          { ida: -16, acd: 13 },
          { important: true }
        ));
      }
    }

    if (input.tsat != null) {
      if (input.tsat < 10) {
        add(makeEvidence(
          'tsat-very-low', '铁代谢', `TSAT ${round(input.tsat, 1)}%`,
          '明显偏低。缺铁和慢性炎症都可出现低 TSAT；必须与铁蛋白、CRP 联合解释。',
          { ida: 16, acd: 4 },
          { important: true }
        ));
      } else if (input.tsat < 20) {
        add(makeEvidence(
          'tsat-low', '铁代谢', `TSAT ${round(input.tsat, 1)}%`,
          '低于 20%，提示铁供应可能不足；缺铁和慢性炎症均可能出现。',
          { ida: 9, acd: 7 },
          { important: true }
        ));
      } else {
        add(makeEvidence(
          'tsat-normal', '铁代谢', `TSAT ${round(input.tsat, 1)}%`,
          '未处于常见低值范围，单纯铁供应不足的可能性相对下降。',
          { ida: -5, acd: -4 }
        ));
      }
    }

    if (input.crp != null) {
      if (input.crp > 10) {
        add(makeEvidence(
          'crp-high', '炎症', `CRP ${round(input.crp, 1)} mg/L`,
          '炎症指标升高。铁蛋白可能因炎症而升高，TSAT 也可能降低；这支持慢性病 / 炎症相关机制，但不能排除并存的缺铁。',
          { acd: input.crp > 50 ? 21 : 16 },
          { important: true }
        ));
      } else if (input.crp > 3) {
        add(makeEvidence(
          'crp-mild', '炎症', `CRP ${round(input.crp, 1)} mg/L`,
          '轻度升高。可能影响铁蛋白解释，但单凭 CRP 不能确定贫血类型。',
          { acd: 3 }
        ));
      }
    }

    if (input.creatinine != null) {
      const upper = input.sex === 'male' ? 110 : 100;
      if (input.creatinine > upper) {
        add(makeEvidence(
          'creatinine-high', '炎症与器官', `肌酐 ${round(input.creatinine, 1)} μmol/L`,
          '高于常用成人参考上限。肾功能异常是正细胞性贫血和慢性病贫血的一个背景因素；具体需结合 eGFR。',
          { acd: 6, other: 2 }
        ));
      }
    }

    if (input.histories.includes('heavy_periods')) {
      add(makeEvidence(
        'history-heavy-periods', '临床线索', '月经过多',
        '长期或近期月经过多会增加铁丢失，支持缺铁方向的评估，但不能单独确认缺铁。',
        { ida: 14 },
        { important: true }
      ));
    }
    if (input.histories.includes('gi_bleeding')) {
      add(makeEvidence(
        'history-gi-bleeding', '临床线索', '黑便 / 便血 / 呕血史',
        '可能提示消化道失血。请把这一点主动告知医生；是否需要急诊取决于出血量和当前症状。',
        { ida: 16 },
        { important: true }
      ));
    }
    if (input.histories.includes('chronic_inflammation') || input.histories.includes('ckd')) {
      add(makeEvidence(
        'history-chronic',
        '临床线索',
        input.histories.includes('ckd') ? '慢性肾病病史' : '慢性炎症 / 自身免疫病史',
        '慢性疾病可通过炎症、铁利用障碍或促红细胞生成素不足导致贫血。仍需先排除并存的营养性缺乏。',
        { acd: 12 },
        { important: true }
      ));
    }
    if (input.histories.includes('thal_family')) {
      add(makeEvidence(
        'history-thal', '临床线索', '地中海贫血家族史 / 已知携带',
        '增加地贫特征的先验可能性。是否携带需要血红蛋白电泳和遗传咨询确认。',
        { thalassemia: 12 },
        { important: true }
      ));
    }

    // Vitamins --------------------------------------------------------------
    if (input.b12 != null) {
      if (input.b12 < 100) {
        add(makeEvidence(
          'b12-very-low', '维生素', `维生素 B12 ${round(input.b12, 0)} pg/mL`,
          '明显低于常见参考范围。B12 缺乏可引起大细胞性贫血和神经系统损害，应由医生尽快评估。',
          { megaloblastic: 46 },
          { directFor: 'megaloblastic', important: true }
        ));
      } else if (input.b12 < 200) {
        add(makeEvidence(
          'b12-low', '维生素', `维生素 B12 ${round(input.b12, 0)} pg/mL`,
          '低于常用参考下限，支持 B12 缺乏方向；需要结合临床表现和医生采用的实验室切点。',
          { megaloblastic: 36 },
          { directFor: 'megaloblastic', important: true }
        ));
      } else if (input.b12 < 300) {
        add(makeEvidence(
          'b12-borderline', '维生素', `维生素 B12 ${round(input.b12, 0)} pg/mL`,
          '处于部分实验室的临界区间。B12 的可解释范围因检测方法而异，医生可能结合 MMA / 同型半胱氨酸判断。',
          { megaloblastic: 10 }
        ));
      } else {
        add(makeEvidence(
          'b12-normal', '维生素', `维生素 B12 ${round(input.b12, 0)} pg/mL`,
          'B12 不低，单纯 B12 缺乏的可能性下降。',
          { megaloblastic: -4 }
        ));
      }
    }
    if (input.folate != null) {
      if (input.folate < 3) {
        add(makeEvidence(
          'folate-low', '维生素', `叶酸 ${round(input.folate, 2)} ng/mL`,
          '低于常用参考范围，支持叶酸缺乏方向。需要医生同时排除 B12 缺乏。',
          { megaloblastic: 30 },
          { directFor: 'megaloblastic', important: true }
        ));
      } else if (input.folate < 4) {
        add(makeEvidence(
          'folate-borderline', '维生素', `叶酸 ${round(input.folate, 2)} ng/mL`,
          '处于部分实验室的临界区间。需要结合饮食、饮酒、吸收情况和 B12 结果。',
          { megaloblastic: 10 }
        ));
      }
    }

    if (input.symptoms.includes('paresthesia')) {
      add(makeEvidence(
        'symptom-neuro', '临床线索', '手脚麻木 / 步态不稳',
        '出现神经系统症状时，B12 缺乏的可能性更值得优先评估，应尽快就医。',
        { megaloblastic: 10 },
        { important: true }
      ));
    }
    if (input.histories.includes('vegan')) {
      add(makeEvidence(
        'history-vegan', '临床线索', '长期素食 / 严格纯素',
        '维生素 B12 的主要饮食来源有限，长期纯素饮食会增加 B12 缺乏风险。',
        { megaloblastic: 5 }
      ));
    }

    // Hemolysis -------------------------------------------------------------
    if (input.reticulocyte != null) {
      if (input.reticulocyte > 2.5) {
        add(makeEvidence(
          'retic-high', '溶血与失血', `网织红细胞 ${round(input.reticulocyte, 1)}%`,
          '网织红细胞升高说明骨髓在增加生成。这既可见于溶血，也可见于失血或治疗后恢复，需要结合其他指标。',
          { hemolytic: 16 },
          { important: true }
        ));
      } else if (input.reticulocyte < 0.5) {
        add(makeEvidence(
          'retic-low', '溶血与失血', `网织红细胞 ${round(input.reticulocyte, 1)}%`,
          '网织红细胞偏低，骨髓代偿不明显；这更支持生成不足，但需结合贫血程度和校正后的网织红细胞指数。',
          { hemolytic: -5, other: 3 }
        ));
      }
    }
    if (input.bilirubin != null && input.bilirubin > 21) {
      add(makeEvidence(
        'bilirubin-high', '溶血与失血', `总胆红素 ${round(input.bilirubin, 1)} μmol/L`,
        '总胆红素升高可能由溶血、肝病或其他原因导致。需要结合直接 / 间接胆红素、LDH 和结合珠蛋白。',
        { hemolytic: input.bilirubin > 34 ? 13 : 10 },
        { important: true }
      ));
    }
    if (input.ldh != null && input.ldh > 250) {
      add(makeEvidence(
        'ldh-high', '溶血与失血', `LDH ${round(input.ldh, 0)} U/L`,
        'LDH 升高可见于溶血，也见于组织损伤或其他疾病；实验室参考上限不同，需结合其他溶血指标。',
        { hemolytic: 5 }
      ));
    }
    if (input.haptoglobin != null && input.haptoglobin < 0.3) {
      add(makeEvidence(
        'haptoglobin-low', '溶血与失血', `结合珠蛋白 ${round(input.haptoglobin, 2)} g/L`,
        '结合珠蛋白降低是血管内溶血的支持证据之一，但也可能受肝功能和检测方法影响。',
        { hemolytic: 13 },
        { important: true, directFor: input.reticulocyte != null && input.reticulocyte > 2.5 ? 'hemolytic' : null }
      ));
    }
    if (input.symptoms.includes('jaundice') || input.symptoms.includes('dark_urine')) {
      add(makeEvidence(
        'symptom-hemolysis', '临床线索', input.symptoms.includes('jaundice') ? '黄疸' : '深色尿',
        '黄疸或深茶色尿可能与红细胞破坏增加有关。若同时出现乏力加重、发热、腰痛或心悸，应尽快就医。',
        { hemolytic: 8 },
        { important: true }
      ));
    }

    const hemolysisMarkers = [
      input.reticulocyte != null && input.reticulocyte > 2.5,
      input.bilirubin != null && input.bilirubin > 21,
      input.haptoglobin != null && input.haptoglobin < 0.3,
      input.ldh != null && input.ldh > 250
    ].filter(Boolean).length;
    if (hemolysisMarkers >= 2 && input.reticulocyte != null && input.reticulocyte > 2.5) {
      direct.add('hemolytic');
    }

    // Other and red flags ---------------------------------------------------
    if (input.wbc != null && input.wbc < 4) {
      add(makeEvidence(
        'wbc-low', '血细胞组合', `白细胞 ${round(input.wbc, 1)} ×10⁹/L`,
        '白细胞减少可能提示感染、药物、免疫或骨髓问题；若同时有贫血或血小板减少，应尽快由医生评估。',
        { other: 7 },
        { important: true }
      ));
    }
    if (input.plt != null && input.plt < 150) {
      add(makeEvidence(
        'plt-low', '血细胞组合', `血小板 ${round(input.plt, 0)} ×10⁹/L`,
        '血小板减少可能与感染、免疫、药物或骨髓疾病有关；需要结合其他血细胞和出血风险判断。',
        { other: 7 },
        { important: true }
      ));
    }
    if (input.age >= 65 && input.mcv > REFERENCE.mcv.high) {
      add(makeEvidence(
        'older-macrocytosis', '临床线索', `${input.age} 岁 + 大细胞性`,
        '年龄较大且出现大细胞性贫血时，需要医生更仔细地排除药物、酒精、肝病、甲状腺疾病和骨髓问题。',
        { other: 8 }
      ));
    }
    if (input.histories.includes('alcohol')) {
      add(makeEvidence(
        'history-alcohol', '临床线索', '长期大量饮酒',
        '酒精可导致大细胞改变、叶酸缺乏并影响肝脏；具体机制需要医生结合其他指标判断。',
        { other: 7, megaloblastic: 2 }
      ));
    }
    if (input.histories.includes('thyroid_liver')) {
      add(makeEvidence(
        'history-thyroid-liver', '临床线索', '甲状腺或肝脏疾病',
        '甲状腺和肝脏疾病均可能导致大细胞或正细胞性贫血。',
        { other: 6 }
      ));
    }
    if (input.histories.includes('cytotoxic')) {
      add(makeEvidence(
        'history-cytotoxic', '临床线索', '化疗 / 免疫抑制 / 骨髓疾病史',
        '这类背景会改变贫血的评估路径；需要血液科结合原发病和用药判断。',
        { other: 12 },
        { important: true }
      ));
    }
    if (input.symptoms.includes('weight_loss') || input.symptoms.includes('night_sweats')) {
      add(makeEvidence(
        'symptom-b', '临床线索', input.symptoms.includes('weight_loss') ? '近期消瘦' : '夜间盗汗',
        '贫血合并全身症状时，需要医生进一步评估慢性炎症、肿瘤或血液系统疾病。这不是单靠血常规能解释的。',
        { other: 6 },
        { important: true }
      ));
    }
    if (input.pregnant) {
      add(makeEvidence(
        'pregnancy-demand', '临床线索', '妊娠状态',
        '妊娠会增加铁需求，并改变血红蛋白的判定阈值；铁储备和产科情况应由医生一起评估。',
        { ida: 4 }
      ));
    }

    // Inflammatory iron pattern can be confirmatory for ACD only when both
    // inflammation and an iron-restricted pattern are present.
    const inflammatoryContext = (input.crp != null && input.crp > 10)
      || input.histories.includes('chronic_inflammation')
      || input.histories.includes('ckd')
      || (input.creatinine != null && input.creatinine > (input.sex === 'male' ? 110 : 100));
    if (inflammatoryContext && input.ferritin != null && input.ferritin >= 100) {
      direct.add('acd');
    }

    const clamped = {};
    for (const [key, value] of Object.entries(scores)) clamped[key] = clamp(Math.round(value), 0, 100);
    const rawScores = {};
    for (const [key, value] of Object.entries(scores)) rawScores[key] = Math.round(value);
    return { scores: clamped, rawScores, baseScores, evidence, direct };
  }

  // 把每个方向的总分拆回「基础分 + 各条证据的增减」，用于结果页的分数构成视图。
  // 总分经过 0–100 截断，因此这里同时给出未截断值，界面据此说明是否有封顶。
  function buildContributions(reasoning) {
    const map = {};
    for (const key of Object.keys(CONDITIONS)) {
      map[key] = {
        base: reasoning.baseScores[key],
        raw: reasoning.rawScores[key],
        total: reasoning.scores[key],
        capped: reasoning.rawScores[key] !== reasoning.scores[key],
        items: []
      };
    }
    for (const item of reasoning.evidence) {
      for (const [condition, delta] of Object.entries(item.effects || {})) {
        if (!map[condition]) continue;
        map[condition].items.push({
          id: item.id,
          group: item.group,
          title: item.title,
          delta
        });
      }
    }
    for (const key of Object.keys(map)) {
      map[key].items.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || a.id.localeCompare(b.id));
    }
    return map;
  }

  function makeDifferential(scores, evidence, direct) {
    const sorted = Object.keys(CONDITIONS)
      .map(id => {
        const supports = evidence
          .filter(entry => (entry.effects[id] || 0) > 0)
          .sort((a, b) => (b.effects[id] || 0) - (a.effects[id] || 0))
          .slice(0, 3)
          .map(entry => entry.title);
        return {
          ...CONDITIONS[id],
          id,
          score: scores[id],
          direct: direct.has(id),
          supports
        };
      })
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'zh-CN'));
    return sorted.map((item, index) => ({ ...item, rank: index + 1 }));
  }

  function makeConfidence(top, second, direct, input) {
    if (!top) {
      return {
        level: 'insufficient',
        label: '信息不足',
        tone: 'neutral',
        reason: '缺少足够的形态学或实验室证据。'
      };
    }
    const gap = top.score - (second?.score || 0);
    const hasDirect = direct.has(top.id);
    const hasKeyConfirm = hasDirect;
    const hasAnyIron = input.ferritin != null || input.tsat != null;
    const hasAnyVitamin = input.b12 != null || input.folate != null;
    const hasHem = input.reticulocyte != null || input.bilirubin != null || input.ldh != null || input.haptoglobin != null;

    if (top.id === 'other') {
      return {
        level: 'limited',
        label: '分型待定',
        tone: 'neutral',
        reason: '血常规和现有资料不足以支持一个明确方向，需要结合后续检查。'
      };
    }

    if (gap < 6 || top.score < 25) {
      return {
        level: 'limited',
        label: '证据有限',
        tone: 'caution',
        reason: '多个方向互相重叠，或输入资料不足以区分典型模式。'
      };
    }

    if (hasKeyConfirm && top.score >= 45 && gap >= 10) {
      return {
        level: 'high',
        label: '证据较充分',
        tone: 'good',
        reason: '存在更直接的实验室支持证据；这仍不是临床诊断，需要医生确认。'
      };
    }

    if (top.score >= 35 && gap >= 8) {
      let reason = '输入指标与这一方向较吻合，但仍缺乏可确认该类型的实验室证据。';
      if (top.id === 'ida' && !hasAnyIron) reason = '小细胞 / 低色素模式较典型，但缺少铁蛋白或 TSAT，不能确认缺铁。';
      if (top.id === 'megaloblastic' && !hasAnyVitamin) reason = '大细胞模式较明显，但缺少 B12 / 叶酸结果，需要进一步验证。';
      if (top.id === 'hemolytic' && !hasHem) reason = '存在溶血模式线索，但缺少网织红细胞或溶血指标。';
      if (top.id === 'acd') reason = '存在慢性病或炎症背景，但仍需铁代谢、CRP 与肾功能等共同判断。';
      if (top.id === 'thalassemia') reason = '小细胞模式符合地贫特征的筛查方向，但确诊需要血红蛋白电泳等检查。';
      return {
        level: 'moderate',
        label: '模式提示',
        tone: 'info',
        reason
      };
    }

    return {
      level: 'limited',
      label: '方向待验证',
      tone: 'caution',
      reason: '现有证据只能提供有限排序，建议补充关键化验后由医生解释。'
    };
  }

  function buildIndicators(input, anemia, morphology) {
    const mcvStatus = input.mcv < REFERENCE.mcv.low ? 'low' : input.mcv > REFERENCE.mcv.high ? 'high' : 'normal';
    const rdwStatus = input.rdw == null ? 'unknown' : input.rdw > REFERENCE.rdw.high ? 'high' : input.rdw < REFERENCE.rdw.low ? 'low' : 'normal';
    const mchStatus = input.mch == null ? 'unknown' : input.mch < REFERENCE.mch.low ? 'low' : input.mch > REFERENCE.mch.high ? 'high' : 'normal';
    const indicators = [
      {
        key: 'hb',
        code: 'HGB',
        label: '血红蛋白',
        value: input.hb,
        unit: 'g/L',
        status: anemia.present ? 'low' : 'normal',
        normalLow: anemia.threshold,
        normalHigh: null,
        normalLabel: `≥ ${anemia.threshold} g/L`,
        note: anemia.thresholdReason
      },
      {
        key: 'mcv',
        code: 'MCV',
        label: '平均红细胞体积',
        value: input.mcv,
        unit: 'fL',
        status: mcvStatus,
        normalLow: REFERENCE.mcv.low,
        normalHigh: REFERENCE.mcv.high,
        normalLabel: REFERENCE.mcv.label,
        note: morphology.label
      },
      {
        key: 'mch',
        code: 'MCH',
        label: '平均血红蛋白量',
        value: input.mch,
        unit: 'pg',
        status: mchStatus,
        normalLow: REFERENCE.mch.low,
        normalHigh: REFERENCE.mch.high,
        normalLabel: REFERENCE.mch.label,
        note: input.mchDerived ? '由 HGB ÷ RBC 估算' : '输入值'
      },
      {
        key: 'rdw',
        code: 'RDW',
        label: '红细胞分布宽度',
        value: input.rdw,
        unit: '%',
        status: rdwStatus,
        normalLow: REFERENCE.rdw.low,
        normalHigh: REFERENCE.rdw.high,
        normalLabel: REFERENCE.rdw.label,
        note: input.rdw == null ? '未填写' : input.rdw > REFERENCE.rdw.high ? '红细胞大小差异增大' : '大小差异未明显增大'
      }
    ];
    if (input.wbc != null) {
      indicators.push({
        key: 'wbc', code: 'WBC', label: '白细胞计数', value: input.wbc, unit: '×10⁹/L',
        status: input.wbc < REFERENCE.wbc.low ? 'low' : input.wbc > REFERENCE.wbc.high ? 'high' : 'normal',
        normalLow: REFERENCE.wbc.low, normalHigh: REFERENCE.wbc.high, normalLabel: REFERENCE.wbc.label,
        note: '不同实验室参考范围不同'
      });
    }
    if (input.plt != null) {
      indicators.push({
        key: 'plt', code: 'PLT', label: '血小板计数', value: input.plt, unit: '×10⁹/L',
        status: input.plt < REFERENCE.plt.low ? 'low' : input.plt > REFERENCE.plt.high ? 'high' : 'normal',
        normalLow: REFERENCE.plt.low, normalHigh: REFERENCE.plt.high, normalLabel: REFERENCE.plt.label,
        note: '不同实验室参考范围不同'
      });
    }
    return indicators;
  }

  function buildMorphology(input) {
    let id = 'normocytic';
    let label = '正细胞性';
    if (input.mcv < REFERENCE.mcv.low) {
      id = 'microcytic';
      label = input.mch != null && input.mch < REFERENCE.mch.low ? '小细胞低色素性' : '小细胞性';
    } else if (input.mcv > REFERENCE.mcv.high) {
      id = 'macrocytic';
      label = '大细胞性';
    }
    return {
      id,
      label,
      category: id === 'microcytic' ? '小细胞' : id === 'macrocytic' ? '大细胞' : '正细胞',
      mcv: input.mcv,
      mch: input.mch,
      rdw: input.rdw,
      hypochromic: input.mch != null && input.mch < REFERENCE.mch.low,
      rdwHigh: input.rdw != null && input.rdw > REFERENCE.rdw.high,
      mentzer: input.mentzer
    };
  }

  function buildUrgency(input, anemia, morphology, cytopenias) {
    const reasons = [];
    let level = 'none';

    const symptomUrgency = input.symptoms
      .map(key => ({ key, level: SYMPTOMS[key]?.urgent, label: SYMPTOMS[key]?.label }))
      .filter(item => item.level);
    if (symptomUrgency.some(item => item.level === 'emergency')) {
      level = 'emergency';
      for (const item of symptomUrgency.filter(item => item.level === 'emergency')) reasons.push(item.label);
    } else if (symptomUrgency.some(item => item.level === 'urgent')) {
      level = 'urgent';
      for (const item of symptomUrgency.filter(item => item.level === 'urgent')) reasons.push(item.label);
    } else if (symptomUrgency.some(item => item.level === 'soon') && ['none', 'routine'].includes(level)) {
      level = 'soon';
      for (const item of symptomUrgency.filter(item => item.level === 'soon')) reasons.push(item.label);
    }

    if (anemia.present) {
      if (input.hb < 70) {
        level = 'emergency';
        reasons.push(`血红蛋白 ${input.hb} g/L，属于极低范围`);
      } else if (anemia.severity.id === 'severe' && level !== 'emergency') {
        level = 'urgent';
        reasons.push('重度贫血');
      } else if (anemia.severity.id === 'moderate' && ['none', 'routine'].includes(level)) {
        level = 'soon';
        reasons.push('中度贫血');
      } else if (anemia.severity.id === 'mild' && level === 'none') {
        level = 'routine';
        reasons.push('轻度贫血');
      }
    }

    if (cytopenias.urgent) {
      level = level === 'emergency' ? level : 'urgent';
      reasons.push('白细胞或血小板明显减少');
    }
    if (input.pregnant && anemia.present) {
      if (level === 'none' || level === 'routine') level = 'soon';
      reasons.push('妊娠期贫血需要产科团队评估');
    }
    if (input.symptoms.includes('bleeding')) {
      level = level === 'emergency' ? level : 'urgent';
      reasons.push('近期明显出血');
    }

    const labels = {
      emergency: { label: '建议立即就医', tone: 'critical', detail: '存在需要紧急医疗评估的危险信号。请立即联系急救服务或前往急诊。' },
      urgent: { label: '建议尽快就医', tone: 'warning', detail: '建议尽快由医生评估，不要仅自行观察或补充补剂。' },
      soon: { label: '建议近期就医', tone: 'caution', detail: '建议近期预约医生，带上完整化验单并补充必要的检查。' },
      routine: { label: '可择期就医 / 复查', tone: 'info', detail: '目前未识别到需要急诊的危险信号，但仍建议由医生解释血常规并随访。' },
      none: { label: '目前无需按贫血处理', tone: 'normal', detail: '本次输入未达到贫血阈值，也未见明显紧急信号。如有症状或结果变化，请就医。' }
    };

    if (!anemia.present && level === 'none' && (morphology.id !== 'normocytic' || cytopenias.any)) {
      level = 'routine';
      reasons.push(morphology.id !== 'normocytic' ? `${morphology.label}形态学提示` : '血细胞计数异常');
    }

    return {
      level,
      ...labels[level],
      reasons: [...new Set(reasons)]
    };
  }

  function buildTests(input, context) {
    const { anemia, morphology, differential, confidence, urgency, cytopenias } = context;
    const recommended = [];
    const seen = new Set();

    const addTest = (id, priority, why, forCondition = null) => {
      if (seen.has(id)) return;
      seen.add(id);
      recommended.push({
        ...TESTS[id],
        priority,
        reason: why,
        forCondition
      });
    };

    const hasIron = input.ferritin != null || input.tsat != null;
    const hasB12 = input.b12 != null;
    const hasFolate = input.folate != null;
    const hasRetic = input.reticulocyte != null;
    const hasHemolysisMarkers = [input.bilirubin, input.ldh, input.haptoglobin].some(value => value != null);
    const hasInflammation = input.crp != null;
    const hasRenal = input.creatinine != null;
    const isMicro = morphology.id === 'microcytic';
    const isMacro = morphology.id === 'macrocytic';
    const isNormo = morphology.id === 'normocytic';
    const topId = differential[0]?.id;

    if (anemia.present || isMicro) {
      if (input.ferritin == null) {
        addTest('ferritin', 'high', '缺铁与慢性病贫血的区分需要铁储备信息；铁蛋白是核心指标，但炎症时可能被抬高。', 'ida');
      }
      if (input.tsat == null) {
        addTest('tsat', 'high', '与铁蛋白和 CRP 一起解释铁供应状态，尤其当铁蛋白处于不确定区间。', 'ida');
      }
      if (!hasInflammation) {
        addTest('crp', 'medium', '炎症会改变铁蛋白和 TSAT 的解释；建议与铁代谢一起评估。');
      }
    }

    if (isMacro || topId === 'megaloblastic' || input.symptoms.includes('paresthesia') || input.histories.includes('vegan')) {
      if (!hasB12 || !hasFolate) {
        addTest('b12_folate', 'high', '大细胞模式或相关线索需要 B12 和叶酸结果；两者应一起评估。', 'megaloblastic');
      }
    }

    if ((topId === 'hemolytic' || input.symptoms.includes('jaundice') || input.symptoms.includes('dark_urine') || (input.reticulocyte != null && input.reticulocyte > 2.5)) && (!hasRetic || !hasHemolysisMarkers)) {
      addTest('hemolysis_panel', 'high', '同时评估骨髓代偿和红细胞破坏；单独一项指标不足以解释溶血。', 'hemolytic');
    }
    if (topId === 'hemolytic' || context.hemolysisMarkers || input.symptoms.includes('jaundice') || input.symptoms.includes('dark_urine')) {
      addTest('direct_coombs', 'high', '当存在溶血线索时，医生可能用 DAT / Coombs 判断是否存在免疫介导的溶血。', 'hemolytic');
    }

    if (isNormo && anemia.present && !hasRenal) {
      addTest('creatinine', 'medium', '正细胞性贫血需要排除慢性肾病等促红细胞生成素不足的原因。');
    }
    if (isNormo && anemia.present && !hasInflammation) {
      addTest('crp', 'medium', '帮助识别慢性炎症背景，并解释铁代谢指标。');
    }

    if (!hasRetic && anemia.present && !isMicro) {
      addTest('retic', 'medium', '网织红细胞可帮助区分生成不足和失血 / 溶血代偿。');
    }

    if (isMacro && (!hasB12 || !hasFolate)) {
      addTest('peripheral_smear', 'medium', '大细胞性贫血、两系减少或形态不典型时，外周血涂片可提供额外线索。');
    }
    if (isMacro && ((hasB12 && input.b12 >= 200) || (hasFolate && input.folate >= 3)) && topId !== 'megaloblastic') {
      addTest('thyroid_liver', 'medium', 'B12 / 叶酸不支持时，需要评估甲状腺、肝脏、酒精和药物等大细胞原因。');
    }

    if ((isMicro && input.mentzer != null && input.mentzer < 13) || input.histories.includes('thal_family') || (isMicro && hasIron && input.ferritin != null && input.ferritin >= 30 && input.tsat != null && input.tsat >= 20)) {
      addTest('hb_electrophoresis', 'medium', '小细胞模式且缺铁证据不充分，或存在地贫家族史时，可用血红蛋白电泳评估地贫特征。', 'thalassemia');
    }

    if (topId === 'ida' && (input.sex === 'male' || (input.sex === 'female' && input.age >= 55))) {
      addTest('gi_eval', 'medium', '成人男性和绝经后女性的缺铁需要由医生评估慢性消化道失血风险。', 'ida');
    }
    if (input.histories.includes('heavy_periods')) {
      addTest('gyn_eval', 'medium', '月经过多可能是缺铁性贫血的原因之一，建议与妇科医生讨论。', 'ida');
    }
    if (input.pregnant) {
      addTest('pregnancy_care', 'high', '妊娠期贫血需要产科团队结合孕周、铁储备和其他指标综合处理。');
    }

    if (isMacro || cytopenias.any || (input.age >= 65 && anemia.present) || topId === 'hemolytic' || topId === 'other' || (anemia.present && confidence.level === 'limited')) {
      addTest('peripheral_smear', 'medium', '当贫血方向不典型、存在两系异常或年龄较大时，涂片有助于排除形态学线索。');
    }

    if (urgency.level === 'emergency' || urgency.level === 'urgent' || anemia.severity?.id === 'severe' || cytopenias.urgent || (input.age >= 65 && isMacro) || topId === 'hemolytic') {
      addTest('heme_referral', urgency.level === 'emergency' || anemia.severity?.id === 'severe' ? 'high' : 'medium', '重度、溶血、两系减少或病因不明确的贫血需要血液科评估。');
    }

    if (anemia.present && anemia.severity?.id !== 'severe' && (!hasIron || !hasRetic || isMicro || isMacro)) {
      addTest('repeat_cbc', 'consider', '复查血常规有助于确认趋势和排除一次性波动；具体时间请遵医嘱。');
    }

    const priorityOrder = { high: 0, medium: 1, consider: 2 };
    recommended.sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority]);
    return recommended;
  }

  function buildDataQuality(input, context) {
    const notes = [];
    const missing = [];
    if (input.rdw == null) {
      notes.push('未提供 RDW，红细胞大小异质性的信息缺失；缺铁、地贫和混合性缺乏的区分会更困难。');
      missing.push({ label: 'RDW-CV', importance: 'medium', detail: '补全 RDW 有助于解释形态学模式。' });
    }
    if (input.rbc == null) {
      notes.push('未提供 RBC，无法计算 Mentzer 指数；如果 MCV 偏小，可补充 RBC 后的筛查信息。');
    }
    if ((context.anemia.present || context.hasMorphologyAlert) && input.ferritin == null && input.tsat == null) {
      notes.push('缺少铁蛋白 / TSAT。仅凭血常规无法可靠区分缺铁、地贫特征和慢性病贫血。');
      missing.push({ label: '铁蛋白 + TSAT', importance: 'high', detail: '这是区分缺铁和慢性病 / 炎症性贫血的关键证据。' });
    }
    if ((input.b12 == null || input.folate == null) && (input.mcv > REFERENCE.mcv.high || input.symptoms.includes('paresthesia') || input.histories.includes('vegan'))) {
      notes.push('大细胞性、神经症状或饮食风险下，缺少 B12 / 叶酸结果会限制对巨幼细胞性贫血的判断。');
      missing.push({ label: '维生素 B12 + 叶酸', importance: 'high', detail: '大细胞性贫血需要这两项证据。' });
    }
    if (input.reticulocyte == null && context.anemia.present && (input.mcv >= REFERENCE.mcv.low || input.symptoms.includes('jaundice') || input.symptoms.includes('dark_urine'))) {
      notes.push('未提供网织红细胞。贫血的生成 / 破坏 / 失血方向仍不完整。');
      missing.push({ label: '网织红细胞', importance: 'medium', detail: '帮助判断骨髓是否在代偿。' });
    }
    if (input.crp == null && (context.anemia.present || context.hasMorphologyAlert || input.ferritin != null || input.tsat != null)) {
      notes.push('缺少 CRP；炎症可能影响铁蛋白和铁利用的解释。');
    }
    if (input.histories.includes('gi_bleeding')) {
      notes.push('你提供了消化道出血相关病史。无论贫血程度如何，都应让医生知道这一点。');
    }
    if (context.hemolysisMarkers && input.crp != null && input.ferritin != null && input.ferritin >= 100) {
      notes.push('高铁蛋白 + 炎症背景下，铁蛋白升高不能单独排除缺铁；应结合 TSAT、CRP 和医生判断。');
    }
    if (context.anemia.present && context.anemia.severity.id === 'severe') {
      notes.push('重度贫血属于需要尽快由医疗人员评估的情况，本工具不能替代急救或临床处理。');
    }
    return { notes: [...new Set(notes)], missing };
  }

  function buildCytopenias(input) {
    const wbcLow = input.wbc != null && input.wbc < REFERENCE.wbc.low;
    const pltLow = input.plt != null && input.plt < REFERENCE.plt.low;
    const any = wbcLow || pltLow;
    const urgent = (input.wbc != null && input.wbc < 3) || (input.plt != null && input.plt < 100);
    return {
      any,
      wbcLow,
      pltLow,
      bicytopenia: wbcLow && pltLow,
      urgent,
      labels: [
        ...(wbcLow ? ['白细胞减少'] : []),
        ...(pltLow ? ['血小板减少'] : [])
      ]
    };
  }

  function buildNarrative(input, context) {
    const { anemia, morphology, differential, confidence, tests, cytopenias } = context;
    const top = differential[0];
    const thresholdText = `${anemia.thresholdReason}为 ${anemia.threshold} g/L`;
    const morphText = morphology.id === 'microcytic' ? '小细胞性' : morphology.id === 'macrocytic' ? '大细胞性' : '正细胞性';
    let summary = '';

    if (anemia.present) {
      summary += `本次输入的血红蛋白为 ${input.hb} g/L。${thresholdText}；本次低于该阈值，因此提示${anemia.severity.label}。`;
      summary += ` MCV 为 ${input.mcv} fL，形态学模式为${morphText}${morphology.hypochromic ? '、低色素性' : ''}${morphology.rdwHigh ? '，RDW 增大' : ''}。`;
    } else {
      summary += `本次输入的血红蛋白为 ${input.hb} g/L。${thresholdText}；本次未低于该阈值，因此不按贫血处理。`;
      summary += ` MCV 为 ${input.mcv} fL，形态学上属于${morphText}。`;
    }
    if (cytopenias.any) {
      summary += ` 另外，${cytopenias.labels.join('和')}需要医生结合完整血常规一起解释。`;
    }

    if (differential.length && (anemia.present || context.hasMorphologyAlert || top.score >= 30)) {
      summary += top.id === 'other'
        ? ' 现有资料不足以支持一个明确的贫血类型，建议补充关键检查后由医生解释。'
        : ` 在现有资料下，${top.name}是相对更值得优先评估的方向，但“${confidence.label}”不等于确诊。`;
    }

    if (top && !top.direct && ['moderate'].includes(confidence.level)) {
      summary += ` ${confidence.reason}`;
    }
    if (tests.length) {
      summary += ` 建议和医生讨论的关键检查包括${tests.slice(0, 3).map(test => test.label).join('、')}。`;
    }

    const headline = !anemia.present
      ? (morphology.id === 'normocytic' ? '未达到贫血阈值' : `未达贫血阈值 · ${morphology.label}形态`)
      : top?.id === 'ida'
        ? (morphology.id === 'microcytic' ? '小细胞性模式 · 缺铁是最需要评估的方向' : '缺铁仍然是需要优先排除的方向')
        : top?.id === 'megaloblastic'
          ? '大细胞性模式 · 优先评估 B12 / 叶酸'
          : top?.id === 'hemolytic'
            ? '溶血线索需要优先排除'
            : top?.id === 'thalassemia'
              ? '小细胞性模式 · 需要排除地贫特征'
              : top?.id === 'acd'
                ? `${morphology.label}模式 · 慢性病 / 炎症因素需要评估`
                : top?.id === 'other'
                  ? `${morphology.category}性贫血 · 分型方向仍需更多证据`
                  : '贫血分型需要进一步检查';

    return {
      headline,
      summary,
      shortSummary: `${anemia.present ? anemia.severity.label : '未达到贫血阈值'} · MCV ${input.mcv} fL · ${morphology.label}`,
      plain: anemia.present
        ? '这不是一个最终诊断。血常规只能提供方向和线索，明确的贫血类型通常需要铁代谢、维生素或溶血相关检查，并由医生结合症状和病史判断。'
        : '血常规数值未达到成人贫血阈值，但单次结果不能代替医生评估；如有症状或形态学异常，仍建议随访。'
    };
  }

  function makeRedFlags(input, context) {
    const reasons = [];
    for (const key of input.symptoms) {
      const symptom = SYMPTOMS[key];
      if (symptom?.urgent === 'emergency') reasons.push({ text: symptom.label, level: 'emergency' });
    }
    if (input.hb < 70) reasons.push({ text: `血红蛋白极低（${input.hb} g/L）`, level: 'emergency' });
    if (input.symptoms.includes('jaundice') || input.symptoms.includes('dark_urine')) reasons.push({ text: '黄疸或深色尿，需排除急性溶血', level: 'urgent' });
    if (context.cytopenias.urgent) reasons.push({ text: '白细胞或血小板明显减少', level: 'urgent' });
    if (input.symptoms.includes('paresthesia')) reasons.push({ text: '神经系统症状伴大细胞性贫血，需要尽快评估 B12', level: 'urgent' });
    if (input.symptoms.includes('weight_loss') || input.symptoms.includes('night_sweats')) reasons.push({ text: '贫血伴消瘦或夜间盗汗，需要进一步排查慢性疾病', level: 'soon' });
    return reasons;
  }

  function buildReportQuestions(input, context) {
    const top = context.differential[0];
    const questions = [
      '我的血红蛋白低于哪个参考范围？这次属于轻度、中度还是重度？',
      '我的 MCV、MCH、RDW 分别提示什么形态学模式？需要结合哪些指标解释？',
      '在开始任何补铁、维生素或其他药物之前，我需要先做哪些检查？',
      '我的结果是否需要复查血常规？什么时候复查比较合适？'
    ];
    if (top) questions.push(`针对“${top.name}”这个方向，下一步最合适的检查是什么？`);
    if (input.histories.includes('heavy_periods')) questions.push('月经过多是否需要妇科评估？是否可能在持续失血？');
    if (input.histories.includes('gi_bleeding') || (input.sex === 'male' && top?.id === 'ida')) questions.push('我的年龄和性别是否需要评估消化道慢性失血？');
    if (input.pregnant) questions.push('妊娠期贫血需要如何与产科团队一起随访？');
    if (context.cytopenias.any) questions.push('白细胞或血小板减少是否需要血液科进一步检查？');
    return [...new Set(questions)].slice(0, 7);
  }

  function buildModelNotes(input, context) {
    const notes = [
      'HemoLens 是规则 + 证据加权的可解释决策支持原型，不宣称经过临床验证或具有诊断效能。',
      '“证据匹配指数”不是患病概率，也不等同于机器学习模型的校准预测值。',
      '不同实验室的参考范围、单位和检测方法不同；结果应以原化验单和医生解释为准。',
      '本工具仅支持 18 岁及以上成人；儿童、孕产妇急性并发症、急性大出血及危重患者不适用。',
      '血常规无法单独确定贫血病因。铁蛋白、TSAT、B12、叶酸、溶血指标和临床表现常常缺一不可。'
    ];
    if (context.cbcOnly) {
      notes.push('当前主要依据血常规；分型把握有限，补充关键化验后才可能提高辨识度。');
    }
    return notes;
  }

  function analyze(rawInput) {
    const input = normalizeInput(rawInput);
    const threshold = anemiaThreshold(input.sex, input.pregnant);
    const thresholdReason = input.pregnant
      ? '按妊娠成人女性 WHO 阈值'
      : input.sex === 'male' ? '按成年男性 WHO 阈值' : '按非妊娠成年女性 WHO 阈值';
    const present = input.hb < threshold;
    const severity = classifySeverity(input.hb, threshold, input.pregnant);
    const anemia = {
      present,
      threshold,
      thresholdReason,
      severity,
      reference: `WHO 成人${input.pregnant ? '妊娠' : input.sex === 'male' ? '男性' : '非妊娠女性'}阈值：${threshold} g/L`,
      hb: input.hb
    };
    const morphology = buildMorphology(input);
    const cytopenias = buildCytopenias(input);
    const reasoning = buildReasoning(input, { anemia, morphology, cytopenias });
    const contributions = buildContributions(reasoning);
    const differential = makeDifferential(reasoning.scores, reasoning.evidence, reasoning.direct);
    const confidence = makeConfidence(differential[0], differential[1], reasoning.direct, input);
    const urgency = buildUrgency(input, anemia, morphology, cytopenias);
    const context = {
      anemia,
      morphology,
      cytopenias,
      differential,
      confidence,
      urgency,
      input,
      cbcOnly: input.ferritin == null && input.tsat == null && input.b12 == null && input.folate == null && input.reticulocyte == null && input.crp == null && input.bilirubin == null && input.ldh == null && input.haptoglobin == null,
      hasMorphologyAlert: morphology.id !== 'normocytic' || (input.rdw != null && input.rdw > REFERENCE.rdw.high),
      hemolysisMarkers: input.reticulocyte != null && input.reticulocyte > 2.5 && [input.bilirubin, input.ldh, input.haptoglobin].some(value => value != null)
    };

    const redFlags = makeRedFlags(input, context);
    const urgencyLevels = { none: 0, routine: 1, soon: 2, urgent: 3, emergency: 4 };
    if (redFlags.some(flag => flag.level === 'emergency') && urgencyLevels[urgency.level] < 4) {
      urgency.level = 'emergency';
      urgency.label = '建议立即就医';
      urgency.tone = 'critical';
      urgency.detail = '存在需要紧急医疗评估的危险信号。请立即联系急救服务或前往急诊。';
      urgency.reasons = [...new Set([...urgency.reasons, ...redFlags.filter(flag => flag.level === 'emergency').map(flag => flag.text)])];
    } else if (redFlags.some(flag => flag.level === 'urgent') && urgencyLevels[urgency.level] < 3) {
      urgency.level = 'urgent';
      urgency.label = '建议尽快就医';
      urgency.tone = 'warning';
      urgency.detail = '建议尽快由医生评估，尤其是出现黄疸、深色尿、神经症状或明显血细胞减少时。';
      urgency.reasons = [...new Set([...urgency.reasons, ...redFlags.filter(flag => flag.level === 'urgent').map(flag => flag.text)])];
    } else if (redFlags.some(flag => flag.level === 'soon') && urgencyLevels[urgency.level] < 2) {
      urgency.level = 'soon';
      urgency.label = '建议近期就医';
      urgency.tone = 'caution';
      urgency.detail = '建议近期预约医生，带上完整化验单并补充必要的检查。';
      urgency.reasons = [...new Set([...urgency.reasons, ...redFlags.filter(flag => flag.level === 'soon').map(flag => flag.text)])];
    }

    const tests = buildTests(input, context);
    context.tests = tests;
    const dataQuality = buildDataQuality(input, context);
    const narrative = buildNarrative(input, context);
    const questions = buildReportQuestions(input, context);
    const indicators = buildIndicators(input, anemia, morphology);
    const modelNotes = buildModelNotes(input, context);
    const directEvidence = reasoning.evidence.filter(item => item.directFor);
    const top = differential[0] || null;
    const second = differential[1] || null;

    return {
      meta: {
        engine: 'HemoLens',
        version: VERSION,
        generatedAt: new Date().toISOString(),
        modelType: 'Rule-based, evidence-weighted clinical decision support',
        adultOnly: true,
        disclaimer: '仅供健康教育与就医沟通，不构成诊断、处方或治疗建议。'
      },
      input,
      anemia,
      morphology,
      cytopenias,
      indicators,
      primary: anemia.present || context.hasMorphologyAlert ? top : null,
      top,
      second,
      confidence,
      differential,
      contributions,
      evidence: reasoning.evidence,
      directEvidence,
      missingData: dataQuality.missing,
      dataQuality: dataQuality.notes,
      urgency,
      tests,
      questions,
      redFlags,
      doNot: DO_NOT,
      emergencySigns: EMERGENCY_SIGNS,
      narrative,
      modelNotes,
      warnings: input.warnings,
      disclaimer: 'HemoLens 不能诊断贫血类型，也不能替代医生。请勿根据本结果自行使用铁剂、维生素或改变处方。'
    };
  }

  function validate(rawInput) {
    try {
      const input = normalizeInput(rawInput);
      return { ok: true, value: input, fields: {} };
    } catch (error) {
      if (error instanceof ValidationError) {
        return { ok: false, value: null, fields: error.fields, message: error.message };
      }
      throw error;
    }
  }

  return {
    VERSION,
    analyze,
    validate,
    normalizeInput,
    ValidationError,
    CONDITIONS,
    SYMPTOMS,
    HISTORIES,
    TESTS,
    REFERENCE,
    EXAMPLES,
    EMERGENCY_SIGNS,
    DO_NOT
  };
});
