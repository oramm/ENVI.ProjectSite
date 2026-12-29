import React, { useEffect, useState } from "react";
import { Alert, Button, Container, Form } from "../View/ui";
import { PrivacyNotice, PrivacyStatus } from "./privacyApi";
import PrivacyNoticeSections from "./PrivacyNoticeSections";
import { SpinnerBootstrap } from "../View/Resultsets/CommonComponents";

const LOGIN_LOST = "System nie rozpoznaje Twojego logowania. Zaloguj się ponownie.";

export default function PrivacyAcknowledgement({ load, acknowledge, onContinue, onLogout, onLoginAgain, logoutLabel = "Wyloguj się" }: {
    load: () => Promise<PrivacyStatus>;
    acknowledge: (notice: PrivacyNotice) => Promise<PrivacyStatus>;
    onContinue?: () => void;
    onLogout?: () => Promise<void>;
    onLoginAgain?: () => Promise<void>;
    logoutLabel?: string;
}) {
    const [status, setStatus] = useState<PrivacyStatus | null>(null);
    const [checked, setChecked] = useState(false);
    const [busy, setBusy] = useState(true);
    const [error, setError] = useState("");
    const [loginLost, setLoginLost] = useState(false);
    function isLoginLost(err: unknown) {
        const lost = !!onLoginAgain && (err as { status?: number } | null)?.status === 401;
        setLoginLost(lost);
        return lost;
    }
    async function refresh() {
        setBusy(true); setError(""); setLoginLost(false); setChecked(false); setStatus(null);
        try {
            const next = await load();
            setStatus(next);
            if (next.acknowledged) onContinue?.();
        } catch (err) {
            setError(isLoginLost(err) ? LOGIN_LOST : "Nie udało się pobrać informacji. Sprawdź połączenie i spróbuj ponownie.");
        }
        finally { setBusy(false); }
    }
    useEffect(() => { void refresh(); }, [load]);
    async function confirm() {
        if (!checked || !status || busy) return;
        setBusy(true); setError("");
        try {
            const next = await acknowledge(status.notice);
            if (!next.acknowledged) throw new Error();
            setStatus(next); onContinue?.();
        } catch (err) {
            setChecked(false);
            if ((err as { status?: number }).status === 409) {
                await refresh();
                setError("Informacja została zmieniona. Zapoznaj się z aktualną treścią i potwierdź ponownie.");
            } else setError(isLoginLost(err) ? LOGIN_LOST : "Nie udało się zapisać potwierdzenia. Spróbuj ponownie.");
        } finally { setBusy(false); }
    }
    if (busy && !status) return <Container role="status" aria-label="Trwa ładowanie" className="tw-flex tw-justify-center tw-items-center tw-min-h-screen"><SpinnerBootstrap /></Container>;
    return <Container className="tw-py-6" style={{ maxWidth: 850 }}>
        <h1 className="tw-text-ps-xl tw-font-ps-semibold tw-mb-4">{status?.notice.title || "Prywatność i dane osobowe"}</h1>
        {busy && <p role="status">Trwa ładowanie...</p>}
        {error && <Alert variant="danger">{error}</Alert>}
        {!status && !busy && !loginLost && <Button onClick={refresh}>Spróbuj ponownie</Button>}
        {loginLost && <Button className="tw-mb-4" disabled={busy} onClick={async () => {
            try { await onLoginAgain?.(); } catch { setError("Nie udało się wrócić do logowania. Sprawdź połączenie i spróbuj ponownie."); }
        }}>Zaloguj się ponownie</Button>}
        {status && <>
            {onContinue && <p>Przed przejściem dalej zapoznaj się z poniższą informacją. Potwierdzenie zapamiętamy, aby nie pytać przy kolejnej wizycie.</p>}
            <PrivacyNoticeSections sections={status.notice.sections} />
            {onContinue && <>
                <Form.Check id="privacy-acknowledgement" checked={checked} disabled={busy} onChange={e => setChecked(e.target.checked)}
                    label="Potwierdzam zapoznanie się z informacją o przetwarzaniu danych osobowych." />
                <Button className="tw-mt-4" disabled={!checked || busy} onClick={confirm}>Przejdź dalej</Button>
            </>}
        </>}
        <div className="tw-mt-6 tw-flex tw-gap-4 tw-items-center tw-flex-wrap">
            <a href="mailto:biuro@envi.com.pl">Kontakt z biurem</a>
            {onLogout && <Button variant="outline-secondary" disabled={busy} onClick={async () => {
                try { await onLogout(); } catch { setError("Nie udało się wylogować. Spróbuj ponownie."); }
            }}>{logoutLabel}</Button>}
        </div>
    </Container>;
}
