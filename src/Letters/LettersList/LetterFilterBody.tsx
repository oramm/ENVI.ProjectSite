import React, { useEffect, useRef } from "react";
import { FieldValues } from "react-hook-form";
import {
    CaseSelectMenuElement,
    ContractSelector,
    EntitySelector,
} from "../../View/Modals/CommonFormComponents/BussinesObjectSelectors";
import { Col, Form, Row } from "react-bootstrap";
import { useFormContext } from "../../View/Modals/FormContext";
import MainSetup from "../../React/MainSetupReact";
import { casesRepository } from "./LettersController";
import { DateRangeInput } from "../../View/Modals/CommonFormComponents/GenericComponents";
import { LetterStatusMultipleSelector } from "../../View/Modals/CommonFormComponents/StatusSelectors";

const day = (iso: string) => iso.split("-").reverse().join(".");

/** Ustawione filtry szczegółowe: opis dla użytkownika i pola, które czyści krzyżyk. */
export function activeFilters(values: FieldValues): { label: string; fields: string[] }[] {
    const { creationDateFrom: from, creationDateTo: to, statuses, _project, _entities, _contract, _case,
        approvedDocumentationFilter: documentation, withoutLetter, attention } = values;
    const names = (_entities || []).map((entity: { name: string }) => entity.name).join(", ");
    return [
        { label: (from || to) && `Utworzono: ${[from && `od ${day(from)}`, to && `do ${day(to)}`].filter(Boolean).join(" ")}`,
            fields: ["creationDateFrom", "creationDateTo"] },
        { label: statuses?.length && `Status: ${statuses.join(", ")}`, fields: ["statuses"] },
        { label: _project && `Projekt: ${_project.ourId}`, fields: ["_project"] },
        { label: _contract && `Kontrakt: ${_contract._ourIdOrNumber_Name ?? _contract.number}`, fields: ["_contract", "_case"] },
        { label: _case && `Sprawa: ${_case._typeFolderNumber_TypeName_Number_Name ?? _case.name}`, fields: ["_case"] },
        { label: names && `Odbiorca lub nadawca: ${names}`, fields: ["_entities"] },
        { label: documentation && `Dokumentacja: ${documentation === "APPROVED" ? "zatwierdzona" : "pozostałe"}`,
            fields: ["approvedDocumentationFilter"] },
        { label: withoutLetter && "Tylko maile bez pisma", fields: ["withoutLetter"] },
        { label: attention && "Tylko wymagające reakcji", fields: ["attention"] },
    ].filter(filter => filter.label);
}

export const filterSignature = (values: FieldValues) =>
    JSON.stringify([values.searchText?.trim() || "", activeFilters(values).map(filter => filter.label)]);

/** Projekt ma własne pole nad listą, więc nie powtarza się ani w znacznikach, ani w liczniku filtrów. */
export const detailFilters = (values: FieldValues, dates = true) =>
    activeFilters(values).filter(({ fields }) => fields[0] !== "_project" && (dates || fields[0] !== "creationDateFrom"));

/** Wybrane filtry widać także przy zwiniętym formularzu; krzyżyk usuwa filtr i od razu szuka. */
export function LetterFilterChips({ dates = true }: { dates?: boolean }) {
    const { watch, setValue } = useFormContext();
    const _project = watch("_project");
    const _contract = watch("_contract");
    // Kryteria przywrócone po powrocie na ekran przychodzą razem, więc czyścimy tylko to, co do siebie nie pasuje.
    useEffect(() => {
        if (!_project || !_contract || _contract._project?.ourId === _project.ourId) return;
        setValue("_contract", null);
        setValue("_case", null);
    }, [_project]);

    const previousContractId = useRef<number>();
    useEffect(() => {
        if (previousContractId.current && previousContractId.current !== _contract?.id) setValue("_case", null);
        previousContractId.current = _contract?.id;
    }, [_contract?.id]);

    function removeFilter(event: React.MouseEvent<HTMLButtonElement>, fields: string[]) {
        const form = event.currentTarget.form;
        fields.forEach(field => setValue(field, field === "_entities" || field === "statuses" ? [] : field.startsWith("_") ? null : ""));
        form?.requestSubmit();
    }

    return <>{detailFilters(watch(), dates).map(({ label, fields }) => (
        <button key={label} type="button" className="feed-filter" title={label} aria-label={`Usuń filtr ${label}`} onClick={event => removeFilter(event, fields)}>
            <span>{label}</span><b aria-hidden="true">×</b>
        </button>
    ))}</>;
}

export function LetterFilterFields() {
    const { register, watch } = useFormContext();
    const _project = watch("_project");
    const _contract = watch("_contract");
    // Użytkownik zewnętrzny: serwer zamyka /projects, /contracts, /entities, /cases (403 = raport błędu).
    const readOnly = MainSetup.isRoleAllowed(MainSetup.LETTERS_READ_ONLY_ROLES);
    return <Row className="g-3">
        <DateRangeInput
            as={Col}
            sm={12}
            lg={6}
            label="Data utworzenia"
            fromName="creationDateFrom"
            toName="creationDateTo"
            showValidationInfo={false}
        />
        <Form.Group as={Col} sm={6} lg={3}>
            <LetterStatusMultipleSelector />
        </Form.Group>
        <Form.Group as={Col} sm={6} lg={3} controlId="letter-documentation">
            <Form.Label>Dokumentacja zatwierdzona</Form.Label>
            <Form.Select {...register("approvedDocumentationFilter")}>
                <option value="">-- wszystkie --</option>
                <option value="APPROVED">Dokumentacja zatwierdzona</option>
                <option value="REMAINING">Pozostałe</option>
            </Form.Select>
        </Form.Group>
        {!readOnly && <>
            <Form.Group as={Col} sm={12} lg={6}>
                <Form.Label>Odbiorca lub nadawca (DO / DW / OD)</Form.Label>
                <EntitySelector name="_entities" multiple={true} showValidationInfo={false} />
            </Form.Group>
            <Form.Group as={Col} sm={12} lg={6}>
                <Form.Label>Kontrakt</Form.Label>
                <ContractSelector name="_contract" typesToInclude="all" showValidationInfo={false} _project={_project} />
            </Form.Group>
            {_contract && <Form.Group as={Col} sm={12} lg={6}>
                <Form.Label>Sprawa</Form.Label>
                <CaseSelectMenuElement name="_case" repository={casesRepository} showValidationInfo={false} _contract={_contract} multiple={false} />
            </Form.Group>}
        </>}
    </Row>;
}
