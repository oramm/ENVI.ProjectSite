import React, { createContext, useContext, useEffect, useState } from "react";
import { Container, Card, Col, Row, Button, Alert } from "../../../View/ui";
import { ContractsSettlementData, EntityData, Invoice } from "../../../../Typings/bussinesTypes";
import MainSetup from "../../../React/MainSetupReact";
import ToolsDate from "../../../React/Tools/ToolsDate";
import { contractsSettlementRepository, invoicesRepository } from "../ContractsController";
import { useContractDetails } from "./ContractDetailsContext";

export default function ContractOtherDetails() {
    const { contract, setContract, contractsRepository } = useContractDetails();
    const [settlemenData, setSettlemenData] = useState(undefined as ContractsSettlementData | undefined);
    const [invoices, setInvoices] = useState(undefined as Invoice[] | undefined);

    if (!contract) return <Alert variant="danger">Nie wybrano umowy</Alert>;
    if (!contract._lastUpdated) return <Alert variant="danger">Umowa nie ma daty aktualizacji</Alert>;

    //fetch data
    useEffect(() => {
        async function fetchData() {
            if (!contract?.id) throw new Error("Nie kontraktu");
            const params = [{ id: contract.id }];
            const fetchSettlementData = (await contractsSettlementRepository.loadItemsFromServerPOST(params))[0];
            // Faktury sprzedaży dostają tylko pracownicy ENVI - reszta dostałaby 403.
            const fetchInvoicesData = MainSetup.canViewInvoices() ? await invoicesRepository.loadItemsFromServerPOST(params) : [];
            try {
                const [settlementData] = await Promise.all([fetchSettlementData, fetchInvoicesData]);
                setSettlemenData(settlementData);
                setInvoices(fetchInvoicesData);
            } catch (error) {
                console.error("Error fetching data", error);
                // Handle error as you see fit
            }
        }

        fetchData();
    }, []);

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
                                        <span>{contractor.name}</span>
                                    ))}
                                </h5>
                            </Col>
                        )}
                    </Row>
                    <Row>
                        <Col>{contract.comment && <p>Opis: {contract.comment}</p>}</Col>
                    </Row>
                </Container>

                <p className="tekst-muted tw-text-ps-sm">
                    Aktualizacja: {ToolsDate.dateToDDmmmYYYYHHMM(contract._lastUpdated)}
                </p>
            </Card.Body>
        </Card>
    );
}
