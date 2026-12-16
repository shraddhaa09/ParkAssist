import os
import re
import unicodedata
import yaml
import pandas as pd

RESULTS_COLS = ["exp_id", "method", "dataset", "split", "n", "precision", "recall", "f1", "notes"]


def load_config(config_path=None):
    if config_path is None:
        base = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        config_path = os.path.join(base, "config", "config.yaml")
    with open(config_path, "r", encoding="utf-8") as f:
        cfg = yaml.safe_load(f)
    cfg["_base_dir"] = os.path.dirname(os.path.dirname(os.path.abspath(config_path)))
    return cfg


def resolve_path(cfg, rel_path):
    if os.path.isabs(rel_path):
        return rel_path
    return os.path.join(cfg["_base_dir"], rel_path)


def normalise_name(text: str) -> str:
    """Unicode NFKC, lowercase, collapse spaces, strip surrounding punctuation, drop leading 'the'. Keep legal suffixes."""
    if text is None:
        return ""
    s = unicodedata.normalize("NFKC", str(text))
    s = s.lower().strip()
    s = re.sub(r"\s+", " ", s)
    # Strip surrounding punctuation only (do not strip internal punctuation or legal suffixes)
    s = re.sub(r"^[\s\.,;:\"'`\(\)\[\]\{\}\-–—!?]+|[\s\.,;:\"'`\(\)\[\]\{\}\-–—!?]+$", "", s)
    if s.startswith("the "):
        s = s[4:].strip()
    s = re.sub(r"\s+", " ", s)
    return s


def load_label_map(cfg):
    lm_path = resolve_path(cfg, cfg["paths"]["label_map"])
    df = pd.read_csv(lm_path, dtype=str).fillna("")
    docred_to_our = {}
    for _, r in df.iterrows():
        if r["docred_type"]:
            docred_to_our[r["docred_type"]] = r["our_type"] if r["our_type"] else None
    return df, docred_to_our


def spans_overlap(a_start, a_end, b_start, b_end) -> bool:
    return max(int(a_start), int(b_start)) < min(int(a_end), int(b_end))


def score_entities(pred_df: pd.DataFrame, gold_df: pd.DataFrame, exp_id: str, method: str, dataset: str, split: str, notes: str = ""):
    """
    Compute strict (exact span + type) and relaxed (overlapping span + same type) P/R/F1
    per entity type and micro overall.
    """
    rows = []
    # Group by (doc_id, sent_id)
    gold_by_sent = {}
    for _, r in gold_df.iterrows():
        key = (str(r["doc_id"]), int(r["sent_id"]))
        gold_by_sent.setdefault(key, []).append((int(r["char_start"]), int(r["char_end"]), str(r["type"])))

    pred_by_sent = {}
    for _, r in pred_df.iterrows():
        key = (str(r["doc_id"]), int(r["sent_id"]))
        pred_by_sent.setdefault(key, []).append((int(r["char_start"]), int(r["char_end"]), str(r["type"])))

    all_types = sorted(set(gold_df["type"].astype(str)).union(set(pred_df["type"].astype(str))))
    for match_mode in ["strict", "relaxed"]:
        total_tp = total_fp = total_fn = 0
        for etype in all_types:
            tp = fp = fn = 0
            all_keys = set(gold_by_sent.keys()).union(set(pred_by_sent.keys()))
            for key in all_keys:
                g_list = [g for g in gold_by_sent.get(key, []) if g[2] == etype]
                p_list = [p for p in pred_by_sent.get(key, []) if p[2] == etype]
                matched_g = set()
                for ps, pe, pt in p_list:
                    found = False
                    for gi, (gs, ge, gt) in enumerate(g_list):
                        if gi in matched_g:
                            continue
                        if match_mode == "strict":
                            ok = (ps == gs and pe == ge)
                        else:
                            ok = spans_overlap(ps, pe, gs, ge)
                        if ok:
                            matched_g.add(gi)
                            found = True
                            break
                    if found:
                        tp += 1
                    else:
                        fp += 1
                fn += len(g_list) - len(matched_g)
            p = tp / (tp + fp) if (tp + fp) > 0 else 0.0
            r = tp / (tp + fn) if (tp + fn) > 0 else 0.0
            f1 = 2 * p * r / (p + r) if (p + r) > 0 else 0.0
            rows.append({
                "exp_id": exp_id,
                "method": method,
                "dataset": dataset,
                "split": split,
                "n": tp + fn,
                "precision": round(p, 4),
                "recall": round(r, 4),
                "f1": round(f1, 4),
                "notes": f"{match_mode} | type={etype}" + (f" | {notes}" if notes else ""),
                "match_mode": match_mode,
                "entity_type": etype,
                "tp": tp,
                "fp": fp,
                "fn": fn,
            })
            total_tp += tp
            total_fp += fp
            total_fn += fn

        p = total_tp / (total_tp + total_fp) if (total_tp + total_fp) > 0 else 0.0
        r = total_tp / (total_tp + total_fn) if (total_tp + total_fn) > 0 else 0.0
        f1 = 2 * p * r / (p + r) if (p + r) > 0 else 0.0
        rows.append({
            "exp_id": exp_id,
            "method": method,
            "dataset": dataset,
            "split": split,
            "n": total_tp + total_fn,
            "precision": round(p, 4),
            "recall": round(r, 4),
            "f1": round(f1, 4),
            "notes": f"{match_mode} | OVERALL_MICRO" + (f" | {notes}" if notes else ""),
            "match_mode": match_mode,
            "entity_type": "OVERALL_MICRO",
            "tp": total_tp,
            "fp": total_fp,
            "fn": total_fn,
        })
    return pd.DataFrame(rows)


def prf1_from_sets(pred_set: set, gold_set: set, exp_id: str, method: str, dataset: str, split: str, notes: str = ""):
    tp = len(pred_set & gold_set)
    fp = len(pred_set - gold_set)
    fn = len(gold_set - pred_set)
    p = tp / (tp + fp) if (tp + fp) > 0 else 0.0
    r = tp / (tp + fn) if (tp + fn) > 0 else 0.0
    f1 = 2 * p * r / (p + r) if (p + r) > 0 else 0.0
    return {
        "exp_id": exp_id,
        "method": method,
        "dataset": dataset,
        "split": split,
        "n": len(gold_set),
        "precision": round(p, 4),
        "recall": round(r, 4),
        "f1": round(f1, 4),
        "notes": notes,
        "tp": tp,
        "fp": fp,
        "fn": fn,
    }
