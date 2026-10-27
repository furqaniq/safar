# 03 — Prioritized Feature List

Legend: **MVP** = in 6-month launch · **V2** = 0–6 months post-launch · **Future** = later

## Passenger App
| Feature | Priority |
|---|---|
| Sign up / login (phone or email + OTP mock, JWT) | MVP |
| Map with current location, pickup/drop-off search (OSM/Nominatim) | MVP |
| Fare estimate and ride type selection (Car, Bike, Mini) | MVP |
| Request ride, live driver tracking, ETA | MVP |
| Counter-offer fare (±20%) | MVP |
| Cancel with reason, cancellation fee rules | MVP |
| Cash payment + wallet (change-to-wallet) | MVP |
| Trip history and receipts | MVP |
| Rate and tip driver | MVP |
| SOS button, share-trip link | MVP |
| Women-rider preference | MVP |
| Saved places (Home/Work) | MVP |
| Promo codes and referrals | V2 |
| Scheduled rides | V2 |
| JazzCash / Easypaisa / card | V2 |
| In-app chat and masked calling | V2 |
| Multi-stop rides | V2 |
| Urdu / English localization | V2 |
| Intercity, courier, freight | Future |
| Loyalty program, subscriptions | Future |

## Driver App
| Feature | Priority |
|---|---|
| Registration + document upload (CNIC, license, vehicle) | MVP |
| Online/offline toggle | MVP |
| Incoming request with fare, pickup, **destination**, accept/reject/counter | MVP |
| Navigation link to pickup/drop-off (OSM / external maps) | MVP |
| Trip lifecycle: arrived → started → completed | MVP |
| Earnings dashboard (daily/weekly) and commission breakdown | MVP |
| Rate passenger | MVP |
| Heatmap of demand | V2 |
| Subscription plan (0% commission) | V2 |
| Payout to bank / mobile wallet | V2 |
| Driver incentives and quests | V2 |
| Fatigue limit (max hours online) | Future |

## Admin Dashboard
| Feature | Priority |
|---|---|
| Login with roles (admin, support) | MVP |
| Driver approval / document verification | MVP |
| Users, drivers, trips list with filters | MVP |
| Live map of active drivers and trips | MVP |
| Pricing config (base, per-km, per-min, min fare, commission) | MVP |
| SOS alert queue | MVP |
| Support tickets and driver appeals | V2 |
| Promo code management | V2 |
| Analytics (rides, GMV, retention, cancels) | V2 |
| Fraud detection rules | Future |
| Surge / zone pricing editor | Future |

> Delivery note: in the MVP, Passenger and Driver are **responsive web apps / PWA** in Next.js. Native mobile apps (e.g. React Native) are a V2 decision.
