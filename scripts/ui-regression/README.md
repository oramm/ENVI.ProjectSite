# Test regresji interfejsu

Sprawdza cały front przed i po zmianie: wygląd, działanie okien z klawiatury i czas ich otwierania. Używa puppeteera z `devDependencies`.

| Plik | Co robi |
|---|---|
| `windows.js` | spis ekranów i okien (skąd otworzyć, co kliknąć) oraz lista tego, czego test nie otwiera, z powodem |
| `capture.js` | zrzuty wszystkich ekranów i otwartych okien, 1280 i 390 px |
| `compare.js` | porównanie dwóch zestawów zrzutów, piksel po pikselu |
| `behaviour.js` | działanie okien i menu z klawiatury, błędy i ostrzeżenia w konsoli |
| `perf.js` | czas otwierania okien i ekranów |
| `lib.js` | przeglądarka, blokada zapisów, logowanie, szukanie elementów |

## Zanim uruchomisz

1. Lokalny serwer PS na `http://localhost:3000` z włączonym logowaniem testowym (`ENABLE_DEV_LOGIN`), na kopii bazy bez danych dostępowych do poczty, Google i KSeF.
2. Zbudowana paczka frontu podana spod `http://localhost:<port>/docs/`. Słowo `localhost` jest konieczne: pod innym adresem front łączy się z produkcją, więc test odmawia startu. Port jest dowolny: serwer PS przyjmuje stronę tylko z 9000 i 9010, więc paczkę z innego portu przeglądarka testowa widzi pod adresem `:9000`.
3. Plik z numerami rekordów, **poza repo**: `{"personId":…,"contractId":…,"ourContractId":…,"invoiceId":…,"sentInvoiceId":…,"costInvoiceId":…,"profilePersonId":…,"mileageVehicleId":…,"dispatchId":…}`. Osoba musi być administratorem. `contractId` to umowa ze spotkaniami i notatką, `ourContractId` to umowa ENVI bez pokoju czatu, `dispatchId` to szkic maila.

```
set PS_UI_RECORDS=C:\...\records.json
node scripts/ui-regression/capture.js   --out=C:\...\przed --jobs=4
node scripts/ui-regression/behaviour.js --out=C:\...\przed --jobs=4
node scripts/ui-regression/perf.js      --out=C:\...\przed

node scripts/ui-regression/capture.js   --url=http://localhost:9000/docs/ --out=C:\...\po --jobs=4
node scripts/ui-regression/compare.js   C:\...\przed C:\...\po --out=C:\...\roznice
node scripts/ui-regression/behaviour.js --url=http://localhost:9000/docs/ --out=C:\...\po --baseline=C:\...\przed --jobs=4
node scripts/ui-regression/perf.js      --url=http://localhost:9000/docs/ --out=C:\...\po
```

**Zrzuty zawierają dane klientów, a repo jest publiczne.** Test nie zapisze wyników w repo. W `windows.js` nie wpisuj nazw klientów ani numerów umów: rekord wybieraj po pozycji albo z pliku rekordów.

W Git Bashu ustaw `MSYS_NO_PATHCONV=1` i dodaj `/c/Windows/System32` do `PATH` (inaczej przeglądarka testowa zostaje po teście).

## Wspólne opcje

`--only=<regex>` i `--skip=<regex>` po nazwie pozycji, `--shard=i/n` jedna z n części, `--jobs=n` n części naraz (nie dla `perf.js`). Powtórka z `--only` do tego samego katalogu zastępuje tylko powtórzone pozycje.

`perf.js --no-motion` mierzy bez animacji CSS: pokazuje, ile trwa samo rysowanie okna. Do innego katalogu niż wynik właściwy.

## Progi i kod wyjścia

Kod 0 to wynik dobry, 1 to wykryty problem, 2 to błąd uruchomienia.

