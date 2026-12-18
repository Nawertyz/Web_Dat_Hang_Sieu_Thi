| Endpoint                            |   n | p50 ms | p95 ms | max ms | errors |
| ----------------------------------- | --: | -----: | -----: | -----: | -----: |
| GET /api/store/products             |  30 |   12.1 |   18.2 |   18.6 |      0 |
| GET /api/store/categories           |  30 |    9.4 |   13.6 |   16.2 |      0 |
| GET /api/store/promotions/available |  30 |   10.5 |   14.1 |   15.7 |      0 |
| GET /api/store/orders/by-phone      |  30 |   21.5 |   28.2 |   28.5 |      0 |
| POST /api/store/auth/login (PBKDF2) |  30 |   12.5 |   16.1 |   18.5 |      0 |
| GET / (static)                      |  30 |    4.1 |    9.3 |   14.3 |      0 |
