import React, { useState } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Accordion, Alert, Button, Col, Dropdown, Form, Modal, Offcanvas, OverlayTrigger, Popover, Row, Tab, Tabs, Tooltip, hasOpenOverlay } from ".";

const escape = () => fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape", code: "Escape" });
// jsdom gubi overflow ustawiane przez cssText, więc blokadę przewijania widać po znaczniku.
const scrollLocked = () => document.body.hasAttribute("data-rr-ui-modal-open");
const click = async (element: Element) => { await act(async () => { fireEvent.click(element); }); };

describe("Form", () => {
    it("Group łączy etykietę z polem, a pole oddaje ref i błędny stan", () => {
        const ref = React.createRef<HTMLInputElement>();
        render(<Form.Group controlId="name"><Form.Label>Nazwa</Form.Label><Form.Control ref={ref} isInvalid defaultValue="x" /></Form.Group>);
        expect(screen.getByLabelText("Nazwa")).toBe(ref.current);
        expect(ref.current).toHaveClass("ui-form-control", "ui-is-invalid");
    });

    it("Check: kliknięcie etykiety zmienia zaznaczenie", () => {
        render(<Form.Check id="agree" label="Zgoda" />);
        fireEvent.click(screen.getByText("Zgoda"));
        expect(screen.getByRole("checkbox", { name: "Zgoda" })).toBeChecked();
    });
});

it("Button nie wysyła formularza, chyba że ma type=submit", () => {
    render(<><Button>Zwykły</Button><Button type="submit">Zapisz</Button></>);
    expect(screen.getByRole("button", { name: "Zwykły" })).toHaveAttribute("type", "button");
    expect(screen.getByRole("button", { name: "Zapisz" })).toHaveAttribute("type", "submit");
});

it("Row i Col zamieniają szerokości na klasy siatki", () => {
    render(<Row data-testid="row" sm={2} className="extra"><Col data-testid="sized" xs={12} md="auto" lg /><Col data-testid="plain" /></Row>);
    expect(screen.getByTestId("row").className).toBe("ui-row ui-row-cols-sm-2 extra");
    expect(screen.getByTestId("sized").className).toBe("ui-col-12 ui-col-md-auto ui-col-lg");
    expect(screen.getByTestId("plain").className).toBe("ui-col");
});

it("Alert z krzyżykiem woła onClose, a przy show=false znika", () => {
    const onClose = vi.fn();
    const { rerender } = render(<Alert dismissible onClose={onClose}>Uwaga</Alert>);
    fireEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: "Zamknij komunikat" }));
    expect(onClose).toHaveBeenCalledOnce();
    rerender(<Alert show={false}>Uwaga</Alert>);
    expect(screen.queryByRole("alert")).toBeNull();
});

