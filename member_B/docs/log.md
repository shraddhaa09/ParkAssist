## B1 & B2 (real)
- `entities.csv` columns inspected: `['doc_id', 'entity_id', 'mention', 'type', 'sent_id', 'tok_start', 'tok_end']` (5149 rows).
- Rebuilt `1590` sentences in `outputs/docred_sentences.csv` (`dev`: 826, `test`: 764).
- Converted `4849` gold mentions in `outputs/docred_entities_gold.csv` (dropped `300` `NUM` mentions per `label_map.csv`).
- Validation (seed 42): `30/30` random sample exact matches; `4753/4849` total exact matches (`96` mismatches).

## B3 – B8 (NER & Domain Handoff)
- B3 spaCy `en_core_web_sm` dev predictions: `2488` mentions.
- B4 GLiNER `urchade/gliner_small-v2.1` dev @ 0.50: `2328` mentions.
- B5 Threshold sweep (0.10–0.90): chosen `gliner_chosen = 0.65` (dev strict F1 `0.6405`).
- B6 Cost (100 dev sents, CPU): spaCy `0.452s` / `1290.8 MB`; GLiNER `19.745s` / `1290.7 MB`.
- B7 Error sample: `60` errors logged in `results/ner_errors.csv`.
- B8 Handoff: `4110` DocRED entities (`outputs/entities_pred_docred.csv`), `6690` domain entities (`outputs/entities_pred_domain.csv`).

## B9 – B16 (Relation Extraction & Scoring)
- B9 Rule baseline: `3868` triples in `outputs/work/triples_rule_docred.csv`.
- B10 REBEL (`microsoft/deberta-v3-small`): `4328` raw triples, `2651` after evidence filter.
- B12 Predicate map: top-100 raw predicates mapped (`7.0%` non-OTHER).
- B15 Domain triples: `5593` triples in `outputs/triples_pred_domain.csv`.
- B16 Two-sentence window recall on multi-sentence DocRED gold: `0.0` (1-sent) -> `0.0` (2-sent window).

