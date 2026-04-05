import { mountBackofficeHeaderShell } from '../components/backoffice-header-shell.js';

const OPERATOR_GROUPS = [
    {
        label: 'KB',
        href: '/yado-chat/noel/gensen/operator/kb/',
        items: [
            { key: 'top', label: 'top', href: '/yado-chat/noel/gensen/operator/kb/' },
            { key: 'review', label: 'review', href: '/yado-chat/noel/gensen/operator/kb/review/' },
        ],
    },
    {
        label: 'FAQ',
        href: '/yado-chat/noel/gensen/operator/faq/',
        items: [
            { key: 'top', label: 'top', href: '/yado-chat/noel/gensen/operator/faq/' },
        ],
    },
];

mountBackofficeHeaderShell({
    selector: '[data-operator-header-shell]',
    groups: OPERATOR_GROUPS,
    ariaLabel: 'Operator navigation',
    shellIdPrefix: 'operator',
});
