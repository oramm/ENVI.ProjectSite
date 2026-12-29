/**
 * Wspólna zawartość wiersza rejestru kontraktów.
 *
 * Układ zatwierdzony przez właściciela na makiecie `tmp/makieta-lista-kontraktow-v3.html`,
 * zakładka „Wariant A — jak w Zadaniach". Lista straciła wszystkie kolumny poza jedną
 * (Projekt, Oznaczenie, Rozpoczęcie, Zakończenie, Gwarancja oraz kolumnę znaczników) na rzecz
 * jednego bloku typograficznego.
 *
 * Umowa ENVI i umowa wykonawcy różnią się WYŁĄCZNIE kształtem wiersza — bez kolorowych
 * plakietek roli i bez ikon. Wzorzec przeniesiony z widoku zadań (TasksGlobal.tsx,
 * makeOurContractTitleHeader / makeOtherContractTitleHeader), żeby oba widoki mówiły tym samym
 * językiem:
 *   - umowa ENVI prowadzi identyfikatorem `OurId | alias`, a nazwa kontraktu jest tytułem;
 *   - umowa wykonawcy odwraca hierarchię: prowadzi „hero" `alias · wykonawca` (kotwica
 *     pamięciowa), pod nim identyfikator `typ · numer ➔ NASZA.UMOWA`, a nazwa kontraktu
 *     schodzi na drugi plan.
 * Strzałka do naszej umowy jest tu jedynym nośnikiem relacji nadzoru — dokładnie jak
 * w zadaniach. Brak powiązania NIE jest chowany: wychodzi jako ostrzegawczy tekst w miejscu
 * oznaczenia.
 *
 * Pozostałe decyzje właściciela wbudowane w ten plik:
 *  - umowa ENVI pokazuje Zamawiającego, koordynatora i administratora;
 *  - umowa wykonawcy pokazuje wykonawcę, Zamawiającego i Inżyniera;
 *  - zakresy przy obu rodzajach, na dolnym pasku;
 *  - plakietka integracji z FIDmanem na tym samym pasku, wyrównana do prawej;
 *  - wartość kontraktu NIE wchodzi do wiersza (lista bywa oglądana przy ludziach);
 *  - terminy nieobowiązkowe pojawiają się tylko wtedy, gdy są wpisane.
 */
import React from "react";
import { Badge } from "../../View/ui";
import { EntityData, OtherContract, OurContract, PersonData } from "../../../Typings/bussinesTypes";
import MainSetup from "../../React/MainSetupReact";
import {
    ContractStatusBadge,
    ContractTypeBadge,
    FidmanSyncBadge,
} from "../../View/Resultsets/CommonComponents";
import "./ContractRowContent.css";
import { formatDate, isOverdue } from "../../Letters/LettersList/LetterRowContent";

export type ContractRowContract = OurContract | OtherContract;

function isOurContract(contract: ContractRowContract): contract is OurContract {
    return !!(contract as OurContract).ourId;
}

/** Skrócone nazwy podmiotów, oddzielone kropką — tak samo jak w rejestrze pism. */
function entitiesLabel(entities?: EntityData[]): string {
    if (!entities?.length) return "";
    return entities
        .map((entity) => entity.shortName || entity.name || "")
        .filter(Boolean)
        .join(" · ");
}

function personLabel(person?: PersonData): string {
    if (!person) return "";
    return [person.name, person.surname].filter(Boolean).join(" ").trim();
}

/**
 * Umowa jest po terminie, gdy data zakończenia minęła, a status nie mówi, że to już zamknięta
 * sprawa. Zakończona i archiwalna umowa Z DEFINICJI ma datę w przeszłości — podświetlanie jej
 * byłoby ostrzeżeniem przed stanem normalnym, czyli szumem.
 */
function isEndDateOverdue(contract: ContractRowContract): boolean {
    if (!contract.endDate) return false;
    const closed: string[] = [MainSetup.ContractStatuses.FINISHED, MainSetup.ContractStatuses.ARCHIVAL];
    if (closed.includes(contract.status)) return false;
    return isOverdue(contract.endDate);
}

/** Wspólny ogon obu wariantów wiersza: typ, status i projekt. */
function LineTail({ contract }: { contract: ContractRowContract }) {
    return (
        <>
            <ContractTypeBadge type={contract._type} settlementMethod={contract.settlementMethod} />
            <ContractStatusBadge status={contract.status} />
            {contract._project?.ourId && <span className="contract-row-project">{contract._project.ourId}</span>}
        </>
    );
}

