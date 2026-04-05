function buildSemanticNormalizationCandidates(candidateSubjects = []) {
  const input = Array.isArray(candidateSubjects) ? candidateSubjects.map((v) => String(v || '').trim()).filter(Boolean) : [];
  const out = new Set();

  for (const key of input) {
    out.add(key);
    if (key === 'checkin') out.add('checkin_early');
    if (key === 'checkout') out.add('checkout_late');
    if (key === 'bbq') out.add('bbq_rain');
    if (key === 'driving') {
      out.add('driving_winter');
      out.add('driving_confidence');
    }
    if (key === 'pet') out.add('pet_heat');
  }

  return [...out];
}

module.exports = {
  buildSemanticNormalizationCandidates,
};
