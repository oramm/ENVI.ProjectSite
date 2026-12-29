import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Alert, Button, Col, Form, Row, Spinner } from "../../ui";
import { FieldValues, useForm, useFormState, useWatch } from "react-hook-form";
import { RepositoryDataItem } from "../../../../Typings/bussinesTypes";
import { FormProvider, useFormContext } from "../../Modals/FormContext";
import { useFilterableTableContext } from "./FilterableTableContext";
import { FilterableTableSnapShot, FilterBodyProps, FilterPanelProps } from "./FilterableTableTypes";
import { loadSnapshot, writeSnapshot, STORAGE_WARNING, useDataScope } from "./tableSnapshot";
import { yupResolver } from "@hookform/resolvers/yup";

const EMPTY_FIXED_CRITERIA: FieldValues = {};

/** Kryteria, według których powstała widoczna lista. Kontekst, żeby wynik nie renderował pól filtrów, które go nie czytają. */
export const AppliedCriteria = React.createContext<FieldValues | undefined>(undefined);

const FilterFields = React.memo(function FilterFields({ Body }: { Body: React.ComponentType<FilterBodyProps> }) {
    const { control } = useFormContext();
    const values = useWatch({ control });
    const state = useFormState({ control });
    // RHF publikuje puste błędy także na początku i końcu poprawnego wyszukiwania.
    const validation = Object.keys(state.errors).length ? state : null;
    return useMemo(() => <Body />, [Body, values, validation]);
});

