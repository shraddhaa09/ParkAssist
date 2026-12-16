import os
import re
import sys
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shared_utils import load_config, resolve_path

VALID_ENTITY_TYPES = {"ORG", "PER", "LOC", "PRODUCT", "EVENT", "DATE", "OTHER"}
DOC_ID_RE = re.compile(r"^(doc\d{4}|D\d{3})$")
MENTION_ID_RE = re.compile(r"^[A-Za-z0-9_]+_m\d{4}$")
TRIPLE_ID_RE = re.compile(r"^[A-Za-z0-9_]+_t\d{4}$")


def validate_sentences(path, name="sentences"):
    df = pd.read_csv(path, dtype=str).fillna("")
    req = ["doc_id", "sent_id", "text"]
    missing = [c for c in req if c not in df.columns]
    assert not missing, f"{name}: missing columns {missing}"
    assert df["sent_id"].apply(lambda x: str(x).isdigit()).all(), f"{name}: non-integer sent_id"
    print(f"[PASS] {name}: {len(df)} rows")
    return df


def validate_entities(path, name="entities", is_pred=True):
    df = pd.read_csv(path, dtype=str).fillna("")
    req = ["mention_id", "doc_id", "sent_id", "char_start", "char_end", "text", "type"]
    if is_pred:
        req += ["confidence", "model"]
    missing = [c for c in req if c not in df.columns]
    assert not missing, f"{name}: missing columns {missing}"
    assert df["mention_id"].is_unique, f"{name}: duplicate mention_id"
    bad_ids = [m for m in df["mention_id"] if not MENTION_ID_RE.match(m)]
    assert not bad_ids, f"{name}: bad mention_id format e.g. {bad_ids[:3]}"
    bad_types = set(df["type"]) - VALID_ENTITY_TYPES
    assert not bad_types, f"{name}: invalid entity types {bad_types}"
    print(f"[PASS] {name}: {len(df)} rows, unique mention_ids, valid types")
    return df


def validate_triples(path, entity_df=None, name="triples"):
    df = pd.read_csv(path, dtype=str).fillna("")
    req = [
        "triple_id", "doc_id", "sent_id", "subject_mention_id", "subject_text",
        "predicate_raw", "predicate_norm", "object_mention_id", "object_text",
        "evidence_text", "confidence", "method"
    ]
    missing = [c for c in req if c not in df.columns]
    assert not missing, f"{name}: missing columns {missing}"
    assert df["triple_id"].is_unique, f"{name}: duplicate triple_id"
    bad_tids = [t for t in df["triple_id"] if not TRIPLE_ID_RE.match(t)]
    assert not bad_tids, f"{name}: bad triple_id format e.g. {bad_tids[:3]}"
    if entity_df is not None and len(df) > 0:
        valid_mids = set(entity_df["mention_id"])
        missing_sub = set(df["subject_mention_id"]) - valid_mids
        missing_obj = set(df["object_mention_id"]) - valid_mids
        assert not missing_sub, f"{name}: unknown subject_mention_id e.g. {list(missing_sub)[:3]}"
        assert not missing_obj, f"{name}: unknown object_mention_id e.g. {list(missing_obj)[:3]}"
    print(f"[PASS] {name}: {len(df)} rows, all mention IDs verified")
    return df


def main():
    cfg = load_config()
    p_docred_sents = resolve_path(cfg, cfg["paths"]["outputs"]["docred_sentences"])
    if os.path.exists(p_docred_sents):
        validate_sentences(p_docred_sents, "docred_sentences.csv")

    p_docred_gold = resolve_path(cfg, cfg["paths"]["outputs"]["docred_entities_gold"])
    if os.path.exists(p_docred_gold):
        validate_entities(p_docred_gold, "docred_entities_gold.csv", is_pred=False)

    p_pred_docred = resolve_path(cfg, cfg["paths"]["outputs"]["entities_pred_docred"])
    docred_ent_df = None
    if os.path.exists(p_pred_docred):
        docred_ent_df = validate_entities(p_pred_docred, "entities_pred_docred.csv", is_pred=True)

    p_pred_dom = resolve_path(cfg, cfg["paths"]["outputs"]["entities_pred_domain"])
    dom_ent_df = None
    if os.path.exists(p_pred_dom):
        dom_ent_df = validate_entities(p_pred_dom, "entities_pred_domain.csv", is_pred=True)

    for key in ["triples_rule_docred", "triples_model_docred"]:
        tp = resolve_path(cfg, cfg["paths"]["outputs"][key])
        if os.path.exists(tp):
            validate_triples(tp, docred_ent_df, key)

    p_dom_tr = resolve_path(cfg, cfg["paths"]["outputs"]["triples_pred_domain"])
    if os.path.exists(p_dom_tr):
        validate_triples(p_dom_tr, dom_ent_df, "triples_pred_domain.csv")


if __name__ == "__main__":
    main()
