/**
 * Wspolny wybor wygladu istniejacych komponentow PS: `appearance="legacy"` (domyslnie, wyglad Bootstrap jak dotad)
 * albo `appearance="ps"` (wyglad zaakceptowanej makiety). Tylko typy i STATYCZNE ciagi klas Tailwinda (Tailwind musi
 * znalezc kompletne nazwy klas w kodzie - nie skladac ich z fragmentow). Wartosci kolorow i odstepow sa w src/Css/ps-tokens.css.
 */
export type PsAppearance = "legacy" | "ps";

/** Wspolna geometria kapsulki statusu (pismo, wysylka, wiadomosc); dluga etykieta sie zawija. */
export const psStatusBase =
    "tw-inline-flex tw-max-w-full tw-items-center tw-gap-ps-4 tw-rounded-ps-pill tw-px-ps-8 tw-py-ps-1 tw-font-ps tw-text-ps-xs tw-font-ps-normal tw-leading-ps-normal tw-align-middle";

/** Pary tlo + tekst dla kapsulek statusu. */
export const psTone = {
    neutral: "tw-bg-ps-neutral-bg tw-text-ps-neutral-fg",
    warning: "tw-bg-ps-warning-bg tw-text-ps-warning-fg",
    info: "tw-bg-ps-info-bg tw-text-ps-info-fg",
    success: "tw-bg-ps-success-bg tw-text-ps-success-fg",
    error: "tw-bg-ps-error-bg tw-text-ps-error-fg",
    draft: "tw-bg-ps-status-draft-bg tw-text-ps-status-draft-fg",
    /** Do wysylki / w kolejce: jeszcze nie jest stanem API; uzywany tylko w galerii i przewidziany dla etapu KORESPONDENCJA. */
    queued: "tw-bg-ps-status-queued-bg tw-text-ps-status-queued-fg",
    sending: "tw-bg-ps-status-sending-bg tw-text-ps-status-sending-fg",
    sent: "tw-bg-ps-status-sent-bg tw-text-ps-status-sent-fg",
    failed: "tw-bg-ps-status-failed-bg tw-text-ps-status-failed-fg",
    received: "tw-bg-ps-status-received-bg tw-text-ps-status-received-fg",
    attention: "tw-bg-ps-status-attention-bg tw-text-ps-status-attention-fg",
    clarify: "tw-bg-ps-status-clarify-bg tw-text-ps-status-clarify-fg",
} as const;

/** Wspolna geometria komunikatu. */
export const psAlertBase =
    "tw-flex tw-min-w-0 tw-items-start tw-gap-ps-8 tw-p-ps-12 tw-rounded-ps-field tw-font-ps tw-text-ps-base tw-leading-ps-normal tw-break-words";

/** success, info i danger to te same pary co kapsulki (`psTone`); ostrzezenie komunikatu ma wlasna, jasniejsza pare. */
export const psAlertTone = {
    success: psTone.success,
    info: psTone.info,
    warning: "tw-bg-ps-alert-warning-bg tw-text-ps-alert-warning-fg",
    danger: psTone.error,
} as const;

/** Wspolna geometria, fokus i stan wylaczony wszystkich przyciskow w wygladzie ps (natywny <button>). */
export const psButtonBase =
    "tw-inline-flex tw-items-center tw-justify-center tw-gap-ps-6 tw-min-h-ps-compact tw-min-w-ps-compact tw-px-ps-10 tw-py-ps-5 tw-border-ps tw-border-solid tw-rounded-ps-md tw-font-ps tw-text-ps-base tw-font-ps-normal tw-leading-ps-normal tw-text-center tw-touch-manipulation tw-cursor-pointer " +
    "focus-visible:tw-outline focus-visible:tw-outline-ps focus-visible:tw-outline-ps-focus focus-visible:tw-outline-offset-ps " +
    "disabled:tw-bg-ps-disabled-bg disabled:tw-text-ps-disabled-text disabled:tw-border-ps-disabled-border disabled:tw-cursor-not-allowed disabled:tw-opacity-100";

type PsButtonStyle = {
    /** kolory w stanie zwyklym */
    normal: string;
    /** hover i wcisniecie (tylko dla aktywnego przycisku) */
    interactive: string;
    /** trwaly stan buttonIsActive: kolory z `active:` zapisane bez prefiksu, zamiast `normal` */
    pressed: string;
};

