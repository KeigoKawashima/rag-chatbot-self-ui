export function initBackofficeHeaderNav() {
    const drawers = Array.from(document.querySelectorAll('[data-header-drawer]'));
    const desktopGroups = Array.from(document.querySelectorAll('.header-nav-group'));

    function isDesktopNavMode() {
        return window.matchMedia('(min-width: 721px)').matches;
    }

    function closeDesktopGroup(group) {
        if (!group) return;
        group.removeAttribute('open');
    }

    function closeAllDesktopGroups() {
        for (const group of desktopGroups) closeDesktopGroup(group);
    }

    function closeDrawer(drawer) {
        if (!drawer) return;
        drawer.hidden = true;
        const buttonId = drawer.getAttribute('data-trigger-id');
        if (buttonId) {
            const button = document.getElementById(buttonId);
            if (button) button.setAttribute('aria-expanded', 'false');
        }
    }

    for (const group of desktopGroups) {
        const trigger = group.querySelector('.header-nav-trigger');
        if (!trigger) continue;

        group.addEventListener('mouseenter', () => {
            if (!isDesktopNavMode()) return;
            closeAllDesktopGroups();
            group.setAttribute('open', '');
        });

        group.addEventListener('mouseleave', () => {
            if (!isDesktopNavMode()) return;
            closeDesktopGroup(group);
        });

        group.addEventListener('focusin', () => {
            if (!isDesktopNavMode()) return;
            closeAllDesktopGroups();
            group.setAttribute('open', '');
        });

        group.addEventListener('focusout', () => {
            if (!isDesktopNavMode()) return;
            requestAnimationFrame(() => {
                if (!group.contains(document.activeElement)) closeDesktopGroup(group);
            });
        });

        trigger.addEventListener('click', (event) => {
            if (!isDesktopNavMode()) return;
            event.preventDefault();
            const willOpen = !group.hasAttribute('open');
            closeAllDesktopGroups();
            if (willOpen) group.setAttribute('open', '');
        });
    }

    for (const drawer of drawers) {
        const triggerId = drawer.getAttribute('data-trigger-id');
        const trigger = triggerId ? document.getElementById(triggerId) : null;
        const closeButton = drawer.querySelector('[data-header-close]');
        const navLinks = drawer.querySelectorAll('a');

        if (trigger) {
            trigger.addEventListener('click', () => {
                const willOpen = drawer.hidden;
                for (const other of drawers) closeDrawer(other);
                drawer.hidden = !willOpen;
                trigger.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
            });
        }

        if (closeButton) {
            closeButton.addEventListener('click', () => closeDrawer(drawer));
        }

        drawer.addEventListener('click', (event) => {
            if (event.target === drawer) closeDrawer(drawer);
        });

        for (const link of navLinks) {
            link.addEventListener('click', () => closeDrawer(drawer));
        }
    }

    document.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape') return;
        closeAllDesktopGroups();
        for (const drawer of drawers) closeDrawer(drawer);
    });

    window.addEventListener('resize', () => {
        if (!isDesktopNavMode()) closeAllDesktopGroups();
    });
}
