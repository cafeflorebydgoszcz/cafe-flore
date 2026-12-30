# Café Flore — plan rozwoju

**Aktualizacja: 30.12.2026.** Dokument jest żywą listą uzgodnionych kierunków i propozycji. Etapy nie są automatycznym upoważnieniem do wdrażania następnych funkcji. Przed każdym etapem ustalamy zakres i kryteria odbioru z właścicielem.

## Cel
Jedno wygodne narzędzie codziennej pracy zespołu kawiarni: zadania, standardy, przekazanie zmiany i zgłaszanie problemów. Właściciel ma osobny widok zarządczy. System wspiera SOGA (Novitus), nie zastępuje sprzedaży, fiskalizacji, magazynu ani receptur technologicznych, których źródłem jest POS.


## Bieżące priorytety — nie realizować wszystkiego naraz

**Teraz (prace z domu): odbiór podstawowego obiegu zadań na TEST.** Zakończyć rozpoczęte etapy 1–2: widok pracownika, wykonanie wspólnego obowiązku, drugi pracownik widzi aktualny stan, zgłoszenie problemu, widok właściciela, brak dostępu pracownika do administracji. Test na fikcyjnych kontach i zadaniach; wprowadzać wyłącznie poprawki blokujące ten proces. Po odbiorze uzgodnić prostą obsługę dwóch pracowników na jednym POS. Nie rozwijać w tym samym czasie następnych modułów.

**Następna wizyta w kawiarni:** test zintegrowanych powiadomień nad SOGA, przełączania pulpitów i restartu, autostartu i wygody obsługi dotykowej. Bez ingerencji w SOGA i bez zmian systemowych bez odrębnego uzgodnienia.

**Przygotowanie pierwszego wydania:** po akceptacji TEST dopracować cykle, bezpieczną kopię bazy produkcyjnej, aktualizację kodu, sposób przeniesienia uzgodnionych zmian obowiązków i plan cofnięcia. Produkcję wdrożyć wyłącznie po osobnej zgodzie właściciela; zachować aktualne dane pracowników i historię.

**Parking pomysłów (nie są zadaniami na dziś):** 3C komunikaty i potwierdzanie zapoznania się, sugestie świeczek związane z zachodem; opcjonalne przekazanie zmiany (najpierw sprawdzić potrzebę); 4 szkolenia, instrukcje, receptury; 4B HACCP po dostarczeniu dokumentacji; 5 raporty operacyjne; 6/6B współpraca z SOGA, kasa i analizy sprzedaży po audycie bezpieczeństwa. Kontrole lampek są już skonfigurowane na TEST i nie wymagają nowego modułu. Nowe luźne sugestie zapisywać jako pomysły do późniejszego uzgodnienia, nie przerywać nimi aktualnego etapu bez wyraźnej decyzji właściciela.

## Status bazowy — zakończony
- [x] Osobne repozytorium i gałąź `develop`.
- [x] Oddzielna witryna i baza testowa; przeniesione szablony obowiązków, bez kont i historii produkcyjnej.
- [x] CI: budowanie React/TypeScript, testy, kontrola PHP i paczka kodu.
- [x] Lokalny aktualizator SFTP ograniczony do środowiska testowego, kopia nadpisywanych plików, kontrola sum SHA-256; próba przesłania zakończona pomyślnie.
- [x] Zasady pracy w [AGENTS.md](../AGENTS.md).
- [ ] Przed pierwszym wydaniem na produkcję ustalić procedurę kopii bazy, wdrożenia i wycofania zmiany.

