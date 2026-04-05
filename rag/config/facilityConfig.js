const path = require('node:path');

const FACILITY_CONFIGS = {
  HKN001GNSN: {
    facility_id: 'HKN001GNSN',
    brand_slug: 'noel',
    site_slug: 'gensen',
    facility_slug: 'noel-gensen',
    display_name: 'Noel Hakone Gensen',
    support_email: 'welcomeguests001@gmail.com',
  },
  HKN000TIME: {
    facility_id: 'HKN000TIME',
    brand_slug: 'noel',
    site_slug: 'time',
    facility_slug: 'noel-time',
    display_name: 'in the meantime',
    support_email: 'welcomeguests002@gmail.com',
  },
};

function buildDefaultChunkspecPath(facilityId) {
  return path.resolve(`rag/data/processed/${facilityId}.chunkspec.md`);
}

function buildDefaultDatasetPath(facilityId) {
  return path.resolve(`rag/data/processed/${facilityId}.dataset.jsonl`);
}

function buildDefaultIndexPath(facilityId) {
  return path.resolve(`rag/index/${facilityId}.index.json`);
}

function enrichConfig(config) {
  if (!config) return null;
  return {
    ...config,
    source_path: `/yado-chat/${config.brand_slug}/${config.site_slug}/`,
    chunkspec_path: buildDefaultChunkspecPath(config.facility_id),
    dataset_path: buildDefaultDatasetPath(config.facility_id),
    index_path: buildDefaultIndexPath(config.facility_id),
  };
}

function getFacilityConfigById(facilityId) {
  const key = String(facilityId || '').trim();
  return enrichConfig(FACILITY_CONFIGS[key] || null);
}

function getFacilityConfigBySlug(brandSlug, siteSlug) {
  const brand = String(brandSlug || '').trim().toLowerCase();
  const site = String(siteSlug || '').trim().toLowerCase();
  const match = Object.values(FACILITY_CONFIGS).find(
    (config) => config.brand_slug === brand && config.site_slug === site,
  );
  return enrichConfig(match || null);
}

function listFacilityConfigs() {
  return Object.values(FACILITY_CONFIGS).map(enrichConfig);
}

module.exports = {
  FACILITY_CONFIGS,
  buildDefaultChunkspecPath,
  buildDefaultDatasetPath,
  buildDefaultIndexPath,
  getFacilityConfigById,
  getFacilityConfigBySlug,
  listFacilityConfigs,
};
