/**
 * Tailwind v3 dla calej aplikacji PS (jedna konfiguracja, dwa arkusze importowane raz w src/React/MainWindow/index.tsx).
 * - src/Css/ui.css (pierwszy): baza dokumentu, siatka i klasy ui-* elementow z src/View/ui;
 * - src/Css/tailwind.css (ostatni): klasy tw-... z ekranow, wiec wygrywaja z ui-* i ze stylami modulow bez !important;
 * - prefix 'tw-': w kodzie zawsze `tw-flex`, `md:tw-grid`, `hover:tw-bg-...`; kompletne nazwy, nie skladane z fragmentow;
 * - preflight wylaczony: baza jest w ui.css;
 * - theme.extend: tylko odwolania var(--ps-...) do src/Css/ps-tokens.css; bez modyfikatorow przezroczystosci dla kolorow ps.
 */
const plugin = require('tailwindcss/plugin');

const ps = (name) => `var(--ps-${name})`; // wartosci tylko w src/Css/ps-tokens.css; tu wylacznie odwolania

const psVars = (names) => Object.fromEntries(names.map((name) => [name, ps(name)]));

const psPairs = (names) =>
    Object.fromEntries(names.map((name) => [name, { bg: ps(`${name}-bg`), fg: ps(`${name}-fg`) }]));

const psSpacing = Object.fromEntries(
    [1, 2, 4, 5, 6, 8, 10, 12, 16, 18, 20, 24].map((n) => [`ps-${n}`, ps(`space-${n}`)])
);

const screens = { sm: '576px', md: '768px', lg: '992px', xl: '1200px', xxl: '1400px' };

/** Siatka 12 kolumn dla Row i Col (src/View/ui/Grid.tsx), ktore skladaja nazwy klas z propsow - stad safelist. */
const width = (count, of) => ({ flex: '0 0 auto', width: `${+((count / of) * 100).toFixed(6)}%` });
const grid = {
    '.ui-row': {
        '--ui-gx': '1.5rem', '--ui-gy': '0px', display: 'flex', flexWrap: 'wrap',
        margin: 'calc(-1 * var(--ui-gy)) calc(-.5 * var(--ui-gx)) 0',
    },
    '.ui-row > *': { flexShrink: '0', width: '100%', maxWidth: '100%', marginTop: 'var(--ui-gy)', paddingInline: 'calc(var(--ui-gx) * .5)' },
};
for (const [n, gap] of Object.entries({ 0: '0px', 1: '.25rem', 2: '.5rem', 3: '1rem', 4: '1.5rem' })) {
    grid[`.ui-g-${n}`] = { '--ui-gx': gap, '--ui-gy': gap };
    grid[`.ui-gx-${n}`] = { '--ui-gx': gap };
    grid[`.ui-gy-${n}`] = { '--ui-gy': gap };
}
const gridNames = Object.keys(grid);
for (const [name, minWidth] of [['', null], ...Object.entries(screens)]) {
    const infix = name && `-${name}`;
    const rules = {
        [`.ui-col${infix}`]: { flex: '1 0 0%' },
        [`.ui-row-cols${infix}-auto > *`]: { flex: '0 0 auto', width: 'auto' },
        ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [`.ui-row-cols${infix}-${n} > *`, width(1, n)])),
        [`.ui-col${infix}-auto`]: { flex: '0 0 auto', width: 'auto' },
        ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`.ui-col${infix}-${i + 1}`, width(i + 1, 12)])),
    };
    gridNames.push(...Object.keys(rules));
    Object.assign(grid, minWidth ? { [`@media (min-width: ${minWidth})`]: rules } : rules);
}

module.exports = {
    prefix: 'tw-',
    content: ['./src/**/*.{ts,tsx}', '!./src/**/*.test.{ts,tsx}', '!./src/**/__tests__/**'],
    safelist: gridNames.map((name) => name.replace(/^\.| > \*$/g, '')),
    plugins: [plugin(({ addComponents }) => addComponents(grid, { respectPrefix: false }))],
    corePlugins: { preflight: false },
    theme: {
        screens,
        extend: {
            colors: {
                ps: {
                    ...psVars([
                        'text', 'text-secondary', 'text-label', 'text-placeholder', 'text-selected', 'on-primary',
                        'surface', 'surface-subtle', 'surface-muted', 'surface-hover', 'surface-selected',
                        'border', 'border-strong', 'border-control',
                        'primary', 'primary-hover', 'primary-active', 'primary-subtle', 'primary-outline', 'primary-outline-hover',
                        'link', 'link-hover', 'secondary',
                        'danger', 'danger-hover', 'danger-active',
                        'disabled-bg', 'disabled-text', 'disabled-border',
                        'focus',
                        'relation', 'relation-fg', 'relation-border',
                        'sb-success-fg', 'sb-warning-fg', 'sb-muted', 'sb-border', 'sb-group-bg', 'sb-selected', 'sb-error', 'sb-log-bg',
                    ]),
                    ...psPairs([
                        'neutral', 'success', 'warning', 'error', 'info', 'alert-warning',
                        'status-draft', 'status-queued', 'status-sending', 'status-sent',
                        'status-failed', 'status-received', 'status-attention', 'status-clarify',
                    ]),
                },
            },
            fontFamily: { ps: [ps('font-sans')], 'ps-mono': [ps('font-mono')] },
            fontSize: {
                'ps-xs': ps('text-xs'), 'ps-sm': ps('text-sm'), 'ps-base': ps('text-base'), 'ps-md': ps('text-md'),
                'ps-lg': ps('text-lg'), 'ps-xl': ps('text-xl'), 'ps-2xl': ps('text-2xl'),
            },
            fontWeight: {
                'ps-normal': ps('weight-normal'), 'ps-medium': ps('weight-medium'),
                'ps-semibold': ps('weight-semibold'), 'ps-bold': ps('weight-bold'),
            },
            lineHeight: { 'ps-tight': ps('leading-tight'), 'ps-normal': ps('leading-normal'), 'ps-readable': ps('leading-readable') },
            spacing: { ...psSpacing },
            minHeight: { 'ps-compact': ps('target-compact'), 'ps-touch': ps('target-touch') },
            minWidth: { 'ps-compact': ps('target-compact'), 'ps-touch': ps('target-touch') },
            borderWidth: { ps: ps('border-width') },
            borderRadius: {
                'ps-sm': ps('radius-sm'), 'ps-field': ps('radius-field'), 'ps-md': ps('radius-md'),
                'ps-lg': ps('radius-lg'), 'ps-pill': ps('radius-pill'),
            },
            boxShadow: {
                'ps-surface': ps('shadow-surface'), 'ps-menu': ps('shadow-menu'),
                'ps-drawer': ps('shadow-drawer'), 'ps-dialog': ps('shadow-dialog'),
            },
            outlineWidth: { ps: ps('focus-width') },
            outlineOffset: { ps: ps('focus-offset') },
        },
    },
};
