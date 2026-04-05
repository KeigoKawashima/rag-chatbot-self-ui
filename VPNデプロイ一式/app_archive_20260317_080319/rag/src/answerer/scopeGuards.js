function chunkText(chunk) {
  return `${chunk && chunk.title ? chunk.title : ''}\n${chunk && chunk.text ? chunk.text : ''}`.trim();
}

function hasExplicitWalkabilitySupport(chunks) {
  return (Array.isArray(chunks) ? chunks : []).some((chunk) => /徒歩|歩いて|歩行|約?\d+\s*(分|km|m)/.test(chunkText(chunk)));
}

function hasExplicitRainOrRoofSupport(chunks) {
  return (Array.isArray(chunks) ? chunks : []).some((chunk) => /(雨|雨天|屋根|屋内|全天候)/.test(chunkText(chunk)));
}

function hasExplicitRecommendationSupport(chunks) {
  return (Array.isArray(chunks) ? chunks : []).some((chunk) => /(おすすめ|推奨|人気|ランチスポット|昼食スポット)/.test(chunkText(chunk)));
}

function citedChunksDescribeOnPropertyFeatures(chunks) {
  return (Array.isArray(chunks) ? chunks : []).some((chunk) => {
    const section = String(chunk && chunk.section ? chunk.section : '');
    const text = chunkText(chunk);
    return (
      ['features', 'room_info', 'amenities', 'basic_info', 'stay_rules'].includes(section) ||
      /(源泉|施設概要|屋外設備|設備詳細|浴室詳細|家電備品)/.test(text)
    );
  });
}

function isWalkabilityQuery(query) {
  return /(徒歩|歩いて|歩け|歩いて行ける|歩いていける)/.test(String(query || ''));
}

function isRainOrRoofQuery(query) {
  return /(雨の日|雨天|雨でも|屋根)/.test(String(query || ''));
}

function isNearbyRecommendationQuery(query) {
  return /(おすすめ).*(ランチ|レストラン|スポット)|ランチスポット/.test(String(query || ''));
}

function isNearestExternalFacilityQuery(query) {
  return /(一番近い|最寄り).*(温泉施設|施設|温泉)/.test(String(query || ''));
}

function isOperationalAdminQuery(query) {
  return /(先に部屋に入|先に入る|アーリーチェックイン|レイトチェックアウト|延泊|宿泊日の変更|飾り付け|サプライズ)/.test(
    String(query || '')
  );
}

function isProblematicConductPermissionQuery(query) {
  return /(騒音|うるさ|どんちゃん騒ぎ|騒ぎ|騒ぐ|飲んで騒|酒.*騒|夜まで飲んで騒|夜中まで.*騒)/.test(String(query || ''));
}

function answerLooksLikeFacilityRuleSubstitution(answer) {
  const a = String(answer || '');
  return /(中庭|BBQ|サウナ|ウッドデッキ|バルコニー|立ち入り|外気浴|整う利用)/.test(a);
}

function removeGenericConsiderationLine(query, answer) {
  if (!isOperationalAdminQuery(query)) return answer;
  return String(answer || '')
    .split(/\r?\n/)
    .filter((line) => !/周囲へのご配慮をお願いします|周囲の方々?へのご配慮|近隣住民|他のゲスト/.test(line))
    .join('\n')
    .trim();
}

function createScopeGuardHelpers({ appendTier3Contact, fixedTier3Message }) {
  function applyAnswerScopeGuards(query, answer, usedChunks) {
    const q = String(query || '').trim();
    let nextAnswer = String(answer || '').trim();
    const chunks = Array.isArray(usedChunks) ? usedChunks : [];
    const chunkTexts = chunks.map((chunk) => chunkText(chunk)).filter(Boolean).join('\n');

    if (isProblematicConductPermissionQuery(q) && answerLooksLikeFacilityRuleSubstitution(nextAnswer)) {
      return {
        answer: fixedTier3Message,
        forceEscalationMode: 'full_contact',
      };
    }

    if (isWalkabilityQuery(q) && !hasExplicitWalkabilitySupport(chunks)) {
      if (/コンビニ|スーパー|店舗/.test(nextAnswer)) {
        return {
          answer: appendTier3Contact(
            nextAnswer.replace(/歩いて行ける距離にあります。?/, '').trim() + '\n徒歩で行ける距離かはこの場では確認できません。'
          ),
          forceEscalationMode: 'partial_answer_with_contact',
        };
      }
      return {
        answer: appendTier3Contact('徒歩で行ける距離かはこの場では確認できません。'),
        forceEscalationMode: 'full_contact',
      };
    }

    if (isRainOrRoofQuery(q) && !hasExplicitRainOrRoofSupport(chunks)) {
      if (/BBQ/.test(q) && (/BBQ/.test(nextAnswer) || /BBQ/.test(chunkTexts))) {
        return {
          answer: appendTier3Contact('雨天時の利用可否や屋根の有無はこの場では確認できません。'),
          forceEscalationMode: 'partial_answer_with_contact',
        };
      }
      return {
        answer: appendTier3Contact('雨天時の可否や屋根の有無はこの場では確認できません。'),
        forceEscalationMode: 'full_contact',
      };
    }

    if (isNearestExternalFacilityQuery(q) && citedChunksDescribeOnPropertyFeatures(chunks)) {
      return {
        answer: appendTier3Contact('近くの外部温泉施設についてはこの場では確認できません。'),
        forceEscalationMode: 'partial_answer_with_contact',
      };
    }

    if (isNearbyRecommendationQuery(q) && !hasExplicitRecommendationSupport(chunks)) {
      return {
        answer: fixedTier3Message,
        forceEscalationMode: 'full_contact',
      };
    }

    nextAnswer = removeGenericConsiderationLine(q, nextAnswer);
    return {
      answer: nextAnswer,
      forceEscalationMode: null,
    };
  }

  return {
    applyAnswerScopeGuards,
  };
}

module.exports = {
  isNearestExternalFacilityQuery,
  citedChunksDescribeOnPropertyFeatures,
  createScopeGuardHelpers,
};