function OurContractBlock({ contract }: { contract: OurContract }) {
    const identifier = [contract.ourId, contract.alias].filter(Boolean).join(" | ");
    const employers = entitiesLabel(contract._employers);
    const coordinator = personLabel(contract._manager);
    const administrator = personLabel(contract._admin);

    return (
        <>
            <div className="contract-row-line">
                <span className="contract-row-id">{identifier}</span>
                <LineTail contract={contract} />
            </div>
            <div className="contract-row-hero tw-whitespace-pre-line">{contract.name}</div>
            {(employers || coordinator || administrator) && (
                <div className="contract-row-under">
                    {employers && (
                        <>
                            <b className="contract-row-strong">{employers}</b> — Zamawiający
                        </>
                    )}
                    {(coordinator || administrator) && (
                        <>
                            {employers && <br />}
                            {coordinator && (
                                <>
                                    koordynator: <b className="contract-row-strong">{coordinator}</b>
                                </>
                            )}
                            {coordinator && administrator && " · "}
                            {administrator && (
                                <>
                                    administrator: <b className="contract-row-strong">{administrator}</b>
                                </>
                            )}
                        </>
                    )}
                </div>
            )}
        </>
    );
}

function OtherContractBlock({ contract }: { contract: OtherContract }) {
    const contractors = entitiesLabel(contract._contractors);
    const employers = entitiesLabel(contract._employers);
    const engineers = entitiesLabel(contract._engineers);
    const relatedOurId = contract.ourIdRelated || contract._ourContract?.ourId || "";
    // Kotwica pamięciowa: alias i wykonawca. Gdy nie ma ani jednego, „hero" przejmuje nazwa
    // kontraktu — i wtedy pomijamy jej powtórzenie niżej, żeby nie stała w wierszu dwa razy
    // (ta sama reguła co w widoku zadań, TasksGlobal.makeOtherContractTitleHeader).
    const heroParts = [contract.alias, contractors].filter(Boolean) as string[];
    const hasAnchor = heroParts.length > 0;

    return (
        <>
            <div className="contract-row-line">
                <span className="contract-row-hero">
                    {hasAnchor
                        ? heroParts.map((part, index) => (
                              <React.Fragment key={index}>
                                  {index > 0 && <span className="contract-row-hero-sep"> · </span>}
                                  {part}
                              </React.Fragment>
                          ))
                        : contract.name}
                </span>
                <LineTail contract={contract} />
            </div>
            <div className="contract-row-id">
                {[contract._type?.name, contract.number].filter(Boolean).join(" · ")}{" "}
                <span className="contract-row-arrow">➔</span>{" "}
                {relatedOurId ? (
                    <span className="contract-row-related">{relatedOurId}</span>
                ) : (
                    <span className="contract-row-no-relation">brak powiązania</span>
                )}
            </div>
            {hasAnchor && <div className="contract-row-name tw-whitespace-pre-line">{contract.name}</div>}
            {(employers || engineers) && (
                <div className="contract-row-under">
                    {employers && (
                        <>
                            Zamawiający: <b className="contract-row-strong">{employers}</b>
                        </>
                    )}
                    {employers && engineers && " · "}
                    {engineers && (
                        <>
                            Inżynier: <b className="contract-row-strong">{engineers}</b>
                        </>
                    )}
                </div>
            )}
        </>
    );
}

/**
 * Kolumna terminów. Rozpoczęcie i zakończenie stoją zawsze (są obowiązkowe), pozostałe
 * wyłącznie gdy wpisane. Kolejność chronologiczna: najpierw koniec robót, potem zgłaszanie
 * wad, na końcu okresy odpowiedzialności za wady.
 */
function ContractDates({ contract }: { contract: ContractRowContract }) {
    const optional: [string, string | null | undefined][] = [
        ["zgł. wad", contract.defectsNotificationEndDate],
        ["gwarancja", contract.guaranteeEndDate],
        ["rękojmia", contract.warrantyEndDate],
    ];
    const endOverdue = isEndDateOverdue(contract);

    return (
        <div className="contract-row-dates">
            <div className="contract-row-dates-head">Terminy</div>
            <div className="contract-row-dates-row">
                <span className="contract-row-dates-key">rozpoczęcie</span>
                <span className="contract-row-dates-value">{formatDate(contract.startDate)}</span>
            </div>
            <div className="contract-row-dates-row">
                <span className="contract-row-dates-key">zakończenie</span>
                <span
                    className={`contract-row-dates-value ${endOverdue ? "contract-row-overdue" : ""}`}
                    title={endOverdue ? "Termin zakończenia minął, a umowa nie jest zamknięta" : undefined}
                >
                    {formatDate(contract.endDate)}
                </span>
            </div>
            {optional
                .filter(([, value]) => !!value)
                .map(([label, value]) => (
                    <div key={label} className="contract-row-dates-row">
                        <span className="contract-row-dates-key">{label}</span>
                        <span className="contract-row-dates-value">{formatDate(value)}</span>
                    </div>
                ))}
        </div>
    );
}

