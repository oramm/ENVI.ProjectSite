import React, { useCallback, useEffect, useState } from "react";
import { Alert, Button, Form } from "react-bootstrap";
import ConfirmModal from "../View/Modals/ConfirmModal";
import { changeMailboxAddress, fetchAddressHistory, MailboxAddressChange as Change } from "./mailboxAddressService";

const POLL_MS = 4000;

/** "Zmień adres" skrzynki, stan trwającej zmiany ("do wyjaśnienia") i poprzednie adresy. Po zakończeniu zmiany woła onFinished. */
export function MailboxAddressChange({ mailboxId, address, onFinished }: { mailboxId: number; address: string; onFinished: () => void }) {
    const [changes, setChanges] = useState<Change[]>([]);
    const [asking, setAsking] = useState(false);
    const [value, setValue] = useState("");
    const [error, setError] = useState("");

    const reload = useCallback(async () => {
        try { setChanges(await fetchAddressHistory(mailboxId)); setError(""); }
        catch { setError("Nie udało się odczytać historii adresów skrzynki."); }
    }, [mailboxId]);

    useEffect(() => { void reload(); }, [reload, address]);

    const open = changes.find(change => change.statusCode !== "DONE");
    const running = open?.statusCode === "IN_PROGRESS";
    useEffect(() => {
        if (!running) return;
        const timer = setInterval(async () => {
            try {
                const list = await fetchAddressHistory(mailboxId);
                setChanges(list);
                if (!list.some(change => change.statusCode === "IN_PROGRESS")) onFinished();
            } catch { /* kolejna próba przy następnym odczycie */ }
        }, POLL_MS);
        return () => clearInterval(timer);
    }, [running, mailboxId, onFinished]);

    const previous = changes.filter(change => change.statusCode === "DONE");
    const target = value.trim().toLowerCase();

    return <div className="mt-2">
        {!running && <Button size="sm" variant="outline-secondary"
            onClick={() => { setValue(open?.newAddress ?? ""); setAsking(true); }}>
            {open ? "Wznów zmianę adresu" : "Zmień adres"}</Button>}
        {running && <div role="status" className="small text-muted">
            Zmieniam adres na {open!.newAddress}: PS przenosi pocztę. Zajmuje to od kilkunastu sekund do kilku minut.</div>}
        {open?.statusCode === "UNCLEAR" && <Alert variant="warning" className="mt-2">
            <strong>Zmiana adresu na {open.newAddress} wymaga wyjaśnienia.</strong>
            <div>{open.detail}</div>
            <div>Nic nie zostało usunięte: poczta jest na dotychczasowym koncie, a nowe konto czeka. Ponowienie zmiany wznowi ją bez dublowania poczty.</div>
        </Alert>}
        {previous.length > 0 && <div className="small mt-1">
            Poprzednie adresy (przekierowują na obecny):
            <ul className="mb-0">{previous.map(change => <li key={change.id}>{change.oldAddress}
                {change.finishedAt && ` - do ${new Date(change.finishedAt).toLocaleDateString("pl-PL")}`}</li>)}</ul>
        </div>}
        {error && <div className="small text-warning">{error}</div>}
        {asking && <ConfirmModal show title={`Zmienić adres ${address}?`} confirmLabel="Zmień adres"
            prompt={<>
                <Form.Label htmlFor="newMailboxAddress">Nowy adres skrzynki</Form.Label>
                <Form.Control id="newMailboxAddress" type="email" maxLength={254} value={value} autoComplete="off"
                    placeholder="np. nysa.ik@envi.com.pl" onChange={event => setValue(event.target.value)} />
                <ul className="mt-3 mb-0">
                    <li>Cała poczta skrzynki (odebrana i wysłana) zostanie przeniesiona na nowy adres.</li>
                    <li>Dotychczasowy adres zostanie przekierowaniem: wiadomości na niego dojdą do nowej skrzynki.</li>
                    <li>Hasło skrzynki się nie zmienia.</li>
                    <li>Komputery osób z dostępem biorą nowy adres przy najbliższym pobraniu dostępów.</li>
                </ul>
            </>}
            onClose={() => setAsking(false)}
            onConfirm={async () => {
                if (!target) throw new Error("Podaj nowy adres.");
                const started = await changeMailboxAddress(mailboxId, target);
                setChanges(list => [started, ...list.filter(change => change.id !== started.id)]);
            }} />}
    </div>;
}
