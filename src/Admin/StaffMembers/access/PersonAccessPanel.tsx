import React, { useEffect, useRef, useState } from "react";
import { Alert, Button, Spinner, Table } from "../../../View/ui";
import MainSetup from "../../../React/MainSetupReact";
import { savePersonProjectAssignments } from "../../../Persons/personsV2Helpers";
import { AREA_LABEL, AreaAccess, fetchAccessPreview, fetchPersonAccess, PersonAccessView } from "./accessOverviewApi";
import { SeesPill, SourcePill } from "./AccessPills";
import { StaffMemberData } from "../../../../Typings/bussinesTypes";
import { StaffMemberEditModalButton } from "../Modals/StaffMemberModalButtons";
import { fetchStaffMemberRow } from "../Modals/UserModalButtons";
import { staffMembersRepository } from "../StaffMembersController";

/** Co się zmieni po odebraniu przypisania - porównanie dwóch odpowiedzi serwera, nie zgadywanie. */
export function removalEffect(before: AreaAccess[], after: AreaAccess[]) {
    const lost = before.filter((a) => a.sees && !after.find((b) => b.area === a.area)?.sees).map((a) => AREA_LABEL[a.area]);
    const narrowed = before
        .filter((a) => a.sees)
        .map((a) => ({ a, b: after.find((b) => b.area === a.area) }))
        .filter(({ a, b }) => b?.sees && b.value !== a.value)
        .map(({ a, b }) => `${AREA_LABEL[a.area]}: ${b!.value}`);
    return { lost, narrowed, nothingLeft: !after.some((a) => a.sees) };
}

/** Opis roli bez powtórzonej nazwy na początku („Współpracownik zewnętrzny – praca...” → „praca...”). */
const roleDescription = (role: PersonAccessView["role"]) => {
    const text = MainSetup.SystemRoles[role]?.description ?? "";
    const [, ...rest] = text.split(" – ");
    return rest.length ? rest.join(" – ") : text;
};

type Props = { personId: number; onBack: () => void; onChanged: () => void };

