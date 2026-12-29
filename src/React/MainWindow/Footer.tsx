import React from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faShieldHalved } from "@fortawesome/free-solid-svg-icons";
import { Container, Navbar, Row, Col } from "../../View/ui";

const Footer: React.FC = () => {
    return (
        <Navbar id="app-footer" className="tw-mt-auto tw-text-ps-base">
            <Container>
                <Row className="tw-items-center tw-justify-between tw-flex-nowrap ui-gx-2 tw-w-full">
                    <Col xs="auto">
                        <Navbar.Text className="tw-inline-flex tw-items-center tw-gap-2">&copy; {new Date().getFullYear()} ENVI Konsulting</Navbar.Text>
                    </Col>
                    <Col xs="auto" className="tw-text-right">
                        <Navbar.Text className="tw-inline-flex tw-items-center tw-gap-2">
                            <a
                                href="https://www.envi.com.pl"
                                target="_blank"
                                rel="noreferrer"
                                style={{ textDecoration: "none" }}
                            >
                                www.envi.com.pl
                            </a>
                            <a href="#/privacy" className="tw-p-1" title="Prywatność i dane osobowe" aria-label="Prywatność i dane osobowe">
                                <FontAwesomeIcon icon={faShieldHalved} aria-hidden="true" />
                            </a>
                        </Navbar.Text>
                    </Col>
                </Row>
            </Container>
        </Navbar>
    );
};

export default Footer;
