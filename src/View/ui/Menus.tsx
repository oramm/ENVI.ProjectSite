import React, { useContext, useMemo, useState } from "react";
import {
    Dropdown as BaseDropdown, Nav as BaseNav, TabPanel, Tabs as BaseTabs,
    useDropdownItem, useDropdownMenu, useDropdownToggle, useNavItem,
} from "@restart/ui";
import type { DropdownProps as BaseDropdownProps, UseDropdownMenuOptions } from "@restart/ui";
import Anchor from "@restart/ui/Anchor";
import { makeEventKey } from "@restart/ui/SelectableContext";
import { cx, mergeRefs, polymorphic, styled } from "./core";

const NavbarContext = React.createContext<{ expanded: boolean; toggle: () => void } | null>(null);
const MenuAlign = React.createContext<"end" | undefined>(undefined);

type DropdownProps = Pick<BaseDropdownProps, "show" | "onToggle"> & { align?: "end" };

const DropdownRoot = polymorphic<"div", DropdownProps>("Dropdown", ({ as: Component = "div", align, show, onToggle, className, ...props }, ref) => (
    <MenuAlign.Provider value={align}>
        <BaseDropdown show={show} onToggle={onToggle} itemSelector=".ui-dropdown-item:not(.ui-disabled)">
            <Component {...props} ref={ref} className={cx("ui-dropdown", className)} />
        </BaseDropdown>
    </MenuAlign.Provider>
));

/** Wygląd przycisku nadaje ekran przez `className`; element daje tylko zachowanie. */
const DropdownToggle = polymorphic<"button">("Dropdown.Toggle", ({ as: Component = "button", ...props }, ref) => {
    const [{ ref: setToggle, ...toggleProps }] = useDropdownToggle();
    // Ref musi być stały: każde jego podpięcie odświeża Dropdown.
    const mergedRef = useMemo(() => mergeRefs(setToggle, ref), [setToggle, ref]);
    // Zwykły znacznik (status w wierszu) nie przyjmuje fokusu ani Entera, więc dostaje je tutaj.
    const plain = typeof Component === "string" && Component !== "button" && {
        role: "button",
        tabIndex: 0,
        onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            event.currentTarget.click();
        },
    };
    return <Component {...plain} {...toggleProps} {...props} id={props.id ?? toggleProps.id} ref={mergedRef} />;
});

type DropdownMenuProps = Pick<UseDropdownMenuOptions, "popperConfig"> & React.HTMLAttributes<HTMLDivElement>;

/** Lista powstaje przy pierwszym otwarciu i zostaje ukryta, bo jej pozycje trzymają własne okna; w pasku głównym ustawia ją arkusz, poza nim popper. */
function DropdownMenu({ popperConfig, className, style, ...props }: DropdownMenuProps) {
    const inNavbar = !!useContext(NavbarContext);
    const alignEnd = useContext(MenuAlign) === "end";
    const [menuProps, { show, hasShown }] = useDropdownMenu({
        flip: true, offset: [0, 2], usePopper: !inNavbar, placement: alignEnd ? "bottom-end" : "bottom-start", popperConfig,
    });
    if (!hasShown) return null;
    return <div {...props} {...menuProps} hidden={!show} data-ui-open={show ? "" : undefined} style={{ ...style, ...(!inNavbar && menuProps.style) }}
        className={cx("ui-dropdown-menu", inNavbar && "ui-navbar-menu", inNavbar && alignEnd && "ui-navbar-menu-end", className)} />;
}

type DropdownItemProps = { active?: boolean; disabled?: boolean; href?: string };

const DropdownItem = polymorphic<"a", DropdownItemProps>("Dropdown.Item", ({ as: Component = Anchor, active, disabled, className, onClick, ...props }, ref) => {
    const [itemProps, { isActive }] = useDropdownItem({ key: null, href: props.href, active, disabled, onClick });
    return <Component {...props} {...itemProps} ref={ref} className={cx("ui-dropdown-item", isActive && "ui-active", disabled && "ui-disabled", className)} />;
});

const DropdownHeader = styled("Dropdown.Header", "div", "ui-dropdown-header");
const DropdownDivider = () => <hr role="separator" className="ui-dropdown-divider" />;

export const Dropdown = Object.assign(DropdownRoot, {
    Toggle: DropdownToggle, Menu: DropdownMenu, Item: DropdownItem, Header: DropdownHeader, Divider: DropdownDivider,
});

type NavProps = { variant?: "tabs"; activeKey?: string; onSelect?: (key: string | null, event: React.SyntheticEvent) => void };

const NavRoot = polymorphic<"div", NavProps>("Nav", ({ as = "div", variant, className, ...props }, ref) => {
    const inNavbar = !!useContext(NavbarContext);
    return <BaseNav {...props} as={as} ref={ref} className={cx(inNavbar ? "ui-navbar-nav" : "ui-nav", variant === "tabs" && "ui-nav-tabs", className)} />;
});

