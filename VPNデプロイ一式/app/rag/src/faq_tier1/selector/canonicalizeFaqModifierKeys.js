function normalizeString(value) {
  return String(value || '').trim();
}

function canonicalizeSingleModifier(value) {
  const raw = normalizeString(value);
  if (!raw) return '';
  const lower = raw.toLowerCase();
  const exactMap = new Map([
    ['child', 'child'],
    ['baby', 'child'],
    ['kid', 'child'],
    ['infant', 'child'],
    ['toddler', 'child'],
    ['ベビー', 'child'],
    ['赤ちゃん', 'child'],
    ['乳児', 'child'],
    ['幼児', 'child'],
    ['子ども', 'child'],
    ['子供', 'child'],
    ['子供用', 'child'],
    ['子ども用', 'child'],
    ['ベビーチェア', 'child'],
    ['ベビー食器', 'child'],
    ['子供用食器', 'child'],
    ['子ども用食器', 'child'],
    ['ベビーゲート', 'child'],
    ['哺乳瓶の消毒セット', 'child'],
    ['補助便座', 'child'],
    ['踏み台', 'child'],
    ['子供料金', 'child'],
    ['子ども料金', 'child'],
    ['eleven_plus', 'eleven_plus'],
    ['11名以上', 'eleven_plus'],
    ['11人以上', 'eleven_plus'],
    ['large_dog', 'large_dog'],
    ['大型犬', 'large_dog'],
    ['non_dog_pet', 'non_dog_pet'],
    ['犬以外のペット', 'non_dog_pet'],
    ['猫', 'non_dog_pet'],
    ['tattoo', 'tattoo'],
    ['タトゥー', 'tattoo'],
    ['commercial', 'commercial'],
    ['商用', 'commercial'],
    ['capacity', 'capacity'],
    ['何名分', 'capacity'],
    ['何人分', 'capacity'],
    ['人数分', 'capacity'],
    ['何セット', 'capacity'],
    ['fee', 'fee'],
    ['料金', 'fee'],
    ['宿泊料金', 'fee'],
    ['追加料金', 'fee'],
    ['food', 'food'],
    ['食材', 'food'],
    ['BBQ用の食材', 'food'],
    ['bbq用の食材', 'food'],
    ['bbq_food', 'food'],
    ['per_person', 'per_person'],
    ['1名あたり', 'per_person'],
    ['per_night', 'per_night'],
    ['1泊あたり', 'per_night'],
  ]);

  if (exactMap.has(raw)) return exactMap.get(raw);
  if (exactMap.has(lower)) return exactMap.get(lower);

  return lower.replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
}

function canonicalizeFaqModifierKeys(values = []) {
  const input = Array.isArray(values) ? values : [];
  return [...new Set(input.map(canonicalizeSingleModifier).filter(Boolean))];
}

module.exports = {
  canonicalizeFaqModifierKeys,
  canonicalizeSingleModifier,
};
