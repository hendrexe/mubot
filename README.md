# Maynooth Marshal Bot

A modular, multi-purpose Discord bot built with **discord.js v14** and **TypeScript** built for MU E-Sports Society.

- **Temp voice channels** – admins designate a _target_ channel; joining it creates a personal
  channel and moves you in. The creator controls (only) that channel. It is deleted when empty.
- **ChallengerMode** – post tournament standings, and automatically announce a team's finished
  matches in a Discord channel.
- **AI** – allowlisted users can ask Bot-Hosting AI using the configured default or a recommended model.
- **Config-first** – every base setting lives in one typed file: [`src/config/bot.config.ts`](src/config/bot.config.ts).
- **Production-minded** – SQLite persistence with migrations, crash-safe startup reconciliation,
  structured logging, validated env, graceful shutdown, tests, CI, Docker.

## Quick start

```bash
npm install
npm run invite              # prints an invite link with exactly the permissions needed
npm run commands:deploy     # registers slash commands (set DEV_GUILD_ID for instant updates)
npm run dev                 # start with hot reload
```

Create a `.env` file in the project root with the required credentials:

```dotenv
DISCORD_TOKEN=your-discord-bot-token
DISCORD_CLIENT_ID=your-discord-application-id
CHALLENGERMODE_REFRESH_KEY=your-approved-refresh-key
```

Requires Node.js ≥ 22 (a `better-sqlite3` requirement). No privileged intents are needed (only `Guilds` and `GuildVoiceStates`).

### Required bot permissions

| Permission                 | Why                                                                            |
| -------------------------- | ------------------------------------------------------------------------------ |
| Manage Channels            | create / rename / delete temporary channels                                    |
| Move Members               | move the user into their new channel                                           |
| Manage Roles               | Discord requires it to edit permission overwrites (lock, hide, permit, reject) |
| View Channel, Connect      | see and move people into the channels it creates                               |
| Send Messages, Embed Links | welcome / ownership messages in the voice channel's text chat _(optional)_     |

`/tempvc setup` checks these and tells you exactly what is missing.

## Using temporary voice channels

**Admins** (anyone with _Manage Channels_ – configurable) :

| Command                                                                     | What it does                                                        |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `/tempvc setup [channel] [category] [name-template] [user-limit] [bitrate]` | Designate a target. Omit `channel` and the bot creates one for you. |
| `/tempvc edit channel:… [reset] [options…]`                                 | Change a target's settings (`reset` clears overrides first).        |
| `/tempvc remove channel:…`                                                  | Stop using a channel as a target (it is not deleted).               |
| `/tempvc list`                                                              | Show targets, their settings and how many temp channels are live.   |

Name templates support `{displayName}` and `{username}`, e.g. `🎮 {displayName}'s lounge`.

**Channel owners** – `/voice …` only ever affects the temp channel you are _currently in_ and _own_:

`name` · `limit` · `bitrate` · `lock` / `unlock` · `hide` / `unhide` · `permit` · `reject` ·
`kick` · `reset-user` · `transfer` · `claim` · `info`

When the owner leaves while others stay, ownership **transfers** automatically (or the channel
becomes **unclaimed** – see `ownerLeaveBehavior`). Anyone inside can then `/voice claim` it.

## Using ChallengerMode

