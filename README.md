# Iron Meridian · Europa 🚂

Iron Meridian is an online railway board game for 2 to 5 players that runs in the browser. You collect freight cards, claim railway routes between 51 real European cities, complete secret contracts and race your friends for the most points.

The cities and coastlines are real European geography. The route network, map artwork, card designs, sounds and rules were all made for this project.

![Iron Meridian board](docs/screenshot.png)

---

## 1. Setup

You only need **Node.js** version 18 or newer. There are no npm packages to install.

1. Open a terminal (on Windows, press Start and type `cmd`).
2. Type `node -v`. If you see a version number like `v20.x.x`, you're ready.
3. If you don't, install the **LTS** version from https://nodejs.org and then reopen the terminal.

## 2. Running the game

**Easiest:** double-click **`start.bat`** in this folder. It starts the server and opens the game in your browser.

**Or from a terminal:**

```
cd "D:\Ticket to Ride"
node server.js
```

Then open **http://localhost:3000**.

To stop the server, close its window or press `Ctrl + C` in it.

If the server says **port 3000 is already in use**, the game is probably already running in another window. Close that window, or start on another port:

```
set PORT=3001 && node server.js
```

## 3. Demo accounts

| Username | Name   | Password  |
|----------|--------|-----------|
| aisha    | Aisha  | rail1234  |
| ben      | Ben    | rail1234  |
| carlos   | Carlos | rail1234  |
| diya     | Diya   | rail1234  |
| erik     | Erik   | rail1234  |

The login screen has a one-click button for each of these accounts. Players can also click **Sign up** to make their own account.

**Testing alone:** each browser tab keeps its own login. Open 2 to 5 tabs and log in as a different demo player in each one.

## 4. Playing with friends

1. Log in and click **Create room**. Choose the maximum number of players (2 to 5).
2. Share the **4-letter room code** or the **invite link** shown in the room.
3. Friends log in and click **Join** in the lobby, enter the code, or open the link.
4. When everyone is in, the host clicks **Start game**.

Moves, scores and chat update live for everyone.

**Who can join:**
- **Same computer:** use http://localhost:3000.
- **Same Wi-Fi or home network:** when the server starts, it prints an address such as `http://192.168.1.20:3000`. Friends open that address. If they can't connect, allow Node.js through Windows Firewall when Windows asks.
- **Over the internet:** friends can't reach your computer directly. You'd need a tunnel (for example ngrok or Cloudflare Tunnel) pointing at port 3000, or a cloud host. This isn't set up yet.

## 5. Rules

### Goal
Score the most points by building routes, completing contracts, having the longest continuous line and reaching boomtowns first.

### Setup (automatic)
- Each player gets **40 trains** in their own colour and **5 freight cards**.
- Each player is offered **4 contracts** and must keep at least **2**. Contracts are secret.
- **6 freight cards** lie face up in the freight yard.
- The deck has 11 cards in each of 8 colours (Ruby, Amber, Saffron, Jade, Cobalt, Violet, Onyx and Pearl), plus **12 rainbow Comets**. A Comet counts as any colour.

### On your turn, do exactly one of these
1. **Draw freight cards.** Take 2 cards. Each one can come from the face-up yard or the top of the deck.
   - Taking a face-up Comet as your first card uses up your whole turn.
   - You can't take a face-up Comet as your second card.
   - A Comet drawn blind from the deck is fine.
2. **Claim a route.** Pay as many cards as the route is long, in the route's colour. A grey route takes any one colour. Comets can fill gaps. Your trains go onto the map and you score right away.
3. **Take contracts.** Look at 4 new contracts and keep at least 1. The rest go to the bottom of the pile.

### Route points
| Length | 1 | 2 | 3 | 4 | 5 | 6 |
|--------|---|---|---|---|---|---|
| Points | 1 | 3 | 5 | 8 | 11 | 14 |

### Special rules
- **Double tracks:** some cities are joined by two parallel tracks. One player can never own both. With 2 or 3 players, once one track is claimed the other is closed.
- **Boomtowns ⭐:** Hamburg, Lyon, Milan, Prague, Warsaw and Budapest. The first player to build a route into each one gets **+4** straight away.
- **Sea lanes:** routes drawn over water are grey routes that cross the sea.
- **Comet sweep:** if 4 or more Comets are face up at once, the whole yard is thrown out and dealt again.
- When the deck runs out, the discard pile is shuffled into a new deck.

### End of the game
- When any player ends a turn with **3 or fewer trains**, the final round starts. Every player, including that one, gets one last turn.
- A contract adds its value if your own track connects its two cities. An unfinished contract **subtracts** its value.
- The player or players with the **longest continuous line** get **+8**. A track can't be counted twice in the same line.
- The highest score wins. If there's a tie, the player who completed more contracts wins.

## 6. Controls

- **Draw:** click a face-up card, or click the deck.
- **Claim:** click a route on the map, then pick how to pay.
- **Contracts:** click the contracts pile, then click tickets to choose which to keep.
- **Zoom and pan:** scroll to zoom, drag to move, double-click to zoom in or out, ⤢ to see the whole map.
- **Hints:** routes you can afford glow on your turn. Hover a card in your hand to highlight every route it can pay for. Hover a route to see its cost, points and owner. Hover a contract to see its two cities light up.
- **The board:** the last route claimed blinks. The score track under the map shows every player's score.
- **Panels:** the Journal tab is the game log and the Chat tab talks to the other players. 📖 Rules opens the rules and 🔊 turns sound on or off.

## 7. Files

| Path | What it is |
|------|------------|
| `start.bat` | Starts the server and opens the game (Windows) |
| `server.js` | Web server, accounts, rooms and live updates (Server-Sent Events) |
| `game.js` | All game rules and scoring |
| `shared/map.js` | Europe map: cities, routes, contracts and rule numbers (`RULES`) |
| `shared/geo.js` | Simplified coastlines, mountains and seas used to draw the map |
| `public/` | The browser game: `app.js` (screens), `art.js` (SVG artwork), `style.css` |
| `docs/screenshot.png` | Picture of the board |
| `data/` | Saved accounts and games, created automatically. Delete it to reset everything. |

To change a game setting such as the number of trains or the bonus points, edit `RULES` in `shared/map.js` and restart the server.
