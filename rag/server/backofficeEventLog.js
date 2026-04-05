const fs = require('node:fs');
const path = require('node:path');

const { getOperatorReviewConfig } = require('../config/operatorReviewConfig.js');

function appendJsonlLine(filePath, value) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.appendFileSync(filePath, `${JSON.stringify(value)}\n`, 'utf8');
}

function nowIso() {
    return new Date().toISOString();
}

function appendBackofficeEvent({
    facilityId,
    eventType,
    entityType,
    entityId,
    actor = 'system',
    payload = {},
    source = 'runtime',
}) {
    const config = getOperatorReviewConfig(facilityId);
    if (!config || !config.eventsJsonlPath) {
        return null;
    }
    const entry = {
        occurredAt: nowIso(),
        facilityId: String(facilityId || '').trim(),
        eventType: String(eventType || '').trim(),
        entityType: String(entityType || '').trim(),
        entityId: String(entityId || '').trim(),
        actor: String(actor || 'system').trim(),
        source: String(source || 'runtime').trim(),
        payload: payload && typeof payload === 'object' ? payload : {},
    };
    appendJsonlLine(config.eventsJsonlPath, entry);
    return entry;
}

module.exports = {
    appendBackofficeEvent,
};
