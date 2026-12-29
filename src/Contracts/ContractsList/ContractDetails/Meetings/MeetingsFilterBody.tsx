import React from "react";
import { Col, Form, Row } from "../../../../View/ui";
import { useFormContext } from "../../../../View/Modals/FormContext";

export function MeetingsFilterBody() {
    const { register } = useFormContext();
    return (
        <Row xl={12} md={12} xs={12}>
            <Form.Group as={Col}>
                <Form.Label>Szukana fraza</Form.Label>
                <Form.Control type="text" placeholder="Wpisz tekst" {...register("searchText")} />
            </Form.Group>
        </Row>
    );
}
