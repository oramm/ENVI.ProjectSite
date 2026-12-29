import { ScreenTitle } from "../React/MainWindow/ScreenTitle";
import React, { useEffect, useRef, useState } from "react";
import { Alert, Badge, Button, Col, Container, Form, Modal, Row, Spinner, ToggleButton, ToggleButtonGroup } from "../View/ui";
import ConfirmModal from "../View/Modals/ConfirmModal";
import SbConflictQueue from "./SbConflictQueue";
import EagAccessModal from "./EagAccessModal";
import { fetchSbAccess } from "./sbAccessApi";
import { addSbGeneralMailbox, fetchSbAgentAccess, fetchSbCandidates, fetchSbEntries, fetchSbMailboxes, fetchSbEvents, fetchSbHealthReport, fetchSbUnlinkedMembers, giveSbSecret, performSbAction, requestSbHealth,
    rotateSbMailboxPasswords, setSbLevels, setSbMailboxAllEmployees, takeOverSbMailbox, takeSbSecret, SbAction, SbAgentAccess, SbCandidate, SbEntry, SbEvent, SbFetchResult, SbLevels, SbMailbox, SbRotationBatch, SbUnlinkedMember } from "./sbManageApi";
import { mailboxAction } from "../Mailboxes/mailboxesService";
import { agentStateTone, assignableEntries, availableActions, canReceiveSecret, canRequestHealth, confirmationContent, defaultSecretRecipients, describeDrive, describeFailure,
    describeGithub, describeLevels, describeOutcome, entryGroups, groupKey, formatHealthDate, healthColumn, healthPending, healthContentNote, healthRetentionNote,
    generalMailboxes, healthToolLabel, healthVersions, mailboxChoices, mailboxPeople, managedSecretNames, manualExplanation, manualPasswordWarning, noLevels, personSecrets,
    psDbOptions, repoOptions, roleLabel, secretCharacterCount, secretConfirmationError, secretHealthState, secretInputError, secretLabel, secretRecipients, secretsState, sharedSecretNames, statusViews, takeSecretConfirmation,
    routeAccessLabel, toggleMailbox } from "./sbManageView";
import { encryptSecretForKey } from "./sbSecretCrypto";

const personLabel = (person: { name: string; surname: string; systemEmail: string | null }) =>
    `${person.surname} ${person.name} - ${person.systemEmail || "brak adresu"}`;
const loading = <Spinner animation="border" size="sm" role="status" aria-label="Wczytywanie" />;
const pillTone = { ok: "tw-bg-ps-success-bg tw-text-ps-sb-success-fg", bad: "tw-bg-ps-error-bg tw-text-ps-error-fg", warn: "tw-bg-ps-warning-bg tw-text-ps-sb-warning-fg", off: "tw-bg-ps-surface-muted tw-text-ps-sb-muted" };
const Pill = ({ tone, children }: { tone: keyof typeof pillTone; children: React.ReactNode }) =>
    <span className={`tw-inline-block tw-whitespace-nowrap tw-rounded-full tw-px-2 tw-py-px tw-text-xs ${pillTone[tone]}`}>{children}</span>;
const keyState = (entry: SbEntry) => entry.publicKeyJwk === undefined ? "Brak danych o kluczu" : entry.publicKeyJwk ? "Klucz zapisany" : "Brak klucza";
const PendingHealth = ({ entry }: { entry: SbEntry }) => healthPending(entry)
    ? <Pill tone="warn">prośba czeka{entry.healthRefreshRequestedAt && " · " + formatHealthDate(entry.healthRefreshRequestedAt)}</Pill>
    : null;
const levelPill = (label: string, high: boolean) => label === "brak" ? <Pill tone="off">brak</Pill> : <Pill tone={high ? "warn" : "ok"}>{label}</Pill>;
const chip = "tw-whitespace-nowrap tw-rounded-ps-md tw-bg-ps-surface-muted tw-px-1.5 tw-font-mono tw-text-xs";
const issuedPill = (given: boolean) => given ? <Pill tone="ok">wydane</Pill> : <Pill tone="warn">czeka na komputer</Pill>;
/** "Zmień hasła wszystkich skrzynek": postęp partii z PS; `total` znany po pierwszej odpowiedzi. */
type Rotation = { total: number | null; rotated: number; afterId: number; failed: SbRotationBatch["failed"]; running: boolean; error: string | null };

