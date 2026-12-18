# Requirement Traceability Matrix – LYN Mart v2

| Yêu cầu              | BR                          | US / UC             | Thành phần                                       | Test                        | Kết quả                    | Defect                    |
| -------------------- | --------------------------- | ------------------- | ------------------------------------------------ | --------------------------- | -------------------------- | ------------------------- |
| FR-CAT-01/02         | –                           | US-CAT-01           | store.ts `/products`, `/categories`; index.js    | TC-CAT-001/002, E2E-02      | PASS                       | –                         |
| FR-AUTH-01           | BR-ACC-01                   | US-AUTH-01          | store.ts `/auth/register`; register.js           | TC-AUTH-005, E2E-01         | PASS                       | DEF-015                   |
| FR-AUTH-02           | BR-ACC-02/03                | US-AUTH-02          | store.ts `/auth/login`; lib/crypto, jwt          | TC-AUTH-001..004            | PASS                       | DEF-005, DEF-006, DEF-009 |
| FR-AUTH-03           | BR-ACC-02                   | US-AUTH-02, UC-06   | lib/auth `requireAuth`, `/session-status`        | TC-SEC-003/004              | PASS                       | DEF-008                   |
| FR-AUTH-05           | BR-ACC-04                   | US-AUTH-03, UC-04   | `/forgot-password`, `/reset-password`; forgot.js | TC-AUTH-010, E2E-05         | PASS (email thật NOT RUN)  | DEF-004                   |
| FR-PRF-01            | –                           | US-PRF-01           | `/users/{phone}`; profile.js                     | TC-AUTH-011/012, TC-SEC-002 | PASS                       | DEF-001                   |
| FR-CART-01           | –                           | US-CART-01          | `/cart/*`                                        | TC-CART-001, TC-SEC-002     | PASS                       | DEF-001                   |
| FR-ORD-01            | BR-ORD-01..03, 07; BR-PRM-* | US-ORD-01/02, UC-01 | services/orders `createOrder`                    | TC-ORD-001..007, E2E-02     | PASS                       | DEF-003, DEF-010          |
| FR-ORD-02            | –                           | US-ORD-03           | `/orders/by-phone`, `/orders/{id}`; tracking.js  | TC-ORD-012, E2E-03          | PASS                       | DEF-001                   |
| FR-ORD-03            | BR-ORD-03/04                | US-ORD-03, UC-02    | `cancelOrder`                                    | TC-ORD-010/011, TC-ADM-004  | PASS                       | DEF-014                   |
| FR-PAY-01            | BR-PAY-01                   | US-PAY-01, UC-03    | `buildQrDto`, `/payment-qr*`                     | TC-PAY-001/002              | PASS                       | DEF-007                   |
| FR-PAY-02            | BR-PAY-02                   | US-PAY-02           | webhooks                                         | TC-PAY-003/005              | PASS (SePay thật NOT RUN)  | DEF-016                   |
| FR-PAY-03            | BR-PAY-01                   | US-PAY-01           | `expireQrIfDue`, cron                            | TC-PAY-001/006              | PASS                       | DEF-007                   |
| FR-PAY-04            | BR-PAY-03                   | US-PAY-03           | `/confirm-qr` (admin)                            | TC-PAY-004                  | PASS                       | DEF-002                   |
| FR-ADM-01            | BR-CAT-01                   | US-ADM-01           | admin.ts products; admin-form.js                 | TC-ADM-002                  | PASS                       | DEF-017                   |
| FR-ADM-02            | BR-ORD-05/06                | US-ADM-02, UC-05    | `updateOrderStatus`; admin.js                    | TC-ADM-003/004, E2E-04      | PASS                       | DEF-012, DEF-013, DEF-018 |
| FR-ADM-03            | BR-ACC-02                   | US-ADM-03, UC-06    | customers lock                                   | TC-ADM-006                  | PASS                       | –                         |
| FR-ADM-04            | –                           | US-ADM-04           | employees                                        | TC-ADM-007/008              | PASS                       | DEF-019, DEF-020          |
| FR-ADM-05            | BR-RPT-01                   | US-ADM-05           | reports                                          | TC-ADM-005                  | PASS                       | DEF-011                   |
| NFR-SEC-01..03       | –                           | –                   | lib/auth, crypto, legacy appsettings             | TC-SEC-*, review            | PASS                       | DEF-001..009              |
| NFR-INT-01           | BR-ORD-03                   | US-ORD-02           | schema CHECK, batch, token                       | TC-ORD-006/010              | PASS                       | DEF-010, DEF-014          |
| NFR-DATA-01          | –                           | US-MIG-01           | migrations, scripts/migration                    | MIG-01                      | PASS                       | –                         |
| NFR-COMP-01          | –                           | –                   | wwwroot css                                      | VIS-01                      | PASS (mô phỏng)            | DEF-018                   |
| NFR-PERF-01 / CPU-01 | –                           | –                   | Worker                                           | bench local                 | Local PASS; remote NOT RUN | –                         |
| US-OPS-01            | –                           | –                   | deploy                                           | smoke remote                | BLOCKED                    | –                         |

Yêu cầu chưa có test: FR-NTF-01 gửi email thật (chỉ kiểm qua hộp thư đi), US-ADM-09 (chưa duyệt). Test không gắn yêu cầu: không có.
