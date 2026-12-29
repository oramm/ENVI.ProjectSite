import React from "react";
import { Col, Form, Row } from "../../../../View/ui";
import { useFormContext } from "../../../../View/Modals/FormContext";
import {
    CaseSelectMenuElement,
    PersonSelectorPreloaded,
} from "../../../../View/Modals/CommonFormComponents/BussinesObjectSelectors";
import { useContractDetails } from "../ContractDetailsContext";
import ToolsDate from "../../../../React/Tools/ToolsDate";
import { casesRepository } from "../../ContractsController";
import MainSetup from "../../../../React/MainSetupReact";
import { TaksStatusSelector } from "../../../../View/Modals/CommonFormComponents/StatusSelectors";

export function TasksFilterBody() {
    const { register } = useFormContext();
    const { contract } = useContractDetails();
    return (
        <Row xl={5} md={3} xs={1}>
            <Form.Group as={Col}>
                <Form.Label>Szukana fraza</Form.Label>
                <Form.Control type="text" placeholder="Wpisz tekst" {...register("searchText")} />
            </Form.Group>
            <Form.Group as={Col}>
                <Form.Label>Zakończenie od</Form.Label>
                <Form.Control
                    type="date"
                    defaultValue={ToolsDate.addDays(new Date(), -365).toISOString().slice(0, 10)}
                    {...register("deadlineFrom")}
                />
            </Form.Group>
            <Form.Group as={Col}>
                <Form.Label>Zakończenie do</Form.Label>
                <Form.Control
                    type="date"
                    defaultValue={ToolsDate.addDays(new Date(), +600).toISOString().slice(0, 10)}
                    {...register("deadlineTo")}
                />
            </Form.Group>
            <Form.Group as={Col}>
                <Form.Label>Sprawa</Form.Label>
                <CaseSelectMenuElement repository={casesRepository} showValidationInfo={false} _contract={contract} />
            </Form.Group>
            <Form.Group as={Col}>
                <TaksStatusSelector showValidationInfo={false} />
            </Form.Group>
            <Form.Group as={Col}>
                <PersonSelectorPreloaded
                    showValidationInfo={false}
                    repository={MainSetup.personsEnviRepository}
                    name="_owner"
                    label="Właściciel"
                />
            </Form.Group>
        </Row>
    );
}