/** Widok jednej osoby: skąd ma dostęp, co widzi i dlaczego, odebranie przypisania z jasnym skutkiem (DOSTEP-7). */
export function PersonAccessPanel({ personId, onBack, onChanged }: Props) {
    const [person, setPerson] = useState<PersonAccessView | null | undefined>(undefined);
    const [removing, setRemoving] = useState<{ ourId: string; effect: ReturnType<typeof removalEffect> } | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [editRow, setEditRow] = useState<StaffMemberData | null>(null);
    const [loadingEdit, setLoadingEdit] = useState(false);
    const currentPersonId = useRef<number | null>(personId);
    const editButton = useRef<HTMLButtonElement>(null);

    const load = () => fetchPersonAccess(personId).then(setPerson).catch(() => setPerson(null));
    useEffect(() => {
        currentPersonId.current = personId;
        setPerson(undefined);
        setRemoving(null);
        load();
        return () => { currentPersonId.current = null; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [personId]);

    if (person === undefined) return <Spinner size="sm" />;
    if (!person)
        return (
            <Alert variant="warning">
                Ta osoba nie ma aktywnego konta, więc nie może się zalogować. <Button variant="link" className="tw-p-0" onClick={onBack}>Wróć do przeglądu</Button>
            </Alert>
        );

    const isStaff = MainSetup.STAFF_ROLES.includes(person.role);
    const remaining = (ourId: string) => person.assignments.map((a) => a.ourId).filter((id) => id !== ourId);

    const openEdit = async () => {
        setError(null);
        setLoadingEdit(true);
        try {
            const row = await fetchStaffMemberRow(personId);
            // Po wyjściu z panelu odczyt nie może zmienić osoby edytowanej na liście.
            if (currentPersonId.current !== personId) return;
            if (!row) throw new Error("Brak wiersza osoby");
            // GeneralModal scala formularz z bieżącym wierszem repozytorium przy zapisie.
            staffMembersRepository.currentItems = [row];
            setEditRow(row);
        } catch {
            setError("Nie udało się wczytać osoby do zmiany uprawnień. Spróbuj ponownie.");
        } finally {
            setLoadingEdit(false);
        }
    };

    const askRemove = async (ourId: string) => {
        setError(null);
        setBusy(true);
        try {
            const after = await fetchAccessPreview(person.personId, person.systemRoleId, remaining(ourId));
            setRemoving({ ourId, effect: removalEffect(person.areas, after) });
        } catch {
            setError("Nie udało się policzyć skutku odebrania.");
        } finally {
            setBusy(false);
        }
    };
    const doRemove = async () => {
        if (!removing) return;
        setBusy(true);
        try {
            await savePersonProjectAssignments(person.personId, remaining(removing.ourId));
            setRemoving(null);
            await load();
            onChanged();
        } catch {
            setError("Nie udało się odebrać przypisania.");
        } finally {
            setBusy(false);
        }
    };

    return (
        <div data-testid="person-access">
            <div className="tw-flex tw-flex-wrap tw-gap-2 tw-items-baseline tw-mb-2">
                <Button variant="link" className="tw-p-0" onClick={onBack}>← Przegląd</Button>
                <h5 className="tw-mb-0">{person.name} {person.surname}</h5>
                <span className="tw-text-ps-text-secondary">{person.entityName}</span>
                <Button ref={editButton} size="sm" className="tw-ml-auto" disabled={loadingEdit} onClick={openEdit}>
                    {loadingEdit ? <><Spinner size="sm" /> Wczytywanie…</> : "Zmień uprawnienia"}
                </Button>
            </div>
            {editRow && <StaffMemberEditModalButton
                show={true}
                onClose={() => {
                    setEditRow(null);
                    // Przycisk wyłączony na czas wczytywania zgubił fokus, więc okno nie ma dokąd go oddać.
                    setTimeout(() => editButton.current?.focus());
                }}
                modalProps={{ initialData: editRow, onEdit: () => { load(); onChanged(); } }}
            />}
            {error && <Alert variant="danger" className="tw-py-1 tw-text-ps-sm">{error}</Alert>}
            {!person.areas.some((a) => a.sees) && (
                <Alert variant="warning" className="tw-py-2 tw-text-ps-sm"><b>Ta osoba nie zobaczy nic.</b> Po zalogowaniu trafi do pustego systemu.</Alert>
            )}

            <div className="tw-font-ps-semibold tw-text-ps-sm tw-mt-4 tw-mb-1">Skąd ma dostęp</div>
            <dl className="ui-row tw-text-ps-sm tw-mb-0">
                <dt className="ui-col-sm-3 tw-text-ps-text-secondary tw-font-ps-normal">Krąg</dt>
                <dd className="ui-col-sm-9"><SourcePill source="rola" /> <b>{MainSetup.ROLE_LABELS[person.role]}</b>. {roleDescription(person.role)}</dd>
                <dt className="ui-col-sm-3 tw-text-ps-text-secondary tw-font-ps-normal">Przypisania do projektów</dt>
                <dd className="ui-col-sm-9">
                    {person.assignments.length
                        ? person.assignments.map((a) => <div key={a.ourId}><SourcePill source="przypisanie" /> <span className="tw-font-ps-mono">{a.ourId}</span> {a.name}</div>)
                        : <span className="tw-text-ps-text-secondary">brak</span>}
                </dd>
                {person.contractRoles.length > 0 && (
                    <>
                        <dt className="ui-col-sm-3 tw-text-ps-text-secondary tw-font-ps-normal">Rola w kontraktach</dt>
                        <dd className="ui-col-sm-9">
                            Kierownik, administrator umowy albo osoba dodatkowa w kontraktach projektów:{" "}
                            {[...new Set(person.contractRoles.map((c) => c.projectOurId))].join(", ")}. Daje pocztę i pokój czatu, jeśli projekt albo kontrakt je ma; danych projektu nie otwiera.
                        </dd>
                    </>
                )}
                {person.role === "EXTERNAL_USER" && (
                    <>
                        <dt className="ui-col-sm-3 tw-text-ps-text-secondary tw-font-ps-normal">Kontrakty z pismami</dt>
                        <dd className="ui-col-sm-9">{person.letterContracts.length ? person.letterContracts.join(", ") : <span className="tw-text-ps-text-secondary">brak</span>}</dd>
                    </>
                )}
            </dl>

            <div className="tw-font-ps-semibold tw-text-ps-sm tw-mt-4 tw-mb-1">Co widzi i dlaczego</div>
            <Table size="sm" bordered className="tw-text-ps-sm">
                <thead><tr><th>Obszar</th><th>Widzi?</th><th>Skąd</th><th>Dlaczego</th></tr></thead>
                <tbody>
                    {person.areas.map((a) => (
                        <tr key={a.area} className={a.sees ? "" : "tw-text-ps-text-secondary"}>
                            <td>{AREA_LABEL[a.area]}</td>
                            <td className="tw-whitespace-nowrap"><SeesPill access={a} /> {a.sees && a.value}</td>
                            <td><SourcePill source={a.source} /></td>
                            <td>{a.why}</td>
                        </tr>
                    ))}
                </tbody>
            </Table>
            {!isStaff && <p className="tw-text-ps-sm tw-text-ps-text-secondary">Pliki na Dysku Google nadaje się osobno. Przypisanie w PS ich nie otwiera.</p>}

            {!isStaff && person.assignments.length > 0 && (
                <section className="tw-border-0 tw-border-t-ps tw-border-solid tw-border-ps-border tw-pt-2">
                    <div className="tw-font-ps-semibold tw-text-ps-sm tw-mb-1">Odebranie dostępu</div>
                    {removing ? (
                        <Alert variant="warning" className="tw-py-2 tw-text-ps-sm" role="alert">
                            <b>Odebrać przypisanie {removing.ourId}?</b>{" "}
                            {removing.effect.lost.length > 0 && <>Osoba straci: {removing.effect.lost.join(", ")}. </>}
                            {removing.effect.narrowed.length > 0 && <>Zostanie jej: {removing.effect.narrowed.join("; ")}. </>}
                            {removing.effect.nothingLeft && <>Nie zostanie jej nic - po zalogowaniu zobaczy pusty system.</>}
                            <div className="tw-flex tw-gap-2 tw-mt-2">
                                <Button size="sm" variant="outline-danger" disabled={busy} onClick={doRemove}>Odbierz przypisanie</Button>
                                <Button size="sm" variant="outline-secondary" disabled={busy} onClick={() => setRemoving(null)}>Anuluj</Button>
                            </div>
                        </Alert>
                    ) : (
                        <div className="tw-flex tw-flex-wrap tw-gap-2">
                            {person.assignments.map((a) => (
                                <Button key={a.ourId} size="sm" variant="outline-danger" disabled={busy} onClick={() => askRemove(a.ourId)}>
                                    Odbierz przypisanie {a.ourId}…
                                </Button>
                            ))}
                        </div>
                    )}
                </section>
            )}
        </div>
    );
}
