# Label Map Note (B2)

`config/label_map.csv` is the single source of truth for entity type mapping across all Member B scripts and scoring.

| DocRED Type | Canonical `our_type` | GLiNER Prompt Label | Notes |
| :--- | :--- | :--- | :--- |
| `ORG` | `ORG` | `organization` | Companies, organizations, institutions |
| `PER` | `PER` | `person` | People |
| `LOC` | `LOC` | `location` | Locations, GPEs, facilities |
| `TIME` | `DATE` | `date` | Dates and time expressions |
| `MISC` | `OTHER` | *(not prompted separately)* | Miscellaneous DocRED entities; spaCy non-core types map here |
| `NUM` | *(dropped)* | *(dropped)* | Excluded from DocRED NER evaluation |
| *(domain only)* | `PRODUCT` | `product` | Used on the domain corpus (B8) |
| *(domain only)* | `EVENT` | `event` | Used on the domain corpus (B8) |