## Etap 1 — tryb pracy (pracownik) i panel właściciela
**Priorytet: pierwszy etap funkcjonalny.** Inspiracja: czytelny ekran zmiany na tablecie, ale własny interfejs Café Flore. 
### 1A. Widok pracownika, bez zmian schematu bazy
**Wersja do odbioru na TEST (30.12.2026):** oddzielny plan zmiany, grupy z postępem, checklisty z filtrem i wyszukiwaniem, zachowane pomiary i zgłoszenia. Historia pozostaje wyłącznie w odpowiedzi API właściciela. Nie zmieniono cykli, terminów ani schematu bazy; odznaczenie wykonania przez osobę inną niż autor pozostaje zablokowane. Odbiór wymaga osobnego konta pracownika oraz sprawdzenia na urządzeniu kawiarni.
- [ ] Domyślny prosty ekran po zalogowaniu PIN-em: plan dnia, nazwa użytkownika, zmiana użytkownika.
- [ ] Duże elementy dotykowe i wyraźne grupy: Otwarcie, W trakcie zmiany, Zamknięcie, Tygodniowe/produkcja. Wszystkie istniejące kategorie (w tym przekazanie zmiany, jeśli używana) muszą pozostać dostępne; nie przeklasyfikowujemy automatycznie obowiązków.
- [ ] Kafle lub sekcje z licznikami postępu według faktycznie przypadających dziś zadań, a nie liczby wszystkich szablonów; brak zadań nie jest błędem.
- [ ] Otwarcie grupy prowadzi do prostej checklisty, zachowuje opis, sekcję, obowiązkowość, pomiary, zgłaszanie problemów i istniejące przypisania. Wykonane zadania opcjonalnie można schować, nie usuwać.
- [ ] Historia aktywności, zarządzanie zespołem, edycja cykli i ustawienia dostępne tylko właścicielowi (także na poziomie odpowiedzi API; samo ukrycie elementu nie jest zabezpieczeniem). Nie zmieniać zakresu zadań własnych i wspólnych pracownika.
- [ ] Test UI na tablecie/telefonie/komputerze: duże pola dotykowe, czytelne stany wykonane/do wykonania/problem; brak przewijania zbędnych informacji; wylogowanie.
- [ ] Zachować istniejące uwierzytelnianie, pomiary temperatur i historię wykonania. Nie modyfikować szablonów ani harmonogramów w tym wdrożeniu.
### 1B. Widok właściciela
- [ ] Zachować istniejące funkcje administracyjne podczas prac nad trybem pracy.
- [ ] Uporządkować przegląd pod kątem tego, co wymaga reakcji: zaległe wymagane obowiązki, zgłoszone problemy, stopień wykonania i pomiary. Historia jako osobna zakładka; w razie potrzeby podgląd widoku pracownika bez nadawania mu uprawnień właściciela.
- [ ] Kryterium odbioru: pracownik może dokończyć każdą checklistę, a właściciel nadal zarządzać zadaniami i odczytać historię. Test konta właściciela i osobnego testowego konta pracownika.

**Etap 1B — nowy przegląd właściciela, przygotowany do testów (30.12.2026):** właściciel zaakceptował dalsze prace bez POS. Oddzielny ekran dla wybranej daty: wykonane/razem (wszystkie, także opcjonalne), obowiązkowe po terminie, otwarte problemy i postęp kontroli porządku, filtrowalna lista bez powielania zadań oraz postęp według etapów prowadzący do istniejącej listy zadań. Przeliczenie po terminie używa czasu Warszawy z najnowszej odpowiedzi serwera, nie zegara urządzenia. Obowiązki bez godziny są zaległe dopiero dla wcześniejszych dat; problemy mogą dotyczyć również zadań opcjonalnych. Nie udajemy poprawnej synchronizacji przy nieudanym odczycie ani nie pokazujemy poprzedniego dnia pod nową datą. Historia pozostaje w osobnej zakładce. Bez migracji bazy, zmiany obowiązków, kont czy modułu POS. Dodano testy projekcji panelu i scenariusz dwóch fikcyjnych pracowników z sesjami, wspólnymi obowiązkami, wykonaniem, zgłoszeniem i kontrolą uprawnień na izolowanej bazie CI. Odbiór rzeczywistej wersji TEST: właściciel na laptopie i telefonie, pracownik na osobnym fikcyjnym koncie, porównanie wspólnej listy po zgłoszeniu/wykonaniu. Dalsza funkcja przekazania zmiany wymaga osobnego uzgodnienia.

**Odbiór częściowy 1B (30.12.2026):** właściciel zaktualizował TEST. W przeglądarce sprawdzono prawdziwy panel zalogowanego właściciela na ekranie komputera: liczniki, filtry problemów i zaległości, otwarcie szczegółów zgłoszenia i informacji o autorze, przejście do listy wybranej kategorii oraz zmianę daty. Harmonogram kolejnego dnia pokazuje nowe etapy produkcji i porządku, w tym pięć kontroli o 11/13/15/17/19 oraz brak zaległości dla przyszłego dnia. Nie edytowano zadań (standardowe odczytanie wybranej daty może utworzyć dzienne wystąpienia cykli). Testy CI kompilacji, PHP/MySQL i Windows przeszły (run 52826134880). Pozostają praktyczny odbiór telefonu, osobne konto testowego pracownika, przegląd liczby zadań zamknięcia i obowiązkowych zadań bez godziny, autostart i odbiór zintegrowanego modułu na POS. Nie zmieniono produkcji.

