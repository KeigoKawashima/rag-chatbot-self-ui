function normalize(text) {
  return String(text || '').trim();
}

function isPortableTargetQuery(query) {
  const q = normalize(query);
  if (!q) return false;
  // bring-in wording is always portable-oriented
  if (/(持ち込|持込み|持ちこみ|持参|持ってい|持ってく|持ってき)/.test(q)) return true;
  // likely non-portable targets
  if (/(駐車場|宿泊日|日程|人数|定員|チェックイン|チェックアウト|駅|温泉|コンビニ|スーパー|ランチ|観光|アクセス)/.test(q)) {
    return false;
  }
  // likely portable/equipment targets
  return /(炭|薪|ガスボンベ|固形燃料|カセットガス|食材|調味料|炊飯器|プロジェクター|食器|ハイチェア|アメニティ|ボディソープ|ハンドソープ|歯ブラシ|タオル)/.test(
    q
  );
}

function isBringingOrExistQuery(query) {
  const q = normalize(query);
  if (!q) return false;
  if (/(持ち込|持込み|持ちこみ|持参|持ってい|持ってく|持ってき)/.test(q)) return true;
  if (/(ありますか|あります|置いてありますか|置いてある|使えますか|利用できますか|あります？|ある？)/.test(q)) {
    if (/(設備|備品|炊飯器|プロジェクター|キッチン|Wi[\-‐‑–—]?Fi|wifi|サウナ|BBQ|アメニティ|調味料|食器|ハイチェア)/i.test(q)) {
      return true;
    }
  }
  return false;
}

function isConditionCheckQuery(query) {
  const q = normalize(query);
  if (!q) return false;
  return /(何時|まで|以降|条件|場合|なら|雨|雨天|屋根|徒歩|歩いて|大型車|何台|何匹|何人)/.test(q);
}

function isOutsideFacilityQuery(query) {
  const q = normalize(query);
  if (!q) return false;
  const outsideTarget = /(温泉|ランチ|レストラン|カフェ|観光|スポット|コンビニ|スーパー|薬局|ドラッグストア|駐車場|レンタカー|駅|バス停|タクシー)/.test(
    q
  );
  if (!outsideTarget) return false;
  return /(近く|周辺|近辺|近隣|どこ|おすすめ|営業|借り|買える|調達|行ける|徒歩)/.test(q);
}

function isDirectDestinationRequest(query) {
  const q = normalize(query);
  if (!q) return false;
  if (!/(近く|周辺|近辺|近隣|おすすめ|どこ)/.test(q)) return false;
  return /(温泉|ランチ|観光|スポット|レストラン|カフェ|名所)/.test(q);
}

function isSubstitutionEligible(query, flags) {
  const q = normalize(query);
  if (!q) return false;
  const f = flags || {};
  if (f.outside_facility === true) return false;
  if (!f.bringing_or_exist) return false;
  if (f.condition_check_query) return false;
  return true;
}

function classifyIntentLayer(query) {
  const q = normalize(query);
  const outside_facility = isOutsideFacilityQuery(q);
  const portable_target = isPortableTargetQuery(q);
  const bringing_or_exist = isBringingOrExistQuery(q) && portable_target;
  const direct_destination_request = isDirectDestinationRequest(q);
  const condition_check_query = isConditionCheckQuery(q);
  const substitution_eligible = isSubstitutionEligible(q, {
    outside_facility,
    bringing_or_exist,
    direct_destination_request,
    condition_check_query,
  });

  const reasons = [];
  if (outside_facility) reasons.push('outside_facility_detected');
  if (portable_target) reasons.push('portable_target_detected');
  if (bringing_or_exist) reasons.push('bringing_or_exist_detected');
  if (direct_destination_request) reasons.push('direct_destination_request_detected');
  if (condition_check_query) reasons.push('condition_check_query_detected');
  if (substitution_eligible) reasons.push('substitution_eligible');

  return {
    outside_facility,
    portable_target,
    bringing_or_exist,
    direct_destination_request,
    substitution_eligible,
    condition_check_query,
    reasons,
  };
}

module.exports = {
  classifyIntentLayer,
};
