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

function renderDesktop(groups, currentSection, currentPage) {
    const nav = document.createElement('nav');
    nav.className = 'header-nav-desktop';
    nav.setAttribute('aria-label', 'Operator navigation');
    for (const group of groups) {
        const details = document.createElement('details');
        details.className = 'header-nav-group';
        const summary = document.createElement('summary');
        summary.className = 'header-nav-trigger';
        summary.textContent = group.label;
        details.appendChild(summary);

        const menu = document.createElement('div');
        menu.className = 'header-nav-menu';
        for (const item of group.items) {
            const link = document.createElement('a');
            link.className = 'pill-link secondary';
            link.href = item.href;
            link.textContent = item.label;
            if (group.label.toLowerCase() === currentSection && item.key === currentPage) {
                link.setAttribute('aria-current', 'page');
            }
            menu.appendChild(link);
        }
        details.appendChild(menu);
        nav.appendChild(details);
    }
    return nav;
}

function renderDrawer(groups, shellId, currentSection, currentPage) {
    const drawer = document.createElement('div');
    drawer.id = `header-drawer-${shellId}`;
    drawer.className = 'header-drawer';
    drawer.hidden = true;
    drawer.dataset.headerDrawer = '';
    drawer.setAttribute('data-trigger-id', `header-menu-${shellId}`);

    const panel = document.createElement('div');
    panel.className = 'header-drawer__panel';
    panel.innerHTML = `
        <div class="header-drawer__header">
            <p class="header-drawer__title">Navigation</p>
            <button class="header-drawer__close" type="button" aria-label="メニューを閉じる" data-header-close>×</button>
        </div>
    `;

    const nav = document.createElement('nav');
    nav.className = 'header-drawer__nav';
    nav.setAttribute('aria-label', 'Operator navigation mobile');

    for (const group of groups) {
        const section = document.createElement('section');
        section.className = 'header-drawer__section';

        const label = document.createElement('a');
        label.className = 'header-drawer__label';
        label.href = group.href;
        label.textContent = group.label;
        if (group.label.toLowerCase() === currentSection && currentPage === 'top') {
            label.setAttribute('aria-current', 'page');
        }
        section.appendChild(label);

        const links = document.createElement('div');
        links.className = 'header-drawer__links';
        for (const item of group.items.filter((item) => item.key !== 'top')) {
            const link = document.createElement('a');
            link.className = 'pill-link secondary';
            link.href = item.href;
            link.textContent = item.label;
            if (group.label.toLowerCase() === currentSection && item.key === currentPage) {
                link.setAttribute('aria-current', 'page');
            }
            links.appendChild(link);
        }
        section.appendChild(links);
        nav.appendChild(section);
    }

    panel.appendChild(nav);
    drawer.appendChild(panel);
    return drawer;
}

function mountHeaderShell(slot) {
    const currentSection = slot.dataset.section || '';
    const currentPage = slot.dataset.page || '';
    const shellId = slot.dataset.shellId || `operator-${currentSection}-${currentPage || 'top'}`;
    slot.appendChild(renderDesktop(OPERATOR_GROUPS, currentSection, currentPage));

    const button = document.createElement('button');
    button.id = `header-menu-${shellId}`;
    button.className = 'header-menu-btn';
    button.type = 'button';
    button.setAttribute('aria-label', 'メニュー');
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-controls', `header-drawer-${shellId}`);
    button.textContent = '☰';
    slot.appendChild(button);

    const drawer = renderDrawer(OPERATOR_GROUPS, shellId, currentSection, currentPage);
    const header = slot.closest('.header, .hero');
    if (header && header.parentNode) {
        header.parentNode.insertBefore(drawer, header.nextSibling);
    }
}

for (const slot of document.querySelectorAll('[data-operator-header-shell]')) {
    mountHeaderShell(slot);
}
