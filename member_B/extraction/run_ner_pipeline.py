import os
import sys
import time
import random
import psutil
import yaml
import numpy as np
import pandas as pd
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from tqdm import tqdm

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shared_utils import load_config, resolve_path, load_label_map, score_entities, spans_overlap

SPACY_MAP = {
    "PERSON": "PER",
    "GPE": "LOC",
    "LOC": "LOC",
    "FAC": "LOC",
    "DATE": "DATE",
    "TIME": "DATE",
    "ORG": "ORG",
}


def map_spacy_label(lbl: str) -> str:
    return SPACY_MAP.get(lbl, "OTHER")


def run_spacy_ner(nlp, sents_df: pd.DataFrame, model_name: str) -> pd.DataFrame:
    rows = []
    per_doc_idx = {}
    texts = sents_df["text"].tolist()
    meta = list(zip(sents_df["doc_id"], sents_df["sent_id"], sents_df["split"]))
    for (did, sid, sp), doc in zip(meta, nlp.pipe(texts, batch_size=64)):
        for ent in doc.ents:
            idx = per_doc_idx.get(did, 0)
            per_doc_idx[did] = idx + 1
            rows.append({
                "mention_id": f"{did}_m{idx:04d}",
                "doc_id": did,
                "sent_id": int(sid),
                "char_start": int(ent.start_char),
                "char_end": int(ent.end_char),
                "text": ent.text,
                "type": map_spacy_label(ent.label_),
                "confidence": 1.0,
                "model": model_name,
                "split": sp,
            })
    return pd.DataFrame(rows)


