# How to Run and Test the App

This guide walks you through starting the app and checking that each feature works, step by step.

---

## 1. Start the app

Open a terminal in the project folder:

```bash
cd ~/"Desktop/Ai work/Ride-Hailing-app"
```

| What you want to do | Command |
|---|---|
| Start everything (first time, or after code changes) | `docker compose up -d --build` |
| Start everything (normal) | `docker compose up -d` |
| Check that all 4 parts are running | `docker compose ps` |
| See live logs (Ctrl+C to exit) | `docker compose logs -f` |
| See logs for one part only | `docker compose logs -f backend` |
| Stop everything (data is kept) | `docker compose down` |
| Restore the demo accounts (resets their passwords) | `docker compose exec backend npm run seed` |

> If Docker says **"permission denied"**, log out of Ubuntu and back in once (this activates your `docker` group). Until then, put `sg docker -c "…"` around the command, e.g. `sg docker -c "docker compose ps"`.

`docker compose ps` should list **backend, frontend, db, redis**, all "Up".

When it's running, open these in your browser:

| Part | Address |
|---|---|
| The app (passenger, driver, admin) | http://localhost:3000 |
| Backend API | http://localhost:4000 |
| API documentation (try requests in the browser) | http://localhost:4000/docs |

---

## 2. Demo accounts

Password for all: **Demo@1234**. The login page also has buttons that fill these in for you.

| Role | Email | Who |
|---|---|---|
| Passenger | passenger@demo.com | Ayesha Khan, PKR 5,000 in wallet |
| Driver | driver@demo.com | Ali Raza (male), white Toyota Corolla LEA-1234 |
| Driver | driver2@demo.com | Sara Ahmed (female), silver Suzuki Cultus LEB-5678 |
| Driver (not approved yet) | pending@demo.com | Usman Tariq, Honda CD 70 bike |
| Admin | admin@demo.com | |

**Tip:** to test a ride you need two people at once. Open the passenger in a normal browser window and the driver in a **private/incognito window**, side by side. For a third account (e.g. a second driver or the admin), use a different browser.

**About the location:** the app is set up for **Lahore**. Demo drivers start at Liberty Market. When a driver accepts a ride, their car **drives itself** on the map toward the pickup, then toward the drop-off (simulated), so you can watch it move.

---

## 3. Test flows

Tick each box as you go. If something doesn't match the "You should see" line, note it down.

### Flow A: Sign up and log in
- [ ] Go to http://localhost:3000 and click **Get started**. Leave "I want to ride" selected, fill in the form and press **Create account**.
  - You should see: "Where to, *your name*?" with a map.
- [ ] Click **Log out**, then log in again with the same details.
- [ ] Try logging in with a wrong password.
  - You should see: "Wrong email or password", not a crash.
- [ ] Sign up again, this time choosing **I want to drive** (fill in the vehicle, license and CNIC).
  - You should see: a yellow notice "Your account is waiting for admin approval", and the **Go online** button greyed out.

### Flow B: Driver goes online
- [ ] In the incognito window, log in as **driver@demo.com**.
- [ ] Press **Go online**.
  - You should see: the status changes to **Online**, "Waiting for ride requests".

### Flow C: Book a full ride (the most important test)
- [ ] As the **passenger**, choose **Popular pickup → Liberty Market, Gulberg** and **Popular drop-off → Emporium Mall, Johar Town**. (You can also tap the map or type an address in the search box.)
  - You should see: the route drawn on the map, the distance and time, and prices for Car, Mini and Bike.
- [ ] Keep **Car** and **Cash** selected. Press **Request Car**.
  - You should see: "Finding a driver…" with a pulsing dot.
- [ ] In the **driver** window, a ride request card appears with a 15-second countdown. It shows the fare, the pickup, the **destination**, and how much the driver keeps after commission. Press **Accept**.
  - You should see on the passenger side: "Driver is on the way", Ali Raza's name, rating, car and plate, and the 🚗 moving on the map.
- [ ] Driver presses **I've arrived**.
  - The passenger sees "Your driver has arrived".
- [ ] Driver presses **Start trip**.
  - The passenger sees "On trip". The **Cancel ride** button disappears.
- [ ] Driver presses **Complete trip**.
  - Both sides see a "Trip completed" card with the final fare.
- [ ] Passenger picks stars (and optionally a tip), then presses **Submit rating**. Driver does the same.
  - You should see: "Thanks for rating…" on each side.
- [ ] Open **Trips** on both sides.
  - You should see: the trip listed as "Trip completed" with the correct fare. The driver also sees "You earned … (commission …)".
- [ ] On the driver screen, check the **Earnings** card.
  - You should see: today's earnings went up.

### Flow D: Counter-offer the fare
- [ ] As the passenger, choose a route, then press **+** or **−** under "Your offer" (5% per press, up to ±20%).
  - You should see: the offer changes and the request button shows the new price.
- [ ] Request the ride. The driver's request card shows the offered fare and whether it's "above" or "below" the estimate. Driver accepts.
  - You should see: the trip uses the offered fare.

### Flow E: Cancel a ride
- [ ] Passenger requests a ride, then presses **Cancel ride** before a driver accepts.
  - You should see: "Your ride was cancelled." and the booking form again.
- [ ] Request again. Driver accepts, then the driver presses **Cancel ride**.
  - You should see on the passenger side: "The driver cancelled. You can request again."

