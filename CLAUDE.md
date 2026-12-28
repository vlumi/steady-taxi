# Project notes

Steady Taxi is a hobby sandbox: simulated Autoware taxis driving to clicked points on a map in the browser. Read README.md and PLAN.md first; PLAN.md has the steps, what is already known to work, and the open questions.

## Rules

- The project is its own thing: no names, characters, art, music, levels or look borrowed from any existing game.
- The repository is public-minded and neutral: no employer, client or company names, and nothing about why it was started.
- Commit only when asked.
- Anything sent upstream to Autoware follows its AI contribution policy: AI use is disclosed in the author's own words with a statement of how it was verified, the author reviews everything before it is posted, and nothing is signed as AI. Do not open upstream issues or pull requests without being asked.
- Do not spoof a browser user agent or work around access checks when fetching documentation.
- Verify by running: a step is done when it has been seen working, not when the code is written.

## Environment

- Apple silicon Mac, Docker Desktop, 16 cores, 48 GB.
- Node.js is at /Users/vlumi/.nvm/versions/node/v26.8.1/bin and is not on PATH.
- An Autoware checkout is at /Users/vlumi/src/vlumi/autoware; maps are in ~/autoware_data/maps.
- The Autoware image is large and a car takes a while to start; start containers in the background and wait for readiness instead of sleeping for a fixed time.

## Preferences

- Web app in TypeScript: Node back end, React front end with Vite, tests with Vitest beside the code.
- Structured logs, settings from the environment, small modules.
- Check current Autoware documentation for the AD API and the simulator's interfaces before relying on memory; they change between releases.
