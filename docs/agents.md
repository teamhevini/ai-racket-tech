# The agents that watch 10IS

| Agent | When | What you get |
|---|---|---|
| **Watchman** | Every day, 7:30am | Is the site up, are emails going out, did anything stop? |
| **Analyst** | Mondays, 7:45am | What changed, what's too small to mean anything, and one thing to do this week |
| **Alarm** | Meant to be every 3 hours. GitHub skips some: 11 hours apart on its first night | Nothing, unless something is broken. Then GitHub emails you |
| **Ads Assistant** | Not built | Plan in `docs/ads-assistant-plan.md` |

The Watchman and Analyst are Claude cloud tasks, so they run with your Mac off. The Alarm runs on GitHub. It uses
neither Claude nor our own email, so it can still reach you when one of them is down.

**The Watchman reports every day, even when all is well. No report by 8am means the Watchman broke.**
Alerts only reach a phone signed in to the Claude account that owns the tasks, so check that first.

## Who decides what

| They do this alone | They need your yes | They never do this |
|---|---|---|
| Open the site and read counts | Put anything live | Spend money or raise a limit |
| Read the code and the status log | Email, message or post to anyone | See names, emails, passwords or payment details |
| Write you a report | Change the app, a price or a setting | Delete data |
| Say what they think went wrong | Turn a new agent on | Change their own permissions or schedule |

**What enforces this, and what doesn't**
- **Enforced:** the token opens one page, and that page holds only times, counts and yes/no. It can't change anything.
  The cloud environment can reach only 10is.app and the package and code sites Claude allows by default. With no
  connectors, the agents have no email, ads or store account to use.
- **Only a rule in the prompt:** "don't push code". The cloud tasks can push a `claude/…` branch to GitHub. They
  can't put it live as long as `main` needs your merge, so never give them a way around that.

## Turning them on (about 15 minutes, once)

Do this after the pull request is live.

1. **Make a token.** Run `openssl rand -hex 32` in Terminal and keep the result for steps 2, 3 and 4. Don't paste it
   into a chat.
2. **Railway:** open the 10IS service, then Variables. Add `OPS_READ_TOKEN` (the token) and `OPS_EMAIL_CHECK` = `1`.
   The second one emails contact@hevini.com on days when no other email went out, so a quiet day can't hide a broken one.
3. **GitHub:** in the repository, open Settings, then Secrets and variables, then Actions. Add a secret
   `OPS_READ_TOKEN` (the token) and a variable `WATCHMAN_ON` = `true`.
4. **Claude:** connect GitHub at claude.ai/connect-github. At claude.ai/code, add an environment called "10IS agents":
   - Network access: Limited. Allowed domains: `10is.app`.
   - Network secret: the token, for `10is.app`, sent as `Authorization: Bearer <token>`. Use a network secret, not an
     environment variable, so the agents never see it.
5. **Make the two tasks** from `agents/tasks/watchman.md` and `agents/tasks/analyst.md`, or ask Claude to. Remove every
   connector: Claude adds all of yours unless you do.
6. **Fire drill:** in GitHub, open Actions, then Watchman alarm, then Run workflow, and tick the drill box. An email from
   GitHub should arrive within a few minutes. If it doesn't, turn on email for failed workflows in your GitHub
   notification settings and run the drill again. Until a drill has reached you, assume the alarm doesn't work.

## Turning them off

- **Watchman and Analyst:** switch the task off at claude.ai/code/routines.
- **Alarm:** set `WATCHMAN_ON` to `false`.
- **All of them at once:** delete `OPS_READ_TOKEN` on Railway. They lose the numbers and say so.

## What they can't see

- Whether an email landed in spam, or how it looked. "Emails work" means Resend accepted it.
- Whether the AI's answers are good, or whether paying works from start to finish.
- Anything on hevini.com.
- Why a player did something. For that, ask players.

## For developers

- `GET /api/ops/status` (`server/ops/status.ts`): counts only. `tests/ops.test.ts` fails if a name, email or id gets in.
- `agents/watchman.mjs` and `agents/analyst.mjs`: plain Node with no packages. `judge()` holds every rule.
- To try them on a local server: `OPS_BASE_URL=http://localhost:5021 OPS_READ_TOKEN=… node agents/watchman.mjs`.
- Exit codes: 0 fine or worth a look, 1 broken, 3 couldn't check. The Alarm fails on 1 and 3.
