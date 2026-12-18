# Ropeway Corridors · India

**When does an electric ropeway beat widening a switchback ghat road?**

An open calculation study across six Indian hill and urban corridors (`Shimla`, `Matheran`, `Sinhagad`, `Mussoorie`, `Varanasi`, `Kedarnath`), built from Copernicus DEM elevation profiles, OSRM road detours, ERA5 2020–2024 wind gusts, and monocable (MDG) vs. tricable (3S) economics.

Site: https://sanh2o.github.io/ropeway-corridors-india/

## Run & verify locally

```bash
node --test tests/*.test.mjs
node scripts/results.mjs
python3 scripts/qa_domain.py
python3 -m http.server -d web 8000
```

## Licence

Code: MIT. Text, figures, and derived data: CC BY 4.0. Road data © OpenStreetMap contributors (ODbL). ERA5 © Copernicus Climate Change Service via Open-Meteo (CC BY 4.0). See [`LICENSE`](LICENSE).
