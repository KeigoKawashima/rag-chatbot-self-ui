const CANONICAL_TOPIC_RULES = [
  {
    canonical: 'bbq',
    variants: ['bbq', 'BBQ', 'バーベキュー'],
  },
  {
    canonical: 'wifi',
    variants: ['wifi', 'Wi-Fi', 'WiFi', 'ワイファイ', 'わいふぁい'],
  },
  {
    canonical: 'projector',
    variants: ['projector', 'プロジェクター', 'projection'],
  },
  {
    canonical: 'cancel',
    variants: ['cancel', 'キャンセル', 'cancel_policy', 'cancel_fee', 'cancellation_timing'],
  },
  {
    canonical: 'taxi',
    variants: ['taxi', 'タクシー', 'transport_pickup', 'pickup_service', 'station_transport'],
  },
  {
    canonical: 'meal_service',
    variants: ['meal_service', 'meal', 'food', 'breakfast', 'dinner', 'food_carry_in'],
  },
  {
    canonical: 'nearby',
    variants: ['nearby', 'local_info', 'nearby_convenience_store', 'nearby_supermarket'],
  },
  {
    canonical: 'checkin',
    variants: ['checkin', 'checkin_time'],
  },
  {
    canonical: 'checkin_early',
    variants: ['checkin_early', 'early_checkin'],
  },
  {
    canonical: 'checkout',
    variants: ['checkout', 'checkout_time'],
  },
  {
    canonical: 'checkout_late',
    variants: ['checkout_late', 'late_checkout'],
  },
];

const VARIANT_TO_CANONICAL = new Map(
  CANONICAL_TOPIC_RULES.flatMap((entry) =>
    entry.variants.map((variant) => [String(variant || '').trim(), entry.canonical]),
  ),
);

function canonicalizeFaqTopicKeys(keys = []) {
  const normalized = [];
  for (const key of Array.isArray(keys) ? keys : []) {
    const raw = String(key || '').trim();
    if (!raw) continue;
    normalized.push(VARIANT_TO_CANONICAL.get(raw) || raw);
  }
  return [...new Set(normalized)];
}

module.exports = {
  CANONICAL_TOPIC_RULES,
  canonicalizeFaqTopicKeys,
};