const primary: PsButtonStyle = {
    normal: "tw-bg-ps-primary tw-text-ps-on-primary tw-border-ps-primary",
    interactive:
        "enabled:hover:tw-bg-ps-primary-hover enabled:hover:tw-border-ps-primary-hover enabled:active:tw-bg-ps-primary-active enabled:active:tw-border-ps-primary-active",
    pressed: "tw-bg-ps-primary-active tw-text-ps-on-primary tw-border-ps-primary-active",
};
const outlinePrimary: PsButtonStyle = {
    normal: "tw-bg-ps-surface tw-text-ps-primary-outline tw-border-ps-primary",
    interactive:
        "enabled:hover:tw-bg-ps-primary-subtle enabled:hover:tw-text-ps-primary-outline-hover enabled:active:tw-bg-ps-surface-selected enabled:active:tw-text-ps-primary-outline-hover",
    pressed: "tw-bg-ps-surface-selected tw-text-ps-primary-outline-hover tw-border-ps-primary",
};
const secondary: PsButtonStyle = {
    normal: "tw-bg-ps-surface tw-text-ps-secondary tw-border-ps-secondary",
    interactive:
        "enabled:hover:tw-bg-ps-surface-muted enabled:hover:tw-text-ps-text enabled:active:tw-bg-ps-disabled-bg enabled:active:tw-text-ps-text",
    pressed: "tw-bg-ps-disabled-bg tw-text-ps-text tw-border-ps-secondary",
};
const danger: PsButtonStyle = {
    normal: "tw-bg-ps-danger tw-text-ps-on-primary tw-border-ps-danger",
    interactive:
        "enabled:hover:tw-bg-ps-danger-hover enabled:hover:tw-border-ps-danger-hover enabled:active:tw-bg-ps-danger-active enabled:active:tw-border-ps-danger-active",
    pressed: "tw-bg-ps-danger-active tw-text-ps-on-primary tw-border-ps-danger-active",
};
const outlineDanger: PsButtonStyle = {
    normal: "tw-bg-ps-surface tw-text-ps-danger tw-border-ps-danger",
    interactive:
        "enabled:hover:tw-bg-ps-error-bg enabled:hover:tw-text-ps-error-fg enabled:active:tw-bg-ps-danger enabled:active:tw-text-ps-on-primary",
    pressed: "tw-bg-ps-danger tw-text-ps-on-primary tw-border-ps-danger",
};
const approving: PsButtonStyle = {
    normal: "tw-bg-ps-success-fg tw-text-ps-on-primary tw-border-ps-success-fg",
    interactive: "enabled:hover:tw-underline enabled:active:tw-underline enabled:active:tw-decoration-2",
    pressed: "tw-bg-ps-success-fg tw-text-ps-on-primary tw-border-ps-success-fg tw-underline tw-decoration-2",
};
const outlineApproving: PsButtonStyle = {
    normal: "tw-bg-ps-surface tw-text-ps-success-fg tw-border-ps-success-fg",
    interactive: "enabled:hover:tw-bg-ps-success-bg enabled:active:tw-bg-ps-success-fg enabled:active:tw-text-ps-on-primary",
    pressed: "tw-bg-ps-success-fg tw-text-ps-on-primary tw-border-ps-success-fg",
};

/** Odpowiednik PS dla `buttonVariant` (nazwy wariantow Bootstrapa). Inna wartosc = brak wpisu: zostaje Bootstrap. */
const psButtonVariants: Record<string, PsButtonStyle> = {
    primary,
    "outline-primary": outlinePrimary,
    secondary,
    "outline-secondary": secondary,
    danger,
    "outline-danger": outlineDanger,
    success: approving,
    "outline-success": outlineApproving,
};

/** Klasy przycisku PS dla wariantu Bootstrapa albo `undefined`, gdy wariant nie ma jeszcze odpowiednika PS. */
export function psButtonClass(variant: string | undefined, { active = false } = {}): string | undefined {
    const style = variant ? psButtonVariants[variant] : undefined;
    if (!style) return undefined;
    return `${psButtonBase} ${active ? style.pressed : style.normal}${active ? "" : ` ${style.interactive}`}`;
}

/** Przycisk ikonowy w wygladzie ps (natywny <button>, bez klasy `.icon` narzucajacej 24 x 24 px). */
export const psIconButtonBase =
    "tw-inline-flex tw-items-center tw-justify-center tw-min-w-ps-compact tw-min-h-ps-compact tw-rounded-ps-md tw-border-0 tw-bg-transparent tw-cursor-pointer " +
    "enabled:hover:tw-bg-ps-primary-subtle enabled:active:tw-bg-ps-surface-selected " +
    "focus-visible:tw-outline focus-visible:tw-outline-ps focus-visible:tw-outline-ps-focus focus-visible:tw-outline-offset-ps " +
    "[@media(pointer:coarse)]:tw-min-h-ps-touch [@media(pointer:coarse)]:tw-min-w-ps-touch";

/** Kolor domyslny przycisku ikonowego (komunikat uzywa koloru tekstu komunikatu); zablokowany: wyszarzony, kursor not-allowed. */
export const psIconButton = `${psIconButtonBase} tw-text-ps-primary-outline disabled:tw-text-ps-disabled-text disabled:tw-cursor-not-allowed`;
