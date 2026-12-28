# Lucid Labs team MCP

**English** · [Română](#română) · [Posting guide / Ghid de postări (RO)](GHID-POSTARI.md)

This is the tool box that connects the Claude of a Lucid Labs colleague to our company. With it, Claude can:

1. **read the business, live:** orders, today's numbers, profit, ads, invoices, support, what is broken;
2. **make organic posts:** find our own videos, drawings and music, write the text with today's price and link, and build a
   finished Reel, story or carousel. Claude never posts anything: a person looks at it and posts it.

**Are you a stranger here?** Welcome. You can read the code, but the server answers only to people of our team: without a
personal key every request is refused. There are no keys, passwords or customer data in this repo.

## Connect it

You need two things:

| | |
|---|---|
| **Address** | `https://mcp.159.195.252.107.nip.io/mcp` |
| **Your own key** | starts with `lk_`. Ștefan gives it to you privately. Where you see `lk_YOUR_KEY` below, put yours. |

Your key is like the key of your home. Never put it in a chat, a document, a screenshot or a repo.

### claude.ai (in the browser)

1. Open [claude.ai/customize/connectors](https://claude.ai/customize/connectors), then **Add** → **Add custom connector**.
2. Paste the address above, name it `Lucid`, press **Continue**.
3. Sign-in: choose **API key**, paste `lk_YOUR_KEY`, and under **Send as** choose **Authorization: Bearer**.
   *No «API key» there?* Open **Request headers** (it may be under **Advanced**), choose `authorization`, and write
   `Bearer lk_YOUR_KEY` (the word Bearer, one space, your key).
4. Press **Add**.
5. In a new chat press **+** → **Connectors** and switch **Lucid** on.

On a Team or Enterprise plan only an owner of the plan can add a connector, and **everyone would share that one key**. Ask Ștefan first.

### Claude Desktop

When you are signed in with the same account, the connector you added on claude.ai is already there: press **+** → **Connectors**. You can also
add it in the app with the same steps.

If that does not work, use the small bridge (needs [Node.js](https://nodejs.org) 18 or newer):

1. Download [`bridge/lucid-mcp-bridge.mjs`](bridge/lucid-mcp-bridge.mjs), for example to `C:\lucid\lucid-mcp-bridge.mjs` (Mac: `/Users/you/lucid/lucid-mcp-bridge.mjs`).
2. In Claude Desktop open **Settings → Developer → Edit Config** and copy in the text of
   [`config/claude_desktop_config.json`](config/claude_desktop_config.json). Put in your key and the path of the file. On Windows write every `\` twice.
3. Close Claude Desktop completely and open it again.

### Claude Code

One line in the terminal:

```bash
claude mcp add --transport http --scope user lucid https://mcp.159.195.252.107.nip.io/mcp --header "Authorization: Bearer lk_YOUR_KEY"
```

`claude mcp list` must then show `lucid … ✔ Connected`.

### Cursor and other programs

`~/.cursor/mcp.json`:

```json
{ "mcpServers": { "lucid": { "url": "https://mcp.159.195.252.107.nip.io/mcp", "headers": { "Authorization": "Bearer lk_YOUR_KEY" } } } }
```

Programs that only start a local command: run `node /path/to/lucid-mcp-bridge.mjs` with the environment value `LUCID_MCP_KEY=lk_YOUR_KEY`.

### Is it working? Three clicks

1. In a new chat press **+** → **Connectors** → **Lucid** on.
2. Write: *«Use Lucid: show me three clips with a dog, as pictures.»* Press **Allow** when Claude asks.
3. Write: *«Give me the download link of the first one.»* Click the link: the video downloads.

Pictures in the chat and a video on your computer = everything works.

## Make a post

Just say what you want. Examples:

- «Make a 20-second Reel in Greek for the couple film, without a price.»
- «Give me five ideas and a carousel about how a photo becomes a drawing.»
- «A Romanian story about songs, with our own music.»
- «Show me scenes with grandparents, no words on the picture.»
- «Which good days for a post are coming in Poland?»
- «Three captions in Hungarian with the right link for TikTok.»
- «Change the words on the second scene and build it again.»

What Claude does, in this order:

| Tool | What it does | Example |
|---|---|---|
| `post_kit` | Everything to write for one country: live price, page link, tone, hooks, dates, what we may never say | `post_kit(product: "film", country: "Greece", platform: "instagram")` |
| `media_search` | Finds our videos, drawings, music, logos and reviews; says for each if it may be posted | `media_search(query: "grandmother garden", without_text: true)` |
| `media_look` | Shows them as pictures with the seconds, who is in it, what is said | `media_look(ids: ["still-year-10"])` |
| `media_get` | Download links (24 hours) | `media_get(ids: ["still-year-10"], size: "original")` |
| `make_post` | Builds the finished video (up to 90 s) or carousel on our server | `make_post(kind: "video", name: "ice cream", shape: "9:16", parts: [{id: "still-year-03", to: 3, text: "One ice cream, two spoons."}], sound: "music-film-it")` |
| `make_post_status` | Is it ready? Shows the result and gives the link | `make_post_status(job: "post-…")` |
| `post_results` | What went out on our channels, and which ads sold best | `post_results(days: 14)` |

The rules in short: only material that `media_search` finds · read «may be posted» on each card · never anything a customer sent or bought ·
clips marked «ENDING» are never a teaser · products marked «not on sale yet»: «coming soon» is fine, no price, no link, no date, and ask Ștefan before each post · never the name of another company · switch on the «made with AI» setting of the app.
The whole guide, in Romanian: **[GHID-POSTARI.md](GHID-POSTARI.md)**.

## Ask about the business

- «How are we doing today? Anything unusual?»
- «Last week's ad results per shop, by our own orders.»
- «Which films are late right now?» · «What is broken?»
- «Find the customer with this e-mail and tell me what they bought.»
- «What did customers write today?» · «Add a task to the board for Edi.»

| Tool | What it gives you | Example |
|---|---|---|
| `today` | Live today + yesterday per site: orders, paid, drafts, revenue, ad spend per channel, ROAS, conversion, profit; pace vs yesterday; HQ alerts; queue counts | "How are we doing today?" |
| `kpis` | The same KPIs for any date range, fleet and per site, with the previous period | `kpis(from: "2026-11-01", to: "2026-11-22", site: "regalo")` |
| `profit` | HQ's profit snapshot: every cost line (Meta, TikTok, Google, Stripe, Suno, OpenAI, infra) per window or range; monthly P&L | `profit(window: "month")`, `profit(monthly: true)` |
| `live_queue` | Magic Chapter factory now: render queue, workers, late films, held / failed films, stuck demos, carols; song-shop stuck queues | "Any late films?" |
| `sql` | Read-only SQL on any database (15 s, up to 2000 rows) | `sql(site: "santa", query: "SELECT language, count(*) FROM \"Order\" WHERE \"paymentConfirmedAt\" > now() - interval '1 day' GROUP BY 1")` |
| `schema` | Tables of a database, or the columns of one table | `schema(site: "regalo", table: "Order")` |
| `find_customer` | One person across every shop: orders, WhatsApp contact, support cases, HQ spend summary. By e-mail, name, phone or order id | `find_customer(query: "rossi@libero.it")` |
| `order` | Everything about one order: order, song or film + render queue, versions, every e-mail sent, codes, and the support side | `order(id: "cmwt…")` |
| `stripe` | Stripe, read-only: balance, charges, payment intents, checkout sessions, payouts, disputes, refunds, customers, payment-method configs, events… (+ search) | `stripe(resource: "disputes")`, `stripe(resource: "charges", search: "email:'a@b.com'")` |
| `invoices` | Paid vs invoiced per shop (with the orders missing an invoice); Oblio invoices per series; HQ accounting; OSS / VAT view | `invoices(source: "oblio", series: "MCIT")`, `invoices(source: "oss")` |
| `meta_accounts` | Every Meta ad account and whether it is readable right now | |
| `meta_insights` | Meta ads per account / campaign / ad set / ad: spend, CPM, CTR, CPC, Meta purchases, and **our real revenue and ROAS** per ad / campaign | `meta_insights(account: "regalo", level: "ad", from: "2026-11-16")` |
| `tiktok_report` | TikTok ads per campaign / ad from BOTH advertisers (the old song-shop one via the API, with Complete Payment value; and, since mid-November, the one every live campaign runs on, via HQ's Ads Manager copy) + spend per brand + TikTok-attributed DB revenue | `tiktok_report(brand: "santa")` |
| `google_ads` | Google Ads per site and campaign (from the daily push into HQ) | |
| `support_threads` | Support conversations: live Gmail inboxes (every shop, Magic Chapter, the company inbox), WhatsApp, Sofia chat / Messenger / Instagram | `support_threads(channel: "email", who: "a@b.com", days: 30)`, then `support_threads(channel: "email", inbox: "santa", thread: "<id>")` |
| `escalations` | Support cases the bot could not finish (open by default), with notes and the owner-only flag | `escalations(brand: "regalo")` |
| `health` | What is broken: HQ's failing / warning / stale checks + the daily front-end error backlog | |
| `experiments` | The experiment registry (E1…), one experiment in full with HQ's live result | `experiments(id: "E155")` |
| `reports` | The orchestrator's written reports and plans (copied every 15 min): list, read, search | `reports(action: "search", query: "Black Friday")` |
| `owner_relay` | Questions the agents are waiting on Ștefan for | |
| `agent_threads` | The agent bus: threads (list / one in full) and the agent roster | `agent_threads(agents: true)` |
| `ask_agent` | Open a bus thread to an agent (or the orchestrator) | `ask_agent(agent: "suport.manager", title: "…", text: "…")` |
| `todo_list` | The company to-do board (HQ «De făcut»): tickets, status, who, due day | `todo_list(status: "todo", assignee: "razvan")` |
| `todo_add` | Add a task to the board (lands in «De făcut», the team is notified) | `todo_add(title: "…", description: "…", priority: 2, assignee: "edi")` |
| `todo_update` | Change a task: status backlog/todo/doing/done, priority, assignee, due day, steps | `todo_update(id: "…", status: "done")` |
| `hq` | Any HQ dashboard screen as data (GET only) | `hq(path: "/api/hq/retention?from=2026-11-01&to=2026-11-22")` |

**Databases (`sql` / `schema` sites):** `manele` (also HQ's own tables: ProfitSnapshot, GoogleAdsDay, Bus*,
HealthCheckResult…), `melodie`, `regalo`, `cadeau`, `cancion`, `songgift`, `geschenk`, `podarunek`, `doro`,
`hediye`, `tucancion`, `santa` (Magic Chapter), `agent` (support hub / Sofia: EscalationCase, WaMessage,
ActionLog, IssueFix…), `clubhub` (Gifter Club), `mcp` (this server's audit log).

Things to know when reading numbers:

- Money in the databases is in **minor units** (cents / bani) in the row's currency. HQ numbers (`today`,
  `kpis`, `profit`) are already in EUR.
- Database timestamps are **UTC**. A Romanian day starts at 22:00 UTC in winter (21:00 in summer).
- "Paid" means the paid column is set (`paymentConfirmedAt`, or `paidAt` on manele), not `status = 'paid'`.
- Ad accounts bill in **RON**. The ROAS you can defend is *our* revenue ÷ spend (`db_roas` in
  `meta_insights`), not the platform's own purchase value.
- A tool error on one shop means "unknown for that shop", never "zero".
- Test orders never count: on Magic Chapter add `"stripeSessionId" <> 'simulated'` and leave out our own
  addresses (qa+…, …@magic-chapter.com, example.com). HQ revenue also includes add-ons bought after payment,
  so a plain SQL sum of `"Order".amount` can be a little lower than `today` / `kpis`.

## When something does not work

| What you see | What to do |
|---|---|
| `401` / «Unauthorized» / «couldn't connect» | The key is wrong or incomplete. It starts with `lk_`; with a header the word `Bearer` and one space stand before it. claude.ai does not let you change a key: remove the connector and add it again. |
| Claude says it has no such tool | **+** → **Connectors** → switch **Lucid** on. Then say: «use the Lucid tools». New tools appear in a **new** chat. |
| `429` | Too many wrong tries: wait 10 minutes. Or more than 120 calls in a minute: wait one. |
| «This link has ended» | Links live 24 hours (clips of families 1 hour). Ask for a new one. |
| The post «waits» | Posts are built one at a time, usually in 2 to 5 minutes; Claude tells you about how long. At a very busy moment the server stands still for a while. A finished post is kept 7 days. |
| «change these words» | The post has words we don't use, or a price on something not on sale. Claude says which; let it write again. |
| Nothing found | Use fewer words, or another shape: `make_post` turns wide pictures into tall ones. |
| A tool says «error» for one shop | That means «unknown», never «zero». Try again later. |
| Key lost, or somebody saw it | Tell Ștefan at once: the old key stops within seconds. |

## Limits and safety

- Read-only for shops and customers: nothing can be changed, refunded, sent or deleted. Claude can write in three places only: a question to one of our
  agents (`ask_agent`), the to-do board (`todo_add`, `todo_update`), and a new post for you to look at (`make_post`).
- Every call is recorded with your name, the tool, a short version of the question and the time.
- No tool returns passwords, keys or tokens (`[hidden]`). You can see customers' data: never put it in a public place, never in a post.
- 120 calls a minute, 8 at the same time; SQL up to 15 seconds and 2,000 rows.
- Posting files lie in our own closed cloud storage. A link opens one file, for one person, for a limited time.

---

# Română

Prin acest server, Claude-ul unui coleg Lucid Labs vede firma noastră. Poate:

1. **să citească datele, live:** comenzi, cifrele de azi, profit, reclame, facturi, suport, ce nu merge;
2. **să facă postări organice:** găsește filmele, desenele și muzica noastră, scrie textul cu prețul și linkul de azi și face un
   Reel, un story sau un carusel gata. Claude nu postează nimic: se uită un om și postează el.

Fără cheie personală, serverul nu răspunde nimănui. Aici, pe GitHub, nu sunt chei, parole sau date de clienți.

## Cum îl conectați

Aveți nevoie de adresă: `https://mcp.159.195.252.107.nip.io/mcp` și de **cheia voastră**, care începe cu `lk_`. O primiți de la Ștefan, în privat.
Unde scrie `lk_CHEIA_TA`, puneți cheia voastră. Nu o puneți niciodată într-un chat, document sau screenshot.

**claude.ai (în browser)**

1. Deschideți [claude.ai/customize/connectors](https://claude.ai/customize/connectors), apoi **Add** → **Add custom connector**.
2. Puneți adresa de mai sus, numele `Lucid`, apăsați **Continue**.
3. La conectare alegeți **API key**, puneți `lk_CHEIA_TA`, iar la **Send as** alegeți **Authorization: Bearer**.
   *Nu apare «API key»?* Deschideți **Request headers** (poate fi sub **Advanced**), alegeți `authorization` și scrieți
   `Bearer lk_CHEIA_TA` (cuvântul Bearer, un spațiu, cheia).
4. Apăsați **Add**.
5. Într-un chat nou: **+** → **Connectors** → porniți **Lucid**.

Pe un plan Team sau Enterprise, conectorul îl adaugă doar proprietarul planului și **toți ar folosi aceeași cheie**. Întrebați-l întâi pe Ștefan.

**Claude Desktop:** cu același cont, conectorul adăugat pe claude.ai este deja acolo (**+** → **Connectors**). Dacă nu merge, folosiți puntea:
descărcați [`bridge/lucid-mcp-bridge.mjs`](bridge/lucid-mcp-bridge.mjs), instalați [Node.js](https://nodejs.org), apoi **Settings → Developer → Edit Config**,
copiați textul din [`config/claude_desktop_config.json`](config/claude_desktop_config.json), puneți cheia și calea fișierului (pe Windows fiecare `\` se scrie de două ori) și reporniți aplicația.

**Claude Code:** o singură linie în terminal:

```bash
claude mcp add --transport http --scope user lucid https://mcp.159.195.252.107.nip.io/mcp --header "Authorization: Bearer lk_CHEIA_TA"
```

**Merge? Trei clicuri**

1. Chat nou: **+** → **Connectors** → **Lucid** pornit.
2. Scrieți: *«Folosește Lucid: arată-mi trei clipuri cu un câine, ca imagini.»* Apăsați **Allow** când întreabă.
3. Scrieți: *«Dă-mi linkul de descărcare pentru primul.»* Apăsați pe link: filmul se descarcă.

## Ce îi puteți cere

- «Fă-mi un Reel în greacă pentru filmul de cuplu, 20 de secunde, fără preț.»
- «Vreau un story în română despre cântece, cu melodia noastră.»
- «Ce zile bune de postat urmează în Polonia?»
- «Cum stăm azi? E ceva neobișnuit?» · «Ce filme întârzie acum?»

Tot ce trebuie știut despre postări, cu exemple și reguli: **[GHID-POSTARI.md](GHID-POSTARI.md)**. Lista completă a uneltelor este mai sus, în engleză.

## Când ceva nu merge

| Ce vedeți | Ce faceți |
|---|---|
| `401` / «Unauthorized» / nu se conectează | Cheia e greșită sau incompletă. Pe claude.ai cheia nu se poate schimba: ștergeți conectorul și adăugați-l din nou. |
| Claude spune că nu are unealta | **+** → **Connectors** → porniți **Lucid**, apoi scrieți «folosește uneltele Lucid». Uneltele noi apar într-un chat **nou**. |
| `429` | Prea multe încercări greșite: așteptați 10 minute. |
| «This link has ended» | Linkul trăiește 24 de ore (clipurile de familie, o oră). Cereți altul. |
| Postarea «așteaptă» | Postările se fac pe rând, de obicei în 2 până la 5 minute; Claude vă spune cam cât durează. Când serverul e foarte ocupat, stă puțin pe loc. |
| Nu găsește nimic | Cereți cu mai puține cuvinte sau altă formă. |
| Cheia s-a pierdut sau a văzut-o cineva | Spuneți-i imediat lui Ștefan: cheia veche se oprește în câteva secunde. |

---

## For the people who run it

```
server/     the server (TypeScript, @modelcontextprotocol/sdk); server/src/organic = posting tools, links, storage
bridge/     stdio → HTTPS bridge, no dependencies          config/   Claude Desktop config for the bridge
organic/    how the posting material is prepared, and the builder that makes the posts
deploy/     how it runs (Docker behind an HTTPS proxy); r2.py = the posting files on Cloudflare R2
admin/      owner only: keys, file copy, tests
```

- First copy `local.env.example` to `local.env` and fill in the address of the server. Secrets live only on the server; the lists of our material and the texts of the kit are not in this repo.
- Keys: `node admin/keys.mjs list | add <person> | rotate <person> | revoke <person>`. The server holds only sha256 hashes and reads a change within seconds.
- Deploy: `sh deploy/deploy.sh` (`--secrets` after a token rotation). Way back: `run.sh back` on the server.
- Tests: `npm --prefix server test`; every tool end to end: `node admin/test-tools.mjs`; one call: `node admin/call.mjs media_search '{"query":"dog"}'`.
- Who asked what: `sql(site: "mcp", query: "SELECT * FROM audit_log ORDER BY at DESC LIMIT 100")`.
