/**
 * react-bootstrap-typeahead po każdym rysowaniu pola kopiuje jego styl na podpowiedź w tle, a to za każdym razem wymusza układ strony.
 * Pusta podpowiedź jest ukryta (ui.css), więc styl kopiujemy dopiero wtedy, gdy ma treść.
 */
module.exports = (source) => {
    const condition = "if (inputNode && hintRef.current) {\n      copyStyles";
    if (source.split(condition).length !== 2) throw new Error("Zmienił się Hint.js w react-bootstrap-typeahead: popraw typeahead-hint-loader.cjs");
    return source.replace(condition, condition.replace("if (", "if (hintText && "));
};
