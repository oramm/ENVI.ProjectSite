/**
 * Zawartość wiersza listy faktur sprzedażowych.
 *
 * Układ z makiety `tmp/makieta-lista-faktur-v1.html`, wariant A („drzewko stron”), wybrany przez
 * właściciela z poprawką: bez nazwy kontraktu — wystarczy górna linia kontekstu (oznaczenie,
 * projekt, alias, typ umowy).
 *
 * Wiersz mówi tym samym językiem co rejestr pism i rejestr kontraktów:
 *  - kontekst na górze: plakietka oznaczenia kontraktu, projekt, alias, typ (jak w pismach);
 *  - podmioty trzecie schodzą pod nabywcę drzewkiem `├ └` — tym samym znakiem co sprawy w pismach;
 *  - daty stoją w jednej kolumnie bocznej (jak terminy w kontraktach), więc się nie zawijają;
 *  - stopka z właścicielem i aktualizacją siedzi POD treścią w lewej kolumnie, nie pod całym
 *    wierszem: pod kolumną kwot robiła pusty pas przy krótkich fakturach.
 *
 * Numer faktury nie zawija się nigdy: korekty mają numery w rodzaju `FV-K_1/175/2026` i łamały się
 * w kolumnie na dwie linie.
 *
 * Uwaga do stopki: `LastUpdated` stempluje baza przy każdym zapisie, ale `EditorId` wpisuje front
 * przy zapisie z modalu. Zapisy idące inną drogą (kopia faktury, aktualizacje statusów KSeF po
 * stronie serwera) potrafią zostawić poprzednie nazwisko — dlatego pole podpisane jest „aktualizacja”,
 * a nie „zmienił”. Puste pola (658 faktur bez edytora w bazie z 16.06) wychodzą jako „—”.
 */
import React from "react";
import { Badge } from "../../View/ui";
import { EntityData, Invoice, InvoiceThirdParty, PersonData } from "../../../Typings/bussinesTypes";
import Tools from "../../React/Tools/Tools";
import ToolsDate from "../../React/Tools/ToolsDate";
import { InvoiceStatusBadge } from "../../View/Resultsets/CommonComponents";
import { formatDate, isOverdue } from "../../Letters/LettersList/LetterRowContent";
import { thirdPartyRoleName } from "./thirdPartyRoles";

const S = {
    // Kolumna terminów obok treści dopiero od md; na telefonie schodzi pod nią, zamiast ściskać tekst.
    // Wiersze poza ekranem przeglądarka układa dopiero przy przewijaniu; wysokość zastępcza jak typowej faktury.
    top: "tw-grid tw-items-start tw-gap-4 [contain-intrinsic-size:auto_120px] [content-visibility:auto] md:tw-grid-cols-[minmax(0,1fr)_232px]",
    stack: "tw-flex tw-min-w-0 tw-flex-col tw-gap-1.5 [word-break:break-word]",
    ctx: "tw-flex tw-flex-wrap tw-items-baseline tw-gap-1.5 tw-text-ps-sm",
    chip: "tw-whitespace-nowrap tw-rounded-ps-sm tw-bg-ps-success-fg tw-px-1.5 tw-text-ps-xs tw-font-ps-bold tw-tabular-nums tw-text-ps-on-primary",
    proj: "tw-text-ps-xs tw-tabular-nums tw-text-ps-text-secondary",
    alias: "tw-font-ps-semibold tw-text-ps-text-label",
    ctype: "tw-text-ps-text-secondary",
    numLine: "tw-flex tw-flex-wrap tw-items-baseline tw-gap-2",
    number: "tw-whitespace-nowrap tw-font-ps-bold tw-tabular-nums",
    buyer: "tw-text-ps-md tw-font-ps-semibold",
    buyerAddr: "tw-text-ps-xs tw-text-ps-text-secondary",
    desc: "tw-text-ps-text-label",
    label: "tw-text-ps-text-secondary",
    head: "tw-mb-0.5 tw-text-ps-xs tw-font-ps-bold tw-uppercase tw-tracking-wider tw-text-ps-text-secondary",
    tpRow: "tw-grid tw-grid-cols-[15px_1fr] tw-text-ps-sm",
    tree: "tw-font-ps-mono tw-text-ps-text-secondary",
    tpRole: "tw-text-ps-xs tw-font-ps-bold tw-uppercase tw-tracking-wide tw-text-ps-text-secondary",
    tpNip: "tw-text-ps-xs tw-tabular-nums tw-text-ps-text-secondary",
    sideBox: "tw-border-0 tw-border-solid tw-border-ps-border max-md:tw-border-t max-md:tw-pt-2 md:tw-border-l md:tw-pl-3.5",
    sideRow: "tw-flex tw-items-baseline tw-justify-between tw-gap-2.5 tw-text-ps-sm",
    sideKey: "tw-text-ps-xs tw-font-ps-bold tw-uppercase tw-tracking-wide tw-text-ps-text-secondary",
    sideValue: "tw-whitespace-nowrap tw-tabular-nums tw-text-ps-text-label",
    sideValueOverdue: "tw-whitespace-nowrap tw-font-ps-semibold tw-tabular-nums tw-text-ps-warning-fg",
    amount: "tw-mt-2 tw-flex tw-items-baseline tw-justify-between tw-gap-2.5 tw-border-0 tw-border-t tw-border-solid tw-border-ps-border tw-pt-1.5",
    amountValue: "tw-whitespace-nowrap tw-text-ps-lg tw-font-ps-bold tw-tabular-nums",
    amountGross: "tw-text-right tw-text-ps-xs tw-tabular-nums tw-text-ps-text-secondary",
    foot: "tw-text-ps-xs tw-text-ps-text-secondary",
    footStrong: "tw-font-ps-semibold tw-text-ps-text-label",
};

