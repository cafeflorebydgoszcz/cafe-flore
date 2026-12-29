# Aktualizator Café Flore — tylko test

## Jednorazowe przygotowanie
1. Zainstaluj [WinSCP](https://winscp.net/eng/download.php) z oficjalnej strony (pełna instalacja). Nie usuwaj FileZilli.
2. Rozpakuj paczkę aktualizatora do osobnego folderu na komputerze. Zachowaj razem `Aktualizuj-test.cmd` i `deploy-test.ps1`. Jeśli Windows blokuje pliki pobrane z internetu, po sprawdzeniu źródła repozytorium kliknij plik ZIP prawym przyciskiem, **Właściwości → Odblokuj**, a następnie go rozpakuj. Nie zmieniaj globalnych zasad uruchamiania PowerShell.
3. Przed pierwszym połączeniem zweryfikuj odcisk SHA-256 klucza hosta SFTP z zaufanym połączeniem FileZilla lub pomocą OVH. W WinSCP można odczytać pełny odcisk w **Tabs → Server/protocol Information** (informacje o serwerze i protokole). Nie akceptuj niezgodnego klucza.
4. Program zapamięta nazwę serwera SFTP, login oraz zweryfikowany odcisk serwera w lokalnym katalogu ustawień. Hasło wpisujesz lokalnie w oknie PowerShell, nie jest zapisywane w pliku ani wysyłane do GitHuba.

## Każda aktualizacja
1. Na GitHubie otwórz zakończony pomyślnie przebieg [Actions](https://github.com/cafeflorebydgoszcz/cafe-flore/actions) dla gałęzi `develop`. Pobierz artefakt `flore-test-update` (ZIP; nie trzeba go rozpakowywać).
2. Kliknij dwukrotnie `Aktualizuj-test.cmd`. Wybierz pobraną paczkę. Przejrzyj identyfikator commita i potwierdź wpisując `TEST`.
3. Wpisz lokalnie hasło SFTP. Aktualizator sprawdzi odcisk i zdalne katalogi, zrobi lokalną kopię istniejących plików, prześle zatwierdzone pliki i porówna SHA-256 każdego przesłanego pliku. Odśwież witrynę testową i sprawdź zachowanie.

## Ograniczenia bezpieczeństwa
- Aktualizator nie wykonuje zawartości ZIP. Przesyła wyłącznie jawnie dozwolone pliki, w tym zbudowane zasoby i źródła PHP. Weryfikuje nazwy i strukturę, odrzuca zagnieżdżone katalogi oraz dowiązania. Używaj tylko paczek z własnego, sprawdzonego repozytorium i właściwego commita.
- Nie jest to automatyczne wdrożenie z chmury. Konto SFTP hostingu nadal ma szerokie uprawnienia, dlatego nie wpisuj jego hasła do GitHub Secrets. W tym narzędziu akceptowane są wyłącznie serwery SFTP hostingu OVH, a katalog docelowy zawsze kończy się `cafe-flore-test`. Nie wdrażaj programu na produkcję tym skryptem.
- Nie aktualizuje `private/config.php`, instalatora w `public/setup.php`, bazy danych ani plików produkcyjnych; nie usuwa plików serwera.
- Jeśli transfer zostanie przerwany po rozpoczęciu przesyłania, aktualizacja może być częściowa. Skrypt zatrzyma się, pokaże lokalizację kopii plików. Nie ponawiaj wdrożenia w ciemno; sprawdź komunikat. Archiwum kopii nie zawiera bazy ani konfiguracji. Pliki, których wcześniej nie było, pozostaną na serwerze po ręcznym przywróceniu kopii.
- Jeśli zmiana wymaga nowych podkatalogów, zmian schematu bazy lub nowych typów plików, najpierw ustal osobny plan. Aktualizator jest celowo ograniczony do obecnej struktury aplikacji.
