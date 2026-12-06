# FestBest

Local-first browser port of the existing FestNest festival planning project, based on [Fest](https://github.com/Ashleyrfj2/Fest) revision 55a2c4fc5c8354168cf308e3aa08ded020bedd3d.

## Run

Requires Node.js 22.13 or later with built-in node:sqlite (Node 22.21 recommended). No npm installation is necessary.

    npm start

Open http://127.0.0.1:4173 in a local browser. Run npm test for the automated tests.

The server binds to loopback only. There is no authentication, remote service, Docker, cloud account, or external API. Do not expose this application to a network: anyone with access to the local server can edit the plans. SQLite stores data under the ignored data directory. Back up that directory with the server stopped.

## Features

- Multiple trips and trip members represented as local planner labels, not accounts
- Packing checklist and shared supply tracking
- Campsite dimensions and coordinate-based placement preview with boundary and overlap checks
- Lineup and schedule conflict detection
- Group expense splitting and settlement calculations
- Meal planning, travel plans, and general safety notes
- Activity history and local JSON export

This is a browser port, not an exact clone of the Expo UI. It does not provide live multi-device synchronization, actual user accounts, remote maps, image sharing, or the original authentication and authorization system. Use fictional sample labels; do not store sensitive medical or identifying data. The application does not preload any personal data.

Source feature concepts and budget/grid calculations derive from the existing Fest project. AI-agent instructions, thesis-demo tooling, Supabase configuration, operational fixtures, and original git history are not included. The source was adapted with AI assistance; no claim of third-party project eligibility is made.

The destination repository includes an MIT LICENSE file. The rights holder should confirm that the license covers the adapted source. No third-party source libraries are bundled.