### Flow F: No drivers available
- [ ] Make sure every driver is **offline** (press **Go offline**). As the passenger, request a ride.
  - You should see: after about **90 seconds**, "No drivers are available right now…".

### Flow G: Wallet
- [ ] As the passenger, open **Wallet**. Press **+ 500** to add demo money.
  - You should see: the balance goes up and a "Top-up" line appears.
- [ ] Do a ride and pay with **Wallet**.
  - You should see: the balance goes down by the fare, with a "Ride payment" line.
- [ ] Give a tip when rating.
  - You should see: a "Tip" line in the wallet.

### Flow H: Safety
- [ ] During a ride (after the driver accepts), press **SOS** as the passenger and confirm.
  - You should see: "SOS sent…". In the admin's **SOS** tab the alert appears (admins who are already logged in also get a live "🚨 New SOS alert" banner).
- [ ] Press **Share trip**.
  - You should see: "Trip link copied". Paste the link into another browser (no login needed) to see the live trip, the driver and the car.
- [ ] Women-rider mode: put **driver@demo.com (Ali)** and **driver2@demo.com (Sara)** both online in two different browsers. As the passenger, tick **Women rider** and request.
  - You should see: only Sara gets the request. Ali gets nothing.

### Flow I: Admin
- [ ] Log in as **admin@demo.com**.
- [ ] **Overview**: see counts for passengers, drivers, online drivers, rides, gross bookings and commission.
- [ ] **Drivers**: find Usman Tariq (pending@demo.com) and press **Approve**. Log in as pending@demo.com.
  - You should see: the **Go online** button now works.
- [ ] **Live map**: see the online drivers' cars, and passengers waiting.
- [ ] **Trips**: find the rides you just did, with fare and commission.
- [ ] **Pricing**: change the "Per km" for Car and press **Save**. As the passenger, choose a route again.
  - You should see: the new Car price.

### Flow J: Mobile view
- [ ] Shrink the browser window to phone size, or open the app on your phone. Your phone must be on the same Wi-Fi; use your computer's IP instead of `localhost`, e.g. `http://192.168.1.10:3000`. Find the IP with `hostname -I`.
  - You should see: the map on top and the panel below, with nothing cut off.

### Flow K: Test mode (try a ride on your own)
Test mode adds simulated people who play the other side of the ride, so one person can test everything. Look for the dashed **🧪 Test mode** box.

- [ ] **As a passenger:** log in as passenger@demo.com, choose a pickup and drop-off, then press **Add test drivers near me**. Four 🚗 appear around your pickup. Press **Request**.
  - You should see: a test driver (e.g. "Bilal (test driver)") accepts within a few seconds, drives to you, arrives, starts the trip, drives to the drop-off and completes it. Then you rate them. A short trip takes about a minute.
  - When you're done, press **Remove test drivers**.
- [ ] **As a driver:** log in as driver@demo.com and press **Go online**, then **Send me a test ride request**.
  - You should see: a request from "Sana (test passenger)" about 1 km away. Accept it, then press **I've arrived**, **Start trip**, **Complete trip** and rate her. Sana rates you back automatically.
- [ ] **As admin:** on the **Overview** tab press **Run a test ride**, then open **Live map**.
  - You should see: a ride where both the passenger and driver are simulated, moving on the map. Press **Take test drivers offline** when finished.

> While test drivers are online they can also take rides from real passengers nearby, so remove them after testing. To turn test mode off completely (e.g. in production), set `SIM_ENABLED=false` for the backend.

---

## 4. Automated tests (Playwright)

These run the main flows automatically in a browser. There are 17 tests: sign-up/login, the full ride, counter-offer, both cancel flows, wallet + SOS, women-rider matching, admin approval and pricing, test mode (passenger, driver and admin), and a phone-size check.

| What you want to do | Command |
|---|---|
| Install test tools (one time only) | `cd e2e && npm install && npx playwright install chromium` |
| Run all tests | `cd e2e && npx playwright test` |
| Watch the tests run in a visible browser | `cd e2e && npx playwright test --headed` |
| Open the step-by-step test UI | `cd e2e && npx playwright test --ui` |
| Run only the ride tests | `cd e2e && npx playwright test ride.spec.ts` |
| See the report from the last run | `cd e2e && npx playwright show-report` |

> The app must be running (`docker compose up -d`) before you run the tests. The tests use the demo accounts and clean up after themselves, so you can run them as often as you like. Note: the sign-up tests create a new test account on every run.

---

## 5. If something goes wrong

| Problem | Try this |
|---|---|
| Page won't load | `docker compose ps`. Is every part "Up"? If not, `docker compose up -d` |
| Something is broken after a code change | `docker compose up -d --build` |
| Can't log in with demo accounts | `docker compose exec backend npm run seed` |
| Driver never gets the request | Is the driver **Online**? Same vehicle type as requested? Within ~8 km of the pickup? |
| "Not enough wallet balance" | Top up on the **Wallet** page, or pay with Cash |
| Map shows no route line | The free routing server is busy. Prices still work using a straight-line estimate |
| Port already in use | Stop the other program using port 3000/4000/5432/6379, or `docker compose down` and start again |
| Need to see the error | `docker compose logs -f backend` (or `frontend`) |
| Start completely fresh (**deletes all ride data**) | `docker compose down -v`, then `docker compose up -d --build` |

When reporting a bug, write down: **which flow, which step, what you expected, what you saw**, and paste the logs if you can.
