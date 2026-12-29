import React, { useState } from "react";
import { Alert, Button, Card } from "../../View/ui";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCamera, faStop } from "@fortawesome/free-solid-svg-icons";
import { useBarcodeScanner, ScannerStatus } from "./useBarcodeScanner";
import { REJECTION_MESSAGES } from "./trackingNumber";

const STATUS_TEXT: Record<ScannerStatus, string> = {
    idle: "",
    starting: "Uruchamiam kamerę…",
    scanning: "Przyłóż kod kreskowy z potwierdzenia nadania.",
    denied: "Brak zgody na dostęp do kamery. Numer możesz wpisać ręcznie.",
    unavailable: "Ta przeglądarka nie udostępnia kamery. Numer możesz wpisać ręcznie.",
    error: "Nie udało się uruchomić kamery. Numer możesz wpisać ręcznie.",
};

/**
 * Skanowanie numerów nadania z kamery.
 *
 * Panel zostaje otwarty po udanym odczycie, żeby stos potwierdzeń dało się przeskanować
 * jedno po drugim bez klikania. Numer, który nie przejdzie cyfry kontrolnej, nie trafia
 * na listę — pokazujemy prośbę o ponowne przyłożenie zamiast wpuszczać zły odczyt.
 */
export default function BarcodeScanPanel({
    knownNumbers,
    onScanned,
}: {
    knownNumbers: readonly string[];
    onScanned: (trackingNumber: string) => void;
}) {
    const [active, setActive] = useState(false);
    const { videoRef, status, rejection, acceptedCount } = useBarcodeScanner({
        active,
        knownNumbers,
        onAccepted: onScanned,
    });

    if (!active)
        return (
            <Button variant="outline-primary" onClick={() => setActive(true)}>
                <FontAwesomeIcon icon={faCamera} className="tw-mr-2" />
                Skanuj potwierdzenia
            </Button>
        );

    const cameraFailed = status === "denied" || status === "unavailable" || status === "error";

    return (
        <Card>
            <Card.Body>
                <div className="tw-flex tw-justify-between tw-items-center tw-mb-2">
                    <span className="tw-font-ps-semibold">Skanowanie potwierdzeń</span>
                    <Button variant="outline-secondary" size="sm" onClick={() => setActive(false)}>
                        <FontAwesomeIcon icon={faStop} className="tw-mr-2" />
                        Zakończ
                    </Button>
                </div>

                {!cameraFailed && (
                    <video
                        ref={videoRef}
                        muted
                        playsInline
                        style={{
                            width: "100%",
                            maxHeight: 260,
                            objectFit: "cover",
                            background: "#000",
                            borderRadius: 4,
                        }}
                    />
                )}

                <div className="tw-text-ps-text-secondary tw-text-ps-sm tw-mt-2">{STATUS_TEXT[status]}</div>

                {rejection && (
                    <Alert variant="warning" className="tw-py-2 tw-mt-2 tw-mb-0">
                        {REJECTION_MESSAGES[rejection]}
                    </Alert>
                )}

                {acceptedCount > 0 && (
                    <div className="tw-text-ps-success-fg tw-text-ps-sm tw-mt-2">
                        Zeskanowano listów: {acceptedCount}
                    </div>
                )}
            </Card.Body>
        </Card>
    );
}
