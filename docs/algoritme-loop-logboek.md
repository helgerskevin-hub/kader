# Logboek van de verbeterloop

Alleen toevoegen, en alleen onderaan: een commit wijzigt of verwijdert geen bestaande regel en voegt niets
tussen bestaande regels in (`git diff --numstat` toont nul verwijderde regels).

## Bevriezing

```
BEVROREN sha256=0b9055550f31e78d0e3d35dcbdd0e8530ac7ceed84044d5accfe2b8fec6cdba6 commit=2f80d84773d73f685837f7569eb97ad8cb435a71 tak=claude/meting-loop-harnas-ddaed3
soort echt, gemaakt 2026-12-01T02:31:28.615Z, werkmap schoon ja, node v22.23.5
52a69b0da24887037409e1be28f873ffeed02cdf  app/src/engine
723ab2c9a0dafb328f48cb82cf4b136e7b9ae7a1  app/package-lock.json
6e43d8760f8768c333608369fe3ba57126825877  app/scripts/meting-algoritme.ts
4829b6fc1bd3d5e6001aeed8d33629bf963dc4f0  app/scripts/meting-kansen.ts
fd29771872ae6bca74bce9a091f640c056703416  docs/algoritme-loop-plan.md
05c4a424bd17f3b6344b39ed3eb1f33305fb7e09  app/scripts/loop/beoordeel.ts
f1292013f3527c503033dfc029602d17ea1bf44a  app/scripts/loop/loop.ts
d19aa496ec647805d97acc0ed98853a5c328a5c9  app/scripts/loop/data-manifest.json
b9567f6052d70ca2c9035e33667fded3cc4ed71f  app/tsconfig.json
4af37954bdb56f4280dd9d11402b8b41c81c9f46  app/package.json
38 bestanden onder app/src/engine, elk met zijn blobhash in het bevriezingsbestand
data-manifest.json sha256 dbd1ac81abfe7281a84a23ee0afa9bfbabd385d806d3bf83690c5a5100d1fbe2, einddatum 2026-11-29, 2572 dagen (2019-11-15 t/m 2026-11-29)
TELLING BTC laatste candle 2026-11-29, candles erna 0
TELLING historie: 148 bestanden, op de einddatum 148, 1 tot 3 dagen ervoor 0, meer dan 3 dagen ervoor 0
TELLING holdout: 352 bestanden, op de einddatum 234, 1 tot 3 dagen ervoor 0, meer dan 3 dagen ervoor 118
TELLING holdout: niet-TRADING in _verslag.json 118, gelijk aan de bestanden die meer dan 3 dagen ervoor ophouden: ja
reeks kampioenHoofd: sha256 5500838cbbf5efbd1aacf282f76c61ed9a4c59938be6dcdb0703f683c57a6f8f
reeks kampioenHoldout: sha256 14c161f69a909caaf6bb1b137e61942c5a6fdaa00e95239da3308195fe91187b
reeks kampioenHoofdDelisting: sha256 5500838cbbf5efbd1aacf282f76c61ed9a4c59938be6dcdb0703f683c57a6f8f
reeks kampioenHoldoutDelisting: sha256 e482033a85b613cb3b3de62ecd4c9483c0db60dbd8544a02002564128ff37513
reeks btcHouden: sha256 1b1e6cf0bbb1f93274024af08bff739d3fcbf638a164ed2cf9ca9d56fecdd6c8
reeks btcBoven200: sha256 155ecfc60368b97d537482b55929f94f39406abb58c839b393694337ab6305d1
reeks nuHoofd: sha256 a9b6a3bf761cdaad657160cdff636cd597e340b764bd4320cff9e7063ad55305
LEZING omzetMediaan (H5, H6): bij een even aantal candles het gemiddelde van de twee middelste (mediaan() in meting-kansen.ts neemt de bovenste; het contract zegt niets)
```