Needs a refresh key from an approved application in the
[Challengermode developer portal](https://www.challengermode.com/developers/applications), set as
`CHALLENGERMODE_REFRESH_KEY`. The bot exchanges it for short-lived access tokens automatically.
Tournament and team options accept a Challengermode link or a plain ID; `team` also accepts a name.
All commands require _Manage Server_ except where noted.

| Command                                               | What it does                                                                         |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `/challengermode watch-team tournament team channel`  | Automatically post the team's finished matches in `channel`.                         |
| `/challengermode list-watches`                        | List watched teams in this server (with their IDs).                                  |
| `/challengermode unwatch-team id`                     | Stop a watch.                                                                        |
| `/challengermode last-result tournament team [count]` | Post the team's latest finished match(es) (1–5) in the current channel, right now.   |
| `/challengermode setup-results tournament-id channel` | Choose the channel for a tournament's final standings.                               |
| `/challengermode post-results tournament-id`          | Post the standings currently available for the tournament to its configured channel. |

Example:

```
/challengermode watch-team tournament: https://www.challengermode.com/s/IrelandCollegiate/tournaments/70af0d1c-6f7a-423c-35ba-08df10190155 team: https://www.challengermode.com/teams/93770454-0174-4444-5658-08df1e6a7107 channel: #match-results
```

Watches are checked immediately at startup and then every `CHALLENGERMODE_POLL_INTERVAL_MINUTES`
(default `360`, i.e. 6 hours). Set that optional variable in `.env` to a positive number of minutes.
Matches already finished when a watch is created are not announced (use `last-result` for those).
A watch is removed automatically once its tournament has ended and all match announcements have
succeeded. The team must already be registered in the tournament.

## Using AI

Enable AI for the deployment in [Bot-Hosting](https://bot-hosting.net/docs/ai/use-ai-in-your-bot)
and restart it. Set `AI_ALLOWED_USER_IDS` to a comma-separated list of Discord user IDs; an empty
or missing list denies everyone. Bot-Hosting normally supplies `OPENAI_API_KEY`, `OPENAI_BASE_URL`,
and `BOTHOSTING_AI_MODEL`. If it supplies `BOTHOSTING_AI_API_KEY` and `BOTHOSTING_AI_BASE_URL`
instead, those take precedence. For local configuration, use environment variables such as:

```dotenv
OPENAI_API_KEY=your-bot-hosting-ai-key
OPENAI_BASE_URL=https://bot-hosting.net/api/ai/v1
BOTHOSTING_AI_MODEL=gpt-6-luna
AI_ALLOWED_USER_IDS=123456789012345678,987654321098765432
```

Use `/ai message:<prompt>` for the default model, or `/ai message:<prompt> model:<model>` to
select one of Bot-Hosting's recommended models. Replies are private and show the model, token usage
when available, and timestamp. Long responses include the full text as an attachment. Requests use
the deployment's paid AI tokens; the provider may restrict keys to their own deployment.
Run `npm run commands:deploy` after adding the command. Keep API keys out of source control.

> Don't run two bot instances with the same token (e.g. local + cloud): both would answer commands
> and post matches. Use a separate Discord application for development.

## Configuration

Three layers, from broad to specific:

1. **`.env`** – `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`, and `CHALLENGERMODE_REFRESH_KEY` are required.
   `DEV_GUILD_ID`, `DATABASE_PATH`, `LOG_LEVEL`, and `CHALLENGERMODE_POLL_INTERVAL_MINUTES` are
   optional; the poll interval defaults to 360 minutes. Values are validated on startup.
2. **`src/config/bot.config.ts`** – global defaults and feature flags. Every option is documented
   in [`src/config/types.ts`](src/config/types.ts). Highlights:

   | Option                            | Default                   | Meaning                                                 |
   | --------------------------------- | ------------------------- | ------------------------------------------------------- |
   | `tempVoice.enabled`               | `true`                    | Feature flag (also removes the commands on next deploy) |
   | `tempVoice.adminPermission`       | `ManageChannels`          | Who may run `/tempvc`                                   |
   | `tempVoice.nameTemplate`          | `{displayName}'s Channel` | Default channel name                                    |
   | `tempVoice.userLimit` / `bitrate` | `null`                    | `null` = copy from the target channel                   |
   | `tempVoice.deleteDelayMs`         | `0`                       | Grace period before deleting an empty channel           |
   | `tempVoice.creationCooldownMs`    | `5000`                    | Anti-spam: min. time between creations per user         |
   | `tempVoice.ownerLeaveBehavior`    | `'transfer'`              | `'transfer'` or `'unclaimed'`                           |
   | `tempVoice.blockedWords`          | `[]`                      | Words not allowed in channel names                      |
   | `tempVoice.announcements`         | `true`                    | Welcome / ownership messages in the VC text chat        |

3. **Per target, at runtime** – `/tempvc setup` / `/tempvc edit` override name template, category,
   user limit and bitrate for one target. Anything not overridden falls back to layer 2.

## Project structure

```
src/
├── index.ts                  composition root: builds services, wires events, logs in
├── config/
│   ├── bot.config.ts         ← base settings (edit this)
│   ├── types.ts              typed, documented config shape
│   └── env.ts                zod-validated environment
├── core/                     framework glue: types, logger, errors, event/command registry
├── database/                 SQLite connection + versioned migrations
├── commands/                 slash commands (thin: parse input → call a service → respond)
│   └── tourney.ts            ChallengerMode tournament and team-watch commands
├── events/                   gateway event handlers
├── modules/
│   ├── challengermode/       tournament results + team match watcher
│   │   ├── service.ts        API auth (refresh key), queries, watch logic
│   │   ├── watcher.ts        polling loop + match announcement embeds
│   │   └── repository.ts     persistence port + SQLite implementation
│   └── tempVoice/            ← the feature
│       ├── service.ts        lifecycle: create / delete / ownership hand-off / startup sweep
│       ├── controls.ts       owner actions + all authorisation checks
│       ├── repository.ts     persistence port + SQLite implementation
│       ├── templates.ts      name rendering & sanitising
│       ├── messages.ts       embeds posted in the channel
│       └── permissions.ts    bot permission requirements
├── scripts/                  deploy-commands, invite-url
└── utils/                    respond helpers, rate limiter
tests/                        vitest (unit + lifecycle tests with fake Discord objects)
```

### Adding a new feature

1. Create `src/modules/<feature>/` with a service (business logic) and, if it needs storage, a
   repository + a new entry in `src/database/migrations.ts`.
2. Add its settings to `config/types.ts` and `config/bot.config.ts` (including an `enabled` flag).
3. Add slash commands in `src/commands/` and register them in `commands/index.ts`.
4. Add event handlers in `src/events/` and list them in `events/index.ts`.
5. Construct the service in `index.ts` and expose it on `AppContext` (`core/types.ts`).
6. Add any new gateway intents to `intents` in `bot.config.ts`; re-run `npm run commands:deploy`.

Throw `UserError` for anything the user should see; everything else is logged and shown as a
generic message.

## Scripts

| Script                                             | Purpose                                   |
| -------------------------------------------------- | ----------------------------------------- |
| `npm run dev`                                      | Run with hot reload (`tsx watch`)         |
| `npm run build` / `npm start`                      | Compile to `dist/` / run the compiled bot |
| `npm run commands:deploy [-- --global \| --clear]` | Register (or clear) slash commands        |
| `npm run invite`                                   | Print the bot invite link                 |
| `npm run lint` · `typecheck` · `test` · `format`   | Quality gates (all run in CI)             |

## Deployment

```bash
docker compose up -d --build     # uses .env, persists the SQLite DB in a volume
```

or `npm ci && npm run build && npm run commands:deploy:prod && npm start` under a process manager.
Commands deployed with `DEV_GUILD_ID` set are guild-scoped; run with `--global` for production, and
`--clear` on the other scope to avoid duplicate commands.

> **Native module note:** `better-sqlite3` ships prebuilt binaries for Linux (glibc + musl), macOS and
> Windows, so the project's `.npmrc` sets `ignore-scripts=true` and no compiler is needed. On an
> unusual platform run `npm rebuild better-sqlite3 --ignore-scripts=false`.

## Behaviour notes & known limitations

- **Lock** denies `@everyone` the _Connect_ permission. If your server grants Connect through
  specific roles on the category, those roles can still join – adjust your category permissions
  accordingly. Lock and hide are about newcomers; use `kick` / `reject` to remove people already inside.
- Temp channels **inherit the permissions of their category**. If the target is not in a category
  (and no `category` is set), new channels get server defaults.
- Discord allows about **2 renames per channel per 10 minutes**; the bot enforces this itself so
  commands never hang on a rate limit.
- Discord caps a category at **50 channels**. If a category is full, creation fails (logged) and the
  user simply stays in the target channel – point `category` at a roomy one.
- If the bot is offline while people leave, the startup **sweep** deletes the now-empty channels and
  repairs ownership.
