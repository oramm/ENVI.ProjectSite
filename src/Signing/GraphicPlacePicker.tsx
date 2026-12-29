import React, { useEffect, useRef, useState } from "react";
import { Alert, Button, Modal, Spinner } from "../View/ui";
import type { GraphicPlacement, GraphicPlaceSearch } from "./SigningApi";

type PageSize = Pick<GraphicPlaceSearch["pages"][number], "width" | "height">;

/** Ułamki obrazu liczone od góry zamieniamy na prostokąt PDF liczony od dołu. */
export function placementFromClick(
    page: number,
    size: PageSize,
    stampRel: GraphicPlaceSearch["stampRel"],
    fx: number,
    fy: number
): GraphicPlacement {
    const width = Math.min(stampRel.width, 1) * size.width;
    const height = Math.min(stampRel.height, 1) * size.height;
    return {
        page,
        rect: {
            x: Math.max(0, Math.min(fx * size.width - width / 2, size.width - width)),
            y: Math.max(0, Math.min((1 - fy) * size.height - height / 2, size.height - height)),
            width,
            height,
        },
    };
}

export function placementToOverlay({ rect }: GraphicPlacement, size: PageSize) {
    return {
        left: `${(rect.x / size.width) * 100}%`,
        top: `${((size.height - rect.y - rect.height) / size.height) * 100}%`,
        width: `${(rect.width / size.width) * 100}%`,
        height: `${(rect.height / size.height) * 100}%`,
    };
}

type Props = {
    fileName: string;
    search: GraphicPlaceSearch;
    initial?: GraphicPlacement;
    initialPage?: number;
    loadPage(page: number): Promise<Blob>;
    onConfirm(placement: GraphicPlacement): void;
    onCancel(): void;
    children?: React.ReactNode;
};

