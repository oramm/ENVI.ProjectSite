import React, { useEffect, useLayoutEffect, useState } from "react";
import { Alert, Button, Container, Tab, Tabs } from "../../../View/ui";
import { Link, useLocation, useParams } from "react-router-dom";
import { OtherContract, OurContract } from "../../../../Typings/bussinesTypes";
import RepositoryReact from "../../../React/RepositoryReact";
import { SpinnerBootstrap } from "../../../View/Resultsets/CommonComponents";
import CorrespondencePage from "../../../Correspondence/CorrespondencePage";
import { useHasMailAccess } from "../../../Correspondence/MailAccess";
import { ContractDetailsProvider } from "./ContractDetailsContext";
import { ContractMainHeader } from "./ContractMainHeader";
import ContractOtherDetails from "./ContractOtherDetails";
import ContractOurDetails from "./ContractOurDetails";
import Meetings from "./Meetings/Meetings";
import Tasks from "./Tasks/Tasks";

export function ContractMainViewTabs() {
    const { id } = useParams();
    const from = useLocation().state?.from;
    if (!id) throw new Error("Nie znaleziono id w adresie url");
    return <>
        {typeof from === "string" && from.startsWith("/projectTopics") && <Container className="tw-mb-ps-8 tw-font-ps"><Link to={from}>← Wróć do tematów projektów</Link></Container>}
        <ContractTabs key={id} id={id} />
    </>;
}

type Contract = OurContract | OtherContract;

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
    const hasMail = useHasMailAccess();
    const [contractsRepository] = useState(() => new ContractDetailsRepository(Number(id)));
    const [contract, setContract] = useState<Contract>();
    const [error, setError] = useState<"missing" | "network">();
    const [attempt, setAttempt] = useState(0);

    useLayoutEffect(() => {
        if (!contract || contract.id !== Number(id)) return;
        contractsRepository.items = [contract];
        contractsRepository.currentItems = [contract];
    }, [contract, contractsRepository, id]);

    useEffect(() => {
        let active = true;
        async function fetchData() {
            const rows = await contractsRepository.fetchItemsFromServerPOST([{ id }], undefined, { current: () => active });
            if (!active) return;
            const contractData = rows.find(row => row.id === Number(id));
            if (!contractData) {
                setError("missing");
                return;
            }
            setContract(contractData);
            const label = "ourId" in contractData ? contractData.ourId : contractData.number;
            document.title = `Umowa ${label || id}`;
        }

        fetchData().catch(() => {
            if (active) setError("network");
        });
        return () => { active = false; };
    }, [id, contractsRepository, attempt]);

    if (error === "network") return (
        <Alert variant="danger">
            Nie udało się pobrać danych umowy.{" "}
            <Button size="sm" onClick={() => { setError(undefined); setAttempt(n => n + 1); }}>
                Ponów odczyt
            </Button>
        </Alert>
    );
    if (error === "missing" || (contract && contract.id !== Number(id)))
        return <Alert variant="danger">Nie znaleziono umowy o podanym ID.</Alert>;

    return (
        <ContractDetailsProvider
            contract={contract}
            setContract={setContract}
            contractsRepository={contractsRepository}
        >
            {contract ? <ContractMainHeader /> : <Container className="tw-py-4">Ładuję dane... <SpinnerBootstrap /></Container>}
            <Tabs defaultActiveKey="general" id="uncontrolled-tab-example">
                <Tab eventKey="general" title="Dane ogólne">
                    {contract && ("ourId" in contract ? <ContractOurDetails /> : <ContractOtherDetails />)}
                </Tab>
                <Tab eventKey="tasks" title="Zadania" mountOnEnter>
                    <Tasks />
                </Tab>
                <Tab eventKey="meetings" title="Spotkania" mountOnEnter>
                    <Meetings />
                </Tab>
                {hasMail && (
                    <Tab eventKey="correspondence" title="Korespondencja" mountOnEnter>
                        {contract && <div className="tw-px-2"><CorrespondencePage embedded contractId={contract.id} /></div>}
                    </Tab>
                )}
            </Tabs>
        </ContractDetailsProvider>
    );
}