## Etap 2 — pory dnia, kontrola porządku i przypomnienia
**Uzgodnienia 30.12.2026:** kontrola zapasów rano, produkcja w razie potrzeby (wynik „zapas wystarcza” lub „przygotowano”), porządki okresowe rotacyjnie głównie pn.–czw., kontrola porządku co 2 h, potrzebne przekazanie zmiany. Szczegółowy audyt obowiązków i decyzje operacyjne przechowujemy prywatnie, nie w repozytorium.
**2A — przygotowanie do odbioru na TEST:** nowe kategorie Produkcja i Kontrola porządku (bez zmiany schematu), wynik kontroli zapasu zapisany w istniejącej notatce, pięć oddzielnych edytowalnych cykli kontroli porządku (11/13/15/17/19) dodawanych dopiero po zatwierdzeniu przez właściciela. Potwierdzenie od 10 min przed terminem, także kontrolowane w API. Zbiorcze przypomnienia o wymaganych zadaniach z godziną, odroczenie 10 min, lokalny stan urządzenia; opcjonalne ciche powiadomienia Windows podczas pracy aplikacji w tle. Nie jest to Web Push ani gwarancja po zamknięciu przeglądarki. Eksport cykli do prywatnego audytu bez danych kont i historii. Dotychczasowych obowiązków nie zmieniono automatycznie; uporządkowanie po świeżym eksporcie testowym i odbiorze.
- [ ] Zdefiniować z właścicielem godziny i reguły etapów dnia (konfigurowalne, bez założenia stałych godzin).
- [ ] Godzina wykonania, okna czasowe, oznaczenie pilności/po terminie, powiadomienia na otwartym ekranie.
- [ ] Osobna szybka kontrola porządku w ciągu zmiany, niezależna od porządków tygodniowych. Ustalić częstotliwość, zakres i zasadę potwierdzania; żadna z dotychczasowych list nie ginie.
- [ ] Aktualny schemat ma osobne wystąpienie cyklu na dzień; jeśli trzeba wielu kontroli w tym samym dniu, zaprojektować osobny harmonogram lub świadomą migrację. Zachować historię i uniknąć duplikatów po odświeżeniu.
- [ ] Najpierw proste przypomnienia w aplikacji, później ewentualne powiadomienia systemowe za zgodą użytkownika.

**2A — korekta nazewnictwa:** nazwa widoczna dla zespołu „Kontrola porządku” (krótko „Porządek”), bez zmiany identyfikatora technicznego i bez zmian danych. Ustalenie właściciela z 30.12.2026.

**2B — uzgodniony zakres do odbioru na TEST:** porządki gruntowne pn.–czw. z zachowaniem bieżącej higieny, wspólne zadania (również przy dwóch osobach), zakończenie zmiany 20:15. Przypomnienia otwarcia 09:00 i produkcji 09:30 są ustawieniami proponowanymi do odbioru. Plan zmian danych przechowywany prywatnie i dostarczany oddzielnie. Panel właściciela TEST otrzymuje podgląd wersjonowanych zmian cykli, sprawdzenie zgodności bazy oraz transakcyjny zapis od następnego dnia, pięć niezależnych kontroli bez duplikatów, plik cofnięcia (odwracalne zmiany przyszłego harmonogramu, nie usuwanie danych). Zachować historię, pomiary, przypisania, konta i konfigurację. Kolorowe kafle z terminami z rzeczywistych cykli. Odbiór wymaga wykonania importu w TEST oraz sprawdzenia dnia po wejściu reguł w życie. Nie wdrażamy produkcji, autostartu POS ani osobnej funkcji przekazania zmiany w tym wydaniu.

**Odbiór częściowy 30.12.2026:** właściciel poinformował, że aktualizacja i wczytanie planu testowego się udały. Dalsza korekta poszczególnych obowiązków oraz praktyczny test nowych harmonogramów, powiadomień i użytkowania na POS pozostają otwarte.

