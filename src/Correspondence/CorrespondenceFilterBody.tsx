import React from "react";
import { Col, Form, Row } from "react-bootstrap";
import { DateRangeInput } from "../View/Modals/CommonFormComponents/GenericComponents";
import { ProjectSelector } from "../View/Modals/CommonFormComponents/BussinesObjectSelectors";
import { useFormContext } from "../View/Modals/FormContext";

export function makeCorrespondenceFilterBody({ showProject, showToReview }: { showProject: boolean; showToReview: boolean }) {
    return function CorrespondenceFilterBody() {
        const { register } = useFormContext();
        return (
            <Row xs={1}>
                <Form.Group as={Col}>
                    <Form.Label>Szukana fraza</Form.Label>
                    <Form.Control type="text" placeholder="Temat, nadawca, treść, numer pisma…" {...register("searchText")} />
                </Form.Group>
                {showProject && <Form.Group as={Col}><ProjectSelector showValidationInfo={false} /></Form.Group>}
                <DateRangeInput as={Col} label="Data" fromName="dateFrom" toName="dateTo" showValidationInfo={false} />
                {showToReview && <Form.Group as={Col} className="mt-2">
                    <Form.Check type="checkbox" label="Tylko do sprawdzenia" {...register("toReview")} />
                </Form.Group>}
            </Row>
        );
    };
}
