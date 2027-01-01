# OCHWORLD AI: plan

1 Jan 2027. The owner asked to rename the floating button "OCHWORLD AI" and chose to plan a real assistant first, so the name is true. **Nothing here is built or paid for.** Each step needs the owner's yes.

## What people would get

Tapping the button opens a small chat. It can:

1. **Find homes.** "2-bedroom in Jabi under 4 million" shows real cards from our listings, with links.
2. **Explain districts,** using our own scores and saying what they leave out (security, traffic, infrastructure).
3. **Answer how OCHWORLD works,** from the Help Center.
4. **Hand over:** a link to book an inspection on a home, or to WhatsApp for anything else.

It won't book, cancel, pay or change anything, give legal, mortgage or investment advice, say an area is safe, or see private data.

## How it stays honest

- The AI doesn't know our homes. It calls our own search (`findListings`) with the visitor's rights, and the page draws the cards from our database. Prices and links never come from the AI's own words.
- Published homes only, enforced by the database as everywhere else.
- Nothing matches: it says so and suggests a wider search.
- Words in a listing are treated as information, never as instructions to the AI.
- A line under the box: "AI can make mistakes. Check details before you decide."

## Build

- A streaming route, `/api/ai/chat`, on our server. The key stays there (`ANTHROPIC_API_KEY` in Vercel), never in the browser.
- Anthropic's Messages API with its TypeScript package (a new dependency) and three read-only tools: find homes, district facts, help answers. Not their hosted agents: those keep the conversation on their side and bill running time, which a short chat doesn't need.
- Chats aren't stored by us. A migration adds a small table that only counts messages and spending per day, for the limits below.
- Ordinary search keeps working whenever the assistant is off, over its limit or down.

## Cost

Official prices, read 1 Jan 2027 (platform.claude.com pricing page), US dollars per million tokens. One chat is assumed to be 5 questions, 8 calls to the AI, 64,000 tokens in and 4,000 out, with no caching discount. Real use will differ: measure it in step 2. Naira at about 1,330 to the dollar (official rate, late September 2026).

| Model | In / out | One chat | 1,000 chats |
| --- | --- | --- | --- |
| Claude Haiku 5.5 (small) | $0.10 / $0.50 | $0.008 (about N11) | $8 (about N11,000) |
| Claude Sonnet 5.6 (middle) | $2 / $10 | $0.17 (about N225) | $168 (about N223,000) |
| Claude Opus 5.6 (largest) | $4 / $20 | $0.34 (about N450) | $336 (about N447,000) |

Start the test with Haiku. Move up only if it fails our questions. Other companies sell similar services; the design would work with them too.

## Limits

- Monthly limit in Anthropic's Console, set by the owner. Suggested: $20 to start.
- Our own daily limit on the whole site; when it is reached the button goes back to opening the properties list.
- 20 messages a day per visitor and 500 characters a message, to stop abuse.
- One switch for the team to turn it off.

## Before it goes live

- **Enough real homes.** There are 11 live homes, most of them samples. With so few, the assistant would mostly answer "nothing matches". Aim for 30 or more real ones first.
- **Privacy.** What people type would go to Anthropic, outside Nigeria. Sections 7 and 11 of the owner's notice speak of technology providers and transfers abroad in general; his lawyer should confirm that is enough. The chat should ask people not to type phone numbers or IDs.
- **Test questions.** About 50, including Pidgin and misspelt areas, homes we don't have, "is this area safe?", requests for legal advice and attempts to trick it. It must never invent a home or a price.

## Steps

1. Owner opens an Anthropic Console account, adds a little credit, sets the monthly limit, and puts the key in Vercel (never in chat).
2. Build a private test version, seen by the team only. Run the 50 questions and measure the true cost.
3. Show the owner. On his yes, go live with the name "OCHWORLD AI".
4. After two weeks, review cost, and what people asked for that we don't have (counts only).

Until then the button is the smaller "Properties".