**Decyzja właściciela — doprecyzowanie (30.12.2026):** nie chodzi o ładowanie na zamknięciu, lecz o kontrolę stanu naładowania oświetlenia stolikowego w trakcie pracy, dwa razy dziennie. Na TEST założono dwa wspólne wymagane cykle dzienne od 31.12.2026 (11:00 i 18:00 jako edytowalne godziny próbne), bez zmian istniejących cykli. Potwierdzono w widoku cyklicznym zapis obu terminów i wzrost liczby cykli z 83 do 85; faktyczna dostawa alertu na POS wymaga próby. Przypomnienia atmosfery sali mają być komunikatami, a nie obowiązkami: jeden 30 minut przed zachodem słońca i drugi później podczas pracy. Proponowana druga pora: 30 minut po zachodzie, tylko jeśli wciąż otwarte. Wyliczać zachód dla lokalizacji kawiarni (Bydgoszcz), na serwerze, ze strefą Europe/Warsaw, bez lokalizacji pracowników, ze sprawdzaniem godzin działania i wyjątków oraz możliwością wyłączenia/korekty. Nie sterować automatycznie urządzeniami ani świecami.

## Etap 3 — użytkowanie przy stanowisku POS
**Uzgodniono:** istniejący komputer Windows z SOGA, ekran dotykowy i drugi pulpit z muzyką oraz zamówieniami; bez osobnego tabletu. Test osobnego okna aplikacji Edge na drugim pulpicie i autostartu przy logowaniu; nie przenosić automatycznie fokusu ani nie ingerować w SOGA. Potwierdzić zachowanie powiadomień na pierwszym pulpicie i po restarcie.
- [ ] Wygodny ekran dotykowy na istniejącym komputerze/tablecie, rozmiary i orientacja dobrane do urządzenia.
- [ ] PWA (instalowalna aplikacja webowa) i opcjonalne uruchamianie po zalogowaniu do Windows. Nie ingerować w uruchamianie SOGA ani sprzedaż.
- [ ] Szybka identyfikacja pracownika PIN-em lub bezpieczne przełączanie kont, brak dostępu do panelu administratora ze wspólnego konta.
- [ ] Tryb bez internetu opracować dopiero po uzgodnieniu potrzeb, z bezpieczną synchronizacją i zarządzaniem konfliktami.

**Odbiór częściowy POS (30.12.2026):** właściciel zainstalował wersję TEST jako aplikację Edge, zaznaczył autostart przy logowaniu, ustawił maksymalizację i włączył powiadomienia na koncie testowym. W próbie powiadomienie staje się widoczne dopiero po przełączeniu na Café Flore; pozostaje widoczne po powrocie do SOGA, nie blokując pracy. Także na tym samym pulpicie występuje opóźnienie. Nie uznajemy powiadomień w tle ani autostartu po restarcie za odebrane. Dodano wyjątek od usypiania witryny w Edge (zgłoszenie właściciela). Ustalić wersję Windows i stan funkcji Godziny ciszy, ponowić próbę podczas pracy w SOGA. Jeżeli nie uzyskamy niezawodności, rozważyć niezależny moduł Windows albo Web Push po uzgodnieniu projektu; bez wymuszenia fokusu, blokowania sprzedaży, sekretów na stanowisku i zmian konfiguracji SOGA. Przetestować opóźnienia, odroczenie, powiadomienia przy przełączeniu pulpitu i po ponownym uruchomieniu, odłączenie sieci i brak duplikatów. Nie aktualizować systemu POS bez osobnej zgody i planu serwisowego.

**Próba natywna POS (30.12.2026):** ustalono Windows 10 Enterprise 2016 LTSB, wersja 1607. Wyjątek Edge od usypiania i próba ustawień Windows nie usunęły problemu. Jednorazowy, odłączony od sieci prototyp banera Windows został sprawdzony przez właściciela: powiadomienie wyświetliło się nad SOGA bez konieczności przełączania na aplikację. Nie jest to jeszcze zintegrowany ani automatycznie uruchamiany moduł; potwierdzić brak zmiany fokusu, czas znikania oraz działanie na dwóch pulpitach. Standardowe wsparcie systemu zakończyło się; przed modułami finansowymi potwierdzić stan aktualizacji i wsparcie dostawcy POS (bez samodzielnej aktualizacji systemu).

