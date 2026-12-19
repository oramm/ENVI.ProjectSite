/**
 * Tailwind v3 dla calej aplikacji PS (jedna konfiguracja, jeden arkusz: src/Css/tailwind.css, importowany raz w src/React/MainWindow/index.tsx).
 * - prefix 'tw-': klasy Tailwinda nie koliduja z Bootstrapem (p-3, border, rounded, collapse...); w kodzie zawsze `tw-flex`, `md:tw-grid`, `hover:tw-bg-...`;
 * - preflight wylaczony: zadnego resetu globalnego, ekrany Bootstrap sie nie zmieniaja;
 * - bez `important`: przedrostek usuwa kolizje NAZW klas z Bootstrapem, ale nie kolizje WLASCIWOSCI CSS: utility Bootstrapa z !important (np. p-2) nadal wygrywa z klasa tw-... o tej samej wlasciwosci (np. tw-pl-4), wiec przejmujac wlasciwosc usun konkurujaca klase Bootstrapa;
 * - content: katalogi migrowane (SecondBrain, Correspondence) i komponenty wspolne (View: tabela wynikow, filtry, okna, pola). Bez testow.
 *   Przedrostek sprawia, ze CSS powstaje tylko dla klas `tw-...` zapisanych w tych plikach; kolejny migrowany modul dopisz tutaj.
 * Kolejnosc arkuszy w dokumencie: Bootstrap -> wspolne style PS (src/Css/styles.css) -> Tailwind (import jako ostatni).
 */
module.exports = {
    prefix: 'tw-',
    content: [
        './src/SecondBrain/**/*.{ts,tsx}',
        './src/Correspondence/**/*.{ts,tsx}',
        './src/View/**/*.{ts,tsx}',
        '!./src/**/*.test.{ts,tsx}',
        '!./src/**/__tests__/**',
    ],
    corePlugins: { preflight: false },
    theme: { extend: {} },
};
