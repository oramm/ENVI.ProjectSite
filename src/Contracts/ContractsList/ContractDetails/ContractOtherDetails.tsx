import React from "react";
import { Alert, Card, Col, Container, Row } from "../../../View/ui";
import { EntityData } from "../../../../Typings/bussinesTypes";
import ToolsDate from "../../../React/Tools/ToolsDate";
import { useContractDetails } from "./ContractDetailsContext";

export default function ContractOtherDetails() {
    const { contract } = useContractDetails();

    if (!contract) return <Alert variant="danger">Nie wybrano umowy</Alert>;
    if (!contract._lastUpdated) return <Alert variant="danger">Umowa nie ma daty aktualizacji</Alert>;

    return (
        <Card>
            <Card.Body>
                <Container>
                    <Row>
                        {contract._contractors && (
                            <Col sm={12} md={8}>
                                <div>Wykonawcy:</div>
                                <h5>
                                    {contract._contractors.map((contractor: EntityData) => (
                                        <div key={contractor.id}>{contractor.name}</div>
                                    ))}
                                </h5>
                            </Col>
                        )}
                    </Row>
                    <Row>
                        <Col>{contract.comment && <p>Opis: {contract.comment}</p>}</Col>
                    </Row>
                </Container>

                <p className="tw-text-ps-text-secondary tw-text-ps-sm">
                    Aktualizacja: {ToolsDate.dateToDDmmmYYYYHHMM(contract._lastUpdated)}
                </p>
            </Card.Body>
        </Card>
    );
}