/**
 * Dolny pasek: zakresy z lewej, plakietka integracji z prawej.
 *
 * Trzy stany `_isFidmanIntegrated` znaczą co innego i tylko jeden rysuje plakietkę:
 *   `undefined` — typ umowy nie podlega synchronizacji, plakietki nie ma wcale;
 *   `false`     — mógłby być zintegrowany, ale nie jest; też bez plakietki, bo to stan normalny
 *                 dla świeżej umowy, a nie wyróżnik (od szukania takich jest filtr w panelu);
 *   `true`      — plakietka.
 *
 * Plakietka to ten sam `FidmanSyncBadge`, co w karcie kontraktu (ContractMainHeader) — jeden
 * wygląd stanu integracji w całej aplikacji. Różni się ŹRÓDŁO odczytu i dlatego mapowanie jest
 * jawne: karta czyta stan kolejki wysyłkowej i przekazuje wszystkie pięć stanów, lista zna
 * wyłącznie trwały link `Contracts.FidmanContractId` i umie rozstrzygnąć tylko „jest w FIDmanie"
 * (`SENT`) albo „nie ma czego pokazać" (`NONE`). Lista NIE pokaże więc „do dopchnięcia" ani
 * „brakujące dane” — to widać w karcie kontraktu, gdzie jest też przycisk ponowienia.
 */
function ContractRowBottomBar({ contract }: { contract: ContractRowContract }) {
    const names = contract._contractRangesNames ?? [];
    const isIntegrated = contract._isFidmanIntegrated === true;
    const isDocumentMissing = contract._isContractDocumentMissing === true;
    if (!names.length && !isIntegrated && !isDocumentMissing) return null;

    return (
        <div className="contract-row-bottom">
            <div className="contract-row-ranges">
                {names.map((name, index) => (
                    <span key={index} className="contract-row-range">
                        {name}
                    </span>
                ))}
            </div>
            {/* ponytail: bez opakowania i bez `margin-left:auto` — pusty div zakresów zostaje
                pierwszym dzieckiem, więc `space-between` sam dosuwa plakietki do prawej. */}
            <span className="tw-flex tw-flex-wrap tw-items-center tw-gap-2">
                <ContractDocumentBadge contract={contract} />
                {isIntegrated && <FidmanSyncBadge status="SENT" />}
            </span>
        </div>
    );
}

/**
 * Plakietka braku umowy na Dysku — wynik kontroli z zadania cyklicznego
 * (PS-nodeJS: contractDocuments/ContractDocumentsCheck).
 *
 * Rysowana WYŁĄCZNIE przy `true`. `false` znaczy „sprawdzono, umowa jest" — nie ma czego
 * pokazywać. `undefined` znaczy „NIE sprawdzano", bo umowa nie ma sprawy „umowa" (starsza
 * struktura folderów, ok. 166 z 785) albo kontrola tam jeszcze nie dotarła; oznaczanie takiej
 * umowy byłoby zarzutem bez pokrycia.
 *
 * Jest odnośnikiem otwierającym dokładnie ten folder, w którym pliku brakuje — komunikat
 * o braku ma być drogą do jego usunięcia, a nie samym zarzutem. Gdy backend nie oddał adresu
 * folderu, zostaje sama plakietka bez odnośnika.
 *
 * Kolor: `danger`, a nie `warning`. Obok stoi zielona plakietka FIDmana o odwrotnej wymowie
 * („wszystko w porządku") — dwie plakietki w jednej linii muszą się różnić na tyle, żeby nikt
 * nie odczytał ich jako dwóch stopni tego samego stanu.
 */
export function ContractDocumentBadge({ contract }: { contract: ContractRowContract }) {
    if (contract._isContractDocumentMissing !== true) return null;

    const checkedAt = contract._contractDocumentCheckedAt;
    const badge = (
        <Badge bg="danger" text="light" title={checkedAt ? `Sprawdzono ${formatDate(checkedAt)}` : undefined}>
            Uzupełnij umowę na dysku
        </Badge>
    );
    if (!contract._contractDocumentFolderUrl) return badge;

    return (
        <a
            href={contract._contractDocumentFolderUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="tw-no-underline"
        >
            {badge}
        </a>
    );
}

export function ContractRowContent({ contract }: { contract: ContractRowContract }) {
    return (
        <div className="contract-row">
            {/* 250px na terminy, reszta na treść; poniżej ~820px terminy schodzą pod treść.
                Grid wewnątrz JEDNEJ komórki tabeli, a nie druga kolumna FilterableTable —
                dzięki temu na wąskim ekranie terminy się zwijają, zamiast ściskać nazwę umowy. */}
            <div
                className="tw-flex tw-flex-wrap tw-items-start tw-gap-[18px]"
            >
                <div className="tw-flex tw-min-w-0 tw-flex-[1_1_340px] tw-flex-col tw-gap-2">
                    {isOurContract(contract) ? (
                        <OurContractBlock contract={contract} />
                    ) : (
                        <OtherContractBlock contract={contract as OtherContract} />
                    )}
                </div>
                <div className="tw-min-w-[200px] tw-flex-[0_1_250px]">
                    <ContractDates contract={contract} />
                </div>
            </div>
            <ContractRowBottomBar contract={contract} />
        </div>
    );
}