### 3B — moduł powiadomień Windows (zatwierdzono 30.12.2026)
- [ ] Pierwsza wersja wyłącznie TEST: niezależny proces z lokalnym zegarem i odpytywaniem ograniczonego, kryptograficznie uwierzytelnionego endpointu HTTPS. Odczyt wyłącznie grup obowiązkowych, wspólnych, rzeczywiście należnych i niewykonanych z dzisiejszego harmonogramu; minimum danych (termin, grupa, liczba). Bez dostępu do raportów, historii pracowników, PIN-ów, finansów, fiskalizacji ani bazy SOGA.
- [ ] Jednorazowe parowanie zatwierdzane przez właściciela; oddzielne od logowania pracownika uprawnienia urządzenia, możliwość unieważnienia, wygasanie/odnowienie, token poza repozytorium i logami, lokalne przechowywanie z ochroną systemową zweryfikowaną dla wersji Windows; żadnych haseł właściciela, bazy i SFTP w module. Jeżeli wymagana migracja, uzyskać oddzielną zgodę z planem kopii i cofnięcia.
- [ ] Cichy, krótki baner nieprzejmujący fokusu i nieblokujący dotyku/sprzedaży, bez automatycznego otwierania okna aplikacji; najpierw sama informacja, odroczenie/powtórzenia i akcje po dodatkowym teście. Stan dostarczenia ograniczony do urządzenia; brak duplikatów po ponownym uruchomieniu, odłączeniu sieci i równoległym działaniu Edge (wyłączyć natywne powiadomienia Edge na tym POS dopiero po potwierdzeniu modułu; pozostawić przypomnienia w aplikacji).
- [ ] Test z syntetycznymi zadaniami, bieżącą datą i zmienionym harmonogramem, zamkniętym/nieaktywnym Edge, dwoma pulpitami, SOGA na ekranie, kontrolą fokusu, odmową dostępu po unieważnieniu tokenu i utratą połączenia. Autostart dopiero po odbiorze, łatwe wyłączenie. Żadnego wdrożenia produkcyjnego bez odrębnej zgody.

**Zakres 3B — pierwsze wydanie do testów:** zatwierdzony przez właściciela. Odrębne parowanie jednorazowe (10 min, jedno urządzenie, klucz ważny do 90 dni z możliwością natychmiastowego cofnięcia), minimalny tylko odczyt grup dzisiejszych wspólnych obowiązków z rzeczywistych wystąpień i efektywnych reguł bez materializacji, blokada domeny i przypisanej bazy TEST, oddzielny plik stanu poza public/ (hash klucza, 0600, atomowy zapis pod blokadą; bez migracji i eksportu). Moduł .NET Framework zabezpiecza lokalny klucz przez DPAPI bieżącego użytkownika; sprawdza aktualny stan co 30 s, rezerwuje dostarczenie jednej grupy na dzień, wyświetla nieaktywny baner 15 s, sam nie klika i nie otwiera okna. Pierwsze uruchomienie może zbiorczo poinformować o wcześniejszych zaległościach. Zapis przed pokazaniem ogranicza duplikaty, ale awaria w tym krótkim oknie może pominąć powiadomienie; nie gwarantujemy dostarczenia. Brak autostartu, natywnego odroczenia i kliknięcia do czasu osobnego odbioru. Odbiór wymaga osobnego testu rzeczywistego TEST i POS; nie aktualizować produkcji.

**Odbiór częściowy 3B (30.12.2026):** automatyczna kontrola budowania interfejsu, PHP i izolowanej bazy MySQL oraz kompilacji i autotestu Windows przeszła pomyślnie (commit `f6b7928e30833d735cc9cae7463aeba6d2d274b7`). Właściciel przesłał ekran laptopa pokazujący zbiorczy zielony baner właściwego modułu TEST nad inną aplikacją. Potwierdzono praktycznie pobranie grup i pokazanie banera na laptopie; pozostają próby nowego, pojedynczego terminu przy zamkniętej przeglądarce, pominięcia wykonanych zadań, braku duplikatów po wznowieniu procesu i faktycznego odbioru zintegrowanego modułu na POS. W kolejnej iteracji uprościć tekst banera zbiorczego i dopracować odraczanie; żadnych zmian produkcji.


**Kolejna próba 3B na laptopie (30.12.2026):** po zamknięciu przeglądarki właściciel zgłosił dwa banery dla dwóch różnych terminów, oba z około dwuminutowym opóźnieniem (czas na banerze względem zegara laptopa). Potwierdza działanie modułu bez otwartej przeglądarki. Właściciel potwierdził, że oba pojawiły się automatycznie, bez ręcznego odpytywania. Próba synchronizacji zegara laptopa zakończyła się błędem; właściciel odłożył tę diagnostykę na później. Porównać zegary i czas ostatniego odczytu serwera przy kolejnej sesji testowej. Interwał odpytywania wynosi 30 s; przyczyna opóźnienia nie jest potwierdzona. Kryterium kolejnej próby: przypomnienie dla nowego terminu w ciągu minuty przy prawidłowych zegarach i sprawnym połączeniu. Nie zmieniać SOGA ani konfiguracji POS; odbiór zintegrowanego modułu na POS nadal otwarty.


