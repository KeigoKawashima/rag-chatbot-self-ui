const crypto = require('node:crypto');

function buildQuestionSignature(facilityId, row) {
    const topic = String(row && row.topic || '').trim();
    const verificationNeeded = String(row && row.verificationNeeded || '').trim();
    const chunks = String(row && row.chunks || '').trim();
    return `${String(facilityId || '').trim()}:${topic}:${verificationNeeded}:${chunks}`;
}

function buildQuestionId(facilityId, row) {
    const base = buildQuestionSignature(facilityId, row);
    return crypto.createHash('sha1').update(base, 'utf8').digest('hex').slice(0, 12);
}

module.exports = {
    buildQuestionId,
    buildQuestionSignature,
};
