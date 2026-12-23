/**
 * Tailwind v3 dla calej aplikacji PS (jedna konfiguracja, jeden arkusz: src/Css/tailwind.css, importowany raz w src/React/MainWindow/index.tsx).
 * - prefix 'tw-': klasy Tailwinda nie koliduja z Bootstrapem (p-3, border, rounded, collapse...); w kodzie zawsze `tw-flex`, `md:tw-grid`, `hover:tw-bg-...`;
 * - preflight wylaczony: zadnego resetu globalnego, ekrany Bootstrap sie nie zmieniaja;
 * - bez `important`: przedrostek usuwa kolizje NAZW klas z Bootstrapem, ale nie kolizje WLASCIWOSCI CSS: utility Bootstrapa z !important (np. p-2) nadal wygrywa z klasa tw-... o tej samej wlasciwosci (np. tw-pl-4), wiec przejmujac wlasciwosc usun konkurujaca klase Bootstrapa;
 * - content: katalogi migrowane (SecondBrain, Correspondence, ProjectTopics) i komponenty wspolne (View: tabela wynikow, filtry, okna, pola). Bez testow.
 *   Przedrostek sprawia, ze CSS powstaje tylko dla klas `tw-...` zapisanych w tych plikach; kolejny migrowany modul dopisz tutaj.
 * - theme.extend: tylko odwolania var(--ps-...) do src/Css/ps-tokens.css (FRONT_TAILWIND-3); bez modyfikatorow przezroczystosci dla kolorow ps.
 * Kolejnosc arkuszy w dokumencie: Bootstrap -> wspolne style PS (src/Css/styles.css) -> Tailwind (import jako ostatni).
 */
const ps = (name) => `var(--ps-${name})`; // wartosci tylko w src/Css/ps-tokens.css; tu wylacznie odwolania

const psVars = (names) => Object.fromEntries(names.map((name) => [name, ps(name)]));

const psPairs = (names) =>
    Object.fromEntries(names.map((name) => [name, { bg: ps(`${name}-bg`), fg: ps(`${name}-fg`) }]));

const psSpacing = Object.fromEntries(
    [1, 2, 4, 5, 6, 8, 10, 12, 16, 18, 20, 24].map((n) => [`ps-${n}`, ps(`space-${n}`)])
);

module.exports = {
    prefix: 'tw-',
    content: [
        './src/SecondBrain/**/*.{ts,tsx}',
        './src/Correspondence/**/*.{ts,tsx}',
        './src/ProjectTopics/**/*.{ts,tsx}',
        './src/View/**/*.{ts,tsx}',
        '!./src/**/*.test.{ts,tsx}',
        '!./src/**/__tests__/**',
    ],
    corePlugins: { preflight: false },
    theme: {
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