**Uzgodniona kolejność pracy bez dostępu do POS:** najpierw testy procesu pracownik–właściciel na TEST, z osobnym kontem fikcyjnego pracownika: wspólna lista, przypisanie wykonania do osoby, widoczność problemów oraz izolacja uprawnień. Następnie zaprojektować przekazanie zmiany (niewykonane obowiązki, braki, usterki, komunikat dla następnej osoby) i uporządkować przegląd właściciela wokół spraw wymagających reakcji. Dopiero po uzgodnieniu zakresu wprowadzić zmiany kodu; jeśli potrzebna migracja, osobny plan kopii i cofnięcia. Na kolejną wizytę w kawiarni pozostaje odbiór zintegrowanego modułu Windows na POS, sprawdzenie przełączania pulpitów i restartu, decyzja o autostarcie i ewentualnych duplikatach powiadomień. Diagnostyka zegara nie blokuje tych prac. HACCP i rozliczenia kasowe pozostają odrębnymi etapami, bez danych produkcyjnych w TEST i repozytorium.

**Wspólne stanowisko i praca równoległa — propozycja do uzgodnienia:** jeden wspólny stan obowiązków, jeden zapis wykonania danej czynności; osobne konta i szybka zmiana aktywnego pracownika po PIN-ie na stanowisku POS. Nie przypisywać wykonania automatycznie do obu osób ani na przemian, nie wymagać deklaracji obecności na podstawie grafiku, nie wprowadzać ciągłego wpisywania PIN-u przy każdym rutynowym zadaniu. Dla sytuacji wymagających pewnej identyfikacji rozważyć odrębne potwierdzenie. Właściciel nie jest przekonany do osobnego przekazywania zmiany: zamiast obowiązkowego formularza rozważyć tylko opcjonalną krótką notatkę dla kolejnego zespołu i już istniejące otwarte problemy/zadania, bez ponownego przepisywania listy albo ograniczania zamknięcia zmiany. Sprawdzić rzeczywiste potrzeby przed implementacją.


### 3C — komunikaty i przypomnienia standardów (koncepcja właściciela)
- [ ] Nowy typ treści, niezależny od obowiązków: tytuł, krótki tekst, aktywność, harmonogram (jednorazowy lub cykliczny, wybrane dni i godziny, osobny wariant związany z zachodem słońca), ważność i opcjonalne potwierdzenie „Przyjęłam do wiadomości”. Właściciel może sam publikować, edytować i wstrzymywać komunikaty w dedykowanym widoku. Żadne komunikaty nie zwiększają liczby zadań, procentu wykonania ani zaległości; nie potwierdzają wykonania czynności.
- [ ] Uzgodnić odbiorców i rejestrowanie potwierdzeń: zwykłe przypomnienie dla wspólnego stanowiska może wymagać jednego potwierdzenia na wystąpienie; w przypadku nowej zasady, z którą każdy ma się zapoznać, osobne potwierdzenie po uwierzytelnieniu danego pracownika (bez automatycznego przypisywania potwierdzenia obu osobom). Zwykłe komunikaty nie powinny zmuszać do wpisywania PIN-u przy każdym alertowaniu. Właściciel widzi tylko rzetelną informację o zakresie potwierdzenia, nie ocenę pracy.
- [ ] Rozdzielić dostarczenie, przyjęcie do wiadomości, wygaśnięcie i wykonanie obowiązku. Baner nad SOGA nie przechwytuje fokusu przy pojawieniu się, nie zasłania sprzedaży na stałe; akcja użytkownika dostępna jawnie (np. przycisk otwierający komunikat w aplikacji albo wydzielony aktywny przycisk). Brak klikania nie może blokować pracy ani powodować lawiny powiadomień. Nie ujawniać prywatnych danych w kanale POS; istniejący ograniczony feed obowiązków zachować zgodny ze starym modułem, nowe komunikaty przewidzieć jako osobno wersjonowany zakres z minimalnymi uprawnieniami.
- [ ] Przed implementacją uzgodnić formę przechowywania harmonogramów i potwierdzeń, ewentualną migrację tylko po zatwierdzeniu kopii i planu cofnięcia. Testy: role, nieuprawniona edycja/potwierdzenie, poprawny czas lokalny i zmiana czasu, godziny/wyjątki otwarcia, zachód późniejszy niż zamknięcie, ponowne uruchomienie, duplikaty, dwa konta na wspólnym komputerze, brak wpływu na statystyki obowiązków, zgodność starszego modułu, widoczność i działanie przycisku nad SOGA. Bez kodu ani zmian schematu na tym etapie.