- **perf**: mediana i 9 z 10 otwarć do 50 ms (`--limit`), 10 powtórzeń (`--runs`). Czas liczy się od zdarzenia kliknięcia do klatki, w której okno jest narysowane, nieprzezroczyste, bez trwającej animacji i przyjmuje kliknięcie. W oknie i panelu kliknięcie musi przyjmować pierwsze pole, a gdy nie ma formularza, pierwsze działanie inne niż zamknięcie; okno bez pól i działań liczy się, gdy da się je zamknąć. Okno, które czeka na serwer i pokazuje „Ładuję…” albo kręcące się kółko, liczy się od tego stanu i ma dopisek „czeka na dane”; kolumna „pole” podaje wtedy czas do pierwszego pola. Ostatni wiersz podaje, ile pierwszych otwarć trwało ponad 50 ms (bez wpływu na wynik). Pierwsze otwarcie i czas do pełnych danych są w osobnych kolumnach i nie wpływają na wynik. Okna jednego ekranu są mierzone bez ponownego wczytywania strony, a po każdej zakładce i panelu strona wczytuje się od nowa. Ekran: klik w pozycję menu (albo w podstawiony odnośnik, gdy ekranu nie ma w menu) do narysowanego układu.
- **behaviour**: bez `--baseline` problemem jest okno, które się nie otwiera. Z `--baseline` także wszystko, co w stanie „przed” działało i przestało, oraz nowy komunikat w konsoli. `--strict` zgłasza każdą usterkę, także starą. Sprawdzane: fokus wchodzi do okna (`focusInside`), okno ma nazwę dla czytnika (`named`), Tab nie ucieka (`tabStays`, `shiftTabStays`), strona pod spodem stoi (`pageStill`), Escape zamyka tylko górne okno (`escape`, `parentStays`), fokus wraca (`focusBack`), przycisk zamyka (`closeButton`); w menu strzałki, Escape i kliknięcie obok.
- **compare**: najwyżej 0,1 % zmienionych pikseli na zrzut (`--max`). Obraz różnicy: przed, po, zmiany na czerwono.

## Jak test uważa na dane

- Przeglądarka przepuszcza tylko odczyty: GET oraz POST-y z listy `READ_POSTS` w `lib.js`. Każdy inny zapis i każdy adres poza tym komputerem jest przerywany i trafia do wyniku jako `blocked-write`.
- Test nie klika przycisków, które coś wykonują (`ACTIONS` w `lib.js`: Zatwierdź, Zapisz, Usuń, Wyślij, Synchronizuj…). Przycisk o takiej nazwie, który tylko otwiera okno z pytaniem, wymaga w spisie `asksFirst` z dokładną nazwą.

## Dobrze wiedzieć

- Elementy są szukane po roli, nazwie i tekście, nigdy po klasach CSS. Wiersze list, nagłówki sekcji i stare ikony nie mają roli, więc test znajduje je po właściwościach komponentów Reacta (`dataObject`, `sectionNode`, `onClick`).
- Pod `localhost` front włącza StrictMode, którego użytkownicy nie mają (podwójne rysowanie). Test go wyłącza.
- Zegar przeglądarki rusza zawsze od 28.12.2026 10:00, a „losowe” wartości są stałe. Datę z serwera (Tematy projektów) test bierze taką, jaka jest: zrzuty przed i po rób tego samego dnia.
- Czas mierz bez innych obciążeń. Kolumna „procesor” pokazuje, czy coś przeszkadzało; wynik przy dużym obciążeniu jest orientacyjny.
- Czy test w ogóle wykrywa usterki: `perf.js --only=letters/akcje-pisma --delay=60` musi zakończyć się kodem 1, `behaviour.js --only=vacations/nowy-urlop --break-escape --baseline=<przed>` też.

Nowe okno dopisz jednym wierszem w `windows.js`. Gdy testu nie da się do niego doprowadzić, dopisz je do `uncovered` z powodem.
