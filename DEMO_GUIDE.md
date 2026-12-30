# FASTY Client Demonstration Guide

Use this guide for a 10–15 minute client walkthrough. FASTY is a fictional Kumasi grocery
prototype; every payment, account, location and delivery action is simulated.

## Start clean

```bash
npm run dev
```

The default `DB_MODE=memory` session starts with the 12-product catalogue and four fictional
profiles. Restarting the server resets the in-memory orders, inventory reservations, sessions and
activity history. This keeps each presentation run predictable without permanently seeding stale
orders into the storefront.

Open `http://localhost:5173/` for the public landing page. The customer demonstration starts at
`http://localhost:5173/demo`; `/shop` opens the catalogue directly.

## Demo profiles

Use the **Demo profile** selector in the storefront header. No password is used.

For a hosted controlled staging environment, the backend may require a private demonstration access
key before the selector can sign in. Enter that key only when prompted; it is never stored in the
frontend source or a `VITE_*` environment variable.

| Role | Fictional profile | Email |
| --- | --- | --- |
| Customer | Kwame Mensah | `customer.demo@fasty.example` |
| Admin | Ama Serwaa | `admin.demo@fasty.example` |
| Warehouse | Akosua Boateng | `warehouse.demo@fasty.example` |
| Rider | Yaw Osei | `rider.demo@fasty.example` |

## Suggested sequence

### 1. Customer storefront

1. Show the FASTY Pink homepage, local grocery photography, category aisles and sample banners.
2. Open **Shop groceries**, search for `tomato`, open a product detail page, and add an item.
3. Open the basket and proceed to checkout.
4. Use fictional details such as `Kwame Mensah`, `000-000-0000`, `Adum, Kumasi`, and
   `Sample Street, Adum`.
5. Select delivery and `momo_mtn_simulated`; explain that no charge is made.
6. Keep the generated `FST-...` order reference visible for the operations walkthrough.

### 2. Warehouse fulfilment

1. Switch to **WAREHOUSE · Akosua** and open **Incoming orders**.
2. Open the new order, claim it, pick the product, finish picking, start packing, create a bag,
   assign the picked item, pack the bag, mark ready, and record dispatch handover.
3. Point out that the same order moves through the queue and that warehouse activity records are
   visible in **Activity history**.

### 3. Admin delivery assignment

1. Switch to **ADMIN · Ama** and open **Delivery oversight**.
2. Show the eligible handed-over order and assign **Yaw Osei**.
3. Open **Orders** to show the shared order record and its operational status.

### 4. Rider completion

1. Switch to **RIDER · Yaw** and open **Deliveries**.
2. Verify the bag reference and collect the order. Collection is the transition itself: confirming
   verified collection automatically moves the order to `Out for delivery` and records the
   `rider_collected` activity entry.
3. Return to the customer tracking URL, or open the order reference from **Track order**, to show
   `Out for delivery`.
4. Use the simulated delivery PIN shown in the Admin delivery record to complete delivery.
5. Return to tracking and show the final `Delivered` state.

There are no manual **Start delivery** or **Mark delivered** buttons in Admin → Orders: the admin
confirms orders, assigns riders and monitors progress, while the warehouse and the rider progress
the delivery itself.

### 5. Cancellation and issue review

For a second fresh order, show the customer cancellation button before warehouse processing. For a
processing-stage request, submit a reason and note; switch to Admin → Orders to approve or reject
it and show the decision note in the order history.

To demonstrate rider support, assign a prepared delivery, switch to Rider, report a fictional
`Customer unavailable` issue with a short note, then show it in Admin → Delivery oversight.

## Optional pickup variation

Create a second order with **Pickup** at checkout. Process it through warehouse packing and choose
the **Customer pickup** queue. Complete simulated pickup verification without assigning a rider.

## Presentation notes

- Keep the **API online / simulated payments** strip visible on the homepage.
- Use `/#theme-studio` to preview FASTY Pink, Fresh Green, Ocean Blue and Royal Purple.
- Avoid describing demo order numbers, stock counts, delivery PINs or locations as live data.
- If a walkthrough gets out of sequence, restart the server to return to a clean memory-mode state.

## Explicit prototype limitations

Payments, refunds, live GPS, push notifications, barcode scanners, printers, digital scales,
production authentication, real delivery coverage and customer communications are not integrated.
