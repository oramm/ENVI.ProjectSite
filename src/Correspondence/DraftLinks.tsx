import React, { useEffect, useState } from "react";
import { Button } from "../View/ui";
import RepositoryReact from "../React/RepositoryReact";
import { fetchSyncStatus, LetterOption, mailboxLetters } from "./correspondenceApi";
import { Dispatch, dispatchApi, DispatchBox, DraftChanges } from "./dispatchApi";
import { RecordPicker } from "./RecordPicker";

type Option = { id: number; name?: string; _ourIdOrNumber_Name?: string; _typeFolderNumber_TypeName_Number_Name?: string };
const label = (item: Option) => item._ourIdOrNumber_Name || item._typeFolderNumber_TypeName_Number_Name || item.name || "Bez nazwy";
const options = (route: string, scope: object) => RepositoryReact.request<Option[]>(route, "POST", { orConditions: [scope] });

export function DraftLinks({ draft, disabled, save }: {
    draft: Dispatch; disabled: boolean; save: (changes: DraftChanges) => void;
}) {
    const [box, setBox] = useState<DispatchBox>();
    const [contracts, setContracts] = useState<Option[]>([]);
    const [cases, setCases] = useState<Option[]>([]);
    const [letters, setLetters] = useState<LetterOption[]>([]);
    const [error, setError] = useState("");
    const [revision, retry] = useState(0);
    const contractId = box?.contractId ?? draft.contractId ?? draft.effectiveContractId;
    useEffect(() => {
        let current = true;
        setError("");
        async function load() {
            const boxes = await dispatchApi.boxes();
            const sender = boxes.find(b => b.id === draft.mailboxId);
            if (!sender || !current) throw Error();
            setBox(sender);
            const fail = () => { if (current) setError("Nie udało się pobrać wszystkich powiązań."); };
            options("contracts", { projectId: sender.projectId })
                .then(items => { if (current) setContracts(items); }).catch(fail);
            const projectOurId = sender.contractId ? undefined :
                (await fetchSyncStatus()).mailboxes.find(b => b.id === sender.id)?.projectOurId;
            if (!sender.contractId && !projectOurId) throw Error();
            const items = await mailboxLetters({ ...sender, projectOurId });
            if (current) setLetters(items);
        }
        load().catch(() => { if (current) setError("Nie udało się pobrać powiązań skrzynki."); });
        return () => { current = false; };
    }, [draft.mailboxId, revision]);
    useEffect(() => {
        let current = true;
        setCases([]);
        if (contractId) options("cases", { contractId, milestoneParentType: "CONTRACT" })
            .then(items => { if (current) setCases(items); })
            .catch(() => { if (current) setError("Nie udało się pobrać spraw."); });
        return () => { current = false; };
    }, [contractId, revision]);

    function link(title: string, id: number, items: Option[], remove?: () => void) {
        const inherited = title === "Sprawa" ? [draft.caseNumber, draft.caseName] : [draft.contractNumber, draft.contractName];
        const item = items.find(i => i.id === id);
        return <div>{title}: {item ? label(item) : inherited.filter(Boolean).join(" — ") || "Bez nazwy"}
            {remove && <Button variant="link" size="sm" disabled={disabled} onClick={remove}>Odłącz {title === "Sprawa" ? "sprawę" : "kontrakt"}</Button>}
        </div>;
    }
    return <section className="tw-grid tw-gap-ps-8 tw-mb-ps-16" aria-label="Powiązania">
        <h3 className="tw-text-ps-md tw-font-ps-semibold tw-mb-0">Powiązania wiadomości roboczej</h3>
        {error && <div role="alert">{error} <Button size="sm" onClick={() => retry(n => n + 1)}>Ponów</Button></div>}
        {draft.caseId && !contractId ? <small>Kontrakt wynika ze sprawy.</small> : contractId ? link("Kontrakt", contractId, contracts, box?.contractId || !box ? undefined :
            () => save({ contractId: null, caseId: null })) :
            <RecordPicker options={contracts} label={label} placeholder="Wybierz kontrakt…" disabled={disabled || !box}
                onPick={item => save({ contractId: item.id, caseId: null })} />}
        {draft.caseId ? link("Sprawa", draft.caseId, cases, () => save({ caseId: null })) :
            <RecordPicker options={cases} label={label} placeholder={contractId ? "Wybierz sprawę…" : "Sprawa po wyborze kontraktu"}
                disabled={disabled || !contractId} onPick={item => save({ caseId: item.id })} />}
        {draft.regardingLetterId ? <div>Dotyczy pisma {draft.regardingLetter?.number || (draft.regardingLetter?.description ? "" : "bez numeru")} {draft.regardingLetter?.description}
            <Button variant="link" size="sm" disabled={disabled} onClick={() => save({ regardingLetterId: null })}>Odłącz pismo</Button>
        </div> : <RecordPicker options={letters} placeholder="Dotyczy pisma…" disabled={disabled}
            label={l => [l.number, l.description].filter(Boolean).join(" · ") || "Bez numeru"}
            onPick={l => save({ regardingLetterId: l.id })} />}
        <small className="tw-text-ps-text-secondary">Mail roboczy nie zmienia statusu pisma. Zmiana powiązań odłącza pliki z poprzednich folderów.</small>
    </section>;
}