## Etap 4 — wiedza i szkolenie
- [ ] Standardy przygotowania stanowisk, instrukcje sprzętu, procedury higieny i obsługi gościa.
- [ ] Instrukcje podpięte do obowiązków: krótki tekst, własne zdjęcia, ewentualnie film.
- [ ] Ścieżki wdrożenia nowych członków zespołu; potwierdzanie zapoznania się z instrukcją.
- [ ] Receptury w zakresie instrukcji/standardu serwowania; nie utrzymywać drugiej bazy składników i kosztów już zarządzanej w SOGA.

### 4B — przyszły audyt i cyfrowa dokumentacja GHP/GMP oraz HACCP
**Pomysł właściciela, do uzgodnienia po testach POS (30.12.2026), nie rozpoczęte wdrożenie.** Najpierw prywatny przegląd aktualnej decyzji i protokołów kontroli właściwej stacji sanitarno-epidemiologicznej, księgi i procedur GHP/GMP/HACCP oraz wzorów rejestrów i rzeczywistego przebiegu pracy. Nie umieszczać dokumentów lokalu w publicznym repozytorium.
- [ ] Powiązać każdy wymagany zapis z konkretną procedurą i faktyczną czynnością, ustalić częstotliwości, odpowiedzialność, limity, reakcje na niezgodność, okres przechowywania; potwierdzić je dla lokalu.
- [ ] Tam gdzie wystarczy jedno potwierdzenie, wykorzystać wykonanie obowiązku jako wpis do właściwego rejestru (data, czas, użytkownik, wersja procedury). Pomiary i kontrole przyjąć tylko z rzeczywistego odczytu lub świadomego potwierdzenia po wykonaniu; nie wypełniać za pracowników, nie kopiować wyników z wcześniejszego dnia.
- [ ] Rozważyć karty temperatur, higieny sprzętu i pomieszczeń, dostawy, terminy i oznakowanie produktów, niezgodności i działania korygujące. Automatyzacja importu danych z urządzeń tylko po sprawdzeniu odczytów, identyfikacji i awarii; nie dublować danych SOGA.
- [ ] Zaprojektować osobny widok właściciela „Dokumentacja”, zestawienia PDF/CSV po okresie, historię zmian i korekt, kopię zapasową i kontrolę dostępu. Rozdzielić puste lub nieprawidłowe kontrole od wykonanych; nie deklarować zgodności bez weryfikacji dokumentacji lokalu.
- [ ] Zweryfikować dopuszczalny zakres i formę dokumentacji cyfrowej w odniesieniu do wymagań dla konkretnego lokalu; dopiero po uzgodnieniu wdrożyć moduł na TEST.

## Etap 5 — raporty i organizacja pracy
- [ ] Tygodniowy przegląd wykonania obowiązków, problemy, przekazania zmiany i odczyty temperatur; filtrowanie i eksport dla właściciela.
- [ ] Przypisanie odpowiedzialności według zmiany, stanowiska lub osoby, zgodnie z rzeczywistym trybem kawiarni.
- [ ] Grafik/dyspozycyjność oraz zgłoszenia strat tylko jeśli nie dublują SOGA i po uzgodnieniu priorytetów. Nie wprowadzać automatycznych ocen pracowniczych.

## Etap 6 — współpraca z SOGA
- [ ] Ustalić z dostawcą, które integracje i eksporty są dostępne oraz do czego są potrzebne.
- [ ] Zaczynać od odczytu/eksportu danych, bez zapisu do POS i bez dostępu do baz produkcyjnych POS z publicznego repozytorium.
- [ ] Wybrać tylko funkcjonalności, które rozwiązują konkretne problemy operacyjne. Nie kopiować magazynu, fiskalizacji, sprzedaży ani receptur kosztowych.

