# Instrukcja aktualizacji cen Black Friday 2026

> **Jak użyć tego pliku w Antigravity (w piątek rano):**
> Wpisz w terminalu Antigravity np.:
> `Zaktualizuj bieżące ceny zgodnie z aktualizacja-cen.md`
> *(opcjonalnie dopisz nowe produkty, które chcesz dodać do listy)*.

---

## Zadanie dla agenta

1. **Odczytaj aktualną listę produktów** z pliku:
   `products.json`

2. **Sprawdź bieżące ceny (Black Friday 2026) na żywo przez `/browser`** dla każdego produktu z listy o statusie innym niż `"bought"`:
   - Używaj subagenta `browser` (Chrome DevTools), aby odczytywać **realne aktualne ceny na żywo** (z dokładnością do groszy, np. `424.69`) oraz bezpośrednie linki do najtańszej oferty (`bestUrl`) na:
     - **Stronie producenta** (pobieraj cenę wyłącznie z głównej sekcji produktu, nie z menu ani produktów powiązanych)
     - **Ceneo** (`ceneo.pl`)
     - **Allegro** (`allegro.pl`)
     - **Amazon.pl** (`amazon.pl`)
     - **Pepper.pl** (`pepper.pl`) i **gg.deals** (dla gier/software)
   - Uwzględniaj tylko nowe produkty od wiarygodnych sprzedawców (pomijaj outlet/używane oraz akcesoria typu folie/etui, chyba że zaznaczono inaczej w `variant`).
   - Po sprawdzeniu cen zamknij wszystkie otwarte przez siebie karty w przeglądarce (`close_page`).

3. **Zaktualizuj plik `products.json`**:
   - Wpisz aktualne ceny cząstkowe (`prices.ceneo`, `prices.allegro`, `prices.amazon`), najniższą potwierdzoną cenę w `currentPrice` oraz bezpośredni link do niej w `bestUrl`.
   - W `app.js` zaktualizuj również `DEFAULT_PRODUCTS` oraz podbij wartość `SYNC_VERSION` (np. na `"2026-11-27-bf"`), aby strona otwarta bezpośrednio z pliku (`file://`) od razu zsynchronizowała `localStorage`.
   - Zachowaj strukturę JSON każdego elementu:
     ```json
     {
       "id": "unikalny-slug",
       "name": "Nazwa produktu",
       "category": "Kategoria (pojedyncza nazwa)",
       "variant": "Wariant / specyfikacja / uwagi",
       "prices": {
         "ceneo": 455,
         "allegro": 399,
         "amazon": 435
       },
       "targetPrice": 258,
       "currentPrice": 399,
       "bestUrl": "https://...",
       "manufacturerUrl": "https://twinkly.com",
       "pepperQuery": "Twinkly Icicle",
       "imageUrl": "https://...",
       "status": "watching"
     }
     ```
   - Jeśli użytkownik dopisał w prompcie nowe produkty, dodaj je do obu plików, uzupełniając kategorię (jedną nazwę), szacowane średnie ceny z ostatnich 12 miesięcy (`prices.ceneo`, `prices.allegro`, `prices.amazon` lub `avgPrice`), `targetPrice` (domyślnie **minimum 40% zniżki** od średniej rocznej, czyli `round(średnia * 0.6)`) oraz bieżącą `currentPrice`.

4. **Zweryfikuj poprawność plików przed zakończeniem**:
   ```bash
   node --check app.js && python3 -m json.tool products.json > /dev/null
   ```

5. **W odpowiedzi końcowej wypisz krótkie podsumowanie (tabela po polsku)**:
   - Nazwa produktu
   - Średnia z 12 mies. (PLN)
   - Cena obecna (PLN)
   - Różnica względem średniej (`%` i `zł`)
   - Sklep / platforma z najlepszą ofertą (Ceneo / Allegro / Amazon.pl)
