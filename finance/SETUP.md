# Finance HQ setup

The site works with no secrets. Reminders stay off until you add them.

## 1. Open the site

After this change is on `main`, open:

https://shubhamshrimankar7-alt.github.io/finance/

GitHub Pages for this repository publishes from the `main` branch.

## 2. Backup

1. Open **Settings**.
2. Tap **Backup JSON**.
3. Save the file somewhere safe, such as Google Drive.
4. To restore, use **Restore JSON** and pick that file.

Do this once a month. The home banner reminds you.

## 3. Optional PIN

1. Open **Settings**.
2. Enter at least 4 digits.
3. Tap **Save PIN**.

The PIN stays in this browser. It is only a casual lock.

## 4. Edit reminder dates

1. Open `finance/data/reminders.yaml` on GitHub.
2. Click the pencil icon.
3. Change the day of month, or add a one-time `date: YYYY-MM-DD`.
4. Commit the change.

## 5. Add reminder secrets

These steps use the GitHub website.

1. Open the repository.
2. Click **Settings**.
3. Click **Secrets and variables**, then **Actions**.
4. Click **New repository secret**.
5. Add any of these that you want to use:

| Secret name | What to paste |
| --- | --- |
| `TELEGRAM_BOT_TOKEN` | Token from BotFather |
| `TELEGRAM_CHAT_ID` | Your Telegram chat id |
| `SMTP_HOST` | Mail server, for example `smtp.gmail.com` |
| `SMTP_PORT` | Usually `587` |
| `SMTP_USER` | Mail username |
| `SMTP_PASS` | Mail app password, not your normal password |
| `REMINDER_EMAIL` | Address that should receive the mail |

6. Open **Actions**.
7. Open **Finance HQ reminders**.
8. Click **Run workflow**.

If no secrets are set, the workflow prints that it is skipping and does not fail.

## 6. Telegram bot, if you want it

1. In Telegram, open BotFather.
2. Send `/newbot` and follow the prompts.
3. Copy the token into `TELEGRAM_BOT_TOKEN`.
4. Send a message to your new bot.
5. Open `https://api.telegram.org/bot<token>/getUpdates` in a browser.
6. Copy the chat id into `TELEGRAM_CHAT_ID`.

## 7. If a daily update fails

Open **Data status** in the app. A failed source keeps the last good numbers and shows the old as-of date. The next scheduled run tries again.
