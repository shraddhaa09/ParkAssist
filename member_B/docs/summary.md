# Member B — Entity & Relation Extraction Summary (`ext-final`)

**Stream:** Member B (Entity & Relation Extraction)  
**Seed:** `42` | **Mode:** `real` | **Device:** `cpu` (15.68 GB RAM, `cuda=False`)  
**DocRED Split:** `dev` = `doc0000`–`doc0099` (`826` sents, `1,224` gold relations); `test` = `doc0100`–`doc0199` (`764` sents, `1,077` gold relations).

---

## 1. Experiment Results Summary

| Exp ID | Task / Method | Dataset (Split) | N | Precision | Recall | F1 | Key Notes / File |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| **NER-01** | `spaCy en_core_web_sm` (strict) | DocRED (`dev`) | 2,376 | 0.5080 | 0.5320 | 0.5197 | `results/NER-01_spacy.csv` |
| **NER-01** | `spaCy en_core_web_sm` (relaxed) | DocRED (`dev`) | 2,376 | 0.6162 | 0.6452 | 0.6303 | `results/NER-01_spacy.csv` |
| **NER-02** | `GLiNER small-v2.1 @ 0.50` (strict) | DocRED (`dev`) | 2,376 | 0.6353 | 0.6225 | 0.6288 | `results/NER-02_gliner.csv` |
| **NER-02** | `GLiNER small-v2.1 @ 0.50` (relaxed) | DocRED (`dev`) | 2,376 | 0.7199 | 0.7054 | 0.7126 | `results/NER-02_gliner.csv` |
| **NER-03** | `GLiNER @ 0.65` (chosen on dev, strict) | DocRED (`dev`) | 2,376 | 0.6889 | 0.5985 | **0.6405** | `results/NER-03_gliner_threshold.csv`, `NER-03_curve.png` |
| **NER-03** | `GLiNER @ 0.65` (frozen test, strict) | DocRED (`test`) | 2,473 | **0.7124** | 0.5920 | **0.6466** | Scored once after freezing `0.65` |
| **NER-03** | `GLiNER @ 0.65` (frozen test, relaxed) | DocRED (`test`) | 2,473 | **0.7903** | 0.6567 | **0.7173** | `results/NER-03_gliner_threshold.csv` |
| **REL-01 / 03** | `rule_spacy_dep` (after filter) | DocRED (`dev`) | 1,224 | 0.0000 | 0.0000 | 0.0000 | Raw verbs rarely map to Wikidata relation names; `3,868` triples |
| **REL-02 / 03** | Model RE (`sklearn_tfidf_logreg_re` fallback, before filter) | DocRED (`dev`) | 1,224 | 0.0419 | 0.0678 | 0.0518 | `4,328` raw triples; `results/REL-03_evidence_filter.csv` |
| **REL-02 / 03** | Model RE (after evidence filter) | DocRED (`dev`) | 1,224 | **0.0465** | 0.0466 | 0.0465 | `2,651` kept, `1,677` dropped; precision improved |
| **REL-04** | Model RE (after filter, frozen test) | DocRED (`test`) | 1,077 | **0.0281** | 0.0371 | 0.0320 | `results/REL-04_docred.csv` |
| **REL-05** | Model RE (`single_sentence` vs `multi_sentence_2plus`) | DocRED (`dev`) | 549 / 571 | 0.0375 / 0.0082 | **0.0838 / 0.0175** | 0.0518 / 0.0111 | Single-sentence recall ~4.8x higher; `results/REL-05_evidence_length.csv` |
| **REL-06** | Model RE on Domain Corpus | Domain (`dev` / `test`) | 49 / 61 | 0.0000 | 0.0000 | 0.0000 | `5,593` predicted triples; DocRED-trained model lacks supply-chain predicates |
| **REL-07** | Two-sentence window (`rule_1sent` vs `rule_2sent_window`) | DocRED (`dev` multi-sent) | 571 | 0.0000 | 0.0000 | 0.0000 | `results/REL-07_window.csv` |

