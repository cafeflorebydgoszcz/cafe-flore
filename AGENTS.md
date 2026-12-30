# Café Flore — zasady pracy nad aplikacją

## Cel
Wspierać pracowników kawiarni w realizowaniu obowiązków, szkoleniu i organizacji pracy.
System nie powinien powielać sprzedaży, fiskalizacji ani gospodarki magazynowej obsługiwanej przez SOGA (Novitus). Integracje należy najpierw omówić i sprawdzić ich możliwości.

## Bezpieczny tryb pracy
- Pracuj na gałęzi `develop` lub osobnej gałęzi funkcji, nie na `main`. Nie scalaj i nie wdrażaj produkcji bez wyraźnej zgody właściciela.
- Najpierw zbadaj istniejące zachowanie. Nie zmieniaj funkcji, schematu bazy ani wyglądu poza zakresem zaakceptowanego zadania.
- Wersja testowa i produkcyjna muszą używać odrębnych baz danych. Nigdy nie uruchamiaj instalatora w istniejącym wdrożeniu.
- Nie umieszczaj w GitHubie rzeczywistych danych pracowników, list obowiązków z produkcji, PIN-ów, haseł, kopii baz, kluczy ani `private/config.php`.
- W katalogu dostępnym przez WWW mają być wyłącznie pliki z `public/`. `private/` ma pozostać poza katalogiem publicznym.
- Nie dodawaj sekretów FTP/SFTP do GitHub Actions ani automatycznego wdrażania na konto mające dostęp do produkcji.
- Przed migracją bazy przygotuj kopię zapasową, plan wycofania, test na osobnej bazie i uzyskaj zgodę właściciela. Nie usuwaj istniejących danych bez zgody.

## Kod i kontrola jakości
- Frontend: `frontend/` (React, TypeScript, Vite); zbudowane pliki w `public/`. Backend: PHP, `public/api/` oraz `private/src/`; baza MySQL.
- W środowisku Node 22.13+ uruchom w `frontend/` polecenia `npm ci` i `npm run build`.
- W katalogu repozytorium: `node --experimental-strip-types tests/test-login-url.mjs`, `php tests/test-request-origin.php`, kontrola składni PHP. Nie używaj prawdziwej bazy do automatycznych testów.
- GitHub Actions sprawdza kod i przygotowuje paczkę testową. Samo zielone CI nie zastępuje testu na witrynie testowej.
- Przy nowych funkcjach dodaj odpowiednie testy. Nie pomijaj błędów zależności albo uprawnień, aby wymusić przejście CI.

## Współpraca z właścicielem
Właściciel nie jest programistą. Przed większą zmianą opisz po polsku efekt dla pracownika i właściciela, ryzyka oraz plan testów. Po każdej pracy wymień dokładne zmiany, wyniki testów, co nie zostało zmienione, co wymaga dalszej decyzji i jak sprawdzić rezultat.

## Plan rozwoju
Przed planowaniem lub zmianą funkcji przeczytaj [docs/ROADMAP.md](docs/ROADMAP.md). Traktuj go jako aktualną listę priorytetów i otwartych decyzji, nie automatyczną zgodę na realizację wszystkich etapów. Po zaakceptowanym wdrożeniu uaktualnij status, kryteria odbioru i ważne decyzje w planie. Zacznij od uzgodnienia i wydzielenia przejrzystego trybu pracy z osobnym panelem właściciela; zachowaj istniejące dane i logikę harmonogramów.