export default function SbAccessManagePage({ title }: { title: string }) {
    const [showConflicts, setShowConflicts] = useState(false);
    const [showEag, setShowEag] = useState(false);
    const [access, setAccess] = useState<"loading" | "error" | "denied" | "granted">("loading");
    const [entries, setEntries] = useState<SbFetchResult<SbEntry[]> | null>(null);
    const [candidates, setCandidates] = useState<SbFetchResult<SbCandidate[]> | null>(null);
    const [members, setMembers] = useState<SbFetchResult<SbUnlinkedMember[]> | null>(null);
    const [message, setMessage] = useState<{ variant: "success" | "warning" | "danger"; message: string } | null>(null);
    const [busy, setBusy] = useState<string | null>(null);
    const [inviting, setInviting] = useState(false);
    const [candidateId, setCandidateId] = useState("");
    const [assignments, setAssignments] = useState<Record<string, string>>({});
    const [confirmation, setConfirmation] = useState<{ action: "block" | "revoke"; entry: SbEntry } | null>(null);
    const [historyPerson, setHistoryPerson] = useState<SbEntry | null>(null);
    const [selectedId, setSelectedId] = useState<number | null>(null);
    const [levelsDraft, setLevelsDraft] = useState<SbLevels>(noLevels);
    // Stan z chwili wyboru osoby: odświeżenie listy w tle nie może go podmienić, bo zgubiłoby cudzą zmianę.
    const [levelsBase, setLevelsBase] = useState<SbLevels | undefined>();
    const [levelsError, setLevelsError] = useState<string | null>(null);
    const [mailboxes, setMailboxes] = useState<SbFetchResult<SbMailbox[]> | null>(null);
    const [events, setEvents] = useState<SbFetchResult<SbEvent[]> | null>(null);
    // Hasła (SBD-2): jawne hasło żyje tylko w polu dialogu i znika po wysyłce albo zamknięciu.
    const [sharing, setSharing] = useState<"all" | number | null>(null);
    const [shareEntries, setShareEntries] = useState<SbEntry[]>([]);
    const [shareName, setShareName] = useState("");
    const [sharePassword, setSharePassword] = useState("");
    const [shareRepeated, setShareRepeated] = useState("");
    const [shareSelected, setShareSelected] = useState<number[]>([]);
    const [shareChanged, setShareChanged] = useState(false);
    const [shareResults, setShareResults] = useState<Record<number, { ok: boolean; message: string }>>({});
    const shareResultsRef = useRef<HTMLFieldSetElement>(null);
    const [taking, setTaking] = useState<{ entry: SbEntry; name: string } | null>(null);
    const [healthError, setHealthError] = useState<string | null>(null);
    // Skrzynki firmy (SKO): dopisanie, przejęcie hasła przez PS, zmiana haseł wszystkich skrzynek.
    const [addingMailbox, setAddingMailbox] = useState(false);
    const [newAddress, setNewAddress] = useState("");
    const [addError, setAddError] = useState<string | null>(null);
    const [takingOver, setTakingOver] = useState<SbMailbox | null>(null);
    const [confirmRotation, setConfirmRotation] = useState(false);
    const [rotation, setRotation] = useState<Rotation | null>(null);
    const mailboxList = mailboxes?.ok ? mailboxes.data : [];
    const managed = managedSecretNames(mailboxList);

    async function refresh() {
        // Każda lista ma własny wynik; awaria GitHuba nie zasłania rejestru ani kandydatów.
        await Promise.all([
            fetchSbEntries().then(setEntries), fetchSbCandidates().then(setCandidates), fetchSbMailboxes().then(setMailboxes),
            fetchSbUnlinkedMembers().then(result => { setMembers(result); setAssignments({}); }),
        ]);
    }
    useEffect(() => {
        document.title = title;
        let active = true;
        fetchSbAccess().then(result => {
            if (!active) return;
            setAccess(result === "error" ? "error" : result.canManage ? "granted" : "denied");
            if (result !== "error" && result.canManage) void refresh();
        });
        return () => { active = false; };
    }, [title]);

    useEffect(() => {
        if (!historyPerson) return;
        let active = true;
        setEvents(null);
        fetchSbEvents(historyPerson.personId).then(result => { if (active) setEvents(result); });
        return () => { active = false; };
    }, [historyPerson]);

    async function operate(action: SbAction, person: SbEntry | SbCandidate, githubLogin?: string, inConfirmation = false) {
        if (busy) return;
        setBusy(`${person.personId}/${action}`);
        const result = await performSbAction(person.personId, action, githubLogin);
        if (result.ok) {
            setMessage(describeOutcome(action, personLabel(person), result.result, result.note));
            if (action === "invite") { setInviting(false); setCandidateId(""); }
        } else if (!inConfirmation) {
            setMessage({ variant: "danger", message: describeFailure(result.status, result.message) });
        }
        await refresh();
        setBusy(null);
        if (!result.ok && inConfirmation) throw new Error(describeFailure(result.status, result.message));
    }

    function selectEntry(entry: SbEntry) {
        setSelectedId(entry.personId); setLevelsDraft(entry.levels ? { repos: entry.levels.repos, psDb: entry.levels.psDb, mail: entry.levels.mail } : noLevels); setLevelsBase(entry.levels); setLevelsError(null); setHealthError(null);
    }
    async function saveLevels(entry: SbEntry) {
        if (busy) return;
        setBusy(`${entry.personId}/levels`); setLevelsError(null);
        const result = await setSbLevels(entry.personId, levelsDraft, levelsBase);
        if (result.ok) {
            setLevelsBase(result.data.levels);
            setMessage({ variant: "success", message: `Zapisano uprawnienia: ${personLabel(entry)}.` });
            await refresh();
        } else {
            setLevelsError(describeFailure(result.status, result.message));
            if (result.status === 409) await refresh();
        }
        setBusy(null);
    }

    function openShare(entry?: SbEntry) {
        const scope = entry ? [entry] : entries?.ok ? entries.data : [];
        const names = sharedSecretNames(scope, managed);
        const name = names.find(name => defaultSecretRecipients(scope, name).length) ?? names[0] ?? "";
        setSharing(entry ? entry.personId : "all");
        setShareEntries(scope);
        changeShareName(name, scope, entry?.personId);
    }
    function changeShareName(name: string, scope: SbEntry[], personId?: number) {
        setShareName(name); setShareChanged(false); setShareResults({});
        setSharePassword(""); setShareRepeated("");
        setShareSelected(personId != null ? secretRecipients(scope, name).filter(canReceiveSecret).map(entry => entry.personId) : defaultSecretRecipients(scope, name));
    }
    function closeShare() { if (busy) return; setSharePassword(""); setShareRepeated(""); setShareResults({}); setShareEntries([]); setSharing(null); }
    async function shareSecret() {
        if (sharing === null || busy || secretConfirmationError(sharePassword, shareRepeated)) return;
        const recipients = secretRecipients(shareScope, shareName).filter(entry => canReceiveSecret(entry) && shareSelected.includes(entry.personId));
        if (!recipients.length) return;
        setBusy("shareSecret"); setShareResults({});
        let succeeded = 0, failed = 0;
        try {
            for (const entry of recipients) {
                if (!entry.publicKeyJwk || !entry.keyThumbprint) continue;
                let outcome: { ok: boolean; message: string };
                try {
                    const ciphertext = await encryptSecretForKey(entry.publicKeyJwk, sharePassword);
                    const result = await giveSbSecret(entry.personId, shareName, ciphertext, entry.keyThumbprint);
                    outcome = result.ok ? { ok: true, message: "Udostępniono" } : { ok: false, message: describeFailure(result.status, result.message) };
                } catch {
                    outcome = { ok: false, message: "Nie udało się zaszyfrować lub wysłać hasła w tej przeglądarce. Spróbuj ponownie." };
                }
                if (outcome.ok) succeeded++; else failed++;
                setShareResults(results => ({ ...results, [entry.personId]: outcome }));
            }
            setMessage({ variant: failed ? (succeeded ? "warning" : "danger") : "success",
                message: succeeded ? `Udostępniono hasło (${secretLabel(shareName)}) - liczba osób: ${succeeded}. Błędy: ${failed}.`
                    : `Nie udostępniono hasła (${secretLabel(shareName)}) nikomu. Błędy: ${failed}.` });
        } finally {
            setSharePassword(""); setShareRepeated("");
            try { await refresh(); } finally { setBusy(null); shareResultsRef.current?.focus(); }
        }
    }
    async function takeSecret(entry: SbEntry, name: string) {
        if (busy) return;
        setBusy(`${entry.personId}/take`);
        const result = await takeSbSecret(entry.personId, name);
        await refresh();
        setBusy(null);
        if (!result.ok) throw new Error(describeFailure(result.status, result.message));
        setMessage({ variant: "warning", message: `Odebrano hasło (${secretLabel(name)}): ${personLabel(entry)}. Zmień je u źródła - komputer pracownika mógł je już pobrać.` });
    }

    async function addMailbox() {
        if (busy) return;
        setBusy("addMailbox"); setAddError(null);
        const result = await addSbGeneralMailbox(newAddress.trim());
        if (result.ok) {
            setAddingMailbox(false); setNewAddress("");
            setMessage({ variant: "success", message: `Dopisano skrzynkę ${result.data.address}.` });
            await refresh();
        } else setAddError(describeFailure(result.status, result.message));
        setBusy(null);
    }
    async function setMailboxScope(mailbox: SbMailbox, allEmployees: boolean) {
        if (busy || mailbox.allEmployees === allEmployees) return;
        setBusy(`mailbox/${mailbox.id}`);
        const result = await setSbMailboxAllEmployees(mailbox.id, allEmployees);
        if (result.ok) await refresh(); else setMessage({ variant: "danger", message: describeFailure(result.status, result.message) });
        setBusy(null);
    }
    async function takeOver(mailbox: SbMailbox) {
        const result = await takeOverSbMailbox(mailbox.id);
        if (!result.ok) throw new Error(describeFailure(result.status, result.message));
        setMessage({ variant: "success", message: `Od teraz PS wydaje hasło do ${mailbox.address}.` });
        await refresh();
    }
    // PS zmienia hasła partiami (limit czasu żądania), więc pętla po `afterId`, aż nic nie zostanie.
    async function rotateAll(from: Rotation) {
        if (busy) return;
        setBusy("rotation");
        let state: Rotation = { ...from, running: true, error: null };
        setRotation(state);
        for (;;) {
            const result = await rotateSbMailboxPasswords(state.afterId);
            if (!result.ok) { state = { ...state, running: false, error: describeFailure(result.status, result.message) }; break; }
            const batch = result.data;
            state = { ...state, total: state.total ?? batch.rotated.length + batch.failed.length + batch.remaining,
                rotated: state.rotated + batch.rotated.length, failed: [...state.failed, ...batch.failed], afterId: batch.afterId };
            if (!batch.remaining) { state = { ...state, running: false }; break; }
            // Partia bez żadnej skrzynki nie posuwa pętli - przerwij zamiast pytać PS w kółko.
            if (!batch.rotated.length && !batch.failed.length) { state = { ...state, running: false, error: "PS nie zmienił żadnej skrzynki w ostatniej partii." }; break; }
            setRotation(state);
        }
        setRotation(state);
        try { await refresh(); } finally { setBusy(null); }
    }
    async function retryRotation(mailbox: SbMailbox) {
        if (busy || mailbox.passwordVersion == null) return;
        setBusy(`retry/${mailbox.id}`);
        try {
            await mailboxAction<SbMailbox>(mailbox.id, "password");
            setRotation(current => current && { ...current, rotated: current.rotated + 1, failed: current.failed.filter(item => item.address !== mailbox.address) });
        } catch (error) {
            const text = error instanceof Error ? error.message : "Nie udało się zmienić hasła.";
            setRotation(current => current && { ...current, failed: current.failed.map(item => item.address === mailbox.address ? { ...item, error: text } : item) });
        }
        try { await refresh(); } finally { setBusy(null); }
    }

    async function requestHealth(entry: SbEntry) {
        if (busy || !canRequestHealth(entry)) return;
        setBusy(`${entry.personId}/healthRequest`); setHealthError(null);
        const result = await requestSbHealth(entry.personId);
        if (result.ok) await refresh(); else setHealthError(describeFailure(result.status, result.message));
        setBusy(null);
    }
    async function downloadHealth(entry: SbEntry) {
        if (busy) return;
        setBusy(`${entry.personId}/healthReport`); setHealthError(null);
        const result = await fetchSbHealthReport(entry.personId);
        if (!result.ok) setHealthError(describeFailure(result.status, result.message));
        else {
            const url = URL.createObjectURL(result.data.blob), link = document.createElement("a");
            link.href = url; link.download = result.data.fileName; document.body.appendChild(link); link.click(); link.remove();
            URL.revokeObjectURL(url);
        }
        setBusy(null);
    }

    if (access === "loading") return <Container fluid className="tw-py-6">{loading}</Container>;
    if (access !== "granted") return <Container fluid className="tw-py-6"><Alert variant={access === "error" ? "danger" : "info"}>
        {access === "error" ? "Nie udało się sprawdzić dostępu do Second Brain. Odśwież stronę." : "Nie masz uprawnienia do zarządzania dostępem do Second Brain. Znacznik nadaje się w oknie Personel i uprawnienia."}
    </Alert></Container>;

    const rows = entries?.ok ? entries.data : [];
    const assignable = assignableEntries(rows);
    const candidate = candidates?.ok ? candidates.data.find(person => String(person.personId) === candidateId) : undefined;
    const content = confirmation && confirmationContent(confirmation.action, confirmation.entry);
    const selected = rows.find(entry => entry.personId === selectedId);
    const selectedStatus = selected && statusViews[selected.statusCode];
    const columns = ["Osoba", "Repozytoria", "Poczta", "Baza PS", "Hasła", "Komputer"];
    const takeContent = taking && takeSecretConfirmation(taking.entry, taking.name);
    // Błąd odświeżenia listy nie może schować wyników właśnie zakończonej wysyłki.
    const shareScope = !entries?.ok ? shareEntries : sharing === "all" ? rows : rows.filter(entry => entry.personId === sharing);
    const shareNames = sharedSecretNames(shareScope, managed);
    const recipients = secretRecipients(shareScope, shareName);
    const shareInputError = secretConfirmationError(sharePassword, shareRepeated);
    const sharePasswordError = sharePassword ? secretInputError(sharePassword) : null;
    const shareRepeatedError = shareRepeated && !sharePasswordError ? shareInputError : null;
    const secretHealth = selected && secretHealthState(selected.health);
    const secrets = selected && personSecrets(selected, mailboxList);
    const general = generalMailboxes(mailboxList);
    const manualWarning = manualPasswordWarning(mailboxList);

    return <Container fluid className="tw-px-4" style={{ overflowWrap: "anywhere" }}>
        <ScreenTitle title="Dostęp do Second Brain" className="tw-mb-2" />
        <p className="tw-text-ps-text-secondary">Tutaj zapraszasz, blokujesz, odblokowujesz i odbierasz dostęp, ustawiasz poziomy uprawnień oraz sprawdzasz historię każdej osoby; blokada i odebranie zatrzymują dalsze pobieranie wiedzy, a kopia już pobrana zostaje.</p>
        {message && <Alert variant={message.variant} dismissible onClose={() => setMessage(null)}>{message.message}</Alert>}
        <Button className="tw-mb-4" onClick={() => { setCandidateId(""); setInviting(true); }} disabled={!!busy}>Zaproś osobę</Button>
        <Button className="tw-mb-4 tw-ml-2" variant="outline-primary" onClick={() => openShare()} disabled={!!busy || !sharedSecretNames(rows, managed).length}>Hasła wspólne</Button>
        <Button className="tw-mb-4 tw-ml-2" variant="outline-primary" onClick={() => setShowEag(true)} disabled={!!busy}>Dostęp do EAG</Button>
        {showEag && <EagAccessModal onHide={() => setShowEag(false)} />}

        <Button className="tw-mb-4 tw-ml-2" variant="outline-primary" onClick={() => setShowConflicts(true)}>Konflikty synchronizacji</Button>
        {showConflicts && <SbConflictQueue entries={rows} onHide={() => setShowConflicts(false)} />}

        <div id="sb-access-admin">
        <div className="tw-mb-6 tw-grid tw-items-start tw-gap-6 min-[1024px]:tw-grid-cols-[1fr_340px]">
            <div className="tw-flex tw-min-w-0 tw-flex-col tw-gap-6">
            <div className="tw-min-w-0 tw-overflow-x-auto tw-rounded-md tw-border-ps tw-border-solid tw-border-ps-border tw-bg-ps-surface">
                {!entries ? <div className="tw-p-4">{loading}</div> : !entries.ok ? <Alert className="tw-m-4" variant="danger">{describeFailure(entries.status, entries.message)}</Alert>
                    : !rows.length ? <p className="tw-p-4">Nikt nie ma jeszcze wpisu w rejestrze.</p> :
                    <table className="tw-mb-0 tw-w-full tw-min-w-[720px] tw-text-sm">
                        <thead className="tw-border-b tw-border-ps-sb-border tw-text-left tw-text-xs tw-uppercase tw-tracking-wide tw-text-ps-sb-muted">
                            <tr>{columns.map(label => <th className="tw-p-2" key={label}>{label}</th>)}</tr>
                        </thead>
                        <tbody>
                            {entryGroups.map(group => {
                                const list = rows.filter(entry => groupKey(entry) === group.key);
                                if (!list.length) return null;
                                return <React.Fragment key={group.key}>
                                    <tr><td colSpan={columns.length} className="tw-bg-ps-sb-group-bg tw-p-2 tw-text-xs tw-font-semibold tw-uppercase tw-tracking-wide tw-text-ps-sb-muted">
                                        {group.label} · {list.length}{group.hint && <span className="tw-font-normal tw-normal-case"> - {group.hint}</span>}
                                    </td></tr>
                                    {list.map(entry => {
                                        const levels = entry.levels ?? noLevels, text = describeLevels(entry), active = entry.personId === selectedId;
                                        return <tr key={entry.personId} tabIndex={0} aria-selected={active}
                                            className={`tw-cursor-pointer tw-border-b tw-border-ps-sb-border ${active ? "tw-bg-ps-sb-selected" : "hover:tw-bg-ps-surface-muted"}`}
                                            onClick={() => selectEntry(entry)} onKeyDown={event => { if (event.key === "Enter") selectEntry(entry); }}>
                                            <td className="tw-whitespace-nowrap tw-p-2 tw-font-medium">{entry.surname} {entry.name}
                                                <div className="tw-text-xs tw-font-normal tw-text-ps-sb-muted">{entry.systemEmail || "brak adresu"}</div></td>
                                            <td className="tw-p-2">{levelPill(text.repos, levels.repos === "write")}</td>
                                            <td className="tw-p-2">{levels.mail.length ? <span className="tw-flex tw-flex-wrap tw-gap-1">{levels.mail.map(code =>
                                                <span key={code} className={chip}>{code}</span>)}</span> : <Pill tone="off">brak</Pill>}</td>
                                            <td className="tw-p-2">{levelPill(text.psDb, levels.psDb === "rw")}</td>
                                            <td className="tw-p-2">{(state => state.text === "—" ? <span className="tw-text-ps-sb-muted">—</span>
                                                : <Pill tone={state.tone}>{state.text}</Pill>)(secretsState(entry))}</td>
                                            <td className="tw-p-2">{(state => <><Pill tone={state.tone}>{state.text}</Pill>
                                                {state.date && <div className="tw-mt-0.5 tw-text-xs tw-text-ps-sb-muted">{state.date}</div>}</>)(healthColumn(entry))}
                                                <div className="tw-text-xs tw-text-ps-sb-muted">{keyState(entry)}</div>
                                                <PendingHealth entry={entry} /></td>
                                        </tr>;
                                    })}
                                </React.Fragment>;
                            })}
                        </tbody>
                    </table>}
                {rows.length > 0 && <p className="tw-mb-0 tw-border-t tw-border-ps-sb-border tw-p-2 tw-text-xs tw-text-ps-sb-muted">{healthRetentionNote}</p>}
            </div>
            <section className="tw-flex tw-flex-col tw-gap-2" aria-label="Skrzynki pocztowe firmy">
                <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2">
                    <h5 className="tw-mb-0 tw-mr-auto">Skrzynki pocztowe firmy</h5>
                    <Button size="sm" variant="outline-primary" disabled={!!busy || !mailboxes?.ok}
                        onClick={() => { setNewAddress(""); setAddError(null); setAddingMailbox(true); }}>Dopisz skrzynkę</Button>
                    <Button size="sm" variant="outline-danger" disabled={!!busy || !mailboxes?.ok} onClick={() => setConfirmRotation(true)}>Zmień hasła wszystkich skrzynek</Button>
                </div>
                <p className="tw-mb-0 tw-text-[13px] tw-text-ps-sb-muted">Skrzynek projektów tu nie ma: każdy pracownik i kierownik ma je wszystkie z roli, współpracownik tylko swoich projektów. Przycisk „Zmień hasła wszystkich skrzynek” jest na czas, gdy ktoś odchodzi z firmy.</p>
                <div className="tw-min-w-0 tw-overflow-x-auto tw-rounded-md tw-border-ps tw-border-solid tw-border-ps-border tw-bg-ps-surface">
                    {!mailboxes ? <div className="tw-p-4">{loading}</div> : !mailboxes.ok ? <Alert className="tw-m-4" variant="danger">Nie udało się pobrać spisu skrzynek z PS.</Alert>
                        : !general.length ? <p className="tw-mb-0 tw-p-4 tw-text-sm">Nie dopisano jeszcze żadnej skrzynki firmy.</p> :
                        <table className="tw-mb-0 tw-w-full tw-min-w-[640px] tw-text-sm">
                            <thead className="tw-border-b tw-border-ps-sb-border tw-text-left tw-text-xs tw-uppercase tw-tracking-wide tw-text-ps-sb-muted">
                                <tr><th className="tw-p-2">Adres</th><th className="tw-p-2">Kto ma dostęp</th><th className="tw-p-2">Hasło</th><th className="tw-p-2 tw-relative"><span className="tw-sr-only">Działania</span></th></tr>
                            </thead>
                            <tbody>{general.map(mailbox => {
                                const people = mailboxPeople(rows, mailbox.code), fromPs = mailbox.passwordVersion != null;
                                return <tr key={mailbox.id} className="tw-border-b tw-border-ps-sb-border last:tw-border-b-0">
                                    <td className="tw-p-2 tw-font-medium">{mailbox.address}</td>
                                    <td className="tw-p-2">
                                        <ToggleButtonGroup type="radio" size="sm" name={`sbMailboxScope${mailbox.id}`} aria-label={`Kto ma dostęp do ${mailbox.address}`}
                                            value={mailbox.allEmployees ? "all" : "people"} onChange={(value: string) => void setMailboxScope(mailbox, value === "all")}>
                                            <ToggleButton id={`sbMailboxAll${mailbox.id}`} value="all" variant="outline-secondary" disabled={!!busy}>Wszyscy pracownicy</ToggleButton>
                                            <ToggleButton id={`sbMailboxPeople${mailbox.id}`} value="people" variant="outline-secondary" disabled={!!busy}>Wskazane osoby</ToggleButton>
                                        </ToggleButtonGroup>
                                        {!mailbox.allEmployees && <div className="tw-mt-1 tw-text-[13px] tw-text-ps-sb-muted">{people.length ? people.join(", ") : "Nikt nie ma tej skrzynki w uprawnieniach."}</div>}
                                    </td>
                                    <td className="tw-p-2">{fromPs ? "Wydaje PS" : "Ręczne"}</td>
                                    <td className="tw-p-2 tw-text-right">{fromPs ? null : mailbox.allEmployees
                                        ? <Button size="sm" variant="outline-primary" disabled={!!busy} onClick={() => setTakingOver(mailbox)}>Niech PS wydaje hasło</Button>
                                        : <span className="tw-text-ps-sb-muted">Zostaje ręczna</span>}</td>
                                </tr>;
                            })}</tbody>
                        </table>}
                </div>
            </section>
            </div>
            <aside className="tw-flex tw-min-w-0 tw-flex-col tw-gap-4 tw-rounded-md tw-border-ps tw-border-solid tw-border-ps-border tw-bg-ps-surface tw-p-4" aria-label="Panel osoby">
                {!selected || !selectedStatus ? <p className="tw-mb-0 tw-text-sm tw-text-ps-sb-muted">Kliknij osobę w tabeli, żeby zobaczyć i zmienić jej uprawnienia.</p> : <>
                    <div>
                        <h2 className="tw-text-base tw-font-semibold">{selected.surname} {selected.name}</h2>
                        <p className="tw-mb-0 tw-text-xs tw-text-ps-sb-muted">{selected.systemEmail || "brak adresu"} · <Badge bg={selectedStatus.variant} text={selected.statusCode === "INVITED" ? "dark" : undefined}>{selectedStatus.label}</Badge></p>
                        <p className="tw-mb-0 tw-mt-1 tw-text-xs tw-text-ps-sb-muted">Konto GitHub: {describeGithub(selected)} · Dysk SB.ENVI: {describeDrive(selected)}</p>
                    </div>
                    <section className="tw-flex tw-flex-col tw-gap-2">
                        <h3 className="tw-text-sm tw-font-semibold">Uprawnienia</h3>
                        <div className="tw-grid tw-grid-cols-[100px_1fr] tw-items-center tw-gap-2 tw-text-sm">
                            {([["Repozytoria", "sbLevelRepos", "repos", repoOptions], ["Baza PS", "sbLevelPsDb", "psDb", psDbOptions]] as const).map(([label, id, key, options]) =>
                                <React.Fragment key={id}>
                                    <label htmlFor={id} className="tw-mb-0 tw-text-ps-sb-muted">{label}</label>
                                    <select id={id} className="tw-rounded-md tw-border-ps tw-border-solid tw-border-ps-border tw-bg-ps-surface tw-px-1.5 tw-py-1 tw-text-[13px]" value={levelsDraft[key]} disabled={!!busy}
                                        onChange={event => setLevelsDraft({ ...levelsDraft, [key]: event.target.value } as SbLevels)}>
                                        {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
                                    </select>
                                </React.Fragment>)}
                            <span className="tw-self-start tw-text-ps-sb-muted">Poczta</span>
                            <div className="tw-flex tw-flex-col tw-gap-1">{mailboxes && !mailboxes.ok && <span className="tw-text-ps-sb-error">Nie udało się pobrać spisu skrzynek z PS.</span>}
                                {mailboxChoices(mailboxes?.ok ? mailboxes.data.map(mailbox => mailbox.code) : [], levelsDraft.mail).map(code => <label key={code} className="tw-mb-0 tw-flex tw-items-center tw-gap-2">
                                <input type="checkbox" aria-label={`Skrzynka ${code}`} checked={levelsDraft.mail.includes(code)} disabled={!!busy}
                                    onChange={event => setLevelsDraft({ ...levelsDraft, mail: toggleMailbox(levelsDraft.mail, code, event.target.checked) })} />
                                <span className={chip}>{code}</span>
                            </label>)}</div>
                        </div>
                        {levelsError && <Alert className="tw-mb-0" variant="danger">{levelsError}</Alert>}
                        <div className="tw-flex tw-gap-2">
                            <Button size="sm" disabled={!!busy} onClick={() => void saveLevels(selected)}>{busy === `${selected.personId}/levels` && loading} Zapisz uprawnienia</Button>
                            <Button size="sm" variant="outline-secondary" onClick={() => setHistoryPerson(selected)}>Historia zmian</Button>
                        </div>
                    </section>
                    <section className="tw-flex tw-flex-col tw-gap-2 tw-border-t tw-border-ps-sb-border tw-pt-4" aria-label="Hasła">
                        <h3 className="tw-text-sm tw-font-semibold">Hasła</h3>
                        {secretHealth && <p role="status" className={`tw-mb-0 tw-text-xs ${secretHealth.tone === "bad" ? "tw-text-ps-error-fg" : "tw-text-ps-sb-muted"}`}>{secretHealth.text}</p>}
                        {!canReceiveSecret(selected) ? <p className="tw-mb-0 tw-text-xs tw-text-ps-sb-muted"><Pill tone="off">brak klucza</Pill>{" "}
                            Hasło da się udostępnić dopiero po uruchomieniu instalatora u pracownika.</p> : <>
                            <p className="tw-mb-0 tw-text-xs tw-text-ps-sb-muted">Klucz komputera <span className={chip}>{selected.keyFingerprint}</span>. Porównaj z ekranem instalatora u pracownika.</p>
                            <p className="tw-mb-0 tw-text-xs tw-text-ps-sb-muted">Hasło wpisane tutaj zostaje zaszyfrowane w Twojej przeglądarce. PS zapisuje tylko szyfr.</p>
                        </>}
                        {!secrets || !(selected.secretsExpected ?? []).length ? <p className="tw-mb-0 tw-text-xs tw-text-ps-sb-muted">Uprawnienia tej osoby nie obejmują żadnego hasła (skrzynki poczty, baza PS).</p> : <>
                            <ul className="tw-mb-0 tw-flex tw-list-none tw-flex-col tw-gap-1 tw-p-0 tw-text-sm">
                                {secrets.projects && <li className="tw-flex tw-items-center tw-justify-between tw-gap-2">
                                    <span>{secrets.projects.label} {issuedPill(secrets.projects.given)}</span><span className="tw-whitespace-nowrap tw-text-xs tw-text-ps-sb-muted">Wydaje PS</span></li>}
                                {secrets.general.map(({ name, given }) => <li key={name} className="tw-flex tw-items-center tw-justify-between tw-gap-2">
                                    <span>{secretLabel(name)} {issuedPill(given)}</span><span className="tw-whitespace-nowrap tw-text-xs tw-text-ps-sb-muted">Wydaje PS</span></li>)}
                                {secrets.manual.map(name => {
                                    const given = (selected.secretsGiven ?? []).includes(name);
                                    return <li key={name} className="tw-flex tw-items-center tw-justify-between tw-gap-2">
                                        <span>{secretLabel(name)} {given ? <Pill tone="ok">udostępnione</Pill> : <Pill tone="warn">czeka</Pill>}</span>
                                        {given && <Button size="sm" variant="outline-danger" disabled={!!busy} onClick={() => setTaking({ entry: selected, name })}>Odbierz</Button>}
                                    </li>;
                                })}
                            </ul>
                            {(secrets.projects?.given === false || secrets.general.some(item => !item.given)) &&
                                <p className="tw-mb-0 tw-text-xs tw-text-ps-sb-muted">„Czeka na komputer”: PS da hasło, gdy komputer tej osoby połączy się następnym razem. Nic nie trzeba robić.</p>}
                        </>}
                        <div><Button size="sm" disabled={!!busy || !canReceiveSecret(selected) || !secrets?.manual.length}
                            onClick={() => openShare(selected)}>Udostępnij hasło…</Button></div>
                    </section>
                    <section className="tw-flex tw-flex-col tw-gap-2 tw-border-t tw-border-ps-sb-border tw-pt-4" aria-label="Komputer">
                        <h3 className="tw-text-sm tw-font-semibold">Komputer</h3>
                        <p className="tw-mb-0 tw-text-xs tw-text-ps-sb-muted">{keyState(selected)}</p>
                        {!selected.health ? <p className="tw-mb-0 tw-text-xs tw-text-ps-sb-muted"><Pill tone="off">{healthColumn(selected).text}</Pill></p> : <>
                            <p className="tw-mb-0 tw-text-xs tw-text-ps-sb-muted">{healthVersions(selected.health)}
                                {selected.health.stale && <> <Pill tone="off">{healthColumn(selected).text}</Pill> Raport jest starszy niż 7 dni.</>}</p>
                            {!selected.health.tools.length ? <p className="tw-mb-0 tw-text-xs tw-text-ps-sb-muted">Raport nie wymienia narzędzi.</p>
                                : <ul className="tw-mb-0 tw-flex tw-list-none tw-flex-col tw-gap-1 tw-p-0 tw-text-sm">{selected.health.tools.map(tool => <li key={tool.name} className="tw-flex tw-items-center tw-justify-between tw-gap-2">
                                    <span>{healthToolLabel(tool.name)}</span>
                                    <Pill tone={tool.ok ? "ok" : "bad"}>{tool.ok ? "działa" : "błąd"}</Pill>
                                </li>)}</ul>}
                            {selected.health.events.length ? <pre aria-label="Log komputera" className="tw-mb-0 tw-max-h-40 tw-overflow-auto tw-whitespace-pre-wrap tw-rounded-ps-md tw-border-ps tw-border-solid tw-border-ps-border tw-bg-ps-sb-log-bg tw-p-2 tw-font-mono tw-text-xs">{selected.health.events.join("\n")}</pre>
                                : <p className="tw-mb-0 tw-text-xs tw-text-ps-sb-muted">{selected.health.tools.some(tool => !tool.ok) ? "Raport nie podaje opisów błędów." : "Brak problemów w ostatnim raporcie."}</p>}
                            {selected.health.tools.filter(tool => !tool.ok && tool.error).map(tool => <p key={tool.name} className="tw-mb-0 tw-text-xs tw-text-ps-error-fg">{healthToolLabel(tool.name)}: {tool.error}</p>)}
                        </>}
                        {healthError && <Alert className="tw-mb-0" variant="danger">{healthError}</Alert>}
                        <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2">
                            <Button size="sm" variant="outline-secondary" disabled={!!busy || !canRequestHealth(selected)}
                                onClick={() => void requestHealth(selected)}>{busy === `${selected.personId}/healthRequest` && loading} Poproś o świeży raport</Button>
                            <Button size="sm" variant="outline-secondary" disabled={!!busy || !selected.health}
                                onClick={() => void downloadHealth(selected)}>{busy === `${selected.personId}/healthReport` && loading} Pobierz raport diagnostyczny</Button>
                            <PendingHealth entry={selected} />
                        </div>
                        <p className="tw-mb-0 tw-text-xs tw-text-ps-sb-muted">{healthContentNote}</p>
                    </section>
                    <AgentAccessSection key={`${selected.personId}-${selected.statusCode}-${JSON.stringify(selected.levels)}`} personId={selected.personId} />
                    <section className="tw-flex tw-flex-col tw-gap-2 tw-border-t tw-border-ps-sb-border tw-pt-4">
                        <h3 className="tw-text-sm tw-font-semibold">Dostęp do Second Brain</h3>
                        {selected.isGrantedManually && <p className="tw-mb-0 tw-text-xs tw-text-ps-sb-muted">{manualExplanation}</p>}
                        <div className="tw-flex tw-flex-wrap tw-gap-2">
                            {availableActions(selected).map(item => <Button key={item.label} size="sm" variant="outline-primary" disabled={!!busy}
                                onClick={() => item.confirm && (item.action === "block" || item.action === "revoke")
                                    ? setConfirmation({ action: item.action, entry: selected }) : void operate(item.action, selected)}>
                                {busy === `${selected.personId}/${item.action}` && loading} {item.label}
                            </Button>)}
                        </div>
                    </section>
                </>}
            </aside>
        </div>
        </div>

        <h5>Członkowie organizacji GitHub bez przypisanej osoby</h5>
        <div className="tw-mb-6 tw-rounded-ps-md tw-border-ps tw-border-solid tw-border-ps-border tw-bg-ps-surface tw-p-4">
            {!members ? loading : !members.ok ? <Alert variant="danger">{members.status === 503 ? "Funkcja nieskonfigurowana - nie można pobrać listy członków GitHub." : describeFailure(members.status, members.message)}</Alert>
                : !members.data.length ? <p>Każdy członek organizacji jest przypisany do osoby.</p> : members.data.map(member => <Row className="ui-g-2 tw-mb-4 tw-items-center" key={member.login}>
                    <Col xs={12} md={3}><a href={member.profileUrl} target="_blank" rel="noopener noreferrer">{member.login}</a></Col>
                    <Col xs={12} md={6}><Form.Select aria-label={`Osoba dla ${member.login}`} value={assignments[member.login] || ""} disabled={!assignable.length || !!busy}
                        onChange={event => setAssignments({ ...assignments, [member.login]: event.target.value })}>
                        <option value="" disabled>{assignable.length ? "Wybierz osobę" : "Brak osób do przypisania"}</option>
                        {assignable.map(entry => <option value={entry.personId} key={entry.personId}>{personLabel(entry)}</option>)}
                    </Form.Select></Col>
                    <Col xs={12} md={3}><Button disabled={!assignments[member.login] || !!busy} onClick={() => {
                        const entry = assignable.find(row => String(row.personId) === assignments[member.login]);
                        if (entry) void operate("assign", entry, member.login);
                    }}>{busy === `${assignments[member.login]}/assign` && loading} Przypisz</Button></Col>
                </Row>)}
        </div>

        <Modal size="lg" show={inviting} onHide={() => { if (!busy) setInviting(false); }}>
            <Modal.Header closeButton><Modal.Title>Zaproś osobę</Modal.Title></Modal.Header>
            <Modal.Body>
                {!candidates ? loading : !candidates.ok ? <Alert variant="danger">{describeFailure(candidates.status, candidates.message)}</Alert>
                    : !candidates.data.length ? <p>Nie ma nikogo, kogo można zaprosić.</p> : <>
                        <Form.Label htmlFor="sbCandidate">Osoba</Form.Label>
                        <Form.Select id="sbCandidate" value={candidateId} disabled={!!busy} onChange={event => setCandidateId(event.target.value)}>
                            <option value="">Wybierz osobę</option>
                            {candidates.data.map(person => <option key={person.personId} value={person.personId}>{personLabel(person)} - {roleLabel(person.systemRoleName)}</option>)}
                        </Form.Select>
                        {candidate && <p className="tw-mt-4">Zaproszenie na GitHubie i dostęp Czytelnika do dysku SB.ENVI zostaną nadane na adres logowania do PS tej osoby: <strong>{candidate.systemEmail}</strong>.</p>}
                        <p className="tw-text-ps-text-secondary tw-text-ps-sm">Zaproszenia GitHub wygasają po 7 dniach. Możesz je ponowić w rejestrze.</p>
                    </>}
                {message?.variant === "danger" && <Alert variant="danger">{message.message}</Alert>}
            </Modal.Body>
            <Modal.Footer><Button variant="secondary" disabled={!!busy} onClick={() => setInviting(false)}>Anuluj</Button>
                <Button disabled={!candidate || !!busy} onClick={() => { if (candidate) void operate("invite", candidate); }}>{busy && loading} Wyślij zaproszenie</Button></Modal.Footer>
        </Modal>

        {confirmation && content && <ConfirmModal show title={content.title} prompt={content.paragraphs.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
            confirmLabel={confirmation.action === "block" ? "Zablokuj" : "Odbierz na stałe"} confirmVariant="danger"
            onClose={() => { if (!busy) setConfirmation(null); }}
            onConfirm={() => operate(confirmation.action, confirmation.entry, undefined, true)} />}

        <Modal size="lg" scrollable style={{ overflowWrap: "anywhere" }} show={sharing !== null} onHide={closeShare}>
            <Modal.Header closeButton><Modal.Title>{sharing === "all" ? "Hasła wspólne" : "Udostępnij hasło"}</Modal.Title></Modal.Header>
            {sharing !== null && <Form className="tw-flex tw-flex-col tw-overflow-hidden" onSubmit={event => { event.preventDefault(); void shareSecret(); }}>
                <Modal.Body>
                    <Form.Label htmlFor="sbSecretName">Hasło do</Form.Label>
                    <Form.Select id="sbSecretName" className="tw-mb-4" value={shareName} disabled={!!busy}
                        onChange={event => changeShareName(event.target.value, shareScope, typeof sharing === "number" ? sharing : undefined)}>
                        {shareNames.map(name => <option key={name} value={name}>{secretLabel(name)}</option>)}
                    </Form.Select>
                    <Form.Check id="sbSecretChanged" type="switch" className="tw-mb-4" label="Hasło zmieniło się u źródła — wyślij wszystkim"
                        checked={shareChanged} disabled={!!busy} onChange={event => {
                            setShareChanged(event.target.checked); setShareResults({});
                            setShareSelected(defaultSecretRecipients(shareScope, shareName, event.target.checked));
                        }} />
                    {!shareChanged && recipients.some(canReceiveSecret) && recipients.filter(canReceiveSecret).every(entry => entry.secretsGiven?.includes(shareName)) &&
                        <p>Nikt nie czeka na to hasło - włącz 'Hasło zmieniło się u źródła', żeby wysłać je ponownie.
                            {recipients.some(entry => !canReceiveSecret(entry)) && " Osoby bez klucza komputera dostaną je dopiero po uruchomieniu instalatora."}</p>}
                    <fieldset className="tw-mb-4" ref={shareResultsRef} tabIndex={-1} aria-live="polite">
                        <legend className="tw-text-ps-lg">Osoby</legend>
                        {recipients.map(entry => <div key={entry.personId} className="tw-mb-2">
                            <Form.Check id={`sbSecretPerson${entry.personId}`} label={personLabel(entry)} checked={shareSelected.includes(entry.personId)}
                                disabled={!!busy || !canReceiveSecret(entry)} onChange={event => setShareSelected(ids =>
                                    event.target.checked ? [...ids, entry.personId] : ids.filter(id => id !== entry.personId))} />
                            {shareResults[entry.personId] ? <div className={`tw-text-ps-sm tw-ml-6 ${shareResults[entry.personId].ok ? "tw-text-ps-success-fg" : "tw-text-ps-danger"}`}>
                                {shareResults[entry.personId].ok ? "Udostępniono" : `Błąd: ${shareResults[entry.personId].message}`}
                            </div> : <div className={`tw-text-ps-sm tw-ml-6 ${canReceiveSecret(entry) ? "" : "tw-text-ps-text-secondary"}`}>
                                {!canReceiveSecret(entry) ? "Hasło da się wysłać po uruchomieniu instalatora u tej osoby."
                                    : entry.secretsGiven?.includes(shareName) ? "Już udostępnione" : "Czeka na udostępnienie"}
                            </div>}
                        </div>)}
                    </fieldset>
                    <Form.Label htmlFor="sbSecretValue">Hasło</Form.Label>
                    <Form.Control id="sbSecretValue" type="password" autoComplete="off" value={sharePassword} disabled={!!busy}
                        aria-invalid={!!sharePasswordError} aria-describedby={sharePasswordError ? "sbSecretCount sbSecretValueError" : "sbSecretCount"}
                        onChange={event => setSharePassword(event.target.value)} />
                    <Form.Text id="sbSecretCount" muted>{secretCharacterCount(sharePassword)}</Form.Text>
                    {sharePasswordError && <Form.Text id="sbSecretValueError" role="alert" className="tw-block tw-text-ps-danger">{sharePasswordError}</Form.Text>}
                    <Form.Label className="tw-block tw-mt-4" htmlFor="sbSecretRepeated">Powtórz hasło</Form.Label>
                    <Form.Control id="sbSecretRepeated" type="password" autoComplete="off" value={shareRepeated} disabled={!!busy}
                        aria-invalid={!!shareRepeatedError} aria-describedby={shareRepeatedError ? "sbSecretRepeatedError" : undefined}
                        onChange={event => setShareRepeated(event.target.value)} />
                    {shareRepeatedError && <Form.Text id="sbSecretRepeatedError" role="alert" className="tw-block tw-text-ps-danger">{shareRepeatedError}</Form.Text>}
                    <Form.Text muted>Hasło zostanie zaszyfrowane w tej przeglądarce osobno dla każdej zaznaczonej osoby. PS zapisuje tylko szyfr. Oba pola czyszczą się po wysyłce i po zamknięciu okna.</Form.Text>
                </Modal.Body>
                <Modal.Footer><Button variant="secondary" disabled={!!busy} onClick={closeShare}>Zamknij</Button>
                    <Button type="submit" disabled={!!busy || !shareName || !!shareInputError || !recipients.some(entry => canReceiveSecret(entry) && shareSelected.includes(entry.personId))}>
                        {busy === "shareSecret" && loading} Zaszyfruj i udostępnij</Button></Modal.Footer>
            </Form>}
        </Modal>

        {taking && takeContent && <ConfirmModal show title={takeContent.title} prompt={takeContent.paragraphs.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
            confirmLabel="Odbierz hasło" confirmVariant="danger"
            onClose={() => { if (!busy) setTaking(null); }}
            onConfirm={() => takeSecret(taking.entry, taking.name)} />}

        <Modal show={addingMailbox} onHide={() => { if (!busy) setAddingMailbox(false); }}>
            <Modal.Header closeButton><Modal.Title>Dopisz skrzynkę</Modal.Title></Modal.Header>
            <Form onSubmit={event => { event.preventDefault(); void addMailbox(); }}>
                <Modal.Body>
                    <Form.Label htmlFor="sbMailboxAddress">Adres skrzynki</Form.Label>
                    <Form.Control id="sbMailboxAddress" type="email" placeholder="nazwa@envi.com.pl" value={newAddress} disabled={!!busy}
                        onChange={event => setNewAddress(event.target.value)} />
                    <Form.Text muted>PS sprawdzi, czy taka skrzynka istnieje na serwerze poczty. Niczego nie zakłada.</Form.Text>
                    {addError && <Alert className="tw-mt-4 tw-mb-0" variant="danger">{addError}</Alert>}
                </Modal.Body>
                <Modal.Footer><Button variant="secondary" disabled={!!busy} onClick={() => setAddingMailbox(false)}>Anuluj</Button>
                    <Button type="submit" disabled={!!busy || !newAddress.trim()}>{busy === "addMailbox" && loading} Dopisz</Button></Modal.Footer>
            </Form>
        </Modal>

        {takingOver && <ConfirmModal show title={`PS ma wydawać hasło do ${takingOver.address}?`} confirmLabel="PS wydaje hasło"
            prompt={<><p>PS zmieni hasło tej skrzynki na serwerze poczty i sam da nowe hasło komputerom osób z dostępem (teraz: wszyscy pracownicy). Dotychczasowe hasło przestanie działać.</p>
                <p className="tw-mb-0 tw-rounded-ps-md tw-bg-ps-surface-subtle tw-p-2 tw-text-ps-sm">Kto loguje się do tej skrzynki ręcznie, na przykład w poczcie w przeglądarce, weźmie nowe hasło od swojego agenta. Agent wkłada je do schowka.</p></>}
            onClose={() => setTakingOver(null)} onConfirm={() => takeOver(takingOver)} />}

        {confirmRotation && <ConfirmModal show title="Zmienić hasła wszystkich skrzynek?" confirmLabel="Zmień hasła" confirmVariant="danger"
            prompt={<><p>Używaj, gdy ktoś odchodzi z firmy. PS zmieni hasła wszystkich skrzynek, które sam wydaje: skrzynek projektów i skrzynek firmy z hasłem od PS. Nowe hasła sam da komputerom osób, które dalej mają dostęp.</p>
                <p>Kto loguje się ręcznie, weźmie nowe hasło od swojego agenta.</p>
                {manualWarning && <Alert className="tw-mb-0" variant="warning">{manualWarning}</Alert>}</>}
            onClose={() => setConfirmRotation(false)}
            onConfirm={async () => { void rotateAll({ total: null, rotated: 0, afterId: 0, failed: [], running: true, error: null }); }} />}

        <Modal show={!!rotation} onHide={() => { if (!rotation?.running) setRotation(null); }} backdrop={rotation?.running ? "static" : true}>
            <Modal.Header closeButton={!rotation?.running}><Modal.Title>Zmiana haseł skrzynek</Modal.Title></Modal.Header>
            {rotation && <Modal.Body>
                <label htmlFor="sbRotationProgress" className="tw-text-ps-sm">{rotation.total === null ? "Zmieniam hasła…"
                    : `Zmieniono ${rotation.rotated} z ${rotation.total} ${rotation.total === 1 ? "skrzynki" : "skrzynek"}`}</label>
                <progress id="sbRotationProgress" className="tw-w-full" max={rotation.total || 1} value={rotation.total === null ? undefined : rotation.rotated}>{rotation.rotated}</progress>
                {rotation.total === 0 && <p className="tw-text-ps-sm tw-mb-0 tw-mt-2">PS nie wydaje jeszcze hasła żadnej skrzynki, więc nie było czego zmieniać.</p>}
                {rotation.error && <Alert className="tw-mt-4" variant="danger">{rotation.error}{" "}
                    <Button size="sm" variant="outline-danger" disabled={!!busy} onClick={() => void rotateAll(rotation)}>Kontynuuj</Button></Alert>}
                {rotation.failed.length > 0 && <>
                    <p className="tw-font-ps-semibold tw-text-ps-sm tw-mt-4 tw-mb-2">Nie udało się na {rotation.failed.length} {rotation.failed.length === 1 ? "skrzynce" : "skrzynkach"}:</p>
                    <ul className="tw-list-none tw-pl-0 tw-text-ps-sm tw-mb-2">{rotation.failed.map(item => {
                        const mailbox = mailboxList.find(candidate => candidate.address === item.address);
                        return <li key={item.address} className="tw-flex tw-items-center tw-justify-between tw-gap-2 tw-border-0 tw-border-b-ps tw-border-solid tw-border-ps-border tw-py-1">
                            <span>{item.address}<span className="tw-text-ps-text-secondary"> · {item.error}</span></span>
                            {mailbox?.passwordVersion != null && <Button size="sm" variant="outline-primary" disabled={!!busy || rotation.running}
                                onClick={() => void retryRotation(mailbox)}>{busy === `retry/${mailbox.id}` && loading} Ponów</Button>}
                        </li>;
                    })}</ul>
                    <p className="tw-text-ps-sm tw-text-ps-text-secondary tw-mb-0">Na tych skrzynkach dalej działa stare hasło. Na pozostałych działa już nowe.</p>
                </>}
            </Modal.Body>}
            <Modal.Footer><Button variant="secondary" disabled={!!rotation?.running} onClick={() => setRotation(null)}>Zamknij</Button></Modal.Footer>
        </Modal>

        <Modal show={!!historyPerson} onHide={() => setHistoryPerson(null)}>
            <Modal.Header closeButton><Modal.Title>Historia - {historyPerson && personLabel(historyPerson)}</Modal.Title></Modal.Header>
            <Modal.Body>{!events ? loading : !events.ok ? <Alert variant="danger">{describeFailure(events.status, events.message)}</Alert>
                : !events.data.length ? <p>Brak zdarzeń.</p> : events.data.map(event => <div className="tw-border-0 tw-border-b-ps tw-border-solid tw-border-ps-border tw-pb-2 tw-mb-2" key={event.id}>
                    <div>{new Date(event.createdAt).toLocaleString("pl-PL")} - {event.actionName} <Badge bg={event.resultCode === "OK" ? "success" : event.resultCode === "PARTIAL" ? "warning" : "danger"} text={event.resultCode === "PARTIAL" ? "dark" : undefined}>
                        {event.resultCode === "OK" ? "OK" : event.resultCode === "PARTIAL" ? "częściowo" : "błąd"}
                    </Badge></div>
                    <div>Zlecił: {[event.requestedByName, event.requestedBySurname].filter(Boolean).join(" ") || "system"}</div>
                    {event.note && <p className="tw-mb-0">{event.note}</p>}
                </div>)}</Modal.Body>
        </Modal>
    </Container>;
}

// Mapa jest pobierana dopiero po rozwinięciu, żeby lista osób nie wołała PS dla każdego wiersza.
function AgentAccessSection({ personId }: { personId: number }) {
    const [data, setData] = useState<SbFetchResult<SbAgentAccess> | null>(null);
    const [showRoutes, setShowRoutes] = useState(false);
    const load = () => { if (!data) void fetchSbAgentAccess(personId).then(setData); };
    const routes = data?.ok ? data.data.psRoutes : null;
    return <details className="tw-border-t tw-border-ps-sb-border tw-pt-4" onToggle={event => event.currentTarget.open && load()}>
        <summary className="tw-cursor-pointer tw-text-sm tw-font-semibold">Co może agent</summary>
        <div className="tw-mt-2 tw-flex tw-flex-col tw-gap-2">
            <p className="tw-mb-0 tw-text-xs tw-text-ps-sb-muted">Pod każdym systemem: zdanie, które agent powie tej osobie.</p>
            {!data ? loading : !data.ok ? <Alert className="tw-mb-0" variant="danger">{describeFailure(data.status, data.message)}</Alert> : <>
                <ul className="tw-mb-0 tw-flex tw-list-none tw-flex-col tw-gap-1.5 tw-p-0 tw-text-sm">{data.data.systems.map(system => <li key={system.system}>
                    <span className="tw-flex tw-items-center tw-justify-between tw-gap-2"><span>{system.label}</span><Pill tone={agentStateTone(system.state)}>{system.state}</Pill></span>
                    <span className="tw-block tw-text-xs tw-text-ps-sb-muted">{system.sentence}</span>
                </li>)}</ul>
                {routes && <div className="tw-text-xs tw-text-ps-sb-muted">
                    <p className="tw-mb-1">Trasy PS: odczyt {routes.counts.odczyt}, zapis {routes.counts.zapis}, zamknięte {routes.counts.zamkniete}. Agent może użyć {routes.allowed} z nich.</p>
                    <Button size="sm" variant="outline-secondary" onClick={() => setShowRoutes(!showRoutes)}>{showRoutes ? "Ukryj trasy" : "Pokaż trasy"}</Button>
                    {showRoutes && <ul className="tw-mb-0 tw-mt-2 tw-flex tw-max-h-64 tw-list-none tw-flex-col tw-gap-1 tw-overflow-auto tw-rounded-ps-md tw-border-ps tw-border-solid tw-border-ps-border tw-p-2">{routes.routes.map(route =>
                        <li key={route.method + route.path}><span className={chip.replace("tw-whitespace-nowrap", "tw-break-all")}>{route.method} {route.path}</span>
                            <span className="tw-block">{routeAccessLabel(route.access)}, {route.allowed ? "dozwolona" : "niedozwolona"} - {route.reason}</span></li>)}</ul>}
                </div>}
            </>}
        </div>
    </details>;
}
