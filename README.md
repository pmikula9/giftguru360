# GiftGuru360

Natural-language gift ideas for phones and laptops. Type who you’re shopping for, and get concrete suggestions with a short reason and approximate price.

## Run locally

```bash
npm install
npm run dev
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000).

## How search works (V1)

1. Your words are parsed for occasion, recipient, budget, and likes.
2. If the request is too generic (e.g. “gift for my mom”), GiftGuru360 asks 2–4 short clarifying prompts first. Answer and search again with richer context.
3. Specific requests return personalized ideas from AI (when `GIFTGURU_AI_API_KEY` is set) or a curated sample catalog.
4. Results show a product photo, why it fits, approximate price, and a **Buy** link when a real product-detail page is known (never a store search URL). Grok invents unique ideas from the shopper’s inputs — there is no fixed catalog allowlist on the AI path. Ideas stay in the list even without a product page; Buy is hidden until a real PDP is known.
5. Each idea has **Find similar** — seeds from that idea’s title, why-it-fits, category, and price band (a Buy URL is not required) and returns same-genre alternatives while excluding the exact same item.
6. When signed in (private Cursor app), open **People** to create profiles for people you buy gifts for, then tap **Save to list** on any idea (including Find similar results) to keep title, photo, buy link, price, and notes on that person’s list.

## People profiles & saved lists

- Sign-in comes from the published app’s Cursor gate — no separate login system.
- Profiles store name, relationship, occasions, interests, and notes.
- Saved gifts are keyed to your Cursor identity (`sub`) and survive reloads via Postgres (`DATABASE_URL` on publish; local PGlite when unset).

## Plug in Grok (xAI)

Gift ideas default to the **xAI Grok** chat completions API (`https://api.x.ai/v1`). Set these server-side secrets (never put them in browser code):

- `GIFTGURU_AI_API_KEY` — your **xAI / Grok** API key (not an OpenAI key). Required to leave sample mode. Create one at [console.x.ai](https://console.x.ai).
- `GIFTGURU_AI_BASE_URL` — optional; defaults to `https://api.x.ai/v1`
- `GIFTGURU_AI_MODEL` — optional; defaults to `grok-4.7`
- `GIFTGURU_AI_REASONING_EFFORT` — optional; defaults to `low` so invent finishes quickly (`medium` / `high` / `xhigh` also accepted)

The call lives in `src/lib/gift-provider.ts`. If the AI call fails or the key is missing, the sample matcher still runs.
