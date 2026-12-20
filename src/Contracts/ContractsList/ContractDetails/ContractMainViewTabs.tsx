import React, { useEffect, useLayoutEffect, useState } from "react";
import { Alert, Tab, Tabs } from "react-bootstrap";
import { useParams } from "react-router-dom";
import { OtherContract, OurContract } from "../../../../Typings/bussinesTypes";
import RepositoryReact from "../../../React/RepositoryReact";
import { SpinnerBootstrap } from "../../../View/Resultsets/CommonComponents";
import CorrespondencePage from "../../../Correspondence/CorrespondencePage";
import MainSetup from "../../../React/MainSetupReact";
import { ContractDetailsProvider } from "./ContractDetailsContext";
import { ContractMainHeader } from "./ContractMainHeader";
import ContractOtherDetails from "./ContractOtherDetails";
import ContractOurDetails from "./ContractOurDetails";
import Meetings from "./Meetings/Meetings";
import Tasks from "./Tasks/Tasks";

export function ContractMainViewTabs() {
    const { id } = useParams();
    if (!id) throw new Error("Nie znaleziono id w adresie url");
    return <ContractTabs key={id} id={id} />;
}

type Contract = OurContract | OtherContract;

/** Repozytorium szczegółów jednej umowy: zapis przechodzi tylko dla ID z adresu. */
class ContractDetailsRepository extends RepositoryReact<Contract> {
    constructor(private readonly contractId: number) {
        super({
            name: "contractDetails_temp",
            actionRoutes: {
                getRoute: "contracts",
                addNewRoute: "contractReact",
                editRoute: "contract",
                deleteRoute: "contract",
            },
        });
    }

    override async editItem(...args: Parameters<RepositoryReact<Contract>["editItem"]>) {
        const [item] = args;
        const id = item instanceof FormData ? Number(item.get("id")) : item.id;
        if (id !== this.contractId || this.currentItems[0]?.id !== this.contractId)
            throw new Error("Niezgodne ID umowy. Odśwież szczegóły przed zapisem.");
        return super.editItem(...args);
    }
}

function ContractTabs({ id }: { id: string }) {
    // Jedna instancja na czas życia szczegółów; nie przejmuje wyboru ze stanu nawigacji.
    const [contractsRepository] = useState(() => new ContractDetailsRepository(Number(id)));
    const [contract, setContract] = useState<Contract>();
    const [missing, setMissing] = useState(false);

    useLayoutEffect(() => {
        if (!contract || contract.id !== Number(id)) return;
        contractsRepository.items = [contract];
        contractsRepository.currentItems = [contract];
    }, [contract, contractsRepository, id]);

    useEffect(() => {
        let active = true;
        async function fetchData() {
            const rows: Contract[] = await contractsRepository.loadItemsFromServerPOST([{ id }]);
            if (!active) return;
            const contractData = rows.find((row) => row.id === Number(id));
            if (!contractData) {
                setMissing(true);
                return;
            }
            setContract(contractData);
            const label = "ourId" in contractData ? contractData.ourId : contractData.number;
            document.title = `Umowa ${label || id}`;
        }

        fetchData();
        return () => { active = false; };
    }, [id, contractsRepository]);

    if (missing || (contract && contract.id !== Number(id)))
        return <Alert variant="danger">Nie znaleziono umowy o podanym ID.</Alert>;

    if (!contract) {
        return (
            <div>
                Ładuję dane... <SpinnerBootstrap />{" "}
            </div>
        );
    } else
        return (
            <ContractDetailsProvider
                contract={contract}
                setContract={setContract}
                contractsRepository={contractsRepository}
            >
                <>
                    <ContractMainHeader />
                    <Tabs defaultActiveKey="general" id="uncontrolled-tab-example">
                        <Tab eventKey="general" title="Dane ogólne">
                            {"ourId" in contract ? <ContractOurDetails /> : <ContractOtherDetails />}
                        </Tab>
                        <Tab eventKey="tasks" title="Zadania">
                            <Tasks />
                        </Tab>
                        <Tab eventKey="meetings" title="Spotkania">
                            <Meetings />
                        </Tab>
                        {!MainSetup.isRoleAllowed(MainSetup.NO_PROJECT_MAIL_ROLES) && (
                            <Tab eventKey="correspondence" title="Korespondencja" mountOnEnter>
                                <CorrespondencePage embedded contractId={contract.id} />
                            </Tab>
                        )}
                    </Tabs>
                </>
            </ContractDetailsProvider>
        );
}