describe("Modal", () => {
    function Host(props: Partial<React.ComponentProps<typeof Modal>>) {
        const [show, setShow] = useState(false);
        return <>
            <button onClick={() => setShow(true)}>Otwórz</button>
            <Modal {...props} show={show} onHide={() => { props.onHide?.(); setShow(false); }}>
                <Modal.Header closeButton><Modal.Title>Okno</Modal.Title></Modal.Header>
                <Modal.Body>Treść{props.children}</Modal.Body>
            </Modal>
        </>;
    }
    const open = async (props?: Partial<React.ComponentProps<typeof Modal>>) => {
        render(<Host {...props} />);
        const opener = screen.getByText("Otwórz");
        opener.focus();
        await click(opener);
        return opener;
    };

    it("przejmuje fokus i blokuje przewijanie, a Escape zamyka i oddaje fokus", async () => {
        const events: string[] = [];
        const opener = await open({ onEntered: () => events.push("entered"), onExited: () => events.push("exited") });
        const dialog = screen.getByRole("dialog");
        expect(dialog.contains(document.activeElement)).toBe(true);
        expect(scrollLocked()).toBe(true);
        expect(hasOpenOverlay()).toBe(true);
        expect(events).toEqual(["entered"]);
        await act(async () => { escape(); });
        expect(screen.queryByRole("dialog")).toBeNull();
        expect(scrollLocked()).toBe(false);
        expect(hasOpenOverlay()).toBe(false);
        expect(opener).toHaveFocus();
        expect(events).toEqual(["entered", "exited"]);
    });

    it("zamyka kliknięcie w tło, ale nie w treść ani zaznaczanie tekstu wyprowadzone poza okno", async () => {
        await open();
        const dialog = screen.getByRole("dialog");
        await click(screen.getByText("Treść"));
        fireEvent.mouseDown(screen.getByText("Treść"));
        await click(dialog);
        expect(screen.getByRole("dialog")).toBeInTheDocument();
        await click(dialog);
        expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("backdrop=static i keyboard=false: zamyka tylko krzyżyk", async () => {
        await open({ backdrop: "static", keyboard: false });
        await click(screen.getByRole("dialog"));
        await act(async () => { escape(); });
        expect(screen.getByRole("dialog")).toBeInTheDocument();
        await click(screen.getByRole("button", { name: "Zamknij okno" }));
        expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("okno w oknie: Escape zamyka tylko górne, przewijanie wraca po ostatnim", async () => {
        const onHide = vi.fn();
        await open({ onHide, children: <Host /> });
        const inner = within(screen.getByRole("dialog")).getByText("Otwórz");
        inner.focus();
        await click(inner);
        expect(document.querySelectorAll(".ui-modal")).toHaveLength(2);
        await act(async () => { escape(); });
        expect(document.querySelectorAll(".ui-modal")).toHaveLength(1);
        expect(onHide).not.toHaveBeenCalled();
        expect(scrollLocked()).toBe(true);
        await act(async () => { escape(); });
        expect(document.querySelector(".ui-modal")).toBeNull();
        expect(scrollLocked()).toBe(false);
    });
});

it("szuflada nad oknem: własna nazwa, Tab krąży w górnej warstwie, Escape zamyka najpierw podpowiedzi, potem szufladę", async () => {
    const hideWindow = vi.fn(), hideDrawer = vi.fn();
    const layers = (drawer: boolean, list = false) => <Modal show onHide={hideWindow} enforceFocus={false}>
        <Modal.Header closeButton><Modal.Title>Pismo</Modal.Title></Modal.Header>
        <input aria-label="Temat" />
        <Offcanvas show={drawer} scroll backdrop={false} onHide={hideDrawer}>
            <Offcanvas.Title>Nowa sprawa</Offcanvas.Title>
            <input aria-label="Nazwa" /><button>Zapisz</button>
            {list && <div className="rbt-menu" />}
        </Offcanvas>
    </Modal>;
    const { rerender } = render(layers(false));
    rerender(layers(true, true));
    const drawer = screen.getByRole("dialog", { name: "Nowa sprawa" });
    expect(screen.getByRole("dialog", { name: "Pismo" })).not.toBe(drawer);

    const [first, last] = [within(drawer).getByLabelText("Nazwa"), within(drawer).getByText("Zapisz")];
    last.focus();
    fireEvent.keyDown(last, { key: "Tab" });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: "Tab", shiftKey: true });
    expect(last).toHaveFocus();
    screen.getByLabelText("Temat").focus();
    fireEvent.keyDown(document.activeElement!, { key: "Tab" });
    expect(first).toHaveFocus();

    escape();
    expect(hideDrawer).not.toHaveBeenCalled();
    rerender(layers(true));
    escape();
    expect(hideDrawer).toHaveBeenCalledOnce();
    expect(hideWindow).not.toHaveBeenCalled();
});

it("dymek znika po Escape, choć kursor i fokus zostają", () => {
    render(<OverlayTrigger overlay={<Tooltip>Numer KSeF</Tooltip>}><button>KSeF</button></OverlayTrigger>);
    act(() => screen.getByText("KSeF").focus());
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
    escape();
    expect(screen.queryByRole("tooltip")).toBeNull();
});

it("Dropdown: strzałki przechodzą po dostępnych pozycjach, Escape zamyka i oddaje fokus", async () => {
    const pick = vi.fn();
    render(<Dropdown>
        <Dropdown.Toggle>Akcje</Dropdown.Toggle>
        <Dropdown.Menu><Dropdown.Item as="button">Pierwsza</Dropdown.Item><Dropdown.Item disabled>Wyłączona</Dropdown.Item><Dropdown.Item as="button" onClick={pick}>Druga</Dropdown.Item></Dropdown.Menu>
    </Dropdown>);
    const toggle = screen.getByRole("button", { name: "Akcje" });
    toggle.focus();
    const key = (name: string) => act(async () => { fireEvent.keyDown(document.activeElement!, { key: name, code: name }); });
    await key("ArrowDown");
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    if (document.activeElement === toggle) await key("ArrowDown");
    await waitFor(() => expect(screen.getByText("Pierwsza")).toHaveFocus());
    await key("ArrowDown");
    expect(screen.getByText("Druga")).toHaveFocus();
    await key("Escape");
    expect(screen.getByText("Druga")).not.toBeVisible();
    expect(toggle).toHaveFocus();
    await click(toggle);
    await click(screen.getByText("Druga"));
    expect(pick).toHaveBeenCalledOnce();
    expect(screen.getByText("Druga")).not.toBeVisible();
    expect(hasOpenOverlay()).toBe(false);
});

it("Accordion z listą kluczy oddaje kliknięty klucz także przy zwijaniu", () => {
    const onSelect = vi.fn();
    const panel = (activeKey: string | string[]) => <Accordion activeKey={activeKey} onSelect={onSelect}>
        <Accordion.Item eventKey="0"><Accordion.Header>Maile</Accordion.Header><Accordion.Body>Treść</Accordion.Body></Accordion.Item>
    </Accordion>;
    const { rerender } = render(panel(["0"]));
    fireEvent.click(screen.getByRole("button", { name: "Maile" }));
    expect(onSelect.mock.lastCall![0]).toBe("0");
    rerender(panel("0"));
    fireEvent.click(screen.getByRole("button", { name: "Maile" }));
    expect(onSelect.mock.lastCall![0]).toBeNull();
});

it("Tabs: wybór pokazuje panel zakładki, a mountOnEnter odkłada jej treść", async () => {
    render(<Tabs id="t" defaultActiveKey="a" mountOnEnter><Tab eventKey="a" title="A">Treść A</Tab><Tab eventKey="b" title="B">Treść B</Tab></Tabs>);
    expect(screen.getByRole("tab", { name: "A" })).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByText("Treść B")).toBeNull();
    await click(screen.getByRole("tab", { name: "B" }));
    expect(screen.getByRole("tab", { name: "B" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel", { name: "B" })).toHaveTextContent("Treść B");
});

it("dymek po kliknięciu zamyka się kliknięciem obok", async () => {
    render(<><OverlayTrigger trigger="click" rootClose overlay={<Popover><Popover.Body>Podpisy</Popover.Body></Popover>}><button>Pokaż</button></OverlayTrigger><p>Obok</p></>);
    await click(screen.getByText("Pokaż"));
    expect(screen.getByText("Podpisy")).toBeInTheDocument();
    await act(async () => { await new Promise(done => setTimeout(done)); });
    await click(screen.getByText("Obok"));
    expect(screen.queryByText("Podpisy")).toBeNull();
});