def run_gliner_raw(gliner_model, sents_df: pd.DataFrame, labels: list, gliner_to_our: dict,
                   threshold: float, model_name: str, cache_path: str = None) -> pd.DataFrame:
    if cache_path and os.path.exists(cache_path):
        print(f"Loading cached GLiNER predictions from {cache_path}")
        return pd.read_csv(cache_path, dtype={"doc_id": str, "sent_id": int, "char_start": int, "char_end": int, "text": str, "type": str, "confidence": float, "model": str, "split": str}).fillna("")

    rows = []
    per_doc_idx = {}
    batch_size = 16
    records = sents_df.to_dict("records")
    for i in tqdm(range(0, len(records), batch_size), desc=f"GLiNER ({len(labels)} labels)"):
        batch = records[i:i + batch_size]
        texts = [r["text"] for r in batch]
        # GLiNER batch_predict_entities or loop predict_entities
        for r, txt in zip(batch, texts):
            did = r["doc_id"]
            sid = int(r["sent_id"])
            sp = r.get("split", "")
            preds = gliner_model.predict_entities(txt, labels, threshold=threshold)
            for p in preds:
                our_type = gliner_to_our.get(p["label"], "OTHER")
                idx = per_doc_idx.get(did, 0)
                per_doc_idx[did] = idx + 1
                rows.append({
                    "mention_id": f"{did}_m{idx:04d}",
                    "doc_id": did,
                    "sent_id": sid,
                    "char_start": int(p["start"]),
                    "char_end": int(p["end"]),
                    "text": p["text"],
                    "type": our_type,
                    "confidence": round(float(p["score"]), 4),
                    "model": model_name,
                    "split": sp,
                })
        # Save checkpoint periodically
        if cache_path and (i // batch_size) % 10 == 0:
            pd.DataFrame(rows).to_csv(cache_path, index=False, encoding="utf-8")

    df = pd.DataFrame(rows)
    if cache_path:
        df.to_csv(cache_path, index=False, encoding="utf-8")
    return df


def reassign_mention_ids(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy().reset_index(drop=True)
    per_doc = {}
    new_ids = []
    for did in df["doc_id"]:
        idx = per_doc.get(did, 0)
        per_doc[did] = idx + 1
        new_ids.append(f"{did}_m{idx:04d}")
    df["mention_id"] = new_ids
    return df


def extract_ner_errors(pred_df: pd.DataFrame, gold_df: pd.DataFrame, model_label: str, max_errors: int = 30, seed: int = 42) -> pd.DataFrame:
    errors = []
    gold_by_sent = {}
    for _, r in gold_df.iterrows():
        gold_by_sent.setdefault((r["doc_id"], int(r["sent_id"])), []).append(r)
    pred_by_sent = {}
    for _, r in pred_df.iterrows():
        pred_by_sent.setdefault((r["doc_id"], int(r["sent_id"])), []).append(r)

    all_keys = sorted(set(gold_by_sent.keys()).union(set(pred_by_sent.keys())))
    for key in all_keys:
        g_list = gold_by_sent.get(key, [])
        p_list = pred_by_sent.get(key, [])
        matched_g = set()
        for p in p_list:
            ps, pe, pt = int(p["char_start"]), int(p["char_end"]), p["type"]
            exact = False
            cause = None
            gold_match_desc = ""
            for gi, g in enumerate(g_list):
                gs, ge, gt = int(g["char_start"]), int(g["char_end"]), g["type"]
                if ps == gs and pe == ge and pt == gt:
                    exact = True
                    matched_g.add(gi)
                    break
                elif spans_overlap(ps, pe, gs, ge):
                    matched_g.add(gi)
                    gold_match_desc = f"{g['text']} ({gt})"
                    if pt != gt:
                        cause = "wrong type"
                    else:
                        cause = "boundary"
                    break
            if not exact:
                if cause is None:
                    cause = "other"  # false positive / spurious entity
                errors.append({
                    "model": model_label,
                    "doc_id": key[0],
                    "sent_id": key[1],
                    "pred_text": p["text"],
                    "pred_type": pt,
                    "gold_text_type": gold_match_desc if gold_match_desc else "(none)",
                    "cause": cause,
                })
        for gi, g in enumerate(g_list):
            if gi not in matched_g:
                errors.append({
                    "model": model_label,
                    "doc_id": key[0],
                    "sent_id": key[1],
                    "pred_text": "(missed)",
                    "pred_type": "",
                    "gold_text_type": f"{g['text']} ({g['type']})",
                    "cause": "missed entity",
                })
    err_df = pd.DataFrame(errors)
    if len(err_df) > max_errors:
        err_df = err_df.sample(n=max_errors, random_state=seed)
    return err_df


def measure_cost(fn, sents_100: list, label: str, model_name: str, device: str) -> dict:
    # Warm-up on 10 sentences
    fn(sents_100[:10])
    proc = psutil.Process(os.getpid())
    times = []
    peak_mb = proc.memory_info().rss / (1024 ** 2)
    for _ in range(3):
        t0 = time.perf_counter()
        fn(sents_100)
        t1 = time.perf_counter()
        times.append(t1 - t0)
        rss_mb = proc.memory_info().rss / (1024 ** 2)
        if rss_mb > peak_mb:
            peak_mb = rss_mb
    mean_s = float(np.mean(times))
    return {
        "exp_id": "NER-04",
        "method": label,
        "dataset": "docred_dev_100",
        "split": "dev",
        "n": len(sents_100),
        "precision": 0.0,
        "recall": 0.0,
        "f1": 0.0,
        "notes": f"device={device} | mean_sec_per_100={mean_s:.3f} | peak_rss_mb={peak_mb:.1f}",
        "model": model_name,
        "device": device,
        "sec_per_100_sents": round(mean_s, 3),
        "peak_rss_mb": round(peak_mb, 1),
    }


def main():
    import spacy
    from gliner import GLiNER

    cfg = load_config()
    random.seed(cfg["seed"])
    np.random.seed(cfg["seed"])

    lm_df, _ = load_label_map(cfg)
    gliner_to_our = {r["gliner_label"]: r["our_type"] for _, r in lm_df.iterrows() if r["gliner_label"]}

    sents_df = pd.read_csv(resolve_path(cfg, cfg["paths"]["outputs"]["docred_sentences"]), dtype={"doc_id": str, "sent_id": int, "text": str, "split": str}).fillna("")
    gold_df = pd.read_csv(resolve_path(cfg, cfg["paths"]["outputs"]["docred_entities_gold"]), dtype={"doc_id": str, "sent_id": int, "char_start": int, "char_end": int, "text": str, "type": str, "split": str}).fillna("")

    dev_sents = sents_df[sents_df["split"] == "dev"].reset_index(drop=True)
    test_sents = sents_df[sents_df["split"] == "test"].reset_index(drop=True)
    dev_gold = gold_df[gold_df["split"] == "dev"].reset_index(drop=True)
    test_gold = gold_df[gold_df["split"] == "test"].reset_index(drop=True)

    # ---------------- B3: NER-01 spaCy ----------------
    print("\n=== B3: NER-01 spaCy on dev ===")
    nlp = spacy.load(cfg["models"]["spacy_model"])
    spacy_dev = run_spacy_ner(nlp, dev_sents, cfg["models"]["spacy_model"])
    spacy_dev.to_csv(resolve_path(cfg, "outputs/work/ner_spacy_dev.csv"), index=False, encoding="utf-8")
    ner01_df = score_entities(spacy_dev, dev_gold, "NER-01", "spacy_en_core_web_sm", "docred", "dev")
    ner01_df.to_csv(resolve_path(cfg, "results/NER-01_spacy.csv"), index=False, encoding="utf-8")
    print(ner01_df[ner01_df["entity_type"] == "OVERALL_MICRO"][["match_mode", "precision", "recall", "f1"]].to_string(index=False))

    # ---------------- B4: NER-02 GLiNER (default 0.50) ----------------
    print("\n=== B4: NER-02 GLiNER on dev (cache @ 0.10) ===")
    gliner_model = GLiNER.from_pretrained(cfg["models"]["gliner_model"])
    docred_labels = ["organization", "person", "location", "date"]
    cache_dev_path = resolve_path(cfg, "outputs/work/ner_gliner_dev_raw010.csv")
    gliner_dev_raw = run_gliner_raw(gliner_model, dev_sents, docred_labels, gliner_to_our, 0.10, cfg["models"]["gliner_model"], cache_dev_path)

    gliner_dev_05 = gliner_dev_raw[gliner_dev_raw["confidence"] >= cfg["thresholds"]["gliner_default"]].copy()
    gliner_dev_05 = reassign_mention_ids(gliner_dev_05)
    gliner_dev_05.to_csv(resolve_path(cfg, "outputs/work/ner_gliner_dev.csv"), index=False, encoding="utf-8")
    ner02_df = score_entities(gliner_dev_05, dev_gold, "NER-02", "gliner_default_0.50", "docred", "dev")
    ner02_df.to_csv(resolve_path(cfg, "results/NER-02_gliner.csv"), index=False, encoding="utf-8")
    print(ner02_df[ner02_df["entity_type"] == "OVERALL_MICRO"][["match_mode", "precision", "recall", "f1"]].to_string(index=False))

    # ---------------- B5: NER-03 Threshold Sweep on DEV, then TEST once ----------------
    print("\n=== B5: NER-03 Threshold sweep on DEV ===")
    thresholds = [round(0.10 + 0.05 * i, 2) for i in range(17)]  # 0.10 .. 0.90
    sweep_rows = []
    best_th = 0.50
    best_f1 = -1.0
    for th in thresholds:
        sub = gliner_dev_raw[gliner_dev_raw["confidence"] >= th]
        sc = score_entities(sub, dev_gold, "NER-03", f"gliner_th_{th:.2f}", "docred", "dev", f"threshold={th:.2f}")
        strict_row = sc[(sc["match_mode"] == "strict") & (sc["entity_type"] == "OVERALL_MICRO")].iloc[0].to_dict()
        relaxed_row = sc[(sc["match_mode"] == "relaxed") & (sc["entity_type"] == "OVERALL_MICRO")].iloc[0].to_dict()
        sweep_rows.append(strict_row)
        sweep_rows.append(relaxed_row)
        if strict_row["f1"] > best_f1:
            best_f1 = strict_row["f1"]
            best_th = th

    print(f"Chosen best strict F1 threshold on DEV: {best_th:.2f} (strict F1={best_f1:.4f})")
    # Update config.yaml with chosen threshold
    cfg_raw_path = resolve_path(cfg, "config/config.yaml")
    with open(cfg_raw_path, "r", encoding="utf-8") as f:
        cfg_yaml = yaml.safe_load(f)
    cfg_yaml["thresholds"]["gliner_chosen"] = float(best_th)
    with open(cfg_raw_path, "w", encoding="utf-8") as f:
        yaml.safe_dump(cfg_yaml, f, sort_keys=False)

    # Plot curve
    strict_df = pd.DataFrame([r for r in sweep_rows if r["match_mode"] == "strict"])
    strict_df["threshold"] = thresholds
    plt.figure(figsize=(9, 5))
    plt.plot(strict_df["threshold"], strict_df["precision"], marker="o", label="Precision (strict)")
    plt.plot(strict_df["threshold"], strict_df["recall"], marker="s", label="Recall (strict)")
    plt.plot(strict_df["threshold"], strict_df["f1"], marker="^", linewidth=2, label="F1 (strict)")
    plt.axvline(best_th, color="red", linestyle="--", label=f"Chosen={best_th:.2f}")
    plt.xlabel("Confidence Threshold")
    plt.ylabel("Score")
    plt.title("NER-03: GLiNER Strict Precision / Recall / F1 vs. Threshold (DocRED Dev)")
    plt.legend()
    plt.grid(True, alpha=0.3)
    plt.tight_layout()
    plt.savefig(resolve_path(cfg, "results/NER-03_curve.png"), dpi=160)
    plt.close()

    # Score TEST once at chosen threshold
    cache_test_path = resolve_path(cfg, "outputs/work/ner_gliner_test_raw.csv")
    gliner_test = run_gliner_raw(gliner_model, test_sents, docred_labels, gliner_to_our, best_th, cfg["models"]["gliner_model"], cache_test_path)
    gliner_test = gliner_test[gliner_test["confidence"] >= best_th].copy()
    sc_test = score_entities(gliner_test, test_gold, "NER-03", f"gliner_chosen_{best_th:.2f}", "docred", "test", f"chosen_threshold={best_th:.2f}")
    for _, r in sc_test[sc_test["entity_type"] == "OVERALL_MICRO"].iterrows():
        sweep_rows.append(r.to_dict())
    pd.DataFrame(sweep_rows).to_csv(resolve_path(cfg, "results/NER-03_gliner_threshold.csv"), index=False, encoding="utf-8")

    # ---------------- B6: NER-04 Cost ----------------
    print("\n=== B6: NER-04 Cost (100 dev sentences) ===")
    sents_100 = dev_sents["text"].head(100).tolist()
    cost_spacy = measure_cost(lambda txts: list(nlp.pipe(txts, batch_size=32)), sents_100, "spacy_en_core_web_sm", cfg["models"]["spacy_model"], "cpu")
    cost_gliner = measure_cost(lambda txts: [gliner_model.predict_entities(t, docred_labels, threshold=best_th) for t in txts], sents_100, "gliner_small_v2.1", cfg["models"]["gliner_model"], "cpu")
    pd.DataFrame([cost_spacy, cost_gliner]).to_csv(resolve_path(cfg, "results/NER-04_cost.csv"), index=False, encoding="utf-8")
    print(pd.DataFrame([cost_spacy, cost_gliner])[["method", "sec_per_100_sents", "peak_rss_mb", "device"]].to_string(index=False))

    # ---------------- B7: Error Check (30 mistakes each on dev) ----------------
    print("\n=== B7: Error Check (30 mistakes each) ===")
    err_spacy = extract_ner_errors(spacy_dev, dev_gold, "spacy_en_core_web_sm", 30, cfg["seed"])
    gliner_dev_chosen = reassign_mention_ids(gliner_dev_raw[gliner_dev_raw["confidence"] >= best_th])
    err_gliner = extract_ner_errors(gliner_dev_chosen, dev_gold, f"gliner_chosen_{best_th:.2f}", 30, cfg["seed"])
    err_all = pd.concat([err_spacy, err_gliner], ignore_index=True)
    err_all.to_csv(resolve_path(cfg, "results/ner_errors.csv"), index=False, encoding="utf-8")

    # ---------------- B8: Domain & Full DocRED Entities Handoff ----------------
    print("\n=== B8: Domain & Full DocRED Entities Handoff ===")
    ent_cols = ["mention_id", "doc_id", "sent_id", "char_start", "char_end", "text", "type", "confidence", "model"]
    # Full DocRED predicted entities (dev chosen + test chosen)
    docred_pred = pd.concat([gliner_dev_chosen, gliner_test], ignore_index=True)
    docred_pred = reassign_mention_ids(docred_pred)
    docred_pred[ent_cols].to_csv(resolve_path(cfg, cfg["paths"]["outputs"]["entities_pred_docred"]), index=False, encoding="utf-8")

    # Domain corpus (with product + event labels)
    mode = cfg["mode"]
    dom_path = resolve_path(cfg, cfg["paths"]["input"][mode]["domain_sentences"])
    if not os.path.exists(dom_path):
        dom_path = resolve_path(cfg, cfg["paths"]["input"]["toy"]["domain_sentences"])
    dom_sents = pd.read_csv(dom_path, dtype={"doc_id": str, "sent_id": int, "text": str}).fillna("")
    if "split" not in dom_sents.columns:
        dom_sents["split"] = "domain"
    dom_labels = ["organization", "person", "location", "date", "product", "event"]
    cache_dom_path = resolve_path(cfg, "outputs/work/ner_gliner_domain_raw.csv")
    dom_pred = run_gliner_raw(gliner_model, dom_sents, dom_labels, gliner_to_our, best_th, cfg["models"]["gliner_model"], cache_dom_path)
    dom_pred = reassign_mention_ids(dom_pred[dom_pred["confidence"] >= best_th])
    dom_pred[ent_cols].to_csv(resolve_path(cfg, cfg["paths"]["outputs"]["entities_pred_domain"]), index=False, encoding="utf-8")

    log_path = os.path.join(cfg["_base_dir"], "docs", "log.md")
    with open(log_path, "a", encoding="utf-8") as lf:
        lf.write(f"## B3 – B8 (NER & Domain Handoff)\n")
        lf.write(f"- B3 spaCy `en_core_web_sm` dev predictions: `{len(spacy_dev)}` mentions.\n")
        lf.write(f"- B4 GLiNER `{cfg['models']['gliner_model']}` dev @ 0.50: `{len(gliner_dev_05)}` mentions.\n")
        lf.write(f"- B5 Threshold sweep (0.10–0.90): chosen `gliner_chosen = {best_th:.2f}` (dev strict F1 `{best_f1:.4f}`).\n")
        lf.write(f"- B6 Cost (100 dev sents, CPU): spaCy `{cost_spacy['sec_per_100_sents']}s` / `{cost_spacy['peak_rss_mb']} MB`; GLiNER `{cost_gliner['sec_per_100_sents']}s` / `{cost_gliner['peak_rss_mb']} MB`.\n")
        lf.write(f"- B7 Error sample: `{len(err_all)}` errors logged in `results/ner_errors.csv`.\n")
        lf.write(f"- B8 Handoff: `{len(docred_pred)}` DocRED entities (`outputs/entities_pred_docred.csv`), `{len(dom_pred)}` domain entities (`outputs/entities_pred_domain.csv`).\n\n")


if __name__ == "__main__":
    main()