type NavLinkProps = { eventKey?: string; active?: boolean; disabled?: boolean; href?: string };

const NavLink = polymorphic<"a", NavLinkProps>("Nav.Link", ({ as: Component = Anchor, eventKey, active, disabled, className, ...props }, ref) => {
    const [itemProps, { isActive }] = useNavItem({ ...props, key: makeEventKey(eventKey, props.href), active, disabled });
    return <Component {...props} {...itemProps} disabled={disabled} ref={ref} className={cx("ui-nav-link", isActive && "ui-active", disabled && "ui-disabled", className)} />;
});

export const Nav = Object.assign(NavRoot, { Item: styled("Nav.Item", "div", ""), Link: NavLink });

type NavDropdownProps = { title: React.ReactNode; id?: string; active?: boolean; align?: "end" } & Omit<React.HTMLAttributes<HTMLDivElement>, "title">;

function NavDropdownRoot({ title, id, active, align, className, children, ...props }: NavDropdownProps) {
    return (
        <Dropdown {...props} align={align} className={className}>
            <DropdownToggle as={NavLink} id={id} active={active} className="ui-caret">{title}</DropdownToggle>
            <DropdownMenu>{children}</DropdownMenu>
        </Dropdown>
    );
}

export const NavDropdown = Object.assign(NavDropdownRoot, { Item: DropdownItem, Header: DropdownHeader, Divider: DropdownDivider });

type NavbarProps = { sticky?: "top"; expand?: "md" };

const NavbarRoot = polymorphic<"nav", NavbarProps>("Navbar", ({ as: Component = "nav", sticky, expand, className, ...props }, ref) => {
    const [expanded, setExpanded] = useState(false);
    return (
        <NavbarContext.Provider value={{ expanded, toggle: () => setExpanded(!expanded) }}>
            <Component {...props} ref={ref} className={cx("ui-navbar", expand === "md" && "ui-navbar-expand-md", sticky && "ui-navbar-sticky", className)} />
        </NavbarContext.Provider>
    );
});

function NavbarToggle({ className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
    const navbar = useContext(NavbarContext);
    return (
        <button type="button" aria-label="Menu" aria-expanded={navbar?.expanded} {...props} onClick={navbar?.toggle} className={cx("ui-navbar-toggler", className)}>
            <span className="ui-navbar-toggler-icon" />
        </button>
    );
}

function NavbarCollapse({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
    return <div {...props} className={cx("ui-navbar-collapse", useContext(NavbarContext)?.expanded && "ui-show", className)} />;
}

export const Navbar = Object.assign(NavbarRoot, {
    Brand: styled("Navbar.Brand", "a", "ui-navbar-brand"),
    Text: styled("Navbar.Text", "span", "ui-navbar-text"),
    Toggle: NavbarToggle,
    Collapse: NavbarCollapse,
});

type TabProps = {
    eventKey: string;
    title: React.ReactNode;
    disabled?: boolean;
    mountOnEnter?: boolean;
    unmountOnExit?: boolean;
    className?: string;
    children?: React.ReactNode;
};

/** Opis jednej zakładki; rysuje ją Tabs. */
export const Tab: React.FC<TabProps> = () => null;

type TabsProps = {
    id?: string;
    activeKey?: string;
    defaultActiveKey?: string;
    onSelect?: (key: string | null) => void;
    mountOnEnter?: boolean;
    unmountOnExit?: boolean;
    className?: string;
    children: React.ReactNode;
};

export function Tabs({ id, activeKey, defaultActiveKey, onSelect, mountOnEnter, unmountOnExit, className, children }: TabsProps) {
    const tabs = React.Children.toArray(children).filter((child): child is React.ReactElement<TabProps> => React.isValidElement(child));
    return (
        <BaseTabs id={id} activeKey={activeKey} defaultActiveKey={defaultActiveKey ?? tabs[0]?.props.eventKey} onSelect={onSelect}
            mountOnEnter={mountOnEnter} unmountOnExit={unmountOnExit}>
            <NavRoot as="ul" id={id} role="tablist" variant="tabs" className={className}>
                {tabs.map(({ props: { eventKey, title, disabled } }) => (
                    <li key={eventKey} role="presentation">
                        <NavLink as="button" type="button" eventKey={eventKey} disabled={disabled}>{title}</NavLink>
                    </li>
                ))}
            </NavRoot>
            <div>
                {tabs.map(({ props: { title: _title, disabled: _disabled, ...pane } }) => <TabPanel key={pane.eventKey} {...pane} />)}
            </div>
        </BaseTabs>
    );
}
