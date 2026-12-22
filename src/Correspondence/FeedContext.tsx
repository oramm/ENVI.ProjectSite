import React from "react";
import { Case, OtherContract, OurContract } from "../../Typings/bussinesTypes";
import { entitiesLabel, groupCasesByContext, milestoneLabel } from "../Letters/LettersList/LetterRowContent";
import { FeedRow } from "./feed";

type Place = { key: string; contract?: OurContract | OtherContract; cases: Case[] };

/** Gdzie pozycja wisi: kontrakty ze sprawami. Pismo może mieć sprawy z kilku kontraktów. */
export function rowPlaces(row: FeedRow): Place[] {
    if (row.kind === "letter") return groupCasesByContext(row.item?._cases, "contract");
    const { contract, case: one } = row.context ?? {};
    return contract || one ? [{ key: "context", contract, cases: one ? [one] : [] }] : [];
}

export const projectOf = (row: FeedRow) => row.kind === "letter" ? row.item?._project?.ourId : row.context?.projectOurId ?? undefined;

/** Numer kontraktu, a obok niego zawsze alias, jeśli kontrakt go ma. */
function ContractName({ contract }: { contract: OurContract | OtherContract }) {
    const ourId = (contract as OurContract).ourId;
    return <>
        <span className={"feed-chip" + (ourId ? " our" : "")} title={ourId ? "Nasz kontrakt" : "Kontrakt wykonawcy"}>
            {ourId || contract.number?.trim() || "bez numeru"}
        </span>
        {contract.alias && <>{" "}<b>{contract.alias}</b></>}
    </>;
}

const supervision = (contract: OurContract | OtherContract) => (contract as OtherContract).ourIdRelated;

/** Wykonawca, projekt, typ i nadzór rozdzielone kropką. */
export function ContractLine({ contract, projectOurId }: { contract: OurContract | OtherContract; projectOurId?: string }) {
    const ours = !!(contract as OurContract).ourId;
    const contractors = entitiesLabel(contract._contractors);
    const parts = [
        contractors && <b>{contractors}</b>, projectOurId,
        ours ? "nasz kontrakt" : contract._type?.name,
        !ours && supervision(contract) && <>nadzór <b>{supervision(contract)}</b></>,
    ].filter(Boolean);
    return <div><ContractName contract={contract} />{parts.map((part, index) => <React.Fragment key={index}> · {part}</React.Fragment>)}</div>;
}

function CaseName({ item, milestone = true }: { item: Case; milestone?: boolean }) {
    const parent = milestone && milestoneLabel(item._parent);
    return <>{parent && <>{parent} › </>}<b>{item._displayNumber}</b> {item._type?.name}{item.name?.trim() && ` — ${item.name.trim()}`}</>;
}

/** Kontekst w wierszu listy. */
export function RowPlace({ row }: { row: FeedRow }) {
    const places = rowPlaces(row);
    const projectOurId = projectOf(row);
    if (!places.length) return <div className="feed-muted">
        {projectOurId && <div>Projekt <b>{projectOurId}</b> · bez kontraktu</div>}
        <div className="feed-nocase">bez sprawy</div>
    </div>;
    return <div className="feed-muted">{places.map(({ key, contract, cases }) => <React.Fragment key={key}>
        {contract && <ContractLine contract={contract} projectOurId={projectOurId} />}
        {cases.length ? cases.map(item => <div key={item.id}><CaseName item={item} /></div>) : <div className="feed-nocase">bez sprawy</div>}
    </React.Fragment>)}</div>;
}

/** Skrót kontekstu w nagłówku panelu. */
export function PanelPlace({ row }: { row: FeedRow }) {
    const places = rowPlaces(row);
    if (!places.length) return <>{projectOf(row) && <>Projekt <b>{projectOf(row)}</b> · </>}bez sprawy</>;
    return <>{places.map(({ key, contract, cases }) => <div key={key}>
        {contract && <ContractName contract={contract} />}
        {cases.map((item, index) => <React.Fragment key={item.id}>{index > 0 || contract ? " · " : ""}<CaseName item={item} milestone={false} /></React.Fragment>)}
        {!cases.length && " · bez sprawy"}
    </div>)}</>;
}

/** Pola „Kontrakt”, „Zadanie” i „Sprawa” w podglądzie pisma. */
export function PlaceFields({ row }: { row: FeedRow }) {
    return <>{rowPlaces(row).map(({ key, contract, cases }) => <React.Fragment key={key}>
        {contract && <><dt>Kontrakt</dt><dd><ContractLine contract={contract} projectOurId={projectOf(row)} /></dd></>}
        {contract?.name && <><dt>Zadanie</dt><dd>{contract.name}</dd></>}
        <dt>Sprawa</dt><dd>{cases.length ? cases.map(item => <div key={item.id}><CaseName item={item} /></div>) : "bez sprawy"}</dd>
    </React.Fragment>)}</>;
}
