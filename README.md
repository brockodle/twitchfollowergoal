# Twitch Follower Goal Panel

OBS overlay that shows a Twitch channel's current follower count and progress toward a goal.

## Quick usage

1. Install dependencies:
```bash
npm install
```

2. Copy the example env file and add your Twitch app credentials:
```bash
cp .env.example .env
```
Get `TWITCH_CLIENT_ID` and `TWITCH_CLIENT_SECRET` from the [Twitch Developer Console](https://dev.twitch.tv/console/apps). Set `TWITCH_USERNAME` to the channel login.

3. Start the server:
```bash
npm start
```

4. Open [http://localhost:3000](http://localhost:3000). In OBS, add that URL as a Browser Source and size it to the overlay.

5. With the server running, set the current count and goal:
```bash
npm run goal
```

Optional checks:
```bash
node setup-twitch.js
node update-followers.js 47
node new-follow.js
```

## How It Works

- The server reads the follower total from the Twitch API
- `npm run goal` updates the current count and goal used by the overlay
- The widget stretches to the browser source width

## Troubleshooting

- Open the overlay through `http://localhost:3000`, not as a local HTML file
- Confirm the Twitch credentials and `TWITCH_USERNAME` in `.env`
- Check the server logs if the follower count does not load

## Customization

Edit `followgoal.css` to change colors, spacing, and animation.