function personLabel(person?: PersonData): string {
    if (!person) return "";
    return [person.name, person.surname].filter(Boolean).join(" ").trim();
}

function entityAddressLine(entity?: EntityData): string {
    if (!entity) return "";
    return [entity.address, entity.taxNumber ? `NIP ${entity.taxNumber}` : ""].filter(Boolean).join(" · ");
}

/**
 * Podmioty trzecie: nowa lista `_thirdParties`, a gdy pusta — stare pojedyncze pole `_thirdParty`
 * (faktury sprzed migracji na tabelę InvoiceThirdParties nadal je mają).
 */
function thirdPartiesOf(invoice: Invoice): InvoiceThirdParty[] {
    if (invoice._thirdParties?.length) return invoice._thirdParties.filter((item) => !!item._entity);
    if (invoice.includeThirdParty && invoice._thirdParty) return [{ role: null, _entity: invoice._thirdParty }];
    return [];
}

function InvoiceContext({ invoice }: { invoice: Invoice }) {
    const contract = invoice._contract;
    if (!contract) return null;
    return (
        <div className={S.ctx}>
            {contract.ourId && <span className={S.chip}>{contract.ourId}</span>}
            {contract._project?.ourId && <span className={S.proj}>{contract._project.ourId}</span>}
            {contract.alias && <span className={S.alias}>{contract.alias}</span>}
            {contract._type?.name && <span className={S.ctype}>{contract._type.name}</span>}
        </div>
    );
}

function ThirdParties({ invoice }: { invoice: Invoice }) {
    const thirdParties = thirdPartiesOf(invoice);
    if (!thirdParties.length) return null;

    return (
        <div>
            <div className={S.head}>Podmioty trzecie</div>
            {thirdParties.map((thirdParty, index) => {
                const roleName = thirdPartyRoleName(thirdParty.role);
                return (
                    <div key={`${thirdParty._entity?.id}-${index}`} className={S.tpRow}>
                        <span className={S.tree}>{index === thirdParties.length - 1 ? "└" : "├"}</span>
                        <span>
                            {roleName && <span className={S.tpRole}>{roleName} </span>}
                            <span>{thirdParty._entity?.name}</span>{" "}
                            {thirdParty._entity?.taxNumber && <span className={S.tpNip}>{thirdParty._entity.taxNumber}</span>}
                        </span>
                    </div>
                );
            })}
        </div>
    );
}

