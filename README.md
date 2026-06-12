# WARHAWK-FF

Ett Warhawk-inspirerat multiplayer-luftstridsspel i webbläsaren: arkadflyg med
hoverläge, kulspruta, målsökande robotar och deathmatch över en procedurgenererad ö.
Byggt med Three.js på klienten och en auktoritativ Node.js/WebSocket-server.

## Kom igång

```bash
npm install
npm start
```

Öppna sedan <http://localhost:8080> i webbläsaren. Öppna flera flikar — eller låt
kompisar på samma nätverk surfa till din IP-adress — för att spela mot varandra.
Tre AI-botar (Talon, Viper, Raven) är alltid med i striden.

Porten kan ändras med miljövariabeln `PORT`.

## Styrning

| Kontroll | Funktion |
| --- | --- |
| Mus | Styra / sikta (klicka för muslås) |
| Vänster musknapp | Kulspruta |
| Höger musknapp / `E` | Målsökande robot (håll siktet på en fiende för låsning) |
| `W` / `S` | Gas (flygläge) · framåt/bakåt (hoverläge) |
| `A` / `D` | Roll (flygläge) · sidled (hoverläge) |
| `F` | Växla mellan flygläge och hoverläge |
| Blanksteg / `C` | Stiga / sjunka i hoverläge |
| Skift | Boost |
| `Tab` | Poängtavla |

## Spelet

- **Deathmatch, alla mot alla.** Poäng per nedskjutning; krascher räknas som självmord.
- **Två flyglägen** precis som i Warhawk: snabbt flygläge för dogfights och
  hoverläge för att sväva, strafa och sikta fritt.
- **Kulspruta** för närstrid och **målsökande robotar** med låsning (cirka en
  sekunds sikte på målet) och omladdningstid.
- **Spawnskydd** i tre sekunder efter varje ny start (du blinkar och kan inte skadas).
- Radarn längst ner till höger visar fiender relativt din kurs.

## Arkitektur

```
shared/world.js   Terräng, konstanter och matematik som delas av server och klient
server/index.js   Statisk filserver + WebSocket; äger skott, skador, poäng och botar
public/           Three.js-klient (flygmodell, rendering, HUD, ljud)
scripts/smoke.js  Headless rökttest av nätverksprotokollet
```

Klienterna simulerar sin egen flygning och skickar position ~20 ggr/s; servern
simulerar allt som gör skada (kulor, robotar, splash) i 30 Hz och skickar
snapshots i 15 Hz som klienterna interpolerar.

## Test

```bash
npm start &      # starta servern
npm run smoke    # två headless-klienter ansluter, skjuter och verifierar protokollet
```