### 6B — rozliczenie zamknięcia zmiany i prywatne analizy sprzedaży
**Pomysł właściciela (30.12.2026), do zaprojektowania po odbiorze POS i audycie bezpieczeństwa; nie rozpoczęto implementacji.** SOGA pozostaje źródłem danych o sprzedaży, formach płatności i operacjach kasowych; aplikacja pomaga rozliczyć zmianę, nie zastępuje raportów fiskalnych ani nie zapisuje do SOGA.
- [ ] Sprawdzić dostępne raporty zmiany, eksporty oraz dokumentowane interfejsy odczytu SOGA. Zacząć od przykładowych zanonimizowanych/syntetycznych danych; integrację automatyczną rozważać tylko po sprawdzeniu wersji i uprawnień, bez publicznego udostępniania bazy POS.
- [ ] Rozliczenie: stan początkowy, sprzedaż gotówkowa, wpłaty i wypłaty (w tym zwroty, o ile nie zostały już uwzględnione w sprzedaży netto), stan oczekiwany, fizycznie przeliczona gotówka, różnica, kwota do odłożenia i kwota pozostawiana jako pogotowie kasowe. Ustalić procedurę dla wielu kas, płatności kartą, napiwków, korekt, wydatków i przekazania zmiany; nie liczyć operacji podwójnie. Zapisywać źródło, okres, osobę, czas i korekty; nigdy nie potwierdzać automatycznie faktycznego przeliczenia gotówki.
- [ ] Pracownik ma dostęp wyłącznie do danych potrzebnych do rozliczenia swojej bieżącej zmiany. Panel właściciela: raporty dobowe/miesięczne, wykrywanie różnic, porównanie dni tygodnia, godzin, form płatności, kategorii i produktów, jeśli źródło je udostępnia; bez danych kart płatniczych, identyfikatorów klientów i zbędnych informacji. Analizy trendów i wpływu grafiku w dalszym etapie. Nie powielać magazynu, fiskalizacji ani źródłowych raportów SOGA.
- [ ] Warunek przed przyjęciem realnych kwot: audyt zagrożeń i hostingu, odrębne uprawnienia na serwerze (domyślna odmowa, sprawdzanie każdej operacji i eksportu), oddzielna sesja finansowa właściciela z silnym uwierzytelnianiem i MFA, wygaszanie sesji, ochrona przed próbami dostępu, szyfrowanie transmisji i przechowywania w tym kopii, zarządzanie kluczami oddzielnie od danych i kodu, rejestr dostępu i korekt bez ujawniania kwot w logach technicznych, prywatne eksporty, ograniczenie przechowywania. Ocenić czy współdzielony hosting zapewnia wymagany poziom izolacji i ochrony kluczy; w razie potrzeby wydzielić osobną usługę lub przetwarzanie lokalne.
- [ ] Finanse nie mogą trafiać do GitHuba, paczek aktualizacyjnych, danych TEST, publicznych plików, powiadomień, cache przeglądarki wspólnego POS ani zewnętrznych usług analitycznych bez odrębnej zgody i oceny. Testy na danych sztucznych, test dostępu pracownika/niezalogowanego/nieuprawnionego urządzenia, integralności rozliczenia, odtwarzania kopii i cofania korekt. Wdrożenie dopiero po akceptacji właściciela. Nie gwarantować braku wycieku; minimalizować ryzyko.

## Inspiracje do dalszego audytu
Poniższe projekty to punkty odniesienia, nie zależności aplikacji. Zbadaliśmy ich publiczne opisy/dokumentację, nie pełne implementacje. Nie przenosimy kodu ani zasobów bez weryfikacji licencji i zgodności.
- [MustrHQ/rota](https://github.com/MustrHQ/rota) — oddzielny tabletowy kiosk i panel, PWA, PHP/MySQL na hostingu współdzielonym; przyszły etap 3 lub grafik.
- [HOSPO OPS](https://github.com/Smartcile/heavens-hospo-helper) — role w gastronomii, checklisty, standardowe procedury, szkolenie; inspiracja struktury.
- [Restaurant Shift Checklists (EmDash)](https://plugins.emdashcms.com/plugins/@tenorops.com/restaurant-shift-checklists) — szablony zmian i archiwum, według rejestru licencja MIT; wymaga EmDash, repozytorium źródłowe nie zostało jeszcze zweryfikowane.
- [Vikunja](https://vikunja.io/features/) — powtarzanie, terminy, przypomnienia, podzadania; AGPLv3, odmienny stos technologiczny; wzorce funkcjonalne, bez kopiowania kodu.

## Jak pracujemy
1. Właściciel opisuje problem, akceptuje koncepcję i testy odbioru.
2. Zmiany tylko w gałęzi roboczej; automatyczne testy i próba w środowisku testowym.
3. Po akceptacji osobne, jawnie zatwierdzone wdrożenie produkcyjne.
4. Po ukończeniu pracy aktualizujemy status w tym pliku oraz zapisujemy ważne decyzje. Nie zaznaczamy etapów jako ukończone bez weryfikacji.