/** Kolumna boczna: daty jedna pod drugą (koniec zawijania w wąskich kolumnach) i kwoty. */
function InvoiceDates({ invoice }: { invoice: Invoice }) {
    const deadline = invoice.paymentDeadline;
    const deadlineOverdue = !!deadline && isOverdue(deadline);

    return (
        <div className={S.sideBox}>
            <div className={S.head}>Terminy</div>
            <div className={S.sideRow}>
                <span className={S.sideKey}>sprzedaż</span>
                <span className={S.sideValue}>{formatDate(invoice.issueDate)}</span>
            </div>
            <div className={S.sideRow}>
                <span className={S.sideKey}>wystawiono</span>
                <span className={S.sideValue}>{formatDate(invoice.sentDate)}</span>
            </div>
            <div className={S.sideRow}>
                <span className={S.sideKey}>płatność do</span>
                <span className={deadlineOverdue ? S.sideValueOverdue : S.sideValue}>{formatDate(deadline)}</span>
            </div>
            {invoice._totalNetValue !== undefined && invoice._totalNetValue !== null && (
                <>
                    <div className={S.amount}>
                        <span className={S.sideKey}>netto, zł</span>
                        <span className={S.amountValue}>{Tools.formatNumber(invoice._totalNetValue)}</span>
                    </div>
                    {invoice._totalGrossValue !== undefined && invoice._totalGrossValue !== null && (
                        <div className={S.amountGross}>brutto: {Tools.formatNumber(invoice._totalGrossValue)}</div>
                    )}
                </>
            )}
        </div>
    );
}

function InvoiceFooter({ invoice }: { invoice: Invoice }) {
    const owner = personLabel(invoice._owner);
    const editor = personLabel(invoice._editor);
    const lastUpdated = invoice._lastUpdated ? ToolsDate.dateToDDmmmYYYYHHMM(invoice._lastUpdated) : "";
    if (!owner && !editor && !lastUpdated) return null;

    return (
        <div className={S.foot}>
            <span>
                właściciel: <b className={S.footStrong}>{owner || "—"}</b>
            </span>{" "}
            <span>·</span>{" "}
            <span title="Osoba i czas ostatniego zapisu faktury">
                aktualizacja: <b className={S.footStrong}>{editor || "—"}</b>
                {lastUpdated ? `, ${lastUpdated}` : ""}
            </span>
        </div>
    );
}

export function InvoiceRowContent({ invoice }: { invoice: Invoice }) {
    const isCorrection = !!invoice.correctedInvoiceId;

    return (
        <div className={S.top}>
            <div className={S.stack}>
                <InvoiceContext invoice={invoice} />
                <div className={S.numLine}>
                    {invoice.number && (
                        <span className={`${S.number} ${isCorrection ? "tw-text-ps-md" : "tw-text-ps-lg"}`}>
                            {invoice.number}
                        </span>
                    )}
                    <InvoiceStatusBadge status={invoice.status} />
                    {isCorrection && (
                        <Badge bg="warning" text="dark">
                            Korekta
                        </Badge>
                    )}
                    {invoice._corrections && invoice._corrections.length > 0 && (
                        <Badge bg="info" text="light">
                            Ma korekty ({invoice._corrections.length})
                        </Badge>
                    )}
                </div>
                {invoice._entity && (
                    <div>
                        <div className={S.buyer}>{invoice._entity.name}</div>
                        {entityAddressLine(invoice._entity) && (
                            <div className={S.buyerAddr}>{entityAddressLine(invoice._entity)}</div>
                        )}
                    </div>
                )}
                <ThirdParties invoice={invoice} />
                {invoice.description && (
                    <div className={S.desc}>
                        <span className={S.label}>Opis:</span> {invoice.description}
                    </div>
                )}
                {isCorrection && invoice.correctionReason && (
                    <div className={S.desc}>
                        <span className={S.label}>Powód korekty:</span> {invoice.correctionReason}
                    </div>
                )}
                <InvoiceFooter invoice={invoice} />
            </div>
            <InvoiceDates invoice={invoice} />
        </div>
    );
}