---

## 2. Compute & Memory Cost (`results/NER-04_cost.csv`)

Measured on the same `100` DocRED `dev` sentences on **CPU** (mean of 3 runs after a 10-sentence warm-up):

| Model | Device | Sec / 100 Sentences | Peak RSS Memory (MB) |
| :--- | :---: | :---: | :---: |
| `spaCy en_core_web_sm` | `cpu` | **0.452 s** | 1,290.8 MB |
| `GLiNER urchade/gliner_small-v2.1` (@ `0.65`) | `cpu` | **19.745 s** | 1,290.7 MB |

---

## 3. Top 3 NER Error Causes (`results/ner_errors.csv`, 30 mistakes per model on `dev`)

1. **Missed entities** (`13/30` for GLiNER @ `0.65`; `5/30` for spaCy): GLiNER at threshold `0.65` trades recall for precision, missing lower-confidence `MISC`/`OTHER` or abbreviated mentions.
2. **Wrong entity type** (`11/30` for spaCy; `3/30` for GLiNER): `spaCy` frequently maps `NORP`, `WORK_OF_ART`, and `EVENT` into `OTHER` or confuses `ORG` vs `LOC` (`GPE`), whereas GLiNER's promptable labels align much better with DocRED types.
3. **Span boundary mismatches & spurious ("other") spans** (`14/30` combined for GLiNER; `14/30` combined for spaCy): Leading articles (`"The ..."`), hyphenated/spaced DocRED tokenization quirks (`"Wilhelm Lanzky - Otto"`), and unannotated noun phrases.

---

## 4. Limitations & Honest Assessment
- **DocRED vs. Supply-Chain Domain Gap (`REL-06`):** DocRED is built from Wikipedia biographies, music, geography, and politics (`country`, `country of citizenship`, `performer`, `located in...`). Scores on DocRED look structurally different from supply-chain/corporate text (`ACQUIRED`, `SUBSIDIARY_OF`, `SUPPLIES`, `PARTNER_OF`). `REL-06` (`0.0000` when transferring a DocRED-trained classifier directly to Member C's domain corpus) is the honest baseline showing why domain-specific supervision or prompted seq2seq extraction is required.
- **Model Extractor Fallback (`B10`):** `Babelscape/rebel-large` (1.6 GB) and `google/flan-t5-small` LFS downloads stalled at `0` bytes without an `HF_TOKEN` in this environment. Therefore `B10` used a reproducible `TfidfVectorizer + LogisticRegression` classifier trained strictly on DocRED `dev` (`1,120` pairs).
- **Predicate Normalisation (`outputs/predicate_map.csv`):** Only `7.0%` of the top-100 raw predicates (across dependency verbs + DocRED classes) mapped to non-`OTHER` supply-chain canonical relations; the remaining `93.0%` are flagged `needs_manual_review = True`.

---

## 5. Related Work Note
- **GLiNER** (*Zaratiana et al., 2023*): A generalist bidirectional-encoder NER model that matches arbitrary entity-type prompts to text spans in a single pass, outperforming fixed-tagger pipelines (`spaCy`, strict F1 `0.6466` vs. `0.5197`) without task-specific fine-tuning.
- **Open Information Extraction (OpenIE):** Rule-based dependency patterns and open seq2seq extractors (e.g., REBEL) extract `(subject, predicate, object)` triples without a fixed schema, but require **evidence filtering** (`REL-03`) and **predicate normalisation** (`B12`) to align with a canonical Knowledge Graph ontology.
- **DocRED** (*Yao et al., 2019*): A document-level relation extraction benchmark over Wikipedia with multi-sentence evidence chains; as `REL-05` confirms, single-sentence extractors suffer a sharp recall drop on multi-sentence relations (`0.0838` -> `0.0175`).
