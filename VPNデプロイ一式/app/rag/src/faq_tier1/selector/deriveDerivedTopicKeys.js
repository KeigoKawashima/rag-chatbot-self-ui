const { canonicalizeFaqModifierKeys } = require('./canonicalizeFaqModifierKeys.js');

function deriveDerivedTopicKeys({ main_topic_keys = [], condition_topic = '', modifier_keys = [] }) {
  const mainKeys = Array.isArray(main_topic_keys)
    ? [...new Set(main_topic_keys.map((v) => String(v || '').trim()).filter(Boolean))]
    : [];
  const sortedMainKeys = [...mainKeys].sort();
  const conditionTopic = String(condition_topic || '').trim();
  const modifierKeys = canonicalizeFaqModifierKeys(modifier_keys).filter((modifierKey) =>
    !mainKeys.includes(modifierKey)
  );

  const derivedKeys = [];
  const combinedMainKey = sortedMainKeys.length > 1 ? sortedMainKeys.join('_') : '';

  if (mainKeys.includes('bbq') && conditionTopic === 'rain') {
    derivedKeys.push('bbq_rain');
  }

  if (combinedMainKey) {
    derivedKeys.push(combinedMainKey);
    for (const modifierKey of modifierKeys) {
      derivedKeys.push(`${combinedMainKey}_${modifierKey}`);
      if (conditionTopic) {
        derivedKeys.push(`${combinedMainKey}_${modifierKey}_${conditionTopic}`);
      }
    }
    if (conditionTopic) {
      derivedKeys.push(`${combinedMainKey}_${conditionTopic}`);
    }
  }

  for (const mainKey of mainKeys) {
    for (const modifierKey of modifierKeys) {
      derivedKeys.push(`${mainKey}_${modifierKey}`);
      if (conditionTopic) {
        derivedKeys.push(`${mainKey}_${modifierKey}_${conditionTopic}`);
      }
    }
    if (conditionTopic) {
      derivedKeys.push(`${mainKey}_${conditionTopic}`);
    }
  }

  if (mainKeys.length === 0 && modifierKeys.length > 0 && conditionTopic) {
    for (const modifierKey of modifierKeys) {
      derivedKeys.push(`${modifierKey}_${conditionTopic}`);
    }
  }

  return [...new Set(derivedKeys)];
}

module.exports = {
  deriveDerivedTopicKeys,
};