export function FilterPanel<DataItemType extends RepositoryDataItem>({
    FilterBodyComponent,
    repository,
    validationSchema = undefined,
    fixedCriteria,
    resetCriteria,
    autoSearchOnReset = false,
    searchOnMount = false,
    requests: sharedRequests,
    onSearchPending,
    scope,
    initialCriteria,
    refresh,
    saveSnapshot,
}: FilterPanelProps<DataItemType>) {
    const [error, setError] = useState<string | null>(null);
    const [isReady, setReady] = useState(true);
    const [applied, setApplied] = useState<FieldValues>();
    function setIsReady(ready: boolean) {
        setReady(ready);
        onSearchPending?.(!ready);
    }
    const { setObjects, id, setSections, snapshotMode, sectionsFilterHandlers } =
        useFilterableTableContext<DataItemType>();

    const formMethods = useForm({
        resolver: validationSchema ? yupResolver(validationSchema) : undefined,
        defaultValues: {},
        mode: "onChange",
    });

    const snapshotName = `filtersableTableSnapshot_${id}`;
    const effectiveFixedCriteria = fixedCriteria ?? EMPTY_FIXED_CRITERIA;
    const scopeKey = useDataScope({ repository, fixedCriteria }, scope);
    const requests = useMemo(() => sharedRequests ?? { sequence: 0, dataVersion: 0, stopSpinner: () => {} },
        [sharedRequests, id, repository, scopeKey]);
    const active = useRef<typeof requests | null>(null);
    useLayoutEffect(() => {
        active.current = requests;
        requests.stopSpinner = () => setIsReady(true);
        setIsReady(true);
        setError(null);
        return () => { active.current = null; requests.stopSpinner = () => {}; };
    }, [requests]);

    const { reset } = formMethods;

    function mergeFixedCriteria(criteria: FieldValues = {}) {
        return { ...criteria, ...effectiveFixedCriteria };
    }

    function applyCriteriaToForm(criteria: FieldValues = {}) {
        for (let key in criteria) {
            const nextValue = criteria[key];
            const currentValue = formMethods.getValues(key);
            if (Object.is(currentValue, nextValue)) continue;
            (formMethods.setValue as (name: string, value: any) => void)(key, nextValue);
        }
    }

    useEffect(() => {
        const criteria = initialCriteria ?? loadSnapshot(snapshotName).criteria;
        applyCriteriaToForm(mergeFixedCriteria(criteria));
        setApplied(Object.keys(criteria).length ? criteria : undefined);
    }, [snapshotName, scopeKey]);

    function saveSnapshotToStorage(criteria: FieldValues = formMethods.getValues(), result?: DataItemType[], cache?: boolean) {
        const filterableTableSnapshot: FilterableTableSnapShot<DataItemType> = {
            criteria: mergeFixedCriteria(criteria),
            ...(snapshotMode !== "criteria-only" ? { storedObjects: result || [] } : {}),
        };

        try {
            const saved = saveSnapshot
                ? saveSnapshot(filterableTableSnapshot, result, cache)
                : writeSnapshot(snapshotName, filterableTableSnapshot);
            if (filterableTableSnapshot.storedObjects && !saved.storedObjects) setError(STORAGE_WARNING);
        } catch (storageError) {
            console.warn(`Nie udało się zapisać stanu filtra ${snapshotName} w sessionStorage`, storageError);
            setError(STORAGE_WARNING);
        }
    }

    function submit(event?: React.FormEvent) {
        const sequence = ++requests.sequence;
        onSearchPending?.(true);
        return formMethods.handleSubmit(
            data => handleSubmitSearch(data, sequence),
            () => { if (active.current === requests && requests.sequence === sequence) setIsReady(true); }
        )(event);
    }

    async function handleSubmitSearch(data: FieldValues, sequence: number) {
        const current = () => active.current === requests && requests.sequence === sequence;
        if (!current()) return;
        setIsReady(false);
        setError(null);
        try {
            const criteria = mergeFixedCriteria(data);
            if (sectionsFilterHandlers) {
                const newSections = await sectionsFilterHandlers.onSubmitSections(criteria, current);
                if (!current()) return;
                setSections(newSections);
                saveSnapshotToStorage(criteria);
            } else {
                // Zapis w trakcie odczytu unieważnia wynik, ale nie kryteria tego wyszukania.
                let rows: DataItemType[];
                let version: number;
                do {
                    version = requests.dataVersion;
                    rows = await repository.fetchItemsFromServerPOST([criteria]);
                    if (!current()) return;
                } while (version !== requests.dataVersion);
                if (!saveSnapshot) repository.publishItems(rows);
                setObjects(rows);
                setApplied(criteria);
                saveSnapshotToStorage(criteria, rows, true);
            }
        } catch (err) {
            if (current() && err instanceof Error)
                setError(err.message || "Wystąpił błąd podczas ładowania danych. Spróbuj ponownie.");
        } finally {
            if (current()) setIsReady(true);
        }
    }

    // Listy słownikowe ładują się same: dane mają być widoczne od razu po wejściu,
    // bez klikania „Szukaj”. Ref blokuje drugie żądanie, bo w StrictMode efekty
    // montowania uruchamiają się dwa razy.
    const hasSearchedOnMount = useRef(false);
    useEffect(() => {
        if (!searchOnMount || hasSearchedOnMount.current) return;
        hasSearchedOnMount.current = true;
        void submit();
    }, [searchOnMount]);

    // Ten sam licznik co dla wyszukiwania i resetu. Nowsza operacja unieważnia starszą.
    const previousToken = useRef(refresh?.token);
    useLayoutEffect(() => {
        const previous = previousToken.current;
        previousToken.current = refresh?.token;
        if (refresh && previous !== undefined && previous !== refresh.token)
            void handleSubmitSearch(refresh.criteria, ++requests.sequence);
    }, [refresh?.token]);

    const handleReset = async () => {
        ++requests.sequence;
        setIsReady(true);
        setError(null);
        const allFields = formMethods.getValues();
        // "Wyczyść" czyści pola do pustych, ale pola z resetCriteria wracają do wartości
        // domyślnej (np. status "aktywny") — inaczej kolejne "Szukaj" nic nie znajduje.
        const resetValues = Object.keys(allFields).reduce((acc: any, curr) => {
            acc[curr] = curr in effectiveFixedCriteria ? effectiveFixedCriteria[curr] : "";
            return acc;
        }, {});
        Object.assign(resetValues, resetCriteria, effectiveFixedCriteria);

        reset(resetValues);

        if (sectionsFilterHandlers) {
            const newSections = sectionsFilterHandlers.onResetSections();
            setSections(newSections);
            saveSnapshotToStorage(resetValues);
            return;
        }

        if (autoSearchOnReset) {
            await handleSubmitSearch(resetValues, requests.sequence);
            return;
        }

        saveSnapshotToStorage(resetValues);
    };

    return (
        <FormProvider value={formMethods}>
            <Form onSubmit={submit}>
                <AppliedCriteria.Provider value={applied}><FilterFields Body={FilterBodyComponent} /></AppliedCriteria.Provider>
                {error && (
                    <Alert variant="danger" onClose={() => setError(null)} dismissible>
                        {error}
                    </Alert>
                )}
                <Row xl={1} className="tw-mt-2">
                    <Form.Group as={Col}>
                        <Button type="submit" className="tw-mr-2">
                            {"Szukaj "}
                            {!isReady && (
                                <Spinner
                                    className="tw-ml-1"
                                    as="span"
                                    animation="border"
                                    size="sm"
                                    role="status"
                                    aria-hidden="true"
                                />
                            )}
                        </Button>
                        <Button variant="outline-secondary" onClick={handleReset}>
                            Wyczyść
                        </Button>
                    </Form.Group>
                </Row>
            </Form>
        </FormProvider>
    );
}
