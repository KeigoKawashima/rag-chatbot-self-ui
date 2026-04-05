import { mountBackofficeHeaderShell } from '../components/backoffice-header-shell.js';

const ADMIN_GROUPS = [
    {
        label: 'KB',
        href: '/yado-chat/noel/gensen/admin/kb/',
        items: [
            { key: 'top', label: 'top', href: '/yado-chat/noel/gensen/admin/kb/' },
            { key: 'triage', label: 'triage', href: '/yado-chat/noel/gensen/admin/kb/triage/' },
            { key: 'review', label: 'review', href: '/yado-chat/noel/gensen/admin/kb/review/' },
            { key: 'apply', label: 'apply', href: '/yado-chat/noel/gensen/admin/kb/apply/' },
        ],
    },
    {
        label: 'FAQ',
        href: '/yado-chat/noel/gensen/admin/faq/',
        items: [
            { key: 'top', label: 'top', href: '/yado-chat/noel/gensen/admin/faq/' },
            { key: 'triage', label: 'triage', href: '/yado-chat/noel/gensen/admin/faq/triage/' },
            { key: 'key', label: 'key', href: '/yado-chat/noel/gensen/admin/faq/key/' },
            { key: 'document', label: 'document', href: '/yado-chat/noel/gensen/admin/faq/document/' },
        ],
    },
];

mountBackofficeHeaderShell({
    selector: '[data-admin-header-shell]',
    groups: ADMIN_GROUPS,
    ariaLabel: 'Backoffice navigation',
    shellIdPrefix: 'admin',
});