/** Treść i stopka tej samej fazy okna podpisu; wybór zatwierdzamy dopiero przyciskiem. */
export function GraphicPlacePicker({ fileName, search, initial, initialPage, loadPage, onConfirm, onCancel, children }: Props) {
    const [page, setPage] = useState(initial?.page ?? initialPage ?? 1);
    const [placement, setPlacement] = useState(initial);
    const [image, setImage] = useState<{ page: number; url: string } | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);
    const size = search.pages[page - 1];
    const overlay = useRef<HTMLDivElement | null>(null);

    // Po wczytaniu strony z już ustawionym miejscem pokazujemy to miejsce, a nie górę strony.
    useEffect(() => {
        if (image?.page === page && placement?.page === page) overlay.current?.scrollIntoView?.({ block: "center" });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [image]);

    /** Wybór bez myszy: Enter albo spacja stawia grafikę na środku strony, strzałki ją przesuwają (Shift: większy krok). */
    function onKeyDown(event: React.KeyboardEvent) {
        if (!size.placeable) return;
        const current = placement?.page === page ? placement.rect : undefined;
        const step = event.shiftKey ? 0.05 : 0.01;
        const move: Record<string, [number, number]> = {
            ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step],
        };
        let fx = current ? (current.x + current.width / 2) / size.width : 0.5;
        let fy = current ? 1 - (current.y + current.height / 2) / size.height : 0.5;
        if (event.key === "Enter" || event.key === " ") {
            if (current) return;
        } else if (move[event.key] && current) {
            fx += move[event.key][0];
            fy += move[event.key][1];
        } else return;
        event.preventDefault();
        setPlacement(placementFromClick(page, size, search.stampRel, fx, fy));
    }

    useEffect(() => {
        let active = true;
        let objectUrl: string | undefined;
        setImage(null);
        setError(null);
        async function load() {
            try {
                const blob = await loadPage(page);
                if (!active) return;
                objectUrl = URL.createObjectURL(blob);
                setImage({ page, url: objectUrl });
            } catch (reason) {
                if (active) setError(reason instanceof Error ? reason.message : "Sprawdź połączenie z PS.");
            }
        }
        load();
        return () => {
            active = false;
            if (objectUrl) URL.revokeObjectURL(objectUrl);
        };
    }, [page, loadPage, attempt]);

    return (
        <>
            <Modal.Body>
                {children}
                <h6 style={{ overflowWrap: "anywhere" }}>Miejsce grafiki — {fileName}</h6>
                <p className="tw-text-ps-sm tw-text-ps-text-secondary">
                    Kliknij w miejscu, w którym ma stanąć grafika podpisu. Gotowy PDF zobaczysz jeszcze przed wpisaniem PIN-u.
                    Bez myszy: przejdź klawiszem Tab na obraz strony, Enter postawi grafikę na środku, strzałki ją przesuną.
                </p>
                {search.pages.length > 1 && (
                    <div className="tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-mb-2" style={{ gap: "8px" }}>
                        <Button size="sm" variant="outline-secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>
                            ‹ Poprzednia
                        </Button>
                        <span className="tw-text-ps-sm tw-text-ps-text-secondary">Strona {page} z {search.pages.length}</span>
                        <Button size="sm" variant="outline-secondary" disabled={page === search.pages.length} onClick={() => setPage(page + 1)}>
                            Następna ›
                        </Button>
                    </div>
                )}
                {placement && placement.page !== page && (
                    <Alert variant="info" className="tw-text-ps-sm tw-py-2">
                        Miejsce grafiki jest teraz wskazane na stronie {placement.page}, nie na tej.{" "}
                        <Button variant="link" size="sm" className="tw-p-0 tw-align-baseline" onClick={() => setPage(placement.page)}>
                            Pokaż stronę {placement.page}
                        </Button>{" "}
                        albo kliknij tutaj, żeby przenieść grafikę na tę stronę.
                    </Alert>
                )}
                {!size.placeable && (
                    <Alert variant="warning" className="tw-text-ps-sm tw-py-2">
                        Na tej stronie nie da się ustawić grafiki (ma nietypowy układ, np. jest obrócona). Wybierz inną
                        stronę.
                    </Alert>
                )}
                {error ? (
                    <Alert variant="warning" className="tw-text-ps-sm tw-py-2">
                        Nie udało się wczytać strony {page}: {error}
                        <div className="tw-mt-2">
                            <Button size="sm" variant="outline-secondary" onClick={() => setAttempt((prev) => prev + 1)}>
                                Spróbuj ponownie
                            </Button>
                        </div>
                    </Alert>
                ) : image?.page === page ? (
                    <div
                        className="tw-relative"
                        style={{ width: "100%" }}
                        tabIndex={0}
                        role="group"
                        aria-label={`Strona ${page}: Enter stawia grafikę na środku, strzałki ją przesuwają`}
                        onKeyDown={onKeyDown}
                    >
                        <img
                            src={image.url}
                            alt={`Strona ${page} dokumentu ${fileName}`}
                            className="tw-block tw-border-ps tw-border-solid tw-border-ps-border"
                            style={{ width: "100%", maxWidth: "100%", cursor: size.placeable ? "crosshair" : "default" }}
                            onClick={(event) => {
                                if (!size.placeable) return;
                                const bounds = event.currentTarget.getBoundingClientRect();
                                if (bounds.width <= 0 || bounds.height <= 0) return;
                                setPlacement(placementFromClick(page, size, search.stampRel,
                                    (event.clientX - bounds.left) / bounds.width,
                                    (event.clientY - bounds.top) / bounds.height));
                            }}
                        />
                        {placement?.page === page && (
                            <div
                                ref={overlay}
                                aria-label="Tu stanie grafika podpisu"
                                className="tw-absolute tw-bg-ps-success-bg tw-border-ps tw-border-solid tw-border-ps-success-fg tw-text-ps-sm tw-text-ps-success-fg tw-flex tw-items-center tw-justify-center"
                                style={{ ...placementToOverlay(placement, size), pointerEvents: "none", overflow: "hidden", whiteSpace: "nowrap", lineHeight: 1, fontSize: "clamp(.6rem, 1.6vw, .8rem)" }}
                            >
                                tu stanie grafika
                            </div>
                        )}
                    </div>
                ) : (
                    <div className="tw-text-ps-sm tw-text-ps-text-secondary" role="status">
                        <Spinner animation="border" size="sm" aria-hidden="true" className="tw-mr-2" />
                        Wczytuję stronę {page}…
                    </div>
                )}
            </Modal.Body>
            <Modal.Footer>
                <Button variant="outline-secondary" onClick={onCancel}>Anuluj</Button>
                <Button variant="success" disabled={!placement} onClick={() => placement && onConfirm(placement)}>
                    Zatwierdź miejsce
                </Button>
            </Modal.Footer>
        </>
    );
}
