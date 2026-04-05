function getFacilityWebConfig() {
    return window.__FACILITY_WEB_CONFIG__ && typeof window.__FACILITY_WEB_CONFIG__ === 'object'
        ? window.__FACILITY_WEB_CONFIG__
        : {};
}

export function getFixedFaqs() {
    const config = getFacilityWebConfig();
    return Array.isArray(config.fixedFaqs) ? config.fixedFaqs : [];
}

export const FIXED_FAQS = getFixedFaqs();
