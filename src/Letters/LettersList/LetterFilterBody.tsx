import React, { useEffect } from "react";
import {
    CaseSelectMenuElement,
    ContractSelector,
    EntitySelector,
    ProjectSelector,
} from "../../View/Modals/CommonFormComponents/BussinesObjectSelectors";
import { Col, Form, Row } from "react-bootstrap";
import { useFormContext } from "../../View/Modals/FormContext";
import MainSetup from "../../React/MainSetupReact";
import { casesRepository, contractsRepository, projectsRepository } from "./LettersController";
import { DateRangeInput } from "../../View/Modals/CommonFormComponents/GenericComponents";
import { LetterStatusMultipleSelector } from "../../View/Modals/CommonFormComponents/StatusSelectors";

export function LettersFilterBody({ compact = false }: { compact?: boolean } = {}) {
    const { register, watch, setValue } = useFormContext();
    const _project = watch("_project");
    const _contract = watch("_contract");
    // Użytkownik zewnętrzny: serwer zamyka /projects, /contracts, /entities, /cases (403 = raport błędu).
    const readOnly = MainSetup.isRoleAllowed(MainSetup.LETTERS_READ_ONLY_ROLES);
    useEffect(() => {
        setValue("_contract", undefined);
        setValue("_case", undefined);
    }, [_project]);

    useEffect(() => {
        setValue("_case", undefined);
    }, [_contract]);

    const search = <Form.Group as={Col} md={compact ? 8 : 2} controlId="letter-search">
        <Form.Label className={compact ? "visually-hidden" : undefined}>Szukana fraza</Form.Label>
        <Form.Control type={compact ? "search" : "text"} placeholder={compact ? "Numer lub opis pisma…" : "Wpisz tekst"} {...register("searchText")} />
    </Form.Group>;
    const fields = (
        <>
            <Row xl={12} md={6} xs={12}>
                {!compact && search}
                <DateRangeInput
                    as={Col}
                    sm={12}
                    md={6}
                    lg={4}
                    label="Data utworzenia"
                    fromName="creationDateFrom"
                    toName="creationDateTo"
                    showValidationInfo={false}
                    defaultFromValue={MainSetup.LettersFilterInitState.CREATION_DATE_FROM}
                    defaultToValue={MainSetup.LettersFilterInitState.CREATION_DATE_TO}
                />
                <Form.Group as={Col} xs={12} sm={6} md={4}>
                    <LetterStatusMultipleSelector />
                </Form.Group>
                {!readOnly && (
                    <Form.Group as={Col} xs={12} sm={6} md={4} lg={3} xl={2}>
                        <ProjectSelector showValidationInfo={false} />
                    </Form.Group>
                )}
            </Row>
            <Row>
                {!readOnly && (
                    <Form.Group as={Col} md={6}>
                        <Form.Label>Odbiorca (DO / DW)</Form.Label>
                        <EntitySelector
                            name="_entities"
                            multiple={true}
                            showValidationInfo={false}
                        />
                    </Form.Group>
                )}
                <Form.Group as={Col} md={6}>
                    <Form.Label>Dokumentacja zatwierdzona</Form.Label>
                    <Form.Select {...register("approvedDocumentationFilter")}>
                        <option value="">-- wszystkie --</option>
                        <option value="APPROVED">Dokumentacja zatwierdzona</option>
                        <option value="REMAINING">Pozostałe</option>
                    </Form.Select>
                </Form.Group>
            </Row>
            <Row>
                {!readOnly && (
                    <Form.Group as={Col} md={6}>
                        <Form.Label>Kontrakt</Form.Label>
                        <ContractSelector
                            name="_contract"
                            typesToInclude="all"
                            showValidationInfo={false}
                            _project={_project}
                        />
                    </Form.Group>
                )}
            {!readOnly && _contract && (
                <Form.Group as={Col} md={6}>
                    <Form.Label>Sprawa</Form.Label>
                    <CaseSelectMenuElement
                        name="_case"
                        repository={casesRepository}
                        showValidationInfo={false}
                        _contract={_contract}
                        multiple={false}
                    />
                </Form.Group>
            )}
            </Row>
        </>
    );
    return compact ? <>
        {search}
        <details className="mt-2"><summary>Filtry</summary>{fields}</details>
    </> : fields;
}
