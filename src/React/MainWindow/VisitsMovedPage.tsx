import React from "react";
import { Button, Container } from "../../View/ui";

/** Stare adresy i zainstalowane ikony „Wizyty” (/#/visits…): moduł działa teraz w FIDmanie. */
export default function VisitsMovedPage() {
    return (
        <Container className="tw-py-12 tw-text-center" style={{ maxWidth: 480 }}>
            <h1 className="tw-text-ps-xl tw-font-ps-semibold tw-mb-0">Wizyty na budowie są teraz w FIDmanie</h1>
            <Button href="https://nowy.fidman.eu/#/wizyty" variant="success" size="lg" className="tw-my-6">
                Otwórz wizyty w FIDmanie
            </Button>
            <p className="tw-text-ps-text-secondary">
                Aby mieć nową ikonę na telefonie, otwórz wizyty w przeglądarce i wybierz w jej menu (na iPhonie pod
                przyciskiem Udostępnij) „Dodaj do ekranu głównego”.
            </p>
        </Container>
    );
}
