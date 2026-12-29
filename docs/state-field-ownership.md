# FASTY state field ownership

This document records the Stage 1 ownership boundary. It does not change the
current database schemas or runtime workflows.

| Field | Ownership |
| --- | --- |
| `order.lifecycleState` | Authoritative order lifecycle state |
| `order.status` | Legacy compatibility field |
| `order.payment.state` | Authoritative payment state |
| `payment.status` | Legacy compatibility field |
| `InventoryReservation.state` | Authoritative inventory-reservation state |
| `order.inventoryState` | Derived aggregate; not an independent authority |
| `warehouse.stage` | Operational warehouse workflow field |
| `rider.status` | Operational rider workflow field |
| `order.statusVersion` | Concurrency/version value for state updates |

Stage 1 defines the shared vocabulary and pure validation helpers only.
Existing controllers, repositories, schemas, records, and operational fields
remain unchanged until a later approved stage.
