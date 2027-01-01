# NYC Rentals

Find a New York apartment building, see who runs it, and contact them without a broker.

**[Open the app: nyc-rentals.laudebugs.me](https://nyc-rentals.laudebugs.me)**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/search-dark.webp">
  <img src="docs/images/search-light.webp" alt="A map of Manhattan with rents and subway lines, beside a list of buildings">
</picture>

Listing sites show homes that are free today. This app starts from the building instead. It covers all 172,630 buildings in the city with three or more homes, whether or not one is listed, so you can plan a move months ahead.

## What you can do

- **Search the map** by address, ZIP code, manager or train line. Filter by rent, bedrooms, size of the owner, and rent-stabilized or city-financed homes.
- **Look into a building.** See who manages it, the walk to each train, nearby rents, city violations and heat complaints, and what to check before you apply.
- **Find affordable homes.** Open lotteries, re-rentals and waiting lists share one page, with filters for household size, income and bedrooms. Each re-rental lists its homes with their rents and income limits.
- **Compare managers** that rent their own homes, with their contacts, income rules, fees and documents.
- **Save buildings,** plan a move-in month, compare up to four, and write to the manager. Your list stays in your browser. There are no accounts.

### A building

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/building-dark.webp">
  <img src="docs/images/building-light.webp" alt="One building chosen on the map, with its tags, its manager, its number of homes and the year it was built">
</picture>

### Affordable homes

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/affordable-dark.webp">
  <img src="docs/images/affordable-light.webp" alt="A list of affordable buildings with their rents, income limits and closing dates, beside a map of the city">
</picture>

### Managers that rent direct

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/managers-dark.webp">
  <img src="docs/images/managers-light.webp" alt="A table of managers by number of buildings, with the application rules of one of them and a map of its buildings">
</picture>

### On a phone

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/phone-dark.webp">
  <img src="docs/images/phone-light.webp" alt="Three phone screens: the map, the page of affordable homes, and the page that explains renting terms">
</picture>

## Where the data comes from

| Data | Source |
|---|---|
| Buildings, owners, violations, complaints and permits | [NYC Open Data](https://opendata.cityofnewyork.us/) |
| Lotteries and re-rentals | [Housing Connect](https://housingconnect.nyc.gov/PublicWeb/) and the city's Housing Development Corporation |
| Rent benchmarks | The US Census, HUD (the federal housing department) and StreetEasy |
| Trains, buses, ferries and bikes | MTA, NYC Ferry and Citi Bike |
| Streets | [OpenStreetMap](https://www.openstreetmap.org/copyright), through Protomaps |
| Listings, contacts and application rules | Managers' own sites and listing sites |

Scheduled jobs refresh part of this each day, and the rest is loaded by hand. City records can be out of date, so confirm anything that matters with the manager.

**Privacy.** For owners and managers, the app shows the contacts of companies only. It never holds an owner's home address. The reasons are in [the decision on data and privacy](docs/decisions/0003-data-scope-and-privacy.md).

## How it is built

One Cloudflare Worker serves the pages, the API and the map. It draws pages with React 19 and TanStack Start, reads data from D1 (Cloudflare's database), and keeps map files in R2 (its file storage). MapLibre draws the map. [The layout guide](docs/agents/layout.md) says what each folder holds.

## Run it on your computer

You need Node.js 22 or later, [pnpm](https://pnpm.io) and Google Chrome for the browser tests.

```sh
git clone https://github.com/laudebugs/nyc-rentals.git
cd nyc-rentals
pnpm install
pnpm dev
```

The app opens with empty tables and no map. [Run the app on real data](docs/agents/commands.md#run-the-app-on-real-data) explains how to fill both.

| Command | What it does |
|---|---|
| `make check` | Types, lint, dead code, repeated code and docs |
| `make test` | Unit tests |
| `make test-browser` | Browser tests in Chrome |
| `make help` | Lists every other command |

## Work on it

Read [AGENTS.md](AGENTS.md) first. It holds the rules for people and for AI coding agents. Work is planned in [docs/plans](docs/plans/README.md), split into [todos](docs/todos/README.md), and merged one pull request at a time. Every merge to `main` goes live on its own.

## Licence

MIT. See [LICENSE](LICENSE).
