/**
 * Nazwy klas wspólnego wyglądu PS dla miejsc, które rysują własny znacznik zamiast elementu z src/View/ui.
 * Definicje klas są tylko w src/Css/ui.css, wartości kolorów i odstępów w src/Css/ps-tokens.css.
 */

/** Kapsułka statusu (pismo, wysyłka, wiadomość); długa etykieta się zawija. */
export const psStatusBase = "ui-badge";

/** Pary tło + tekst dla kapsułek statusu. */
export const psTone = {
    neutral: "ui-tone-neutral",
    warning: "ui-tone-warning",
    info: "ui-tone-info",
    success: "ui-tone-success",
    error: "ui-tone-error",
    draft: "ui-tone-draft",
    queued: "ui-tone-queued",
    sending: "ui-tone-sending",
    sent: "ui-tone-sent",
    failed: "ui-tone-failed",
    received: "ui-tone-received",
    attention: "ui-tone-attention",
    clarify: "ui-tone-clarify",
} as const;

/** Komunikat z treścią obok przycisku. */
export const psAlertBase = "ui-message";

/** success, info i danger to te same pary co kapsułki; ostrzeżenie komunikatu ma własną, jaśniejszą parę. */
export const psAlertTone = {
    success: psTone.success,
    info: psTone.info,
    warning: "ui-tone-alert-warning",
    danger: psTone.error,
} as const;

const psButtonVariants: Record<string, string> = {
    primary: "ui-btn-primary",
    "outline-primary": "ui-btn-outline-primary",
    secondary: "ui-btn-secondary",
    "outline-secondary": "ui-btn-secondary",
    danger: "ui-btn-danger",
    "outline-danger": "ui-btn-outline-danger",
    success: "ui-btn-success",
    "outline-success": "ui-btn-outline-success",
    warning: "ui-btn-warning",
    "outline-warning": "ui-btn-warning",
    info: "ui-btn-outline-primary",
    light: "ui-btn-light",
    "outline-light": "ui-btn-outline-light",
    dark: "ui-btn-dark",
    "outline-dark": "ui-btn-outline-dark",
    link: "ui-btn-link",
};

/** Klasy przycisku dla wariantu; `active` to trwały stan wciśnięcia. */
export const psButtonClass = (variant: string, { active = false } = {}) =>
    ["ui-btn", psButtonVariants[variant], active && "ui-active"].filter(Boolean).join(" ");

/** Przycisk ikonowy (natywny <button>); kolor bierze z otoczenia. */
export const psIconButtonBase = "ui-icon-btn";
export const psIconButton = "ui-icon-btn ui-icon-btn-primary";
