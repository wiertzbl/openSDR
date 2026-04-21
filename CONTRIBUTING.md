# Contributing

Contributions are welcome. Please keep changes focused — one feature or fix per PR.

## Getting started

```bash
git clone <repo>
cd email-deal-screener
npm install
cp .env.example .env   # fill in your keys
npm run auth-setup     # get your Gmail refresh token
npm run dev
```

## Guidelines

- Keep it simple. This is a small, single-purpose service — resist the urge to add abstractions.
- Follow the existing TypeScript style (strict mode, ESM imports with `.js` extensions).
- Test your changes manually with `npm run screen-now` before opening a PR.
- Update `.env.example` if you add new configuration options.

## Adding CRM integrations

The CRM layer is isolated in `src/attio.ts`. To add support for another CRM, create a new file (e.g. `src/hubspot.ts`) implementing the same interface (`findPersonByEmail`, `findDealsByPerson`, `updateDealStage`, `addDealNote`) and wire it in via a `CRM_PROVIDER` env var in `src/screener.ts`.
