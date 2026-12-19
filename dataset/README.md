# Dataset Documentation

- **Source:** Craigslist Used Vehicles Dataset (`vehicles.csv`, 1.16 GB locally — excluded from Git via `.gitignore` due to GitHub's 100 MB file limit).
- **Sample Included:** `dataset/vehicles_sample_200.csv` (200 representative rows across the 15 selected columns).
- **Full Training Pipeline:** `ml-service/train.py` reads `vehicles.csv` (295,451 raw rows), filters to 263,169 valid listings (`500 < price < 100,000`, `0 < odometer < 300,000`, `1990 < year <= 2026`), samples 100,000 rows (`random_state=42`), and engineers `car_age` and `mileage_per_year`.

## Data Dictionary

| Column | Type | Description |
| :--- | :--- | :--- |
| `price` | Numeric (Target) | Listing price in USD |
| `year` | Numeric | Vehicle manufacturing year |
| `manufacturer` | Categorical | Vehicle brand (e.g., `toyota`, `ford`) |
| `model` | Categorical | Specific vehicle model |
| `condition` | Categorical | Listed condition (`excellent`, `good`, `fair`, etc.) |
| `cylinders` | Categorical | Engine cylinder count (e.g., `4 cylinders`) |
| `fuel` | Categorical | Fuel type (`gas`, `diesel`, `hybrid`, `electric`) |
| `odometer` | Numeric | Total mileage in miles |
| `title_status` | Categorical | Title status (`clean`, `rebuilt`, `salvage`, etc.) |
| `transmission` | Categorical | Transmission type (`automatic`, `manual`, `other`) |
| `drive` | Categorical | Drivetrain (`fwd`, `rwd`, `4wd`) |
| `size` | Categorical | Vehicle size class (`compact`, `mid-size`, `full-size`) |
| `type` | Categorical | Body style (`sedan`, `suv`, `truck`, etc.) |
| `paint_color` | Categorical | Exterior color |
| `state` | Categorical | US state 2-letter code |
| `car_age` | Engineered | `2026 - year` |
| `mileage_per_year` | Engineered | `odometer / (car_age + 1)` |
